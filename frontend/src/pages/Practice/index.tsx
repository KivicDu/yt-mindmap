import { t } from '../../lib/i18n'
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import type { AttemptResult } from '../../lib/review'
import type { MapNode } from '../../lib/mindmapTree'
import { getPracticeProject, type ProjectDetail } from '../../lib/projects'
import type { MindMapHandle } from '../../components/MindMap'
import SelfCheckPanel from '../../components/SelfCheckPanel'
import ThemeToggle from '../../components/ThemeToggle'
import '../Workspace/Workspace.css'
import './Practice.css'

const MindMap = lazy(() => import('../../components/MindMap'))

function nodeIds(nodes: MapNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...nodeIds(node.children || [])])
}

export default function PracticePage() {
  const { projectId = '' } = useParams<{ projectId: string }>()
  const navigate = useNavigate()
  const [project, setProject] = useState<ProjectDetail | null>(null)
  const [maskedIds, setMaskedIds] = useState<string[]>([])
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [error, setError] = useState('')
  const mapRef = useRef<MindMapHandle>(null)
  const mapRootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    getPracticeProject(projectId)
      .then((data) => {
        if (cancelled) return
        setProject(data)
        setMaskedIds(nodeIds(data.nodes))
      })
      .catch(() => {
        if (!cancelled) setError(t("Không thể mở phần ôn tập này."))
      })
    return () => {
      cancelled = true
    }
  }, [projectId])

  const syncMap = useCallback(() => {
    if (project) mapRef.current?.updateTree(project.title, project.nodes)
  }, [project])

  useEffect(() => {
    syncMap()
  }, [syncMap])

  const marks = useMemo(
    () => new Map(result?.recall.items.map((item) => [item.id, item.correct]) || []),
    [result],
  )

  useEffect(() => {
    const root = mapRootRef.current
    if (!root) return

    const applyMarks = () => {
      root.querySelectorAll<HTMLElement>('[data-node-id]').forEach((element) => {
        const id = element.dataset.nodeId
        if (!id) return
        const node = element.closest('.markmap-node, .radial-node')
        if (!node) return
        const verdict = marks.get(id)
        node.classList.toggle('practice-node--correct', verdict === true)
        node.classList.toggle('practice-node--incorrect', verdict === false)
      })
    }

    const observer = new MutationObserver(applyMarks)
    observer.observe(root, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true,
    })
    applyMarks()
    return () => observer.disconnect()
  }, [marks, project])

  const updateMasks = useCallback((ids: string[]) => setMaskedIds(ids), [])
  const updateResult = useCallback((next: AttemptResult | null) => setResult(next), [])
  const closePractice = useCallback(() => navigate(`/app/${projectId}`), [navigate, projectId])
  const focusTarget = useCallback((id: string) => mapRef.current?.focusNode?.(id), [])
  const seekInWorkspace = useCallback(
    (seconds: number) => navigate(`/app/${projectId}?t=${seconds}`),
    [navigate, projectId],
  )

  return (
    <div className="app-shell practice-shell">
      <a className="skip-link" href="#workspace-main">{t("Bỏ qua tới nội dung chính")}</a>
      <header className="app-topbar">
        <div className="app-topbar__row">
          <Link className="app-brand" to="/dashboard" aria-label={t("yt-mindmap — về trang chủ")}>
            <img className="app-brand__mark" src="/yt-mindmap-icon.png" alt="" aria-hidden="true" />
            <span className="app-brand__text">yt-mindmap</span>
          </Link>
          <span className="practice__project-title" title={project?.title}>
            {project?.title || t("Đang mở phần ôn tập…")}
          </span>
          <div className="app-topbar__actions">
            {project && (
              <Link className="btn btn--ghost btn--sm" to={`/app/${project.id}`}>
                {t("Mở Workplace")}
              </Link>
            )}
            <ThemeToggle />
          </div>
        </div>
      </header>

      {error ? (
        <main className="practice__error" id="workspace-main" role="alert">
          <p>{error}</p>
          <Link className="btn btn--outline btn--sm" to="/dashboard">{t("Về Dashboard")}</Link>
        </main>
      ) : project ? (
        <main className="workspace workspace--practice" id="workspace-main" tabIndex={-1}>
          <section className="panel practice__map-panel" aria-label={t("Sơ đồ tư duy")}>
            <header className="panel__head">
              <div className="panel__heading">
                <h1 className="panel__title">{t("Sơ đồ tư duy")}</h1>
                <p className="panel__sub">{t("Nhãn nhánh được che trong lúc ôn tập")}</p>
              </div>
            </header>
            <div className="panel__body panel__body--canvas practice__map" ref={mapRootRef}>
              <Suspense fallback={<div className="canvas-loading">{t("Đang tải sơ đồ…")}</div>}>
                <MindMap
                  ref={mapRef}
                  layout={project.map_layout}
                  palette={project.map_palette}
                  maskedIds={maskedIds}
                  onReady={syncMap}
                />
              </Suspense>
            </div>
          </section>

          <section className="panel practice__answer-panel" aria-label={t("Ôn tập")}>
            <SelfCheckPanel
              projectId={project.id}
              nodes={project.nodes}
              cues={project.transcript}
              onSeek={seekInWorkspace}
              onFocusTarget={focusTarget}
              onMaskedIdsChange={updateMasks}
              onResultChange={updateResult}
              onClose={closePractice}
            />
          </section>
        </main>
      ) : (
        <main className="practice__loading" id="workspace-main" role="status">
          {t("Đang mở phần ôn tập…")}
        </main>
      )}
    </div>
  )
}
