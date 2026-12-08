# ADR 0020 — Sourced context, only when Wikipedia has it

## Status

Accepted 2026-12-08 — implemented behind `ENTITY_CONTEXT_ENABLED=false`, so the
feature is invisible until the owner turns it on.

## Context

The map explains the lecture; it does not explain the words the lecture uses.
A learner who meets *Huế*, *GDP*, *entropy* or *Sài Gòn* in a node has to leave
the workspace to find out what it is, and the question usually arrives at the
exact moment the node is selected.

The obvious answer — ask the AI that already writes the map — is wrong here:

1. It is a second provider call per node, with no cache and no source.
2. A model can be plausible and wrong. The product already refuses unsourced
   map content (ADR 0017); an invented paragraph about Huế would contradict
   that rule in the one place a learner is most likely to believe it.
3. It would silently mix generated text into a study tool whose promise is "the
   map is built from *this* lecture". A node context is not from the lecture.

The honest version is small: if an encyclopedia has a real article whose title
is exactly the node label, show a short extract, attribute it, link to it, and
otherwise show nothing. Wikipedia is the appropriate source because it is
public, citable, multilingual, and has an API with a stable licence. The node
drawer already exists (`sheet sheet--node` in `Workspace`), so this adds a
section, not a screen.

## Decision

### A card in the node drawer, opened on request

The card lives at the bottom of the right node drawer, after the caption
evidence. It is **not** loaded when the drawer opens. The learner sees one
quiet action, `Tra bối cảnh`, the same shape as `Xem bằng chứng`, and only that
click sends a label anywhere.

Reasons for the explicit click:

- The label may be a custom rename, not lecture content. Clicking is the
  consent step for sending it to a third party.
- Most nodes are phrases, not entities. Guessing on every selection means
  pointless traffic and silly cards for *Ví dụ* or *Kết luận*.
- A request that is never made cannot produce an empty box.

The action is hidden when the label fails a cheap shape test (2–80 characters,
at most 8 words, contains a letter, is not purely a timestamp) or is one of a
tiny bilingual set of structural labels (`Ví dụ`, `Kết luận`, `Tổng quan`,
`Bài tập`, `Chương`, `Phần`, `Introduction`, `Conclusion`, `Summary`,
`Example`, `Exercise`). The list is deliberately short; it exists to keep the
feature credible, not to classify.

`SharedProject` has no node drawer today and is not changed. The workspace
drawer is the only place a node can be edited, so it is the only place the card
belongs in v1.

### Exact title, or nothing

`GET /api/entities/context?q=<label>&lang=vi` is a server-side proxy. It does
one MediaWiki query and never a fuzzy search:

```text
GET https://{lang}.wikipedia.org/w/api.php
    ?action=query&format=json&formatversion=2
    &titles={label}
    &redirects=1
    &prop=extracts|description|pageprops|info
    &inprop=url&exintro=1&explaintext=1
```

`redirects=1` follows an alias, but the label must still match the final title
**or** the redirect source; an unrelated target is rejected. The card is shown
only when all of these hold:

| check | rule |
| --- | --- |
| namespace | `ns == 0` (article namespace only) |
| existence | page is not `missing` / `invalid` |
| disambiguation | `pageprops.disambiguation` is absent (an empty string still counts as present) |
| title match | label equals the final title or a redirect source, NFC + casefold |
| substance | plain-text intro is at least 40 characters |
| language | `lang` is in `ENTITY_CONTEXT_LANGS` (default `vi,en`) |

There is no "did you mean", no search fallback and no candidate list. Guessing
between *Huế* the city and *hue* the colour property is exactly how a study
tool loses trust.

### Diacritics are part of the identity

Search normalises accents away on purpose (ADR 0016: people type `tong quan`).
Entity resolution must not. The comparison is NFC + casefold only, so `Huế` and
`huế` are the city while `hue` is not:

- `Huế` → `vi.wikipedia.org/wiki/Huế` (Q36399) — card.
- `huế` → MediaWiki capitalises the first letter — same page — card.
- `hue` on a Vietnamese map → no page titled `Hue` on viwiki — **no card**.
- `Hue` on an English map → `en.wikipedia.org/wiki/Hue` (Q372948, *property of a
  color*), not the city. The English word means the colour; the city is spelled
  `Huế`. That is the correct sourced answer for that label.

The language follows the map's own text: `output_language`, or the caption
language when the learner chose "theo ngôn ngữ phụ đề". Only `vi` and `en` are
enabled in v1; any other result hides the action rather than pretending an
English article explains a Japanese label.

### What the card contains

Text only, in v1. Thumbnails are left out: they invite hotlinking, add a second
licence surface and make a calm drawer noisy.

| field | shown |
| --- | --- |
| `title` | heading of the card |
| `description` | the one-line Wikidata/Wikipedia description, muted |
| `extract` | plain-text intro, capped at 600 characters on a sentence boundary |
| `url` | `Đọc bài trên Wikipedia`, new tab, `rel="noopener noreferrer"` |
| `license` | `Nguồn: Wikipedia · CC BY-SA 4.0` |

The response also carries `qid` and `lang`; `qid` is for cache identity and
tests, never rendered.

