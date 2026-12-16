export interface MapNodeClickTarget {
  nodeId: string | null
  seekSeconds: number | null
}

interface ClickElement {
  closest(selector: string): ClickElement | null
  querySelector(selector: string): ClickElement | null
  getAttribute(name: string): string | null
}

export function readMapNodeClickTarget(target: ClickElement | null): MapNodeClickTarget {
  if (!target) return { nodeId: null, seekSeconds: null }

  const nodeGroup = target.closest('g.markmap-node, g.radial-node')
  const nodeHolder =
    target.closest('[data-node-id]') ?? nodeGroup?.querySelector('[data-node-id]') ?? null
  const anchor =
    target.closest('a') ?? nodeGroup?.querySelector('a[href^="#seek-"]') ?? null
  const match = anchor?.getAttribute('href')?.match(/#seek-([\d.]+)/)

  return {
    nodeId: nodeHolder?.getAttribute('data-node-id') ?? null,
    seekSeconds: match ? Number.parseFloat(match[1]) : null,
  }
}
