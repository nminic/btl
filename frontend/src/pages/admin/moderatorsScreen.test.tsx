import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { RIGHTS } from './rights'

/**
 * THE SCREEN OF THE MODERATORS AFTER THE APPROVED DRAFT OF 26.12.2026 (owner: „Kolone jednake širine. Kreni"): the bar
 * with what a box does and „Nov moderator", one table with his seven boxes in his own row, and where it folds an arrow
 * that opens them (PDL, 30.07.2026: „Na telefonu matrica ne staje, pa se tamo prikazuje po moderator jedan blok sa
 * kućicama jednu ispod druge"). jsdom lays nothing out, so which shape is drawn at which width is asked of Chrome
 * (`geometry/moderatorsList.geometry.ts`); what is asked here is what the markup says and does.
 *
 * **The axes, and where each state of each stands in the sample** (`test/mock/moderators.json`, four moderators):
 * a moderator with every right (Jelena, first), with one (Nenad), with none (Milena, third) and with two (Aleksandra,
 * last, and the one with the long surname). The row opened is never the first one served, so a screen that opened the
 * first row whatever was pressed fails here; and a second row is always there to stay closed.
 */

/* EVERY WAIT OF THIS FILE IS GIVEN HALF OF THE TIME A CASE HAS, as `saveWhileSaving.test.tsx` does: a wait that
   never comes true then fails on its own assertion and never on the clock of the case, which reads as nothing
   measured (measured on this branch: a box that read the record instead of the confirmed answer ran every case
   that waits for it to the clock). */
configure({ asyncUtilTimeout: SLOW / 2 })

function t(key: string, params?: Record<string, string | number>): string {
  return translate(sr, 'sr', key, params)
}

const AT = '/sr/administracija/moderatori'

