import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  defaultOutputLanguage,
  readStoredOutputLanguage,
  storeOutputLanguage,
} from './outputLanguage'
import { setUiLocale, syncUiLocale } from './uiLocale'

let store: Map<string, string>

beforeEach(() => {
  store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
  })
  syncUiLocale()
})

afterEach(() => {
  syncUiLocale()
  vi.unstubAllGlobals()
})

describe('site language and the map', () => {
  it('drops the map language override when the site language changes', () => {
    store.set('ytmm:home-language', 'vi')
    syncUiLocale()
    storeOutputLanguage('vi')
    expect(readStoredOutputLanguage()).toBe('vi')

    setUiLocale('en')

    expect(readStoredOutputLanguage()).toBeNull()
    expect(defaultOutputLanguage()).toBe('en')
  })

  it('drops the override when the landing page language changes', () => {
    store.set('ytmm:home-language', 'vi')
    syncUiLocale()
    storeOutputLanguage('vi')

    store.set('ytmm:home-language', 'en')
    syncUiLocale()

    expect(readStoredOutputLanguage()).toBeNull()
    expect(defaultOutputLanguage()).toBe('en')
  })

  it('keeps the override when the same site language is set again', () => {
    store.set('ytmm:home-language', 'en')
    syncUiLocale()
    storeOutputLanguage('vi')

    setUiLocale('en')

    expect(readStoredOutputLanguage()).toBe('vi')
  })
})
