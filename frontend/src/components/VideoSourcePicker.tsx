import { t } from '../lib/i18n'
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react'
import {
  formatDuration,
  searchYouTube,
  summarizeSearchFit,
  type VideoSearchResult,
} from '../lib/youtubeSearch'
import './VideoSourcePicker.css'

const MODE_KEY = 'ytm-source-mode'

type SourceMode = 'search' | 'link'

function readMode(): SourceMode {
  try {
    return window.localStorage.getItem(MODE_KEY) === 'link' ? 'link' : 'search'
  } catch {
    return 'search'
  }
}

function storeMode(mode: SourceMode) {
  try {
    window.localStorage.setItem(MODE_KEY, mode)
  } catch {
    // A blocked storage API must not stop the learner from picking a video.
  }
}

interface VideoSourcePickerProps {
  disabled?: boolean
  /** Validation message for the pasted link. */
  error?: string
  linkValue: string
  linkInputRef?: RefObject<HTMLInputElement | null>
  onLinkChange: (value: string) => void
  onClearError?: () => void
  onSubmitLink: () => void
  onPick: (url: string) => void
  onUpload: () => void
}

/**
 * One input, two ways in. Search is the default (ADR 0016); the toggle swaps
 * the same slot to a paste-link field so a learner never sees two boxes
 * competing for attention. The SRT/VTT upload stays a small icon.
 */
