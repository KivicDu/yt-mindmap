import json

from fastapi.testclient import TestClient

import main as main_module
from app.core.config import get_settings

client = TestClient(main_module.app)

SRT = """1
00:00:01,000 --> 00:00:02,000
First idea

2
00:00:03,000 --> 00:00:04,000
Second idea
"""

TRANSCRIPT = [
    {"start": 5.0, "duration": 5.0, "text": "intro"},
    {"start": 12.0, "duration": 3.0, "text": "core concept"},
]


def test_healthz_is_a_bare_liveness_probe():
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_transcript_from_uploaded_subtitles_creates_a_text_source(monkeypatch):
    monkeypatch.setattr(get_settings(), "CONTENT_POLICY", "enforce")
    response = client.post(
        "/transcript",
        json={"url": "https://www.youtube.com/watch?v=abcdefghijk", "file_content": SRT},
    )
    assert response.status_code == 200
    body = response.json()
    # ADR 0019: a text upload is not the video. No player id is kept, and the
    # session is honest about being an unverified text source.
    assert body["video_id"] is None
    assert body["content_label"] == "text_source"
    assert body["content_verified"] is False
    assert body["title"] == "Nguồn tải lên"
    assert body["cached"] is False
    assert len(body["transcript"]) == 2
    assert body["session_id"] in main_module.sessions


def test_upload_session_is_not_marked_cacheable():
    response = client.post(
        "/transcript",
        json={"url": "https://www.youtube.com/watch?v=abcdefghijk", "file_content": SRT},
    )
    assert response.status_code == 200
    assert main_module.sessions[response.json()["session_id"]]["cacheable"] is False


def test_transcript_rejects_unbounded_request_fields():
    oversized = "x" * (main_module.MAX_FILE_CONTENT_CHARS + 1)
    assert (
        client.post("/transcript", json={"file_content": oversized}).status_code == 422
    )

    too_many_nodes = [{"label": "x"}] * (main_module.MAX_INITIAL_NODES + 1)
    assert (
        client.post("/transcript", json={"initial_nodes": too_many_nodes}).status_code
        == 422
    )


def test_transcript_requires_url_or_file():
    response = client.post("/transcript", json={})
    assert response.status_code == 400


def test_transcript_rejects_unparsable_subtitle_file():
    response = client.post(
        "/transcript",
        json={"url": "https://youtu.be/abcdefghijk", "file_content": "no cues here"},
    )
    assert response.status_code == 400


def test_update_map_without_session_reports_session_lost():
    response = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 5, "session_id": "missing"},
    )
    body = response.json()
    assert response.status_code == 200
    assert body["session_lost"] is True
    assert body["should_update"] is False


def test_update_map_returns_disable_reasons():
    # Fresh session, playhead still before the first caption.
    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 0, "session_id": session_id},
    ).json()
    assert body["reason"] == "no_new_chunk"
    assert body["consumed_until"] == 0.0

    # Pointer already past the playhead by a wide margin.
    main_module.sessions[session_id]["consumed_until"] = 100.0
    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 10, "session_id": session_id},
    ).json()
    assert body["reason"] == "seek_backward"
    assert body["consumed_until"] == 100.0


def test_update_map_appends_diff_and_advances_pointer(monkeypatch):
    def fake_update(**kwargs):
        assert kwargs["transcript_chunk"] == TRANSCRIPT
        assert kwargs["time_range"] == (5.0, 15.0)
        return {
            "markdown_diff": "- [Core](#seek-5.0)",
            "new_nodes": [{"name": "Core", "time": 5}],
            "should_update": True,
            "summary": "compact",
        }

    monkeypatch.setattr(main_module.ai_engine, "generate_incremental_update", fake_update)

    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 20, "session_id": session_id},
    ).json()

    assert body["should_update"] is True
    assert body["consumed_until"] == 15.0
    session = main_module.sessions[session_id]
    assert session["markdown"] == "- [Core](#seek-5.0)"
    assert session["summary_so_far"] == "compact"
    assert len(session["events"]) == 1

    # The diff is persisted to the per-video cache as well.
    assert main_module.video_cache["vid"]["markdown"] == "- [Core](#seek-5.0)"


