import { useSyncExternalStore } from 'react'
import { readHomeLocale, storeHomeLocale } from './homeLanguage'
import { OUTPUT_LANGUAGE_KEY, UI_LANGUAGE_KEY } from './languageKeys'

/**
 * The app UI ships in Vietnamese and English. Other languages offered by the
 * marketing page still select a locale, but the signed-in app falls back to
 * English until a translation exists. The choice lives in the same storage key
 * as the landing page, so picking English there is already active here.
 */
export const UI_LOCALES = [
  { code: 'vi', name: 'Tiếng Việt' },
  { code: 'en', name: 'English' },
] as const

export type UiLocale = (typeof UI_LOCALES)[number]['code']

export function isUiLocale(value: unknown): value is UiLocale {
  return value === 'vi' || value === 'en'
}

function resolve(value: string): UiLocale {
  return value === 'vi' ? 'vi' : 'en'
}

let cached: UiLocale | null = null

export function activeUiLocale(): UiLocale {
  if (cached) return cached
  cached = resolve(readHomeLocale())
  return cached
}

const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

/**
 * The mind map and its Wikipedia card follow the site language. A learner can
 * still pick another map language in the workspace, but that choice belongs to
 * the language it was made in: switching the site language drops it so the
 * whole page, the map and the sourced context agree again.
 */
function clearMapLanguage(): void {
  try {
    localStorage.removeItem(OUTPUT_LANGUAGE_KEY)
  } catch {
    // Blocked storage means there was no override to drop.
  }
}

/** Persists the choice for every page, including the marketing page. */
export function setUiLocale(locale: UiLocale): void {
  if (activeUiLocale() !== locale) clearMapLanguage()
  cached = locale
  storeHomeLocale(locale)
  emit()
}

/** Re-reads the stored choice after another module writes the same key. */
export function syncUiLocale(): void {
  const previous = cached
  cached = null
  const next = activeUiLocale()
  // A landing-page language outside the app's two also resolves to English,
  // so this catches that switch as well as another tab changing the choice.
  if (previous !== null && previous !== next) clearMapLanguage()
  emit()
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback)
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === UI_LANGUAGE_KEY) {
      cached = null
      // Another tab switched the site language; its workspace must follow too.
      clearMapLanguage()
      callback()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(callback)
    window.removeEventListener('storage', onStorage)
  }
}

export function useUiLocale(): UiLocale {
  return useSyncExternalStore(subscribe, activeUiLocale, () => 'vi' as UiLocale)
}

/** Locale tag for `toLocaleDateString` / `toLocaleTimeString`. */
export function uiDateLocale(): string {
  return activeUiLocale() === 'vi' ? 'vi-VN' : 'en-US'
}

export function uiLocaleName(locale: UiLocale): string {
  return UI_LOCALES.find((item) => item.code === locale)?.name ?? locale
}
