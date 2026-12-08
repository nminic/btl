/**
 * THE WORDS THE PORTAL SAYS, READ OUT OF ITS OWN DICTIONARY (`frontend/src/i18n/sr.json`) and never typed a
 * second time here: a case asks for a sentence by the key the screen asks for, so a sentence the owner has
 * reworded is reworded for the case too, and a key that is gone stops the case with its name.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { E2E, notMeasured } from './stack.ts'

const read: unknown = JSON.parse(readFileSync(join(E2E, '..', 'frontend', 'src', 'i18n', 'sr.json'), 'utf-8'))

/** The sentence at a key such as `signIn.submit`, with every `{name}` filled from `params`. */
export function words(key: string, params: Record<string, string | number> = {}): string {
  let at: unknown = read

  for (const part of key.split('.')) {
    at = typeof at === 'object' && at !== null ? Object.entries(at).find(([name]) => name === part)?.[1] : undefined
  }

  if (typeof at !== 'string') {
    throw notMeasured(`the dictionary has no sentence at ${key}`)
  }

  return at.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole))
}

/**
 * The words of a notice the portal puts in a member's inbox, read out of the backend's own dictionary of notices
 * (`backend/src/main/resources/notices/<bundle>.properties`) by its key, such as `resultEntered.subject`. One line
 * only: a key whose value goes on to the next line is not a subject, and is refused rather than read in half.
 */
export function noticeWords(bundle: string, key: string): string {
  const file = join(E2E, '..', 'backend', 'src', 'main', 'resources', 'notices', `${bundle}.properties`)
  const line = readFileSync(file, 'utf-8')
    .split(/\r?\n/)
    .find((one) => one.startsWith(`${key}=`))
  const value = line?.slice(key.length + 1)

  if (value === undefined || value === '' || value.endsWith('\\')) {
    throw notMeasured(`notices/${bundle}.properties has no one-line sentence at ${key}`)
  }

  return value
}

/**
 * THE ONE LINE OF A NOTICE OF SEVERAL LINES that carries a value, as the backend's dictionary of notices writes it, the
 * value filled in: `resultEnteredInAFrozenSeason.body` and `{1}` give the line that names the frozen season. A key
 * with no line that holds the value, or with more than one, stops the case with its name.
 */
export function noticeLineWith(bundle: string, key: string, value: string, filled: string): string {
  const file = join(E2E, '..', 'backend', 'src', 'main', 'resources', 'notices', `${bundle}.properties`)
  const lines = readFileSync(file, 'utf-8').split(/\r?\n/)
  const first = lines.findIndex((one) => one.startsWith(`${key}=`))
  const block: string[] = []

  for (let at = first; first >= 0 && at < lines.length; at += 1) {
    const line = lines[at] ?? ''

    block.push((at === first ? line.slice(key.length + 1) : line).replace(/(\\n)?\\$/, ''))

    if (!line.endsWith('\\')) {
      break
    }
  }

  const holding = block.filter((one) => one.includes(value))

  if (holding.length !== 1 || holding[0] === undefined) {
    throw notMeasured(`notices/${bundle}.properties has ${holding.length} lines with ${value} at ${key}`)
  }

  return holding[0].replaceAll(value, filled)
}

/**
 * A sentence the dictionary holds as plural forms (`{ one, few, other }`), chosen for `count` the way the portal's own
 * `i18n/translate.ts` chooses it, by `Intl.PluralRules` of Serbian, and filled with the count. A key with no form for
 * the count stops the case with its name.
 */
export function counted(key: string, count: number): string {
  let at: unknown = read

  for (const part of key.split('.')) {
    at = typeof at === 'object' && at !== null ? Object.entries(at).find(([name]) => name === part)?.[1] : undefined
  }

  const forms: Record<string, unknown> = typeof at === 'object' && at !== null ? Object.fromEntries(Object.entries(at)) : {}
  const form = forms[new Intl.PluralRules('sr-Latn').select(count)] ?? forms.other

  if (typeof form !== 'string') {
    throw notMeasured(`the dictionary has no plural sentence at ${key} for ${count}`)
  }

  return form.replace(/\{count\}/g, String(count))
}