def test_update_map_keeps_pointer_on_ai_failure(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        lambda **kwargs: {"error": "quota exceeded"},
    )

    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 20, "session_id": session_id},
    ).json()

    assert body["reason"] == "ai_error"
    assert body["should_update"] is False
    # Retrying the same chunk later must be possible.
    assert body["consumed_until"] == 0.0
    assert main_module.sessions[session_id]["markdown"] == ""


def test_update_map_returns_the_running_summary(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        lambda **kwargs: {
            "markdown_diff": "- [Core](#seek-5.0)",
            "new_nodes": [{"name": "Core", "time": 5}],
            "should_update": True,
            "summary": "tóm tắt",
        },
    )

    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 20, "session_id": session_id},
    ).json()

    # The summary rides along on both the top level and the diff payload.
    assert body["summary"] == "tóm tắt"
    assert body["diff"]["summary"] == "tóm tắt"


def test_session_payload_includes_the_summary():
    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    main_module.sessions[session_id]["summary_so_far"] = "tóm tắt"

    payload = main_module.session_payload(session_id)

    assert payload["summary"] == "tóm tắt"



LONG_TRANSCRIPT = [
    {"start": float(second), "duration": 4.0, "text": f"line at {second}s"}
    for second in range(0, 200, 5)
]


def _fake_ai(nodes, summary="compact"):
    return lambda **kwargs: {
        "markdown_diff": "x",
        "new_nodes": nodes,
        "should_update": True,
        "summary": summary,
    }


def test_update_map_returns_nodes_with_ids_and_parent_links(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        _fake_ai(
            [
                {
                    "name": "Trees",
                    "time": 6,
                    "children": [{"name": "AVL", "time": 9, "children": [{"name": "Rotations"}]}],
                }
            ]
        ),
    )
    session_id, _ = main_module.create_session("vid", TRANSCRIPT)

    body = client.post(
        "/update-map",
        json={"video_id": "vid", "last_time": 20, "session_id": session_id},
    ).json()

    trees = body["diff"]["nodes"]
    parent = trees[0]
    child = parent["children"][0]
    grandchild = child["children"][0]

    assert parent["parentId"] is None
    assert child["parentId"] == parent["id"]
    assert grandchild["parentId"] == child["id"]
    assert grandchild["label"] == "Rotations"
    # Nodes without a time fall back to the chunk start.
    assert grandchild["time"] == 5.0
    assert body["diff"]["markdown"] == (
        "- [Trees](#seek-6.0)\n  - [AVL](#seek-9.0)\n    - [Rotations](#seek-5.0)"
    )


def test_repeated_concepts_are_folded_across_updates(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        _fake_ai([{"name": "Recursion", "time": 6}]),
    )
    session_id, _ = main_module.create_session("vid", LONG_TRANSCRIPT)

    first = client.post(
        "/update-map", json={"video_id": "vid", "last_time": 20, "session_id": session_id}
    ).json()
    first_id = first["diff"]["nodes"][0]["id"]

    second = client.post(
        "/update-map", json={"video_id": "vid", "last_time": 40, "session_id": session_id}
    ).json()

    nodes = second["diff"]["nodes"]
    assert [n["label"] for n in nodes] == ["Recursion"]
    assert nodes[0]["id"] == first_id
    assert second["diff"]["markdown"] == "- [Recursion](#seek-6.0)"


def test_new_children_are_merged_into_an_existing_branch(monkeypatch):
    session_id, _ = main_module.create_session("vid", LONG_TRANSCRIPT)

    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        _fake_ai([{"name": "Trees", "time": 6}]),
    )
    client.post("/update-map", json={"video_id": "vid", "last_time": 20, "session_id": session_id})

    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        _fake_ai([{"name": "trees", "children": [{"name": "Balancing", "time": 30}]}]),
    )
    body = client.post(
        "/update-map", json={"video_id": "vid", "last_time": 40, "session_id": session_id}
    ).json()

    parent = body["diff"]["nodes"][0]
    assert parent["label"] == "Trees"
    assert [c["label"] for c in parent["children"]] == ["Balancing"]
    assert parent["children"][0]["parentId"] == parent["id"]


