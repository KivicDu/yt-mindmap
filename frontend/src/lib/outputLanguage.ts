/** Languages the learner may choose for the mind map's own text. */
import { t } from './i18n'
import { OUTPUT_LANGUAGE_KEY as STORAGE_KEY } from './languageKeys'
import { activeUiLocale } from './uiLocale'

export interface OutputLanguage {
  code: string
}

const NAMES: Record<string, { vi: string; en: string }> = {
  vi: { vi: 'Tiếng Việt', en: 'Vietnamese' },
  en: { vi: 'Tiếng Anh', en: 'English' },
  hi: { vi: 'Tiếng Hin-đi', en: 'Hindi' },
  es: { vi: 'Tiếng Tây Ban Nha', en: 'Spanish' },
  fr: { vi: 'Tiếng Pháp', en: 'French' },
  de: { vi: 'Tiếng Đức', en: 'German' },
  ja: { vi: 'Tiếng Nhật', en: 'Japanese' },
  ko: { vi: 'Tiếng Hàn', en: 'Korean' },
  zh: { vi: 'Tiếng Trung', en: 'Chinese' },
  pt: { vi: 'Tiếng Bồ Đào Nha', en: 'Portuguese' },
  ru: { vi: 'Tiếng Nga', en: 'Russian' },
  ar: { vi: 'Tiếng Ả Rập', en: 'Arabic' },
}

export const OUTPUT_LANGUAGES: OutputLanguage[] = Object.keys(NAMES).map((code) => ({
  code,
}))

/** A fresh workspace follows the interface language unless the learner overrode it. */
export function defaultOutputLanguage(): string {
  return activeUiLocale()
}

export function isOutputLanguage(value: unknown): value is string {
  return typeof value === 'string' && value.toLowerCase() in NAMES
}

export function normalizeOutputLanguage(value: unknown): string | null {
  if (!isOutputLanguage(value)) return null
  return value.toLowerCase()
}

export function outputLanguageName(code: string | null): string {
  if (!code) return t('Theo ngôn ngữ phụ đề')
  const entry = NAMES[code]
  if (!entry) return code
  return entry[activeUiLocale()]
}

/** Null is a real choice: it restores "follow the caption track". */
export function readStoredOutputLanguage(): string | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw === null) return null
    return raw === '' ? null : normalizeOutputLanguage(raw)
  } catch {
    return null
  }
}

export function storeOutputLanguage(code: string | null): void {
  try {
    if (code === null) localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, code)
  } catch {
    // A blocked storage backend must not block the study session.
  }
}
