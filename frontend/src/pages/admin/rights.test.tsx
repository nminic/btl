import { screen, waitFor, within } from '@testing-library/react'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { first, must } from '../../test/at'
import { expectFrontPage, renderAt } from '../../test/render'
import { serverThat } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { ENTITY_FORMS } from './entityForms'
import { QUEUES } from './queues'
import { GROUP_STARTS, RIGHT_GROUPS, RIGHTS } from './rights'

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

/* The matrix that says what each moderator may do (PDL P28a, 30.07.2026).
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

const MATRIX = t('rights.title')

/** The matrix, once it has its data. */
async function matrix() {
  return within(await screen.findByRole('table', { name: MATRIX }))
}

/** The row of the list above the matrix that carries a surname in its own cell. */
async function listRowOf(surname: string) {
  const list = within(await screen.findByRole('table', { name: t('admin.moderators') }))

  return within(must(list.getByRole('cell', { name: surname }).closest('tr'), `the row of ${surname}`))
}

describe('every box in the matrix', () => {
  it('carries a name that says whose it is and what it does', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await matrix()

    /* A screen reader does not read the column heading and the row heading for
       you when you land on a checkbox, so a box named after its column alone is
       one of sixteen boxes named "Događaji" and the person hearing it cannot
       tell whose it is. */
    expect(
      table.getByRole('checkbox', { name: 'Jelena Radulović, uređivanje događaja' }),
    ).toBeChecked()
    expect(
      table.getByRole('checkbox', { name: 'Nenad Vujačić, odlučivanje o rezultatima' }),
    ).toBeChecked()
    expect(
      table.getByRole('checkbox', { name: 'Milena Šarić, odlučivanje o uplatama' }),
    ).not.toBeChecked()
  })

  it('is named differently from every other box on the screen', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await matrix()

    /* Four moderators times sixteen rights, and no two of them reading the
       same. The pair that would collide first is the league somebody proposed
       and the league record itself, which share an id and share nothing else. */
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

    const given = 'Milena Šarić, uređivanje timova'
    const taken = 'Jelena Radulović, odlučivanje o rezultatima'

    const givenBox = (await matrix()).getByRole('checkbox', { name: given })

    await user.click(givenBox)
    await waitFor(() => expect(givenBox).toBeChecked())

    const takenBox = (await matrix()).getByRole('checkbox', { name: taken })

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

    const back = await matrix()
    expect(back.getByRole('checkbox', { name: given })).toBeChecked()
    expect(back.getByRole('checkbox', { name: taken })).not.toBeChecked()

    server.stop()
  })
})

describe('a moderator with no right at all', () => {
  it('says so in his row instead of showing sixteen empty boxes', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await matrix()

    /* The state of every moderator the moment he is entered, so the row has to
       read as deliberate rather than as a row that failed to load. Said in his row
       of the list, which stands over the matrix at every width (the approved draft
       `06-moderatori`: the column „Prava", and the line under the name below
       1000px), and not repeated beside the boxes. */
    const row = await listRowOf('Šarić')
    expect(row.getByRole('cell', { name: t('rights.none') })).toBeVisible()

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

    const box = (await matrix()).getByRole('checkbox', { name: 'Milena Šarić, uređivanje timova' })

    await user.click(box)
    /* Not counted until the route confirms it (`AdminModerators.tsx`). */
    await waitFor(() => expect(box).toBeChecked())

    const row = await listRowOf('Šarić')
    expect(row.queryByRole('cell', { name: t('rights.none') })).not.toBeInTheDocument()
    expect(row.getByRole('cell', { name: t('rights.granted', { count: 1 }) })).toBeVisible()

    server.stop()
  })
})