def test_upload_does_not_use_the_shared_video_cache():
    main_module.video_cache["abcdefghijk"] = {
        "nodes": [
            {"id": "a", "parentId": None, "label": "Cached", "time": 3.0, "children": []}
        ],
        "markdown": "- [Cached](#seek-3.0)",
        "summary_so_far": "",
        "consumed_until": 4.0,
        "cache_version": main_module.CACHE_VERSION,
    }
    response = client.post(
        "/transcript",
        json={"url": "https://youtu.be/abcdefghijk", "file_content": SRT},
    )
    body = response.json()
    # An upload has no video id, so it can never inherit another video's map.
    assert body["nodes"] == []
    assert body["markdown"] == ""


def _session_with_nodes(nodes):
    session_id, _ = main_module.create_session("vid", TRANSCRIPT, initial_nodes=nodes)
    return session_id, main_module.sessions[session_id]


def _node(**overrides):
    node = {
        "id": "node-1",
        "parentId": None,
        "label": "Recursion",
        "time": 6.0,
        "note": "",
        "pinned": False,
        "children": [],
    }
    node.update(overrides)
    return node


def test_patch_node_renames_and_keeps_identity():
    session_id, session = _session_with_nodes([_node()])

    body = client.patch(
        "/node", json={"session_id": session_id, "node_id": "node-1", "label": " Đệ quy "}
    ).json()

    assert body["node"]["label"] == "Đệ quy"
    assert body["node"]["id"] == "node-1"
    assert body["node"]["time"] == 6.0
    assert body["nodes"][0]["label"] == "Đệ quy"
    assert body["markdown"] == "- [Đệ quy](#seek-6.0)"
    assert session["markdown"] == "- [Đệ quy](#seek-6.0)"


def test_patch_node_stores_a_note_and_pin():
    session_id, _ = _session_with_nodes([_node()])

    client.patch(
        "/node",
        json={"session_id": session_id, "node_id": "node-1", "note": "watch again", "pinned": True},
    )

    node = main_module.sessions[session_id]["nodes"][0]
    assert node["note"] == "watch again"
    assert node["pinned"] is True


def test_patch_node_can_clear_a_note_and_unpin():
    session_id, _ = _session_with_nodes([_node(note="old", pinned=True)])

    client.patch(
        "/node", json={"session_id": session_id, "node_id": "node-1", "note": "", "pinned": False}
    )

    node = main_module.sessions[session_id]["nodes"][0]
    assert node["note"] == ""
    assert node["pinned"] is False


def test_patch_node_only_applies_fields_that_were_sent():
    session_id, _ = _session_with_nodes([_node(note="keep me")])

    client.patch("/node", json={"session_id": session_id, "node_id": "node-1", "pinned": True})

    node = main_module.sessions[session_id]["nodes"][0]
    assert node["label"] == "Recursion"
    assert node["note"] == "keep me"
    assert node["pinned"] is True


def test_patch_node_rejects_an_empty_label():
    session_id, _ = _session_with_nodes([_node()])
    response = client.patch(
        "/node", json={"session_id": session_id, "node_id": "node-1", "label": "   "}
    )
    assert response.status_code == 400
    assert "label" in response.json()["detail"]["message"]


def test_patch_node_rejects_an_empty_body():
    session_id, _ = _session_with_nodes([_node()])
    response = client.patch("/node", json={"session_id": session_id, "node_id": "node-1"})
    assert response.status_code == 400


