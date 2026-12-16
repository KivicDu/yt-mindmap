import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  formatDuration,
  searchYouTube,
  summarizeSearchFit,
  watchUrl,
  type VideoSearchResult,
} from './youtubeSearch'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('formatDuration', () => {
  it('uses m:ss for short lectures and h:mm:ss for long ones', () => {
    expect(formatDuration(750)).toBe('12:30')
    expect(formatDuration(3723)).toBe('1:02:03')
  })

  it('stays empty when the API did not return a duration', () => {
    expect(formatDuration(null)).toBe('')
    expect(formatDuration(undefined)).toBe('')
    expect(formatDuration(0)).toBe('')
  })
})

describe('summarizeSearchFit', () => {
  const result = (videoId: string, fit: VideoSearchResult['fit']): VideoSearchResult => ({
    video_id: videoId,
    url: watchUrl(videoId),
    title: videoId,
    channel: 'Channel',
    channel_id: null,
    thumbnail: null,
    duration_seconds: null,
    topic_code: 'toan-hoc',
    topic_label: 'Toán học',
    fit,
    fit_label: fit === 'approved' ? 'Nguồn đã duyệt' : 'Chưa xác minh',
    fit_reason: null,
  })

  it('reports found and approved counts separately', () => {
    expect(summarizeSearchFit([])).toEqual({ total: 0, approved: 0, unverified: 0 })
    expect(
      summarizeSearchFit([
        result('aaaaaaaaaaa', 'unverified'),
        result('bbbbbbbbbbb', 'approved'),
        result('ccccccccccc', 'unverified'),
      ]),
    ).toEqual({ total: 3, approved: 1, unverified: 2 })
  })
})

describe('searchYouTube', () => {
  it('sends the query and decodes an approved result', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              video_id: 'abc12345678',
              url: watchUrl('abc12345678'),
              title: 'Đạo hàm là gì',
              channel: 'Toán học Việt',
              thumbnail: null,
              duration_seconds: 750,
              topic_code: 'toan-hoc',
              topic_label: 'Toán học',
              channel_id: 'UCtoanhoc000000000000001',
              fit: 'approved',
              fit_label: 'Nguồn đã duyệt',
              fit_reason: null,
            },
          ],
          next_page_token: 'next',
          unavailable: false,
          message: null,
        }),
        { status: 200 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch)

    const result = await searchYouTube('toán học', undefined)

    expect(fetchMock.mock.calls[0]?.[0]).toContain('/youtube/search?q=to%C3%A1n+h%E1%BB%8Dc')
    expect(result.items[0]?.topic_label).toBe('Toán học')
    expect(result.items[0]?.fit).toBe('approved')
    expect(result.items[0]?.channel_id).toBe('UCtoanhoc000000000000001')
    expect(result.next_page_token).toBe('next')
  })

  it('passes an AbortSignal through to the shared api client', async () => {
    const controller = new AbortController()
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ items: [], next_page_token: null, unavailable: false, message: null }),
          { status: 200 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock as unknown as typeof fetch)

    await searchYouTube('react', 'page-2', controller.signal)

    const init = fetchMock.mock.calls[0]?.[1] as RequestInit
    expect(init.signal).toBe(controller.signal)
    expect(fetchMock.mock.calls[0]?.[0]).toContain('page_token=page-2')
  })
})
