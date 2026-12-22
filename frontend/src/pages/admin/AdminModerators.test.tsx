import { screen, waitFor, within } from '@testing-library/react'
import { clearResourceCache } from '../../data/client'
import type { Moderator } from '../../data/types'
import sr from '../../i18n/sr.json'
import { expectFrontPage, renderAt } from '../../test/render'
import { answeredWith, did, refused, serverThat, type Asked } from '../../test/serverAnswers'
import { setupUser } from '../../test/user'
import { at, must } from '../../test/at'
import { sayYes } from '../../test/deleteSheet'
import { SLOW } from '../../test/slow'
import { RIGHTS } from './rights'

/**
 * THE SCREEN OF MODERATORS WRITES TO THE SERVER, SINCE B106 (PDL P28c point 2).
 *
 * **NOTHING IN THE FIXTURE IS THE ONLY ONE OF ITS KIND, AND THE AXES ARE COUNTED**, the
 * way `adminLeagues.test.tsx` counts its own:
 *
 * - **Served out of order on purpose**, neither by name nor by id, so a screen that
 *   quietly sorted its own copy would pass this fixture and fail the next one that
 *   happened to arrive already alphabetical.
 * - **One moderator holds TWO different rights, from the two different groups**
 *   (`entity:events` and `queue:payments`). A version of this screen that kept only the
 *   one box that was pressed would satisfy a fixture with a single right and drop the
 *   other the first time either was touched.
 * - **A third moderator, holding a right of his own, stands beside the first two** so a
 *   row disabled while its own request is out can be told apart from a row that never
 *   held anything up.
 *
 * Nothing is read out of what was typed or ticked. Every assertion about a write reads
 * the request the screen really made, off the recording server.
 */
