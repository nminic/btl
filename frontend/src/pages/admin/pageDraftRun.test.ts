import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aStorm, HAPPENS, typedInto, type Hand, type Tally } from '../../test/pageDraftStorm'
import type { Draft, Box } from './pageAnswers'
import { runTheDraft } from './pageDraftRun'

/** How many storms the module goes through on every pass, and how long each of them is. */
const STORMS = 1500
const STEPS = 45

/** The writer over the module alone: every section and both languages in sight at once. */
function overTheRun(slug: string, begins: Draft, inVersion: (number: number) => readonly Box[]): Promise<Hand> {
  const run = runTheDraft(slug, begins)
  const leave = run.open()
  const wait = async (ms: number) => void (await vi.advanceTimersByTimeAsync(ms))
  let step: 'writing' | 'looking' = 'writing'
  let busy = false
  const writes = () => step === 'writing' && !busy
  const sectionOf = (key: string) => run.now().words.boxes.find((one) => one.key === key)
  const asking = (key: string) => run.now().proposing[key]?.asking != null
  const does = (may: boolean, what: () => void): boolean => {
    if (may) {
      what()
    }

    return may
  }

  return Promise.resolve({
    see: () => {
      const { words, saving } = run.now()

      return {
        words: words.boxes.flatMap(({ key, sr, en }) => [
          { key, language: 'sr' as const, ...sr },
          { key, language: 'en' as const, ...en },
        ]),
        title: null,
        toReview: Object.fromEntries(words.boxes.map((one) => [one.key, !one.englishReviewed])),
        saved: saving.at === 'saved',
        moved: saving.at === 'moved' && saving.by !== undefined,
      }
    },
    open: writes,
    turn: () => does(writes(), run.goesOn),
    type: (key, language, field, row, token) => {
      const was = sectionOf(key)?.[language][field]

      return does(writes() && was !== undefined && !(language === 'en' && asking(key)), () =>
        run.does({ what: 'typed', key, language, words: { [field]: typedInto(String(was), row, token) } }),
      )
    },
    title: (language, token) =>
      does(writes(), () => run.does({ what: 'titled', language, title: `${run.now().words.title[language]}${token}` })),
    add: () => does(writes(), () => run.does({ what: 'added', key: crypto.randomUUID(), level: 'section', place: run.now().words.boxes.length })),
    remove: (key) => does(writes(), () => run.does({ what: 'removed', key })),
    move: (key) => {
      const at = run.now().words.boxes.findIndex((one) => one.key === key)

      return does(writes() && at > 0, () => run.does({ what: 'movedTo', key, place: at - 1 }))
    },
    takeBack: (key) => {
      const { basedOn } = run.now().draft
      const box = inVersion(basedOn).find((one) => one.key === key)

      return box !== undefined && does(writes() && sectionOf(key) !== undefined, () => run.does({ what: 'takenBack', key, box })) ? basedOn : null
    },
    ask: (key) =>
      does(writes() && sectionOf(key) !== undefined && !asking(key), () => {
        run.goesOn()
        void run.propose(key)
      }),
    read: (key) => does(writes() && sectionOf(key) !== undefined && !asking(key), () => run.does({ what: 'reviewed', key })),
    keepOld: (key) => {
      const taken = run.now().proposing[key]?.taken

      return writes() && taken != null && !asking(key) && does(true, () => run.does({ what: 'keptTheOld', key, old: taken.old }))
    },
    look: () =>
      does(writes(), () => {
        busy = true
        run.goesOn()
        run.look()
        void run.flush().then((said) => {
          busy = false
          step = said === null ? 'writing' : 'looking'
        })
      }),
    back: () =>
      does(step === 'looking' && !busy, () => {
        step = 'writing'
      }),
    compare: () => {
      const { basedOn, latest } = run.now().draft

      return does(step === 'looking' && !busy && basedOn < latest, () => {
        busy = true
        void run.compareWithTheLatest().then((said) => {
          busy = false
          step = said === null ? 'writing' : 'looking'
        })
      })
        ? latest
        : null
    },
    overwrite: () => does(writes(), () => run.overwrite()),
    load: () => {
      const { saving } = run.now()

      return writes() && saving.at === 'moved' && saving.reading === undefined && does(true, () => void run.load(saving.by))
    },
    close: async (withoutSaving) => {
      if (!writes()) {
        return null
      }

      run.goesOn()

      let gone: boolean | undefined
      busy = true
      /* In the breath the answer comes in, as the window does it: nothing comes between the two. */
      void run.flush().then((said) => {
        busy = false
        gone = said !== null || withoutSaving

        if (said === null && withoutSaving) {
          run.abandon()
        }

        if (gone) {
          leave()
        }
      })

      while (gone === undefined) {
        await wait(100)
      }

      return gone
    },
    wait,
    end: async () => {
      leave()
      await wait(20_000)
    },
  })
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

describe('any order of what can happen while a page is written', () => {
  it('keeps every letter, writes over nobody unasked, calls no English read that nobody read, and says „saved” only of what is', async () => {
    const wrong: string[] = []
    const tally: Tally = {}

    for (let seed = 1; seed <= STORMS && wrong.length === 0; seed += 1) {
      const said = await aStorm(seed, STEPS, overTheRun, tally)

      if (said !== null) {
        wrong.push(`storm ${String(seed)}: ${said}`)
      }
    }

    expect(wrong).toEqual([])
    expect(HAPPENS.filter((one) => (tally[one] ?? 0) < 50)).toEqual([])
  }, 60_000)
})
