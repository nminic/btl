/**
 * EVERY ADDRESS THE PORTAL'S ROUTER SERVES, read off `frontend/src/app/routes.ts` ITSELF, and which of them a
 * visitor opens.
 *
 * <p><b>Read, not copied.</b> The module is transpiled with the TypeScript compiler and run, so the arrays it
 * exports are the arrays the router is built from, constants such as `TABLE_ADDRESS` already resolved. Nothing
 * here follows a value through the source. The module imports two things of the frontend that need React and
 * the browser (`roles/context`, `app/navSymbol`), and the e2e job installs nothing of the frontend, so those
 * two are answered with stand-ins; `ts.preProcessFile` asks what the module imports, and a THIRD import
 * stops everything with the name of the new one, so a module that starts to need something else is a failure
 * of this reader and never a quietly shorter list.
 *
 * <p><b>The floor under the classification.</b> Which addresses a visitor opens is a list written by hand
 * below (`THE_VISITOR_OPENS`), and the rest are behind a door. Every address of the router must be in exactly
 * one of the two: an address that stands in neither is an address nobody has said anything about
 * (`addresses.test.ts`), so a screen added to the router fails there on the day it is added.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import ts from 'typescript'
import { PHONE_CALENDAR_ON } from '../../frontend/src/app/phoneCalendarSwitch.ts'
import { E2E } from './stack.ts'

const ROUTES_FILE = join(E2E, '..', 'frontend', 'src', 'app', 'routes.ts')

/** The two things `routes.ts` imports, and nothing else may be. */
const IMPORTS_STOOD_IN_FOR = ['../roles/context', './navSymbol', './phoneCalendarSwitch']

type Address = { path: string }

export type TheRouter = {
  /** Every address of `ROUTES` and of `EXTRA_ADDRESSES`, as the router writes it, the front page as the empty string. */
  all: string[]
  /** The addresses of the menu behind the account picture. */
  account: string[]
  /** What the menu behind the account picture draws for one kind of reader, as `routes.ts` itself works it out (`accountMenuFor`). */
  menuFor: (reader: string) => { path: string; labelKey: string; unfinishedLabelKey?: string }[]
}

export function readTheRouter(): TheRouter {
  const source = readFileSync(ROUTES_FILE, 'utf-8')
  const imports = ts.preProcessFile(source, true, true).importedFiles.map((one) => one.fileName)

  if (JSON.stringify([...imports].sort()) !== JSON.stringify([...IMPORTS_STOOD_IN_FOR].sort())) {
    throw new Error(
      `routes.ts imports ${JSON.stringify(imports)} and this reader stands in for ${JSON.stringify(IMPORTS_STOOD_IN_FOR)} only: ` +
        'answer the new import here, or the list of addresses is read from a module this reader no longer runs',
    )
  }

  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exported: Record<string, unknown> = {}
  const stood = (name: string): unknown => {
    if (name === '../roles/context') {
      return { isStaff: () => false }
    }

    if (name === './navSymbol') {
      return { NAV_SYMBOL: new Proxy({}, { get: (_target, key) => String(key) }) }
    }

    /* Not a stand-in: the file itself, which imports nothing, so the walks see the addresses the portal has. */
    if (name === './phoneCalendarSwitch') {
      return { PHONE_CALENDAR_ON }
    }

    throw new Error(`routes.ts asked for ${name}`)
  }

  runInNewContext(compiled, { exports: exported, require: stood, Object, Array, String, Promise })

  const addresses = (name: string): string[] => {
    const read = exported[name]

    if (!Array.isArray(read) || read.length === 0) {
      throw new Error(`routes.ts does not export ${name} as a list`)
    }

    return read.map((one: Address) => one.path)
  }

  const menu = exported.accountMenuFor

  if (typeof menu !== 'function') {
    throw new Error('routes.ts does not export accountMenuFor as a function')
  }

  return {
    all: [...addresses('ROUTES'), ...addresses('EXTRA_ADDRESSES')],
    account: addresses('ACCOUNT_ROUTES'),
    menuFor: (reader) => {
      const entries: unknown = menu(reader)

      if (!Array.isArray(entries)) {
        throw new Error('accountMenuFor did not answer a list')
      }

      return entries.map((one: { path: string; labelKey: string; unfinishedLabelKey?: string }) => ({
        path: one.path,
        labelKey: one.labelKey,
        ...(one.unfinishedLabelKey === undefined ? {} : { unfinishedLabelKey: one.unfinishedLabelKey }),
      }))
    },
  }
}

/** The record of `ranije-verzije/:slug` and of `ranije-verzije/:slug/:number`: the terms, whose Version 1 every portal has. */
export const A_VERSION: Readonly<Record<string, string>> = { ':slug': 'uslovi-koriscenja', ':number': '1' }

/**
 * THE ADDRESSES A VISITOR OPENS, and draws a screen for, with nobody signed in. By hand, and held by the
 * floor above in both directions: every one of them is an address of the router, and every address of the
 * router that is not here is behind a door by the rule below or by `THE_BEHIND_A_DOOR`.
 */
export const THE_VISITOR_OPENS = [
  '',
  'takmicari',
  'tabela',
  'top-liste',
  'lige',
  'kalendar',
  'pravilnik',
  'ranije-verzije/:slug',
  'ranije-verzije/:slug/:number',
  'politika-privatnosti',
  'uslovi-koriscenja',
  'timovi',
  'registracija',
  'registracija/:code',
  'prijava',
  'nova-lozinka',
  'potvrda-adrese',
  'potvrda-nove-adrese',
  'zaboravljena-lozinka',
  'takmicar/:memberNumber',
  'takmicar/:memberNumber/priznanja',
  'kalendar/dan/:date',
  'kalendar/:slug',
  'tim/:slug',
  'liga/:slug',
]

/** Screens outside the administration and the account menu that ask who is reading. */
export const THE_BEHIND_A_DOOR = [
  'novi-tim',
  'google-kalendar',
  /* Served only while it can be reached (`frontend/src/app/phoneCalendarSwitch.ts`). */
  ...(PHONE_CALENDAR_ON ? ['kalendar-u-telefonu'] : []),
  'rezultat/novi',
  'poruke/:id',
  'kalendar/:slug/prijava',
  'kalendar/:slug/rezultati',
  'kalendar/:slug/ocena',
  'tim/:slug/izmena',
  'takmicar/:memberNumber/podaci',
]

/** Whether an address is behind a door by a rule and not by a name: all of administration, all of the account menu. */
export function isBehindADoor(path: string, router: TheRouter): boolean {
  return path === 'administracija' || path.startsWith('administracija/') || router.account.includes(path) || THE_BEHIND_A_DOOR.includes(path)
}
