import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { sources, WHOLE_PORTAL } from '../../test/sources'
import { isTheSessionEnded, whatABareNumberSays, wordsFor } from './serverWords'
import { SLOW } from '../../test/slow'

/**
 * WHICH SENTENCE A BARE NUMBER GETS, AND THAT THERE IS ONE PLACE THAT DECIDES IT.
 *
 * <p>Owner, 02.10.2026 (PENDING stavka 376): a 400 that names no reason gets a sentence of its own
 * rather than „pokusaj ponovo za koji minut". The decision lives in `whatABareNumberSays`, and what
 * this file holds is the two halves of that: the function answers what it should, and nothing else
 * on the portal says the old sentence behind its back.
 *
 * <p><b>The floor is a question put to the parser and not a list of files.</b> „Which production
 * modules hold the string literal `server.wrong`" has a bottom: every `.ts` and `.tsx` under `src`
 * is read, and a literal is a node, so a comment that mentions the key (several do) is not
 * one. It is NOT „which screens show a bare number", which would have to follow a value through
 * code and has no bottom.
 */

/**
 * The one module that decides it, by its place under `src`.
 *
 * <p><b>There was a second one named here until 02.10.2026</b>: `admin/PendingQueue.tsx`
 * (`WhatTheServerSaid`) kept its own copy of the old sentence for the verification queue, as a boundary
 * this file named and failed on the day the copy went, because the branch that held that screen was in
 * flight. The copy went in the commit that deleted its name from here, and what the cases below say now
 * has no exception in it.
 */
const THE_ONE_PLACE = 'pages/account/serverWords.ts'

/**
 * Every production module that holds this string literal, read off the parser so a comment that
 * mentions the key is not one, by its place under `src` and spelt the one way on either platform.
 */
function holders(key: string): string[] {
  const src = join(process.cwd(), 'src')

  return sources()
    .filter(({ code }) => code.includes(key))
    .filter(({ path, code }) => {
      const file = ts.createSourceFile(
        path,
        code,
        ts.ScriptTarget.Latest,
        true,
        path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      )
      let found = false

      const visit = (node: ts.Node): void => {
        if (found) {
          return
        }

        if (
          (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) &&
          node.text === key
        ) {
          found = true

          return
        }

        ts.forEachChild(node, visit)
      }

      visit(file)

      return found
    })
    .map(({ path }) => relative(src, path).split(sep).join('/'))
    .sort()
}

describe('which sentence a bare number gets', () => {
  it('reads a 400 as a request the server cannot read, and any other number as a wait', () => {
    expect(whatABareNumberSays(400)).toBe('server.malformed')

    /* Owner, 06.12.2026: a 401 on a write is the session having ended, said in a sentence of its own. */
    expect(whatABareNumberSays(401)).toBe('server.signedOut')

    /* Every number a route of this server can answer without a reason and that `askTheServer`
       reads as `wrong`, and 403 beside them although it never does: a number that is not 400 is not
       read as one, and none but 401 is read as the session having ended. */
    for (const status of [403, 404, 409, 413, 422, 429, 500, 502, 503]) {
      expect(whatABareNumberSays(status), `${String(status)} was read as a 400`).toBe('server.wrong')
    }
  })

  it.each([
    ['sr', sr],
    ['en', en],
  ] as const)('answers keys that both stand in the %s dictionary', (locale, dictionary) => {
    for (const status of [400, 401, 500]) {
      const key = whatABareNumberSays(status)

      expect(translate(dictionary, locale, key, { status }), `${key} is missing in ${locale}`).not.toBe(
        key,
      )
    }
  })

  it('puts the number into the sentence that is about a number and into no other', () => {
    for (const dictionary of [sr, en]) {
      expect(dictionary.server.wrong).toContain('{status}')
      expect(dictionary.server.malformed).not.toContain('{status}')
    }
  })
})

describe('the sentence for a site that is locked', () => {
  it.each([
    ['sr', sr],
    ['en', en],
  ] as const)('is the same in %s whatever the screen’s own route could say', (locale, dictionary) => {
    const t = (key: string, params?: Record<string, string | number>): string =>
      translate(dictionary, locale, key, params)

    /* Owner, 22.10.2026. It was never the route that answered, so neither the refusals nor the
       numbers it gave a meaning to are consulted - the same two tables that make a 404 mean something
       on the screens of the pairs. */
    expect(wordsFor({ got: 'locked' }, {}, t)).toBe(dictionary.server.locked)
    expect(
      wordsFor({ got: 'locked' }, { locked: 'server.nothing' }, t, { 401: 'server.nothing' }),
    ).toBe(dictionary.server.locked)
  })
})

describe('whether an answer is the session having ended', () => {
  it('is a bare 401 and nothing else', () => {
    expect(isTheSessionEnded({ got: 'wrong', status: 401 })).toBe(true)

    for (const answer of [
      { got: 'wrong', status: 400 },
      { got: 'wrong', status: 403 },
      { got: 'wrong', status: 404 },
      { got: 'wrong', status: 500 },
      { got: 'rejected' },
      { got: 'locked' },
      { got: 'nothing' },
      { got: 'refused', reason: 'x' },
    ] as const) {
      expect(isTheSessionEnded(answer), JSON.stringify(answer)).toBe(false)
    }
  })

  it('gives way to a meaning the route gives its own 401', () => {
    expect(isTheSessionEnded({ got: 'wrong', status: 401 }, { 401: 'server.nothing' })).toBe(false)
    expect(isTheSessionEnded({ got: 'wrong', status: 401 }, { 404: 'server.nothing' })).toBe(true)
  })
})

describe('the one place that decides it', () => {
  it('reads the whole portal', () => {
    /* The floor under the two cases below: a sweep narrowed by accident answers with nothing, and
       „nobody else says it" is then true of a portal nobody looked at. */
    expect(sources().length).toBeGreaterThan(WHOLE_PORTAL)
  }, SLOW)

  it('is the only module that says the sentence about a number', () => {
    expect(holders('server.wrong')).toEqual([THE_ONE_PLACE])
  })

  it('is the only module that says the sentence about the portal’s own fault', () => {
    expect(holders('server.malformed')).toEqual([THE_ONE_PLACE])
  })

  it('is the only module that says the sentence about the session having ended, and the new tab is drawn in one', () => {
    /* Owner, 06.12.2026. Chosen here like every other sentence; drawn by `ServerSaid` and
       `WhatTheServerSaid` through the one component that also holds the words of the link. */
    expect(holders('server.signedOut')).toEqual([THE_ONE_PLACE])
    expect(holders('server.signedOutOpen')).toEqual(['pages/account/SignedOutWhileSaving.tsx'])
  })

  it('is the only module that says the sentence about the site being locked, and the new tab is drawn in one', () => {
    /* Owner, 22.10.2026. The sentence is chosen here like every other, and drawn by `ServerSaid` and
       `WhatTheServerSaid` through the one component that also holds the words of the link. */
    expect(holders('server.locked')).toEqual([THE_ONE_PLACE])
    expect(holders('server.lockedOpen')).toEqual(['pages/account/TheSiteIsLocked.tsx'])
  })
})