def test_patch_node_reports_a_missing_node():
    session_id, _ = _session_with_nodes([_node()])
    response = client.patch(
        "/node", json={"session_id": session_id, "node_id": "gone", "note": "x"}
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "node_not_found"


def test_patch_node_reports_a_lost_session():
    response = client.patch(
        "/node", json={"session_id": "nope", "node_id": "node-1", "note": "x"}
    )
    assert response.status_code == 404
    assert response.json()["detail"] == "session_lost"


def test_patch_node_keeps_the_edit_out_of_the_shared_cache():
    session_id, _ = _session_with_nodes([_node()])
    client.patch(
        "/node",
        json={"session_id": session_id, "node_id": "node-1", "note": "private", "pinned": True},
    )

    # The live session keeps the learner's own edit.
    assert main_module.sessions[session_id]["nodes"][0]["note"] == "private"
    assert main_module.sessions[session_id]["nodes"][0]["pinned"] is True

    # The shared cache is keyed only by video id: it must carry structure but
    # never one visitor's note or pin into the next visitor's session.
    for stored in (
        main_module.video_cache["vid"],
        json.loads(main_module.CACHE_PATH.read_text())["vid"],
    ):
        assert stored["nodes"][0]["id"] == "node-1"
        assert "note" not in stored["nodes"][0]
        assert "pinned" not in stored["nodes"][0]


def test_patch_node_emits_an_event_for_other_tabs():
    session_id, session = _session_with_nodes([_node()])
    client.patch("/node", json={"session_id": session_id, "node_id": "node-1", "pinned": True})

    event = session["events"][-1]
    assert event["type"] == "node_edit"
    assert event["data"]["type"] == "node_edit"
    assert event["data"]["nodes"][0]["pinned"] is True


def test_edits_survive_the_next_ai_update(monkeypatch):
    session_id, _ = _session_with_nodes([_node()])
    client.patch(
        "/node",
        json={"session_id": session_id, "node_id": "node-1", "label": "Đệ quy", "note": "n", "pinned": True},
    )

    monkeypatch.setattr(
        main_module.ai_engine,
        "generate_incremental_update",
        _fake_ai([{"name": "Recursion", "children": [{"name": "Base case", "time": 30}]}]),
    )
    body = client.post(
        "/update-map", json={"video_id": "vid", "last_time": 40, "session_id": session_id}
    ).json()

    parent = body["diff"]["nodes"][0]
    assert len(body["diff"]["nodes"]) == 1
    assert parent["label"] == "Đệ quy"
    assert parent["note"] == "n"
    assert parent["pinned"] is True
    assert [c["label"] for c in parent["children"]] == ["Base case"]


# --- Thinking modes (ADR 0013) ---------------------------------------------


def test_session_records_the_mode_from_the_request():
    session_id, _ = main_module.create_session("vid", TRANSCRIPT, map_layout="bubble")
    assert main_module.sessions[session_id]["map_mode"] == "bubble"

    session_id, _ = main_module.create_session("vid", TRANSCRIPT, map_layout="tree-down")
    assert main_module.sessions[session_id]["map_mode"] == "tree"

    session_id, _ = main_module.create_session("vid", TRANSCRIPT)
    assert main_module.sessions[session_id]["map_mode"] == "tree"


def test_transcript_response_reports_the_mode():
    body = client.post(
        "/transcript",
        json={"url": "https://youtu.be/abcdefghijk", "file_content": SRT, "map_layout": "circle"},
    ).json()
    assert body["map_mode"] == "circle"


def test_update_map_sends_the_session_mode_to_the_ai(monkeypatch):
    seen = {}

    def fake_update(**kwargs):
        seen.update(kwargs)
        return {"new_nodes": [], "should_update": False, "summary": ""}

    monkeypatch.setattr(main_module.ai_engine, "generate_incremental_update", fake_update)
    session_id, _ = main_module.create_session("vid", TRANSCRIPT, map_layout="spider")

    client.post("/update-map", json={"video_id": "vid", "last_time": 20, "session_id": session_id})

    assert seen["mode"] == "spider"


def test_cache_from_another_mode_is_ignored():
    main_module.video_cache["vid"] = {
        "nodes": [_node()],
        "markdown": "- [Recursion](#seek-6.0)",
        "summary_so_far": "bubble summary",
        "consumed_until": 90.0,
        "map_mode": "bubble",
        "updated_at": 0.0,
        "cache_version": main_module.CACHE_VERSION,
    }

    session_id, cached = main_module.create_session("vid", TRANSCRIPT, map_layout="tree")

    session = main_module.sessions[session_id]
    assert cached is False
    assert session["nodes"] == []
    assert session["consumed_until"] == 0.0
    assert session["summary_so_far"] == ""


def test_cache_without_a_mode_counts_as_tree():
    main_module.video_cache["vid"] = {
        "nodes": [_node()],
        "markdown": "- [Recursion](#seek-6.0)",
        "consumed_until": 30.0,
        "updated_at": 0.0,
        "cache_version": main_module.CACHE_VERSION,
    }

    session_id, cached = main_module.create_session("vid", TRANSCRIPT, map_layout="tree-down")

    assert cached is True
    assert main_module.sessions[session_id]["map_mode"] == "tree"


def test_restructure_rewrites_the_tree_and_switches_mode(monkeypatch):
    session_id, _ = _session_with_nodes([_node()])

    def fake_restructure(markdown, mode):
        assert "[Recursion](#seek-6.0)" in markdown
        assert mode == "bubble"
        return {"nodes": [{"name": "Recursion", "time": 6.0, "children": [{"name": "calls itself"}]}], "mode": mode}

    monkeypatch.setattr(main_module.ai_engine, "restructure", fake_restructure)

    body = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
    ).json()

    assert body["changed"] is True
    assert body["restored"] is False
    assert body["map_mode"] == "bubble"
    assert body["nodes"][0]["label"] == "Recursion"
    assert body["nodes"][0]["children"][0]["label"] == "calls itself"
    session = main_module.sessions[session_id]
    assert session["map_mode"] == "bubble"
    assert session["markdown"] == body["markdown"]
    assert main_module.video_cache["vid"]["map_mode"] == "bubble"
    assert session["events"][-1]["type"] == "restructure"
    assert session["events"][-1]["data"]["map_mode"] == "bubble"


