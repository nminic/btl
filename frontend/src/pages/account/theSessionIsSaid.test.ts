import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { SLOW } from '../../test/slow'
import { sources, WHOLE_PORTAL } from '../../test/sources'

/**
 * EVERY PLACE THAT TELLS THE LOCK APART FROM OTHER ANSWERS TELLS THE SESSION ENDING APART TOO.
 *
 * <p>Owner, 06.12.2026 (`btl-produkt/PDL.md`, „Kad sesija istekne usred upisa"): a bare 401 on a write is
 * said as „you were signed out in the meantime", with the way to sign in again in a new tab, and „leave it
 * as it is" was offered and not chosen. `ServerSaid` and `WhatTheServerSaid` say it for nearly every
 * screen. This file exists because two places that do not go through them missed it in the first round of
 * review of PR 886, and both missed it for the same reason: the lock has a floor over the whole portal
 * (`theLockIsSaid.test.ts`) and the session ending had none.
 * <ul>
 * <li>`LeagueRaceModeration.tsx` draws its own sentences, and a 401 fell to „Osveži stranu pa pokušaj
 * ponovo" (`admin.leagueRefused.unknown`).</li>
 * <li>`AdminEvents.tsx` and `EventRaces.tsx` draw the races of an event as a list, and a 401 had the
 * sentence and no link, while the lock had both.</li>
 * </ul>
 *
 * <p><b>TWO QUESTIONS, BOTH ASKED OF THE SYNTAX AND OF THE COMPILER'S RESOLUTION, AND NEITHER OF A LIST
 * WRITTEN HERE.</b> A list of the screens would be a second home for a fact the code already states.
 * <ol>
 * <li>A file that tells the lock apart, by comparing the `got` of an answer with `'locked'`, also names
 * `isTheSessionEnded`, as an import or as its declaration. A screen that decides on the lock has looked at
 * the answer, and the same look is where a 401 is told from a 500.</li>
 * <li>A file that imports the component that draws the way to a new tab for the lock
 * (`TheSiteIsLocked.tsx`) also imports the one that draws it for the session (`SignedOutWhileSaving.tsx`).
 * Resolved the way the bundler resolves, so `'./TheSiteIsLocked.tsx'` and `'../account/TheSiteIsLocked'`
 * are one file.</li>
 * </ol>
 *
 * <p><b>WHAT THIS DOES NOT SEE</b>, written down so that nobody reads it as more: that the name is
 * USED (an import nobody calls satisfies both; what proves the behaviour is a case on the screen, and
 * `signedOutWhileSaving.test.tsx`, `leagueRaceModeration.test.tsx` and `racesWait.test.tsx` hold it); and a
 * screen that draws its own sentence for a bare number without ever naming the lock, which is the
 * boundary of `theLockIsSaid.test.ts` as well. There is no exception list: the lock and the session
 * ending are the same kind of answer, and a screen with a reason to say one and not the other would
 * need a row here with that reason, and has none today.
 */

const SRC = join(process.cwd(), 'src')
const named = (path: string) => relative(SRC, path).split(sep).join('/')

const THE_LOCK_LINK = 'pages/account/TheSiteIsLocked.tsx'
const THE_SESSION_LINK = 'pages/account/SignedOutWhileSaving.tsx'
const THE_DECISION = 'isTheSessionEnded'

function optionsOfTheProject(): ts.CompilerOptions {
  const configPath = join(process.cwd(), 'tsconfig.app.json')
  const config = ts.readConfigFile(configPath, ts.sys.readFile)

  return ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd()).options
}

/** What `code` imports, as files under `src`: `import`, `export … from`, `import(…)` and `require(…)`. */
function importedBy(file: string, code: string, options: ts.CompilerOptions): string[] {
  return ts
    .preProcessFile(code, true, true)
    .importedFiles.map((one) => ts.resolveModuleName(one.fileName, join(SRC, file), options, ts.sys))
    .flatMap((one) => (one.resolvedModule === undefined ? [] : [named(one.resolvedModule.resolvedFileName)]))
}

/** Whether `code` compares the `got` of something with the word `locked`, in either order and with either
 *  equality operator, or has it as a `case` of a switch over a `got`. */