export default function VideoSourcePicker({
  disabled = false,
  error = '',
  linkValue,
  linkInputRef,
  onLinkChange,
  onClearError,
  onSubmitLink,
  onPick,
  onUpload,
}: VideoSourcePickerProps) {
  const [mode, setMode] = useState<SourceMode>(readMode)
  const [query, setQuery] = useState('')
  const [searchedQuery, setSearchedQuery] = useState('')
  const [results, setResults] = useState<VideoSearchResult[]>([])
  const [nextPage, setNextPage] = useState<string | null>(null)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [notice, setNotice] = useState('')

  const wrapperRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapperRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  useEffect(() => () => abortRef.current?.abort(), [])

  // Focus follows an explicit mode switch, not the first paint: on a phone the
  // initial focus would pop the keyboard before the learner asked for it.
  const firstModeRender = useRef(true)
  useEffect(() => {
    if (firstModeRender.current) {
      firstModeRender.current = false
      return
    }
    if (mode === 'search') searchRef.current?.focus()
    else linkInputRef?.current?.focus()
  }, [mode, linkInputRef])

  const runSearch = async (term: string, pageToken?: string, append = false) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setSearchError('')
    setOpen(true)
    try {
      const data = await searchYouTube(term, pageToken, controller.signal)
      if (controller.signal.aborted) return
      if (data.unavailable) {
        setResults([])
        setNextPage(null)
        setSearchError(
          data.message ?? t("Tìm kiếm chưa sẵn sàng. Bạn vẫn có thể dán link YouTube."),
        )
        return
      }
      setResults((current) => (append ? [...current, ...data.items] : data.items))
      setNextPage(data.next_page_token)
      setNotice(
        data.items.length === 0 && !append
          ? t("Không tìm thấy video nào khớp. Thử từ khoá khác hoặc dán link video.")
          : '',
      )
    } catch {
      if (!controller.signal.aborted) {
        setSearchError(t("Không kết nối được với YouTube. Bạn vẫn có thể dán link video."))
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const term = query.trim()
    if (term.length < 2) {
      setSearchError(t("Nhập ít nhất 2 ký tự để tìm video."))
      setNotice('')
      setOpen(true)
      return
    }
    setSearchedQuery(term)
    setNotice('')
    void runSearch(term)
  }

  const pick = (result: VideoSearchResult) => {
    onPick(result.url)
    setOpen(false)
    setQuery('')
    setResults([])
    setNextPage(null)
    abortRef.current?.abort()
  }

  const toggleMode = () => {
    const next = mode === 'search' ? 'link' : 'search'
    if (next === 'search') onClearError?.()
    setMode(next)
    storeMode(next)
    setOpen(false)
    setSearchError('')
    setNotice('')
  }

  const fitSummary = summarizeSearchFit(results)

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' && open) {
      event.stopPropagation()
      setOpen(false)
      abortRef.current?.abort()
    }
  }

  return (
    <div className="source-picker" ref={wrapperRef} onKeyDown={onKeyDown}>
      <div className={`source-picker__field${open && mode === 'search' ? ' is-open' : ''}`}>
        {mode === 'search' ? (
          <form className="source-picker__form" role="search" onSubmit={onSearch}>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.6" cy="8.6" r="5.4" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="m12.7 12.7 4 4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <label className="sr-only" htmlFor="source-search">
              {t("Tìm video YouTube")}
            </label>
            <input
              id="source-search"
              ref={searchRef}
              type="search"
              value={query}
              maxLength={100}
              autoComplete="off"
              placeholder={t("Tìm bài giảng trên YouTube")}
              disabled={disabled}
              aria-controls="source-results"
              aria-expanded={open}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => {
                if (results.length > 0 || searchError || notice) setOpen(true)
              }}
            />
            <button
              className="source-picker__go"
              type="submit"
              disabled={disabled || loading}
            >
              {loading ? t("Đang tìm…") : t("Tìm")}
            </button>
          </form>
        ) : (
          <form
            className="source-picker__form"
            onSubmit={(event) => {
              event.preventDefault()
              onSubmitLink()
            }}
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M8.2 11.8 11.8 8.2M7.4 5.8l1.2-1.2a3.4 3.4 0 1 1 4.8 4.8l-1.2 1.2M12.6 14.2l-1.2 1.2a3.4 3.4 0 1 1-4.8-4.8l1.2-1.2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <label className="sr-only" htmlFor="source-link">
              Link YouTube
            </label>
            <input
              id="source-link"
              ref={linkInputRef}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              placeholder={t("Dán link YouTube hoặc ID video")}
              value={linkValue}
              disabled={disabled}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'source-error' : undefined}
              onChange={(event) => onLinkChange(event.target.value)}
            />
            <button className="source-picker__go" type="submit" disabled={disabled}>
              {t("Mở")}
            </button>
          </form>
        )}

        <button
          className="source-picker__icon"
          type="button"
          aria-label={
            mode === 'search'
              ? t("Chuyển sang dán link YouTube")
              : t("Chuyển sang tìm kiếm YouTube")
          }
          title={mode === 'search' ? t("Dán link YouTube") : t("Tìm kiếm YouTube")}
          aria-pressed={mode === 'link'}
          onClick={toggleMode}
        >
          {mode === 'search' ? (
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M8.2 11.8 11.8 8.2M7.4 5.8l1.2-1.2a3.4 3.4 0 1 1 4.8 4.8l-1.2 1.2M12.6 14.2l-1.2 1.2a3.4 3.4 0 1 1-4.8-4.8l1.2-1.2"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <circle cx="8.6" cy="8.6" r="5.4" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="m12.7 12.7 4 4"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          )}
        </button>

        <button
          className="source-picker__icon"
          type="button"
          aria-label={t("Tải file phụ đề .srt hoặc .vtt")}
          title={t("Tải phụ đề .srt/.vtt")}
          onClick={onUpload}
          disabled={disabled}
        >
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path
              d="M10 13V4m0 0L6.6 7.4M10 4l3.4 3.4M4 13.5V15a1.5 1.5 0 0 0 1.5 1.5h9A1.5 1.5 0 0 0 16 15v-1.5"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      </div>

      {error && (
        <p className="source-picker__error" id="source-error" role="alert">
          {error}
        </p>
      )}

      {mode === 'search' && open && (
        <section
          className="source-picker__panel"
          id="source-results"
          aria-label={t("Kết quả tìm kiếm")}
        >
          <p className="sr-only" role="status" aria-live="polite">
            {loading
              ? t("Đang tìm video…")
              : fitSummary.total > 0
                ? t("{0} nguồn tìm thấy · {1} đã duyệt", {
                    0: fitSummary.total,
                    1: fitSummary.approved,
                  })
                : ''}
          </p>
          {searchError && <p className="source-picker__notice is-error">{searchError}</p>}
          {notice && !searchError && (
            <p className="source-picker__notice">{notice}</p>
          )}

          {results.length > 0 && (
            <ul className="source-picker__results">
              {results.map((result) => (
                <li key={result.video_id}>
                  <button type="button" onClick={() => pick(result)}>
                    <span className="source-picker__thumb" aria-hidden="true">
                      {result.thumbnail ? (
                        <img src={result.thumbnail} alt="" loading="lazy" />
                      ) : (
                        '▶'
                      )}
                    </span>
                    <span className="source-picker__info">
                      <span className="source-picker__title">{result.title}</span>
                      <span
                        className={`source-picker__fit source-picker__fit--${result.fit}`}
                      >
                        {result.fit === 'approved' ? t("Nguồn đã duyệt") : t("Chưa xác minh")}
                      </span>
                      <span className="source-picker__meta">
                        {result.channel}
                        {formatDuration(result.duration_seconds) &&
                          ` · ${formatDuration(result.duration_seconds)}`}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {nextPage && !searchError && (
            <button
              className="source-picker__more"
              type="button"
              disabled={loading}
              onClick={() => void runSearch(searchedQuery, nextPage, true)}
            >
              {loading ? t("Đang tải…") : t("Xem thêm nguồn")}
            </button>
          )}

          {!searchError && results.length === 0 && !notice && !loading && (
            <p className="source-picker__notice">
              {t("Tìm video bài giảng trên YouTube rồi chọn một kết quả, hoặc dán link video.")}
            </p>
          )}
        </section>
      )}
    </div>
  )
}
