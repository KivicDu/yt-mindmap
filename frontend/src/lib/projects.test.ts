import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearLocalDraft,
  formatWhen,
  listProjects,
  listSharedProjects,
  listTrash,
  parseShareSlug,
  readLocalDraft,
  writeLocalDraft,
} from './projects'
import type { LocalDraft } from './projects'

const GUEST_DRAFT_KEY = 'ytmm:guest-draft'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('formatWhen', () => {
  it('describes recent edits in words', () => {
    expect(formatWhen(new Date().toISOString())).toBe('just now')

    const tenMinutes = new Date(Date.now() - 10 * 60 * 1000).toISOString()
    expect(formatWhen(tenMinutes)).toBe('10 minutes ago')

    const threeDays = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    expect(formatWhen(threeDays)).toBe('3 days ago')
  })

  it('falls back to a date for old rows and handles missing values', () => {
    expect(formatWhen(null)).toBe('—')
    expect(formatWhen('not-a-date')).toBe('—')
    expect(formatWhen(new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString())).toMatch(
      /\d{1,2}\/\d{1,2}\/\d{4}/,
    )
  })
})

describe('parseShareSlug', () => {
  it('accepts a bare slug or a full share link', () => {
    expect(parseShareSlug('YTMM-8F2K9QZ1')).toBe('YTMM-8F2K9QZ1')
    expect(parseShareSlug('ytmm-8f2k9qz1')).toBe('YTMM-8F2K9QZ1')
    expect(parseShareSlug('http://localhost:5173/s/YTMM-8F2K9QZ1')).toBe('YTMM-8F2K9QZ1')
    expect(parseShareSlug('https://yt.example/s/YTMM-8F2K9QZ1?x=1')).toBe('YTMM-8F2K9QZ1')
  })

  it('rejects text without a usable share code', () => {
    expect(parseShareSlug('')).toBeNull()
    expect(parseShareSlug('YTMM-short')).toBeNull()
    expect(parseShareSlug('hello world')).toBeNull()
  })
})

describe('project list queries', () => {
  function mockList() {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ items: [], total: 0, limit: 10, offset: 0 }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch)
    return fetchMock
  }

  it('sends search, sort and paging for owned projects', async () => {
    const fetchMock = mockList()

    await listProjects({
      draft: false,
      q: '  giải  ',
      sort: 'title',
      limit: 10,
      offset: 10,
    })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/projects?')
    expect(url).toContain('draft=false')
    expect(url).toContain('q=gi%E1%BA%A3i')
    expect(url).toContain('sort=title')
    expect(url).toContain('limit=10')
    expect(url).toContain('offset=10')
  })

  it('omits empty searches and a zero offset', async () => {
    const fetchMock = mockList()

    await listProjects({ q: '   ', sort: 'created' })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).not.toContain('q=')
    expect(url).not.toContain('offset=')
    expect(url).toContain('sort=created')
  })

  it('uses the shared endpoint with the same paging options', async () => {
    const fetchMock = mockList()

    await listSharedProjects({ sort: 'updated', limit: 10, offset: 20 })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/projects/shared?')
    expect(url).toContain('sort=updated')
    expect(url).toContain('limit=10')
    expect(url).toContain('offset=20')
  })

  it('pages the trash list as well', async () => {
    const fetchMock = mockList()

    await listTrash({ limit: 10, offset: 30 })

    const url = String(fetchMock.mock.calls[0][0])
    expect(url).toContain('/api/projects/trash?')
    expect(url).toContain('limit=10')
    expect(url).toContain('offset=30')
  })
})

describe('temporary guest drafts', () => {
  let store: Map<string, string>

  beforeEach(() => {
    store = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    })
  })

  const draft = (savedAt: string, createdAt?: string): LocalDraft => ({
    videoId: 'video-1',
    url: 'https://youtu.be/video-1',
    title: 'Temporary lecture',
    nodes: [],
    consumedUntil: 0,
    language: 'en',
    savedAt,
    ...(createdAt ? { createdAt } : {}),
  })

  it('expires a draft one day after it was first created, even if recently edited', () => {
    const now = Date.now()
    const createdAt = new Date(now - 24 * 60 * 60 * 1000 - 1).toISOString()
    store.set(
      GUEST_DRAFT_KEY,
      JSON.stringify(draft(new Date(now).toISOString(), createdAt)),
    )

    expect(readLocalDraft()).toBeNull()
    expect(store.has(GUEST_DRAFT_KEY)).toBe(false)
  })

  it('keeps the original expiry when the same guest draft is updated', () => {
    const createdAt = new Date(Date.now() - 23 * 60 * 60 * 1000).toISOString()
    writeLocalDraft(draft(createdAt))
    writeLocalDraft(draft(new Date().toISOString()))

    expect(JSON.parse(store.get(GUEST_DRAFT_KEY) ?? '{}').createdAt).toBe(createdAt)
  })

  it('removes the guest draft explicitly', () => {
    writeLocalDraft(draft(new Date().toISOString()))

    clearLocalDraft()

    expect(readLocalDraft()).toBeNull()
  })
})
