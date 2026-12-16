/**
 * Storage keys for the two language choices.
 *
 * They live in their own import-free module because `i18n` reads `uiLocale`,
 * and `uiLocale` writes `outputLanguage` when the site language changes; plain
 * strings keep those modules acyclic.
 */
export const UI_LANGUAGE_KEY = 'ytmm:home-language'
export const OUTPUT_LANGUAGE_KEY = 'ytmm:output-language'
