import { screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { must } from '../../test/at'
import { expectFrontPage, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { ENTITY_FORMS, MODERATORS, VISITS } from './entityForms'
import { QUEUES } from './queues'
import { RIGHTS } from './rights'

/**
 * A SERVER FOR THE ONE ADDRESS THIS FILE WRITES TO, since B106.
 *
 * <p>`PUT /api/moderators/{id}` and `POST /api/moderators` both echo back what they were
 * sent - `ModeratorWriteApi` really reads back rather than trusting the request, but what
 * this file measures is the SCREEN, which `AdminModerators.test.tsx` and
 * `moderatorWrites.test.ts` already hold the route itself to.
 */
function servingModerators() {
  return serverThat((path, init) => {
    const changed = /^\/api\/moderators\/(\d+)$/.exec(path)
    const sent: Record<string, unknown> =
      typeof init?.body === 'string' ? JSON.parse(init.body) : {}

    if (changed !== null && init?.method === 'PUT') {
      return new Response(JSON.stringify({ id: Number(changed[1]), rights: sent.rights ?? [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    if (path === '/api/moderators' && init?.method === 'POST') {
      return new Response(JSON.stringify({ id: 501, email: String(sent.email ?? '') }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      })
    }

    return null
  })
}

/* The boxes that say what each moderator may do (PDL P28a, 30.07.2026), in the one table of the screen since
 * 26.12.2026.
 *
 * Four moderators are generated with four different sets, one of them empty, so
 * every one of these questions is asked of data somebody could actually have:
 * is a box readable on its own, is a tick remembered, does a moderator with
 * nothing look deliberate, and is the superadmin kept out of a table he has no
 * business being in.
 */

const dictionary = sr

function t(key: string, params?: Record<string, string | number>): string {
  return translate(dictionary, 'sr', key, params)
}

const TABLE = t('admin.moderators')

/** The table, once it has its data. */
async function theTable() {
  return within(await screen.findByRole('table', { name: TABLE }))
}

/** The row whose heading carries the name of one moderator. */
async function rowOf(name: string) {
  const heading = (await theTable()).getByRole('rowheader', { name: new RegExp(name) })

  return within(must(heading.closest('tr'), `the row of ${name}`))
}

describe('every box in the table', () => {
  it('carries a name that says whose it is and what it does', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await theTable()

    /* A screen reader does not read the column heading and the row heading for
       you when you land on a checkbox, so a box named after its column alone is
       one of four boxes named "Događaji" and the person hearing it cannot
       tell whose it is. */
    expect(
      table.getByRole('checkbox', { name: 'Jelena Radulović, Događaji' }),
    ).toBeChecked()
    expect(
      table.getByRole('checkbox', { name: 'Nenad Vujačić, Događaji' }),
    ).toBeChecked()
    expect(
      table.getByRole('checkbox', { name: 'Milena Šarić, Takmičari' }),
    ).not.toBeChecked()
  })

  it('is named differently from every other box on the screen', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await theTable()

    /* Four moderators times seven rights, and no two of them reading the same. */
    const names = table
      .getAllByRole('checkbox')
      .map((box) => box.getAttribute('aria-label') ?? '')

    expect(names).toHaveLength(4 * RIGHTS.length)
    expect(new Set(names).size).toBe(names.length)
  })

  it('remembers being ticked, and being unticked, after the screen is left', async () => {
    /* SINCE B106 A TICK IS NOT REMEMBERED UNTIL `PUT /api/moderators/{id}` CONFIRMS IT
       (`AdminModerators.tsx`), so this needs a server, and each press is awaited before
       the next one is pressed: two presses inside one tick would both compute their next
       set off the same not-yet-confirmed row. */
    const server = servingModerators()
    const user = setupUser()
    renderAt('/sr/administracija/moderatori', 'superadmin')

    const given = 'Milena Šarić, Timovi'
    const taken = 'Jelena Radulović, Događaji'

    const givenBox = (await theTable()).getByRole('checkbox', { name: given })

    await user.click(givenBox)
    await waitFor(() => expect(givenBox).toBeChecked())

    const takenBox = (await theTable()).getByRole('checkbox', { name: taken })

    await user.click(takenBox)
    await waitFor(() => expect(takenBox).not.toBeChecked())

    /* Away and back, so what is read is the overlay this screen keeps rather than the
       state of a checkbox that never went anywhere. Unticking has to survive the trip as
       well as ticking: a right somebody arrived holding and had taken away is not the
       same as one they never had, and a store of what is switched on could not tell
       those apart.
       There is no existing row to open any more - moderators keep no route to write a
       name or an address to (`AdminModerators.tsx`'s class comment) - so the trip is
       made through the one form still behind a button on this screen: a new moderator
       opened and left again without being saved. */
    await user.click(screen.getByRole('button', { name: t('admin.form.new.moderators') }))
    await user.click(screen.getByRole('button', { name: t('admin.form.back') }))

    const back = await theTable()
    expect(back.getByRole('checkbox', { name: given })).toBeChecked()
    expect(back.getByRole('checkbox', { name: taken })).not.toBeChecked()

    server.stop()
  })
})

describe('a moderator with no right at all', () => {
  it('says so in his row instead of showing seven empty boxes', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await theTable()

    /* The state of every moderator the moment he is entered, so the row has to
       read as deliberate rather than as a row that failed to load. Said under
       his name, where the table folds and the boxes are not drawn until it is opened. */
    const row = await rowOf('Milena Šarić')
    expect(row.getByText(t('rights.none'))).toBeVisible()

    const boxes = within(
      must(table.getByRole('rowheader', { name: /Milena Šarić/ }).closest('tr'), 'tr'),
    ).getAllByRole('checkbox')

    expect(boxes).toHaveLength(RIGHTS.length)
    for (const box of boxes) {
      expect(box).not.toBeChecked()
    }
  })

  it('is counted the same way once a right is given to him', async () => {
    const server = servingModerators()
    const user = setupUser()
    renderAt('/sr/administracija/moderatori', 'superadmin')

    const box = (await theTable()).getByRole('checkbox', { name: 'Milena Šarić, Timovi' })

    await user.click(box)
    /* Not counted until the route confirms it (`AdminModerators.tsx`). */
    await waitFor(() => expect(box).toBeChecked())

    const row = await rowOf('Milena Šarić')
    expect(row.queryByText(t('rights.none'))).not.toBeInTheDocument()
    expect(row.getByText(t('rights.granted', { count: 1 }))).toBeVisible()

    server.stop()
  })
})

describe('the superadmin', () => {
  it('is not a row in the table, because he may everything always', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await theTable()

    /* He does nothing a moderator cannot; what he alone does is decide what the
       moderator may (PDL P21). A row for him would be seven boxes nobody can
       untick and a lie about where the limit is. */
    expect(table.queryByRole('rowheader', { name: /[Ss]uperadmin/ })).not.toBeInTheDocument()
    expect(table.getAllByRole('rowheader')).toHaveLength(4)
    expect(
      table.queryByRole('checkbox', { name: /[Ss]uperadmin/ }),
    ).not.toBeInTheDocument()

    // And it is said out loud beside the table, not left to be worked out.
    expect(screen.getByText(t('rights.superadminNote'))).toBeVisible()
  })
})

describe('the table, when the text is larger than it was drawn for', () => {
  it('stands in a box of its own, inside the box whose width decides whether it folds', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await screen.findByRole('table', { name: TABLE })

    /* The page never scrolls sideways (PDL P24): the box around the table is the one every table of the portal
       stands in, and the box around that one is what the sheet asks how wide it is. Where the two switch was
       measured in a browser (`geometry/moderatorsList.geometry.ts`); jsdom lays nothing out. */
    const box = must(table.parentElement, 'box around the table')

    expect(box).toHaveClass('table-scroll')
    expect(must(box.parentElement, 'box that is measured')).toHaveClass('moderators-fit')
  })
})

describe('the headings of the table', () => {
  it('are real table headers with a scope, in both directions', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await theTable()

    /* Without these a cell is a checkbox in a grid of checkboxes: the name on
       the box says what it is, and the headers are what let somebody read the
       table as a table. */
    for (const row of table.getAllByRole('rowheader')) {
      expect(row).toHaveAttribute('scope', 'row')
    }

    expect(table.getByRole('columnheader', { name: t('rights.moderator') })).toHaveAttribute(
      'scope',
      'col',
    )

    for (const right of RIGHTS) {
      expect(table.getByRole('columnheader', { name: t(right.nameKey) })).toHaveAttribute(
        'scope',
        'col',
      )
    }
  })

  it('are the moderator, the seven sections in the order of the menu, and what can be done with him', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')

    /* Owner, 26.12.2026: „potrebno da imaju ukupno 7 kolona sa pravima”. Written out, so a column added, lost or moved
       is a decision and not a side effect of the list the columns are read off. */
    expect((await theTable()).getAllByRole('columnheader').map((one) => one.textContent)).toEqual([
      'Moderator',
      'Takmičari',
      'Događaji',
      'Timovi',
      'Lige',
      'Sponzori',
      'Strane',
      'Cenovnik',
      'Opcije',
    ])
    expect(screen.getAllByRole('table')).toHaveLength(1)
  })
})

