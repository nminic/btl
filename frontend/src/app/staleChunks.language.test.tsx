import { act, configure, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createBrowserRouter, Link, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClockProvider } from '../clock/ClockProvider'
import { DICTIONARY_LOADERS, forgetTheDictionaries, loadDictionary, LOCALES } from '../i18n/config'
import { I18nProvider } from '../i18n/I18nProvider'
import { renderAt } from '../test/render'
import { SLOW } from '../test/slow'
import { LanguageMenu } from './LanguageMenu'
import { reloadOnceWhenAPieceIsGone } from './staleChunks'

/* THE LIST OF LANGUAGES ON A TAB OPENED BEFORE A DEPLOY, through the real language control (PDL, owner,
   10.12.2026, the owner chose between offered outcomes with the coordinator's recommendation: „Meni jezika
   na staroj kartici: otvaranje menija ne osvežava ništa; tek izbor jezika učitava stranu, i to na adresi
   izabranog jezika, jednim klikom.”). Closes NIZAK 3 of PR 795: opening the list asked for the book of the
   other language, the book was a piece the deploy had replaced, and the page was read again, taking with
   it what the reader had typed into a form.

   The book of the other language is a piece that is gone, the way Vite says so (`staleChunks.ts`): the
   event, and the import failing unless somebody prevented it, in which case it answers nothing.

   THE AXES: opening the list against pressing a language; the address the page stands at (Serbian, a sign
   in form with something typed into it) against the address of the language chosen (English, the same
   screen), so a reload where the page stands cannot pass for one where the reader chose to go. */

configure({ asyncUtilTimeout: SLOW / 2 })
vi.setConfig({ testTimeout: SLOW })

const STANDING_AT = '/sr/prijava'
const CHOSEN = '/en/prijava'
/** Another screen of the same language, a reader can go on to while a book is on its way. */
const ELSEWHERE = '/sr/zaboravljena-lozinka'

afterEach(async () => {
  vi.restoreAllMocks()
  forgetTheDictionaries()
  await Promise.all(LOCALES.map((one) => loadDictionary(one)))
})

/** A gate the book of English waits behind, so a case can say when it is found missing. */
function aGate() {
  let open: () => void = () => undefined
  const gate = new Promise<void>((opened) => {
    open = opened
  })

  return {
    gate,
    open: () =>
      act(async () => {
        open()
        await new Promise((settled) => setTimeout(settled, 10))
      }),
  }
}

/** A stale tab: the book of English is a piece that is gone, and the page is read again by a fake reload
 *  that says where it would read it. The book is found missing at once, or once `gate` opens. */
async function aStaleTab(gate?: Promise<void>) {
  forgetTheDictionaries()
  await loadDictionary('sr')

  const vite = new EventTarget()
  const asked = vi.spyOn(DICTIONARY_LOADERS, 'en').mockImplementation(async () => {
    await (gate ?? new Promise((answered) => setTimeout(answered, 0)))

    const event = new Event('vite:preloadError', { cancelable: true })

    vite.dispatchEvent(event)

    if (!event.defaultPrevented) {
      throw new TypeError('Failed to fetch dynamically imported module: /assets/en-AAAA.js')
    }

    return undefined
  })
  const { router } = renderAt(STANDING_AT)
  const readAt: { url: string; idx: unknown }[] = []
  const reload = vi.fn(() => {
    readAt.push({ url: window.location.pathname, idx: Reflect.get(Object(window.history.state), 'idx') })
  })

  window.history.replaceState({ usr: null, key: 'standing', idx: 3 }, '', STANDING_AT)
  reloadOnceWhenAPieceIsGone(
    {
      addEventListener: (type, listener) => vite.addEventListener(type, listener),
      location: { reload },
      history: window.history,
      performance: { getEntriesByType: () => [{ type: 'navigate' }] },
    },
    () => router.state.navigation,
  )

  return { asked, reload, readAt, router }
}

