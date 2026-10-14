/**
 * genericRecursionLanguages
 * ---------------------------
 * The ONE place the Generic Recursion Visualizer knows about programming
 * languages. Nothing else in the module hard-codes a language name or ID.
 *
 * LANGUAGE IDS
 * ------------
 * The project's execution/compiler API is not part of this frontend, so no
 * language IDs exist anywhere in `src/` yet. Rather than inventing a second
 * ID system, the four IDs live in LANGUAGE_IDS below as `null`.
 *
 *   >>> Paste the backend's existing IDs into LANGUAGE_IDS — that is the
 *   >>> only edit needed. buildExecutionRequest() then sends them with the
 *   >>> code and test case.
 *
 * Until they are filled in, the visualizer traces the code locally with
 * its built-in safe interpreter (see genericRecursionInterpreter.js) and
 * the request payload simply carries `languageId: null`.
 */
export const LANGUAGE_IDS = {
  c: null,
  cpp: null,
  python: null,
  java: null,
}

export const RECURSION_LANGUAGES = [
  { key: 'c', label: 'C', family: 'clike', languageId: LANGUAGE_IDS.c },
  { key: 'cpp', label: 'C++', family: 'clike', languageId: LANGUAGE_IDS.cpp },
  { key: 'java', label: 'Java', family: 'clike', languageId: LANGUAGE_IDS.java },
  { key: 'python', label: 'Python', family: 'python', languageId: LANGUAGE_IDS.python },
]

export const DEFAULT_LANGUAGE_KEY = 'c'

export const getLanguage = (key) =>
  RECURSION_LANGUAGES.find((l) => l.key === key) || RECURSION_LANGUAGES[0]

/**
 * buildExecutionRequest
 * ----------------------
 * The exact payload shape a backend execution service needs:
 *   code + language ID + test case.
 * Today it feeds the local interpreter; when the backend is ready, send
 * this same object to it and pass the returned call/return trace to
 * buildRecursionModel() (see genericRecursionModel.js for the trace
 * contract). No other code needs to change.
 */
export function buildExecutionRequest({ code, languageKey, testCase }) {
  const lang = getLanguage(languageKey)
  return {
    code,
    language: lang.key,
    languageId: lang.languageId,
    testCase,
  }
}