def test_restructure_of_a_drawing_only_change_costs_nothing(monkeypatch):
    def explode(*args, **kwargs):
        raise AssertionError("tree-down must not rebuild content")

    monkeypatch.setattr(main_module.ai_engine, "restructure", explode)
    session_id, _ = _session_with_nodes([_node()])

    body = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "tree-down"}
    ).json()

    assert body["changed"] is False
    assert body["reason"] == "same_mode"
    assert main_module.sessions[session_id]["nodes"][0]["label"] == "Recursion"


def test_restructure_restores_a_visited_mode_without_a_call(monkeypatch):
    session_id, session = _session_with_nodes([_node()])
    tree_nodes = session["nodes"]
    bubble_nodes = [_node(id="b1", label="Recursion", children=[_node(id="b2", label="calls itself")])]
    session["maps"]["bubble"] = bubble_nodes

    def explode(*args, **kwargs):
        raise AssertionError("a visited mode is restored from memory")

    monkeypatch.setattr(main_module.ai_engine, "restructure", explode)

    body = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
    ).json()

    assert body["restored"] is True
    assert body["nodes"] == bubble_nodes
    assert session["maps"]["tree"] is tree_nodes
    assert session["map_mode"] == "bubble"


def test_restructure_keeps_the_map_when_the_ai_fails(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine, "restructure", lambda markdown, mode: {"nodes": [], "error": "boom"}
    )
    session_id, session = _session_with_nodes([_node()])

    response = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
    )

    assert response.status_code == 502
    assert response.json()["detail"]["code"] == "ai_error"
    assert session["map_mode"] == "tree"
    assert session["nodes"][0]["label"] == "Recursion"


def test_restructure_refuses_an_empty_reply(monkeypatch):
    monkeypatch.setattr(
        main_module.ai_engine, "restructure", lambda markdown, mode: {"nodes": [], "mode": mode}
    )
    session_id, session = _session_with_nodes([_node()])

    response = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "circle"}
    )

    assert response.status_code == 502
    assert session["nodes"][0]["label"] == "Recursion"


