import { act, configure, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import type { BirthdayShown } from '../../data/types'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { answeredWith, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { aCompetitor } from '../../test/theAnswer'
import { setupUser } from '../../test/user'
import sr from '../../i18n/sr.json'

/**
 * WHAT A MEMBER CHOOSES TO SHOW OF HIS BIRTHDAY, MEASURED ON THE GROUP THAT OFFERS THE CHOICE.
 *
 * <p>The errand and not the consequence, as `profileVisibility.test.tsx` is for the box above it: that
 * the choice leaves the browser as one field, that the group shows what the SERVER said the row holds,
 * and what each way of being told no looks like. What the profile then draws is `profile.test.tsx`'s,
 * and what the server lets out at all is `TheBirthdayIsAnsweredOnlyAsHeChoseTest`'s.
 */

/* EVERY WAIT IN THIS FILE ENDS WELL BEFORE THE CASE DOES, so a wait for something that never comes fails by
   its own sentence and not by the clock of the case (`saveWhileSaving.test.tsx`). */
configure({ asyncUtilTimeout: SLOW / 2 })

/** Neither the first row of the list nor its only one, and the first shows something else than he does. */
const ME = '000009'
const HIM = { ...aCompetitor, memberNumber: ME, firstName: 'Strahinja', lastName: 'Vukićević' }
const SOMEBODY_ELSE = {
  ...aCompetitor,
  memberNumber: '000002',
  firstName: 'Relja',
  birthdayShown: 'full',
  birthday: '1970-01-02',
}

/** What the server would let a reader see of him under each choice. */
const SHOWN: Record<BirthdayShown, string | null> = { none: null, year: '1983', full: '1983-11-24' }

const WORDS: Record<BirthdayShown, string> = { full: 'Ceo datum', year: 'Samo godina', none: 'Ništa' }

const saying = (body: unknown): Response =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

/**
 * The list, which answers him as the row stands, and then whatever a case wants said about the write.
 *
 * @param starts  what the row holds before anything is pressed
 * @param answers what a `PUT` is answered with, handed the word that was sent; a case that moves the row
 *                gives the word it now holds through `row`
 */
function theServer(
  starts: BirthdayShown,
  answers: (row: { holds: BirthdayShown }) => Response | Promise<Response>,
): { asked: Asked[]; stop: () => void } {
  clearResourceCache()

  const row = { holds: starts }

  return serverThat((path, init) => {
    if (path === '/api/competitors') {
      return saying([SOMEBODY_ELSE, { ...HIM, birthdayShown: row.holds, birthday: SHOWN[row.holds] }])
    }

    return path === '/api/me' && init?.method === 'PUT' ? answers(row) : null
  })
}

const writes = (asked: Asked[]): unknown[] =>
  asked
    .filter((one) => one.path === '/api/me' && one.init?.method === 'PUT')
    .map((one) => JSON.parse(String(one.init?.body)))

const group = async () =>
  within(
    await within(await screen.findByRole('region', { name: 'Privatnost' })).findByRole('group', {
      name: 'Datum rođenja na mom profilu',
    }),
  )

const chosen = async () =>
  (await group())
    .getAllByRole('radio')
    .filter((one) => one instanceof HTMLInputElement && one.checked)
    .map((one) => one.getAttribute('value'))

const mark = async (wanted: BirthdayShown) => {
  await setupUser().click((await group()).getByRole('radio', { name: WORDS[wanted] }))
}

const saveButton = async (): Promise<HTMLElement> =>
  (await inThePanel()).getByRole('button', { name: 'Sačuvaj' })

/** Marks a choice and presses „Sačuvaj", which is the one thing that sends it. */
const press = async (wanted: BirthdayShown) => {
  await mark(wanted)
  await setupUser().click(await saveButton())
}

const underHisName = (): string =>
  must(document.querySelector('.profile__meta'), 'the line under his name').textContent ?? ''

const inThePanel = async () => within(await screen.findByRole('region', { name: 'Privatnost' }))

describe('the choice of what a profile shows of a birthday', () => {
  afterEach(() => {
    clearResourceCache()
  })

  it.each<BirthdayShown>(['none', 'year', 'full'])(
    'offers the three in the order the owner says them and opens on what his row holds: %s',
    async (holds) => {
      const { asked, stop } = theServer(holds, () => answeredWith(500))

      try {
        renderAt('/sr/podesavanja', 'competitor', ME)

        expect((await group()).getAllByRole('radio').map((one) => one.closest('div')?.textContent)).toEqual([
          'Ceo datum',
          'Samo godina',
          'Ništa',
        ])
        expect(await chosen()).toEqual([holds])
        expect(writes(asked)).toEqual([])
      } finally {
        stop()
      }
    },
    SLOW,
  )

  it.each<[BirthdayShown, BirthdayShown]>([
    ['none', 'full'],
    ['none', 'year'],
    ['full', 'none'],
  ])(
    'goes from %s to %s as that one field, says so, and his profile draws what the server now answers',
    async (from, to) => {
      const { asked, stop } = theServer(from, (row) => {
        row.holds = to

        return saying({ birthdayShown: to, profileHidden: false, bio: null, waiting: null })
      })

      try {
        /* HIS PROFILE IS OPENED FIRST, and that is what makes the second look worth anything: the page of
           one member keeps an answer of its own (`useCompetitorsInTheReadersLanguage`), so a visit that
           had not been on it would ask for the list afresh whatever this panel did with what it held. */
        const { router } = renderAt(`/sr/takmicar/${ME}`, 'competitor', ME)

        await screen.findByRole('heading', { level: 1, name: 'Strahinja Vukićević' })
        expect(underHisName().includes('1983')).toBe(from !== 'none')

        await act(() => router.navigate('/sr/podesavanja'))
        await press(to)

        const saved = await (await inThePanel()).findByText(sr.account.saved)

        await waitFor(() => {
          expect(saved).toHaveFocus()
        })
        expect(writes(asked)).toEqual([{ birthdayShown: to }])
        expect(await chosen()).toEqual([to])

        await router.navigate(`/sr/takmicar/${ME}`)

        await screen.findByRole('heading', { level: 1, name: 'Strahinja Vukićević' })

        /* The list is asked for again as this screen opens, so what is drawn first may be the old answer. */
        await waitFor(() => {
          expect(underHisName().includes('24/11/1983'), 'the whole date').toBe(to === 'full')
        })
        await waitFor(() => {
          expect(underHisName().includes('Godina rođenja: 1983'), 'the year alone').toBe(to === 'year')
        })
        expect(underHisName().includes('1983'), 'anything of it').toBe(to !== 'none')
      } finally {
        stop()
      }
    },
    SLOW,
  )

  it('sends what the row holds where the button is pressed with nothing newly marked', async () => {
    const { asked, stop } = theServer('year', () => saying({ birthdayShown: 'year' }))

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await setupUser().click(await saveButton())

      await (await inThePanel()).findByText(sr.account.saved)
      expect(writes(asked)).toEqual([{ birthdayShown: 'year' }])
    } finally {
      stop()
    }
  }, SLOW)

  it('takes what was said of the last press away while the next one is out', async () => {
    let presses = 0
    const answers: ((one: Response) => void)[] = []
    const { asked, stop } = theServer('none', () => {
      presses += 1

      return presses === 1 ? answeredWith(500) : new Promise<Response>((resolve) => answers.push(resolve))
    })

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('year')
      expect(await (await inThePanel()).findByRole('alert')).toHaveTextContent('500')

      await setupUser().click(await saveButton())

      await waitFor(() => expect(writes(asked)).toHaveLength(2))
      expect((await inThePanel()).queryByRole('alert')).not.toBeInTheDocument()

      await act(async () => answers.forEach((answer) => answer(saying({ birthdayShown: 'year' }))))
      await (await inThePanel()).findByText(sr.account.saved)
    } finally {
      stop()
    }
  }, SLOW)

  it('sends nothing for marking, by hand or by the arrows, and sends what is marked on the button', async () => {
    const { asked, stop } = theServer('none', () => saying({ birthdayShown: 'year' }))

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      const user = setupUser()

      await mark('full')
      await mark('none')
      ;(await group()).getByRole('radio', { name: WORDS.none }).focus()
      /* The arrow that published the whole date before the button. */
      await user.keyboard('{ArrowUp}')

      expect(await chosen()).toEqual(['year'])
      expect(writes(asked)).toEqual([])

      await user.click(await saveButton())
      await (await inThePanel()).findByText(sr.account.saved)

      expect(writes(asked)).toEqual([{ birthdayShown: 'year' }])
    } finally {
      stop()
    }
  }, SLOW)

  it('sends one request for two presses before the screen has drawn the first', async () => {
    const waiting: ((answer: Response) => void)[] = []
    const { asked, stop } = theServer(
      'none',
      () =>
        new Promise<Response>((answer) => {
          waiting.push(answer)
        }),
    )

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await mark('year')

      const button = await saveButton()

      act(() => {
        button.click()
        button.click()
      })

      /* The request leaves a tick later, once the token is read; both presses have had theirs by then. */
      await waitFor(() => {
        expect(writes(asked)).not.toEqual([])
      })
      expect(writes(asked)).toEqual([{ birthdayShown: 'year' }])
      expect(button).toHaveAttribute('aria-disabled', 'true')
      /* Told off and not switched off, so it keeps the focus of whoever pressed it. */
      expect(button).toBeEnabled()

      must(waiting[0], 'the request')(saying({ birthdayShown: 'year' }))
      await (await inThePanel()).findByText(sr.account.saved)

      expect(button).toHaveAttribute('aria-disabled', 'false')
    } finally {
      stop()
    }
  }, SLOW)

  it('keeps the unsaved mark after a refusal and takes the sentence with the next mark', async () => {
    let refuses = true
    const { asked, stop } = theServer('year', () =>
      refuses ? answeredWith(500) : saying({ birthdayShown: 'full' }),
    )

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('full')
      await (await inThePanel()).findByText(/greška 500/)

      expect(await chosen()).toEqual(['full'])

      await mark('none')

      expect((await inThePanel()).queryByText(/greška 500/)).not.toBeInTheDocument()

      await mark('full')
      refuses = false
      await setupUser().click(await saveButton())
      await (await inThePanel()).findByText(sr.account.saved)

      expect(writes(asked)).toEqual([{ birthdayShown: 'full' }, { birthdayShown: 'full' }])
      expect(await chosen()).toEqual(['full'])
    } finally {
      stop()
    }
  }, SLOW)

  it('takes back „Sačuvano." with the next mark, and the mark follows the row once saved', async () => {
    const { stop } = theServer('none', () => saying({ birthdayShown: 'year' }))

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('full')
      await (await inThePanel()).findByText(sr.account.saved)

      expect(await chosen()).toEqual(['year'])

      await mark('none')

      expect((await inThePanel()).queryByText(sr.account.saved)).not.toBeInTheDocument()
      expect(await chosen()).toEqual(['none'])
    } finally {
      stop()
    }
  }, SLOW)

  it('shows what the row now holds, and not what was pressed', async () => {
    const { stop } = theServer('none', () => saying({ birthdayShown: 'year' }))

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('full')
      await (await inThePanel()).findByText(sr.account.saved)

      expect(await chosen()).toEqual(['year'])
    } finally {
      stop()
    }
  }, SLOW)

  it.each<[string, () => Response, string | RegExp]>([
    ['the server refused', () => refused('onlyAnAdministratorChangesThese'), sr.account.notYoursToChange],
    ['the server broke', () => answeredWith(500), /greška 500/],
    ['the answer names no choice', () => saying({ profileHidden: true }), /greška 200/],
    ['the answer names a choice the portal does not know', () => saying({ birthdayShown: 'month' }), /greška 200/],
    ['the answer is not a record', () => saying('full'), /greška 200/],
    ['the answer is nothing', () => saying(null), /greška 200/],
  ])('keeps the unsaved mark and says why when %s', async (_, answer, why) => {
    const { stop } = theServer('year', answer)

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('full')

      expect(await (await inThePanel()).findByText(why)).toBeVisible()
      /* The row did not move, and the mark that was not saved stays where he put it. */
      expect(await chosen()).toEqual(['full'])
      expect((await inThePanel()).queryByText(sr.account.saved)).not.toBeInTheDocument()
    } finally {
      stop()
    }
  }, SLOW)

  it('cannot be pressed again while the request is out, and takes back what it said of the last one', async () => {
    const waiting: ((answer: Response) => void)[] = []
    const { asked, stop } = theServer(
      'none',
      () =>
        new Promise<Response>((answer) => {
          waiting.push(answer)
        }),
    )

    try {
      renderAt('/sr/podesavanja', 'competitor', ME)

      await press('year')

      for (const one of (await group()).getAllByRole('radio')) {
        expect(one).toBeDisabled()
      }
      /* The box above it is another question with another answer, and stays open. */
      expect((await inThePanel()).getByRole('checkbox')).toBeEnabled()
      expect(await chosen(), 'what he marked stays while the request is out').toEqual(['year'])

      must(waiting[0], 'the first request')(saying({ birthdayShown: 'year' }))
      await (await inThePanel()).findByText(sr.account.saved)

      await press('full')

      expect((await inThePanel()).queryByText(sr.account.saved)).not.toBeInTheDocument()
      expect(writes(asked)).toEqual([{ birthdayShown: 'year' }, { birthdayShown: 'full' }])
    } finally {
      stop()
    }
  }, SLOW)
})