```json
{
  "entity": {
    "title": "Huế",
    "description": "thành phố trực thuộc trung ương của Việt Nam",
    "extract": "Huế là một trong chín thành phố trực thuộc trung ương…",
    "url": "https://vi.wikipedia.org/wiki/Hu%E1%BA%BF",
    "lang": "vi",
    "qid": "Q36399",
    "license": "CC BY-SA 4.0"
  }
}
```

No result is an empty card: the API answers `{"entity": null}` with status 200.
The frontend hides the row on `null`; it never renders a placeholder, a spinner
box or an error banner. A loading line appears only inside the row the learner
already clicked, so the drawer does not jump.

### Cache, budget, failure

The proxy is anonymous and public like `/youtube/search`, so it needs its own
budget:

| setting | default | meaning |
| --- | --- | --- |
| `ENTITY_CONTEXT_ENABLED` | `false` | owner enables the whole feature |
| `ENTITY_CONTEXT_LANGS` | `vi,en` | allowed MediaWiki language editions |
| `ENTITY_CONTEXT_TIMEOUT_SECONDS` | `4` | one request, no retry |
| `ENTITY_CONTEXT_CACHE_TTL_SECONDS` | `86400` | positive result, keyed by lang + label |
| `ENTITY_CONTEXT_NEGATIVE_TTL_SECONDS` | `3600` | "no article" is remembered too |
| `ENTITY_CONTEXT_RATE_LIMIT_PER_MINUTE` | `30` | per client IP, all requests |
| `ENTITY_CONTEXT_DAILY_FETCH_LIMIT` | `2000` | upstream fetches per UTC day, process-wide |
| `ENTITY_CONTEXT_MAX_LABEL_CHARS` | `80` | hard cap |
| `ENTITY_CONTEXT_MAX_EXTRACT_CHARS` | `600` | hard cap |
| `ENTITY_CONTEXT_USER_AGENT` | `IVAN/1.0 (+https://github.com/KivicDu/yt-mindmap)` | descriptive, required by Wikimedia |

- In-memory `OrderedDict`, 500 entries, bounded in both directions; a cache hit
  is served without touching the daily counter.
- Concurrent identical labels share one upstream fetch (single-flight).
- The `lang` value is checked against the whitelist **before** it becomes a
  hostname, so a caller cannot turn the proxy into a request for another host.
- Timeout, 429, 5xx, malformed JSON or a missing field all collapse to
  `{"entity": null}`. Failures are logged as a count and status, never with the
  label, the URL query or the response body.
- The cache is per process, like the session store. A multi-worker deployment
  repeats a lookup once per worker; that is acceptable at 2,000 fetches/day and
  is noted rather than solved with Redis now.

No database table and no migration: the card is reproducible and is not study
data. It is never written into the project, the map markdown or the autosave.

### Privacy and licence

Sent upstream: the label, the language and a generic user agent. Not sent: the
note, the node id, the transcript, the title, the session id, the user id, the
email, cookies or the referrer. The upstream service sees the server's IP, not
the learner's.

Because the click is explicit, a learner who renames a node to something
personal and then asks for context has chosen to send that string; the product
scope states this when the feature ships rather than papering over it.

Wikipedia extracts are CC BY-SA 4.0. The card always shows the attribution and
the link to the article. The extract stays in the read-only card: it is not fed
back to the AI, not merged into the map, and not included in markdown/PDF
exports, because mixing CC BY-SA text into the learner's map would put the
share-alike obligation on their own notes.

### Copy

| state | text |
| --- | --- |
| action | `Tra bối cảnh` |
| loading | `Đang tra bối cảnh…` |
| source | `Nguồn: Wikipedia · CC BY-SA 4.0` |
| link | `Đọc bài trên Wikipedia` |
| disabled feature | nothing (the action is absent) |
| no article / error | nothing (the row disappears) |

The word "AI" does not appear: there is no model in this path.

## Tests

- `tests/test_entity_context.py` — exact title resolves (title, description,
  extract, url, qid); `Hue` on vi is a miss; disambiguation is rejected; a
  redirect source matches but an unrelated redirect target does not; missing
  page is a negative cached result with no second fetch; the extract is cut at
  a sentence boundary and never exceeds the cap; timeout/5xx/bad JSON return
  `null` without raising; flag off makes no network call; the per-IP limiter
  and daily fetch cap stop upstream traffic; the request carries only the
  documented parameters and a descriptive user agent.
- Frontend `entityContext.test.ts` — typed response, the caller's abort signal
  is forwarded and an aborted request maps to `null`, non-200 maps to `null`,
  and the label filter rejects timestamps, long strings and structural labels.
- No test opens a socket: the HTTP client is injected and faked, like
  `test_video_visuals.py` and `test_youtube_search.py`.

## Consequences

- The feature is invisible until the owner sets `ENTITY_CONTEXT_ENABLED=true`.
  When Wikipedia is unreachable or the budget is spent, it degrades to absent,
  not to an error.
- Coverage is honest but sparse: an exact title is required, so a node label
  that is a paraphrase, a plural or a typo gets no card. That is the trade for
  never showing the wrong Huế.
- Only Vietnamese and English maps are supported at first; extending to another
  language is a config line once someone checks the exact-title behaviour there.
- The card is a convenience, not a citation for the lecture. It is visually
  separate from the caption evidence, which remains the only proof of what the
  lecture said.
- Because nothing is persisted, there is no migration and no deletion path; the
  only state is a process-local cache that disappears on restart.
