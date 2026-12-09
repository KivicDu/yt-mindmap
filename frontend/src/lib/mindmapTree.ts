import { t } from './i18n'

export interface MapEvidence {
  start: number
  text: string
}

export interface MapNode {
  id: string
  parentId: string | null
  label: string
  time?: number | null
  note?: string
  pinned?: boolean
  aliases?: string[]
  /** Caption cue that supports this node (ADR 0017). Shown only on demand. */
  evidence?: MapEvidence[]
  /** Role stated by the caption, not invented by the mapper. */
  role?: string
  /** Whether this node passed the ADR 0013 mode contract. */
  modeFit?: boolean
  children?: MapNode[]
}

export const MAX_NOTE_CHARS = 2000

/** Shape markmap-view accepts for `setData`. */
export interface MarkmapNode {
  content: string
  children: MarkmapNode[]
  payload: Record<string, unknown>
}

export interface MapTree {
  title: string
  nodes: MapNode[]
}

const SEEK_PREFIX = '#seek-'


export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function cleanLabel(value: unknown): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Notes keep their line breaks; only the edges are trimmed. */
export function cleanNote(value: unknown): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .slice(0, MAX_NOTE_CHARS)
}

export function cleanEvidence(value: unknown): MapEvidence[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (item): item is MapEvidence =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as MapEvidence).start === 'number' &&
        Number.isFinite((item as MapEvidence).start) &&
        typeof (item as MapEvidence).text === 'string',
    )
    .slice(0, 2)
    .map((item) => ({ start: item.start, text: item.text.replace(/\s+/g, ' ').trim() }))
    .filter((item) => item.text.length > 0)
}

function hasTime(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function formatTime(seconds: number): string {
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

/** Deepest level that gets its own type style; deeper nodes reuse `mm-d4`. */
export const MAX_STYLED_DEPTH = 4

/** Class wrapper that lets CSS give each level of the map its own weight. */
function row(content: string, depth: number): string {
  const level = Math.min(Math.max(depth, 0), MAX_STYLED_DEPTH)
  return `<span class="mm-row mm-d${level}">${content}</span>`
}

/** Timestamp badge, kept visible even when the node's label is masked. */
function timeBadgeOf(node: MapNode): string {
  return hasTime(node.time)
    ? `<span class="mm-time" title="${escapeHtml(t("Nhảy đến {0}", { 0: formatTime(node.time) }))}">[${escapeHtml(formatTime(node.time))}]</span>`
    : ''
}

/**
 * One markmap node from one map node.
 *
 * The label keeps the `#seek-` link so the existing click handler works, and
 * carries `data-node-id` so a click can also address the node in the tree
 * (rename, note, pin). A note renders as a second line under the label.
 *
 * `depth` (1 = top-level topic) drives the type scale: a lecture reads better
 * when the shape of the tree is visible without reading every word.
 */
export function nodeToMarkmap(
  node: MapNode,
  depth = 1,
  maskedIds?: ReadonlySet<string>,
): MarkmapNode {
  const id = escapeHtml(node.id)
  // ADR 0014 stage (c): hide the learner's own answer key while keeping the
  // timestamp and the parent visible so the map still gives their bearings.
  if (maskedIds?.has(node.id)) {
    // Hide descendants too: a child label would give away the masked idea.
    const hidden = new Set(maskedIds)
    const hideChildren = (parent: MapNode) => {
      for (const child of parent.children || []) {
        hidden.add(child.id)
        hideChildren(child)
      }
    }
    hideChildren(node)
    return {
      content: row(
        `${timeBadgeOf(node)}<span class="mm-masked" data-node-id="${id}" title="${escapeHtml(t("Nhánh bị che"))}" aria-label="${escapeHtml(t("Nhánh bị che"))}">⋯</span>`,
        depth,
      ),
      children: (node.children || []).map((child) => nodeToMarkmap(child, depth + 1, hidden)),
      payload: {},
    }
  }
  const label = escapeHtml(cleanLabel(node.label))
  const timeBadge = timeBadgeOf(node)
  const title = hasTime(node.time)
    ? `<a href="${SEEK_PREFIX}${node.time.toFixed(1)}" data-node-id="${id}" title="${escapeHtml(label)}" aria-label="${escapeHtml(cleanLabel(node.label))}">${label}</a>`
    : `<span data-node-id="${id}" title="${escapeHtml(label)}" aria-label="${escapeHtml(cleanLabel(node.label))}" role="button" tabindex="0" aria-keyshortcuts="Enter Space">${label}</span>`

  const pin = node.pinned
    ? `<span class="mm-pin" title="${escapeHtml(t("Đã ghim"))}" aria-hidden="true">📌</span>`
    : ''
  const note = cleanNote(node.note)
  const noteHtml = note ? `<span class="mm-note" title="${escapeHtml(note)}">${escapeHtml(note)}</span>` : ''

  const children = (node.children || []).map((child) =>
    nodeToMarkmap(child, depth + 1, maskedIds),
  )
  return {
    content: row(`${pin}${timeBadge}${title}${noteHtml}`, depth),
    children,
    payload: node.pinned ? { pinned: true } : {},
  }
}

/** Convert the tree into the data markmap renders, including the map title. */
export function buildMapData(
  tree: MapTree,
  options: { maskedIds?: ReadonlySet<string> } = {},
): MarkmapNode {
  const children = tree.nodes.map((node) => nodeToMarkmap(node, 1, options.maskedIds))
  if (children.length === 0) {
    children.push({ content: escapeHtml(t('Sơ đồ sẽ lớn dần khi video phát…')), children: [], payload: {} })
  }
  return { content: row(escapeHtml(tree.title || t('Sơ đồ tư duy')), 0), children, payload: {} }
}

/** Total number of topics, used for the "N ý" counter in the UI. */
export function countNodes(nodes: MapNode[] | null | undefined): number {
  if (!Array.isArray(nodes)) return 0
  return nodes.reduce((total, node) => total + 1 + countNodes(node.children), 0)
}

/** Every node id in the rendered data, used to detect freshly added nodes. */
export function collectIds(node: MarkmapNode | null | undefined, ids: Set<string>): void {
  if (!node) return
  const id = nodeIdOf(node)
  if (id) ids.add(id)
  for (const child of node.children || []) {
    collectIds(child, ids)
  }
}

export function nodeIdOf(node: MarkmapNode): string | null {
  const match = /data-node-id="([^"]+)"/.exec(String(node.content ?? ''))
  return match ? match[1] : null
}