describe('the columns of the rights', () => {
  it('are the sections over the visits and the moderators in the menu, and no queue is one of them', () => {
    const above = ENTITY_FORMS.slice(0, ENTITY_FORMS.indexOf(VISITS))

    /* „Moderatori treba da imaju pune pristupe gornjim sekcijama” (owner, 26.12.2026): what stands over them in the menu
       is what can be given, in that order. „Posete” stands right over them and is the superadmin's alone (owner, 27.12.2026). */
    expect(RIGHTS.map((right) => right.key)).toEqual(above.map((entity) => `entity:${entity.id}`))
    expect(RIGHTS).toHaveLength(7)
    /* The queues go on being where work waits, and are no right any more. */
    expect(QUEUES.length).toBeGreaterThan(0)
    expect(RIGHTS.filter((right) => right.key.startsWith('queue:'))).toEqual([])
  })

  it('leave out what no tick could ever open, the visits and the moderators', () => {
    /* A column for moderators was a promise the specification forbids anybody to keep: the superadmin could tick it, and
       the screen behind it would go on refusing, because it is closed to a moderator by PDL P21 and not by a missing
       right. The exclusion is a fact on the entity (superadminOnly), and it is the last entry of the menu (owner,
       26.12.2026: „Moderatori treba da budu poslednja stavka”). */
    expect(RIGHTS.map((right) => right.key)).not.toContain('entity:moderators')
    expect(RIGHTS.map((right) => right.key)).not.toContain('entity:visits')
    expect(ENTITY_FORMS.slice(-2)).toEqual([VISITS, MODERATORS])

    // And the words for it are gone too, so nothing can quietly draw a column out of a key that still resolves.
    expect(t('rights.column.entity.moderators')).toBe('rights.column.entity.moderators')
    expect(t('rights.column.entity.visits')).toBe('rights.column.entity.visits')
  })

  it('have words for every one of them, and no two of them read the same', () => {
    const words = RIGHTS.map((right) => t(right.nameKey))

    expect(RIGHTS.filter((right) => t(right.nameKey) === right.nameKey)).toEqual([])
    /* Two rights that read the same are two boxes nobody can tell apart. */
    expect(new Set(words).size).toBe(words.length)
  })

  /**
   * THE KEY A BOX IS OPENED BY IS THE NAME ITS COLUMN STANDS UNDER, so the one name the server spells holds both.
   *
   * Since 06.12.2026 a signed in moderator's boxes come from the server as `admin_right.code` spells them (owner, PDL
   * „Moderator koji se prijavi radi na ekranu po svojim pravima"), and the screen opens a door when the KEY is among
   * them. What ties `admin_right.code` to this file is `RolesAndRightsTest` on the server,
   * which compares the table with the dictionary's `rights.column.entity.<id>`, so it holds the NAME and not the
   * KEY: a key spelt one way and its column another („entities:events" under `rights.column.entity.events`) would
   * leave both floors green and every section shut to every real moderator. This ties the two together.
   */
  it('are opened by the very id their column is filed under', () => {
    const KEY = /^entity:([a-z-]+)$/
    const parted = RIGHTS.filter((right) => {
      const said = KEY.exec(right.key)

      return said === null || right.nameKey !== `rights.column.entity.${String(said[1])}`
    })

    expect(parted.map((right) => `${right.key} / ${right.nameKey}`)).toEqual([])
    expect(RIGHTS.length).toBeGreaterThan(0)
  })
})

