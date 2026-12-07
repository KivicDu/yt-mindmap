import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { formatTime } from '../../lib/mindmapTree'
import { searchProjects, type SearchResult } from '../../lib/projects'
import './NotFound.css'

function UnlinkedBranch() {
  return (
    <svg
      className="not-found__illustration"
      viewBox="0 0 360 190"
      fill="none"
      role="img"
      aria-label="A detached node floating beside an unlinked branch"
    >
      <path
        className="not-found__branch"
        d="M66 142C105 142 122 131 143 111C164 91 169 73 188 63"
      />
      <path
        className="not-found__branch not-found__branch--faded"
        d="M65 142C49 142 38 142 25 142"
      />
      <path
        className="not-found__branch not-found__branch--detached"
        d="M216 48C237 36 254 30 277 30"
      />
      <circle className="not-found__node not-found__node--root" cx="65" cy="142" r="13" />
      <circle className="not-found__node not-found__node--branch" cx="190" cy="62" r="10" />
      <circle className="not-found__node not-found__node--lost" cx="293" cy="30" r="15" />
      <circle className="not-found__node-core" cx="293" cy="30" r="4" />
      <circle className="not-found__spark" cx="328" cy="61" r="3" />
      <circle className="not-found__spark not-found__spark--small" cx="263" cy="83" r="2" />
    </svg>
  )
}

function NotFound() {
  const { status } = useAuth()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [searched, setSearched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const search = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = query.trim()

    if (status !== 'authenticated') {
      setError('Log in to search your saved maps and topics.')
      setResults([])
      setSearched(false)
      return
    }

    if (trimmed.length < 2) {
      setError('Enter at least 2 characters to search.')
      setResults([])
      setSearched(false)
      return
    }

    setLoading(true)
    setError('')
    setSearched(false)
    try {
      const response = await searchProjects(trimmed)
      setResults(response.items)
      setSearched(true)
    } catch {
      setResults([])
      setError('Search is unavailable right now. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="not-found">
      <header className="not-found__header">
        <Link className="not-found__brand" to="/">
          <img
            className="not-found__logo"
            src="/yt-mindmap-icon.png"
            alt=""
            width={26}
            height={26}
            aria-hidden="true"
          />
          <span>yt-mindmap</span>
        </Link>
      </header>

      <section className="not-found__content" aria-labelledby="not-found-title">
        <UnlinkedBranch />
        <h1 id="not-found-title">This page isn’t on the map.</h1>
        <p className="not-found__copy">
          The branch or page you’re looking for doesn’t exist or has moved. Your saved maps and notes are safe.
        </p>

        <div className="not-found__actions">
          <Link className="not-found__primary" to="/app">Back to workspace</Link>
          <Link className="not-found__secondary" to="/">Go to homepage</Link>
        </div>

        <form className="not-found__search" onSubmit={(event) => void search(event)}>
          <label className="sr-only" htmlFor="not-found-search">Search your saved maps or topics</label>
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="8.8" cy="8.8" r="5.8" />
            <path d="m13.2 13.2 4 4" />
          </svg>
          <input
            id="not-found-search"
            type="search"
            value={query}
            placeholder="Search your maps or topics"
            onChange={(event) => {
              setQuery(event.target.value)
              setError('')
            }}
          />
          <button type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>

        {status !== 'authenticated' && (
          <p className="not-found__hint">
            <Link to="/login">Log in</Link> to search across your saved maps, notes, and lecture transcripts.
          </p>
        )}

        <div className="not-found__search-results" aria-live="polite">
          {error && <p className="not-found__message not-found__message--error" role="alert">{error}</p>}
          {searched && results.length === 0 && (
            <p className="not-found__message">No saved maps or topics matched “{query.trim()}”.</p>
          )}
          {results.length > 0 && (
            <ul>
              {results.map((project) => (
                <li key={project.id}>
                  <Link to={`/app/${project.id}`}>
                    <strong>{project.title}</strong>
                    <span>{project.match_count} matching {project.match_count === 1 ? 'moment' : 'moments'}</span>
                    {project.matches[0] && (
                      <small>
                        {project.matches[0].time === null ? '' : `${formatTime(project.matches[0].time)} · `}
                        {project.matches[0].text}
                      </small>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  )
}

export default NotFound
