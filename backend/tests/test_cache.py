import json

import main as main_module
from main import CACHE_VERSION, cache_video_map, create_session, load_video_cache

TRANSCRIPT = [{"start": 0.0, "duration": 1.0, "text": "hello"}]


def session_payload(**overrides):
    payload = {
        "markdown": "# Map\n- [Recursion](#seek-1.0)",
        "summary_so_far": "summary",
        "consumed_until": 42.0,
        "cache_version": CACHE_VERSION,
    }
    payload.update(overrides)
    return payload


def test_cache_is_written_to_disk_and_reloaded():
    cache_video_map("vid1", session_payload())

    stored = json.loads(main_module.CACHE_PATH.read_text(encoding="utf-8"))
    assert stored["vid1"]["markdown"] == "# Map\n- [Recursion](#seek-1.0)"
    assert stored["vid1"]["nodes"] == []
    assert stored["vid1"]["consumed_until"] == 42.0
    assert "updated_at" in stored["vid1"]

    main_module.video_cache.clear()
    load_video_cache()
    assert main_module.video_cache["vid1"]["summary_so_far"] == "summary"


def test_cache_is_capped_and_drops_the_oldest_video(monkeypatch):
    monkeypatch.setattr(main_module, "MAX_CACHED_VIDEOS", 3)
    for index in range(4):
        cache_video_map(f"vid{index}", session_payload(markdown=f"# {index}"))

    assert set(main_module.video_cache) == {"vid1", "vid2", "vid3"}


def test_empty_map_with_an_advanced_pointer_is_not_cached():
    """Otherwise the next visitor sees a blank map that cannot rebuild."""

    cache_video_map("vid-empty", session_payload(markdown="", consumed_until=42.0))
    assert "vid-empty" not in main_module.video_cache


def test_an_empty_visit_cannot_overwrite_a_cached_map():
    mapped = session_payload(
        nodes=[{"id": "n1", "parentId": None, "label": "Root", "time": 0.0}],
        markdown="- [Root](#seek-1.0)",
        consumed_until=42.0,
    )
    cache_video_map("vid1", mapped)
    cache_video_map("vid1", session_payload(nodes=[], markdown="", consumed_until=0.0))
    assert main_module.video_cache["vid1"]["nodes"]


def test_a_poisoned_cache_pointer_starts_from_zero():
    main_module.video_cache["vid1"] = {
        "nodes": [],
        "markdown": "",
        "summary_so_far": "",
        "consumed_until": 47.08,
        "cache_version": CACHE_VERSION,
    }
    session_id, cached = create_session("vid1", TRANSCRIPT)
    assert cached is True
    assert main_module.sessions[session_id]["consumed_until"] == 0.0


def test_no_video_id_means_no_cache_entry():
    cache_video_map(None, session_payload())
    assert main_module.video_cache == {}
    assert not main_module.CACHE_PATH.exists()


def test_cache_survives_corrupted_file():
    main_module.CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    main_module.CACHE_PATH.write_text("{not json", encoding="utf-8")
    load_video_cache()  # must not raise
    assert main_module.video_cache == {}


def test_session_restores_markdown_and_pointer_from_cache():
    main_module.video_cache["vid1"] = session_payload()

    session_id, cached = create_session("vid1", TRANSCRIPT)

    assert cached is True
    session = main_module.sessions[session_id]
    # The heading is presentation, the bullet is the map.
    assert session["markdown"] == "- [Recursion](#seek-1.0)"
    assert [n["label"] for n in session["nodes"]] == ["Recursion"]
    assert session["consumed_until"] == 42.0
    assert session["summary_so_far"] == "summary"


def test_explicit_resume_and_markdown_win_over_cache():
    main_module.video_cache["vid1"] = session_payload()

    session_id, _ = create_session(
        "vid1",
        TRANSCRIPT,
        initial_markdown="- [Restored](#seek-12.5)",
        resume_at=12.5,
    )

    session = main_module.sessions[session_id]
    assert session["markdown"] == "- [Restored](#seek-12.5)"
    assert session["consumed_until"] == 12.5


