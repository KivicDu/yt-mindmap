import { t } from '../../lib/i18n'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ThemeToggle from '../../components/ThemeToggle'
import NewProjectButton from '../../components/NewProjectButton'
import { SkeletonList } from '../../components/ui/Skeleton'
import { useToast } from '../../components/ui/useToast'
import { useAuth } from '../../context/AuthContext'
import { accountErrorMessage, validateEmailChange, validatePasswordChange } from '../../lib/account'
import {
  deleteProject,
  duplicateProject,
  fetchProjectStats,
  formatWhen,
  listProjects,
  listSharedProjects,
  listTags,
  listTrash,
  parseShareSlug,
  purgeProject,
  restoreProject,
  updateProject,
  type ProjectStats,
  type ProjectSort,
  type ProjectSummary,
  type SharedProjectSummary,
  type TagCount,
  type TrashedProject,
} from '../../lib/projects'
import { dueProjects, type DueProject } from '../../lib/review'
import ShareDialog from './ShareDialog'
import './Dashboard.css'

type SectionID =
  | 'overview'
  | 'projects'
  | 'drafts'
  | 'shared'
  | 'trash'
  | 'settings'

const sections = (): { id: SectionID; label: string }[] => [
  { id: 'overview', label: t("Tổng quan") },
  { id: 'projects', label: t("Dự án") },
  { id: 'drafts', label: t("Bản nháp") },
  { id: 'shared', label: t("Được chia sẻ") },
  { id: 'trash', label: t("Thùng rác") },
  { id: 'settings', label: t("Cài đặt") },
]

const apiMessage = () => t("Không tải được dữ liệu. Kiểm tra kết nối rồi thử lại.")
const PAGE_SIZE = 10

const SORT_VALUES: ProjectSort[] = ['updated', 'created', 'title']

function SortSelect({
  value,
  onChange,
}: {
  value: ProjectSort
  onChange: (value: ProjectSort) => void
}) {
  const labels: Record<ProjectSort, string> = {
    updated: t("Mới cập nhật"),
    created: t("Mới tạo"),
    title: t("Tên A–Z"),
  }

  return (
    <label className="dash-sort">
      <span className="sr-only">{t("Sắp xếp danh sách")}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as ProjectSort)}
      >
        {SORT_VALUES.map((option) => (
          <option key={option} value={option}>
            {labels[option]}
          </option>
        ))}
      </select>
    </label>
  )
}

