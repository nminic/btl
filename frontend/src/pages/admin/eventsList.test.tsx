import { configure, getConfig, screen, within } from '@testing-library/react'
import { clearResourceCache, loadResource } from '../../data/client'
import type { BtlEvent, Race } from '../../data/types'
import sr from '../../i18n/sr.json'
import { formatShortDate } from '../../i18n/format'
import { at, must } from '../../test/at'
import { renderAt } from '../../test/render'
import { SLOW } from '../../test/slow'
import { THE_DAY_THE_SUITE_IS_READ_AS } from '../../test/theDay'
import { setupUser } from '../../test/user'

/**
 * THE LIST OF EVENTS IN THE NEW ADMINISTRATION (owner, 28.11.2026: „Odobravam ekrane", the approved draft
 * `predlozi/admin/nacrti/05-dogadjaji.html`; O2 and O3 of the plan of administration).
 *
 * What is held here is what jsdom can answer: the bar is the search, then how many are shown, then „Novi
 * događaj" at the end of the same row (owner, 30.07.2026, PDL P21); the screen has no visible title (PDL P21,
 * 30.07.2026: „Nijedan administrativni ekran nema vidljiv naslov ni objašnjenje iznad posla."); and the line a
 * telephone reads under each name says THAT event's day in full, its town, its races and its kind in words,
 * which is what the cells beside it say on a desktop. Where each of them stands, and how tall a row is, is asked
 * of Chrome (`geometry/eventsList.geometry.ts`).
 *
 * Read on the day the suite is read as, whichever day the run is, so the list is the same forty nine events: the
 * list starts from the day it is read (`AdminEvents.tsx`), and every one of them is later than that day, so a
 * line that wrote the day of reading instead of the day of the event could not pass.
 */

/* Every wait of this file is given half the clock of a case, so a refusal ends on its assertion and never on the
   clock (`saveWhileSaving.test.tsx` says why). */
configure({ asyncUtilTimeout: SLOW / 2 })

const THE_LIST = '/sr/administracija/dogadjaji'

beforeEach(() => {
  clearResourceCache()
})

async function theTable() {
  return within(await screen.findByRole('table', { name: sr.admin.events }))
}

/** The plural of „trka" the way the dictionary has it, so the expected line is not built by the code it checks. */
function races(count: number): string {
  const tens = count % 100
  const ones = count % 10

  return ones === 1 && tens !== 11 ? `${count} trka` : ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? `${count} trke` : `${count} trka`
}