describe('the superadmin', () => {
  it('is not a row in the matrix, because he may everything always', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await matrix()

    /* He does nothing a moderator cannot; what he alone does is decide what the
       moderator may (PDL P21). A row for him would be sixteen boxes nobody can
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

describe('the matrix, when the text is larger than the table was drawn for', () => {
  it('scrolls in a box of its own rather than taking the width off the page', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await screen.findByRole('table', { name: MATRIX })

    /* Sixteen columns of boxes beside a twelve rem column of names fit in 900
       pixels at the default text size, which is the width the table shape
       switches at, and stop fitting the moment the reader enlarges the text:
       every width in this table is in `rem` and the page is not. At 1280 with
       the text at 200 per cent the matrix was 214 pixels wider than the column
       it sits in and the page itself scrolled sideways, which is the one thing
       this portal does not do (PDL P24).

       The box is the same one the other twenty-three tables sit in, and it has
       to be the element around the table rather than one further out: a box
       around half a screen scrolls the half-screen. jsdom lays nothing out, so
       what is checked here is the box and not the pixels; the width itself was
       measured in a browser. */
    expect(must(table.parentElement, 'box around the matrix')).toHaveClass('table-scroll')
  })
})

describe('the headings of the matrix', () => {
  it('are real table headers with a scope, in both directions', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')
    const table = await matrix()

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

    for (const group of RIGHT_GROUPS) {
      const heading = table.getByRole('columnheader', { name: t(group.headingKey) })
      expect(heading).toHaveAttribute('scope', 'colgroup')
      expect(heading).toHaveAttribute('colspan', String(group.rights.length))
    }

    for (const right of RIGHTS) {
      expect(table.getByRole('columnheader', { name: t(right.nameKey) })).toHaveAttribute(
        'scope',
        'col',
      )
    }
  })
})

describe('the columns of the matrix', () => {
  it('are read off the entities and the queues, so a new one brings its own', () => {
    /* The point of reading them rather than writing them out: a ninth queue
       added to queues.ts gets a column the day it is added. It is also why the
       words are checked below rather than assumed. */
    const editable = ENTITY_FORMS.filter((entity) => entity.superadminOnly !== true)

    expect(RIGHT_GROUPS.map((group) => group.rights.length)).toEqual([
      editable.length,
      QUEUES.length,
    ])
    expect(RIGHTS.map((right) => right.key)).toEqual([
      ...editable.map((entity) => `entity:${entity.id}`),
      ...QUEUES.map((queue) => `queue:${queue.id}`),
    ])
  })

  it('leave out the entity no tick could ever open, which is the moderators', () => {
    /* A column for moderators was a promise the specification forbids anybody to
       keep: the superadmin could tick it, the row would read seventeen rights,
       and the screen behind it would go on refusing, because it is closed to a
       moderator by PDL P21 and not by a missing right. The exclusion is a fact
       on the entity (superadminOnly), so a second such entity leaves the matrix
       on the day it is added rather than on the day somebody remembers. */
    expect(RIGHTS.map((right) => right.key)).not.toContain('entity:moderators')
    expect(ENTITY_FORMS.some((entity) => entity.superadminOnly === true)).toBe(true)

    // And the words for it are gone too, so nothing can quietly draw a column
    // out of a key that still resolves.
    expect(t('rights.column.entity.moderators')).toBe('rights.column.entity.moderators')
    expect(t('rights.action.entity.moderators')).toBe('rights.action.entity.moderators')
  })

  it('draw the line between the two groups from the groups, not from a number', () => {
    // Written into the stylesheet as a fixed column number, the line would move
    // silently the day an entity is added or taken away.
    expect([...GROUP_STARTS]).toEqual([`queue:${first(QUEUES).id}`])
  })

  it('carry no key the dictionary cannot answer', () => {
    /* A group used to declare a note under two keys nobody had written and
       nothing rendered. Dead is not harmless: translate() gives back the key it
       cannot find, so the first person to draw it would have put
       "rights.groupEntitiesNote" on the screen and had no way of knowing that
       was the fault rather than the text. */
    const keys = RIGHT_GROUPS.flatMap((group) =>
      Object.entries(group)
        .filter(([field]) => field.endsWith('Key'))
        .map(([, value]) => String(value)),
    )

    expect(keys.filter((key) => t(key) === key)).toEqual([])
    // A heading over the matrix and a short name over the boxes of an open row,
    // and nothing beside them, so a dead field cannot hide among live ones.
    expect(keys).toHaveLength(2 * RIGHT_GROUPS.length)
  })

  it('have words for every one of them, and no two of them read the same', () => {
    const missing = RIGHTS.flatMap((right) => [right.nameKey, right.actionKey]).filter(
      (key) => t(key) === key,
    )

    expect(missing).toEqual([])

    /* Two rights that read the same are two boxes nobody can tell apart, and the
       pair that nearly does is leagues: the record and the proposal. */
    const actions = RIGHTS.map((right) => t(right.actionKey))
    expect(new Set(actions).size).toBe(actions.length)
  })

  /**
   * THE KEY A BOX IS OPENED BY IS THE NAME ITS COLUMN STANDS UNDER, so the one name the server spells holds both.
   *
   * Since 06.12.2026 a signed in moderator's boxes come from the server as `admin_right.code` spells them (owner, PDL
   * „Moderator koji se prijavi radi na ekranu po svojim pravima"), and the screen opens a door when the KEY is among
   * them. What ties `admin_right.code` to this file is `RolesAndRightsTest.theTwelveRightsAreTheBoxesOfTheMatrix`,
   * which compares the table with the dictionary's `rights.column.<scope>.<id>`, so it holds the NAME and not the
   * KEY: a key spelt one way and its column another („queues:results" under `rights.column.queue.results`) would
   * leave both floors green and every queue shut to every real moderator. This ties the two together.
   */
  it('are opened by the very scope and id their column is filed under', () => {
    const KEY = /^(entity|queue):([a-z-]+)$/
    const parted = RIGHTS.filter((right) => {
      const said = KEY.exec(right.key)

      return said === null || right.nameKey !== `rights.column.${String(said[1])}.${String(said[2])}`
    })

    expect(parted.map((right) => `${right.key} / ${right.nameKey}`)).toEqual([])
    expect(RIGHTS.length).toBeGreaterThan(0)
  })
})

