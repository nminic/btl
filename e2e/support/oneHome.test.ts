/**
 * THE STATE OF A RUN HAS ONE HOME (PENDING, PR 902, medium 2: `sessionsFolder` said it was the one home of the folder of
 * the sessions, and four writers built the same path by themselves, so the teardown could remove another folder than the
 * one they wrote and no guard would see it). Every path under `.state` is a function of `support/stack.ts`, and the name
 * `.state` is written in no other source of the suite: no list of writers, the parser of TypeScript asked of every source
 * (`support/sources.ts`, whose floor is git's list). Runs in the e2e job, before the suite (`npm run guards`), and needs no
 * stack.
 */
import { strict as assert } from 'node:assert'
import { dirname, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { everySourceOfTheSuite } from './sources.ts'
import * as theHome from './stack.ts'

/** The names the bare path of the folder has had or has: a source that is not the home names none of them (PENDING, PR 909, medium 1). */
const THE_NAMES_OF_THE_PATH = ['stateFolder', 'THE_STATE']

/** The only two places of the home that may READ the bare path: the one function every path is built by, and the one that makes the folder. */
const THE_READERS_OF_THE_PATH = ['ofThisRun', 'makeTheStateFolder']

/**
 * The places where the bare path of the folder is NAMED OR HANDED OUT: in a source that is not the home, any identifier that is one of
 * its names (a writer taking the path to `join` it by itself, which the question above does not see when the name `.state` is not
 * written there); in the home, an `export` of one of them, an alias of one (`export { THE_STATE as stateRoot }`), a default export of the
 * path, and EVERY READ of `THE_STATE` outside the two readers above (PENDING, PR 915, medium 1). The home keeps the path to itself and
 * gives out only the functions of it.
 *
 * <p>THE BORDER, written and not hunted: the question is about the NAME of the path, and a value derived from it is not followed through
 * the code, and that is why this question is NOT the only one: what a function of the home RETURNS is asked of the functions themselves, by
 * calling them (the test on behaviour below, PENDING, PR 917, medium 1: three drafts of this question read the place of the name and each
 * was passed by a reader that handed the bare path out). A function that returns `dirname(imagesFile())` is found there, by what it answers.
 * This question stays for what the other cannot see: an exported function that USES `THE_STATE` itself (removes it, writes into it)
 * without ever returning it, and it is the only one that reads a source that is not run.
 *
 * <p>WHAT THE TWO TOGETHER DO NOT CLOSE (PENDING, PR 920, medium): the five functions of `NOT_CALLED` below are not called, so the
 * second question never sees what they answer, and a path under `.state` derived inside one of them is seen by this question by the
 * NAME `THE_STATE` only. A function there that builds its path from another route to the folder is in neither question.
 */
export function handsOutTheStatePath(source: string, inTheHome: boolean): string[] {
  const file = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const isExported = (node: ts.Node): boolean => ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((one) => one.kind === ts.SyntaxKind.ExportKeyword)
  const visit = (node: ts.Node): void => {
    if (inTheHome) {
      const declared = ts.isVariableStatement(node)
        ? node.declarationList.declarations.map((one) => one.name.getText(file))
        : ts.isFunctionDeclaration(node) && node.name !== undefined
          ? [node.name.text]
          : []

      if (isExported(node) && declared.some((name) => THE_NAMES_OF_THE_PATH.includes(name))) {
        found.push(node.getText(file).split('\n')[0] ?? '')
      }

      if (ts.isExportSpecifier(node) && [node.name.text, node.propertyName?.text ?? ''].some((name) => THE_NAMES_OF_THE_PATH.includes(name))) {
        found.push(node.getText(file))
      }

      if (ts.isIdentifier(node) && node.text === 'THE_STATE' && !ts.isExportSpecifier(node.parent) && !(ts.isVariableDeclaration(node.parent) && node.parent.name === node)) {
        let owner: ts.Node | undefined = node.parent

        while (owner !== undefined && !((ts.isVariableDeclaration(owner) || ts.isFunctionDeclaration(owner)) && owner.name !== undefined)) {
          owner = owner.parent
        }

        const ownerName = owner !== undefined && (ts.isVariableDeclaration(owner) || ts.isFunctionDeclaration(owner)) ? owner.name?.getText(file) : undefined

        if (ownerName === undefined || !THE_READERS_OF_THE_PATH.includes(ownerName)) {
          found.push(`THE_STATE read in ${ownerName ?? 'no function'}`)
        }
      }
    } else if (ts.isIdentifier(node) && THE_NAMES_OF_THE_PATH.includes(node.text)) {
      found.push(node.getText(file))
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return found
}

/** The one source that may name the folder, and this guard, whose probes below name it to be found. */
const THE_HOME = 'support/stack.ts'
const THIS_GUARD = 'support/oneHome.test.ts'

/** The places in a source where `.state` is written as a string, a template or a part of one, comments left aside. */
export function namesTheStateFolder(source: string): string[] {
  const file = ts.createSourceFile('probe.ts', source, ts.ScriptTarget.Latest, true)
  const found: string[] = []
  const visit = (node: ts.Node): void => {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && /(^|[\\/])\.state([\\/]|$)/.test(node.text)) {
      found.push(node.getText(file))
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return found
}

test('no source but support/stack.ts names the folder of the state of a run', () => {
  const sources = everySourceOfTheSuite()

  assert.ok(sources.some((one) => one.file === THE_HOME), `${THE_HOME} is not among the sources read`)
  assert.ok(namesTheStateFolder(sources.find((one) => one.file === THE_HOME)?.text ?? '').length > 0, `${THE_HOME} does not name the folder, so this guard asks of nothing`)

  assert.ok(sources.some((one) => one.file === THIS_GUARD), `${THIS_GUARD} is not among the sources read, so it may not be left out by name`)

  for (const { file, text } of sources.filter((one) => one.file !== THE_HOME && one.file !== THIS_GUARD)) {
    assert.deepEqual(namesTheStateFolder(text), [], `${file} builds a path under .state by itself: take it from support/stack.ts`)
  }
})

test('and the home does not hand the bare path out either: no source takes it, and the home exports only the functions of it', () => {
  const sources = everySourceOfTheSuite()
  const home = sources.find((one) => one.file === THE_HOME)?.text ?? ''

  assert.ok(home.includes('THE_STATE'), `${THE_HOME} does not hold the path, so this guard asks of nothing`)
  assert.deepEqual(handsOutTheStatePath(home, true), [], `${THE_HOME} hands the bare path of the state folder out`)

  for (const { file, text } of sources.filter((one) => one.file !== THE_HOME && one.file !== THIS_GUARD)) {
    assert.deepEqual(handsOutTheStatePath(text, false), [], `${file} takes the bare path of the state folder: use a function of support/stack.ts`)
  }
})

/** The folder of the state of a run and its parent, written here by itself and not taken from the home that is asked. */
const THE_STATE_FOLDER = resolve(dirname(fileURLToPath(import.meta.url)), '..', '.state')
const ITS_PARENT = dirname(THE_STATE_FOLDER)

/**
 * WHAT THE HOME CAN BE CALLED WITHOUT A STACK, AND WHAT IT CANNOT (PENDING, PR 917, medium 1). Every function the home exports is in one of
 * the two tables, so a function that is new is neither and fails the test below until somebody decides which. The ones that need no stack are
 * CALLED, with arguments that are empty, ordinary and odd, and what they answer is asked: it is not the folder of the state and not its parent.
 */
const CALLED_WITHOUT_A_STACK = [
  'thisRun', 'theDay', 'notMeasured', 'makeTheStateFolder', 'readState', 'stateFile', 'sessionsFolder', 'imagesFile', 'imageIdFile', 'journeyFile',
  'journeySessions', 'releaseContext', 'releaseFile', 'releaseOverride', 'releaseSessions',
]

/**
 * The ones that cannot be called without a stack, each with the reason; one that is no longer exported fails the test, so the table does not outlive the function.
 * THE BOUNDARY, written and not left to be found: these five are seen only by the NAME `THE_STATE`, by the question about the bare path at the top of this file,
 * and not by what they answer, since nothing here calls them. The derived `.state` path inside one of them is covered by that name and by no behaviour.
 */
const NOT_CALLED = new Map([
  ['compose', 'spawns `docker compose` over a project'],
  ['composeWith', 'spawns `docker compose` over a project'],
  ['published', 'asks `docker compose port` of a running project'],
  ['imageOfTheContainer', 'asks `docker inspect` of a running container'],
  ['stackIsUp', 'asks the backend and nginx of a running stack over the network'],
])

/** The exports that are not functions and the one of them that is, by its documentation, the parent: the folder of the package. */
const THE_PARENT_BY_NAME = 'E2E'

/** Every string in what a function answered or threw, however it is nested. */
function stringsOf(value: unknown, seen = new Set<unknown>()): string[] {
  if (typeof value === 'string') {
    return [value]
  }

  if (value instanceof Error) {
    return [value.message]
  }

  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return []
  }

  seen.add(value)

  return Object.values(value).flatMap((one) => stringsOf(one, seen))
}

/** Whether a string is the folder of the state or its parent, written in any way that names the same place. */
const isTheFolderOrItsParent = (text: string): boolean => text !== '' && [THE_STATE_FOLDER, ITS_PARENT].includes(resolve(text))

function whatItAnswered(call: () => unknown): unknown {
  try {
    return call()
  } catch (thrown) {
    return thrown
  }
}

/** A SAMPLE of arguments and not all of them: the empty one, every day the suite is read as (`theHome.DAYS`, so a day that arrives is asked too), and three odd ones. */
const THE_ARGUMENTS = ['', ...theHome.DAYS, 'x', '.', '..']

test('and no function of the home answers with the folder of the state or its parent: asked of what each one RETURNS, by calling it', () => {
  const was = { run: process.env.E2E_RUN, day: process.env.BTL_E2E_DAY }

  process.env.E2E_RUN = 'one-home-probe'
  process.env.BTL_E2E_DAY = '2027-03-15'

  try {
    const exported = Object.entries(theHome)
    const functions = exported.filter(([, one]) => typeof one === 'function').map(([name]) => name)

    assert.deepEqual(
      functions.filter((name) => !CALLED_WITHOUT_A_STACK.includes(name) && !NOT_CALLED.has(name)),
      [],
      'a function of the home is in neither table: say whether it can be called without a stack',
    )
    assert.deepEqual(
      [...CALLED_WITHOUT_A_STACK, ...NOT_CALLED.keys()].filter((name) => !functions.includes(name)),
      [],
      'a table names a function the home no longer exports',
    )

    const bare: string[] = []

    for (const [name, one] of exported) {
      if (typeof one === 'function' && CALLED_WITHOUT_A_STACK.includes(name)) {
        for (const argument of THE_ARGUMENTS) {
          for (const text of stringsOf(whatItAnswered(() => Reflect.apply(one, undefined, [argument, argument])))) {
            if (isTheFolderOrItsParent(text)) {
              bare.push(`${name}(${JSON.stringify(argument)}) answers ${text}`)
            }
          }
        }
      } else if (typeof one !== 'function' && name !== THE_PARENT_BY_NAME) {
        for (const text of stringsOf(one)) {
          if (isTheFolderOrItsParent(text)) {
            bare.push(`${name} is ${text}`)
          }
        }
      }
    }

    assert.deepEqual(bare, [], 'the home hands the folder of the state, or its parent, out as a value')
  } finally {
    for (const [name, value] of [['E2E_RUN', was.run], ['BTL_E2E_DAY', was.day]] as const) {
      if (value === undefined) {
        delete process.env[name]
      } else {
        process.env[name] = value
      }
    }
  }
})

test('and that question measures: a function that answers the folder, its parent, or the folder by another spelling is found, and a path under it is not', () => {
  assert.equal(isTheFolderOrItsParent(THE_STATE_FOLDER), true)
  assert.equal(isTheFolderOrItsParent(resolve(THE_STATE_FOLDER, 'x', '..')), true)
  assert.equal(isTheFolderOrItsParent(`${THE_STATE_FOLDER}/`), true)
  assert.equal(isTheFolderOrItsParent(dirname(resolve(THE_STATE_FOLDER, 'run-images.yml'))), true)
  assert.equal(isTheFolderOrItsParent(ITS_PARENT), true)
  assert.equal(isTheFolderOrItsParent(resolve(THE_STATE_FOLDER, 'run-images.yml')), false)
  assert.equal(isTheFolderOrItsParent(''), false)
  assert.deepEqual(stringsOf({ a: [THE_STATE_FOLDER], b: new Error('why') }), [THE_STATE_FOLDER, 'why'])
})

test('and that question measures: the path taken by a writer, or exported by the home, is found, and a function of the home is not', () => {
  assert.deepEqual(handsOutTheStatePath("import { stateFolder } from './stack.ts'\nconst a = join(stateFolder(), 'x')", false), ['stateFolder', 'stateFolder'])
  assert.deepEqual(handsOutTheStatePath("import { THE_STATE as at } from './stack.ts'", false), ['THE_STATE'])
  assert.deepEqual(handsOutTheStatePath('export const stateFolder = () => THE_STATE', true), ['export const stateFolder = () => THE_STATE', 'THE_STATE read in stateFolder'])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nexport const theStateDir = () => THE_STATE", true), ['THE_STATE read in theStateDir'])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nexport { THE_STATE as stateRoot }", true), ['THE_STATE as stateRoot'])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nexport default THE_STATE", true), ['THE_STATE read in no function'])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nconst ofThisRun = (name: string) => join(THE_STATE, name)", true), [])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nexport { THE_STATE }", true), ['THE_STATE'])
  assert.deepEqual(handsOutTheStatePath('export const THE_STATE = 1', true), ['export const THE_STATE = 1'])
  assert.deepEqual(handsOutTheStatePath("const THE_STATE = join(E2E, '.state')\nexport function makeTheStateFolder(): void { mkdirSync(THE_STATE) }", true), [])
  assert.deepEqual(handsOutTheStatePath("import { sessionsFolder, makeTheStateFolder } from './stack.ts'", false), [])
})

test('and the question measures: every way of writing the folder is found, and a comment or a longer name is not', () => {
  assert.deepEqual(namesTheStateFolder("join(E2E, '.state', `${thisRun()}-${day}`)"), ["'.state'"])
  assert.deepEqual(namesTheStateFolder('join(E2E, ".state")'), ['".state"'])
  assert.deepEqual(namesTheStateFolder('join(E2E, `.state/${thisRun()}`)'), ['`.state/${'])
  assert.deepEqual(namesTheStateFolder('join(E2E, `${E2E}/.state`)'), ['}/.state`'])
  assert.deepEqual(namesTheStateFolder("const at = 'e2e/.state/release-context'"), ["'e2e/.state/release-context'"])
  assert.deepEqual(namesTheStateFolder('/* the state of a run lives in `.state/<run>-<day>.json` */ const a = 1'), [])
  assert.deepEqual(namesTheStateFolder("expect(a.state).toBe('x'); const b = '.stateful'"), [])
})