def test_restructure_refuses_a_map_that_is_too_large(monkeypatch):
    def explode(*args, **kwargs):
        raise AssertionError("a too-large map must not be truncated and sent")

    monkeypatch.setattr(main_module.ai_engine, "restructure", explode)
    session_id, session = _session_with_nodes([_node()])
    session["markdown"] = "- filler\n" * (main_module.MAX_RESTRUCTURE_CHARS // 5)

    response = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
    )

    assert response.status_code == 413
    assert response.json()["detail"]["code"] == "map_too_large"


def test_upload_errors_do_not_echo_exception_text(monkeypatch):
    marker = "internal-upload-path-must-stay-on-the-server"

    def explode(*args, **kwargs):
        raise RuntimeError(marker)

    monkeypatch.setattr(main_module, "parse_vtt_or_srt", explode)
    response = client.post("/transcript", json={"file_content": "garbage"})

    assert response.status_code == 400
    assert marker not in response.text
    assert response.json()["detail"]["code"] == "invalid_subtitle_file"


def test_session_errors_do_not_echo_exception_text(monkeypatch):
    marker = "internal-database-dsn-must-stay-on-the-server"

    def explode(*args, **kwargs):
        raise RuntimeError(marker)

    async def fake_oembed(video_id):
        return {"title": "A lecture", "author_name": "A channel"}

    def fake_transcript(url):
        return TRANSCRIPT, "en"

    monkeypatch.setattr(main_module, "fetch_oembed", fake_oembed)
    monkeypatch.setattr(main_module, "fetch_transcript", fake_transcript)
    monkeypatch.setattr(main_module, "create_session", explode)
    response = client.post(
        "/transcript", json={"url": "https://www.youtube.com/watch?v=abcdefghijk"}
    )

    assert response.status_code == 500
    assert marker not in response.text
    assert response.json()["detail"]["code"] == "session_error"


def test_youtube_errors_do_not_echo_exception_text(monkeypatch):
    marker = "internal-youtube-token-must-stay-on-the-server"

    async def fake_oembed(video_id):
        return {"title": "A lecture", "author_name": "A channel"}

    def explode(*args, **kwargs):
        raise RuntimeError(marker)

    monkeypatch.setattr(main_module, "fetch_oembed", fake_oembed)
    monkeypatch.setattr(main_module, "fetch_transcript", explode)
    response = client.post(
        "/transcript", json={"url": "https://www.youtube.com/watch?v=abcdefghijk"}
    )

    assert response.status_code == 502
    assert marker not in response.text
    assert response.json()["detail"]["code"] == "youtube_unreachable"


def test_invalid_node_error_has_a_stable_code():
    session_id, _ = _session_with_nodes([_node()])
    response = client.patch(
        "/node",
        json={"session_id": session_id, "node_id": "node-1", "label": "   "},
    )

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "invalid_node"


def test_restructure_on_an_empty_map_just_switches_the_mode(monkeypatch):
    def explode(*args, **kwargs):
        raise AssertionError("there is nothing to rewrite")

    monkeypatch.setattr(main_module.ai_engine, "restructure", explode)
    session_id, _ = main_module.create_session("vid", TRANSCRIPT, map_layout="tree")
    session = main_module.sessions[session_id]

    body = client.post(
        f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
    ).json()

    assert body["changed"] is True
    assert session["map_mode"] == "bubble"


def test_restructure_reports_a_lost_session():
    response = client.post("/session/missing/restructure", json={"map_layout": "bubble"})
    assert response.status_code == 404


def test_restructure_rejects_a_concurrent_update(monkeypatch):
    session_id, session = _session_with_nodes([_node()])
    session["update_lock"].acquire()
    try:
        response = client.post(
            f"/session/{session_id}/restructure", json={"map_layout": "bubble"}
        )
    finally:
        session["update_lock"].release()

    assert response.status_code == 409
    assert response.json()["detail"]["code"] == "busy"
