import { EN } from './i18n.en'
import { activeUiLocale } from './uiLocale'

/**
 * Copy is written in Vietnamese at the call site and translated here. English
 * is the only other shipped UI language; selecting any other landing-page
 * locale falls back to English until that language is translated.
 *
 * A value may be a pair `[one, other]`; the form is chosen from `vars.count`.
 */
export type Translation = string | readonly [one: string, other: string]
export type TranslationVars = Record<string, string | number>


function interpolate(text: string, vars?: TranslationVars): string {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  )
}

export function t(source: string, vars?: TranslationVars): string {
  if (activeUiLocale() === 'vi') return interpolate(source, vars)
  const entry = EN[source]
  let text: string
  if (typeof entry === 'string') {
    text = entry
  } else if (entry) {
    text = Number(vars?.count) === 1 ? entry[0] : entry[1]
  } else {
    text = source
  }
  return interpolate(text, vars)
}
