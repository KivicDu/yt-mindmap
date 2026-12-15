import { UI_LANGUAGE_KEY as STORAGE_KEY } from './languageKeys'

export const HOME_LOCALES = [
  { code: 'en', name: 'English' },
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'zh', name: '简体中文' },
  { code: 'ja', name: '日本語' },
  { code: 'ko', name: '한국어' },
  { code: 'hi', name: 'हिन्दी' },
  { code: 'pt', name: 'Português' },
  { code: 'ar', name: 'العربية' },
  { code: 'de', name: 'Deutsch' },
  { code: 'th', name: 'ไทย' },
] as const

export type HomeLocale = (typeof HOME_LOCALES)[number]['code']

export function normalizeHomeLocale(value: unknown): HomeLocale | null {
  if (typeof value !== 'string') return null
  return HOME_LOCALES.find((locale) => locale.code === value.toLowerCase())?.code ?? null
}

export function readHomeLocale(): HomeLocale {
  try {
    return normalizeHomeLocale(localStorage.getItem(STORAGE_KEY)) ?? 'en'
  } catch {
    return 'en'
  }
}

export function storeHomeLocale(locale: HomeLocale): void {
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {
    // The selected language still applies for the current page if storage is blocked.
  }
}
