import { configure, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { clearResourceCache } from '../../../data/client'
import { DEFAULT_LOCALE, type Locale } from '../../../i18n/config'
import { renderWithI18n } from '../../../test/render'
import { answeredWith, serverThat } from '../../../test/serverAnswers'
import { SLOW } from '../../../test/slow'
import { setupUser } from '../../../test/user'
import { NotesBlock } from './NotesBlock'

/** THE BLOCK „POSLEDNJE BELEŠKE O ČLANOVIMA” of the panel of the administration (`GET /api/panel/notes`). */

/* Every wait is given half of the time a case has (`btl/CLAUDE.md`, section 25). */
configure({ asyncUtilTimeout: SLOW / 2 })

let stop: () => void = () => undefined

afterEach(() => stop())

function drawn(answer: () => Response, locale: Locale = DEFAULT_LOCALE) {
  clearResourceCache()
  stop = serverThat((path) => (path === '/api/panel/notes' ? answer() : null)).stop
  renderWithI18n(
    <MemoryRouter>
      <NotesBlock />
    </MemoryRouter>,
    locale,
  )
}

const NOTES = [
  { id: 9, competitorId: 105, memberNumber: '000027', firstName: 'Petar', lastName: 'Lazić', body: 'Prvi red\n<b>drugi</b> https://primer.rs', writtenOn: '2026-12-20' },
  { id: 4, competitorId: 110, memberNumber: null, firstName: 'Sara', lastName: 'Nikolić', body: 'Javiće se.', writtenOn: '2026-11-03' },
]

describe('the last notes on the panel', () => {
  it('says each whole, about whom and when, in the order they came, with the way to the competitors', async () => {
    drawn(() => Response.json({ notes: NOTES }))

    const block = screen.getByRole('region', { name: 'Poslednje beleške o članovima' })
    const lines = (await within(block).findAllByRole('listitem')).map((one) => Array.from(one.querySelectorAll('p'), (line) => line.textContent))

    expect(lines).toEqual([
      ['Petar Lazić000027', 'Prvi red\n<b>drugi</b> https://primer.rs', '20.12.2026.'],
      ['Sara Nikolić', 'Javiće se.', '03.11.2026.'],
    ])
    /* A registration without a number is a name alone, with no empty place after it: the server says null. */
    expect(Array.from(block.querySelectorAll('.panel-notes__whose'), (one) => one.childElementCount)).toEqual([2, 1])
    expect(within(block).getAllByRole('link').map((one) => one.getAttribute('href'))).toEqual([
      '/sr/administracija/takmicari?prikaz=svi',
      '/sr/administracija/takmicari?prikaz=svi',
    ])
  }, SLOW)

  it('says that there are none yet and where they are written, in the language of the reader', async () => {
    drawn(() => Response.json({ notes: [] }), 'en')

    expect(await screen.findByText('There are no notes yet. They are written on the Competitors screen, in the row of a member.')).toBeVisible()
    expect(screen.queryByRole('list')).toBeNull()
  }, SLOW)

  it('says in its own place that they cannot be read, and never that there are none', async () => {
    let first = true
    drawn(() => {
      const answer = first ? answeredWith(500) : Response.json({ notes: NOTES })

      first = false

      return answer
    })

    await setupUser().click(await screen.findByRole('button', { name: /^Pokušaj ponovo/ }))
    expect(await screen.findAllByRole('listitem')).toHaveLength(2)
  }, SLOW)
})