def test_fresh_video_starts_empty_and_uncached():
    session_id, cached = create_session("newvid", TRANSCRIPT)

    session = main_module.sessions[session_id]
    assert cached is False
    assert session["markdown"] == ""
    assert session["consumed_until"] == 0.0


def test_cached_tree_is_restored_with_its_ids():
    tree = [
        {
            "id": "keep-1",
            "parentId": None,
            "label": "Trees",
            "time": 10.0,
            "children": [
                {"id": "keep-2", "parentId": "keep-1", "label": "AVL", "time": 20.0, "children": []}
            ],
        }
    ]
    main_module.video_cache["vid1"] = session_payload(nodes=tree, markdown="- [Trees](#seek-10.0)")

    session_id, _ = create_session("vid1", TRANSCRIPT)

    session = main_module.sessions[session_id]
    assert session["nodes"][0]["id"] == "keep-1"
    assert session["nodes"][0]["children"][0]["id"] == "keep-2"
    assert session["nodes"][0]["children"][0]["parentId"] == "keep-1"


def test_cache_written_without_nodes_still_migrates_from_markdown():
    main_module.video_cache["legacy"] = {
        "markdown": "- [Old idea](#seek-4.0)",
        "summary_so_far": "",
        "consumed_until": 5.0,
        "cache_version": CACHE_VERSION,
    }

    session_id, cached = create_session("legacy", TRANSCRIPT)

    session = main_module.sessions[session_id]
    assert cached is True
    assert [n["label"] for n in session["nodes"]] == ["Old idea"]
    assert session["nodes"][0]["id"]


def test_old_unversioned_cache_is_never_restored():
    """P2-3: a pre-ADR-0017 cache must not pass as a verified map."""
    main_module.video_cache["vid1"] = {
        "nodes": [
            {"id": "old", "parentId": None, "label": "Backpropagation", "time": 45.0}
        ],
        "markdown": "- [Backpropagation](#seek-45.0)",
        "summary_so_far": "",
        "consumed_until": 40.0,
    }

    session_id, cached = create_session("vid1", TRANSCRIPT)

    session = main_module.sessions[session_id]
    assert cached is False
    assert session["nodes"] == []
    assert session["markdown"] == ""
    assert session["consumed_until"] == 0.0


def test_stale_cache_is_dropped_when_loading_from_disk(tmp_path):
    import json

    main_module.CACHE_PATH.write_text(
        json.dumps(
            {
                "old": {
                    "nodes": [{"id": "n1", "label": "Backpropagation", "time": 45.0}],
                    "markdown": "- [Backpropagation](#seek-45.0)",
                    "consumed_until": 40.0,
                },
                "current": {
                    "nodes": [],
                    "markdown": "",
                    "consumed_until": 0.0,
                    "cache_version": CACHE_VERSION,
                },
            }
        ),
        encoding="utf-8",
    )

    load_video_cache()

    assert "old" not in main_module.video_cache
    assert "current" in main_module.video_cache
    persisted = json.loads(main_module.CACHE_PATH.read_text(encoding="utf-8"))
    assert set(persisted) == {"current"}