describe('the screen behind the matrix', () => {
  it('is closed to a moderator, who may not decide what a moderator may', async () => {
    renderAt('/sr/administracija/moderatori', 'moderator')

    /* And says nothing about it. Assigning rights is the one thing the two roles
       do not share (PDL P21), and a sentence explaining that is a sentence
       telling a moderator there is a room he is kept out of; the address simply
       does not answer (owner, 30.07.2026). */
    await expectFrontPage()
    expect(screen.queryByRole('table', { name: MATRIX })).not.toBeInTheDocument()
  })

  it('lists the moderators with the address each of them signs in with', async () => {
    renderAt('/sr/administracija/moderatori', 'superadmin')

    const list = within(await screen.findByRole('table', { name: t('admin.moderators') }))

    expect(list.getByText('jelena.radulovic@primer.rs')).toBeVisible()
    /* Read, not opened: a moderator's name has no route to write a change to any
       more, so the row's own control is the one thing left that acts on him
       (`AdminModerators.tsx`'s class comment names why). */
    expect(list.getByRole('button', { name: 'Obriši: Milena Šarić' })).toBeVisible()
    // All sixteen there are. Making moderators is not among them and cannot
    // be: it is the one thing the superadmin keeps to himself (PDL P21).
    expect(list.getByRole('cell', { name: t('rights.granted', { count: RIGHTS.length }) })).toBeVisible()
    expect(list.getByRole('cell', { name: t('rights.none') })).toBeVisible()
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

    /* Rights are ticked in the matrix and nowhere else. A second place to set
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

    /* He joins the matrix holding nothing, which is what a moderator who has
       just been made is, and the row says so rather than looking unfinished. */
    const table = await matrix()
    const row = await listRowOf('Petrović')

    expect(table.getByRole('rowheader', { name: /Radoslav Petrović/ })).toBeVisible()
    expect(row.getByRole('cell', { name: t('rights.none') })).toBeVisible()
    expect(
      table.getByRole('checkbox', { name: 'Radoslav Petrović, uređivanje članova' }),
    ).not.toBeChecked()

    server.stop()
  })
})
