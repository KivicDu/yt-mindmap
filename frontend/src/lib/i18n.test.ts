import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from './i18n'
import { EN } from './i18n.en'
import { setUiLocale, syncUiLocale } from './uiLocale'

let store: Map<string, string>

beforeEach(() => {
  store = new Map<string, string>([['ytmm:home-language', 'en']])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  })
})

afterEach(() => {
  setUiLocale('en')
  vi.unstubAllGlobals()
})

describe('t', () => {
  it('keeps the Vietnamese source when Vietnamese is active', () => {
    setUiLocale('vi')
    expect(t('Đóng')).toBe('Đóng')
    expect(t('{count} ngày trước', { count: 3 })).toBe('3 ngày trước')
  })

  it('translates when English is active', () => {
    setUiLocale('en')
    expect(t('Đóng')).toBe('Close')
    expect(t('{count} ngày trước', { count: 3 })).toBe('3 days ago')
    expect(t('{count} ngày trước', { count: 1 })).toBe('1 day ago')
  })

  it('falls back to English for landing-page locales without a translation', () => {
    store.set('ytmm:home-language', 'ja')
    syncUiLocale()
    expect(t('Đóng')).toBe('Close')
  })

  it('ships a translation for every Auto-generated dictionary entry', () => {
    expect(Object.keys(EN).length).toBeGreaterThan(600)
    for (const [key, value] of Object.entries(EN)) {
      if (typeof value === 'string') expect(value.trim()).not.toBe('')
      else expect(value).toHaveLength(2)
      expect(key.trim()).not.toBe('')
    }
  })

  it('leaves unknown sources readable instead of throwing', () => {
    setUiLocale('en')
    expect(t('not in the dictionary')).toBe('not in the dictionary')
  })
})
