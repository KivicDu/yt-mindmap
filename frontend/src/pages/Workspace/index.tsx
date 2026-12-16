import { t } from '../../lib/i18n'
import { uiDateLocale } from '../../lib/uiLocale'
import {
  lazy,
  Suspense,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
} from 'react'
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Link, useBlocker, useLocation, useNavigate, useParams } from 'react-router-dom'
import YouTube from 'react-youtube'
import type { YouTubeProps } from 'react-youtube'
import './Workspace.css'
import ThemeToggle from '../../components/ThemeToggle'
import PaletteSelect from '../../components/PaletteSelect'
import MapStyleDialog from '../../components/MapStyleDialog'
import ShortcutHelp from '../../components/ShortcutHelp'
import ChapterRail from '../../components/ChapterRail'
import TranscriptPanel, {
  type TranscriptCue as TranscriptEntry,
} from '../../components/TranscriptPanel'
import { useAuth } from '../../context/AuthContext'
import type { MindMapHandle } from '../../components/MindMap'
import {
  countNodes,
  findNodeById,
  formatTime,
  normalizeTree,
  type MapNode,
} from '../../lib/mindmapTree'
import {
  autosaveProject,
  clearLocalDraft,
  formatWhen,
  listProjectVersions,
  readLocalDraft,
  restoreProjectVersion,
  shareUrl,
  updateProject,
  writeLocalDraft,
  type LocalDraft,
  type ProjectVersionSummary,
} from '../../lib/projects'
import { API_BASE, getAccessToken, refreshSession } from '../../lib/api'
import { exportMap, type ExportFormat } from '../../lib/mapExport'
import {
  contentMode,
  hasStoredStyle,
  isContentMode,
  isMapLayout,
  MODE_LABELS,
  modeSwitch,
  normalizeStyle,
  readStoredStyle,
  storeStyle,
  styleFromSearch,
  stripStyleFromSearch,
  type ContentMode,
  type MapStyle,
} from '../../lib/mapStyle'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/useToast'
import { buildChapters } from '../../lib/chapters'
import { parseDeepLink, stripDeepLinkFromSearch, type DeepLink } from '../../lib/deepLink'
import VideoSourcePicker from '../../components/VideoSourcePicker'
import NodeContext from '../../components/NodeContext'
import { isTypingTarget, shortcutFor } from '../../lib/shortcuts'
import { contextLanguage } from '../../lib/entityContext'
import { PlaybackClock } from '../../lib/playbackClock'
import { PlaybackProgress, PlaybackTime } from '../../components/PlaybackTime'
import {
  defaultOutputLanguage,
  OUTPUT_LANGUAGES,
  normalizeOutputLanguage,
  outputLanguageName,
  readStoredOutputLanguage,
  storeOutputLanguage,
} from '../../lib/outputLanguage'
import {
  extractVideoId,
  fetchTranscriptTrack,
  isCaptionOnlyProblem,
  listTranscriptLanguages,
  playerErrorMessage,
  transcriptErrorMessage,
  transcriptSourceLabel,
  transcriptStatusText,
  TranscriptLanguagesError,
  watchUrl,
  type PlayerErrorInfo,
  type TranscriptLanguage,
  type TranscriptSource,
  type VideoInfo,
} from '../../lib/youtube'

// markmap + d3 are heavy; load them after the player shell is interactive.
const MindMap = lazy(() => import('../../components/MindMap'))

/** Draft of the node being edited; separate from the tree until saved. */
interface NodeDraft {
  id: string
  label: string
  note: string
  pinned: boolean
}

type StatusKind = 'idle' | 'busy' | 'ok' | 'error'

interface Status {
  kind: StatusKind
  text: string
}

class RequestError extends Error {
  readonly code?: string

  constructor(message: string, code?: string) {
    super(message)
    this.name = 'RequestError'
    this.code = code
  }
}

interface AsrQueuedResult {
  kind: 'asr'
  jobId: string
  videoId: string
  title: string | null
  maxSeconds: number
}

interface TranscriptSessionResult {
  kind: 'session'
  data: any
}

type TranscriptFetchResult = AsrQueuedResult | TranscriptSessionResult

interface AsrProgress {
  jobId: string
  stage: string
  elapsedSeconds: number
  maxSeconds: number
}

const defaultTitle = () => t("Bài giảng")
const AUTO_UPDATE_SECONDS = 15
const AUTOSAVE_SECONDS = 2.5

type SessionRole = 'owner' | 'editor' | 'viewer'

type DetailTab = 'session' | 'transcript' | 'history'

/**
 * `/node` and `/update-map` are outside `/api` because they belong to the
 * live-session module, so they need the bearer token attached by hand. A
 * shared editor's writes must be attributable, and a viewer must stay read-only.
 */
async function authedFetch(
  path: string,
  method: string = 'GET',
  body?: unknown,
): Promise<Response> {
  const send = () => {
    const headers: Record<string, string> = {}
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    const token = getAccessToken()
    if (token) headers.Authorization = `Bearer ${token}`
    return fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  }

  let response = await send()
  if (response.status === 401 && getAccessToken()) {
    if (await refreshSession()) response = await send()
  }
  return response
}

async function sessionRequest(
  path: string,
  method: string,
  body: unknown,
): Promise<Response> {
  return authedFetch(path, method, body)
}

interface VerificationCounts {
  checked: number
  grounded: number
  repaired: number
  dropped: number
  model_used: boolean
  mode_checked?: number
  mode_dropped?: number
  mode_status?: 'ok' | 'quote_only' | 'light'
  mode_note?: string
}

type Generator = 'gemini' | 'local'

/** One reader for the grounding stats, whichever endpoint sent them. */
function readVerification(raw: unknown): VerificationCounts | null {
  if (!raw || typeof raw !== 'object') return null
  const value = raw as Record<string, unknown>
  if (typeof value.checked !== 'number') return null
  return {
    checked: value.checked,
    grounded: Number(value.grounded) || 0,
    repaired: Number(value.repaired) || 0,
    dropped: Number(value.dropped) || 0,
    model_used: value.model_used === true,
    mode_checked: Number(value.mode_checked) || 0,
    mode_dropped: Number(value.mode_dropped) || 0,
    mode_status:
      value.mode_status === 'quote_only' || value.mode_status === 'light' || value.mode_status === 'ok'
        ? value.mode_status
        : undefined,
    mode_note: typeof value.mode_note === 'string' ? value.mode_note : undefined,
  }
}

