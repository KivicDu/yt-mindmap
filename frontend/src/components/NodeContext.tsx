import { t } from '../lib/i18n'
import { useEffect, useRef, useState } from 'react'
import {
  fetchEntityContext,
  fetchEntityContextEnabled,
  isContextCandidate,
  type EntityContext,
} from '../lib/entityContext'
import './NodeContext.css'

interface NodeContextProps {
  label: string
  lang: string | null
}

type Phase = 'idle' | 'loading' | 'ready'

/**
 * ADR 0020: a sourced context card, only after the learner asks for it.
 *
 * There is no auto-load: the label may be a private rename, and most nodes are
 * phrases rather than entities. A miss, a timeout or a disabled feature removes
 * the row instead of leaving an empty box behind.
 */
export default function NodeContext({ label, lang }: NodeContextProps) {
  const [enabled, setEnabled] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [entity, setEntity] = useState<EntityContext | null>(null)
  const abortRef = useRef<AbortController | null>(null)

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

  if (!enabled || !lang || !isContextCandidate(label)) return null
  if (phase === 'ready' && !entity) return null

  const load = async () => {
    if (phase === 'loading') return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setPhase('loading')
    const result = await fetchEntityContext(label, lang, controller.signal)
    if (controller.signal.aborted) return
    setEntity(result)
    setPhase('ready')
  }

  const showCard = phase === 'ready' && entity !== null

  return (
    <section
      className={`node-context${showCard ? ' node-context--card' : ''}`}
      aria-live="polite"
    >
      {phase === 'idle' && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => void load()}>
          {t("Tra bối cảnh")}
        </button>
      )}
      {phase === 'loading' && <p className="node-context__status">{t("Đang tra bối cảnh…")}</p>}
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
              {t("Đọc bài trên Wikipedia")}
            </a>
            <span className="node-context__license">
              {t("Nguồn: Wikipedia ·")} {entity.license}
            </span>
          </footer>
        </>
      )}
    </section>
  )
}
