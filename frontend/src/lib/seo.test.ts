import { describe, expect, it } from 'vitest'
import { getRouteMetadata } from './seo'

describe('getRouteMetadata', () => {
  it('keeps the home and legal pages indexable with canonical URLs', () => {
    expect(getRouteMetadata('/').robots).toBe('index,follow')
    expect(getRouteMetadata('/privacy').canonical).toBe(true)
    expect(getRouteMetadata('/terms').canonical).toBe(true)
  })

  it.each(['/app', '/app/project-id', '/dashboard', '/login', '/register', '/s/YTMM-123'])(
    'marks private or unlisted route %s as non-indexable',
    (pathname) => {
      expect(getRouteMetadata(pathname).robots).toBe('noindex,nofollow')
      expect(getRouteMetadata(pathname).canonical).not.toBe(true)
    },
  )

  it('uses private practice metadata instead of the not-found fallback', () => {
    const metadata = getRouteMetadata('/app/project-id/practice')

    expect(metadata.robots).toBe('noindex,nofollow')
    expect(metadata.title).not.toBe('Page not found | yt-mindmap')
    expect(metadata.description).toContain('yt-mindmap')
  })

  it('uses a noindex fallback for unknown routes and normalizes trailing slashes', () => {
    expect(getRouteMetadata('/does-not-exist').robots).toBe('noindex,nofollow')
    expect(getRouteMetadata('/privacy/').title).toBe(getRouteMetadata('/privacy').title)
  })

  it('uses English metadata for the not-found page', () => {
    expect(getRouteMetadata('/does-not-exist')).toMatchObject({
      language: 'en',
      title: 'Page not found | yt-mindmap',
    })
  })

  it('describes the home page in plain terms', () => {
    expect(getRouteMetadata('/').description).toContain('every branch links back')
  })
})
