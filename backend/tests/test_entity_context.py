"""ADR 0020: the context card is sourced, bounded and honest about absence.

Every test uses a fake HTTP client; no test opens a socket or knows a wiki
credential (there is no credential — Wikipedia is public).
"""

from __future__ import annotations

import asyncio
from typing import Any

import pytest
from fastapi.testclient import TestClient

import main as main_module
from app.api.routes.entity_context import get_entity_context_service
from app.core.config import get_settings
from app.services.entity_context import (
    EntityContextService,
    candidate_label,
    clean_extract,
    parse_page,
    safe_url,
    titles_match,
)

HUE_EXTRACT = (
    "Huế là một trong chín thành phố trực thuộc trung ương và là thành phố di sản "
    "của Việt Nam. Thành phố là một trong các trung tâm văn hóa, y tế và giáo dục "
    "lớn của Việt Nam."
)


class FakeResponse:
    def __init__(self, payload: Any, status_code: int = 200) -> None:
        self._payload = payload
        self.status_code = status_code

    def json(self) -> Any:
        return self._payload


class FakeClient:
    def __init__(self, responses: list[Any]) -> None:
        self._responses = list(responses)
        self.calls: list[dict[str, Any]] = []

    async def get(
        self, url: str, params: dict[str, Any] | None = None, headers: dict[str, str] | None = None
    ) -> FakeResponse:
        self.calls.append({"url": url, "params": params, "headers": headers or {}})
        item = self._responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def page_payload(**overrides: Any) -> dict[str, Any]:
    page = {
        "pageid": 11244,
        "ns": 0,
        "title": "Huế",
        "extract": HUE_EXTRACT,
        "description": "thành phố trực thuộc trung ương của Việt Nam",
        "pageprops": {"wikibase_item": "Q36399"},
        "fullurl": "https://vi.wikipedia.org/wiki/Hu%E1%BA%BF",
    }
    page.update(overrides)
    return {"batchcomplete": True, "query": {"pages": [page]}}


def enabled_settings(monkeypatch: pytest.MonkeyPatch, **overrides: Any):
    settings = get_settings()
    monkeypatch.setattr(settings, "ENTITY_CONTEXT_ENABLED", True)
    for key, value in overrides.items():
        monkeypatch.setattr(settings, key, value)
    return settings


def run(service: EntityContextService, label: str, lang: str = "vi"):
    return asyncio.run(service.lookup(label, lang))


@pytest.fixture()
def api(monkeypatch: pytest.MonkeyPatch, client: TestClient):
    """Point the route at a fake wiki client for one test."""

    def configure(payloads: list[Any], **overrides: Any):
        settings = enabled_settings(monkeypatch, **overrides)
        fake = FakeClient(payloads)
        service = EntityContextService(settings=settings, client=fake)
        main_module.app.dependency_overrides[get_entity_context_service] = lambda: service
        return fake, client

    yield configure
    main_module.app.dependency_overrides.pop(get_entity_context_service, None)


# ---------------------------------------------------------------------------
# Resolution rules
# ---------------------------------------------------------------------------


def test_exact_title_returns_a_card(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    fake = FakeClient([FakeResponse(page_payload())])
    entity = run(EntityContextService(settings=settings, client=fake), "Huế")

    assert entity is not None
    assert entity.title == "Huế"
    assert entity.description == "thành phố trực thuộc trung ương của Việt Nam"
    assert entity.url == "https://vi.wikipedia.org/wiki/Hu%E1%BA%BF"
    assert entity.qid == "Q36399"
    assert entity.lang == "vi"
    assert entity.license == "CC BY-SA 4.0"

    call = fake.calls[0]
    assert call["url"] == "https://vi.wikipedia.org/w/api.php"
    assert call["params"]["titles"] == "Huế"
    assert call["params"]["redirects"] == "1"
    assert call["params"]["explaintext"] == "1"
    assert call["headers"]["User-Agent"].startswith("IVAN/")


def test_title_is_case_insensitive_but_diacritics_matter() -> None:
    assert titles_match("huế", "Huế", [])
    assert not titles_match("hue", "Huế", [])


def test_missing_page_is_not_an_entity(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    payload = page_payload(title="Hue", missing=True)
    payload["query"]["pages"][0].pop("extract")
    fake = FakeClient([FakeResponse(payload)])
    assert run(EntityContextService(settings=settings, client=fake), "hue") is None


def test_disambiguation_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    payload = page_payload(
        title="Hòa",
        extract="Hòa có thể là tên của nhiều thứ khác nhau trong tiếng Việt.",
        pageprops={"disambiguation": "", "wikibase_item": "Q10770894"},
    )
    fake = FakeClient([FakeResponse(payload)])
    assert run(EntityContextService(settings=settings, client=fake), "Hòa") is None


def test_redirect_source_matches_but_an_unrelated_target_does_not() -> None:
    assert titles_match("Sài Gòn", "Thành phố Hồ Chí Minh", [{"from": "Sài Gòn"}])
    assert not titles_match("Sài Gòn", "Hà Nội", [{"from": "Thủ đô"}])
    assert not titles_match("Sài Gòn", "Hà Nội", "not-a-list")


def test_foreign_url_is_rejected() -> None:
    assert safe_url("https://vi.wikipedia.org/wiki/Hu%E1%BA%BF", "vi") is not None
    assert safe_url("https://evil.example/wiki/Hue", "vi") is None
    assert safe_url("http://vi.wikipedia.org/wiki/Hue", "vi") is None
    assert safe_url(None, "vi") is None


def test_short_or_empty_extract_is_not_enough(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    fake = FakeClient([FakeResponse(page_payload(extract="Huế."))])
    assert run(EntityContextService(settings=settings, client=fake), "Huế") is None


def test_wrong_namespace_is_rejected() -> None:
    payload = page_payload(ns=6, title="File:Huế.jpg")
    assert (
        parse_page(payload, label="File:Huế.jpg", lang="vi", max_extract_chars=600)
        is None
    )


# ---------------------------------------------------------------------------
# Extract shape
# ---------------------------------------------------------------------------


def test_extract_is_cut_on_a_sentence_boundary() -> None:
    text = "Câu một ngắn. " * 40
    result = clean_extract(text, 120)
    assert len(result) <= 120
    assert result.endswith(".")
    assert "Câu" in result


def test_extract_without_a_sentence_end_gets_an_ellipsis() -> None:
    result = clean_extract("từ " * 200, 60)
    assert len(result) <= 60
    assert result.endswith("…")


# ---------------------------------------------------------------------------
# Cache, budget, failure
# ---------------------------------------------------------------------------


def test_missing_page_is_cached_negatively(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    payload = page_payload(title="Hue", missing=True)
    payload["query"]["pages"][0].pop("extract")
    fake = FakeClient([FakeResponse(payload)])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "hue") is None
    assert run(service, "hue") is None
    assert len(fake.calls) == 1


def test_transport_failure_is_not_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    fake = FakeClient([RuntimeError("boom"), FakeResponse(page_payload())])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "Huế") is None
    entity = run(service, "Huế")
    assert entity is not None
    assert len(fake.calls) == 2


def test_http_error_is_not_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    fake = FakeClient([FakeResponse({}, status_code=503), FakeResponse(page_payload())])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "Huế") is None
    assert run(service, "Huế") is not None


def test_malformed_json_is_a_miss(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)

    class BrokenResponse(FakeResponse):
        def json(self) -> Any:
            raise ValueError("not json")

    fake = FakeClient([BrokenResponse({})])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "Huế") is None
    assert len(fake.calls) == 1