/**
 * First node that was not in the previous render (pre-order). The root is
 * skipped because it is the map title, not a generated topic.
 */
export function findFirstNew(
  node: MarkmapNode | null | undefined,
  known: Set<string>,
  root: MarkmapNode | null | undefined,
): MarkmapNode | null {
  if (!node) return null
  const id = nodeIdOf(node)
  if (node !== root && id && !known.has(id)) {
    return node
  }
  for (const child of node.children || []) {
    const found = findFirstNew(child, known, root)
    if (found) return found
  }
  return null
}

/**
 * Fold all but the newest `keepLast` top-level branches so a long lecture stays
 * readable in "focus recent" mode.
 */
export function collapseOlderBranches(
  root: MarkmapNode | null | undefined,
  keepLast: number,
): void {
  const children = root?.children || []
  if (children.length <= keepLast) return
  children.forEach((child, index) => {
    // A pinned branch is the user saying "keep this in view".
    if (child.payload?.pinned) return
    if (index < children.length - keepLast) {
      child.payload = { ...(child.payload || {}), fold: 1 }
    }
  })
}

/**
 * `fold` is how markmap stores a collapsed branch. Every custom renderer has to
 * honour it, or collapsing in one layout would be ignored in another.
 */
export function isFolded(node: MarkmapNode): boolean {
  return Boolean((node.payload as Record<string, unknown> | undefined)?.fold)
}

/** The children a renderer should actually draw. */
export function visibleChildren(node: MarkmapNode): MarkmapNode[] {
  return isFolded(node) ? [] : node.children || []
}

/** Depth-first lookup, used by the editor panel. */
export function findNodeById(nodes: MapNode[], id: string): MapNode | null {
  for (const node of nodes || []) {
    if (node.id === id) return node
    const found = findNodeById(node.children || [], id)
    if (found) return found
  }
  return null
}

/** Guard against a malformed tree from an older cache or a bad payload. */
export function normalizeTree(raw: unknown): MapNode[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((entry): entry is MapNode => Boolean(entry) && typeof entry === 'object')
    .map((entry) => {
      const aliases = Array.isArray(entry.aliases)
        ? entry.aliases.filter((alias): alias is string => typeof alias === 'string')
        : []
      const node: MapNode = {
        id: typeof entry.id === 'string' && entry.id ? entry.id : crypto.randomUUID(),
        parentId: typeof entry.parentId === 'string' ? entry.parentId : null,
        label: cleanLabel(entry.label),
        time: hasTime(entry.time) ? entry.time : null,
        note: typeof entry.note === 'string' ? cleanNote(entry.note) : '',
        pinned: entry.pinned === true,
        children: normalizeTree(entry.children),
      }
      if (aliases.length > 0) node.aliases = aliases
      const evidence = cleanEvidence(entry.evidence)
      if (evidence.length > 0) node.evidence = evidence
      if (typeof entry.role === 'string' && entry.role.trim()) {
        node.role = entry.role.trim().slice(0, 32)
      }
      if (typeof entry.modeFit === 'boolean') node.modeFit = entry.modeFit
      return node
    })
    .filter((entry) => entry.label.length > 0)
}
