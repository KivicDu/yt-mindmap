import { useCallback, useEffect, useRef, useState } from 'react'
import {
  fetchEntityContext,
  fetchEntityContextEnabled,
  isContextCandidate,
  type EntityContext,
} from '../lib/entityContext'
import './NodeContext.css'

interface NodeContextProps {
  lang: string | null
}

type Phase = 'idle' | 'loading' | 'ready'

/** The result carries its query, so editing the term never shows a stale card. */
interface Result {
  term: string
  phase: Phase
  entity: EntityContext | null
}

/**
 * The node label can be a whole sentence, so only the explicit search term is
 * sent to Wikipedia. The learner can enter one word or a meaningful phrase.
 */
export default function NodeContext({ lang }: NodeContextProps) {
  const [enabled, setEnabled] = useState(false)
  const [term, setTerm] = useState('')
  const [result, setResult] = useState<Result>({ term: '', phase: 'idle', entity: null })
  const abortRef = useRef<AbortController | null>(null)

  const copy =
    lang === 'en'
      ? {
          termLabel: 'Word or phrase',
          placeholder: 'Enter the selected term',
          hint: 'Use a short term from the node, not the full sentence.',
          lookup: 'Look up',
          loading: 'Looking up Wikipedia…',
          missing: (value: string) => `No Wikipedia article found for “${value}”.`,
          source: 'Source: Wikipedia',
          read: 'Read on Wikipedia',
        }
      : {
          termLabel: 'Từ hoặc cụm từ',
          placeholder: 'Nhập từ cần tìm hiểu',
          hint: 'Nhập từ ngắn trong node, không nhập cả câu.',
          lookup: 'Tra cứu',
          loading: 'Đang tra cứu Wikipedia…',
          missing: (value: string) => `Không tìm thấy bài Wikipedia cho “${value}”.`,
          source: 'Nguồn: Wikipedia',
          read: 'Đọc bài trên Wikipedia',
        }

  const normalizedTerm = term.trim()
  const phase: Phase = result.term === normalizedTerm ? result.phase : 'idle'
  const entity: EntityContext | null =
    result.term === normalizedTerm ? result.entity : null

  const load = useCallback(async () => {
    const query = term.trim()
    if (!lang || !isContextCandidate(query)) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setResult({ term: query, phase: 'loading', entity: null })
    const found = await fetchEntityContext(query, lang, controller.signal)
    if (controller.signal.aborted) return
    setResult({ term: query, phase: 'ready', entity: found })
  }, [lang, term])

  useEffect(() => {
    let active = true
    void fetchEntityContextEnabled().then((value) => {
      if (active) setEnabled(value)
    })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => () => abortRef.current?.abort(), [])

  if (!enabled || !lang) return null

  const showCard = phase === 'ready' && entity !== null

  return (
    <section className="node-context">
      <form
        className="node-context__search"
        onSubmit={(event) => {
          event.preventDefault()
          void load()
        }}
      >
        <label className="field-label" htmlFor="node-context-term">
          {copy.termLabel}
        </label>
        <div className="node-context__search-row">
          <input
            id="node-context-term"
            className="field"
            value={term}
            maxLength={80}
            placeholder={copy.placeholder}
            disabled={phase === 'loading'}
            onChange={(event) => setTerm(event.target.value)}
          />
          <button
            type="submit"
            className="btn btn--outline btn--sm"
            disabled={phase === 'loading' || !isContextCandidate(normalizedTerm)}
          >
            {phase === 'loading' ? copy.loading : copy.lookup}
          </button>
        </div>
        <span className="field-hint">{copy.hint}</span>
      </form>
      {phase === 'ready' && !entity && (
        <p className="node-context__status" role="status">{copy.missing(normalizedTerm)}</p>
      )}
      {showCard && entity && (
        <>
          <header className="node-context__head">
            <h3 className="node-context__title">{entity.title}</h3>
            {entity.description && (
              <p className="node-context__desc">{entity.description}</p>
            )}
          </header>
          <p className="node-context__extract">{entity.extract}</p>
          <footer className="node-context__foot">
            <a
              className="node-context__link"
              href={entity.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {copy.read}
            </a>
            <span className="node-context__license">{copy.source} · {entity.license}</span>
          </footer>
        </>
      )}
    </section>
  )
}
