import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HOME_COPY,
  HOME_LOCALES,
  normalizeHomeLocale,
  readHomeLocale,
  storeHomeLocale,
} from './homeLocale'

let store: Map<string, string>

beforeEach(() => {
  store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('landing page language', () => {
  it('offers English and all selected languages with complete copy', () => {
    expect(HOME_LOCALES.map(({ code }) => code)).toEqual([
      'en',
      'vi',
      'es',
      'fr',
      'zh',
      'ja',
      'ko',
      'hi',
      'pt',
      'ar',
      'de',
      'th',
    ])
    for (const { code } of HOME_LOCALES) {
      const copy = HOME_COPY[code]
      expect(copy.pageTitle.length).toBeGreaterThan(0)
      expect(copy.pageDescription.length).toBeGreaterThan(0)
      expect(copy.ogLocale).toMatch(/^[a-z]{2}_[A-Z]{2}$/)
      expect(copy.nav).toHaveLength(3)
      expect(copy.steps).toHaveLength(3)
      expect(copy.features).toHaveLength(4)
      expect(copy.limits).toHaveLength(3)
      expect(copy.demo.nodes).toHaveLength(5)
      expect(copy.footerGroups).toHaveLength(3)
      expect(copy.productLinks).toHaveLength(3)
      expect(copy.accountLinks).toHaveLength(3)
      expect(copy.legalLinks).toHaveLength(3)
    }
  })

  it('defaults to English, validates locale codes, and remembers the selection', () => {
    expect(readHomeLocale()).toBe('en')
    expect(normalizeHomeLocale('TH')).toBe('th')
    expect(normalizeHomeLocale('unknown')).toBeNull()

    storeHomeLocale('vi')
    expect(readHomeLocale()).toBe('vi')
  })
})