function App() {
  const { status: authStatus } = useAuth()
  const toast = useToast()
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState('')
  const [videoId, setVideoId] = useState<string | null>(null)
  const [mapTitle, setMapTitle] = useState(defaultTitle())
  const [nodeCount, setNodeCount] = useState(0)
  const [player, setPlayer] = useState<any>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [playbackClock] = useState(() => new PlaybackClock())
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [focusRecent, setFocusRecent] = useState(false)
  const [status, setStatusState] = useState<Status>({ kind: 'idle', text: t("Sẵn sàng") })
  const [verification, setVerification] = useState<VerificationCounts | null>(null)
  const [generator, setGenerator] = useState<Generator | null>(null)
  const [evidenceOpen, setEvidenceOpen] = useState(false)
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([])
  const [transcriptLang, setTranscriptLang] = useState<string | null>(null)
  // One language across the workspace: follow the site language.
  const [outputLanguage, setOutputLanguage] = useState<string | null>(
    () => defaultOutputLanguage(),
  )
  const [outputLanguageBusy, setOutputLanguageBusy] = useState(false)
  const [transcriptSource, setTranscriptSource] = useState<TranscriptSource>(undefined)
  const [asrProgress, setAsrProgress] = useState<AsrProgress | null>(null)
  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null)
  const [playerError, setPlayerError] = useState<PlayerErrorInfo | null>(null)
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [isUpdating, setIsUpdating] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [editor, setEditor] = useState<NodeDraft | null>(null)
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  // The edit drawer is one explicit click away from the context panel, so
  // selecting a branch no longer covers the map (ADR 0020 amendment).
  const [sheetOpen, setSheetOpen] = useState(false)
  const [nodeSheetCollapsed, setNodeSheetCollapsed] = useState(false)
  const [nodeSheetPosition, setNodeSheetPosition] = useState({ top: 12, left: 12 })
  // The context panel only exists after a real node is selected.
  const [contextCard, setContextCard] = useState<{ id: string; label: string } | null>(null)
  const [contextOpen, setContextOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [mapVersion, setMapVersion] = useState(0)
  const [consumedUntil, setConsumedUntil] = useState(0)
  const [projectId, setProjectId] = useState<string | null>(routeProjectId ?? null)
  const [isDraft, setIsDraft] = useState(false)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [savedAt, setSavedAt] = useState<Date | null>(null)
  const [saveDialog, setSaveDialog] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [pendingDraft, setPendingDraft] = useState<LocalDraft | null>(null)
  const [role, setRole] = useState<SessionRole | null>(null)
  const [ownerName, setOwnerName] = useState<string | null>(null)
  const [summary, setSummary] = useState('')
  const [detailTab, setDetailTab] = useState<DetailTab>('session')
  // Advanced material lives in a sheet so the default screen stays one task:
  // watch the lecture, read the map.
  const [toolsOpen, setToolsOpen] = useState(false)
  const [chaptersOpen, setChaptersOpen] = useState(false)
  const [canvasMenuOpen, setCanvasMenuOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [versions, setVersions] = useState<ProjectVersionSummary[]>([])
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState('')
  const [restoringVersion, setRestoringVersion] = useState<string | null>(null)
  const [languages, setLanguages] = useState<TranscriptLanguage[]>([])
  const [languagesLoading, setLanguagesLoading] = useState(false)
  const [languagesError, setLanguagesError] = useState('')
  const [languageBusy, setLanguageBusy] = useState(false)
  const [bilingual, setBilingual] = useState(false)
  const [secondaryEntries, setSecondaryEntries] = useState<TranscriptEntry[]>([])
  const [secondaryLang, setSecondaryLang] = useState<string | null>(null)
  const [secondaryBusy, setSecondaryBusy] = useState(false)
  const [secondaryError, setSecondaryError] = useState('')
  const [exporting, setExporting] = useState<ExportFormat | null>(null)
  const [showHelp, setShowHelp] = useState(false)
  // The look chosen in the picker. A URL param wins (the dashboard hands the
  // choice over that way), then the learner's last choice, then the default.
  const [mapStyle, setMapStyle] = useState<MapStyle>(
    () => styleFromSearch(window.location.search) ?? readStoredStyle(),
  )
  // A first visit lands on a blank workspace, so the look is asked for before
  // anything is built — the "choose before you start" step. A saved project
  // carries its own look, and a returning learner already has a stored choice,
  // so neither of them is interrupted.
  const [styleOpen, setStyleOpen] = useState(
    () =>
      !routeProjectId &&
      styleFromSearch(window.location.search) === null &&
      !hasStoredStyle(),
  )
  // True only while the dialog is the "choose before you start" step, so it can
  // say "Bắt đầu" instead of "Áp dụng" the way the dashboard picker does.
  const [styleIntro, setStyleIntro] = useState(styleOpen)
  // The thinking mode the current content was built for (ADR 0013). Changing
  // the drawing (`tree` ↔ `tree-down`) does not change it; changing the mode
  // offers a rebuild instead of spending tokens behind the learner's back.
  const [builtMode, setBuiltMode] = useState<ContentMode>(() =>
    contentMode((styleFromSearch(window.location.search) ?? readStoredStyle()).layout),
  )
  const [rebuildOffer, setRebuildOffer] = useState<ContentMode | null>(null)
  const [rebuilding, setRebuilding] = useState(false)

  const urlInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const canvasMenuRef = useRef<HTMLDivElement>(null)
  const canvasBodyRef = useRef<HTMLDivElement>(null)
  const nodeSheetRef = useRef<HTMLElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const mindmapRef = useRef<MindMapHandle>(null)
  const eventSourceRef = useRef<EventSource | null>(null)
  const isUpdatingRef = useRef(false)
  const aiRetryRef = useRef<number | null>(null)
  const aiRetryDelayRef = useRef(8000)
  const lastTriggerRef = useRef(0)
  const currentTimeRef = useRef(0)
  const loadTokenRef = useRef(0)
  const asrTimerRef = useRef<number | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const requestUpdateRef = useRef<(atTime?: number) => Promise<void>>(async () => {})
  const nodesRef = useRef<MapNode[]>([])
  const titleRef = useRef<string>(defaultTitle())
  const projectIdRef = useRef<string | null>(routeProjectId ?? null)
  const saveRef = useRef<() => Promise<boolean>>(async () => false)
  const languagesLoadedRef = useRef(false)
  const languagesRequestRef = useRef(false)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const styleRef = useRef(mapStyle)
  const outputLanguageRef = useRef(outputLanguage)
  const builtModeRef = useRef(builtMode)
  // Read once, before the mount effect removes the params from the URL. The
  // jump is a one-time action, not a persistent filter on the workspace.
  const deepLinkRef = useRef<DeepLink>(parseDeepLink(window.location.search))
  const pendingFocusRef = useRef<string | null>(null)
  const shareSlugRef = useRef<string | null>(null)
  // Provenance carried across the videoId reset when a guest draft is restored.
  const restoredProvenanceRef = useRef<{
    videoId: string
    generator: Generator | null
    verification: VerificationCounts | null
  } | null>(null)

  useEffect(() => {
    if (!canvasMenuOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!canvasMenuRef.current?.contains(event.target as Node)) setCanvasMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [canvasMenuOpen])

  useEffect(() => {
    if (!moreOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (!moreMenuRef.current?.contains(event.target as Node)) setMoreOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [moreOpen])

  useEffect(() => {
    if (!chaptersOpen) return
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (!(target instanceof Element)) { setChaptersOpen(false); return }
      if (target.closest('.lecture-chapters') || target.closest('.chapter-rail')) return
      setChaptersOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [chaptersOpen])

  const setStatus = useCallback((text: string, kind: StatusKind = 'idle') => {
    setStatusState({ kind, text })
  }, [])

  // `null` means a fresh local session, which is editable by definition.
  const canEdit = role !== 'viewer'

  useEffect(() => {
    sessionIdRef.current = sessionId
  }, [sessionId])

  // A new video starts with a new provenance; never carry the previous map's
  // "local" or "AI" label over to it. A restored guest draft is the one case
  // where the provenance that belongs to the incoming video is already known.
  useEffect(() => {
    const restored = restoredProvenanceRef.current
    restoredProvenanceRef.current = null
    if (restored && restored.videoId === videoId) {
      // The session response may already have a newer claim; the draft is the
      // fallback, not the winner.
      setGenerator((current) => current ?? restored.generator)
      setVerification((current) => current ?? restored.verification)
    } else {
      setGenerator(null)
      setVerification(null)
    }
    setEvidenceOpen(false)
    // A new lecture cannot keep the previous word's card or edit drawer.
    setContextOpen(false)
    setContextCard(null)
    setSheetOpen(false)
  }, [videoId])

  useEffect(() => {
    styleRef.current = mapStyle
  }, [mapStyle])

  useEffect(() => {
    outputLanguageRef.current = outputLanguage
  }, [outputLanguage])

  useEffect(() => {
    builtModeRef.current = builtMode
  }, [builtMode])

  // The picker hands its choice over as a query param. Once the state above
  // has read it, drop it so a refresh or a shared link does not keep forcing
  // the style over whatever the learner picks next.
  useEffect(() => {
    const search = window.location.search
    const rest = stripDeepLinkFromSearch(stripStyleFromSearch(search))
    if (rest !== search) {
      navigate(`${window.location.pathname}${rest}`, { replace: true })
    }
    // Runs once: the params are gone after the first pass.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Persist the live session. Returns false when the API refused the write. */
  const saveNow = useCallback(
    async (options?: { title?: string; promote?: boolean }): Promise<boolean> => {
      const session = sessionIdRef.current
      if (!session || authStatus !== 'authenticated' || !canEdit) return false
      setSaveState('saving')
      try {
        const summary = await autosaveProject({
          session_id: session,
          project_id: projectIdRef.current,
          map_layout: styleRef.current.layout,
          map_palette: styleRef.current.palette,
        })
        projectIdRef.current = summary.id
        setProjectId(summary.id)
        setIsDraft(summary.is_draft)

        if (options?.promote || options?.title) {
          const title = options.title?.trim()
          const saved = await updateProject(summary.id, {
            ...(title ? { title } : {}),
            ...(options.promote ? { is_draft: false } : {}),
          })
          setIsDraft(saved.is_draft)
          titleRef.current = saved.title
          setMapTitle(saved.title)
        }

        // Keep the browser copy until the server actually holds a map. Signing
        // in used to delete it immediately, so a failed autosave left no copy
        // of a guest's mindmap anywhere.
        if (nodesRef.current.length > 0) clearLocalDraft()
        setSavedAt(new Date())
        setSaveState('saved')
        return true
      } catch (error) {
        console.warn('[autosave]', error)
        setSaveState('error')
        return false
      }
    },
    [authStatus, canEdit],
  )

  useEffect(() => {
    saveRef.current = saveNow
  }, [saveNow])

  // Debounced autosave after the AI adds a branch or the pointer moves.
  // A session that has only fetched captions is not a draft yet (P2-6): an
  // empty project row with the default title would clutter the dashboard.
  useEffect(() => {
    if (authStatus !== 'authenticated' || !sessionId || !canEdit || nodeCount === 0) return
    const timer = setTimeout(() => {
      if (nodesRef.current.length > 0) void saveRef.current()
    }, AUTOSAVE_SECONDS * 1000)
    return () => clearTimeout(timer)
  }, [authStatus, sessionId, mapVersion, consumedUntil, canEdit, nodeCount])

  // Guests get a browser-only draft so a reload does not lose the map.
  useEffect(() => {
    if (authStatus !== 'anonymous' || !videoId || mapVersion === 0) return
    const timer = setTimeout(() => {
      writeLocalDraft({
        videoId,
        url: watchUrl(videoId),
        title: mapTitle,
        nodes: nodesRef.current,
        consumedUntil,
        language: transcriptLang,
        outputLanguage,
        mapLayout: styleRef.current.layout,
        mapPalette: styleRef.current.palette,
        generator,
        verification,
        savedAt: new Date().toISOString(),
      })
      setSavedAt(new Date())
      setSaveState('saved')
    }, 900)
    return () => clearTimeout(timer)
  }, [
    authStatus,
    videoId,
    mapVersion,
    consumedUntil,
    mapTitle,
    transcriptLang,
    outputLanguage,
    generator,
    verification,
  ])

  // Do not surface the guest banner after sign-in; saveNow removes the browser
  // copy once the account has a map, so a failed autosave keeps the fallback.
  useEffect(() => {
    if (authStatus === 'authenticated') setPendingDraft(null)
  }, [authStatus])

  /** Single place that swaps the tree, so the counter can never drift. */
  const applyNodes = useCallback((nodes: MapNode[], focusNew: boolean) => {
    const normalized = normalizeTree(nodes)
    nodesRef.current = normalized
    setNodeCount(countNodes(normalized))
    setMapVersion((version) => version + 1)
    mindmapRef.current?.updateTree(titleRef.current, normalized, { focusNew })
  }, [])

  /** Select a linked node and reveal it once its renderer exists. */
  const showLinkedNode = useCallback((id: string) => {
    const node = findNodeById(nodesRef.current, id)
    if (!node) return
    setSelectedNodeId(id)
    setSheetOpen(false)
    setContextCard({ id: node.id, label: node.label })
    setContextOpen(true)
    setEvidenceOpen(false)
    if (mindmapRef.current?.focusNode) mindmapRef.current.focusNode(id)
    else pendingFocusRef.current = id
  }, [])

  /** Copy a link that opens the shared project at this moment and idea. */
  const copyMomentLink = useCallback(async () => {
    const base = shareSlugRef.current
      ? shareUrl(shareSlugRef.current)
      : `${window.location.origin}${projectIdRef.current ? `/app/${projectIdRef.current}` : window.location.pathname}`
    const link = new URL(base)
    const seconds = Math.floor(playbackClock.getSnapshot())
    if (seconds > 0) link.searchParams.set('t', String(seconds))
    if (selectedNodeId) link.searchParams.set('node', selectedNodeId)
    try {
      await navigator.clipboard.writeText(link.toString())
      toast.show({
        message:
          seconds > 0 || selectedNodeId
            ? t("Đã sao chép link tới thời điểm và nhánh này")
            : t("Đã sao chép link dự án"),
        tone: 'success',
      })
    } catch {
      toast.show({ message: t("Không sao chép được link. Hãy kiểm tra quyền clipboard."), tone: 'error' })
    }
  }, [playbackClock, selectedNodeId, toast])

  const applyLoadResult = (data: any, vid: string, label: string) => {
    if (data.session_id) {
      setSessionId(data.session_id)
      sessionIdRef.current = data.session_id
    }

    // A saved project carries its own look, so reopening it looks the way the
    // learner left it rather than the way the last project happened to look.
    if (data.map_layout || data.map_palette) {
      setMapStyle(
        normalizeStyle({ layout: data.map_layout, palette: data.map_palette }),
      )
    }

    // The content mode is not the drawing: a project saved as "bubble" may
    // still hold tree content from before ADR 0013, which is what the rebuild
    // bar is for.
    const layout = isMapLayout(data.map_layout) ? data.map_layout : styleRef.current.layout
    const mode = isContentMode(data.map_mode) ? data.map_mode : contentMode(layout)
    setBuiltMode(mode)
    const change = modeSwitch(layout, mode, {
      hasContent: Array.isArray(data.nodes) && data.nodes.length > 0,
      canEdit: data.can_edit !== false,
    })
    setRebuildOffer(change?.offer ? change.mode : null)

    if (Array.isArray(data.transcript)) {
      setTranscript(data.transcript)
    }
    setTranscriptLang(typeof data.language === 'string' ? data.language : null)
    // Keep the workspace in one language: follow the site's language.
    // The selector can still change it for this map when the learner asks.
    {
      const language = readStoredOutputLanguage() ?? defaultOutputLanguage()
      setOutputLanguage(language)
      outputLanguageRef.current = language
    }
    setTranscriptSource(
      ['youtube_manual', 'youtube_auto', 'upload', 'asr'].includes(data.transcript_source)
        ? data.transcript_source
        : undefined,
    )
    setSummary(typeof data.summary === 'string' ? data.summary : '')
    setLanguages([])
    setLanguagesError('')
    languagesLoadedRef.current = false
    setBilingual(false)
    setSecondaryEntries([])
    setSecondaryLang(null)
    setSecondaryBusy(false)
    setSecondaryError('')

    shareSlugRef.current =
      typeof data.share_slug === 'string' && data.share_slug ? data.share_slug : null

    const resolvedTitle = data.title || vid || defaultTitle()
    titleRef.current = resolvedTitle
    setMapTitle(resolvedTitle)

    if (Array.isArray(data.nodes)) {
      applyNodes(data.nodes, false)
    }
    if (deepLinkRef.current.node) showLinkedNode(deepLinkRef.current.node)

    if (data.role === 'owner' || data.role === 'editor' || data.role === 'viewer') {
      setRole(data.role)
    } else {
      setRole(null)
    }
    setOwnerName(typeof data.owner_name === 'string' ? data.owner_name : null)

    lastTriggerRef.current = Number(data.consumed_until || 0)
    setConsumedUntil(Number(data.consumed_until || 0))

    const suffix = data.cached ? t(" — khôi phục từ bộ nhớ đệm") : ''
    setStatus(t("{0}{1} · {2} mục phụ đề", { 0: label, 1: suffix, 2: data.transcript?.length || 0 }), 'ok')

    // A cached or saved session carries the provenance of the map it restores.
    if (data.generator === 'local' || data.generator === 'gemini') {
      setGenerator(data.generator)
    }
    const restoredVerification = readVerification(data.verification)
    if (restoredVerification) setVerification(restoredVerification)
  }

  const stopAsrPolling = () => {
    if (asrTimerRef.current !== null) {
      window.clearTimeout(asrTimerRef.current)
      asrTimerRef.current = null
    }
    setAsrProgress(null)
  }

  const pollAsrJob = (
    jobId: string,
    id: string,
    maxSeconds: number,
    token: number,
  ) => {
    const poll = async () => {
      asrTimerRef.current = null
      if (token !== loadTokenRef.current) return
      try {
        const response = await authedFetch(
          `/transcript/asr/${encodeURIComponent(jobId)}`,
        )
        const body: any = await response.json().catch(() => ({}))
        if (token !== loadTokenRef.current) return
        if (!response.ok) {
          const code = body?.detail?.code
          stopAsrPolling()
          setIsLoading(false)
          setStatus(transcriptStatusText(code), 'error')
          setUrlError(transcriptErrorMessage(code))
          return
        }
        if (body.status === 'ready' && body.session) {
          stopAsrPolling()
          setIsLoading(false)
          applyLoadResult(body.session, id, t("Đã nghe audio"))
          return
        }
        if (body.status === 'failed') {
          const code = body?.error?.code
          stopAsrPolling()
          setIsLoading(false)
          setStatus(transcriptStatusText(code), isCaptionOnlyProblem(code) ? 'idle' : 'error')
          setUrlError(transcriptErrorMessage(code))
          return
        }
        if (body.status === 'cancelled') {
          stopAsrPolling()
          setIsLoading(false)
          setStatus(t("Đã huỷ lượt nghe audio"), 'idle')
          return
        }
        setAsrProgress({
          jobId,
          stage: String(body.stage || 'queued'),
          elapsedSeconds: Number(body.elapsed_seconds || 0),
          maxSeconds,
        })
        asrTimerRef.current = window.setTimeout(() => void poll(), 2000)
      } catch (error: unknown) {
        if (token !== loadTokenRef.current) return
        stopAsrPolling()
        setIsLoading(false)
        setStatus(t("Không kiểm tra được tiến trình nghe audio"), 'error')
        setUrlError(t("Thử tải lại trang, hoặc tải file .srt/.vtt bên dưới."))
        console.warn('[asr]', error)
      }
    }
    void poll()
  }

  const cancelAsr = async () => {
    const jobId = asrProgress?.jobId
    const token = loadTokenRef.current
    stopAsrPolling()
    if (!jobId) return
    try {
      await authedFetch(`/transcript/asr/${encodeURIComponent(jobId)}`, 'DELETE')
    } catch (error: unknown) {
      console.warn('[asr cancel]', error)
    }
    if (token === loadTokenRef.current) {
      setIsLoading(false)
      setStatus(t("Đã huỷ lượt nghe audio"), 'idle')
      setUrlError('')
    }
  }

  const applyTranscriptResult = (
    result: TranscriptFetchResult,
    id: string,
    label: string,
    token: number,
  ) => {
    if (token !== loadTokenRef.current) return
    if (result.kind === 'session') {
      applyLoadResult(result.data, id, label)
      return
    }
    // 202: the player can start while the job runs. The map pane gets a plain
    // progress panel and the same applyLoadResult path handles the final cues.
    setAsrProgress({
      jobId: result.jobId,
      stage: 'queued',
      elapsedSeconds: 0,
      maxSeconds: result.maxSeconds,
    })
    setUrlError('')
    setStatus(t("IVAN đang nghe audio để tạo phụ đề…"), 'busy')
    pollAsrJob(result.jobId, id || result.videoId, result.maxSeconds, token)
  }

  const recreateSession = useCallback(async () => {
    if (!videoId) return
    try {
      const result = await fetchTranscript(
        projectIdRef.current ? { projectId: projectIdRef.current } : { url },
      )
      applyTranscriptResult(result, videoId, t("Đã khôi phục phiên làm việc"), loadTokenRef.current)
    } catch (e: any) {
      setStatus(t("Không khôi phục được phiên: {0}", { 0: e.message }), 'error')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, videoId, setStatus])

  /**
   * POST to a session endpoint. These live outside `/api`, so the access token
   * is attached by hand; a guest call simply goes without one.
   */
  const requestError = async (response: Response, fallback: string) => {
    const payload = await response.json().catch(() => null)
    const detail =
      payload && typeof payload === 'object' && 'detail' in payload ? payload.detail : undefined
    const code =
      detail && typeof detail === 'object' && 'code' in detail && typeof detail.code === 'string'
        ? detail.code
        : undefined
    const message =
      detail && typeof detail === 'object' && 'message' in detail && typeof detail.message === 'string'
        ? detail.message
        : typeof detail === 'string'
          ? detail
          : fallback
    return new RequestError(message, code ?? (typeof detail === 'string' ? detail : undefined))
  }

  const postJson = async (path: string, body: unknown, fallback: string) => {
    const response = await authedFetch(path, 'POST', body)

    if (!response.ok) throw await requestError(response, fallback)
    return response.json()
  }

  const fetchTranscript = async (payload: {
    url?: string
    fileContent?: string
    projectId?: string
    initialNodes?: MapNode[]
    resumeAt?: number
    title?: string
    outputLanguage?: string | null
  }): Promise<TranscriptFetchResult> => {
    const body: any = {}
    if (payload.url) body.url = payload.url
    if (payload.fileContent) body.file_content = payload.fileContent
    if (payload.projectId) body.project_id = payload.projectId
    if (payload.initialNodes) body.initial_nodes = payload.initialNodes
    if (payload.resumeAt !== undefined) body.resume_at = payload.resumeAt
    if (payload.title) body.title = payload.title
    if (payload.outputLanguage !== undefined) {
      body.output_language = normalizeOutputLanguage(payload.outputLanguage)
    }
    // The first chunk should already be extracted for the chosen mode; the
    // backend ignores this for saved projects, which carry their own.
    body.map_layout = styleRef.current.layout

    const response = await authedFetch('/transcript', 'POST', body)
    if (!response.ok) throw await requestError(response, t("Không thể tải phụ đề"))
    const data: any = await response.json()
    if (response.status === 202 && data?.status === 'asr_queued' && data.job_id) {
      return {
        kind: 'asr',
        jobId: data.job_id,
        videoId: String(data.video_id || ''),
        title: typeof data.title === 'string' ? data.title : null,
        maxSeconds: Number(data.asr?.max_seconds || 10_800),
      }
    }
    return { kind: 'session', data }
  }

  const loadVideo = async (id: string) => {
    if (!id || !id.trim()) return
    const token = ++loadTokenRef.current
    setVideoId(id)
    setPlayer(null)
    setIsPlaying(false)
    setPlayerError(null)
    setVideoInfo(null)
    setTranscript([])
    setVerification(null)
    setTranscriptLang(null)
    setTranscriptSource(undefined)
    stopAsrPolling()
    setSummary('')
    setDetailTab('session')
    setVersions([])
    setVersionsError('')
    setVersionsLoading(false)
    setLanguages([])
    setLanguagesError('')
    setLanguagesLoading(false)
    setLanguageBusy(false)
    setBilingual(false)
    setSecondaryEntries([])
    setSecondaryLang(null)
    setSecondaryBusy(false)
    setSecondaryError('')
    setExporting(null)
    languagesLoadedRef.current = false
    languagesRequestRef.current = false
    setSessionId(null)
    sessionIdRef.current = null
    setConsumedUntil(0)
    setProjectId(null)
    projectIdRef.current = null
    setIsDraft(false)
    setRole(null)
    setOwnerName(null)
    setSavedAt(null)
    setSaveState('idle')
    if (routeProjectId) navigate('/app', { replace: true })
    titleRef.current = defaultTitle()
    setMapTitle(defaultTitle())
    applyNodes([], false)
    setEditor(null)
    playbackClock.set(0, true)
    currentTimeRef.current = 0
    lastTriggerRef.current = 0
    setIsLoading(true)
    setUrlError('')
    setStatus(t("Đang tải phụ đề…"), 'busy')

    void fetch(
      `${API_BASE}/video-info?url=${encodeURIComponent(watchUrl(id))}`,
    )
      .then(async (response) => (response.ok ? ((await response.json()) as VideoInfo) : null))
      .then((info) => {
        if (info && token === loadTokenRef.current) {
          setVideoInfo(info)
          if (info.title) {
            titleRef.current = info.title
            setMapTitle(info.title)
          }
        }
      })
      .catch((error: unknown) => {
        console.warn('[video-info]', error)
      })

    try {
      const result = await fetchTranscript({
        url: watchUrl(id),
        outputLanguage: outputLanguageRef.current,
      })
      applyTranscriptResult(result, id, t("Đã tải phụ đề"), token)
    } catch (error: unknown) {
      if (token === loadTokenRef.current) {
        const code = error instanceof RequestError ? error.code : undefined
        console.warn('[transcript]', code || error)
        setStatus(
          transcriptStatusText(code),
          isCaptionOnlyProblem(code) ? 'idle' : 'error',
        )
        setUrlError(transcriptErrorMessage(code))
      }
    } finally {
      if (token === loadTokenRef.current) setIsLoading(false)
    }
  }

  const handleLoadVideo = async (nextUrl?: string) => {
    if (nextUrl !== undefined) {
      setUrl(nextUrl)
      setUrlError('')
    }
    const trimmed = (nextUrl ?? url).trim()
    if (!trimmed) {
      setUrlError(t("Dán link YouTube trước đã."))
      setStatus(t("Chưa có link để tải"), 'error')
      urlInputRef.current?.focus()
      return
    }
    const id = extractVideoId(trimmed)
    if (!id) {
      setUrlError(t("Link chưa đúng dạng. Ví dụ: https://www.youtube.com/watch?v=…"))
      setStatus(t("Link YouTube không hợp lệ"), 'error')
      urlInputRef.current?.focus()
      return
    }
    await loadVideo(id)
  }

  const handleTranscriptUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const token = ++loadTokenRef.current
    setIsLoading(true)
    setUrlError('')
    setStatus(t("Đang đọc {0}…", { 0: file.name }), 'busy')
    try {
      const text = await file.text()
      const result = await fetchTranscript({ url, fileContent: text })
      if (token !== loadTokenRef.current) return
      if (result.kind === 'session') {
        // ADR 0019: an uploaded .srt/.vtt is a text-only private source. The
        // app cannot know what the file's video looks like, so it keeps no
        // player id and must not inherit the previously loaded video.
        const uploadedId = result.data.video_id || ''
        applyLoadResult(result.data, uploadedId, t("Đã tải phụ đề từ file"))
        setVideoId(uploadedId || null)
        setUrl('')
        if (!uploadedId) {
          setPlayer(null)
          setIsPlaying(false)
          setPlayerError(null)
        }
      }
      setEditor(null)
    } catch (e: any) {
      if (token === loadTokenRef.current) {
        setStatus(t("Không đọc được file: {0}", { 0: e.message }), 'error')
      }
    } finally {
      if (token === loadTokenRef.current) setIsLoading(false)
      if (event.target) event.target.value = ''
    }
  }

  const restoreDraft = async () => {
    const draft = pendingDraft
    if (!draft) return
    const token = ++loadTokenRef.current
    setIsLoading(true)
    setUrlError('')
    setUrl(draft.url)
    setStatus(t("Đang khôi phục bản nháp…"), 'busy')
    const draftLanguage = defaultOutputLanguage()
    setOutputLanguage(draftLanguage)
    outputLanguageRef.current = draftLanguage
    try {
      const result = await fetchTranscript({
        url: draft.url,
        initialNodes: draft.nodes,
        resumeAt: draft.consumedUntil,
        title: draft.title,
        outputLanguage: draftLanguage,
      })
      if (token !== loadTokenRef.current) return
      const id = draft.videoId || extractVideoId(draft.url)
      if (id) {
        if (id !== videoId) {
          restoredProvenanceRef.current = {
            videoId: id,
            generator: draft.generator ?? null,
            verification: draft.verification ?? null,
          }
        } else if (draft.generator || draft.verification) {
          setGenerator(draft.generator ?? null)
          setVerification(draft.verification ?? null)
        }
        setVideoId(id)
      }
      if (draft.mapLayout || draft.mapPalette) {
        setMapStyle(
          normalizeStyle({ layout: draft.mapLayout, palette: draft.mapPalette }),
        )
      }
      applyTranscriptResult(
        result,
        id || '',
        t("Đã khôi phục bản nháp trong trình duyệt"),
        token,
      )
      setPendingDraft(null)
    } catch (error: unknown) {
      if (token === loadTokenRef.current) {
        const code = error instanceof RequestError ? error.code : undefined
        setStatus(transcriptStatusText(code), 'error')
        setUrlError(transcriptErrorMessage(code))
      }
    } finally {
      if (token === loadTokenRef.current) setIsLoading(false)
    }
  }

  const discardDraft = () => {
    clearLocalDraft()
    setPendingDraft(null)
  }

  const openSaveDialog = () => {
    setDraftTitle(mapTitle)
    setSaveDialog(true)
  }

  const confirmSave = async (): Promise<boolean> => {
    const saved = await saveNow({ title: draftTitle, promote: true })
    if (saved) {
      setSaveDialog(false)
      setStatus(t("Đã lưu dự án vào tài khoản"), 'ok')
    } else {
      setStatus(t("Chưa lưu được dự án — kiểm tra kết nối rồi thử lại"), 'error')
    }
    return saved
  }

  const forceLeaveRef = useRef(false)
  const unsavedMap = nodeCount > 0 && !forceLeaveRef.current && (authStatus !== 'authenticated' || isDraft || !projectId)
  const leaveBlocker = useBlocker(unsavedMap)

  useEffect(() => {
    if (!unsavedMap) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      // Native browser prompt only (custom buttons are not allowed on close).
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [unsavedMap])

  const flushGuestDraft = () => {
    if (authStatus !== 'anonymous' || !videoId || nodeCount === 0) return
    writeLocalDraft({
      videoId,
      url: watchUrl(videoId),
      title: mapTitle,
      nodes: nodesRef.current,
      consumedUntil,
      language: transcriptLang,
      outputLanguage,
      mapLayout: styleRef.current.layout,
      mapPalette: styleRef.current.palette,
      generator,
      verification,
      savedAt: new Date().toISOString(),
    })
  }

  const leaveAsDraft = () => {
    // "Không": keep the draft, then leave.
    forceLeaveRef.current = true
    if (authStatus === 'authenticated') {
      void saveRef.current()
    } else {
      flushGuestDraft()
    }
    if (leaveBlocker.state === 'blocked') leaveBlocker.proceed()
  }

  const stayOnPage = () => {
    if (leaveBlocker.state === 'blocked') leaveBlocker.reset()
  }

  const saveAndLeave = async () => {
    if (authStatus !== 'authenticated' || !sessionIdRef.current) {
      // Guest cannot save a project to an account; keep the local draft and go to login.
      forceLeaveRef.current = true
      flushGuestDraft()
      if (leaveBlocker.state === 'blocked') leaveBlocker.reset()
      navigate('/login', {
        state: { from: `${location.pathname}${location.search}${location.hash}` },
      })
      return
    }
    const saved = await saveNow({ title: (draftTitle || mapTitle).trim() || mapTitle, promote: true })
    if (saved) {
      setSaveDialog(false)
      forceLeaveRef.current = true
      if (leaveBlocker.state === 'blocked') leaveBlocker.proceed()
    } else {
      setStatus(t("Chưa lưu được dự án — kiểm tra kết nối rồi thử lại"), 'error')
    }
  }

  useEffect(() => {
    if (routeProjectId) return
    setPendingDraft(readLocalDraft())
  }, [routeProjectId])

  // Open a saved project from /app/:id. The row already holds the captions,
  // nodes and AI pointer, so no YouTube request is needed.
  useEffect(() => {
    if (!routeProjectId) return
    const token = ++loadTokenRef.current
    setIsLoading(true)
    setUrlError('')
    setStatus(t("Đang mở dự án…"), 'busy')
    setProjectId(routeProjectId)
    projectIdRef.current = routeProjectId
    setIsDraft(false)
    setDetailTab('session')
    setVersions([])
    fetchTranscript({ projectId: routeProjectId })
      .then((result) => {
        if (token !== loadTokenRef.current) return
        if (result.kind !== 'session') return
        const data = result.data
        applyLoadResult(data, data.video_id || '', t("Đã mở dự án"))
        setVideoId(data.video_id || null)
        setUrl(data.video_id ? watchUrl(data.video_id) : '')
        setSavedAt(new Date())
      })
      .catch((error: unknown) => {
        if (token !== loadTokenRef.current) return
        const code = error instanceof RequestError ? error.code : undefined
        setStatus(t("Không mở được dự án"), 'error')
        setUrlError(
          code === 'project_not_found'
            ? t("Dự án không tồn tại hoặc bạn không có quyền mở.")
            : t("Không mở được dự án đã lưu."),
        )
      })
      .finally(() => {
        if (token === loadTokenRef.current) setIsLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeProjectId])

  const requestUpdate = async (atTime?: number) => {
    // An uploaded file has no player, but it still owns a session that can be
    // mapped. Only refuse when there is neither a video nor a session.
    if ((!videoId && !sessionIdRef.current) || isUpdatingRef.current || !canEdit) return
    if (aiRetryRef.current !== null) {
      window.clearTimeout(aiRetryRef.current)
      aiRetryRef.current = null
    }
    // Without a player there is no clock, so walk the file: each pass covers
    // the next stretch instead of re-reading the first twenty seconds forever.
    const fileEnd = transcript.reduce(
      (end, cue) => Math.max(end, cue.start + cue.duration),
      0,
    )
    const time = atTime ?? (videoId ? currentTimeRef.current : fileEnd)
    const callSession = sessionIdRef.current
    isUpdatingRef.current = true
    setIsUpdating(true)

    try {
      setStatus(t("Đang phân tích nội dung mới…"), 'busy')
      const response = await sessionRequest('/update-map', 'POST', {
        video_id: videoId ?? '',
        last_time: time,
        current_map: { markdown: '', nodes: nodesRef.current },
        session_id: sessionIdRef.current,
      })
      const data = await response.json()
      if (callSession !== sessionIdRef.current) return

      if (!response.ok) {
        const detail = data && typeof data.detail === 'object' ? data.detail : null
        const code = typeof data?.detail === 'string' ? data.detail : detail?.code
        setStatus(
          code === 'project_read_only'
            ? t("Dự án này chỉ cho phép xem")
            : code === 'rate_limited'
              ? t("Bạn thao tác quá nhanh — chờ một chút rồi thử lại")
              : code === 'ai_quota_exceeded'
                ? t("Đã hết hạn mức AI hôm nay. Đăng nhập hoặc thử lại vào ngày mai.")
                : t("Không cập nhật được sơ đồ"),
          'error',
        )
        return
      }

      const grounded = readVerification(data?.verification)
      if (grounded) setVerification(grounded)
      if (data?.generator === 'local' || data?.generator === 'gemini') {
        setGenerator(data.generator)
      }

      if (data.session_lost || data.reason === 'session_lost') {
        if (!videoId) {
          setStatus(t("Phiên đã hết hạn — hãy tải lại file phụ đề"), 'error')
          return
        }
        setStatus(t("Phiên đã hết hạn — đang khôi phục…"), 'busy')
        await recreateSession()
        return
      }

      if (data.reason === 'busy') {
        setStatus(t("Người khác đang cập nhật sơ đồ…"), 'idle')
        return
      }

      if (data.reason === 'ai_error') {
        const delay = aiRetryDelayRef.current
        aiRetryDelayRef.current = Math.min(delay * 2, 60000)
        setStatus(
          t("AI đang quá tải hoặc tạm thời không phản hồi — sẽ tự thử lại sau {0} giây", {
            0: Math.round(delay / 1000),
          }),
          'error',
        )
        aiRetryRef.current = window.setTimeout(() => {
          aiRetryRef.current = null
          if (sessionIdRef.current === callSession) {
            void requestUpdateRef.current()
          }
        }, delay)
        return
      }

      aiRetryDelayRef.current = 8000
      if (data.should_update && data.diff && Array.isArray(data.diff.nodes) && mindmapRef.current) {
        applyNodes(data.diff.nodes, true)
        setStatus(t("Đã thêm nhánh mới vào sơ đồ"), 'ok')
      } else {
        setStatus(
          data.reason === 'no_new_content' ? t("Chưa có nội dung mới") : t("Đang chờ thêm nội dung"),
          'idle',
        )
      }

      const nextSummary =
        typeof data.summary === 'string' ? data.summary : data.diff?.summary
      if (typeof nextSummary === 'string') setSummary(nextSummary)

      if (typeof data.consumed_until === 'number') {
        lastTriggerRef.current = data.consumed_until
        setConsumedUntil(data.consumed_until)
      }
    } catch (e: any) {
      setStatus(t("Không cập nhật được: {0}", { 0: e.message }), 'error')
    } finally {
      if (callSession === sessionIdRef.current) {
        isUpdatingRef.current = false
        setIsUpdating(false)
      }
    }
  }

  useEffect(() => {
    requestUpdateRef.current = requestUpdate
  })

  useEffect(
    () => () => {
      if (aiRetryRef.current !== null) window.clearTimeout(aiRetryRef.current)
    },
    [],
  )

  const onPlayerReady: YouTubeProps['onReady'] = (event) => {
    setPlayer(event.target)
    // A `?t=` link is a one-time jump. Apply it here, where the YouTube instance
    // really exists, rather than in the mount effect where `player` is still
    // null. Clear it so a player reload cannot yank the learner back.
    const linkedTime = deepLinkRef.current.t
    if (linkedTime !== null && typeof event.target.seekTo === 'function') {
      deepLinkRef.current = { ...deepLinkRef.current, t: null }
      event.target.seekTo(linkedTime, true)
      currentTimeRef.current = linkedTime
      playbackClock.set(linkedTime, true)
      setStatus(t("Đã tua đến {0} từ link", { 0: formatTime(linkedTime) }), 'idle')
    }
  }

  const onPlayerError: YouTubeProps['onError'] = (event) => {
    const error = playerErrorMessage(event.data)
    setIsPlaying(false)
    setPlayerError(error)
    setStatus(error.title, 'error')
  }

  const handleSeek = useCallback(
    (seconds: number) => {
      if (!player || typeof player.seekTo !== 'function') return
      player.seekTo(seconds, true)
      currentTimeRef.current = seconds
      playbackClock.set(seconds, true)
      setStatus(t("Đã tua đến {0}", { 0: formatTime(seconds) }), 'idle')
    },
    [player, playbackClock, setStatus],
  )

  /** Caption tracks are fetched only when the picker is opened. */
  const loadLanguages = useCallback(async (): Promise<TranscriptLanguage[]> => {
    if (languagesLoadedRef.current || languagesRequestRef.current) return []
    const id = videoId || extractVideoId(url)
    if (!id) return []
    languagesRequestRef.current = true
    setLanguagesLoading(true)
    setLanguagesError('')
    try {
      const items = await listTranscriptLanguages(watchUrl(id))
      setLanguages(items)
      languagesLoadedRef.current = true
      return items
    } catch (error: unknown) {
      const code = error instanceof TranscriptLanguagesError ? error.code : undefined
      setLanguagesError(transcriptErrorMessage(code))
      return []
    } finally {
      languagesRequestRef.current = false
      setLanguagesLoading(false)
    }
  }, [videoId, url])

  /** Swap the caption track in the live session; the map is left untouched. */
  const switchLanguage = async (code: string) => {
    const session = sessionIdRef.current
    if (!session || languageBusy) return
    setLanguageBusy(true)
    setLanguagesError('')
    setStatus(t("Đang đổi ngôn ngữ phụ đề…"), 'busy')
    try {
      const response = await sessionRequest('/transcript', 'POST', {
        session_id: session,
        language: code,
      })
      const data = await response.json().catch(() => ({}))
      if (sessionIdRef.current !== session) return
      if (!response.ok) {
        const detail = data?.detail
        const detailCode =
          detail && typeof detail === 'object' ? detail.code : typeof detail === 'string' ? detail : undefined
        setStatus(
          detailCode === 'project_read_only'
            ? t("Dự án này chỉ cho phép xem")
            : t("Không đổi được ngôn ngữ phụ đề"),
          'error',
        )
        return
      }
      if (Array.isArray(data.transcript)) setTranscript(data.transcript)
      setTranscriptLang(typeof data.language === 'string' ? data.language : code)
      setStatus(t("Đã đổi phụ đề sang {0}", { 0: data.language || code }), 'ok')
    } catch (error: any) {
      setStatus(t("Không đổi được ngôn ngữ: {0}", { 0: error.message }), 'error')
    } finally {
      setLanguageBusy(false)
    }
  }

  /** Choose the language the map itself is written in, not the caption track. */
  const changeOutputLanguage = async (raw: string) => {
    const session = sessionIdRef.current
    const code = raw === '' ? null : normalizeOutputLanguage(raw)
    if (!session || outputLanguageBusy || code === outputLanguageRef.current) return
    setOutputLanguageBusy(true)
    setStatus(t("Đang đổi ngôn ngữ sơ đồ…"), 'busy')
    try {
      const response = await sessionRequest('/output-language', 'POST', {
        session_id: session,
        project_id: projectIdRef.current,
        output_language: code,
      })
      const data = await response.json().catch(() => ({}))
      if (sessionIdRef.current !== session) return
      if (!response.ok) {
        const detail = data?.detail
        const detailCode =
          detail && typeof detail === 'object' ? detail.code : typeof detail === 'string' ? detail : undefined
        const message =
          detailCode === 'rebuild_required'
            ? t("Đổi về theo phụ đề cần tạo lại sơ đồ trước.")
            : detailCode === 'project_read_only'
              ? t("Dự án này chỉ cho phép xem")
              : t("Không đổi được ngôn ngữ sơ đồ")
        setStatus(message, 'error')
        return
      }
      if (Array.isArray(data.nodes)) applyNodes(data.nodes, false)
      if (typeof data.summary === 'string') setSummary(data.summary)
      setOutputLanguage(code)
      outputLanguageRef.current = code
      storeOutputLanguage(code)
      setStatus(
        data.translated
          ? t("Đã dịch sơ đồ sang {0}", { 0: outputLanguageName(code) })
          : t("Sơ đồ sẽ tạo bằng {0}", { 0: outputLanguageName(code) }),
        'ok',
      )
    } catch (error: any) {
      setStatus(t("Không đổi được ngôn ngữ sơ đồ: {0}", { 0: error.message }), 'error')
    } finally {
      setOutputLanguageBusy(false)
    }
  }

  /** Load a second caption track for the bilingual view, without switching. */
  const loadSecondary = async (code: string) => {
    const id = videoId || extractVideoId(url)
    if (!id) return
    setSecondaryLang(code)
    setSecondaryBusy(true)
    setSecondaryError('')
    try {
      const data = await fetchTranscriptTrack(watchUrl(id), code)
      setSecondaryEntries(data.transcript)
      setSecondaryLang(data.language || code)
    } catch (error: unknown) {
      const message =
        error instanceof TranscriptLanguagesError
          ? transcriptErrorMessage(error.code)
          : t("Không tải được phụ đề song ngữ.")
      setSecondaryEntries([])
      setSecondaryError(message)
    } finally {
      setSecondaryBusy(false)
    }
  }

  const toggleBilingual = async () => {
    if (bilingual) {
      setBilingual(false)
      return
    }
    setBilingual(true)
    if (secondaryEntries.length > 0) return
    const items = languagesLoadedRef.current ? languages : await loadLanguages()
    const candidate = items.find((item) => item.code !== transcriptLang)
    if (candidate) {
      await loadSecondary(candidate.code)
    } else if (items.length > 0) {
      setSecondaryError(t("Video chỉ có một track phụ đề, chưa thể hiện song ngữ."))
    }
  }

  const handleExport = async (format: ExportFormat) => {
    if (authStatus !== 'authenticated') {
      forceLeaveRef.current = true
      flushGuestDraft()
      navigate('/login', {
        state: { from: `${location.pathname}${location.search}${location.hash}` },
      })
      return
    }
    if (nodeCount === 0) {
      setStatus(t("Chưa có nội dung để xuất — hãy tạo sơ đồ trước"), 'idle')
      return
    }
    setExporting(format)
    setStatus(t("Đang xuất {0}…", { 0: format.toUpperCase() }), 'busy')
    try {
      await exportMap(format, {
        title: mapTitle,
        nodes: nodesRef.current,
        svg: mindmapRef.current?.getSvg() ?? null,
        bounds: mindmapRef.current?.getBounds() ?? null,
      })
      setStatus(t("Đã xuất {0}", { 0: format.toUpperCase() }), 'ok')
    } catch (error: any) {
      setStatus(error?.message || t("Không xuất được sơ đồ"), 'error')
    } finally {
      setExporting(null)
    }
  }

  /**
   * Ask the session to rewrite its content for `mode`.
   *
   * `offer` is false for the free cases (an empty map), where the call only
   * records the mode and never reaches the model.
   */
  const adoptMode = async (mode: ContentMode, offer: boolean) => {
    const session = sessionIdRef.current
    if (!session || rebuilding) return
    setRebuilding(true)
    if (offer) setStatus(t("Đang tạo lại nội dung…"), 'busy')
    try {
      const data = await postJson(
        `/session/${session}/restructure`,
        { map_layout: mode },
        t("Không tạo lại được nội dung"),
      )
      if (Array.isArray(data.nodes)) applyNodes(data.nodes, false)
      const applied: ContentMode = isContentMode(data.map_mode) ? data.map_mode : mode
      setBuiltMode(applied)
      setRebuildOffer(null)
      if (offer) {
        setStatus(t("Đã tạo lại nội dung theo kiểu {0}", { 0: MODE_LABELS[applied] }), 'ok')
        // Persist the rewritten tree so reopening the project shows it.
        void saveRef.current()
      }
    } catch (error: any) {
      // The map is untouched server-side, so only the message is lost.
      setStatus(error?.message || t("Không tạo lại được nội dung"), 'error')
    } finally {
      setRebuilding(false)
    }
  }

  /**
   * Apply a look chosen in the dialog. The style is presentation, so it is
   * remembered per project and per browser; a viewer keeps it local because
   * they cannot write to the row.
   *
   * A different mode is a different *content*, so it is offered rather than
   * spent: the drawing changes now, the rebuild is one click (ADR 0013).
   */
  const handleStyleConfirm = async (style: MapStyle) => {
    setMapStyle(style)
    styleRef.current = style
    storeStyle(style)
    setStyleOpen(false)
    // The renderer only reads the style on mount/update, so nudge it to
    // repaint the palette without waiting for the next AI update.
    mindmapRef.current?.updateTree(titleRef.current, nodesRef.current, { focusNew: false })

    const change = modeSwitch(style.layout, builtModeRef.current, {
      hasContent: nodesRef.current.length > 0,
      canEdit,
    })
    setRebuildOffer(change?.offer ? change.mode : null)
    // Nothing extracted yet, so switching costs nothing: the next chunk is
    // already built for the new mode. Do it quietly.
    if (change && !change.offer) void adoptMode(change.mode, false)

    const id = projectIdRef.current
    if (id && canEdit) {
      try {
        await updateProject(id, {
          map_layout: style.layout,
          map_palette: style.palette,
        })
      } catch {
        setStatus(t("Đã đổi kiểu sơ đồ, nhưng chưa lưu được vào dự án"), 'error')
        return
      }
    }
    setStatus(t("Đã đổi kiểu sơ đồ"), 'ok')
  }

  const loadVersions = useCallback(async () => {
    const id = projectIdRef.current
    if (!id) return
    setVersionsLoading(true)
    setVersionsError('')
    try {
      const data = await listProjectVersions(id)
      setVersions(data.items)
    } catch {
      setVersionsError(t("Không tải được lịch sử phiên bản."))
    } finally {
      setVersionsLoading(false)
    }
  }, [])

  const openTools = useCallback(
    (tab: DetailTab) => {
      setSelectedNodeId(null)
      setSheetOpen(false)
      // Another panel slid in: the word's card slides back down (ADR 0020
      // amendment), so only one reading surface is open at a time.
      setContextOpen(false)
      setEditor(null)
      setEvidenceOpen(false)
      setCanvasMenuOpen(false)
      setMoreOpen(false)
      setChaptersOpen(false)
      setToolsOpen(true)
      setDetailTab(tab)
      if (tab === 'history') void loadVersions()
    },
    [loadVersions],
  )

  const openHistory = useCallback(() => {
    openTools('history')
  }, [openTools])

  const restoreVersion = async (version: ProjectVersionSummary) => {
    const id = projectIdRef.current
    if (!id || restoringVersion) return
    setRestoringVersion(version.id)
    setStatus(t("Đang khôi phục phiên bản…"), 'busy')
    try {
      const data = await restoreProjectVersion(id, version.id)
      applyNodes(data.nodes, false)
      setSummary(typeof data.summary_so_far === 'string' ? data.summary_so_far : '')
      titleRef.current = data.title
      setMapTitle(data.title)
      setConsumedUntil(Number(data.consumed_until || 0))
      lastTriggerRef.current = Number(data.consumed_until || 0)
      setStatus(t("Đã khôi phục phiên bản sơ đồ"), 'ok')
      toast.show({ message: t("Đã khôi phục phiên bản sơ đồ"), tone: 'success' })
      await loadVersions()
    } catch {
      setStatus(t("Không khôi phục được phiên bản"), 'error')
      toast.show({ message: t("Không khôi phục được phiên bản"), tone: 'error' })
    } finally {
      setRestoringVersion(null)
    }
  }

  const onPlayerStateChange: YouTubeProps['onStateChange'] = (event: any) => {
    const YT = (window as any).YT
    if (event.data === YT.PlayerState.PLAYING) {
      setIsPlaying(true)
      setStatus(t("Đang phát"), 'ok')
    } else if (event.data === YT.PlayerState.PAUSED) {
      setIsPlaying(false)
      setStatus(t("Tạm dừng"), 'idle')
    } else if (event.data === YT.PlayerState.ENDED) {
      setIsPlaying(false)
      setStatus(t("Đã phát xong"), 'idle')
    }
  }

  useEffect(() => {
    if (!player || !isPlaying) return

    const interval = setInterval(() => {
      const time = player.getCurrentTime()
      currentTimeRef.current = time
      playbackClock.set(time)
      if (autoUpdate && canEdit && videoId && transcript.length > 0 && !isUpdatingRef.current) {
        if (time - lastTriggerRef.current >= AUTO_UPDATE_SECONDS) {
          lastTriggerRef.current = time
          requestUpdateRef.current(time)
        }
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [player, isPlaying, autoUpdate, canEdit, videoId, transcript.length, playbackClock])

  useEffect(() => {
    eventSourceRef.current?.close()
    if (!sessionId) return
    let disposed = false
    let renewals = 0

    const listen = (ticket: string) => {
      if (disposed) return
      const es = new EventSource(`${API_BASE}/stream/${encodeURIComponent(ticket)}`)
      es.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data)
          renewals = 0
          if (data?.type === 'session_lost') {
            es.close()
            recreateSession()
            return
          }
          if (data?.type === 'stream_expired') {
            es.close()
            void renew()
            return
          }
          if (data?.type === 'access_revoked') {
            es.close()
            return
          }
          if (data?.type === 'restructure' && isContentMode(data.map_mode)) {
            // Another tab rewrote the map for a new mode; this one is up to date.
            setBuiltMode(data.map_mode)
            setRebuildOffer(null)
          }
          if (
            data?.type === 'output_language' &&
            Object.prototype.hasOwnProperty.call(data, 'output_language')
          ) {
            const language = normalizeOutputLanguage(data.output_language)
            setOutputLanguage(language)
            outputLanguageRef.current = language
          }
          if (data && Array.isArray(data.nodes) && mindmapRef.current) {
            applyNodes(data.nodes, data?.type === 'diff')
          }
          if (typeof data?.summary === 'string') setSummary(data.summary)
        } catch (err) {
          console.error('SSE parse error', err)
        }
      }
      es.onerror = () => {
        if (disposed) return
        // A 403 is an HTTP error, not an SSE message, so the handler above
        // never sees it. Mint a fresh ticket instead of retrying a dead one
        // forever, but cap it so a backend outage cannot spin the browser.
        es.close()
        if (renewals < 3) {
          renewals += 1
          void renew()
        }
      }
      eventSourceRef.current = es
    }

    // EventSource cannot send a bearer header, so exchange the access token
    // for an opaque ticket before opening the socket.
    const renew = async () => {
      try {
        // This endpoint lives outside `/api`, like the other session routes,
        // so it needs the hand-attached bearer token instead of apiFetch.
        const response = await authedFetch(
          `/session/${encodeURIComponent(sessionId)}/stream-ticket`,
          'POST',
        )
        if (!response.ok) throw new Error('stream ticket refused')
        const issued = (await response.json()) as { ticket: string }
        listen(issued.ticket)
      } catch {
        // A revoked stream stays closed; the next navigation retries.
      }
    }

    void renew()
    return () => {
      disposed = true
      eventSourceRef.current?.close()
      eventSourceRef.current = null
    }
  }, [sessionId, recreateSession, applyNodes])

  useEffect(
    () => () => {
      if (asrTimerRef.current !== null) window.clearTimeout(asrTimerRef.current)
    },
    [],
  )

  const handleMindMapReady = useCallback(() => {
    mindmapRef.current?.updateTree(titleRef.current, nodesRef.current, { focusNew: false })
    const pending = pendingFocusRef.current
    if (pending && findNodeById(nodesRef.current, pending)) {
      pendingFocusRef.current = null
      mindmapRef.current?.focusNode?.(pending)
    }
  }, [])

  const handleSelectNode = useCallback((nodeId: string) => {
    // Selecting a branch is the learner's request to understand that word, so
    // its context slides up under the video. Editing stays one explicit click
    // away in the panel, and every other panel closes first (ADR 0020
    // amendment) so the map is never covered by two surfaces at once.
    setToolsOpen(false)
    setCanvasMenuOpen(false)
    setMoreOpen(false)
    setChaptersOpen(false)
    setSheetOpen(false)
    setEvidenceOpen(false)
    setEditor(null)
    if (selectedNodeId === nodeId) {
      setContextOpen(false)
      setSelectedNodeId(null)
      return
    }
    const node = findNodeById(nodesRef.current, nodeId)
    if (!node) return
    setSelectedNodeId(nodeId)
    setContextCard({ id: node.id, label: node.label })
    setContextOpen(true)
  }, [selectedNodeId])

  const closeContext = useCallback(() => {
    setContextOpen(false)
    setSelectedNodeId(null)
    setSheetOpen(false)
    setEditor(null)
    setEvidenceOpen(false)
  }, [])

  /** Keep the last word in the DOM only while it slides out. */
  useEffect(() => {
    if (contextOpen || !contextCard) return
    const timer = window.setTimeout(() => setContextCard(null), 320)
    return () => window.clearTimeout(timer)
  }, [contextOpen, contextCard])

  const openNodeSheet = useCallback(() => {
    setSheetOpen(true)
    setNodeSheetCollapsed(false)
    setEditor(null)
    setEvidenceOpen(false)
  }, [])

  const positionNodeSheet = useCallback(() => {
    if (!selectedNodeId) return
    const body = canvasBodyRef.current
    const sheet = nodeSheetRef.current
    const svg = mindmapRef.current?.getSvg()
    if (!body || !sheet || !svg) return

    const anchor = Array.from(
      svg.querySelectorAll<SVGElement | HTMLElement>('[data-node-id]'),
    ).find((element) => element.getAttribute('data-node-id') === selectedNodeId)
    if (!anchor) return

    const bodyRect = body.getBoundingClientRect()
    const anchorRect = anchor.getBoundingClientRect()
    const sheetRect = sheet.getBoundingClientRect()
    const gap = 10
    const inset = 12
    const rightSpace = bodyRect.right - anchorRect.right - inset
    const leftSpace = anchorRect.left - bodyRect.left - inset
    const placeRight = rightSpace >= sheetRect.width + gap || rightSpace >= leftSpace
    const preferredLeft = placeRight
      ? anchorRect.right - bodyRect.left + gap
      : anchorRect.left - bodyRect.left - sheetRect.width - gap
    const maxLeft = Math.max(inset, bodyRect.width - sheetRect.width - inset)
    const left = Math.max(inset, Math.min(preferredLeft, maxLeft))
    const preferredTop = anchorRect.top - bodyRect.top + (anchorRect.height - sheetRect.height) / 2
    const maxTop = Math.max(inset, bodyRect.height - sheetRect.height - inset)
    const top = Math.max(inset, Math.min(preferredTop, maxTop))

    setNodeSheetPosition((current) =>
      Math.abs(current.left - left) < 1 && Math.abs(current.top - top) < 1
        ? current
        : { left, top },
    )
  }, [selectedNodeId])

  useLayoutEffect(() => {
    if (!sheetOpen || !selectedNodeId) return
    const body = canvasBodyRef.current
    const svg = mindmapRef.current?.getSvg()
    let frame = 0
    const schedulePosition = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        positionNodeSheet()
      })
    }

    const mapObserver = svg ? new MutationObserver(schedulePosition) : null
    if (mapObserver && svg) {
      mapObserver.observe(svg, {
        attributes: true,
        attributeFilter: ['transform'],
        subtree: true,
      })
    }
    const resizeObserver = new ResizeObserver(schedulePosition)
    if (body) resizeObserver.observe(body)
    if (nodeSheetRef.current) resizeObserver.observe(nodeSheetRef.current)
    window.addEventListener('resize', schedulePosition)
    body?.addEventListener('scroll', schedulePosition)
    body?.addEventListener('pointerup', schedulePosition)
    body?.addEventListener('wheel', schedulePosition, { passive: true })
    schedulePosition()

    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      mapObserver?.disconnect()
      resizeObserver.disconnect()
      window.removeEventListener('resize', schedulePosition)
      body?.removeEventListener('scroll', schedulePosition)
      body?.removeEventListener('pointerup', schedulePosition)
      body?.removeEventListener('wheel', schedulePosition)
    }
  }, [positionNodeSheet, selectedNodeId, sheetOpen])

  // Closing the drawer returns to the word's card instead of clearing the map.
  const closeNodeSheet = useCallback(() => {
    setSheetOpen(false)
    setEditor(null)
    setEvidenceOpen(false)
  }, [])

  const toggleChapters = useCallback(() => {
    setContextOpen(false)
    setChaptersOpen((value) => !value)
  }, [])

  const toggleCanvasMenu = useCallback(() => {
    setContextOpen(false)
    setCanvasMenuOpen((value) => !value)
  }, [])

  const toggleMore = useCallback(() => {
    setContextOpen(false)
    setMoreOpen((value) => !value)
  }, [])

  const startEditNode = useCallback(() => {
    if (!selectedNodeId) return
    const node = findNodeById(nodesRef.current, selectedNodeId)
    if (!node) return
    setEditor({
      id: node.id,
      label: node.label,
      note: node.note || '',
      pinned: Boolean(node.pinned),
    })
  }, [selectedNodeId])

  const patchNode = useCallback(
    async (patch: Record<string, unknown>) => {
      const session = sessionIdRef.current
      if (!session) {
        setStatus(t("Hãy tải video trước khi chỉnh sửa node"), 'error')
        return null
      }
      if (!canEdit) {
        setStatus(t("Dự án này chỉ cho phép xem"), 'error')
        return null
      }
      try {
        const response = await sessionRequest('/node', 'PATCH', {
          session_id: session,
          ...patch,
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) {
          const code = data?.detail?.code
          if (data.detail === 'session_lost') {
            setStatus(t("Phiên đã hết hạn — đang khôi phục…"), 'busy')
            await recreateSession()
          } else if (code === 'project_read_only') {
            setStatus(t("Dự án này chỉ cho phép xem"), 'error')
          } else {
            setStatus(t("Chỉnh sửa thất bại: {0}", { 0: data.detail || 'lỗi không rõ' }), 'error')
          }
          return null
        }
        if (sessionIdRef.current !== session) return null

        applyNodes(data.nodes, false)
        return data
      } catch (e: any) {
        setStatus(t("Không chỉnh sửa được: {0}", { 0: e.message }), 'error')
        return null
      }
    },
    [canEdit, recreateSession, applyNodes, setStatus],
  )

  const saveEditor = useCallback(async () => {
    if (!editor) return
    const label = editor.label.trim()
    if (!label) {
      setStatus(t("Node cần có nhãn"), 'error')
      return
    }
    setIsSaving(true)
    try {
      const data = await patchNode({ node_id: editor.id, label, note: editor.note })
      if (data?.node) {
        setEditor({
          id: data.node.id,
          label: data.node.label,
          note: data.node.note || '',
          pinned: Boolean(data.node.pinned),
        })
        setStatus(t("Đã lưu node"), 'ok')
      }
    } finally {
      setIsSaving(false)
    }
  }, [editor, patchNode, setStatus])

  const togglePin = useCallback(async (node: MapNode) => {
    const data = await patchNode({ node_id: node.id, pinned: !node.pinned })
    if (data?.node) {
      setEditor((prev) =>
        prev && prev.id === node.id
          ? { ...prev, pinned: Boolean(data.node.pinned) }
          : prev,
      )
      setStatus(data.node.pinned ? t("Đã ghim node") : t("Đã bỏ ghim node"), 'ok')
    }
  }, [patchNode, setStatus])

  const opts: YouTubeProps['opts'] = {
    height: '100%',
    width: '100%',
    playerVars: {
      autoplay: 0,
      rel: 0,
    },
  }

  const hasHistoryTab = Boolean(projectId && canEdit)
  const selectedNode = selectedNodeId ? findNodeById(nodesRef.current, selectedNodeId) : null
  const contextLang = contextLanguage(outputLanguage, transcriptLang)
  // Keep the selected label in the panel until its close animation finishes.
  const contextLabel = contextCard
    ? selectedNode && selectedNode.id === contextCard.id
      ? selectedNode.label
      : contextCard.label
    : ''

  const togglePlay = useCallback(() => {
    if (!player) return
    try {
      if (isPlaying) player.pauseVideo()
      else player.playVideo()
    } catch {
      setStatus(t("Không điều khiển được video"), 'error')
    }
  }, [player, isPlaying, setStatus])

  const seekBy = useCallback(
    (delta: number) => {
      handleSeek(Math.max(0, currentTimeRef.current + delta))
    },
    [handleSeek],
  )

  /** Select a tab and move focus there, for arrow-key navigation. */
  const selectTab = useCallback(
    (tab: DetailTab) => {
      setDetailTab(tab)
      if (tab === 'history') void loadVersions()
      tabRefs.current[tab]?.focus()
    },
    [loadVersions],
  )

  const onTabKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const order: DetailTab[] = hasHistoryTab
      ? ['session', 'transcript', 'history']
      : ['session', 'transcript']
    const index = order.indexOf(detailTab)
    let nextIndex = -1
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % order.length
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + order.length) % order.length
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = order.length - 1
    if (nextIndex < 0) return
    event.preventDefault()
    selectTab(order[nextIndex])
  }

  // One listener for the whole workspace. Fields keep their keys; the cheat
  // sheet owns the keyboard while it is open.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const action = shortcutFor(event, {
        typing: isTypingTarget(event.target),
        hasHistory: hasHistoryTab,
      })
      if (!action) return

      if (action === 'escape') {
        if (showHelp) {
          setShowHelp(false)
          event.preventDefault()
        } else if (canvasMenuOpen) {
          setCanvasMenuOpen(false)
          event.preventDefault()
        } else if (moreOpen) {
          setMoreOpen(false)
          event.preventDefault()
        } else if (chaptersOpen) {
          setChaptersOpen(false)
          event.preventDefault()
        } else if (editor) {
          setEditor(null)
          event.preventDefault()
        } else if (sheetOpen) {
          closeNodeSheet()
          event.preventDefault()
        } else if (contextOpen) {
          closeContext()
          event.preventDefault()
        } else if (toolsOpen) {
          setToolsOpen(false)
          event.preventDefault()
        }
        return
      }
      if (action === 'toggle-help') {
        event.preventDefault()
        setShowHelp((value) => !value)
        return
      }
      if (showHelp) return

      if (action === 'toggle-play') {
        event.preventDefault()
        togglePlay()
      } else if (action === 'seek-back') {
        event.preventDefault()
        seekBy(-5)
      } else if (action === 'seek-forward') {
        event.preventDefault()
        seekBy(5)
      } else if (action === 'fit-map') {
        event.preventDefault()
        mindmapRef.current?.fit()
        setStatus(t("Đã thu sơ đồ vừa khung"), 'idle')
      } else if (action === 'tab-session') {
        event.preventDefault()
        openTools('session')
      } else if (action === 'tab-transcript') {
        event.preventDefault()
        openTools('transcript')
      } else if (action === 'tab-history') {
        event.preventDefault()
        openHistory()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [
    showHelp,
    canvasMenuOpen,
    moreOpen,
    chaptersOpen,
    editor,
    sheetOpen,
    contextOpen,
    toolsOpen,
    closeNodeSheet,
    closeContext,
    hasHistoryTab,
    togglePlay,
    seekBy,
    setStatus,
    openTools,
    openHistory,
  ])

  const lastEntry = transcript[transcript.length - 1]
  const totalSeconds = lastEntry ? lastEntry.start + (lastEntry.duration || 0) : 0
  const playbackError = playerError
  // `mapVersion` is the render trigger for the mutable tree in `nodesRef`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chapters = useMemo(() => buildChapters(nodesRef.current), [mapVersion])
  return (
    <div className="app-shell">
      <a className="skip-link" href="#workspace-main">
        {t("Bỏ qua tới nội dung chính")}
      </a>
      <header className="app-topbar">
        <div className="app-topbar__row">
          <Link className="app-brand" to="/" aria-label={t("yt-mindmap — về trang chủ")}>
            <img className="app-brand__mark" src="/yt-mindmap-icon.png" alt="" aria-hidden="true" />
            <span className="app-brand__text">yt-mindmap</span>
          </Link>

          <VideoSourcePicker
            disabled={isLoading}
            error={urlError}
            linkValue={url}
            linkInputRef={urlInputRef}
            onLinkChange={(value) => {
              setUrl(value)
              if (urlError) setUrlError('')
            }}
            onClearError={() => setUrlError('')}
            onSubmitLink={() => void handleLoadVideo()}
            onPick={(link) => void handleLoadVideo(link)}
            onUpload={() => fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept=".srt,.vtt"
            className="sr-only"
            tabIndex={-1}
            aria-label={t("Tải file phụ đề .srt hoặc .vtt")}
            onChange={handleTranscriptUpload}
          />

          <div className="app-topbar__actions">
            {authStatus === 'authenticated' ? (
              <>
                {role && role !== 'owner' && (
                  <span
                    className={`app-role app-role--${role}`}
                    title={ownerName ? t("Dự án của {0}", { 0: ownerName }) : undefined}
                  >
                    {role === 'editor' ? t("Cộng tác") : t("Chỉ xem")}
                  </span>
                )}
                {canEdit ? (
                  sessionId && (isDraft || !projectId) ? (
                    <button
                      className="btn btn--primary btn--sm"
                      type="button"
                      onClick={openSaveDialog}
                      disabled={saveState === 'saving'}
                    >
                      {saveState === 'saving' ? t("Đang lưu…") : t("Lưu dự án")}
                    </button>
                  ) : sessionId ? (
                    <span
                      className={`app-save app-save--${saveState}`}
                      title={savedAt ? t("Lưu lúc {0}", { 0: savedAt.toLocaleTimeString(uiDateLocale()) }) : undefined}
                    >
                      <span className="app-save__dot" aria-hidden="true" />
                      {saveState === 'saving'
                        ? t("Đang lưu…")
                        : saveState === 'error'
                          ? t("Chưa lưu được")
                          : t("Đã lưu")}
                    </span>
                  ) : null
                ) : null}
                <Link className="btn btn--ghost btn--sm app-topbar__account" to="/dashboard">
                  Dashboard
                </Link>
              </>
            ) : (
              <Link className="btn btn--ghost btn--sm" to="/login">
                {t("Đăng nhập")}
              </Link>
            )}

            <ThemeToggle />
            <div className="topbar-more" ref={moreMenuRef}>
              <button
                className="btn btn--icon btn--sm"
                type="button"
                aria-label={t("Tuỳ chọn khác")}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                title={t("Tuỳ chọn khác")}
                onClick={toggleMore}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="4.4" cy="10" r="1.3" fill="currentColor" />
                  <circle cx="10" cy="10" r="1.3" fill="currentColor" />
                  <circle cx="15.6" cy="10" r="1.3" fill="currentColor" />
                </svg>
              </button>
              {moreOpen && (
                <div className="topbar-menu" role="menu" aria-label={t("Tuỳ chọn khác")}>
                  <div className="topbar-menu__row">
                    <span className="topbar-menu__label">{t("Bảng màu")}</span>
                    <PaletteSelect label={t("Bảng màu")} />
                  </div>
                  <button
                    className="topbar-menu__item"
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreOpen(false)
                      setShowHelp(true)
                    }}
                  >
                    <span>{t("Phím tắt")}</span>
                    <kbd aria-hidden="true">?</kbd>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {pendingDraft && (
          <div className="draft-banner" role="status">
            <span className="draft-banner__text">
              {t("Có bản nháp trong trình duyệt:")} <strong>{pendingDraft.title}</strong>
            </span>
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => void restoreDraft()}>
              {t("Khôi phục")}
            </button>
            <button className="btn btn--ghost btn--sm" type="button" onClick={discardDraft}>
              {t("Bỏ")}
            </button>
          </div>
        )}

        {saveDialog && (
          <form
            className="save-dialog"
            onSubmit={(event) => {
              event.preventDefault()
              void confirmSave()
            }}
          >
            <label className="save-dialog__label" htmlFor="project-title">
              {t("Tên dự án")}
            </label>
            <input
              id="project-title"
              className="save-dialog__input"
              value={draftTitle}
              maxLength={200}
              autoFocus
              onChange={(event) => setDraftTitle(event.target.value)}
            />
            <button
              className="btn btn--primary btn--sm"
              type="submit"
              disabled={!draftTitle.trim() || saveState === 'saving'}
            >
              {saveState === 'saving' ? t("Đang lưu…") : t("Lưu")}
            </button>
            <button
              className="btn btn--ghost btn--sm"
              type="button"
              onClick={() => setSaveDialog(false)}
            >
              {t("Huỷ")}
            </button>
          </form>
        )}

        {rebuildOffer && (
          <div className="rebuild-bar" role="status">
            <span className="rebuild-bar__text">
              {t("Đã đổi cách vẽ. Nội dung vẫn được tạo theo kiểu")}{' '}
              <strong>{MODE_LABELS[builtMode]}</strong>.
            </span>
            <span className="rebuild-bar__actions">
              <button
                type="button"
                className="btn btn--primary btn--sm"
                disabled={rebuilding}
                onClick={() => void adoptMode(rebuildOffer, true)}
              >
                {rebuilding
                  ? t("Đang tạo lại…")
                  : t("Tạo lại theo kiểu {0}", { 0: MODE_LABELS[rebuildOffer] })}
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                disabled={rebuilding}
                onClick={() => setRebuildOffer(null)}
              >
                {t("Để sau")}
              </button>
            </span>
          </div>
        )}

        <div
          className={`app-status app-status--${status.kind}`}
          role="status"
          aria-live="polite"
          title={status.text}
        >
          {status.kind === 'busy' && <span className="app-status__spinner" aria-hidden="true" />}
          <span className="app-status__text">{status.text}</span>
          <span className="app-status__meta">
            {videoId && <PlaybackTime clock={playbackClock} className="app-status__time" />}
          </span>
        </div>
      </header>

      {leaveBlocker.state === 'blocked' && (
        <div className="mstyle-backdrop" role="presentation" onMouseDown={stayOnPage}>
          <div
            className="mstyle-dialog leave-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="mstyle-head">
              <div>
                <p className="mstyle-eyebrow">{t("Rời trang")}</p>
                <h2 id="leave-title">{t("Sơ đồ tư duy chưa được lưu thành dự án")}</h2>
                <p className="mstyle-lede">
                  {authStatus === 'authenticated'
                    ? t("Bạn có muốn lưu dự án không? Nếu không, sơ đồ sẽ được giữ lại dưới dạng bản nháp.")
                    : t("Bạn có muốn lưu dự án không? Chọn Có để đăng nhập và lưu thành dự án, hoặc chọn Không để giữ bản nháp trên trình duyệt này.")}
                </p>
              </div>
            </div>
            <footer className="mstyle-foot">
              <span className="mstyle-summary">
                {authStatus === 'authenticated' ? t("Bản nháp vẫn được tự lưu trong tài khoản.") : t("Bản nháp được lưu trên trình duyệt này.")}
              </span>
              <div className="mstyle-actions">
                <button className="mstyle-ghost" type="button" onClick={leaveAsDraft}>
                  {t("Không")}
                </button>
                <button className="mstyle-confirm" type="button" onClick={() => void saveAndLeave()}>
                  {authStatus === 'authenticated' ? t("Có") : t("Đăng nhập để lưu")}
                </button>
              </div>
            </footer>
          </div>
        </div>
      )}

      <main className="workspace" id="workspace-main" tabIndex={-1}>
        <section className="panel panel--player" aria-label={t("Bài giảng")}>
          <header className="panel__head panel__head--lecture">
            <div className="panel__heading">
              <p className="panel__title">{t("Bài giảng")}</p>
              <h2 className="lecture__title" title={videoId ? mapTitle : undefined}>
                {videoId ? mapTitle : t("Chưa chọn bài giảng")}
              </h2>
            </div>
            {chapters.length > 0 && (
              <button
                className="btn btn--ghost btn--sm"
                type="button"
                aria-expanded={chaptersOpen}
                aria-label={t("Danh sách chương ({0})", { 0: chapters.length })}
                onClick={toggleChapters}
              >
                {t("Chương")}
                <span className="lecture__count" aria-hidden="true">
                  {chapters.length}
                </span>
              </button>
            )}

            {chaptersOpen && chapters.length > 0 && (
              <div className="lecture-chapters">
                <ChapterRail
                  chapters={chapters}
                  clock={playbackClock}
                  onSeek={(seconds) => {
                    handleSeek(seconds)
                    setChaptersOpen(false)
                  }}
                />
              </div>
            )}
          </header>

          <div className="player">
            {videoId ? (
              videoInfo?.embeddable === false ? (
                <div className="player__empty player__blocked" role="status">
                  <span className="player__empty-glyph" aria-hidden="true">
                    !
                  </span>
                  <h3>{t("Không thể phát trong trang này")}</h3>
                  <p>
                    {t("YouTube từ chối nhúng video này — có thể video để riêng tư, đã bị xoá, giới hạn độ tuổi/khu vực, hoặc chủ video đã tắt “Allow embedding”.")}
                  </p>
                  <a
                    className="btn btn--outline btn--sm"
                    href={watchUrl(videoId)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t("Mở trên YouTube")}
                  </a>
                </div>
              ) : (
                <div className="player__frame">
                  <YouTube
                    videoId={videoId}
                    opts={opts}
                    onReady={onPlayerReady}
                    onStateChange={onPlayerStateChange}
                    onError={onPlayerError}
                    style={{ height: '100%', width: '100%' }}
                  />
                  {playbackError && (
                    <div className="player__notice" role="alert">
                      <h3>{playbackError.title}</h3>
                      <p>{playbackError.message}</p>
                      <a href={watchUrl(videoId)} target="_blank" rel="noopener noreferrer">
                        {t("Mở trên YouTube")}
                      </a>
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="player__empty">
                <span className="player__empty-glyph" aria-hidden="true">
                  ▶
                </span>
                <h3>{t("Chưa có bài giảng")}</h3>
                <p>
                  {t("Tìm trong các nguồn đã duyệt ở thanh trên, hoặc dán link đã duyệt. File .srt/.vtt chỉ dùng làm nội dung học, không có trình phát.")}
                </p>
              </div>
            )}
          </div>

          <div className="player__foot">
            <PlaybackTime clock={playbackClock} className="player__clock" />
            <span className="player__track" aria-hidden="true">
              <PlaybackProgress clock={playbackClock} totalSeconds={totalSeconds} />
            </span>
            <span className="player__clock player__clock--muted">
              {totalSeconds > 0 ? formatTime(totalSeconds) : '—:—'}
            </span>
          </div>

          {/* The selected node's context slides up from
              under the video; closed, the area is plain surface, not a box. */}
          {contextCard && (
            <div className="lecture__tail" data-open={contextOpen ? 'true' : 'false'}>
              <section
                className="lecture-context"
                data-open={contextOpen ? 'true' : 'false'}
                aria-label={t("Bối cảnh của nhánh")}
                aria-hidden={!contextOpen}
              >
                <header className="lecture-context__head">
                  <div className="lecture-context__heading">
                    <h3 className="lecture-context__title" title={contextLabel}>
                      {contextLabel}
                    </h3>
                  </div>
                  <div className="lecture-context__tools">
                    <button
                      type="button"
                      className="btn btn--outline btn--sm"
                      onClick={openNodeSheet}
                      tabIndex={contextOpen ? 0 : -1}
                    >
                      {t("Chi tiết nhánh")}
                    </button>
                    <button
                      type="button"
                      className="btn btn--icon btn--sm"
                      aria-label={t("Đóng bối cảnh")}
                      onClick={closeContext}
                      tabIndex={contextOpen ? 0 : -1}
                    >
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path
                          d="m5.5 5.5 9 9m0-9-9 9"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  </div>
                </header>
                <div className="lecture-context__body">
                  <NodeContext
                    key={contextLabel}
                    lang={contextLang}
                  />
                </div>
              </section>
            </div>
          )}
        </section>

        <section className="panel panel--canvas" aria-label={t("Sơ đồ tư duy")}>
          <header className="panel__head panel__head--canvas">
            <div className="panel__heading">
              <h2 className="panel__title">{t("Sơ đồ tư duy")}</h2>
              <p className="panel__sub">
                {nodeCount > 0 ? t("{0} ý", { 0: nodeCount }) : t("Sơ đồ sẽ hình thành khi video bắt đầu")}
              </p>
            </div>

            <div className="panel__actions" ref={canvasMenuRef}>
              <button
                type="button"
                className="btn btn--outline btn--sm"
                onClick={() => void requestUpdate()}
                disabled={(!videoId && !sessionId) || isUpdating || isLoading || !canEdit}
              >
                {isUpdating ? (
                  <span className="spinner" aria-hidden="true" />
                ) : (
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true" width="14" height="14">
                    <path
                      d="M15.5 8A5.8 5.8 0 1 0 16 11.4M15.5 8V4.2M15.5 8h-3.8"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                )}
                {isUpdating ? t("Đang phân tích…") : t("Cập nhật")}
              </button>

              <button
                type="button"
                className="btn btn--icon btn--sm"
                aria-label={t("Tuỳ chọn sơ đồ")}
                aria-haspopup="menu"
                aria-expanded={canvasMenuOpen}
                title={t("Tuỳ chọn sơ đồ")}
                onClick={toggleCanvasMenu}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="4.4" cy="10" r="1.3" fill="currentColor" />
                  <circle cx="10" cy="10" r="1.3" fill="currentColor" />
                  <circle cx="15.6" cy="10" r="1.3" fill="currentColor" />
                </svg>
              </button>

              {canvasMenuOpen && (
                <div className="canvas-menu" role="menu" aria-label={t("Tuỳ chọn sơ đồ")}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={autoUpdate}
                    className="canvas-menu__item"
                    disabled={!canEdit}
                    onClick={() => setAutoUpdate((value) => !value)}
                  >
                    <span>{t("Tự động cập nhật")}</span>
                    <span className="canvas-menu__check" aria-hidden="true">
                      {autoUpdate ? '✓' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={focusRecent}
                    className="canvas-menu__item"
                    onClick={() => setFocusRecent((value) => !value)}
                  >
                    <span>{t("Chỉ hiện nhánh gần đây")}</span>
                    <span className="canvas-menu__check" aria-hidden="true">
                      {focusRecent ? '✓' : ''}
                    </span>
                  </button>

                  <span className="canvas-menu__divider" role="separator" />

                  <button
                    type="button"
                    role="menuitem"
                    className="canvas-menu__item"
                    onClick={() => {
                      setCanvasMenuOpen(false)
                      setStyleOpen(true)
                    }}
                  >
                    <span>{t("Kiểu sơ đồ…")}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="canvas-menu__item"
                    onClick={() => {
                      setCanvasMenuOpen(false)
                      openTools('session')
                    }}
                  >
                    <span>{t("Tổng quan bài học")}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="canvas-menu__item"
                    disabled={transcript.length === 0}
                    onClick={() => {
                      setCanvasMenuOpen(false)
                      openTools('transcript')
                    }}
                  >
                    <span>{t("Phụ đề")}</span>
                    {transcript.length > 0 && (
                      <span className="canvas-menu__hint">{transcript.length}</span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="canvas-menu__item"
                    disabled={!hasHistoryTab}
                    onClick={() => {
                      setCanvasMenuOpen(false)
                      openTools('history')
                    }}
                  >
                    <span>{t("Lịch sử phiên bản")}</span>
                  </button>

                  <span className="canvas-menu__divider" role="separator" />
                  <p className="canvas-menu__label">{t("Xuất sơ đồ")}</p>
                  {(
                    [
                      ['svg', 'SVG'],
                      ['png', 'PNG'],
                      ['markdown', 'Markdown'],
                    ] as Array<[ExportFormat, string]>
                  ).map(([format, label]) => (
                    <button
                      key={format}
                      type="button"
                      role="menuitem"
                      className="canvas-menu__item"
                      disabled={nodeCount === 0 || Boolean(exporting)}
                      onClick={() => {
                        setCanvasMenuOpen(false)
                        void handleExport(format)
                      }}
                    >
                      <span>{label}</span>
                      {exporting === format && <span className="canvas-menu__hint">…</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>

          <div className="panel__body panel__body--canvas" ref={canvasBodyRef}>
            {toolsOpen && (
              <aside className="sheet sheet--tools" aria-label={t("Công cụ bài học")}>
                <header className="sheet__head">
                  <div>
                    <p className="sheet__eyebrow">{t("Công cụ")}</p>
                    <h2 className="sheet__title">
                      {detailTab === 'transcript'
                        ? t("Phụ đề")
                        : detailTab === 'history'
                          ? t("Lịch sử phiên bản")
                          : t("Tổng quan bài học")}
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="btn btn--icon btn--sm"
                    aria-label={t("Đóng công cụ")}
                    onClick={() => setToolsOpen(false)}
                  >
                    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path
                        d="m5.5 5.5 9 9m0-9-9 9"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  </button>
                </header>

                <div
                  className="detail-tabs"
                  role="tablist"
                  aria-label={t("Nội dung phiên học")}
                  onKeyDown={onTabKeyDown}
                >
                  <button
                    id="detail-tab-session"
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'session'}
                    aria-controls="detail-panel"
                    aria-keyshortcuts="s"
                    tabIndex={detailTab === 'session' ? 0 : -1}
                    ref={(element) => {
                      tabRefs.current.session = element
                    }}
                    className={`detail-tabs__item${detailTab === 'session' ? ' is-active' : ''}`}
                    onClick={() => setDetailTab('session')}
                  >
                    {t("Tổng quan")}
                  </button>
                  <button
                    id="detail-tab-transcript"
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'transcript'}
                    aria-controls="detail-panel"
                    aria-keyshortcuts="t"
                    tabIndex={detailTab === 'transcript' ? 0 : -1}
                    ref={(element) => {
                      tabRefs.current.transcript = element
                    }}
                    className={`detail-tabs__item${detailTab === 'transcript' ? ' is-active' : ''}`}
                    onClick={() => setDetailTab('transcript')}
                  >
                    {t("Phụ đề")}
                    {transcript.length > 0 && (
                      <span className="detail-tabs__count">{transcript.length}</span>
                    )}
                    {transcriptSourceLabel(transcriptSource) && (
                      <span className="detail-tabs__source">
                        {transcriptSourceLabel(transcriptSource)}
                      </span>
                    )}
                  </button>
                  {hasHistoryTab && (
                    <button
                      id="detail-tab-history"
                      type="button"
                      role="tab"
                      aria-selected={detailTab === 'history'}
                      aria-controls="detail-panel"
                      aria-keyshortcuts="h"
                      tabIndex={detailTab === 'history' ? 0 : -1}
                      ref={(element) => {
                        tabRefs.current.history = element
                      }}
                      className={`detail-tabs__item${detailTab === 'history' ? ' is-active' : ''}`}
                      onClick={openHistory}
                    >
                      {t("Lịch sử")}
                    </button>
                  )}
                </div>

                <div
                  className="sheet__body sheet__body--tools"
                  role="tabpanel"
                  id="detail-panel"
                  aria-labelledby={`detail-tab-${detailTab}`}
                >
                {detailTab === 'transcript' ? (
                  <TranscriptPanel
                    entries={transcript}
                    playbackClock={playbackClock}
                    onSeek={handleSeek}
                    language={transcriptLang}
                    languages={languages}
                    languagesLoading={languagesLoading}
                    languagesError={languagesError}
                    onLoadLanguages={() => void loadLanguages()}
                    onSelectLanguage={(code) => void switchLanguage(code)}
                    languageBusy={languageBusy}
                    canEdit={canEdit}
                    canChangeLanguage={Boolean(videoId || extractVideoId(url))}
                    bilingual={bilingual}
                    onToggleBilingual={() => void toggleBilingual()}
                    secondary={secondaryEntries}
                    secondaryLanguage={secondaryLang}
                    secondaryBusy={secondaryBusy}
                    secondaryError={secondaryError}
                    onSelectSecondary={(code) => void loadSecondary(code)}
                  />
                ) : detailTab === 'history' ? (
                  <div className="version-history">
                    <p className="version-history__hint">
                      {t("Mỗi lần AI cập nhật hoặc bạn lưu đè sơ đồ, bản trước được giữ lại. Khôi phục sẽ tạo thêm một bản an toàn, nên bạn vẫn quay lại được.")}
                    </p>

                    {versionsError && (
                      <p className="dash-error" role="alert">{versionsError}</p>
                    )}

                    {versionsLoading ? (
                      <SkeletonList rows={3} label={t("Đang tải lịch sử…")} />
                    ) : versions.length === 0 ? (
                      <p className="version-history__empty">
                        {t("Chưa có bản nào. Lịch sử bắt đầu từ lần cập nhật sơ đồ tiếp theo.")}
                      </p>
                    ) : (
                      <ol className="version-list">
                        {versions.map((version) => (
                          <li key={version.id} className="version-item">
                            <div className="version-item__main">
                              <span className="version-item__time">
                                {formatWhen(version.created_at)}
                              </span>
                              <span className="version-item__meta">
                                {version.node_count} {t("nhánh")}
                                {version.consumed_until > 0
                                  ? t(" · tới {0}", { 0: formatTime(version.consumed_until) })
                                  : ''}
                              </span>
                              {version.summary && (
                                <p className="version-item__summary">{version.summary}</p>
                              )}
                            </div>
                            <button
                              className="btn btn--outline btn--sm"
                              type="button"
                              disabled={restoringVersion !== null}
                              onClick={() => void restoreVersion(version)}
                            >
                              {restoringVersion === version.id ? t("Đang khôi phục…") : t("Khôi phục")}
                            </button>
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ) : (
                  <div className="session">
                    <div className="session__title">
                      <span className="session__label">{t("Chủ đề")}</span>
                      <strong>{mapTitle}</strong>
                    </div>

                    <label
                      className="session__output-language"
                      title={t("Ngôn ngữ của sơ đồ, không phụ thuộc vào ngôn ngữ phụ đề")}
                    >
                      <span>{t("Ngôn ngữ sơ đồ")}</span>
                      <select
                        aria-label={t("Ngôn ngữ sơ đồ")}
                        value={outputLanguage ?? ''}
                        disabled={!canEdit || !sessionId || outputLanguageBusy}
                        onChange={(event) => void changeOutputLanguage(event.target.value)}
                      >
                        <option value="">{t("Theo phụ đề")}</option>
                        {OUTPUT_LANGUAGES.map((item) => (
                          <option key={item.code} value={item.code}>
                            {outputLanguageName(item.code)}
                          </option>
                        ))}
                      </select>
                    </label>

                    {(generator || verification) && (
                      <div className="trust-card">
                        <span className="trust-card__label">{t("Nguồn sơ đồ")}</span>
                        <p>
                          {generator === 'local'
                            ? t("Trích dẫn trực tiếp từ phụ đề, không gọi AI.")
                            : generator === 'gemini'
                              ? t("Do AI tạo, sau đó đối chiếu lại với phụ đề.")
                              : t("Sơ đồ được tạo từ phụ đề bài giảng.")}
                        </p>
                        {verification && verification.checked > 0 && (
                          <p className="trust-card__note">
                            {verification.grounded} {t("nhánh có trích dẫn phụ đề")}
                            {verification.dropped + (verification.mode_dropped ?? 0) > 0
                              ? t(" · {0} nhánh bị bỏ", { 0: verification.dropped + (verification.mode_dropped ?? 0) })
                              : ''}
                          </p>
                        )}
                        {verification?.mode_status && verification.mode_status !== 'ok' && (
                          <p className="trust-card__note">
                            {verification.mode_note ||
                              (verification.mode_status === 'quote_only'
                                ? t("Đoạn này chỉ đủ bằng chứng cho dạng trích dẫn.")
                                : t("Chưa đủ bằng chứng cho dạng tư duy này."))}
                          </p>
                        )}
                      </div>
                    )}

                    <div className={`summary-card${summary ? '' : ' summary-card--empty'}`}>
                      <div className="summary-card__head">
                        <span className="summary-card__label">{t("Tóm tắt AI")}</span>
                        {isUpdating && <span className="summary-card__live">{t("đang cập nhật…")}</span>}
                      </div>
                      <p>
                        {summary ||
                          t("Tóm tắt sẽ xuất hiện khi video được phân tích. Bấm “Cập nhật” hoặc phát video để bắt đầu.")}
                      </p>
                    </div>

                    <div className="session__moment">
                      <button
                        className="btn btn--outline btn--sm"
                        type="button"
                        onClick={() => void copyMomentLink()}
                      >
                        {t("Sao chép link tới đây")}
                      </button>
                      <span>{t("Gồm thời điểm phát và nhánh đang chọn.")}</span>
                    </div>

                    <div className="session__hint">
                      <span className="session__hint-title">{t("Mẹo")}</span>
                      <p>
                        {t("Dùng Tab hoặc phím mũi tên để duyệt nhánh, rồi Enter hoặc Space để chọn. Dùng +/− để thu phóng và 0 để vừa khung. Nhánh có mốc thời gian sẽ tua video; nhãn node sẽ mở chỉnh sửa.")}
                      </p>
                    </div>

                    {!canEdit && (
                      <div className="session__readonly" role="status">
                        <strong>{t("Chế độ chỉ xem")}</strong>
                        <p>
                          {ownerName
                            ? t("{0} đã chia sẻ sơ đồ này với quyền chỉ xem.", { 0: ownerName })
                            : t("Sơ đồ này được chia sẻ với quyền chỉ xem.")}{' '}
                          {t("Bạn vẫn tua video bằng các mốc thời gian trên sơ đồ.")}
                        </p>
                      </div>
                    )}

                    {role === 'editor' && (
                      <div className="session__readonly session__readonly--edit" role="status">
                        <strong>{t("Đang cộng tác")}</strong>
                        <p>
                          {t("Thay đổi của bạn được lưu tự động và hiện ngay ở những người đang mở cùng dự án.")}
                        </p>
                      </div>
                    )}

                    <p className="session__keys">
                      <span className="kbd">+</span>
                      <span className="kbd">−</span> {t("thu phóng")}
                      <span className="kbd">0</span> {t("vừa khung")}
                    </p>
                  </div>
                )}
                </div>
              </aside>
            )}

            {sheetOpen && selectedNode && (
              <aside
                ref={nodeSheetRef}
                className={`sheet sheet--node sheet--node-popover${nodeSheetCollapsed ? ' sheet--collapsed' : ''}`}
                style={nodeSheetPosition}
                aria-label={t("Chi tiết nhánh")}
              >
                <header className="sheet__head">
                  <div>
                    <p className="sheet__eyebrow">{t("Nhánh đang chọn")}</p>
                    <h2 className="sheet__title" title={selectedNode.label}>
                      {selectedNode.label}
                    </h2>
                  </div>
                  <div className="sheet__controls">
                    <button
                      type="button"
                      className="btn btn--icon btn--sm sheet__mobile-toggle"
                      aria-label={nodeSheetCollapsed
                        ? t("Mở rộng chi tiết nhánh")
                        : t("Thu gọn chi tiết nhánh")}
                      aria-expanded={!nodeSheetCollapsed}
                      aria-controls="node-sheet-body"
                      onClick={() => setNodeSheetCollapsed((collapsed) => !collapsed)}
                    >
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path
                          d={nodeSheetCollapsed ? 'm5.5 12 4.5-4.5 4.5 4.5' : 'm5.5 8 4.5 4.5L14.5 8'}
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="btn btn--icon btn--sm"
                      aria-label={t("Đóng chi tiết nhánh")}
                      onClick={closeNodeSheet}
                    >
                      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                        <path
                          d="m5.5 5.5 9 9m0-9-9 9"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  </div>
                </header>

                <div className="sheet__body" id="node-sheet-body">
                  {editor ? (
                    <div className="node-editor">
                      <div className="node-editor__field">
                        <label className="field-label" htmlFor="node-label">
                          {t("Nhãn")}
                        </label>
                        <input
                          id="node-label"
                          className="field"
                          type="text"
                          autoFocus
                          value={editor.label}
                          onChange={(e) => setEditor({ ...editor, label: e.target.value })}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              void saveEditor()
                            }
                          }}
                        />
                      </div>

                      <div className="node-editor__field">
                        <label className="field-label" htmlFor="node-note">
                          {t("Ghi chú")}
                        </label>
                        <textarea
                          id="node-note"
                          className="field"
                          rows={4}
                          placeholder={t("Điều bạn muốn nhớ về ý này…")}
                          value={editor.note}
                          onChange={(e) => setEditor({ ...editor, note: e.target.value })}
                        />
                        <span className="field-hint">{t("Ghi chú hiện ngay dưới nhãn trong sơ đồ.")}</span>
                      </div>

                      <label className="node-editor__pin">
                        <input
                          type="checkbox"
                          checked={editor.pinned}
                          onChange={() => void togglePin(selectedNode)}
                        />
                        <span>{t("Ghim nhánh này")}</span>
                      </label>
                      <span className="field-hint">
                        {t("Nhánh được ghim sẽ không bị thu gọn ở chế độ “Gần đây”.")}
                      </span>

                      <div className="node-editor__actions">
                        <button
                          type="button"
                          className="btn btn--primary btn--sm"
                          onClick={() => void saveEditor()}
                          disabled={isSaving}
                        >
                          {isSaving ? t("Đang lưu…") : t("Lưu")}
                        </button>
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          onClick={() => setEditor(null)}
                        >
                          {t("Hủy")}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {selectedNode.note && (
                        <p className="sheet__note">{selectedNode.note}</p>
                      )}
                      {selectedNode.modeFit === false && (
                        <p className="sheet__flag">{t("Trích dẫn, chưa đúng dạng tư duy đã chọn.")}</p>
                      )}

                      <div className="sheet__actions">
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn--outline btn--sm"
                            onClick={startEditNode}
                          >
                            {t("Sửa nhãn")}
                          </button>
                        )}
                        {canEdit && (
                          <button
                            type="button"
                            className="btn btn--ghost btn--sm"
                            aria-pressed={Boolean(selectedNode.pinned)}
                            onClick={() => void togglePin(selectedNode)}
                          >
                            {selectedNode.pinned ? t("Bỏ ghim") : 'Ghim'}
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn--ghost btn--sm"
                          aria-expanded={evidenceOpen}
                          onClick={() => setEvidenceOpen((open) => !open)}
                        >
                          {evidenceOpen ? t("Ẩn bằng chứng") : t("Xem bằng chứng")}
                        </button>
                      </div>

                      {evidenceOpen && (
                        <div className="sheet__evidence">
                          {selectedNode.evidence && selectedNode.evidence.length > 0 ? (
                            <ul className="node-evidence__list">
                              {selectedNode.evidence.map((item, index) => (
                                <li key={`${item.start}-${index}`}>
                                  <button
                                    type="button"
                                    className="node-evidence__time"
                                    onClick={() => handleSeek(item.start)}
                                  >
                                    {formatTime(item.start)}
                                  </button>
                                  <span>{item.text}</span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="node-evidence__empty">
                              {t("Nhánh này chưa có trích dẫn phụ đề.")}
                            </p>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </aside>
            )}

            {asrProgress && (
              <div className="asr-progress" role="status" aria-live="polite">
                <strong>{t("IVAN đang nghe audio để tự tạo phụ đề")}</strong>
                <p>
                  {t("Video này không có phụ đề. Bạn có thể xem video bên dưới trong lúc chờ — thường mất 1–2 phút cho mỗi 10 phút video.")}
                </p>
                <div className="asr-progress__meta">
                  <span>
                    {asrProgress.stage === 'downloading'
                      ? t("Đang tải audio")
                      : asrProgress.stage === 'transcribing'
                        ? t("Đang nghe và chép lại")
                        : t("Đang xếp hàng")}
                  </span>
                  <span>{t("Đã chờ")} {formatTime(asrProgress.elapsedSeconds)}</span>
                </div>
                <button type="button" className="btn btn--outline btn--sm" onClick={() => void cancelAsr()}>
                  {t("Huỷ")}
                </button>
              </div>
            )}
            <Suspense fallback={<div className="canvas-loading">{t("Đang tải sơ đồ…")}</div>}>
              <MindMap
                ref={mindmapRef}
                onSeek={handleSeek}
                onSelect={handleSelectNode}
                selectedId={selectedNodeId}
                collapseOld={focusRecent}
                onReady={handleMindMapReady}
                layout={mapStyle.layout}
                palette={mapStyle.palette}
              />
            </Suspense>

            <div className="canvas-toolbar" role="group" aria-label={t("Điều khiển sơ đồ")}>
              <button
                type="button"
                className="canvas-toolbar__btn"
                aria-label={t("Thu nhỏ")}
                title={t("Thu nhỏ (−)")}
                onClick={() => mindmapRef.current?.zoom(1 / 1.2)}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M5 10h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
              <button
                type="button"
                className="canvas-toolbar__btn"
                aria-label={t("Phóng to")}
                title={t("Phóng to (+)")}
                onClick={() => mindmapRef.current?.zoom(1.2)}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M10 5v10M5 10h10"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <span className="canvas-toolbar__divider" aria-hidden="true" />
              <button
                type="button"
                className="canvas-toolbar__btn"
                aria-label={t("Vừa khung")}
                title={t("Vừa khung (0)")}
                onClick={() => mindmapRef.current?.fit()}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path
                    d="M4 7V4h3M13 4h3v3M16 13v3h-3M7 16H4v-3"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="canvas-toolbar__btn"
                aria-label={t("Căn giữa")}
                title={t("Căn giữa")}
                onClick={() => mindmapRef.current?.center()}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="10" cy="10" r="2.6" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M10 3v3M10 14v3M3 10h3M14 10h3"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          </div>
        </section>
      </main>

      {showHelp && <ShortcutHelp onClose={() => setShowHelp(false)} />}
      <MapStyleDialog
        open={styleOpen}
        initial={mapStyle}
        title={styleIntro ? t("Chọn kiểu sơ đồ") : t("Đổi kiểu sơ đồ")}
        confirmLabel={styleIntro ? t("Bắt đầu") : t("Áp dụng")}
        onClose={() => {
          // Dismissing means "keep what is on screen". Remembering it stops the
          // first-visit prompt from coming back; the dashboard's own picker
          // still asks before every new project.
          storeStyle(styleRef.current)
          setStyleIntro(false)
          setStyleOpen(false)
        }}
        onConfirm={(style) => {
          setStyleIntro(false)
          void handleStyleConfirm(style)
        }}
      />
    </div>
  )
}

export default App
