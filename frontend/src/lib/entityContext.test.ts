import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  contextLanguage,
  fetchEntityContext,
  fetchEntityContextEnabled,
  isContextCandidate,
  resetEntityContextProbe,
  type EntityContext,
} from './entityContext'
import { setUiLocale, syncUiLocale } from './uiLocale'

const HUE: EntityContext = {
  title: 'Huế',
  description: 'thành phố trực thuộc trung ương của Việt Nam',
  extract: 'Huế là một trong chín thành phố trực thuộc trung ương của Việt Nam.',
  url: 'https://vi.wikipedia.org/wiki/Hu%E1%BA%BF',
  lang: 'vi',
  qid: 'Q36399',
  license: 'CC BY-SA 4.0',
}

function jsonResponse(body: unknown, ok = true): Response {
  return { ok, json: async () => body } as Response
}

let store: Map<string, string>

beforeEach(() => {
  store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => void store.clear(),
  })
  setUiLocale('en')
})

afterEach(() => {
  setUiLocale('en')
  syncUiLocale()
  vi.unstubAllGlobals()
  resetEntityContextProbe()
})

describe('contextLanguage', () => {
  it('follows the site language, whatever the map is written in', () => {
    setUiLocale('en')
    expect(contextLanguage('vi', 'vi')).toBe('en')
    setUiLocale('vi')
    expect(contextLanguage('en', 'en')).toBe('vi')
  })

  it('keeps the site language even when the map uses another one', () => {
    setUiLocale('vi')
    expect(contextLanguage('fr', 'en')).toBe('vi')
  })
})

describe('isContextCandidate', () => {
  it.each(['Huế', 'Sài Gòn', '  Huế  '])('accepts %s', (label) => {
    expect(isContextCandidate(label)).toBe(true)
  })

  it.each([
    '12:34',
    'Ví dụ',
    'ví dụ',
    'Kết luận',
    '!!!',
    'a',
    'một hai ba bốn năm sáu bảy tám chín',
    'x'.repeat(81),
  ])('rejects %s', (label) => {
    expect(isContextCandidate(label)).toBe(false)
  })
})

describe('fetchEntityContext', () => {
  it('asks the proxy with the label and language', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ entity: HUE }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await fetchEntityContext('Huế', 'vi')

    expect(result).toEqual(HUE)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/entities/context')
    expect(url).toContain('q=Hu%E1%BA%BF')
    expect(url).toContain('lang=vi')
  })

  it('returns null for a miss, an error status or a network failure', async () => {
    const miss = vi.fn().mockResolvedValue(jsonResponse({ entity: null }))
    vi.stubGlobal('fetch', miss)
    expect(await fetchEntityContext('Huế', 'vi')).toBeNull()

    const error = vi.fn().mockResolvedValue(jsonResponse({}, false))
    vi.stubGlobal('fetch', error)
    expect(await fetchEntityContext('Huế', 'vi')).toBeNull()

    const failure = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', failure)
    expect(await fetchEntityContext('Huế', 'vi')).toBeNull()
  })

  it('does not call the server for a non-candidate or unsupported language', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    expect(await fetchEntityContext('12:34', 'vi')).toBeNull()
    expect(await fetchEntityContext('Huế', 'fr')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('forwards the caller signal so a closed drawer cancels the request', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ entity: HUE }))
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()

    await fetchEntityContext('Huế', 'vi', controller.signal)

    const options = fetchMock.mock.calls[0][1] as RequestInit
    expect(options.signal).toBe(controller.signal)
  })

  it('maps an aborted request to null', async () => {
    const aborted = Object.assign(new Error('aborted'), { name: 'AbortError' })
    const fetchMock = vi.fn().mockRejectedValue(aborted)
    vi.stubGlobal('fetch', fetchMock)

    expect(await fetchEntityContext('Huế', 'vi', new AbortController().signal)).toBeNull()
  })
})

describe('fetchEntityContextEnabled', () => {
  it('probes once per page load and reads the flag', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ entity_context: true }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await fetchEntityContextEnabled()).toBe(true)
    expect(await fetchEntityContextEnabled()).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('treats a missing or failed probe as disabled', async () => {
    const missing = vi.fn().mockResolvedValue(jsonResponse({}, false))
    vi.stubGlobal('fetch', missing)
    expect(await fetchEntityContextEnabled()).toBe(false)

    resetEntityContextProbe()
    const failure = vi.fn().mockRejectedValue(new Error('offline'))
    vi.stubGlobal('fetch', failure)
    expect(await fetchEntityContextEnabled()).toBe(false)
  })
})