describe('the screen of the moderators', () => {
  it('is closed to a moderator, who may not decide what a moderator may', async () => {
    renderAt('/sr/administracija/moderatori', 'moderator')

    /* And says nothing about it. Assigning rights is the one thing the two roles
       do not share (PDL P21), and a sentence explaining that is a sentence
       telling a moderator there is a room he is kept out of; the address simply
       does not answer (owner, 30.07.2026). */
    await expectFrontPage()
    expect(screen.queryByRole('table', { name: TABLE })).not.toBeInTheDocument()
  })

  it('lists the moderators with the address each of them signs in with', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')

    const list = within(await screen.findByRole('table', { name: t('admin.moderators') }))

    expect(list.getByText('jelena.radulovic@primer.rs')).toBeVisible()
    /* Read, not opened: a moderator's name has no route to write a change to any
       more, so the row's own control is the one thing left that acts on him
       (`AdminModerators.tsx`'s class comment names why). */
    expect(list.getByRole('button', { name: 'Obriši: Milena Šarić' })).toBeVisible()
    // All seven there are. Making moderators is not among them and cannot
    // be: it is the one thing the superadmin keeps to himself (PDL P21).
    expect(list.getByText(t('rights.granted', { count: RIGHTS.length }))).toBeVisible()
    expect(list.getByText(t('rights.none'))).toBeVisible()
  })

  it('asks a new moderator for three things and never for his rights', async () => {
    /* `POST /api/moderators` since B106 (`AdminModerators.tsx`); the shape of the
       answer is `ModeratorWriteApi.Made`, held to by `moderatorWrites.test.ts`. */
    const server = servingModerators()
    const user = setupUser()
    const title = t('admin.form.new.moderators')
    renderAt('/sr/administracija/moderatori', 'superadmin')

    await user.click(await screen.findByRole('button', { name: title }))
    const form = within(screen.getByRole('form', { name: title }))

    /* Rights are ticked in the table and nowhere else. A second place to set
       them would be a second answer to one question, and the two would disagree
       within a month. */
    expect(form.getAllByRole('textbox')).toHaveLength(3)
    expect(form.queryByRole('checkbox')).not.toBeInTheDocument()

    await user.type(form.getByLabelText(/^Ime/), 'Radoslav')
    await user.type(form.getByLabelText(/^Prezime/), 'Petrović')
    await user.type(form.getByLabelText(/^Adresa elektronske pošte/), 'radoslav@primer.rs')
    await user.click(form.getByRole('button', { name: t('form.submit') }))
    await screen.findByRole('status', { name: t('admin.form.saved') })
    await user.click(screen.getByRole('button', { name: t('admin.form.back') }))

    /* He joins the table holding nothing, which is what a moderator who has
       just been made is, and the row says so rather than looking unfinished. */
    const table = await theTable()
    const row = await rowOf('Radoslav Petrović')

    expect(table.getByRole('rowheader', { name: /Radoslav Petrović/ })).toBeVisible()
    expect(row.getByText(t('rights.none'))).toBeVisible()
    expect(
      table.getByRole('checkbox', { name: 'Radoslav Petrović, Takmičari' }),
    ).not.toBeChecked()

    server.stop()
  })
})