def test_grounded_cache_requires_evidence_on_every_node(monkeypatch):
    monkeypatch.setattr(main_module.get_settings(), "MAP_GROUNDING_ENABLED", True)
    evidence = [{"start": 1.0, "duration": 2.0, "text": "hello"}]
    without_evidence = {
        "nodes": [{"id": "n1", "label": "Hello", "time": 1.0}],
        "markdown": "- [Hello](#seek-1.0)",
        "consumed_until": 1.0,
        "cache_version": CACHE_VERSION,
    }
    main_module.video_cache["old"] = without_evidence
    session_id, cached = create_session("old", TRANSCRIPT)
    assert cached is False
    assert main_module.sessions[session_id]["nodes"] == []

    with_evidence = {
        "nodes": [
            {
                "id": "n1",
                "label": "Hello",
                "time": 1.0,
                "evidence": evidence,
                "children": [
                    {
                        "id": "n2",
                        "parentId": "n1",
                        "label": "World",
                        "time": 2.0,
                        "evidence": evidence,
                    }
                ],
            }
        ],
        "markdown": "- [Hello](#seek-1.0)",
        "consumed_until": 1.0,
        "cache_version": CACHE_VERSION,
    }
    main_module.video_cache["new"] = with_evidence
    session_id, cached = create_session("new", TRANSCRIPT)
    assert cached is True
    nodes = main_module.sessions[session_id]["nodes"]
    assert [n["label"] for n in nodes] == ["Hello"]
    assert nodes[0]["evidence"][0]["text"] == "hello"

    # One ungrounded descendant is enough to distrust the whole cached tree.
    with_evidence["nodes"][0]["children"][0].pop("evidence")
    main_module.video_cache["partial"] = with_evidence
    session_id, cached = create_session("partial", TRANSCRIPT)
    assert cached is False


def test_cache_written_now_carries_the_version():
    cache_video_map("vid1", session_payload())
    assert main_module.video_cache["vid1"]["cache_version"] == CACHE_VERSION


def test_explicit_nodes_win_over_cache():
    main_module.video_cache["vid1"] = session_payload()

    session_id, _ = create_session(
        "vid1",
        TRANSCRIPT,
        initial_nodes=[
            {"id": "client-id", "parentId": None, "label": "Client branch", "children": []}
        ],
    )

    session = main_module.sessions[session_id]
    assert [n["label"] for n in session["nodes"]] == ["Client branch"]
    assert session["nodes"][0]["id"] == "client-id"


def test_session_starts_with_an_empty_tree_for_a_new_video():
    session_id, _ = create_session("fresh", TRANSCRIPT)
    session = main_module.sessions[session_id]
    assert session["nodes"] == []
    assert session["markdown"] == ""


def test_guest_notes_and_pins_never_reach_the_shared_cache():
    tree = [
        {
            "id": "n1",
            "parentId": None,
            "label": "Root",
            "time": 0.0,
            "note": "private note",
            "pinned": True,
            "children": [
                {
                    "id": "n2",
                    "parentId": "n1",
                    "label": "Child",
                    "time": 1.0,
                    "note": "child note",
                    "pinned": True,
                    "children": [],
                }
            ],
        }
    ]
    session = session_payload(nodes=tree)

    cache_video_map("vid1", session)

    cached = main_module.video_cache["vid1"]["nodes"]
    assert "note" not in cached[0]
    assert "pinned" not in cached[0]
    assert "note" not in cached[0]["children"][0]
    assert "pinned" not in cached[0]["children"][0]
    # The live session still holds its own edits.
    assert session["nodes"][0]["note"] == "private note"

    stored = json.loads(main_module.CACHE_PATH.read_text(encoding="utf-8"))
    assert "note" not in stored["vid1"]["nodes"][0]

    session_id, _ = create_session("vid1", TRANSCRIPT)
    restored = main_module.sessions[session_id]["nodes"]
    assert restored[0]["note"] == ""
    assert restored[0]["pinned"] is False
    assert restored[0]["children"][0]["note"] == ""
    assert restored[0]["children"][0]["pinned"] is False


def test_signed_in_sessions_are_still_never_cached():
    cache_video_map("vid1", session_payload(owner_id="user-1"))
    assert main_module.video_cache == {}


def test_untrusted_sessions_are_never_cached():
    """Uploads and client-restored maps have no provenance to trust."""
    session_id, _ = create_session("vid1", TRANSCRIPT, cacheable=False)

    cache_video_map("vid1", main_module.sessions[session_id])

    assert main_module.video_cache == {}
