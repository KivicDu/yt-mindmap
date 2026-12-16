/**
 * ADR 0020: the drawer's sourced context card.
 *
 * A label is sent to Wikipedia only after an explicit click. The server does
 * the exact-title check; this module keeps the request small, hides the action
 * for labels that cannot be entities, and maps every failure to `null` so the
 * drawer never renders an empty box.
 */

import { API_ROOT } from './api'
import { activeUiLocale } from './uiLocale'

export interface EntityContext {
  title: string
  description: string | null
  extract: string
  url: string
  lang: string
  qid: string | null
  license: string
}

interface EntityContextResponse {
  entity: EntityContext | null
}

export const CONTEXT_LANGUAGES = ['vi', 'en'] as const

/** Structural words are not entities; asking about them wastes a click. */
const STRUCTURAL_LABELS = new Set(
  [
    'Ví dụ',
    'Kết luận',
    'Tổng quan',
    'Bài tập',
    'Chương',
    'Phần',
    'Introduction',
    'Conclusion',
    'Summary',
    'Example',
    'Exercise',
  ].map((label) => label.toLocaleLowerCase('vi')),
)

/**
 * The card is part of the page, so it follows the site language first. Only
 * when the interface language has no Wikipedia edition does it fall back to
 * the map's own text, then to the captions.
 */
export function contextLanguage(
  outputLanguage: string | null,
  transcriptLanguage: string | null,
): string | null {
  for (const candidate of [activeUiLocale(), outputLanguage, transcriptLanguage]) {
    const code = (candidate ?? '').toLowerCase()
    if ((CONTEXT_LANGUAGES as readonly string[]).includes(code)) return code
  }
  return null
}

/** Mirrors the server's cheap shape test; the server still validates. */
export function isContextCandidate(label: string): boolean {
  const trimmed = label.replace(/\s+/g, ' ').trim()
  if (trimmed.length < 2 || trimmed.length > 80) return false
  if (trimmed.split(' ').length > 8) return false
  if (!/\p{L}/u.test(trimmed)) return false
  return !STRUCTURAL_LABELS.has(trimmed.toLocaleLowerCase('vi'))
}

let enabledRequest: Promise<boolean> | null = null

/** Whether the owner turned the proxy on; cached for this page load. */
export function fetchEntityContextEnabled(): Promise<boolean> {
  enabledRequest ??= fetch(`${API_ROOT}/features`, { credentials: 'include' })
    .then(async (response) => {
      if (!response.ok) return false
      const body = (await response.json()) as { entity_context?: unknown }
      return body.entity_context === true
    })
    .catch(() => false)
  return enabledRequest
}

/** Tests only: forget the probe so a new fake endpoint can be stubbed. */
export function resetEntityContextProbe(): void {
  enabledRequest = null
}

export async function fetchEntityContext(
  label: string,
  lang: string,
  signal?: AbortSignal,
): Promise<EntityContext | null> {
  if (!isContextCandidate(label)) return null
  if (!(CONTEXT_LANGUAGES as readonly string[]).includes(lang)) return null
  const params = new URLSearchParams({ q: label.trim(), lang })
  try {
    const response = await fetch(`${API_ROOT}/entities/context?${params.toString()}`, { signal })
    if (!response.ok) return null
    const body = (await response.json()) as EntityContextResponse
    return body.entity ?? null
  } catch {
    return null
  }
}
