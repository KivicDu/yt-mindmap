import { t } from './i18n'
import { API_BASE } from './api'

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const HAS_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'youtu.be',
])
const VIDEO_PATH_PREFIXES = new Set(['shorts', 'embed', 'live', 'v', 'e'])

/**
 * Pull the 11-character id out of any common YouTube link, or accept a bare id.
 * Mirrors `backend/transcript.py` so the client and the server agree on what a
 * valid link is; anything else returns null and the caller shows a hint.
 */
export function extractVideoId(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  if (VIDEO_ID.test(value)) return value

  let parsed: URL
  try {
    parsed = new URL(HAS_SCHEME.test(value) ? value : `https://${value}`)
  } catch {
    return null
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '')
  if (!YOUTUBE_HOSTS.has(host)) return null

  if (host === 'youtu.be') {
    const segment = parsed.pathname.split('/').filter(Boolean)[0]
    return segment && VIDEO_ID.test(segment) ? segment : null
  }

  const fromQuery = parsed.searchParams.get('v')
  if (fromQuery && VIDEO_ID.test(fromQuery)) return fromQuery

  const segments = parsed.pathname.split('/').filter(Boolean)
  if (segments.length >= 2 && VIDEO_PATH_PREFIXES.has(segments[0].toLowerCase())) {
    const segment = segments[1]
    return VIDEO_ID.test(segment) ? segment : null
  }

  return null
}

/** Codes returned by `POST /transcript` in `detail.code`. */
export type TranscriptErrorCode =
  | 'invalid_url'
  | 'invalid_video_id'
  | 'transcripts_disabled'
  | 'no_transcript'
  | 'empty_transcript'
  | 'video_unavailable'
  | 'video_unplayable'
  | 'age_restricted'
  | 'ip_blocked'
  | 'request_blocked'
  | 'po_token_required'
  | 'youtube_unreachable'
  | 'youtube_unparsable'
  | 'youtube_error'
  | 'network_error'
  | 'invalid_subtitle_file'
  | 'missing_input'
  | 'session_error'
  | 'video_blocked'
  | 'content_not_lecture'
  | 'content_too_short'
  | 'content_sensitive'
  | 'asr_sign_in_required'
  | 'asr_disabled'
  | 'asr_quota_exceeded'
  | 'asr_too_long'
  | 'asr_audio_blocked'
  | 'asr_failed'
  | 'asr_job_not_found'
  | string

/** ADR 0012: where the current cues came from. */
export type TranscriptSource =
  | 'youtube_manual'
  | 'youtube_auto'
  | 'upload'
  | 'asr'
  | undefined

export function transcriptSourceLabel(source: TranscriptSource): string | null {
  switch (source) {
    case 'youtube_manual':
      return t("Phụ đề của YouTube")
    case 'youtube_auto':
      return t("Phụ đề tự động (YouTube)")
    case 'asr':
      return t('IVAN nghe audio')
    case 'upload':
      return t("Bạn tải lên")
    default:
      return null
  }
}

/**
 * Caption/audio problems that do not prevent watching: the player stays on
 * screen and the hint only explains why the mind map is empty. A content-policy
 * refusal is deliberately not here — an .srt file is never a way around it.
 */
export function isCaptionOnlyProblem(code: string | undefined): boolean {
  return [
    'transcripts_disabled',
    'no_transcript',
    'empty_transcript',
    'asr_sign_in_required',
    'asr_quota_exceeded',
    'asr_too_long',
    'asr_audio_blocked',
    'asr_failed',
  ].includes(String(code))
}