describe('the list of languages on a tab opened before a deploy', () => {
  it('opening it reads nothing again and what was typed stays; choosing English reads the page again at the English address, with one press', async () => {
    const { asked, reload, readAt, router } = await aStaleTab()
    const user = userEvent.setup()
    const address = await screen.findByRole('textbox', { name: 'Adresa elektronske pošte' })

    await user.type(address, 'neko@primer.rs')
    await user.click(screen.getByRole('button', { name: 'Jezik, SR' }))
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    await act(async () => {
      await new Promise((settled) => setTimeout(settled, 10))
    })

    expect(reload, 'opening the list read the page again').not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Adresa elektronske pošte' })).toHaveValue('neko@primer.rs')

    await user.click(screen.getByRole('option', { name: 'English' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))

    expect(readAt, 'the page was not read again at the address of the language chosen').toEqual([{ url: CHOSEN, idx: 4 }])
    expect(asked).toHaveBeenCalledTimes(2)
    expect(router.state.location.pathname, 'the screen moved before the reload').toBe(STANDING_AT)
  })

  /* Review of PR 910, low 3: the menu's own question „is he still where he pressed" has a witness through the
     whole control, and not only in `staleChunks.test.ts`, where the answer is handed in. */
  it('choosing English and then going to another screen before the book is found missing reads nothing again', async () => {
    const english = aGate()
    const { asked, reload, readAt, router } = await aStaleTab(english.gate)
    const user = userEvent.setup()

    await screen.findByRole('textbox', { name: 'Adresa elektronske pošte' })
    await user.click(screen.getByRole('button', { name: 'Jezik, SR' }))
    await user.click(screen.getByRole('option', { name: 'English' }))
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    await act(async () => {
      await router.navigate(ELSEWHERE)
    })
    await waitFor(() => expect(router.state.location.pathname).toBe(ELSEWHERE))
    await english.open()

    expect(readAt, 'the reader who went on was taken back to the language he had pressed').toEqual([])
    expect(reload).not.toHaveBeenCalled()
    expect(router.state.location.pathname).toBe(ELSEWHERE)
  })

  /* Review of PR 910, low 1: the list's look ahead and the reader's own wait are the same request
     (`i18n/config.ts`), so a reader who reaches English while the list is looking ahead at it waits for the
     very piece the look ahead does, with nothing drawn until it comes (`app/LocaleLayout.tsx`). */
  it('a reader who reaches English while the list looks ahead at its book has the page read again, not left empty', async () => {
    const english = aGate()
    const { asked, reload, router } = await aStaleTab(english.gate)
    const user = userEvent.setup()

    await screen.findByRole('textbox', { name: 'Adresa elektronske pošte' })
    await user.click(screen.getByRole('button', { name: 'Jezik, SR' }))
    await waitFor(() => expect(asked).toHaveBeenCalledTimes(1))
    await act(async () => {
      await router.navigate(CHOSEN)
    })

    expect(screen.queryByRole('textbox'), 'the page of English was drawn before its book').toBeNull()

    await english.open()

    expect(reload, 'the page was left empty for good').toHaveBeenCalledTimes(1)
    expect(asked, 'the reader asked for the book a second time').toHaveBeenCalledTimes(1)
  })
})

/* Review of PR 910, low 2: a link whose piece is gone, pressed FIRST, and English chosen before the reload
   lands. The router stays under way to the link until the page is replaced, so only the press on the
   language knows it came later. Through the real browser router and the real control, since what the
   control hands `staleChunks` about the navigation it overtook is the joint this holds. */
describe('a language chosen after a link whose piece is gone', () => {
  let routers: { dispose: () => void }[] = []

  afterEach(() => {
    for (const one of routers) {
      one.dispose()
    }

    routers = []
  })

  it('reads the page again at the language, the later press, in the place the link wrote', async () => {
    forgetTheDictionaries()
    await loadDictionary('sr')

    const english = aGate()
    const vite = new EventTarget()
    const gone = async () => {
      await new Promise((answered) => setTimeout(answered, 0))

      const event = new Event('vite:preloadError', { cancelable: true })

      vite.dispatchEvent(event)

      if (!event.defaultPrevented) {
        throw new TypeError('Failed to fetch dynamically imported module: /assets/Teams-AAAA.js')
      }

      return new Promise<never>(() => undefined)
    }

    vi.spyOn(DICTIONARY_LOADERS, 'en').mockImplementation(async () => {
      await english.gate
      await gone()

      return undefined
    })
    window.history.replaceState({ usr: null, key: 'standing', idx: 3 }, '', '/sr')

    const router = createBrowserRouter([
      {
        path: '/sr',
        element: (
          <ClockProvider>
            <I18nProvider locale="sr">
              <LanguageMenu restOfPath="" onRefused={() => undefined} />
              <Link to="/sr/timovi">Timovi</Link>
            </I18nProvider>
          </ClockProvider>
        ),
      },
      { path: '/sr/timovi', lazy: gone },
    ])

    routers.push(router)

    const readAt: { url: string; idx: unknown }[] = []
    const reload = vi.fn(() => {
      readAt.push({ url: window.location.pathname, idx: Reflect.get(Object(window.history.state), 'idx') })
    })

    reloadOnceWhenAPieceIsGone(
      {
        addEventListener: (type, listener) => vite.addEventListener(type, listener),
        location: { reload },
        history: window.history,
        performance: { getEntriesByType: () => [{ type: 'navigate' }] },
      },
      () => router.state.navigation,
    )
    render(<RouterProvider router={router} />)

    const user = userEvent.setup()

    await user.click(await screen.findByRole('link', { name: 'Timovi' }))
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
    await user.click(screen.getByRole('button', { name: 'Jezik, SR' }))
    await user.click(screen.getByRole('option', { name: 'English' }))
    await english.open()

    expect(reload).toHaveBeenCalledTimes(2)
    expect(readAt, 'the earlier press decided where the page is read again').toEqual([
      { url: '/sr/timovi', idx: 4 },
      { url: '/en/', idx: 4 },
    ])
  })
})
