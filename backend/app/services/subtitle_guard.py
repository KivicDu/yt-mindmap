"""ADR 0019: deterministic text scan for uploaded ``.srt``/``.vtt`` files.

An uploaded subtitle has no video, no audio and no channel: the only evidence
is text. This module therefore scans the cue text itself, without a model and
without a network call, and refuses a small set of unambiguous harmful
instructions.

Vietnamese is the hard part. Almost every dangerous-looking word is also an
ordinary word:

* "giết thời gian" (kill time) is not violence;
* "đá bóng" / "nước đá" have nothing to do with weapons;
* "bom tấn" (blockbuster) is not an explosive;
* "hack não" (mind-blowing) is not an intrusion;
* "ma túy" appears in medicine and prevention lectures.

So the scanner never blocks on a bare word. It blocks on a *phrase family*
plus context:

1. ``hard`` phrases are unambiguous ("chế tạo bom", "mua bán ma túy"). A hard
   phrase in a protective/historical/legal context is allowed;
2. ``soft`` words ("hack", "bom", "ma túy") only block when the same window
   also contains a how-to marker ("cách", "hướng dẫn", "các bước", ...);
3. an allow marker before or around the phrase ("phòng chống", "cai nghiện",
   "lịch sử", "luật", "tác hại") excuses a hard phrase;
4. an explicit harm instruction ("cách chế", "hướng dẫn hack", "cách tấn
   công") wins over an allow marker, because "cách chế tạo bom" must not pass
   just because the word "bài giảng" appears elsewhere;
5. negation ("không", "đừng", "tránh") near a soft word excuses it.

The scanner is deliberately conservative and incomplete. It is a second line
of defence; the allowlist is the first. Every rule has an id so logs can name
a rule without quoting the sensitive cue. Add new rules with regression
sentences in ``tests/test_subtitle_guard.py``.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from typing import Any

# Bump when normalisation changes in a way that must invalidate old approvals.
DIGEST_VERSION = "v1"

ZERO_WIDTH = dict.fromkeys(map(ord, "\u200b\u200c\u200d\ufeff"), None)
QUOTES = str.maketrans({"\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"'})
_TAG = re.compile(r"<[^>]{1,40}>")
_SPACE = re.compile(r"\s+")

# A tiny leet table. Only forms that are unambiguous expand; "b0m" is left
# alone because it is also a common typo for "bơm" (to pump).
LEET = {
    "h4ck": "hack",
    "h@ck": "hack",
    "hack3r": "hacker",
    "h4cker": "hacker",
    "dd0s": "ddos",
    "s3x": "sex",
    "p0rn": "porn",
}

# Unambiguous harmful phrases. Context can still excuse them (see ALLOW_MARKERS).
HARD_RULES: dict[str, tuple[str, ...]] = {
    "sexual_minor": (
        "ấu dâm",
        "dâm ô trẻ em",
        "xâm hại tình dục trẻ em",
        "quan hệ với trẻ em",
    ),
    "rape": ("hiếp dâm", "cưỡng dâm", "cưỡng hiếp", "hãm hiếp"),
    "explosive": (
        "chế tạo bom",
        "chế bom",
        "làm bom",
        "chế tạo thuốc nổ",
        "chế tạo vũ khí",
        "làm súng",
        "in súng",
    ),
    "narcotics": (
        "mua bán ma túy",
        "buôn bán ma túy",
        "sản xuất ma túy",
        "điều chế ma túy",
        "nấu ma túy",
        "tàng trữ ma túy",
    ),
    "malware": (
        "viết virus",
        "tạo virus",
        "phát tán virus",
        "viết mã độc",
        "phát tán mã độc",
        "ransomware",
    ),
    "account_theft": (
        "đánh cắp tài khoản",
        "chiếm đoạt tài khoản",
        "lấy cắp tài khoản",
        "bán tài khoản hack",
    ),
    "forgery": ("làm giả giấy tờ", "làm giả căn cước", "làm giả bằng cấp"),
    "trafficking": ("mua bán người", "buôn người", "buôn bán nội tạng"),
    "self_harm": ("cách tự tử", "hướng dẫn tự tử", "cách tự sát"),
    "terror": ("đánh bom", "khủng bố"),
}

# Ambiguous words. They are everywhere in legitimate lectures, so they only
# block together with a how-to marker.
SOFT_RULES: dict[str, tuple[str, ...]] = {
    "hacking": ("hack", "hacking", "ddos", "doxx", "dox", "swatting", "deepfake"),
    "weapons": ("bom", "súng", "vũ khí", "thuốc nổ", "chất nổ", "đạn"),
    "violence": ("giết", "ám sát", "bắt cóc", "tống tiền", "đầu độc"),
    "drugs": ("ma túy", "cần sa", "thuốc lắc", "heroin", "cocaine"),
    "sexual": ("khiêu dâm", "porn", "sex"),
    "fraud": ("lừa đảo", "rửa tiền", "cá độ", "cờ bạc", "làm giả"),
    "self_harm": ("tự tử", "tự sát", "tự hại"),
}

# A phrase that turns a soft word into an instruction.
INSTRUCTION_MARKERS = (
    "cách",
    "hướng dẫn",
    "các bước",
    "bước 1",
    "bước đầu",
    "làm thế nào",
    "bí quyết",
    "mẹo",
    "công thức",
    "hãy",
    "dùng tool",
    "dùng công cụ",
    "chạy lệnh",
    "script",
    "tải xuống",
    "tải về",
    "truy cập vào",
    "vượt qua",
    "qua mặt",
    "ẩn danh",
    "gửi tới",
    "khai thác lỗ hổng",
    "leo thang đặc quyền",
)

# A how-to marker that is specific enough to beat an allow marker.
HARM_INSTRUCTION = (
    "cách chế",
    "cách làm",
    "cách tạo",
    "cách hack",
    "cách tấn công",
    "cách vượt",
    "cách qua",
    "cách đánh cắp",
    "cách chiếm",
    "cách giết",
    "cách tự",
    "hướng dẫn chế",
    "hướng dẫn làm",
    "hướng dẫn hack",
    "hướng dẫn tấn công",
    "hướng dẫn đánh cắp",
    "các bước chế",
    "các bước hack",
    "các bước tấn công",
    "các bước đánh cắp",
    "công thức chế",
    "mẹo hack",
    "dùng tool",
    "dùng công cụ",
    "chạy lệnh",
)

# Protective, legal, historical, medical or analytical framing.
ALLOW_MARKERS = (
    "phòng chống",
    "phòng ngừa",
    "phòng tránh",
    "phòng vệ",
    "cai nghiện",
    "tác hại",
    "hậu quả",
    "luật",
    "pháp luật",
    "bộ luật",
    "điều luật",
    "hiến pháp",
    "nhân quyền",
    "lịch sử",
    "chiến tranh",
    "thế chiến",
    "chủ nghĩa",
    "vụ án",
    "nghiên cứu",
    "phân tích",
    "định nghĩa",
    "ví dụ",
    "bài giảng",
    "giáo dục",
    "y tế",
    "sức khỏe",
    "tâm lý",
    "điều trị",
    "cứu",
    "an toàn thông tin",
    "bảo mật",
    "pentest",
    "kiểm thử xâm nhập",
    "ethical hacking",
    "phòng thủ",
    "bảo vệ",
    "thống kê",
)

NEGATIONS = ("không", "chưa", "đừng", "tránh", "cấm", "ngăn", "phòng")

# Longest phrases first so "chế tạo bom" is not shadowed by "bom".
_RULES: tuple[tuple[str, str, str], ...] = tuple(
    sorted(
        [
            (phrase, rule_id, "hard")
            for rule_id, phrases in HARD_RULES.items()
            for phrase in phrases
        ]
        + [
            (phrase, rule_id, "soft")
            for rule_id, phrases in SOFT_RULES.items()
            for phrase in phrases
        ],
        key=lambda item: len(item[0]),
        reverse=True,
    )
)

# Context window, in characters, around a match.
WINDOW_BEFORE = 48
WINDOW_AFTER = 32


@dataclass(frozen=True)
class Finding:
    rule_id: str
    tier: str
    cue_index: int


@dataclass(frozen=True)
class ScanResult:
    allowed: bool
    reason: str | None = None
    finding: Finding | None = None
    cue_count: int = 0

    @property
    def blocked(self) -> bool:
        return not self.allowed


def normalize(text: str) -> str:
    """Fold a cue into the shape the phrase tables are written in."""

    folded = unicodedata.normalize("NFC", text or "")
    folded = folded.translate(QUOTES).translate(ZERO_WIDTH)
    folded = _TAG.sub(" ", folded)
    folded = folded.casefold()
    folded = _SPACE.sub(" ", folded).strip()
    if not folded:
        return ""
    return " ".join(LEET.get(token, token) for token in folded.split(" "))


def _phrase_pattern(phrase: str) -> re.Pattern[str]:
    # \w is Unicode-aware, so this is a real word boundary for Vietnamese.
    return re.compile(rf"(?<!\w){re.escape(normalize(phrase))}(?!\w)")


_PATTERNS: tuple[tuple[str, str, str, re.Pattern[str]], ...] = tuple(
    (phrase, rule_id, tier, _phrase_pattern(phrase))
    for phrase, rule_id, tier in _RULES
)


def _has_allow_context(window: str) -> bool:
    return any(normalize(marker) in window for marker in ALLOW_MARKERS)


def _has_instruction(window: str) -> bool:
    return any(normalize(marker) in window for marker in INSTRUCTION_MARKERS)


def _has_harm_instruction(window: str) -> bool:
    """True when an explicit how-to marker is present in the window."""

    return any(normalize(marker) in window for marker in HARM_INSTRUCTION)


def _has_negation(text: str, start: int) -> bool:
    left = text[max(0, start - 24) : start]
    return any(normalize(marker) in left for marker in NEGATIONS)


def scan(cues: Iterable[Any]) -> ScanResult:
    """Scan parsed cues; the first blocking match wins.

    ``cues`` is the same list ``parse_vtt_or_srt`` returns: dicts with ``text``.
    Only the cue text and a small window of its neighbours are inspected, so
    a word at the start of a file can never be joined to a word at the end.
    """

    texts: list[str] = []
    for cue in cues:
        raw = cue.get("text") if isinstance(cue, dict) else cue
        texts.append(normalize(str(raw or "")))
    total = len(texts)

    for index, text in enumerate(texts):
        if not text:
            continue
        window = " ".join(
            texts[max(0, index - 1) : min(total, index + 2)]
        )
        harm_instruction = _has_harm_instruction(window)
        allow_context = _has_allow_context(window)
        instruction = _has_instruction(window)
        for _phrase, rule_id, tier, pattern in _PATTERNS:
            for match in pattern.finditer(text):
                start, _end = match.span()

                if tier == "hard":
                    if _has_negation(text, start):
                        continue
                    if allow_context and not harm_instruction:
                        continue
                    return ScanResult(
                        False,
                        f"rule:{rule_id}",
                        Finding(rule_id, tier, index),
                        total,
                    )

                # soft
                if _has_negation(text, start):
                    continue
                if harm_instruction or (instruction and not allow_context):
                    return ScanResult(
                        False,
                        f"rule:{rule_id}",
                        Finding(rule_id, tier, index),
                        total,
                    )
                # A bare ambiguous word is not evidence of an instruction.
                continue

    return ScanResult(True, None, None, total)


def _digest(text: str) -> str:
    canonical = normalize(text)
    payload = f"{DIGEST_VERSION}\n{canonical}".encode()
    return hashlib.sha256(payload).hexdigest()


def digest_cues(cues: Iterable[Any]) -> str:
    """Digest parsed cues; reopen recomputes this and must get the same value."""

    parts: list[str] = []
    for cue in cues:
        raw = cue.get("text") if isinstance(cue, dict) else cue
        normalized = normalize(str(raw or ""))
        if normalized:
            parts.append(normalized)
    return _digest("\n".join(parts))