def test_daily_fetch_cap_stops_a_second_label(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch, ENTITY_CONTEXT_DAILY_FETCH_LIMIT=1)
    fake = FakeClient([FakeResponse(page_payload()), FakeResponse(page_payload())])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "Huế") is not None
    assert run(service, "Sài Gòn") is None
    assert len(fake.calls) == 1


def test_cached_card_costs_no_daily_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch, ENTITY_CONTEXT_DAILY_FETCH_LIMIT=1)
    fake = FakeClient([FakeResponse(page_payload())])
    service = EntityContextService(settings=settings, client=fake)

    assert run(service, "Huế") is not None
    assert run(service, "huế") is not None
    assert len(fake.calls) == 1


# ---------------------------------------------------------------------------
# Guards that never touch the network
# ---------------------------------------------------------------------------


def test_disabled_feature_makes_no_call(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "ENTITY_CONTEXT_ENABLED", False)
    fake = FakeClient([FakeResponse(page_payload())])
    assert run(EntityContextService(settings=settings, client=fake), "Huế") is None
    assert fake.calls == []


def test_language_whitelist_blocks_other_editions(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = enabled_settings(monkeypatch)
    fake = FakeClient([FakeResponse(page_payload())])
    assert run(EntityContextService(settings=settings, client=fake), "Huế", "ja") is None
    assert fake.calls == []


def test_label_shape_is_enforced() -> None:
    assert candidate_label("Huế", max_chars=80) == "Huế"
    assert candidate_label("  Huế.  ", max_chars=80) == "Huế"
    assert candidate_label("12:34", max_chars=80) is None
    assert candidate_label("một hai ba bốn năm sáu bảy tám chín", max_chars=80) is None
    assert candidate_label("x" * 81, max_chars=80) is None
    assert candidate_label("", max_chars=80) is None


# ---------------------------------------------------------------------------
# The HTTP contract
# ---------------------------------------------------------------------------


def test_route_returns_the_card(api) -> None:
    _, client = api([FakeResponse(page_payload())])

    body = client.get("/api/entities/context", params={"q": "Huế", "lang": "vi"}).json()
    assert body["entity"]["title"] == "Huế"
    assert body["entity"]["qid"] == "Q36399"


def test_route_hides_a_miss(api) -> None:
    _, client = api([FakeResponse(page_payload(title="Hue", missing=True))])
    body = client.get("/api/entities/context", params={"q": "hue"}).json()
    assert body == {"entity": None}


def test_route_rate_limit_is_per_ip(api, monkeypatch: pytest.MonkeyPatch) -> None:
    fake, client = api(
        [FakeResponse(page_payload()), FakeResponse(page_payload())],
        ENTITY_CONTEXT_RATE_LIMIT_PER_MINUTE=1,
    )
    first = client.get("/api/entities/context", params={"q": "Huế"})
    second = client.get("/api/entities/context", params={"q": "Huế"})

    assert first.status_code == 200
    assert second.status_code == 429
    assert second.json()["detail"] == "rate_limited"
    assert second.headers["Retry-After"]
    assert len(fake.calls) == 1


def test_features_probe_follows_the_flag(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "ENTITY_CONTEXT_ENABLED", False)
    assert client.get("/api/features").json() == {"entity_context": False}
    monkeypatch.setattr(settings, "ENTITY_CONTEXT_ENABLED", True)
    assert client.get("/api/features").json() == {"entity_context": True}