export function transcriptErrorMessage(code: string | undefined): string {
  switch (code) {
    case 'invalid_url':
    case 'invalid_video_id':
      return t("Link YouTube không hợp lệ. Dán link dạng https://www.youtube.com/watch?v=…, https://youtu.be/… hoặc /shorts/…")
    case 'transcripts_disabled':
      return t("Chủ video đã tắt phụ đề nên chưa tạo được sơ đồ. Bạn vẫn xem được video bên dưới, hoặc tải file .srt/.vtt.")
    case 'no_transcript':
      return t("Video không có phụ đề phù hợp để tạo sơ đồ. Bạn vẫn xem được video bên dưới, hoặc tải file .srt/.vtt.")
    case 'empty_transcript':
      return t("Phụ đề của video bị trống nên chưa tạo được sơ đồ. Bạn vẫn xem được video bên dưới.")
    case 'video_unavailable':
      return t("Video không tồn tại, đã bị xoá hoặc đang để riêng tư nên không mở được.")
    case 'video_unplayable':
      return t("YouTube không cho phát video này (giới hạn độ tuổi hoặc khu vực). Hãy mở trực tiếp trên YouTube.")
    case 'age_restricted':
      return t("Video giới hạn độ tuổi nên máy chủ không đọc được phụ đề. Bạn có thể tải file .srt/.vtt.")
    case 'ip_blocked':
    case 'request_blocked':
    case 'po_token_required':
      return t("YouTube đang tạm chặn máy chủ này. Thử lại sau ít phút, hoặc tải file .srt/.vtt bên dưới.")
    case 'youtube_unreachable':
    case 'youtube_unparsable':
    case 'youtube_error':
    case 'network_error':
      return t("Không kết nối được tới YouTube. Kiểm tra mạng rồi thử lại, hoặc tải file .srt/.vtt.")
    case 'invalid_subtitle_file':
      return t("File phụ đề không đọc được. Kiểm tra lại định dạng .srt hoặc .vtt.")
    case 'video_blocked':
      return t("Video này nằm trong danh sách bị chặn. Công cụ chỉ xử lý bài giảng được phép.")
    case 'content_not_lecture':
      return t("Công cụ chỉ tạo sơ đồ cho bài giảng. Video giải trí, âm nhạc hoặc ngoài danh sách cho phép sẽ không được xử lý.")
    case 'allowlist_not_configured':
      return t("Chưa có nguồn nào được duyệt. Thêm kênh hoặc video vào danh sách nguồn trước khi mở bài giảng.")
    case 'subtitle_sensitive':
      return t("Tệp phụ đề có nội dung không phù hợp để học. Chỉ tải lên phụ đề bài giảng.")
    case 'content_too_short':
      return t("Video hoặc phụ đề quá ngắn để có thể là một bài giảng. Hãy thử bài dài hơn.")
    case 'content_sensitive':
      return t("Nội dung này không phù hợp để tóm tắt thành tài liệu học tập. Công cụ chỉ xử lý bài giảng an toàn.")
    case 'rate_limited':
      return t("Bạn thao tác quá nhanh. Chờ một chút rồi thử lại nhé.")
    case 'ai_quota_exceeded':
      return t("Đã hết hạn mức AI hôm nay. Đăng nhập hoặc thử lại vào ngày mai.")
    case 'asr_sign_in_required':
      return t("Đăng nhập để IVAN tự nghe audio cho video không có phụ đề.")
    case 'asr_disabled':
      return t("Tính năng nghe audio đang tắt. Bạn có thể tải file .srt/.vtt.")
    case 'asr_quota_exceeded':
      return t("Hôm nay bạn đã dùng hết lượt nghe audio. Thử lại vào mai, hoặc tải .srt/.vtt.")
    case 'asr_too_long':
      return t("Video dài hơn 3 tiếng nên chưa nghe tự động được. Tải .srt/.vtt giúp nhé.")
    case 'asr_audio_blocked':
      return t("Không tải được audio của video này. YouTube có thể đang chặn máy chủ.")
    case 'asr_failed':
      return t("Nghe audio không thành công. Thử lại, hoặc tải file .srt/.vtt.")
    default:
      return t("Không tải được phụ đề cho link này. Thử tải file .srt/.vtt bên dưới.")
  }
}

export function transcriptStatusText(code: string | undefined): string {
  if (isCaptionOnlyProblem(code)) return t("Video không có phụ đề")
  switch (code) {
    case 'invalid_url':
    case 'invalid_video_id':
      return t("Link YouTube không hợp lệ")
    case 'video_unavailable':
    case 'video_unplayable':
      return t("Video không khả dụng")
    case 'age_restricted':
      return t("Video giới hạn độ tuổi")
    case 'ip_blocked':
    case 'request_blocked':
    case 'po_token_required':
      return t("YouTube đang chặn máy chủ")
    case 'youtube_unreachable':
    case 'youtube_unparsable':
    case 'youtube_error':
    case 'network_error':
      return t("Không kết nối được YouTube")
    case 'video_blocked':
      return t("Video bị chặn")
    case 'content_not_lecture':
      return t("Không phải bài giảng")
    case 'allowlist_not_configured':
      return t("Nguồn chưa được duyệt")
    case 'subtitle_sensitive':
      return t("Phụ đề không phù hợp")
    case 'content_too_short':
      return t("Video quá ngắn")
    case 'content_sensitive':
      return t("Nội dung không phù hợp")
    case 'rate_limited':
      return t("Thao tác quá nhanh")
    case 'ai_quota_exceeded':
      return t("Hết hạn mức AI hôm nay")
    case 'asr_sign_in_required':
      return t("Cần đăng nhập để nghe audio")
    case 'asr_disabled':
      return t("Nghe audio đang tắt")
    case 'asr_quota_exceeded':
      return t("Hết lượt nghe audio hôm nay")
    case 'asr_too_long':
      return t("Video quá dài để nghe tự động")
    case 'asr_audio_blocked':
      return t("Không tải được audio")
    case 'asr_failed':
      return t("Nghe audio chưa thành công")
    default:
      return t("Không tải được phụ đề")
  }
}

