import { act, configure, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DICTIONARY_LOADERS, forgetTheDictionaries, loadDictionary, LOCALES } from '../i18n/config'
import { renderAt } from '../test/render'
import { SLOW } from '../test/slow'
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

afterEach(async () => {
  vi.restoreAllMocks()
  forgetTheDictionaries()
  await Promise.all(LOCALES.map((one) => loadDictionary(one)))
})

/** A stale tab: the book of English is a piece that is gone, and the page is read again by a fake reload
 *  that says where it would read it. */
async function aStaleTab() {
  forgetTheDictionaries()
  await loadDictionary('sr')

  const vite = new EventTarget()
  const asked = vi.spyOn(DICTIONARY_LOADERS, 'en').mockImplementation(async () => {
    await new Promise((answered) => setTimeout(answered, 0))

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
})