describe('the moderators screen', () => {
  const TWO_RIGHTS = 40

  const ONE_RIGHT = 27

  const NO_RIGHTS = 12

  const MODERATORS: Moderator[] = [
    {
      id: TWO_RIGHTS,
      firstName: 'Zoran',
      lastName: 'Vuković',
      email: 'zoran.vukovic@primer.rs',
      rights: ['entity:events', 'queue:payments'],
    },
    {
      id: NO_RIGHTS,
      firstName: 'Ana',
      lastName: 'Jovanović',
      email: 'ana.jovanovic@primer.rs',
      rights: [],
    },
    {
      id: ONE_RIGHT,
      firstName: 'Marko',
      lastName: 'Petrović',
      email: 'marko.petrovic@primer.rs',
      rights: ['entity:teams'],
    },
  ]

  /** The four served above, with whatever a case wants said about a write. Everything
   *  else goes on to the disc. */
  function serving(
    toAWrite: (asked: string, init: RequestInit | undefined) => Response | Promise<Response> = did,
  ) {
    clearResourceCache()

    return serverThat((path, init) => {
      const how = init?.method ?? 'GET'

      if (path === '/api/moderators' && how === 'GET') {
        return new Response(JSON.stringify(MODERATORS), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }

      return how === 'GET' ? null : toAWrite(path, init)
    })
  }

  /** What was written, and to where: the recording server's own account of it. */
  function writes(asked: Asked[]): { path: string; how: string; body: unknown }[] {
    return asked
      .filter((one) => one.init?.method !== undefined && one.init.method !== 'GET')
      .map((one) => ({
        path: one.path,
        how: String(one.init?.method),
        body: typeof one.init?.body === 'string' ? JSON.parse(one.init.body) : null,
      }))
  }

  /** Every right this screen believes a named moderator holds, in `RIGHTS`' own order -
   *  built the way `toggleRight` builds the body of a `PUT`, so a test does not guess at
   *  an order the production code never promised. */
  function rightsOf(...keys: string[]): string[] {
    return RIGHTS.map((one) => one.key).filter((key) => keys.includes(key))
  }

  async function openMatrix() {
    return within(await screen.findByRole('table', { name: 'Prava moderatora' }))
  }

  /**
   * Presses Delete on a named moderator, both times, which is what the row asks for.
   *
   * Found by the button's own accessible name and not by the row's `textContent`: the
   * first name and the last name are two cells, so the row's text runs them together
   * with no space between - `ZoranVuković` - while `name` is built as a JavaScript
   * string with one (`AdminModerators.tsx`). Only the button's label is spelled the way
   * a reader would type it.
   */
  async function deleteNamed(user: ReturnType<typeof setupUser>, name: string) {
    const button = await screen.findByRole('button', { name: `Obriši: ${name}` })
    const row = must(button.closest('tr'), `the row of ${name}`)

    await user.click(button)
    await sayYes(user, 'Obriši moderatora?')

    return row
  }

  it('draws the served rows in the order the server sent them, not its own', async () => {
    const server = serving()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    const rows = within(await screen.findByRole('table', { name: 'Moderatori' })).getAllByRole(
      'row',
    )

    /* Zoran first, Ana second, Marko third - alphabetical by neither name nor id
       (40, 12, 27). A screen sorting its own copy would draw Ana first. Row 0 is the
       header. */
    expect(at(rows, 1)).toHaveTextContent('Zoran')
    expect(at(rows, 2)).toHaveTextContent('Ana')
    expect(at(rows, 3)).toHaveTextContent('Marko')

    server.stop()
  }, SLOW)

  /**
   * REPLACES „has nothing to open on an existing row", WHICH THE OWNER'S DECISION OF
   * 26.09.2026 MADE WRONG RATHER THAN MERELY DIFFERENT.
   *
   * Until that day there was no route to write a name to, so the old case proved the
   * opposite of this one on purpose. The owner then chose, on three offered outcomes:
   * „Izabrao ime da, adresa ne ... Greška u imenu se ispravlja kroz portal; adresa se ne
   * menja jer je to prijava." So „Otvori" now opens a form, and the one thing that form
   * must never ask for is the address - not because nobody built the field, but because
   * `ModeratorWriteApi.rename` (and `change` beside it) refuses one by name regardless of
   * what this or any form sends. And since 02.10.2026 what it sends is the name and
   * nothing else, to a route of its own.
   */
  it('opens a form with no address field for an existing row, since 26.09.2026', async () => {
    /* A 204 and nothing in it, which is what `ModeratorWriteApi.rename` answers: the screen
       draws what was typed, so there is no body for it to read back. */
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

    await rows.findByText('zoran.vukovic@primer.rs')
    await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))

    expect(screen.getByLabelText(/^Ime/)).toHaveValue('Zoran')
    expect(screen.getByLabelText(/^Prezime/)).toHaveValue('Vuković')
    /* THE ONE FIELD THIS FORM MUST NEVER ASK FOR - `editModerator` in
       `AdminModerators.tsx`, narrowed off `moderator.form` the same way
       `AdminEvents.tsx`'s own `copyOfEvent` narrows its. */
    expect(screen.queryByLabelText(/^Adresa elektronske pošte/)).not.toBeInTheDocument()

    await user.clear(screen.getByLabelText(/^Ime/))
    await user.type(screen.getByLabelText(/^Ime/), 'Zorana')
    /* AND THE SURNAME TOO, so that what the box holds and what the row already had are two different
       strings (review, medium): with only the first name changed, a save that took the surname off
       the row instead of off the form sent the right body and was told apart from this one nowhere. */
    await user.clear(screen.getByLabelText(/^Prezime/))
    await user.type(screen.getByLabelText(/^Prezime/), 'Vukić')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await screen.findByRole('status', { name: 'Sačuvano' })

    /* THE NAME AND NOTHING ELSE, TO THE ROUTE OF THE NAME (PDL, 02.10.2026): Zoran holds
       two rights here and neither is in the request, so the correction cannot write back
       what this screen last read over what another superadmin ticked since. The body is
       compared as a whole, so a request that named `rights` - or an address - fails it. */
    expect(writes(server.asked)).toEqual([
      {
        path: `/api/moderators/${TWO_RIGHTS}/name`,
        how: 'PUT',
        body: { firstName: 'Zorana', lastName: 'Vukić' },
      },
    ])

    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

    expect(listed.getByText('Zorana')).toBeVisible()
    expect(listed.getByRole('cell', { name: 'Vukić' })).toBeVisible()
    /* Read off the list, untouched - nothing on the form this save just submitted
       could have moved it. */
    expect(listed.getByText('zoran.vukovic@primer.rs')).toBeVisible()

    server.stop()
  }, SLOW)

  /**
   * WRITES THE ROW „OTVORI" WAS PRESSED ON, NOT THE FIRST MODERATOR SERVED.
   *
   * Every case above that opens a row through „Otvori" opens Zoran, who is also
   * `MODERATORS[0]` and `TWO_RIGHTS` - the first one the server serves. A save that
   * confused „the row Otvori was pressed on" with „the first row served" could not be
   * told apart from a correct one anywhere above, because for Zoran the two are the
   * same row. Marko is the third row served, so opening him and saving is what tells
   * the two apart - and only on what the PUT actually asks for: the fields on screen
   * come off `editing.record`, which is set correctly either way, so the wrong row
   * shows up only downstream, in the address this PUT is sent to and the rights it
   * carries.
   */
  it('writes the row Otvori was pressed on, not the first moderator served', async () => {
    const server = serving()
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

    await rows.findByText('marko.petrovic@primer.rs')
    await user.click(await rows.findByRole('button', { name: 'Otvori: Marko Petrović' }))

    /* Correct even under the bug this guards against - see the class comment above. */
    expect(screen.getByLabelText(/^Ime/)).toHaveValue('Marko')
    expect(screen.getByLabelText(/^Prezime/)).toHaveValue('Petrović')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await screen.findByRole('status', { name: 'Sačuvano' })

    /* Marko's own id and Marko's own name - a save that read the first moderator served
       instead would PUT Zoran's id, and with Zoran's name. */
    expect(writes(server.asked)).toEqual([
      {
        path: `/api/moderators/${ONE_RIGHT}/name`,
        how: 'PUT',
        body: { firstName: 'Marko', lastName: 'Petrović' },
      },
    ])

    server.stop()
  }, SLOW)

  /**
   * A REFUSED NAME CORRECTION SAYS WHY, ON THE FORM, AND LEAVES THE ROW AS IT WAS.
   *
   * The same branch `saveOne` already had for a refused `POST` (`says a taken address is
   * taken`), now measured for the `PUT` beside it: an edit that comes back refused shows
   * the route's own reason rather than the „saved" screen, and the list this reader goes
   * back to still carries the old name, because nothing was written.
   *
   * THREE SHAPES OF REFUSAL, because `ModeratorWriteApi.rename` gives three and the screen
   * has one sentence for each: a reason by name (a part of the name missing, which the form
   * turns back before it leaves the browser and the route answers anyway), a 400 with no
   * reason (an address nobody sends: a request the portal should never have made, which is
   * the sentence of PDL 02.10.2026 about exactly that), and a 404 (a key that is not a
   * moderator, with nothing in the body).
   */
  it.each([
    [
      'a reason by name',
      () => refused('theFormIsNotComplete'),
      'Nedostaje ime, prezime ili adresa elektronske pošte.',
    ],
    ['a 400 with no reason', () => answeredWith(400), sr.server.malformed],
    ['a 404', () => answeredWith(404), '404'],
  ])(
    'says why a name correction was refused (%s), and leaves the row exactly as it was',
    async (_shape, answer, sentence) => {
      const server = serving(answer)
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

      await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))
      await user.clear(screen.getByLabelText(/^Ime/))
      await user.type(screen.getByLabelText(/^Ime/), 'Zorana')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(sentence)
      /* Still on the form, not the „saved" screen - a refusal is not a confirmation. */
      expect(screen.getByLabelText(/^Ime/)).toHaveValue('Zorana')
      expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      /* Nothing was written, so the list still reads the name the server always had. */
      expect(listed.getByText('Zoran')).toBeVisible()
      expect(listed.queryByText('Zorana')).toBeNull()

      server.stop()
    },
    SLOW,
  )

  it('sends a new one to POST /api/moderators with the three typed fields', async () => {
    const server = serving(() =>
      new Response(JSON.stringify({ id: 501, email: 'novi.moderator@primer.rs' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
    await user.type(screen.getByLabelText(/^Ime/), 'Novi')
    await user.type(screen.getByLabelText(/^Prezime/), 'Moderator')
    /* Typed in a case the server will fold, so the row drawn afterwards can be checked
       against what the ANSWER carries and never against what was typed. */
    await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'NOVI.MODERATOR@PRIMER.RS')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(writes(server.asked)).toEqual([
      {
        path: '/api/moderators',
        how: 'POST',
        body: { firstName: 'Novi', lastName: 'Moderator', email: 'NOVI.MODERATOR@PRIMER.RS' },
      },
    ])

    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

    /* The row's own spelling, read back off the answer - not the upper case typed in. */
    expect(listed.getByText('novi.moderator@primer.rs')).toBeVisible()
    expect(listed.getByText('zoran.vukovic@primer.rs')).toBeVisible()

    server.stop()
  }, SLOW)

  /**
   * MAKES A NEW MODERATOR WITH POST, NOT A PUT ON A ROW OPENED AND LEFT WITHOUT SAVING.
   *
   * `saveOne` branches on `editingModerator`, which „Otvori" sets and `onDone` must
   * clear again - not only after a save, but also when the form is left through its own
   * „Nazad na spisak" with nothing ever sent. This sequence is the one thing that tells
   * the two apart: open a row, leave it unsaved, then make a new one. A screen that
   * forgot to clear `editingModerator` on the way out would still believe Zoran's row
   * was open and PUT his address instead of making anybody, while still announcing
   * „Sačuvano" - `saveOne` reaches that screen on any answer it reads as done, whichever
   * branch sent it.
   */
  it('makes a new moderator with POST after a row was opened and left unsaved, never a PUT on the one that was opened',
    async () => {
      const server = serving(() =>
        new Response(JSON.stringify({ id: 501, email: 'novi@primer.rs' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
      )
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

      await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))
      expect(screen.getByLabelText(/^Ime/)).toHaveValue('Zoran')
      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
      await user.type(screen.getByLabelText(/^Ime/), 'Novi')
      await user.type(screen.getByLabelText(/^Prezime/), 'Moderator')
      await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'novi@primer.rs')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      await screen.findByRole('status', { name: 'Sačuvano' })

      /* POST to the collection, never a PUT on Zoran's address - the row this visit
         opened and then left without ever pressing „Sačuvaj" on it. */
      expect(writes(server.asked)).toEqual([
        {
          path: '/api/moderators',
          how: 'POST',
          body: { firstName: 'Novi', lastName: 'Moderator', email: 'novi@primer.rs' },
        },
      ])

      server.stop()
    }, SLOW)

  it('shows the typed address where the answer names none, and never blanks it', async () => {
    /* `Made` always carries an email in practice - this is the defensive half of
       `emailIn`, read the way `identityIn`'s own „no usable id" branch is: a body that
       does not carry the field is answered with what was typed rather than with
       nothing. */
    const server = serving(() =>
      new Response(JSON.stringify({ id: 502 }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
    await user.type(screen.getByLabelText(/^Ime/), 'Nova')
    await user.type(screen.getByLabelText(/^Prezime/), 'Moderatorka')
    await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'nova@primer.rs')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

    expect(listed.getByText('nova@primer.rs')).toBeVisible()

    server.stop()
  }, SLOW)

  it('says so, and draws no row, where a 201 carries no identity to draw one under',
    async () => {
      const server = serving(() => answeredWith(201))
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
      await user.type(screen.getByLabelText(/^Ime/), 'Novi')
      await user.type(screen.getByLabelText(/^Prezime/), 'Moderator')
      await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'novi@primer.rs')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      expect(await screen.findByRole('alert')).toHaveTextContent(/Osveži stranu/)
      expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

      server.stop()
    }, SLOW)

  it('says a taken address is taken, and it is the ROUTE that says so and not the screen',
    async () => {
      const server = serving(() => refused('theAddressIsTaken', 409))
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
      await user.type(screen.getByLabelText(/^Ime/), 'Zoran')
      await user.type(screen.getByLabelText(/^Prezime/), 'Vuković')
      await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'zoran.vukovic@primer.rs')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      expect(writes(server.asked).map((one) => one.how)).toEqual(['POST'])
      expect(await screen.findByRole('alert')).toHaveTextContent('Na toj adresi već postoji nalog.')
      /* What was typed is still there, so the reader corrects one field instead of three. */
      expect(screen.getByLabelText(/^Ime/)).toHaveValue('Zoran')

      server.stop()
    }, SLOW)

  it('sends a deletion to DELETE on its own address, takes that row away, and tells the switch to stop offering him',
    async () => {
      const server = serving()
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      await deleteNamed(user, 'Zoran Vuković')

      expect(writes(server.asked)).toEqual([
        { path: `/api/moderators/${TWO_RIGHTS}`, how: 'DELETE', body: {} },
      ])

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      expect(listed.queryByText('Zoran')).toBeNull()
      /* And nobody else went with it. Deleting by the wrong key takes a neighbour. */
      expect(listed.getByText('Ana')).toBeVisible()
      expect(listed.getByText('Marko')).toBeVisible()

      /* Said once and politely, for whoever is not watching the list - the focus has
         already moved to „Nov moderator". */
      expect(await screen.findByText('Moderator je obrisan.')).toBeInTheDocument()

      /* SEE THE CLASS COMMENT: the switch stops offering him only because of THIS
         confirmed DELETE, never because the row above left the table - `written`
         (this screen's own overlay) and `deletions` (the session's) are two
         different overlays, and only the session is what `RoleSwitch.tsx` reads.
         A `deleteOne` that dropped the row above and never called `remove` would
         pass every assertion above it and still leave the switch offering
         somebody the database no longer has. */
      const chooser = await screen.findByLabelText('Uloga')

      expect(within(chooser).queryByRole('option', { name: 'Z. V.' })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

  it('keeps the row and says why where the route refused the deletion', async () => {
    const server = serving(() => answeredWith(404))
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    await deleteNamed(user, 'Zoran Vuković')

    const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

    expect(listed.getByText('Zoran')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('404')

    server.stop()
  }, SLOW)

  it('deletes one made this very visit at the id the DATABASE handed out, never a session one',
    async () => {
      const server = serving((_asked, init) =>
        init?.method === 'POST'
          ? new Response(JSON.stringify({ id: 501, email: 'novi@primer.rs' }), {
              status: 201,
              headers: { 'content-type': 'application/json' },
            })
          : did(),
      )
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
      await user.type(screen.getByLabelText(/^Ime/), 'Novi')
      await user.type(screen.getByLabelText(/^Prezime/), 'Moderator')
      await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'novi@primer.rs')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })
      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      await deleteNamed(user, 'Novi Moderator')

      expect(writes(server.asked).map((one) => `${one.how} ${one.path}`)).toEqual([
        'POST /api/moderators',
        'DELETE /api/moderators/501',
      ])

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      expect(listed.queryByText('novi@primer.rs')).toBeNull()
      expect(listed.getByText('zoran.vukovic@primer.rs')).toBeVisible()

      server.stop()
    }, SLOW)

  it('sends the whole row on a tick, keeping the right that was not pressed', async () => {
    /* `Ticked.rights` is read back rather than trusted, so the box only ticks once the
       route answers with a body this screen can parse - `did()` (204, no body) is right
       for a DELETE and wrong here.

       AND HIS NAME DOES NOT TRAVEL, SINCE 02.10.2026: `ModeratorWriteApi.change` takes the
       boxes and nothing besides, and the name has a route of its own (`rename`), so a press
       on the matrix sends the whole row of boxes and no name - neither the one this row was
       served with nor one corrected since. */
    const server = serving((_path, init) =>
      init?.method === 'PUT'
        ? new Response(
            JSON.stringify({
              id: TWO_RIGHTS,
              rights: rightsOf('entity:events', 'queue:payments', 'entity:teams'),
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          )
        : did(),
    )
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    const matrix = await openMatrix()
    const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

    await user.click(teamsBox)
    await waitFor(() => expect(teamsBox).toBeChecked())

    expect(writes(server.asked)).toEqual([
      {
        path: `/api/moderators/${TWO_RIGHTS}`,
        how: 'PUT',
        body: { rights: rightsOf('entity:events', 'queue:payments', 'entity:teams') },
      },
    ])

    server.stop()
  }, SLOW)

  it('sends the remaining right on an untick, and never an empty list while one stands',
    async () => {
      const server = serving((_path, init) =>
        init?.method === 'PUT'
          ? new Response(
              JSON.stringify({ id: TWO_RIGHTS, rights: rightsOf('queue:payments') }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          : did(),
      )
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const eventsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje događaja' })

      await user.click(eventsBox)
      await waitFor(() => expect(eventsBox).not.toBeChecked())

      expect(writes(server.asked)).toEqual([
        {
          path: `/api/moderators/${TWO_RIGHTS}`,
          how: 'PUT',
          body: { rights: rightsOf('queue:payments') },
        },
      ])

      server.stop()
    }, SLOW)

  /**
   * SENDS THE BOXES OF THE ROW THAT WAS TICKED, NOT THE FIRST MODERATOR SERVED.
   *
   * Every tick above presses a box of Zoran's, who is also `MODERATORS[0]` and
   * `TWO_RIGHTS` - the constant most of this file's writes happen to share. An id or a row of
   * boxes hardcoded to his would satisfy every tick assertion above this one, because none
   * of them ever ticks anybody else. Ana is the second row served and starts this fixture
   * holding nothing, so a tick of hers addressed at Zoran, or carrying his boxes, could not
   * be mistaken for a passing case.
   */
  it('sends the boxes of the row that was ticked, not the first moderator served', async () => {
    const server = serving((_path, init) =>
      init?.method === 'PUT'
        ? new Response(JSON.stringify({ id: NO_RIGHTS, rights: rightsOf('entity:teams') }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : did(),
    )
    const user = setupUser()

    renderAt('/sr/administracija/moderatori', 'superadmin')

    const matrix = await openMatrix()
    const teamsBox = matrix.getByRole('checkbox', { name: 'Ana Jovanović, uređivanje timova' })

    await user.click(teamsBox)
    await waitFor(() => expect(teamsBox).toBeChecked())

    expect(writes(server.asked)).toEqual([
      {
        path: `/api/moderators/${NO_RIGHTS}`,
        how: 'PUT',
        body: { rights: rightsOf('entity:teams') },
      },
    ])

    server.stop()
  }, SLOW)

  it('says why a tick did not save, beside that moderator, and leaves the box as it was',
    async () => {
      const server = serving(() => refused('aRightTheMatrixDoesNotHold'))
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

      await user.click(teamsBox)

      expect(await screen.findByRole('alert')).toHaveTextContent('Portal ne poznaje to pravo.')
      expect(teamsBox).not.toBeChecked()

      server.stop()
    }, SLOW)

  it('says a tick saved but cannot be shown, where the answer names no usable rights',
    async () => {
      const server = serving(() => answeredWith(200))
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

      await user.click(teamsBox)

      expect(await screen.findByRole('alert')).toHaveTextContent(/Osveži stranu/)
      /* Not believed on the strength of the click alone: a body this screen cannot
         read is not a confirmed set, so the box stays where it was. */
      expect(teamsBox).not.toBeChecked()

      server.stop()
    }, SLOW)

  it('holds every box of a row still while its own request is out, and leaves others free',
    async () => {
      let settle = (): void => {}
      const held = new Promise<Response>((resolve) => {
        settle = () =>
          resolve(
            new Response(JSON.stringify({ id: TWO_RIGHTS, rights: ['queue:payments'] }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
          )
      })
      const server = serving(() => held)
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const eventsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje događaja' })
      const paymentsBox = matrix.getByRole('checkbox', {
        name: 'Zoran Vuković, odlučivanje o uplatama',
      })
      const otherRowBox = matrix.getByRole('checkbox', { name: 'Marko Petrović, uređivanje timova' })

      await user.click(eventsBox)

      expect(eventsBox).toBeDisabled()
      expect(paymentsBox).toBeDisabled()
      expect(otherRowBox).not.toBeDisabled()

      settle()
      await waitFor(() => expect(eventsBox).not.toBeDisabled())

      server.stop()
    }, SLOW)

  it('leaves the switch exactly as it was after a refused tick and a refused delete alike',
    async () => {
      /* THE CLASS COMMENT NAMES TWO PROMISES WITH NO CASE BEHIND EITHER: a tick is
         written to the session „only inside the branch that ran because an answer
         said the write went through, never on the strength of a click alone", and
         a removal is written „once the server has confirmed it, never before and
         never instead of the real DELETE". Both routes below refuse, so neither
         write must reach the session - and the only place a wrongly-early write
         would show through is the role switch, because `useMay` is the one thing
         standing between `session.rights`/`session.deletions` and a screen a
         moderator can or cannot open. The table this screen draws for the
         superadmin proves nothing here: it is read off `rightsOverlay` and
         `written`, two overlays of this screen's own state, never off the session
         the switch reads. */
      const server = serving((_path, init) => {
        if (init?.method === 'PUT') {
          return refused('aRightTheMatrixDoesNotHold')
        }

        if (init?.method === 'DELETE') {
          return answeredWith(404)
        }

        return did()
      })
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

      await user.click(teamsBox)
      expect(await matrix.findByRole('alert')).toHaveTextContent('Portal ne poznaje to pravo.')
      expect(teamsBox).not.toBeChecked()

      const row = await deleteNamed(user, 'Zoran Vuković')

      expect(await within(row).findByRole('alert')).toHaveTextContent('404')

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      expect(listed.getByText('Zoran')).toBeVisible()

      const chooser = await screen.findByLabelText('Uloga')

      /* Still offered - a refused DELETE is not the real one, and only the real
         one may take him off this list. */
      expect(within(chooser).getByRole('option', { name: 'Z. V.' })).toBeInTheDocument()

      await user.selectOptions(chooser, `moderator:${TWO_RIGHTS}`)
      await expectFrontPage()
      await user.click(screen.getByRole('link', { name: /^Administracija/ }))

      /* His own right from before this visit is exactly as it was: the payments. (It was read off „Događaji” until phase 4 of
         that screen, which is the superadmin's alone since then, so `entity:events` opens nothing for him.) */
      const queuesNav = within(await screen.findByRole('navigation', { name: 'Odeljak Verifikacija' }))

      expect(queuesNav.getByRole('link', { name: /^Uplate i aktivacija članova/ })).toBeVisible()
      /* The refused tick was `entity:teams`, whose screen is the superadmin's alone since phase 3 of „Timovi”, so the strip
         cannot show whether it reached the session; that half is no longer measured here (the report of phase 4 of
         „Događaji”, „Šta nije provereno”). What stands is that he is offered no record at all. */
      expect(screen.queryByRole('navigation', { name: 'Odeljak Podaci' })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

  it('resyncs the switch off every right the answer confirmed, not only the one that was pressed',
    async () => {
      /* Zoran already holds `entity:events` - the fixture at the top of this
         file. Ticking `entity:leagues` does not have to touch it, so a resync that
         copied only the pressed box into the session would still happen to look
         right about it: its value is never written, and what `useMay` falls back
         to is the STALE record `become()` was handed, which is this test's own
         fixture and never moves (AdminModerators.tsx's class comment: „the record
         it hands `become()` is not refreshed by a `PUT` here"). The one thing a
         resync narrowed to the pressed box can never see is the answer taking a
         right away that nobody touched - so this one does exactly that, and only
         reading the WHOLE answer can notice it. */
      const server = serving((_path, init) =>
        init?.method === 'PUT'
          ? new Response(
              JSON.stringify({ id: TWO_RIGHTS, rights: rightsOf('queue:payments', 'entity:leagues') }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            )
          : did(),
      )
      const user = setupUser()

      renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje liga' })

      await user.click(teamsBox)
      await waitFor(() => expect(teamsBox).toBeChecked())

      const chooser = await screen.findByLabelText('Uloga')

      await user.selectOptions(chooser, `moderator:${TWO_RIGHTS}`)
      await expectFrontPage()
      await user.click(screen.getByRole('link', { name: /^Administracija/ }))

      const dataNav = within(await screen.findByRole('navigation', { name: 'Odeljak Podaci' }))

      /* The box just pressed - his the moment the switch resyncs at all. */
      expect(dataNav.getByRole('link', { name: 'Lige' })).toBeVisible()
      /* Taken away by the ANSWER, without this click ever having asked for that -
         the one right a resync narrowed to the pressed box has no way to see,
         because it was never the box that was pressed. */
      expect(dataNav.queryByRole('link', { name: 'Događaji' })).not.toBeInTheDocument()

      server.stop()
    }, SLOW)

  describe('what this visit wrote, once the screen is left and returned to', () => {
    /** The moderators above, remembered and changed by a write - the same shape
     *  `adminLeagues.test.tsx`'s own `servingWithMemory` keeps, over moderators.
     *
     *  <p>**The two `PUT` routes write what each of them takes and nothing else**, which is
     *  what `ModeratorWriteApi` does by construction since 02.10.2026: the route of the
     *  boxes writes boxes and the route of the name writes the name, and a field of the
     *  other one that arrives is dropped. So this fake is not neutral about the
     *  property the screen is measured for: a screen that sent the other half would
     *  still look right here, and what holds the screen to sending only its own is the
     *  request each case reads off `server.asked`.
     *
     *  <p>`remembered` can be handed in, so a case can change the server's own copy
     *  behind the screen's back, which is what a second superadmin is. */
    function servingWithMemory(
      remembered: Moderator[] = MODERATORS.map((one) => ({ ...one, rights: [...one.rights] })),
    ) {
      clearResourceCache()

      return serverThat((path, init) => {
        const how = init?.method ?? 'GET'
        const ticked = /^\/api\/moderators\/(\d+)$/.exec(path)
        const renamed = /^\/api\/moderators\/(\d+)\/name$/.exec(path)
        const sent: Record<string, unknown> =
          typeof init?.body === 'string' ? JSON.parse(init.body) : {}

        if (path === '/api/moderators' && how === 'GET') {
          return new Response(JSON.stringify(remembered), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }

        if (path === '/api/moderators' && how === 'POST') {
          const id = 501

          remembered.push({
            id,
            firstName: String(sent.firstName),
            lastName: String(sent.lastName),
            email: String(sent.email).toLowerCase(),
            rights: [],
          })

          return new Response(
            JSON.stringify({ id, email: String(sent.email).toLowerCase() }),
            { status: 201, headers: { 'content-type': 'application/json' } },
          )
        }

        if (ticked !== null && how === 'PUT') {
          const pos = remembered.findIndex((one) => one.id === Number(ticked[1]))
          /* Looked at rather than claimed (ADL A14): `sent.rights` is `unknown`, and
             `.map(String)` reads whatever is there without asserting it was already a
             `string[]`. */
          const rights = Array.isArray(sent.rights) ? sent.rights.map(String) : []

          if (pos !== -1) {
            remembered[pos] = { ...at(remembered, pos), rights }
          }

          return new Response(JSON.stringify({ id: Number(ticked[1]), rights }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        }

        if (renamed !== null && how === 'PUT') {
          const pos = remembered.findIndex((one) => one.id === Number(renamed[1]))

          if (pos !== -1) {
            remembered[pos] = {
              ...at(remembered, pos),
              firstName: String(sent.firstName),
              lastName: String(sent.lastName),
            }
          }

          return did()
        }

        if (ticked !== null && how === 'DELETE') {
          const pos = remembered.findIndex((one) => one.id === Number(ticked[1]))

          if (pos !== -1) {
            remembered.splice(pos, 1)
          }

          return did()
        }

        return how === 'GET' ? null : did()
      })
    }

    /** Away to another screen and back, with the other screen really drawn in between -
     *  the same wait `adminLeagues.test.tsx` measured was missing until it was written
     *  down (25.09.2026): two navigations with nothing between them do not unmount
     *  anything. */
    async function awayAndBack(router: ReturnType<typeof renderAt>['router']) {
      await router.navigate('/sr/administracija/timovi')
      await screen.findByRole('table', { name: 'Timovi (administracija)' })
      await router.navigate('/sr/administracija/moderatori')
    }

    it('keeps a moderator made this visit after the screen is left and returned to',
      async () => {
        const server = servingWithMemory()
        const user = setupUser()
        const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

        await user.click(await screen.findByRole('button', { name: 'Nov moderator' }))
        await user.type(screen.getByLabelText(/^Ime/), 'Novi')
        await user.type(screen.getByLabelText(/^Prezime/), 'Moderator')
        await user.type(screen.getByLabelText(/^Adresa elektronske pošte/), 'novi@primer.rs')
        await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
        await screen.findByRole('status', { name: 'Sačuvano' })
        await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

        await awayAndBack(router)

        const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

        expect(listed.getByText('novi@primer.rs')).toBeVisible()

        server.stop()
      }, SLOW)

    it('keeps a tick after the screen is left and returned to', async () => {
      const server = servingWithMemory()
      const user = setupUser()
      const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

      await user.click(teamsBox)
      await waitFor(() => expect(teamsBox).toBeChecked())

      await awayAndBack(router)

      const again = await openMatrix()

      expect(
        again.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' }),
      ).toBeChecked()
      /* And what was not pressed is exactly as it was, read off the server and not
         off a guess. */
      expect(
        again.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje događaja' }),
      ).toBeChecked()

      server.stop()
    }, SLOW)

    it('keeps a name change after the screen is left and returned to', async () => {
      const server = servingWithMemory()
      const user = setupUser()
      const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

      const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

      await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))
      await user.clear(screen.getByLabelText(/^Ime/))
      await user.type(screen.getByLabelText(/^Ime/), 'Zorana')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })
      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      await awayAndBack(router)

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      expect(listed.getByText('Zorana')).toBeVisible()
      expect(listed.queryByText('Zoran')).toBeNull()
      /* And his rights are exactly as they were - a name change is not a rights
         change, read off the server rather than off a guess. */
      const matrix = await openMatrix()

      expect(
        matrix.getByRole('checkbox', { name: 'Zorana Vuković, uređivanje događaja' }),
      ).toBeChecked()

      server.stop()
    }, SLOW)

    /**
     * A NAME CORRECTION CARRIES NONE OF THE RIGHTS, WHICHEVER OF THREE PLACES THEY COULD COME
     * FROM, AND WHAT ANOTHER SUPERADMIN TICKED IN THE MEANTIME STANDS AFTERWARDS.
     *
     * This is the decision of 02.10.2026 at the screen (PDL, „Odluke iz ciscenja nalaza"). Three
     * different sets of rights meet for Zoran in one visit: what the list SERVED
     * (`entity:events`, `queue:payments`), what this visit CONFIRMED (a box pressed first, so
     * `entity:teams` has joined them in `rightsOverlay`), and what the SERVER holds NOW, because a
     * second superadmin changed it behind this screen's back (`entity:leagues`, `queue:results`,
     * which neither of the other two has). A correction that sent the first would undo the third;
     * one that sent the second would too; and one that sent the third would be a screen that read
     * the server in the middle of a save. The three are visibly different, so the request is
     * compared whole, and the matrix read back from the server afterwards is the other half: it
     * holds the second superadmin's set and neither of this screen's.
     */
    it('sends no right with a name correction, from the list, from this visit or from the server',
      async () => {
        const remembered = MODERATORS.map((one) => ({ ...one, rights: [...one.rights] }))
        const server = servingWithMemory(remembered)
        const user = setupUser()
        const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

        const matrix = await openMatrix()
        const teamsBox = matrix.getByRole('checkbox', { name: 'Zoran Vuković, uređivanje timova' })

        await user.click(teamsBox)
        await waitFor(() => expect(teamsBox).toBeChecked())

        /* A second superadmin, behind this screen's back. */
        const index = remembered.findIndex((one) => one.id === TWO_RIGHTS)

        remembered[index] = {
          ...at(remembered, index),
          rights: rightsOf('entity:leagues', 'queue:results'),
        }

        const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

        await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))
        await user.clear(screen.getByLabelText(/^Ime/))
        await user.type(screen.getByLabelText(/^Ime/), 'Zorana')
        await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
        await screen.findByRole('status', { name: 'Sačuvano' })
        await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

        expect(writes(server.asked)).toEqual([
          {
            path: `/api/moderators/${TWO_RIGHTS}`,
            how: 'PUT',
            body: { rights: rightsOf('entity:events', 'queue:payments', 'entity:teams') },
          },
          {
            path: `/api/moderators/${TWO_RIGHTS}/name`,
            how: 'PUT',
            body: { firstName: 'Zorana', lastName: 'Vuković' },
          },
        ])

        await awayAndBack(router)

        const again = await openMatrix()

        expect(
          again.getByRole('checkbox', { name: 'Zorana Vuković, uređivanje liga' }),
        ).toBeChecked()
        expect(
          again.getByRole('checkbox', { name: 'Zorana Vuković, odlučivanje o rezultatima' }),
        ).toBeChecked()
        expect(
          again.getByRole('checkbox', { name: 'Zorana Vuković, uređivanje događaja' }),
        ).not.toBeChecked()
        expect(
          again.getByRole('checkbox', { name: 'Zorana Vuković, uređivanje timova' }),
        ).not.toBeChecked()

        server.stop()
      }, SLOW)

    /**
     * A TICK CARRIES NO NAME, WHICHEVER OF THREE PLACES IT COULD COME FROM, AND A CORRECTION
     * ANOTHER SUPERADMIN MADE IN THE MEANTIME STANDS AFTERWARDS.
     *
     * The same fault the other way round, which „the rights are sent separately" closes as well
     * (PDL, 02.10.2026): until then every press on the matrix carried the name of its row. Three
     * names meet for the one row in one visit: the one the list SERVED (`Zoran`), the one this
     * visit CORRECTED it to (`Zorana`, which is what the matrix is drawn from afterwards), and the
     * one a second superadmin corrected it to behind this screen's back (`Zorica`). A press that
     * sent either of the first two would write over the third, so the request is compared whole
     * and the list read back from the server afterwards is the other half.
     */
    it('sends no name with a tick, from the list, from this visit or from the server', async () => {
      const remembered = MODERATORS.map((one) => ({ ...one, rights: [...one.rights] }))
      const server = servingWithMemory(remembered)
      const user = setupUser()
      const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

      const rows = within(await screen.findByRole('table', { name: 'Moderatori' }))

      await user.click(await rows.findByRole('button', { name: 'Otvori: Zoran Vuković' }))
      await user.clear(screen.getByLabelText(/^Ime/))
      await user.type(screen.getByLabelText(/^Ime/), 'Zorana')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
      await screen.findByRole('status', { name: 'Sačuvano' })
      await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

      /* A second superadmin, behind this screen's back. */
      const index = remembered.findIndex((one) => one.id === TWO_RIGHTS)

      remembered[index] = { ...at(remembered, index), firstName: 'Zorica' }

      const matrix = await openMatrix()
      const teamsBox = matrix.getByRole('checkbox', { name: 'Zorana Vuković, uređivanje timova' })

      await user.click(teamsBox)
      await waitFor(() => expect(teamsBox).toBeChecked())

      expect(writes(server.asked)).toEqual([
        {
          path: `/api/moderators/${TWO_RIGHTS}/name`,
          how: 'PUT',
          body: { firstName: 'Zorana', lastName: 'Vuković' },
        },
        {
          path: `/api/moderators/${TWO_RIGHTS}`,
          how: 'PUT',
          body: { rights: rightsOf('entity:events', 'queue:payments', 'entity:teams') },
        },
      ])

      await awayAndBack(router)

      const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

      expect(listed.getByText('Zorica')).toBeVisible()
      expect(listed.queryByText('Zorana')).toBeNull()
      expect(listed.queryByText('Zoran')).toBeNull()

      server.stop()
    }, SLOW)

    it('does not bring a deleted moderator back after the screen is left and returned to',
      async () => {
        const server = servingWithMemory()
        const user = setupUser()
        const { router } = renderAt('/sr/administracija/moderatori', 'superadmin')

        await deleteNamed(user, 'Zoran Vuković')

        await awayAndBack(router)

        const listed = within(await screen.findByRole('table', { name: 'Moderatori' }))

        expect(listed.queryByText('Zoran')).toBeNull()
        expect(listed.getByText('Ana')).toBeVisible()

        server.stop()
      }, SLOW)
  })
})