export interface PlayerErrorInfo {
  title: string
  message: string
}

/** YouTube iframe error codes: 2, 5, 100, 101, 150 and 153. */
export function playerErrorMessage(code: number): PlayerErrorInfo {
  switch (code) {
    case 2:
      return {
        title: t("Link video không hợp lệ"),
        message: t("YouTube không nhận ra video này. Kiểm tra lại link đã dán."),
      }
    case 5:
      return {
        title: t("Trình phát gặp lỗi"),
        message: t("Trình phát HTML5 của YouTube gặp sự cố. Tải lại trang rồi thử lại."),
      }
    case 100:
      return {
        title: t("Video không còn tồn tại"),
        message: t("Video đã bị xoá hoặc đang để riêng tư nên không thể phát."),
      }
    case 101:
    case 150:
      return {
        title: t("Video không cho phép nhúng"),
        message:
          t("Chủ video đã tắt “Allow embedding”, nên video chỉ xem được trên YouTube. Sơ đồ vẫn tạo được nếu video có phụ đề."),
      }
    case 153:
      return {
        title: t("Thiếu thông tin nguồn phát"),
        message:
          t("YouTube không nhận được HTTP Referer hoặc thông tin nhận diện trình phát. Kiểm tra Referrer-Policy và cách trang được nhúng; có thể mở video trực tiếp trên YouTube."),
      }
    default:
      return {
        title: t("Không phát được video"),
        message:
          t("YouTube từ chối phát video trong trang này (giới hạn tuổi, khu vực hoặc quyền nhúng). Mở trên YouTube để xem."),
      }
  }
}

export interface TranscriptLanguage {
  code: string
  name: string
  generated: boolean
}

/** A caption-listing failure with the same `code` vocabulary as `/transcript`. */
export class TranscriptLanguagesError extends Error {
  readonly code?: string

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'TranscriptLanguagesError'
    this.code = code
  }
}

async function transcriptErrorDetail(
  response: Response,
  fallback: string,
): Promise<{ code?: string; message: string }> {
  const body = await response.json().catch(() => null)
  const detail =
    body && typeof body === 'object' && 'detail' in body ? body.detail : undefined
  const code =
    detail && typeof detail === 'object' && 'code' in detail && typeof detail.code === 'string'
      ? detail.code
      : undefined
  const message =
    detail && typeof detail === 'object' && 'message' in detail && typeof detail.message === 'string'
      ? detail.message
      : fallback
  return { code, message }
}

/**
 * Caption tracks available for a video. Called only when the learner opens the
 * language picker, so the extra YouTube listing never sits on the load path.
 */
export async function listTranscriptLanguages(url: string): Promise<TranscriptLanguage[]> {
  const response = await fetch(
    `${API_BASE}/transcript/languages?url=${encodeURIComponent(url)}`,
  )
  if (!response.ok) {
    const { code, message } = await transcriptErrorDetail(
      response,
      t("Không tải được danh sách phụ đề"),
    )
    throw new TranscriptLanguagesError(message, code)
  }
  const data = (await response.json()) as { items?: TranscriptLanguage[] }
  return Array.isArray(data.items) ? data.items : []
}

export interface TranscriptTrack {
  language: string
  transcript: { start: number; duration: number; text: string }[]
}

/** Read one caption track without changing the session's primary language. */
export async function fetchTranscriptTrack(
  url: string,
  language: string,
): Promise<TranscriptTrack> {
  const response = await fetch(
    `${API_BASE}/transcript/track?url=${encodeURIComponent(url)}&language=${encodeURIComponent(language)}`,
  )
  if (!response.ok) {
    const { code, message } = await transcriptErrorDetail(
      response,
      t("Không tải được phụ đề song ngữ"),
    )
    throw new TranscriptLanguagesError(message, code)
  }
  const data = (await response.json()) as Partial<TranscriptTrack>
  return {
    language: typeof data.language === 'string' ? data.language : language,
    transcript: Array.isArray(data.transcript) ? data.transcript : [],
  }
}

export interface VideoInfo {
  video_id: string
  title: string | null
  author_name: string | null
  thumbnail_url: string | null
  embeddable: boolean | null
  checked: boolean
  reason: string | null
}

export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`
}