/** A server that confirms every tick with the set it was sent, as `ModeratorWriteApi.change` reads it back. */
function confirming(): { asked: Asked[]; stop: () => void } {
  clearResourceCache()

  return serverThat((path, init) => {
    const changed = /^\/api\/moderators\/(\d+)$/.exec(path)

    if (changed === null || init?.method !== 'PUT') {
      return null
    }

    const sent: { rights?: string[] } = typeof init.body === 'string' ? JSON.parse(init.body) : {}

    return new Response(JSON.stringify({ id: Number(changed[1]), rights: sent.rights ?? [] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })
}

async function list() {
  return within(await screen.findByRole('table', { name: t('admin.moderators') }))
}

/** The row whose heading carries the name of one moderator. */
async function rowOf(name: string): Promise<HTMLElement> {
  const heading = (await list()).getByRole('rowheader', { name: new RegExp(name) })

  return must(heading.closest('tr'), `the row of ${name}`)
}

/** The arrow of a row, under either of its two names. */
const arrowOf = (row: HTMLElement) => within(row).getByRole('button', { name: /^(Prikaži|Sakrij): / })

describe('the screen of the moderators', () => {
  it('waits half of the time a case has, so a wait that never comes true fails on its own words', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })

  it('says over the list that a box writes when it is pressed, and has no title anyone sees', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    await list()

    /* The one sentence that says a press writes, since there is no save button (the approved draft). */
    expect(screen.getByText(t('rights.savedAtOnce'))).toBeVisible()
    expect(screen.getByRole('button', { name: t('admin.form.new.moderators') })).toBeVisible()
    /* PDL, 30.07.2026: „Nijedan administrativni ekran nema vidljiv naslov ni objašnjenje iznad posla." The name of
       the screen is kept for a reader and drawn for nobody. */
    expect(screen.getByRole('heading', { level: 1, name: t('admin.moderators') })).toHaveClass('visually-hidden')
    /* One table, nothing with a heading of its own under it, and the sentence about the superadmin as the last line. */
    const table = screen.getByRole('table')
    const note = screen.getByText('Superadmin ima sva prava i ne stoji u ovoj tabeli.')

    expect(screen.queryByRole('heading', { level: 2 })).toBeNull()
    expect(table.contains(note)).toBe(false)
    expect(table.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('heads every row with the name, the address and the number of rights of that moderator', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    /* Every count and every address differ, so one read off another row or off a fixed word does not pass. */
    const said = (await list()).getAllByRole('rowheader').map((one) => [...one.children].map((line) => line.textContent))

    expect(said).toEqual([
      ['Jelena Radulović', 'jelena.radulovic@primer.rs', '7 prava'],
      ['Nenad Vujačić', 'nenad.vujacic@primer.me', '1 pravo'],
      ['Milena Šarić', 'milena.saric@primer.rs', 'Bez ijednog prava'],
      ['Aleksandra Milovanović-Stefanović', 'aleksandra.milovanovic@primer.ba', '2 prava'],
    ])
  })

  it('draws his own seven boxes in the row of each, once, named by him and the section and in the order of the heads', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Aleksandra Milovanović-Stefanović')
    const boxes = within(row).getAllByRole('checkbox')

    expect(boxes.map((box) => box.getAttribute('aria-label'))).toEqual([
      'Aleksandra Milovanović-Stefanović, Takmičari',
      'Aleksandra Milovanović-Stefanović, Događaji',
      'Aleksandra Milovanović-Stefanović, Timovi',
      'Aleksandra Milovanović-Stefanović, Lige',
      'Aleksandra Milovanović-Stefanović, Sponzori',
      'Aleksandra Milovanović-Stefanović, Strane',
      'Aleksandra Milovanović-Stefanović, Cenovnik',
    ])
    /* The two sections she holds, and they are neither the first moderator's nor the second's. */
    expect(boxes.map((box) => (box instanceof HTMLInputElement ? box.checked : null))).toEqual([true, true, false, false, false, false, false])
    expect(screen.getAllByRole('checkbox')).toHaveLength(4 * RIGHTS.length)

    /* The word beside a box is the head of its column, and the part of its name a reader has heard already. */
    const words = boxes.map((box) => must(box.closest('label'), 'the label').querySelector('[aria-hidden="true"]')?.textContent)
    const heads = (await list()).getAllByRole('columnheader').map((one) => one.textContent)

    expect(words).toEqual(heads.slice(1, -1))
  })

  it('keeps every row closed until its arrow is pressed, and each arrow names the boxes of its own row', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    const rows = (await list()).getAllByRole('row').slice(1)

    expect(rows).toHaveLength(4)

    for (const row of rows) {
      expect(arrowOf(row)).toHaveAttribute('aria-expanded', 'false')
      expect(row).not.toHaveClass('moderators__row--open')

      const named = must(arrowOf(row).getAttribute('aria-controls'), 'aria-controls').split(' ')

      expect(named.map((id) => document.getElementById(id))).toEqual(
        within(row)
          .getAllByRole('checkbox')
          .map((box) => box.closest('td')),
      )
    }
  })

  it('keeps one row open at a time, and the open row closes on its own arrow', async () => {
    clearResourceCache()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const open = async () => (await list()).getAllByRole('row').filter((row) => row.classList.contains('moderators__row--open'))
    const milena = await rowOf('Milena Šarić')
    const nenad = await rowOf('Nenad Vujačić')

    await user.click(within(milena).getByRole('button', { name: 'Prikaži: Milena Šarić' }))
    expect(await open()).toEqual([milena])
    expect(within(milena).getByRole('button', { name: 'Sakrij: Milena Šarić' })).toHaveAttribute('aria-expanded', 'true')

    await user.click(within(nenad).getByRole('button', { name: 'Prikaži: Nenad Vujačić' }))
    expect(await open()).toEqual([nenad])
    expect(within(milena).getByRole('button', { name: 'Prikaži: Milena Šarić' })).toHaveAttribute('aria-expanded', 'false')

    await user.click(within(nenad).getByRole('button', { name: 'Sakrij: Nenad Vujačić' }))
    expect(await open()).toEqual([])
  })

  it('writes the whole row a pressed box belongs to, and draws what the server confirmed', async () => {
    const server = confirming()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Nenad Vujačić')
    const box = within(row).getByRole('checkbox', { name: 'Nenad Vujačić, Timovi' })

    await user.click(box)
    await waitFor(() => expect(box).toBeChecked())

    /* The whole row, the right he held kept beside the one pressed, to his own address. */
    const puts = server.asked.filter((one) => one.init?.method === 'PUT')

    expect(puts.map((one) => one.path)).toEqual(['/api/moderators/2'])
    expect(JSON.parse(String(puts[0]?.init?.body))).toEqual({ rights: ['entity:events', 'entity:teams'] })

    /* The count under his name reads the same confirmed answer, and the box beside his in the row of another does not move. */
    expect(within(row).getByText(t('rights.granted', { count: 2 }))).toBeVisible()
    expect((await list()).getByRole('checkbox', { name: 'Milena Šarić, Timovi' })).not.toBeChecked()

    server.stop()
  }, SLOW)

  it('holds the boxes of a row while their request is out, and the rows of the others stay free', async () => {
    clearResourceCache()
    let settle = (): void => {}
    const held = new Promise<Response>((resolve) => {
      settle = () =>
        resolve(
          new Response(JSON.stringify({ id: 3, rights: ['entity:teams'] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        )
    })
    const server = serverThat((_path, init) => (init?.method === 'PUT' ? held : null))
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Milena Šarić')
    const teams = within(row).getByRole('checkbox', { name: 'Milena Šarić, Timovi' })
    const events = within(row).getByRole('checkbox', { name: 'Milena Šarić, Događaji' })

    await user.click(teams)

    expect(teams).toBeDisabled()
    expect(events).toBeDisabled()
    expect((await list()).getByRole('checkbox', { name: 'Nenad Vujačić, Timovi' })).not.toBeDisabled()

    settle()
    await waitFor(() => expect(teams).not.toBeDisabled())
    expect(teams).toBeChecked()

    server.stop()
  }, SLOW)

  it('says why a box did not save under the row it stands in, and under no other', async () => {
    clearResourceCache()
    const server = serverThat((_path, init) => (init?.method === 'PUT' ? refused('aRightTheMatrixDoesNotHold') : null))
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Milena Šarić')
    const box = within(row).getByRole('checkbox', { name: 'Milena Šarić, Timovi' })

    await user.click(box)

    const alert = await screen.findByRole('alert')

    expect(alert).toHaveTextContent('Portal ne poznaje to pravo.')
    expect(alert.closest('tr')?.previousElementSibling).toBe(row)
    expect(box).not.toBeChecked()

    /* A refusal of ANOTHER moderator's box is said under his row, and the first one goes. */
    await user.click((await list()).getByRole('checkbox', { name: 'Nenad Vujačić, Timovi' }))

    const nenad = await rowOf('Nenad Vujačić')

    await waitFor(() => expect(screen.getByRole('alert').closest('tr')?.previousElementSibling).toBe(nenad))

    server.stop()
  }, SLOW)
})
