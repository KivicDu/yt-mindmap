/**
 * Light/dark theme.
 *
 * The choice is stored as "light" | "dark". Light is the default so the
 * interface stays comfortable for study regardless of the OS appearance.
 * index.html applies the resolved theme before first paint; this provider keeps
 * React state and the DOM in sync afterwards.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

export type ThemeChoice = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'
export type PaletteChoice = 'sage' | 'slate' | 'terracotta'

const STORAGE_KEY = 'ytmm:theme'
const PALETTE_STORAGE_KEY = 'ytmm:palette'
const THEME_META_COLORS: Record<PaletteChoice, { light: string; dark: string }> = {
  sage: { light: '#faf9f6', dark: '#16150f' },
  slate: { light: '#f5f7f8', dark: '#151a20' },
  terracotta: { light: '#faf7f2', dark: '#1c1714' },
}

interface ThemeContextValue {
  choice: ThemeChoice
  resolved: ResolvedTheme
  palette: PaletteChoice
  setChoice: (choice: ThemeChoice) => void
  setPalette: (palette: PaletteChoice) => void
  toggle: () => void
}

const ThemeContext = createContext<ThemeContextValue | null>(null)

function readStoredChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Storage can be blocked (private mode, embedded webview).
  }
  return 'light'
}

function readStoredPalette(): PaletteChoice {
  try {
    const value = localStorage.getItem(PALETTE_STORAGE_KEY)
    if (value === 'slate' || value === 'terracotta') return value
  } catch {
    // Storage can be blocked (private mode, embedded webview).
  }
  return 'sage'
}

function readSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>(readStoredChoice)
  const [palette, setPaletteState] = useState<PaletteChoice>(readStoredPalette)
  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(readSystemTheme)
  const resolved: ResolvedTheme = choice === 'system' ? systemTheme : choice
  const hasPainted = useRef(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setSystemTheme(query.matches ? 'dark' : 'light')
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolved
    root.dataset.palette = palette
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_META_COLORS[palette][resolved])

    // Fade colours only when the user switches, not on the first render.
    if (!hasPainted.current) {
      hasPainted.current = true
      return
    }

    root.classList.add('is-theme-switching')
    const timer = window.setTimeout(() => root.classList.remove('is-theme-switching'), 320)
    return () => {
      window.clearTimeout(timer)
      root.classList.remove('is-theme-switching')
    }
  }, [palette, resolved])

  const setChoice = useCallback((next: ThemeChoice) => {
    setChoiceState(next)
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Ignore storage failures; the in-memory choice still applies.
    }
  }, [])

  const setPalette = useCallback((next: PaletteChoice) => {
    setPaletteState(next)
    try {
      localStorage.setItem(PALETTE_STORAGE_KEY, next)
    } catch {
      // Ignore storage failures; the in-memory choice still applies.
    }
  }, [])

  const toggle = useCallback(() => {
    setChoice(resolved === 'dark' ? 'light' : 'dark')
  }, [resolved, setChoice])

  const value = useMemo(
    () => ({ choice, resolved, palette, setChoice, setPalette, toggle }),
    [choice, resolved, palette, setChoice, setPalette, toggle],
  )

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext)
  if (!value) throw new Error('useTheme must be used inside ThemeProvider')
  return value
}