/** The actions that do not earn a permanent button live behind this menu. */
function RowMenu({
  label,
  items,
}: {
  label: string
  items: { label: string; onSelect: () => void; danger?: boolean }[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div className="dash-menu" ref={ref}>
      <button
        className="dash-mini dash-menu__trigger"
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen((value) => !value)}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {open && (
        <ul className="dash-menu__list" role="menu">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                role="menuitem"
                className={`dash-menu__item${item.danger ? ' dash-menu__item--danger' : ''}`}
                onClick={() => {
                  setOpen(false)
                  item.onSelect()
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Pagination({
  offset,
  total,
  onChange,
}: {
  offset: number
  total: number
  onChange: (offset: number) => void
}) {
  if (total <= PAGE_SIZE) return null
  const from = offset + 1
  const to = Math.min(total, offset + PAGE_SIZE)

  return (
    <div className="dash-pagination">
      <span className="dash-pagination__range">
        {from}–{to} / {total}
      </span>
      <div className="dash-pagination__controls">
        <button
          className="dash-mini"
          type="button"
          disabled={offset <= 0}
          onClick={() => onChange(Math.max(0, offset - PAGE_SIZE))}
        >
          {t("Trước")}
        </button>
        <button
          className="dash-mini"
          type="button"
          disabled={offset + PAGE_SIZE >= total}
          onClick={() => onChange(offset + PAGE_SIZE)}
        >
          Sau
        </button>
      </div>
    </div>
  )
}

function Dashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [active, setActive] = useState<SectionID>('overview')
  // Bumped after every mutation so the active section refetches.
  const [revision, setRevision] = useState(0)

  const handleLogout = async () => {
    // Leave the guarded route first: clearing the session while /dashboard is
    // mounted would make ProtectedRoute redirect to /login instead.
    navigate('/', { replace: true })
    await logout()
  }

  const refresh = useCallback(() => setRevision((value) => value + 1), [])

  const displayName = user?.display_name || t("bạn")
  const initial = displayName.trim().charAt(0).toUpperCase()
  const currentLabel = sections().find((section) => section.id === active)?.label ?? ''

  return (
    <div className="dash">
      <aside className="dash-sidebar">
        <Link className="dash-brand" to="/">
          <img
            className="dash-brand__mark"
            src="/yt-mindmap-icon.png"
            alt=""
            width={20}
            height={20}
            aria-hidden="true"
          />
          <span>yt-mindmap</span>
        </Link>

        <nav className="dash-nav" aria-label="Dashboard">
          {sections().map((section) => (
            <button
              key={section.id}
              type="button"
              className={`dash-nav-item${active === section.id ? ' is-active' : ''}`}
              onClick={() => setActive(section.id)}
            >
              <span>{section.label}</span>
            </button>
          ))}
        </nav>

        <div className="dash-sidebar-footer">
          <Link className="dash-nav-item" to="/app">{t("Mở workspace")}</Link>
          <Link className="dash-nav-item" to="/">{t("Về trang chủ")}</Link>
        </div>
      </aside>

      <main className="dash-main">
        <header className="dash-header">
          <h1>{currentLabel}</h1>
          <div className="dash-account">
            <span className="dash-avatar" aria-hidden="true">{initial}</span>
            <span className="dash-account-name">{displayName}</span>
            {user && !user.email_verified && (
              <button
                type="button"
                className="dash-unverified"
                title={t("Email chưa được xác minh — bấm để xác minh")}
                onClick={() => setActive('settings')}
              >
                {t("Chưa xác minh email")}
              </button>
            )}
            <ThemeToggle />
            <button className="dash-logout" type="button" onClick={handleLogout}>
              {t("Đăng xuất")}
            </button>
          </div>
        </header>

        <div className="dash-content">
          {active === 'overview' && (
            <Overview displayName={displayName} revision={revision} onOpen={setActive} />
          )}
          {active === 'projects' && (
            <ProjectList key="projects" draft={false} revision={revision} onChanged={refresh} />
          )}
          {active === 'drafts' && (
            <ProjectList key="drafts" draft revision={revision} onChanged={refresh} />
          )}
          {active === 'shared' && <SharedSection revision={revision} />}
          {active === 'trash' && <TrashSection revision={revision} onChanged={refresh} />}
          {active === 'settings' && <SettingsSection />}
        </div>
      </main>
    </div>
  )
}

/* ---------------------------------------------------------------- */
/* Overview                                                          */
/* ---------------------------------------------------------------- */

function Overview({
  displayName,
  revision,
  onOpen,
}: {
  displayName: string
  revision: number
  onOpen: (section: SectionID) => void
}) {
  const [stats, setStats] = useState<ProjectStats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    fetchProjectStats()
      .then((data) => {
        if (cancelled) return
        setStats(data)
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError(apiMessage())
      })
    return () => {
      cancelled = true
    }
  }, [revision])

  return (
    <>
      <section className="dash-intro">
        <h2>{t("Xin chào,")} {displayName}</h2>
        <div className="dash-actions">
          <NewProjectButton className="dash-cta">{t("Tạo mindmap mới")}</NewProjectButton>
        </div>
      </section>

      <DueReviewSection revision={revision} />

      {error && <p className="dash-error" role="alert">{error}</p>}

      <section className="dash-stats" aria-label={t("Thống kê")}>
        <button className="dash-stat" type="button" onClick={() => onOpen('projects')}>
          <span className="dash-stat-label">{t("Dự án")}</span>
          <strong>{stats ? stats.saved : '—'}</strong>
        </button>
        <button className="dash-stat" type="button" onClick={() => onOpen('drafts')}>
          <span className="dash-stat-label">{t("Bản nháp")}</span>
          <strong>{stats ? stats.drafts : '—'}</strong>
        </button>
        <button className="dash-stat" type="button" onClick={() => onOpen('shared')}>
          <span className="dash-stat-label">{t("Được chia sẻ")}</span>
          <strong>{stats ? stats.shared_with_me : '—'}</strong>
        </button>
        <button className="dash-stat" type="button" onClick={() => onOpen('trash')}>
          <span className="dash-stat-label">{t("Thùng rác")}</span>
          <strong>{stats ? stats.trashed : '—'}</strong>
        </button>
      </section>

      <section className="dash-panel">
        <header className="dash-panel-header">
          <h2>{t("Gần đây")}</h2>
        </header>
        {stats ? (
          stats.recent.length > 0 ? (
            <ul className="dash-list">
              {stats.recent.map((project) => (
                <li key={project.id} className="dash-item">
                  <Link className="dash-item__main dash-item__link" to={`/app/${project.id}`}>
                    <span className="dash-item__title">{project.title}</span>
                    <span className="dash-item__meta">
                      {project.node_count} {t("nhánh ·")} {formatWhen(project.updated_at)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="dash-empty-inline">{t("Chưa có dự án.")}</p>
          )
        ) : (
          !error && <p className="dash-empty-inline">{t("Đang tải…")}</p>
        )}
      </section>
    </>
  )
}

/* ADR 0014: the reminder is opt-in and computed lazily on dashboard read.
   No scheduler, no overdue score — just projects whose date has arrived. */
function DueReviewSection({ revision }: { revision: number }) {
  const [items, setItems] = useState<DueProject[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    dueProjects()
      .then((data) => {
        if (!cancelled) setItems(data)
        if (!cancelled) setError('')
      })
      .catch(() => {
        if (!cancelled) {
          setItems([])
          setError(t("Không tải được lịch ôn tập. Kiểm tra kết nối rồi tải lại trang."))
        }
      })
    return () => {
      cancelled = true
    }
  }, [revision])

  if (error) return <p className="dash-error" role="alert">{error}</p>
  if (items.length === 0) return null

  return (
    <section className="dash-panel dash-panel--review">
      <header className="dash-panel-header">
        <h2>{t("Cần ôn hôm nay")}</h2>
        <span className="dash-panel-note">{items.length}</span>
      </header>
      <ul className="dash-list">
        {items.map((item) => (
          <li key={item.id} className="dash-item">
            <Link className="dash-item__main dash-item__link" to={`/app/${item.id}/practice`}>
              <span className="dash-item__title">{item.title}</span>
              <span className="dash-item__meta">{item.node_count} {t("nhánh")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------------------------------------------------------------- */
/* Projects / drafts                                                 */
/* ---------------------------------------------------------------- */

function ProjectList({
  draft,
  revision,
  onChanged,
}: {
  draft: boolean
  revision: number
  onChanged: () => void
}) {
  const [items, setItems] = useState<ProjectSummary[]>([])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ProjectSort>('updated')
  const [offset, setOffset] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [sharing, setSharing] = useState<ProjectSummary | null>(null)
  const [tags, setTags] = useState<TagCount[]>([])
  const [activeTag, setActiveTag] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    listTags()
      .then((data) => {
        if (!cancelled) setTags(data.items)
      })
      .catch(() => {
        // A tag summary is a convenience; the list itself still works.
      })
    return () => {
      cancelled = true
    }
  }, [revision, reload])

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      setLoading(true)
      listProjects({ draft, q: query, tag: activeTag ?? undefined, sort, limit: PAGE_SIZE, offset })
        .then((data) => {
          if (cancelled) return
          // A delete on the last page can leave the offset past the end.
          if (offset >= data.total && data.total > 0) {
            setOffset(Math.max(0, Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE))
            return
          }
          setItems(data.items)
          setTotal(data.total)
          setError('')
        })
        .catch(() => {
          if (!cancelled) setError(apiMessage())
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [draft, query, activeTag, sort, offset, revision, reload])

  const changed = () => {
    setReload((value) => value + 1)
    onChanged()
  }

  return (
    <>
      <section className="dash-panel">
        <div className="dash-toolbar">
          <input
            className="dash-search"
            type="search"
            value={query}
            placeholder={t("Tìm dự án, ghi chú, phụ đề")}
            aria-label={draft ? t("Tìm bản nháp") : t("Tìm dự án")}
            onChange={(event) => {
              setQuery(event.target.value)
              setOffset(0)
            }}
          />
          <SortSelect
            value={sort}
            onChange={(value) => {
              setSort(value)
              setOffset(0)
            }}
          />
          <NewProjectButton className="dash-cta dash-cta--ghost">
            {t("Tạo mới")}
          </NewProjectButton>
        </div>

        {tags.length > 0 && (
          <div className="dash-tag-filter" role="group" aria-label={t("Lọc theo thẻ")}>
            <button
              type="button"
              className={`dash-tag-chip${activeTag === null ? ' is-active' : ''}`}
              aria-pressed={activeTag === null}
              onClick={() => {
                setActiveTag(null)
                setOffset(0)
              }}
            >
              {t("Tất cả")}
            </button>
            {tags.map((item) => (
              <button
                key={item.tag}
                type="button"
                className={`dash-tag-chip${activeTag === item.tag ? ' is-active' : ''}`}
                aria-pressed={activeTag === item.tag}
                onClick={() => {
                  setActiveTag(activeTag === item.tag ? null : item.tag)
                  setOffset(0)
                }}
              >
                {item.tag}
                <span className="dash-tag-chip__count">{item.count}</span>
              </button>
            ))}
          </div>
        )}

        {error && <p className="dash-error" role="alert">{error}</p>}

        {loading ? (
          <SkeletonList rows={3} label={t("Đang tải danh sách dự án…")} />
        ) : !error && total === 0 ? (
          <p className="dash-empty-inline">
            {query || activeTag
              ? t("Không tìm thấy kết quả.")
              : draft
                ? t("Chưa có bản nháp.")
                : t("Chưa có dự án.")}
          </p>
        ) : (
          <ul className="dash-list">
            {items.map((project) => (
              <ProjectRow
                key={project.id}
                project={project}
                draft={draft}
                onChanged={changed}
                onShare={() => setSharing(project)}
              />
            ))}
          </ul>
        )}

        <Pagination offset={offset} total={total} onChange={setOffset} />
      </section>

      {sharing && (
        <ShareDialog project={sharing} onClose={() => setSharing(null)} />
      )}
    </>
  )
}

function ProjectRow({
  project,
  draft,
  onChanged,
  onShare,
}: {
  project: ProjectSummary
  draft: boolean
  onChanged: () => void
  onShare: () => void
}) {
  const toast = useToast()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(project.title)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [tagging, setTagging] = useState(false)
  const [tags, setTags] = useState<string[]>(project.tags ?? [])
  const [syncedTags, setSyncedTags] = useState(project.tags)
  const [tagDraft, setTagDraft] = useState('')
  const [tagError, setTagError] = useState('')

  // Adopt tags the server sent (normalised, or changed in another tab) without
  // an effect: React re-renders immediately with the new list.
  if (project.tags !== syncedTags) {
    setSyncedTags(project.tags)
    setTags(project.tags ?? [])
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      onChanged()
      return true
    } catch {
      setError(t("Thao tác thất bại"))
      return false
    } finally {
      setBusy(false)
    }
  }

  const rename = async () => {
    const next = title.trim()
    if (!next || next === project.title) {
      setEditing(false)
      return
    }
    if (await run(() => updateProject(project.id, { title: next }))) setEditing(false)
  }

  const saveTags = async (next: string[]) => {
    setTagError('')
    const previous = tags
    setTags(next)
    try {
      await updateProject(project.id, { tags: next })
      onChanged()
    } catch {
      setTags(previous)
      setTagError(t("Không lưu được thẻ"))
    }
  }

  const addTag = () => {
    const value = tagDraft.trim()
    if (!value) return
    if (tags.length >= 8) {
      setTagError(t("Tối đa 8 thẻ."))
      return
    }
    if (tags.includes(value)) {
      setTagDraft('')
      return
    }
    setTagDraft('')
    void saveTags([...tags, value])
  }

  const removeProject = async () => {
    if (!(await run(() => deleteProject(project.id)))) return
    setConfirming(false)
    toast.undo(t("Đã chuyển “{0}” vào thùng rác", { 0: project.title }), async () => {
      try {
        await restoreProject(project.id)
        onChanged()
        toast.show({ message: t("Đã khôi phục “{0}”", { 0: project.title }), tone: 'success' })
      } catch {
        toast.show({ message: t("Không khôi phục được dự án"), tone: 'error' })
      }
    })
  }

  const removeTag = (tag: string) => {
    void saveTags(tags.filter((value) => value !== tag))
  }

  const menu = [
    ...(draft
      ? [{ label: t("Lưu thành dự án"), onSelect: () => void run(() => updateProject(project.id, { is_draft: false })) }]
      : [
          { label: t("Chia sẻ…"), onSelect: onShare },
          { label: t("Nhân bản"), onSelect: () => void run(() => duplicateProject(project.id)) },
        ]),
    { label: t("Đổi tên"), onSelect: () => setEditing(true) },
    { label: t("Thẻ"), onSelect: () => setTagging((value) => !value) },
    { label: t("Xoá"), onSelect: () => setConfirming(true), danger: true },
  ]

  return (
    <li className="dash-item">
      <div className="dash-item__main">
        {editing ? (
          <form
            className="dash-item__rename"
            onSubmit={(event) => {
              event.preventDefault()
              void rename()
            }}
          >
            <input
              value={title}
              maxLength={200}
              autoFocus
              aria-label={t("Tên dự án")}
              onChange={(event) => setTitle(event.target.value)}
            />
            <button className="dash-mini" type="submit" disabled={busy}>{t("Lưu")}</button>
            <button
              className="dash-mini"
              type="button"
              onClick={() => {
                setTitle(project.title)
                setEditing(false)
              }}
            >
              {t("Huỷ")}
            </button>
          </form>
        ) : (
          <Link className="dash-item__link" to={`/app/${project.id}`}>
            <span className="dash-item__title">{project.title}</span>
            <span className="dash-item__meta">
              {project.node_count} {t("nhánh ·")} {formatWhen(project.updated_at)}
              {project.visibility !== 'private' ? t(" · đang chia sẻ") : ''}
            </span>
          </Link>
        )}

        {tags.length > 0 && (
          <ul className="dash-item__tags" aria-label={t("Thẻ của dự án")}>
            {tags.map((tag) => (
              <li key={tag} className="dash-item__tag">{tag}</li>
            ))}
          </ul>
        )}

        {tagging && (
          <div className="dash-tag-editor">
            <form
              className="dash-tag-editor__add"
              onSubmit={(event) => {
                event.preventDefault()
                addTag()
              }}
            >
              <label className="sr-only" htmlFor={`tag-${project.id}`}>
                {t("Thêm thẻ")}
              </label>
              <input
                id={`tag-${project.id}`}
                value={tagDraft}
                maxLength={32}
                placeholder={t("Thêm thẻ")}
                onChange={(event) => {
                  setTagDraft(event.target.value)
                  if (tagError) setTagError('')
                }}
              />
              <button className="dash-mini" type="submit" disabled={!tagDraft.trim()}>
                {t("Thêm")}
              </button>
            </form>
            {tags.length > 0 && (
              <ul className="dash-tag-editor__list">
                {tags.map((tag) => (
                  <li key={tag}>
                    <button
                      type="button"
                      className="dash-tag-chip dash-tag-chip--removable"
                      aria-label={t("Bỏ thẻ {0}", { 0: tag })}
                      onClick={() => void removeTag(tag)}
                    >
                      {tag}
                      <span aria-hidden="true">{t("×")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {tagError && <p className="dash-item__error" role="alert">{tagError}</p>}
          </div>
        )}

        {error && <span className="dash-item__error">{error}</span>}
      </div>

      <div className="dash-item__actions">
        {confirming ? (
          <>
            <span className="dash-item__confirm">{t("Xoá?")}</span>
            <button
              className="dash-mini dash-mini--danger"
              type="button"
              disabled={busy}
              onClick={() => void removeProject()}
            >
              {t("Xoá")}
            </button>
            <button className="dash-mini" type="button" onClick={() => setConfirming(false)}>
              {t("Huỷ")}
            </button>
          </>
        ) : (
          <>
            <Link className="dash-mini dash-mini--link" to={`/app/${project.id}`}>
              {draft ? t("Tiếp tục") : t("Mở")}
            </Link>
            {!draft && (
              <Link className="dash-mini dash-mini--link" to={`/app/${project.id}/practice`}>
                {t("Ôn tập")}
              </Link>
            )}
            <RowMenu label={t("Thao tác: {0}", { 0: project.title })} items={menu} />
          </>
        )}
      </div>
    </li>
  )
}

/* ---------------------------------------------------------------- */
/* Trash                                                             */
/* ---------------------------------------------------------------- */

function TrashSection({
  revision,
  onChanged,
}: {
  revision: number
  onChanged: () => void
}) {
  const toast = useToast()
  const [items, setItems] = useState<TrashedProject[]>([])
  const [total, setTotal] = useState(0)
  const [offset, setOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [reloadTick, setReloadTick] = useState(0)

  // Initial state is already "loading"; a manual refresh sets it before bumping
  // the tick, so the effect itself never calls setState synchronously.
  const reload = useCallback(() => {
    setLoading(true)
    setReloadTick((value) => value + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    listTrash({ limit: PAGE_SIZE, offset })
      .then((data) => {
        if (cancelled) return
        // Purging the last row of a page can leave the offset past the end.
        if (offset >= data.total && data.total > 0) {
          setOffset(Math.max(0, Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE))
          return
        }
        setItems(data.items)
        setTotal(data.total)
        setError('')
      })
      .catch(() => {
        if (!cancelled) setError(apiMessage())
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [revision, reloadTick, offset])

  const restore = async (project: TrashedProject) => {
    setBusyId(project.id)
    try {
      await restoreProject(project.id)
      toast.show({ message: t("Đã khôi phục “{0}”", { 0: project.title }), tone: 'success' })
      reload()
      onChanged()
    } catch {
      toast.show({ message: t("Không khôi phục được dự án"), tone: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  const purge = async (project: TrashedProject) => {
    setBusyId(project.id)
    try {
      await purgeProject(project.id)
      toast.show({ message: t("Đã xoá “{0}”", { 0: project.title }), tone: 'success' })
      setConfirmingId(null)
      reload()
      onChanged()
    } catch {
      toast.show({ message: t("Không xoá được dự án"), tone: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="dash-panel">
      <header className="dash-panel-header">
        <h2>{t("Thùng rác")}</h2>
        <span className="dash-panel-note">
          {loading ? t("Đang tải…") : t("{0} mục · tự xoá sau 30 ngày", { 0: total })}
        </span>
      </header>

      {error && <p className="dash-error" role="alert">{error}</p>}

      {loading ? (
        <SkeletonList rows={2} label={t("Đang tải thùng rác…")} />
      ) : items.length === 0 ? (
        <p className="dash-empty-inline">{t("Thùng rác trống.")}</p>
      ) : (
        <ul className="dash-list">
          {items.map((project) => (
            <li key={project.id} className="dash-item">
              <div className="dash-item__main">
                <span className="dash-item__title">{project.title}</span>
                <span className="dash-item__meta">
                  {project.node_count} {t("nhánh ·")} {formatWhen(project.deleted_at)}
                  {project.days_left > 0 ? t(" · còn {0} ngày", { 0: project.days_left }) : ''}
                </span>
              </div>
              <div className="dash-item__actions">
                {confirmingId === project.id ? (
                  <>
                    <span className="dash-item__confirm">{t("Xoá vĩnh viễn?")}</span>
                    <button
                      className="dash-mini dash-mini--danger"
                      type="button"
                      disabled={busyId === project.id}
                      onClick={() => void purge(project)}
                    >
                      {t("Xoá")}
                    </button>
                    <button
                      className="dash-mini"
                      type="button"
                      onClick={() => setConfirmingId(null)}
                    >
                      {t("Huỷ")}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      className="dash-mini"
                      type="button"
                      disabled={busyId === project.id}
                      onClick={() => void restore(project)}
                    >
                      {t("Khôi phục")}
                    </button>
                    <button
                      className="dash-mini dash-mini--danger"
                      type="button"
                      onClick={() => setConfirmingId(project.id)}
                    >
                      {t("Xoá")}
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <Pagination offset={offset} total={total} onChange={setOffset} />
    </section>
  )
}

/* ---------------------------------------------------------------- */
/* Shared with me + join by link                                     */
/* ---------------------------------------------------------------- */

function roleText(role: string): string {
  return role === "editor" ? t("Chỉnh sửa") : t("Chỉ xem")
}

function SharedSection({ revision }: { revision: number }) {
  const navigate = useNavigate()
  const [items, setItems] = useState<SharedProjectSummary[]>([])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<ProjectSort>('updated')
  const [offset, setOffset] = useState(0)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [code, setCode] = useState('')
  const [codeError, setCodeError] = useState('')

  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(() => {
      setLoading(true)
      listSharedProjects({ q: query, sort, limit: PAGE_SIZE, offset })
        .then((data) => {
          if (cancelled) return
          if (offset >= data.total && data.total > 0) {
            setOffset(Math.max(0, Math.floor((data.total - 1) / PAGE_SIZE) * PAGE_SIZE))
            return
          }
          setItems(data.items)
          setTotal(data.total)
          setError('')
        })
        .catch(() => {
          if (!cancelled) setError(apiMessage())
        })
        .finally(() => {
          if (!cancelled) setLoading(false)
        })
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, sort, offset, revision])

  const join = () => {
    const slug = parseShareSlug(code)
    if (!slug) {
      setCodeError(t("Mã chưa đúng. Ví dụ: YTMM-8F2K9QZ1"))
      return
    }
    navigate(`/s/${slug}`)
  }

  return (
    <>
      <section className="dash-panel">
        <form
          className="dash-join"
          onSubmit={(event) => {
            event.preventDefault()
            join()
          }}
        >
          <input
            type="text"
            placeholder={t("Dán link hoặc mã chia sẻ")}
            aria-label={t("Link hoặc mã chia sẻ")}
            value={code}
            onChange={(event) => {
              setCode(event.target.value)
              if (codeError) setCodeError('')
            }}
          />
          <button type="submit" disabled={!code.trim()}>{t("Mở")}</button>
        </form>
        {codeError && <p className="dash-error" role="alert">{codeError}</p>}
      </section>

      <section className="dash-panel">
        <div className="dash-toolbar">
          <input
            className="dash-search"
            type="search"
            value={query}
            placeholder={t("Tìm dự án được chia sẻ")}
            aria-label={t("Tìm dự án được chia sẻ")}
            onChange={(event) => {
              setQuery(event.target.value)
              setOffset(0)
            }}
          />
          <SortSelect
            value={sort}
            onChange={(value) => {
              setSort(value)
              setOffset(0)
            }}
          />
        </div>

        {error && <p className="dash-error" role="alert">{error}</p>}

        {loading ? (
          <SkeletonList rows={2} label={t("Đang tải dự án được chia sẻ…")} />
        ) : !error && total === 0 ? (
          <p className="dash-empty-inline">
            {query ? t("Không tìm thấy kết quả.") : t("Chưa ai chia sẻ dự án với bạn.")}
          </p>
        ) : (
          <ul className="dash-list">
            {items.map((project) => (
              <li key={project.id} className="dash-item">
                <Link className="dash-item__main dash-item__link" to={`/app/${project.id}`}>
                  <span className="dash-item__title">
                    {project.title}
                    <span className={`share-badge share-badge--${project.role}`}>
                      {roleText(project.role) || project.role}
                    </span>
                  </span>
                  <span className="dash-item__meta">
                    {project.owner_name} · {project.node_count} {t("nhánh ·")} {formatWhen(project.updated_at)}
                  </span>
                </Link>
                <div className="dash-item__actions">
                  <Link className="dash-mini dash-mini--link" to={`/app/${project.id}`}>
                    {t("Mở")}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}

        <Pagination offset={offset} total={total} onChange={setOffset} />
      </section>
    </>
  )
}

/* ---------------------------------------------------------------- */
/* Settings                                                          */
/* ---------------------------------------------------------------- */

function SettingsSection() {
  return (
    <div className="dash-settings">
      <ProfileCard />
      <VerificationCard />
      <EmailCard />
      <PasswordCard />
      <DangerZone />
    </div>
  )
}

function DangerZone() {
  const { user, deleteAccount } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const emailMatches =
    Boolean(user) &&
    email.trim().toLowerCase() === user?.email.trim().toLowerCase() &&
    (user?.provider !== 'local' || password.length > 0)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!user || busy) return

    if (email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
      setError(t("Gõ đúng email của tài khoản để xác nhận."))
      return
    }
    if (user.provider === 'local' && !password) {
      setError(t("Nhập mật khẩu hiện tại để xoá tài khoản."))
      return
    }

    setBusy(true)
    setError('')
    try {
      await deleteAccount(email.trim(), user.provider === 'local' ? password : undefined)
      // A full reload is deliberate: it drops the in-memory access token and
      // avoids a race where ProtectedRoute redirects to /login while the SPA
      // is still transitioning away from /dashboard.
      window.location.assign('/')
    } catch (caught) {
      setError(accountErrorMessage(caught))
      setBusy(false)
    }
  }

  return (
    <section className="dash-panel dash-panel--danger">
      <header className="dash-panel-header">
        <h2>{t("Xoá tài khoản")}</h2>
        <span className="dash-panel-note">{t("Không thể hoàn tác")}</span>
      </header>

      {!confirming ? (
        <div className="dash-actions">
          <button
            className="dash-cta dash-cta--danger"
            type="button"
            onClick={() => setConfirming(true)}
          >
            {t("Xoá tài khoản")}
          </button>
        </div>
      ) : (
        <form className="dash-form" onSubmit={(event) => void submit(event)} noValidate>
          <label className="dash-field">
            <span>{t("Gõ lại email")} {user?.email}</span>
            <input
              type="email"
              autoComplete="off"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value)
                setError('')
              }}
              placeholder={user?.email}
            />
          </label>

          {user?.provider === 'local' && (
            <label className="dash-field">
              <span>{t("Mật khẩu hiện tại")}</span>
              <input
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value)
                  setError('')
                }}
              />
            </label>
          )}

          {error && <p className="dash-feedback dash-feedback--error">{error}</p>}

          <div className="dash-form-actions">
            <button
              className="dash-cta dash-cta--danger"
              type="submit"
              disabled={!emailMatches || busy}
            >
              {busy ? t("Đang xoá…") : t("Xoá vĩnh viễn")}
            </button>
            <button
              className="dash-cta dash-cta--ghost"
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirming(false)
                setEmail('')
                setPassword('')
                setError('')
              }}
            >
              {t("Huỷ")}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

function ProfileCard() {
  const { user, updateProfile } = useAuth()
  const [name, setName] = useState(user?.display_name ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  const trimmed = name.trim()
  const dirty = Boolean(user) && trimmed !== user?.display_name && trimmed.length > 0

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await updateProfile(trimmed)
      setSaved(true)
    } catch (caught) {
      setError(accountErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dash-panel">
      <header className="dash-panel-header">
        <h2>{t("Hồ sơ")}</h2>
      </header>

      <form className="dash-form" onSubmit={(event) => void submit(event)}>
        <label className="dash-field">
          <span>{t("Tên hiển thị")}</span>
          <input
            type="text"
            value={name}
            maxLength={80}
            autoComplete="name"
            onChange={(event) => {
              setName(event.target.value)
              setSaved(false)
            }}
          />
        </label>

        {error && <p className="dash-feedback dash-feedback--error">{error}</p>}
        {saved && <p className="dash-feedback dash-feedback--ok">{t("Đã lưu.")}</p>}

        <div className="dash-form-actions">
          <button className="dash-cta" type="submit" disabled={!dirty || busy}>
            {busy ? t("Đang lưu…") : t("Lưu")}
          </button>
        </div>
      </form>
    </section>
  )
}

function VerificationCard() {
  const { user, requestEmailVerification } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [devLink, setDevLink] = useState<string | null>(null)

  // A verified address needs no panel: the badge was the only thing left in it.
  if (user?.email_verified) return null

  const request = async () => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const result = await requestEmailVerification()
      setSent(result.status === 'sent')
      setDevLink(result.dev_link)
    } catch (caught) {
      setError(accountErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dash-panel">
      <header className="dash-panel-header">
        <h2>{t("Xác minh email")}</h2>
      </header>

      {error && <p className="dash-feedback dash-feedback--error">{error}</p>}
      {sent && !devLink && (
        <p className="dash-feedback dash-feedback--ok">{t("Đã gửi link xác minh.")}</p>
      )}
      {devLink && (
        <p className="dash-feedback dash-feedback--ok">
          {t("Chế độ dev:")} <a href={devLink}>{t("mở link xác minh")}</a>.
        </p>
      )}

      <div className="dash-actions">
        <button className="dash-cta" type="button" onClick={() => void request()} disabled={busy}>
          {busy ? t("Đang gửi…") : sent ? t("Gửi lại") : t("Gửi link xác minh")}
        </button>
      </div>
    </section>
  )
}

function EmailCard() {
  const { user, requestEmailChange } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [devLink, setDevLink] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy || !user) return

    const problem = validateEmailChange(email, user.email)
    if (problem) {
      setError(problem)
      setSent(false)
      return
    }
    if (user.provider === 'local' && !password) {
      setError(t("Nhập mật khẩu hiện tại để đổi email."))
      return
    }

    setBusy(true)
    setError('')
    setSent(false)
    setDevLink(null)
    try {
      const result = await requestEmailChange(
        email.trim(),
        user.provider === 'local' ? password : undefined,
      )
      if (result.status === 'unchanged') {
        setError(t("Email mới cần khác email hiện tại."))
        return
      }
      setSent(true)
      setDevLink(result.dev_link)
      setPassword('')
    } catch (caught) {
      setError(accountErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dash-panel">
      <header className="dash-panel-header">
        <h2>Email</h2>
        <span className="dash-panel-note">{user?.email}</span>
      </header>

      <form className="dash-form" onSubmit={(event) => void submit(event)} noValidate>
        <label className="dash-field">
          <span>{t("Email mới")}</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              setError('')
              setSent(false)
            }}
            placeholder="email-moi@example.com"
          />
        </label>

        {user?.provider === 'local' && (
          <label className="dash-field">
            <span>{t("Mật khẩu hiện tại")}</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => {
                setPassword(event.target.value)
                setError('')
                setSent(false)
              }}
            />
          </label>
        )}

        {error && <p className="dash-feedback dash-feedback--error">{error}</p>}
        {sent && !devLink && (
          <p className="dash-feedback dash-feedback--ok">
            {t("Đã gửi link xác nhận tới")} <strong>{email.trim()}</strong>.
          </p>
        )}
        {devLink && (
          <p className="dash-feedback dash-feedback--ok">
            {t("Chế độ dev:")} <a href={devLink}>{t("mở link xác nhận")}</a>.
          </p>
        )}

        <div className="dash-form-actions">
          <button className="dash-cta" type="submit" disabled={busy}>
            {busy ? t("Đang gửi…") : t("Đổi email")}
          </button>
        </div>
      </form>
    </section>
  )
}

function PasswordCard() {
  const { user, changePassword } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  // OAuth accounts have no password to change.
  if (user && user.provider !== 'local') return null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return

    const problem = validatePasswordChange(current, next, confirm)
    if (problem) {
      setError(problem)
      setSaved(false)
      return
    }

    setBusy(true)
    setError('')
    setSaved(false)
    try {
      await changePassword(current, next)
      setCurrent('')
      setNext('')
      setConfirm('')
      setSaved(true)
    } catch (caught) {
      setError(accountErrorMessage(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="dash-panel">
      <header className="dash-panel-header">
        <h2>{t("Mật khẩu")}</h2>
      </header>

      <form className="dash-form" onSubmit={(event) => void submit(event)}>
        <label className="dash-field">
          <span>{t("Mật khẩu hiện tại")}</span>
          <input
            type="password"
            value={current}
            autoComplete="current-password"
            onChange={(event) => setCurrent(event.target.value)}
          />
        </label>
        <label className="dash-field">
          <span>{t("Mật khẩu mới")}</span>
          <input
            type="password"
            value={next}
            autoComplete="new-password"
            onChange={(event) => setNext(event.target.value)}
          />
        </label>
        <label className="dash-field">
          <span>{t("Nhập lại mật khẩu mới")}</span>
          <input
            type="password"
            value={confirm}
            autoComplete="new-password"
            onChange={(event) => setConfirm(event.target.value)}
          />
        </label>

        {error && <p className="dash-feedback dash-feedback--error">{error}</p>}
        {saved && <p className="dash-feedback dash-feedback--ok">{t("Đã đổi mật khẩu.")}</p>}

        <div className="dash-form-actions">
          <button className="dash-cta" type="submit" disabled={busy}>
            {busy ? t("Đang đổi…") : t("Đổi mật khẩu")}
          </button>
        </div>
      </form>
    </section>
  )
}

export default Dashboard