describe('the list of events in administration', () => {
  it('has the search first, then the count, then „Novi događaj" at the end of the same row', async () => {
    renderAt(THE_LIST, 'superadmin', null, undefined, THE_DAY_THE_SUITE_IS_READ_AS)
    await theTable()

    const search = screen.getByRole('searchbox', { name: sr.competitors.search })
    const count = screen.getByText(/^Prikazano: \d+$/)
    const button = screen.getByRole('button', { name: sr.admin.form.new.events })

    /* The search says what it searches in the box, and keeps its name for a reader. */
    expect(search).toHaveAttribute('placeholder', sr.admin.searchEvents)
    /* In this order, and the count and the button are one group the search is not in, so the button is at the end
       of the row of the search and not on a line of its own above it. Asked with the containment on both sides,
       because a position in the document says „follows" for a descendant too. */
    expect(search.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(count.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(count.contains(button)).toBe(false)
    expect(count.parentElement).toBe(button.parentElement)
    expect(count.parentElement?.contains(search)).toBe(false)
    /* And the bar is over the table, not under it. */
    const table = await screen.findByRole('table', { name: sr.admin.events })

    expect(button.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(button.contains(table)).toBe(false)
  })

  it('draws no visible title over the work: its one heading is for a reader only', async () => {
    renderAt(THE_LIST, 'superadmin', null, undefined, THE_DAY_THE_SUITE_IS_READ_AS)
    await theTable()

    const named = screen.getAllByRole('heading', { name: sr.admin.events })

    expect(named).toHaveLength(1)
    expect(at(named, 0).tagName).toBe('H1')
    expect(at(named, 0)).toHaveClass('visually-hidden')
  })

  it('says under every name that event’s own day in full, its town, its races and its kind in words', async () => {
    renderAt(THE_LIST, 'superadmin', null, undefined, THE_DAY_THE_SUITE_IS_READ_AS)

    const rows = (await theTable()).getAllByRole('row').slice(1)
    const events = await loadResource<BtlEvent[]>('events')
    const allRaces = await loadResource<Race[]>('races')
    const listed = events
      .filter((one) => one.date >= THE_DAY_THE_SUITE_IS_READ_AS)
      .sort((left, right) => left.date.localeCompare(right.date))

    /* Every row a different event, and the set has each kind and each count the line can say: a gathering with no
       race, an event with two, and the ordinary one. Without them a line that said one kind or one count for every
       row would pass. */
    expect(rows).toHaveLength(listed.length)
    expect(listed.length).toBeGreaterThan(10)
    expect(new Set(listed.map((one) => one.kind)).size).toBeGreaterThan(1)
    expect(listed.some((one) => one.kind === 'gathering')).toBe(true)

    const counts = new Set<number>()

    rows.forEach((row, index) => {
      const one = at(listed, index)
      const ofIt = allRaces.filter((race) => race.eventId === one.id).length
      const day = formatShortDate(one.date, 'sr')
      const kind = must(sr.event.kind[one.kind], `the word for the kind ${one.kind}`)
      const cells = within(row).getAllByRole('cell')

      counts.add(ofIt)
      /* The day of THIS event, and never the day it is read on. */
      expect(day).not.toBe(formatShortDate(THE_DAY_THE_SUITE_IS_READ_AS, 'sr'))
      /* The cell of the name holds the name, then the line under it, read as one run of words. */
      expect(at(cells, 1).textContent).toBe(`${one.name} ${day} · ${one.city} · ${races(ofIt)} · ${kind}`)
      /* And the cells a desktop draws say the same facts, each in its column. */
      expect(at(cells, 0)).toHaveTextContent(new RegExp(`^${day.replaceAll('.', '\\.')}$`))
      expect(at(cells, 2).textContent).toBe(one.city)
      expect(at(cells, 3).textContent).toBe(String(ofIt))
      expect(at(cells, 4).textContent).toBe(kind)
      /* The name whole in the title, where the compact row cuts it. */
      expect(within(at(cells, 1)).getByTitle(one.name)).toHaveTextContent(one.name)
      /* And the two buttons of the row are named by it. */
      expect(within(at(cells, 5)).getByRole('button', { name: `Otvori: ${one.name}` })).toBeInTheDocument()
      expect(within(at(cells, 5)).getByRole('button', { name: `Obriši: ${one.name}` })).toBeInTheDocument()
    })

    expect([...counts].sort()).toEqual([0, 1, 2])
  })

  it('finds an event by its town as well as by its name, and counts what it shows', async () => {
    const user = setupUser()

    renderAt(THE_LIST, 'superadmin', null, undefined, THE_DAY_THE_SUITE_IS_READ_AS)
    await theTable()

    const events = await loadResource<BtlEvent[]>('events')
    /* A town that is in no event's name, so what is found is found by the town; and one with more events than
       the list draws, so the count says how many are shown and how many were found, and the two differ. */
    const town = 'Skoplje'
    const byTown = events.filter((one) => one.city === town)

    expect(byTown.length).toBeGreaterThan(60)
    expect(events.some((one) => one.name.toLowerCase().includes(town.toLowerCase()))).toBe(false)

    await user.type(screen.getByRole('searchbox', { name: sr.competitors.search }), town)

    const rows = (await theTable()).getAllByRole('row').slice(1)

    expect(rows).toHaveLength(60)
    expect(rows.every((row) => at(within(row).getAllByRole('cell'), 2).textContent === town)).toBe(true)
    expect(
      screen.getByText(`Prikazano: 60 od ${String(byTown.length)} ukupno. Suzi pretragu da vidiš ostale.`),
    ).toBeInTheDocument()
  })
})

describe('what a case of this file may end in', () => {
  it('is an assertion and never its own clock: every wait is given less time than a case has', () => {
    expect(getConfig().asyncUtilTimeout).toBeLessThan(SLOW)
  })
})
