import { configure, getConfig, screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { must } from '../../test/at'
import { renderAt } from '../../test/render'
import { refused, serverThat, type Asked } from '../../test/serverAnswers'
import { SLOW } from '../../test/slow'
import { setupUser } from '../../test/user'
import { RIGHT_GROUPS, RIGHTS } from './rights'

/**
 * THE SCREEN OF THE MODERATORS AFTER THE APPROVED DRAFT `06-moderatori` (owner, 28.11.2026, „Ekrani su odobreni i
 * gradnja kreće"): the bar with what a box does and „Nov moderator", the list in two shapes, and the boxes of one
 * moderator in his own row below 1000px (PDL, 30.07.2026: „Na telefonu matrica ne staje, pa se tamo prikazuje po
 * moderator jedan blok sa kućicama jednu ispod druge"). jsdom lays nothing out, so which shape is drawn at which
 * width is asked of Chrome (`geometry/moderatorsList.geometry.ts`); what is asked here is what the markup says and
 * does.
 *
 * **The axes, and where each state of each stands in the sample** (`test/mock/moderators.json`, four moderators):
 * a moderator with every right (Jelena, first), with one (Nenad), with none (Milena, third) and with three from both
 * groups (Aleksandra, last, and the one with the long surname). The row opened is never the first one served, so a
 * screen that opened the first row whatever was pressed fails here; and a second row is always there to stay closed.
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

async function matrix() {
  return within(await screen.findByRole('table', { name: t('rights.title') }))
}

/** The row of the list that carries a surname in its own cell. */
async function rowOf(surname: string): Promise<HTMLTableRowElement> {
  const cell = (await list()).getByRole('cell', { name: surname })

  return must(cell.closest('tr'), `the row of ${surname}`)
}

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
    /* The heading over the matrix is the matrix's, and the sentence about the superadmin is said once. */
    expect(screen.getByRole('heading', { level: 2, name: t('rights.title') })).toBeVisible()
    expect(screen.getAllByText(t('rights.superadminNote'))).toHaveLength(1)
  })

  it('draws a line under each name with the number of rights and the address, beside the cells of the table', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    const row = within(await rowOf('Šarić'))

    /* The line a telephone reads, and the cells a wide screen reads: the same number and the same address. */
    expect(row.getByText(t('rights.none'), { selector: 'b' })).toBeVisible()
    expect(row.getByRole('cell', { name: t('rights.none') })).toBeVisible()
    expect(row.getByRole('cell', { name: 'milena.saric@primer.rs' })).toHaveAttribute('title', 'milena.saric@primer.rs')
    expect(must(row.getByText(t('rights.none'), { selector: 'b' }).parentElement, 'the line').textContent).toBe(
      `${t('rights.none')} · milena.saric@primer.rs`,
    )

    /* And the whole name in the first cell, the given name and the surname after it. */
    const first = must(row.getAllByRole('cell')[0], 'the first cell')

    expect(first.textContent).toMatch(/^Milena Šarić/)

    /* Every row's line is its own: each count and each address differ, so a line read off another row or off a
       fixed word does not pass. */
    const served = [
      ['Radulović', 'Jelena Radulović', t('rights.granted', { count: 12 }), 'jelena.radulovic@primer.rs'],
      ['Vujačić', 'Nenad Vujačić', t('rights.granted', { count: 1 }), 'nenad.vujacic@primer.me'],
      ['Milovanović-Stefanović', 'Aleksandra Milovanović-Stefanović', t('rights.granted', { count: 3 }), 'aleksandra.milovanovic@primer.ba'],
    ] as const

    for (const [surname, whole, count, address] of served) {
      const each = within(await rowOf(surname))
      const line = must(each.getByText(count, { selector: 'b' }).parentElement, 'the line')

      expect(line.textContent).toBe(`${count} · ${address}`)
      expect(must(each.getAllByRole('cell')[0], 'the first cell').textContent).toBe(`${whole}${count} · ${address}`)
    }
  })

  it('keeps every row closed until its arrow is pressed, with no box in the list', async () => {
    clearResourceCache()
    renderAt(AT, 'superadmin')

    const rows = (await list()).getAllByRole('row').slice(1)

    expect(rows).toHaveLength(4)
    expect((await list()).queryAllByRole('checkbox')).toEqual([])
    /* One box per right and moderator on the screen, the matrix's. */
    expect(screen.getAllByRole('checkbox')).toHaveLength(4 * RIGHTS.length)

    for (const row of rows) {
      const arrow = within(row).getByRole('button', { name: /^Prikaži: / })

      expect(arrow).toHaveAttribute('aria-expanded', 'false')
      /* It names what it opens, and what it names is in the page while the row is closed. */
      expect(document.getElementById(must(arrow.getAttribute('aria-controls'), 'aria-controls'))).not.toBeNull()
    }
  })

  it('opens the boxes of the row whose arrow was pressed, in two groups, each box saying whose and what', async () => {
    clearResourceCache()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    /* The last row served, with three rights from both groups. */
    const row = await rowOf('Milovanović-Stefanović')

    await user.click(within(row).getByRole('button', { name: 'Prikaži: Aleksandra Milovanović-Stefanović' }))

    const arrow = within(row).getByRole('button', { name: 'Sakrij: Aleksandra Milovanović-Stefanović' })

    expect(arrow).toHaveAttribute('aria-expanded', 'true')

    const open = within(must(document.getElementById(must(arrow.getAttribute('aria-controls'), 'controls')), 'open'))

    for (const group of RIGHT_GROUPS) {
      const set = within(open.getByRole('group', { name: t(group.legendKey) }))

      expect(set.getAllByRole('checkbox')).toHaveLength(group.rights.length)

      for (const right of group.rights) {
        const box = set.getByRole('checkbox', { name: `Aleksandra Milovanović-Stefanović, ${t(right.actionKey)}` })
        const held = ['entity:events', 'queue:profiles', 'queue:comments'].includes(right.key)

        expect(box, right.key).toHaveProperty('checked', held)
        /* The words beside the box are its name's own words, so a reader does not hear them twice. */
        expect(must(box.parentElement, 'the label').querySelector('[aria-hidden="true"]')?.textContent).toBe(
          t(right.actionKey),
        )
      }
    }

    /* The other rows stay closed and carry no box. */
    expect(within(await rowOf('Šarić')).queryAllByRole('checkbox')).toEqual([])
    expect(within(await rowOf('Radulović')).queryAllByRole('checkbox')).toEqual([])
  })

  it('puts the whole address of the moderator whose row is open over his boxes, and says it once', async () => {
    clearResourceCache()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    /* Third served, never the first: the address of the first moderator is the other source the same words could
       come from, and the one beside him (`jelena`) must not stand in for this one. */
    const row = await rowOf('Milovanović-Stefanović')
    const address = 'aleksandra.milovanovic@primer.ba'

    await user.click(within(row).getByRole('button', { name: 'Prikaži: Aleksandra Milovanović-Stefanović' }))

    const arrow = within(row).getByRole('button', { name: 'Sakrij: Aleksandra Milovanović-Stefanović' })
    const open = within(must(document.getElementById(must(arrow.getAttribute('aria-controls'), 'controls')), 'open'))
    const shown = open.getByText(address)
    const first = must(open.getAllByRole('checkbox')[0], 'a box')

    /* Over the boxes, in a box of its own that is not one of them, and whole. */
    expect(shown.textContent).toBe(address)
    expect(shown.contains(first)).toBe(false)
    expect(shown.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(open.queryByText('jelena.radulovic@primer.rs')).toBeNull()

    /* The line under the name says the count and no longer the cut address: once for a reader, not twice. */
    const line = must(within(row).getByText(t('rights.granted', { count: 3 }), { selector: 'b' }).parentElement, 'the line')

    expect(line.textContent).toBe(t('rights.granted', { count: 3 }))

    /* Closed, and in every row that is not open, there is no such paragraph and the line keeps its address. */
    expect(within(await rowOf('Šarić')).getByText(t('rights.none'), { selector: 'b' }).parentElement?.textContent).toBe(
      `${t('rights.none')} · milena.saric@primer.rs`,
    )

    await user.click(within(row).getByRole('button', { name: 'Sakrij: Aleksandra Milovanović-Stefanović' }))

    expect(document.querySelectorAll('.moderators__address')).toHaveLength(0)
    expect(must(within(row).getByText(t('rights.granted', { count: 3 }), { selector: 'b' }).parentElement, 'the line').textContent).toBe(
      `${t('rights.granted', { count: 3 })} · ${address}`,
    )
  })

  it('keeps one row open at a time, and the open row closes on its own arrow', async () => {
    clearResourceCache()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    await user.click(within(await rowOf('Šarić')).getByRole('button', { name: 'Prikaži: Milena Šarić' }))
    expect(within(await rowOf('Šarić')).getAllByRole('checkbox')).toHaveLength(RIGHTS.length)

    await user.click(within(await rowOf('Vujačić')).getByRole('button', { name: 'Prikaži: Nenad Vujačić' }))
    expect(within(await rowOf('Vujačić')).getAllByRole('checkbox')).toHaveLength(RIGHTS.length)
    expect(within(await rowOf('Šarić')).queryAllByRole('checkbox')).toEqual([])
    expect(within(await rowOf('Šarić')).getByRole('button', { name: 'Prikaži: Milena Šarić' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )

    await user.click(within(await rowOf('Vujačić')).getByRole('button', { name: 'Sakrij: Nenad Vujačić' }))
    expect((await list()).queryAllByRole('checkbox')).toEqual([])
  })

  it('writes a box pressed in the open row as the matrix would, and both shapes draw what the server confirmed', async () => {
    const server = confirming()
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Vujačić')

    await user.click(within(row).getByRole('button', { name: 'Prikaži: Nenad Vujačić' }))

    const box = within(row).getByRole('checkbox', { name: 'Nenad Vujačić, uređivanje timova' })

    await user.click(box)
    await waitFor(() => expect(box).toBeChecked())

    /* The whole row, the right he held kept beside the one pressed, to his own address. */
    const puts = server.asked.filter((one) => one.init?.method === 'PUT')

    expect(puts.map((one) => one.path)).toEqual(['/api/moderators/2'])
    expect(JSON.parse(String(puts[0]?.init?.body))).toEqual({ rights: ['entity:teams', 'queue:results'] })

    /* The same box in the matrix, and the count in his row, read the same confirmed answer. */
    expect((await matrix()).getByRole('checkbox', { name: 'Nenad Vujačić, uređivanje timova' })).toBeChecked()
    expect(within(row).getByRole('cell', { name: t('rights.granted', { count: 2 }) })).toBeVisible()

    server.stop()
  }, SLOW)

  it('holds the boxes of the open row while their request is out, and the rows of the others stay free', async () => {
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

    const row = await rowOf('Šarić')

    await user.click(within(row).getByRole('button', { name: 'Prikaži: Milena Šarić' }))

    const teams = within(row).getByRole('checkbox', { name: 'Milena Šarić, uređivanje timova' })
    const events = within(row).getByRole('checkbox', { name: 'Milena Šarić, uređivanje događaja' })

    await user.click(teams)

    expect(teams).toBeDisabled()
    expect(events).toBeDisabled()
    expect((await matrix()).getByRole('checkbox', { name: 'Nenad Vujačić, uređivanje timova' })).not.toBeDisabled()

    settle()
    await waitFor(() => expect(teams).not.toBeDisabled())
    expect(teams).toBeChecked()

    server.stop()
  }, SLOW)

  it('says why a box pressed in the open row did not save, in that row, and nowhere in another open row', async () => {
    clearResourceCache()
    const server = serverThat((_path, init) => (init?.method === 'PUT' ? refused('aRightTheMatrixDoesNotHold') : null))
    const user = setupUser()
    renderAt(AT, 'superadmin')

    const row = await rowOf('Šarić')

    await user.click(within(row).getByRole('button', { name: 'Prikaži: Milena Šarić' }))

    const box = within(row).getByRole('checkbox', { name: 'Milena Šarić, uređivanje timova' })

    await user.click(box)

    const open = within(must(document.getElementById('moderator-3-rights'), 'the open boxes'))

    expect(await open.findByRole('alert')).toHaveTextContent('Portal ne poznaje to pravo.')
    expect(box).not.toBeChecked()

    /* A refusal of ANOTHER moderator's box, pressed in the matrix, is not said in this open row. */
    await user.click((await matrix()).getByRole('checkbox', { name: 'Nenad Vujačić, uređivanje timova' }))
    await waitFor(() => expect(open.queryByRole('alert')).toBeNull())

    server.stop()
  }, SLOW)
})
