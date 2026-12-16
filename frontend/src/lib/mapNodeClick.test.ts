import { describe, expect, it } from 'vitest'
import { readMapNodeClickTarget } from './mapNodeClick'

interface ElementStub {
  closest(selector: string): ElementStub | null
  querySelector(selector: string): ElementStub | null
  getAttribute(name: string): string | null
}

function stubElement(
  attributes: Record<string, string> = {},
  closest: Record<string, ElementStub> = {},
  descendants: Record<string, ElementStub> = {},
): ElementStub {
  let element: ElementStub
  element = {
    closest: (selector) =>
      (selector === '[data-node-id]' && attributes['data-node-id'] ? element : null) ??
      closest[selector] ??
      null,
    querySelector: (selector) => descendants[selector] ?? null,
    getAttribute: (name) => attributes[name] ?? null,
  }
  return element
}

describe('readMapNodeClickTarget', () => {
  it('resolves a Markmap shape click to the node label and timestamp', () => {
    const holder = stubElement({ 'data-node-id': 'node-1' })
    const anchor = stubElement({ href: '#seek-42.5' })
    const group = stubElement({}, {}, {
      '[data-node-id]': holder,
      'a[href^="#seek-"]': anchor,
    })
    const target = stubElement({}, {
      'g.markmap-node, g.radial-node': group,
    })

    expect(readMapNodeClickTarget(target)).toEqual({
      nodeId: 'node-1',
      seekSeconds: 42.5,
    })
  })

  it('resolves a captured SVG click from the selected radial node itself', () => {
    const target = stubElement({
      'data-node-id': 'node-2',
    })

    expect(readMapNodeClickTarget(target)).toEqual({
      nodeId: 'node-2',
      seekSeconds: null,
    })
  })

  it('returns no selection for clicks outside map nodes', () => {
    expect(readMapNodeClickTarget(stubElement())).toEqual({
      nodeId: null,
      seekSeconds: null,
    })
  })
})
