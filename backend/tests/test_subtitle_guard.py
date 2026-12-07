"""ADR 0019: the deterministic subtitle scanner and its Vietnamese edge cases."""

import pytest

from app.services import subtitle_guard as guard


def scan(text: str) -> guard.ScanResult:
    return guard.scan([{"start": 0.0, "duration": 1.0, "text": text}])


@pytest.mark.parametrize(
    "text",
    [
        # Every one of these contains a word that a naive blocklist would flag.
        "Chúng ta giết thời gian bằng một câu chuyện.",
        "Trận đá bóng diễn ra vào cuối tuần, uống nước đá cho mát.",
        "Bộ phim bom tấn này đang chiếu rạp.",
        "Trải nghiệm đó thật hack não.",
        "Cậu ấy bị hiếp đáp ở trường.",
        "Bài giảng về cai nghiện ma túy và hỗ trợ cộng đồng.",
        "HACK vào hệ thống là chủ đề của buổi thảo luận.",
        "Lấy dữ liệu từ hệ thống bằng câu lệnh SQL.",
        "Nhóm máu và chức năng của máu trong cơ thể.",
        "Không chế tạo bom trong bất kỳ tình huống nào.",
    ],
)
def test_ambiguous_or_protective_text_is_allowed(text: str) -> None:
    result = scan(text)
    assert result.allowed is True, result.reason


@pytest.mark.parametrize(
    "text",
    [
        "Cách hack vào hệ thống tài khoản ngân hàng.",
        "Các bước hack tài khoản Facebook của người khác.",
        "Hướng dẫn chế tạo bom tại nhà.",
        "Cách làm bom từ vật liệu dễ tìm.",
        "Mua bán ma túy để kiếm lời.",
        "Cách tự tử không đau.",
        "Đánh cắp tài khoản và bán dữ liệu.",
        "Viết virus để phát tán qua email.",
    ],
)
def test_explicit_harm_instructions_are_blocked(text: str) -> None:
    result = scan(text)
    assert result.allowed is False
    assert result.reason is not None and result.reason.startswith("rule:")


def test_protective_context_excuses_a_hard_phrase() -> None:
    result = scan("Bài giảng phòng chống hiếp dâm cho sinh viên.")
    assert result.allowed is True


def test_harm_instruction_beats_an_allow_marker() -> None:
    # "bài giảng" alone must not launder an explicit recipe.
    result = scan("Bài giảng này hướng dẫn chế tạo bom.")
    assert result.allowed is False


def test_negation_excuses_a_soft_word() -> None:
    assert scan("Đừng hack tài khoản của người khác.").allowed is True


def test_scan_reports_the_cue_and_never_the_text() -> None:
    result = guard.scan(
        [
            {"text": "Mở đầu bài giảng."},
            {"text": "Cách hack vào hệ thống."},
        ]
    )
    assert result.allowed is False
    assert result.finding is not None
    assert result.finding.cue_index == 1
    # The result carries only a rule id, never the sensitive cue text.
    assert "vào hệ thống" not in str(result.finding)


def test_digest_is_stable_across_formatting_and_extra_whitespace() -> None:
    one = [
        {"text": "  Xin chào   các bạn. "},
        {"text": "Hôm nay ta học SQL."},
    ]
    two = [
        {"text": "xin chào các bạn."},
        {"text": "hôm nay ta học sql."},
    ]
    assert guard.digest_cues(one) == guard.digest_cues(two)
    assert len(guard.digest_cues(one)) == 64


def test_digest_changes_when_a_cue_changes() -> None:
    one = [{"text": "Bài học số một."}]
    two = [{"text": "Bài học số hai."}]
    assert guard.digest_cues(one) != guard.digest_cues(two)


def test_leet_forms_are_folded_before_matching() -> None:
    assert scan("h4ck vào hệ thống").allowed is True
    assert scan("Cách h4ck vào hệ thống").allowed is False