function tellsTheLockApart(code: string): boolean {
  const source = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let found = false

  const isGot = (node: ts.Node): boolean => ts.isPropertyAccessExpression(node) && node.name.text === 'got'
  const isLocked = (node: ts.Node): boolean => ts.isStringLiteralLike(node) && node.text === 'locked'

  const visit = (node: ts.Node): void => {
    if (
      ts.isBinaryExpression(node) &&
      [
        ts.SyntaxKind.EqualsEqualsEqualsToken,
        ts.SyntaxKind.EqualsEqualsToken,
        ts.SyntaxKind.ExclamationEqualsEqualsToken,
        ts.SyntaxKind.ExclamationEqualsToken,
      ].includes(node.operatorToken.kind) &&
      ((isGot(node.left) && isLocked(node.right)) || (isLocked(node.left) && isGot(node.right)))
    ) {
      found = true
    }

    if (
      ts.isCaseClause(node) &&
      isLocked(node.expression) &&
      ts.isSwitchStatement(node.parent.parent) &&
      isGot(node.parent.parent.expression)
    ) {
      found = true
    }

    ts.forEachChild(node, visit)
  }

  visit(source)

  return found
}

/** Whether the NAME of the decision stands in `code` as an identifier: an import, a declaration or a call,
 *  and never a comment or a string. */
function namesTheDecision(code: string): boolean {
  const source = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let found = false

  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && node.text === THE_DECISION) {
      found = true
    }

    ts.forEachChild(node, visit)
  }

  visit(source)

  return found
}

describe('the session ending, said wherever the lock is told apart', () => {
  it('reads the whole portal', () => {
    expect(sources().length).toBeGreaterThan(WHOLE_PORTAL)
  }, SLOW)

  it('is decided by every file that tells the lock apart', () => {
    const tellers = sources().filter(({ code }) => tellsTheLockApart(code))

    /* The floor under the case below: a walk that finds nobody makes „everybody names it" true of an
       empty set. The files today are `ServerSaid`, `WhatTheServerSaid`, `serverWords`,
       `LeagueRaceModeration` and `AdminEvents`. */
    expect(tellers.length).toBeGreaterThanOrEqual(5)
    expect(
      tellers.filter(({ code }) => !namesTheDecision(code)).map(({ path }) => named(path)),
      'a file tells the lock apart from other answers and does not name isTheSessionEnded: a 401 reaches it as a bare number',
    ).toEqual([])
  }, SLOW)

  it('draws the way to sign in again wherever it draws the way past the lock', () => {
    const options = optionsOfTheProject()
    const drawers = sources().filter(({ path, code }) => importedBy(named(path), code, options).includes(THE_LOCK_LINK))

    expect(drawers.length).toBeGreaterThanOrEqual(4)
    expect(
      drawers
        .filter(({ path, code }) => !importedBy(named(path), code, options).includes(THE_SESSION_LINK))
        .map(({ path }) => named(path)),
      'a file draws the new tab for the lock and does not draw the one for the session ending',
    ).toEqual([])
  }, SLOW)
})

describe('the walks, asked of code written for them', () => {
  it.each([
    ["answer.got === 'locked'", true],
    ["'locked' === answer.got", true],
    ["answer.got !== 'locked'", true],
    ["switch (a.got) { case 'locked': return 1 }", true],
    ["answer.got === 'wrong'", false],
    ["const note = 'locked'", false],
    ["x.state === 'locked'", false],
    ["// answer.got === 'locked'", false],
  ])('%s is told apart: %s', (code, expected) => {
    expect(tellsTheLockApart(code)).toBe(expected)
  })

  it.each([
    ["import { isTheSessionEnded } from './serverWords'", true],
    ['export function isTheSessionEnded() {}', true],
    ['isTheSessionEnded(answer)', true],
    ['// isTheSessionEnded(answer)', false],
    ["const x = 'isTheSessionEnded'", false],
    ['isTheSessionEndedToo(answer)', false],
  ])('%s names the decision: %s', (code, expected) => {
    expect(namesTheDecision(code)).toBe(expected)
  })
})
