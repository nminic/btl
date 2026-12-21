import { SLOW } from '../test/slow'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createMemoryRouter, MemoryRouter, Route, RouterProvider, Routes } from 'react-router'
import { ClockProvider } from '../clock/ClockProvider'
import { I18nProvider } from '../i18n/I18nProvider'
import sr from '../i18n/sr.json'
import { RoleProvider } from '../roles/RoleProvider'
import { SessionProvider } from '../session/SessionProvider'
import { useSession } from '../session/useSession'
import { AdminEvents } from './admin/AdminEvents'
import { at, first, inputElement, must, selectElement } from '../test/at'
import { sayNo, sayYes, theSheet } from '../test/deleteSheet'
import { Saved } from '../test/saved'
import { sayYesToTheSave } from '../test/saveSheet'
import { answeredWith, refused, serverThat } from '../test/serverAnswers'
import { whatWasSent, whereItWrote } from '../test/sent'
import { clearResourceCache, loadResource } from '../data/client'
import { eventSlug } from './admin/entityForms'
import { SEASON } from '../data/pricing'
import { inEventOrder } from '../data/raceOrder'
import { formatShortDate } from '../i18n/format'
import { kindHasRaces } from '../data/types'
import type { BtlEvent, League, Race, Result } from '../data/types'
import { fieldDate, isoDate, shiftDate } from '../forms/dateField'
import { renderAt } from '../test/render'
import { setupUser, type Pressing } from '../test/user'
import { touchEveryRace } from '../test/touchEveryRace'

/* The screens behind Podaci: the races inside their event, the teams, the
 * leagues and the written pages. Each is checked for what it is there to show,
 * for the case that only shows up in real data (a team with no organiser, a
 * league with no events), and for keeping everyone who is not staff out. */

async function table(name: string) {
  return within(await screen.findByRole('table', { name }))
}

describe('the races of an event', () => {
  /** A server in front of the floor for the length of each case, watching and answering
   *  nothing. This screen stopped writing into the session on 28.09.2026 and sends
   *  instead, so what it wrote is read off the wire (`test/sent.ts`). */
  let watching: ReturnType<typeof serverThat>
  /** What the server answers, so a case can make the route decide something the local
   *  rule would not. Put back to "let the floor have it" before every case. */
  let answering: (
    path: string,
    init: RequestInit | undefined,
  ) => Response | Promise<Response> | null

  beforeEach(() => {
    answering = () => null
    watching = serverThat((path, init) => answering(path, init))
  })

  afterEach(() => {
    watching.stop()
  })
  /* A race is one length of one morning and is edited inside the event it is run
     at (owner, 06.08.2026). It had a screen of its own, where finding the event
     meant searching a list of eleven hundred, and a race made there could be
     saved against the wrong one. */
  async function openList(probe?: ReactNode) {
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, probe)

    return user
  }

  async function openFirstEvent(probe?: ReactNode) {
    const user = await openList(probe)

    const rows = await table('Događaji')
    const first = at(rows.getAllByRole('row'), 1)

    await user.click(within(first).getByRole('button', { name: /^Otvori/ }))

    return user
  }

  it('offers the three kinds a race can be, and asks each for what it fixes', async () => {
    /* Owner, 29.08.2026: three kinds, and each fixes a different thing. Until now
       the table could only make a race of a length, so the other two existed on the
       record and nowhere a person could reach them.

       What is asked follows the kind, and all three of the readers that decide that
       are asked here (`raceRows.asksLength`, `asksLimit`): whether the save goes
       through, whether the cell says it is required, and whether the cell is marked
       when a save is refused. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const kind = selectElement(screen.getAllByLabelText(/^Vrsta,/)[0])

    expect([...kind.options].map((one) => one.textContent)).toEqual([
      'Dužinska',
      'Vremenska',
      'Slobodna',
    ])
    expect(kind.value, 'a race in the file is one of a length').toBe('length')

    /* The first race and nothing else: the other races of the event keep their own kind, and a
       query over the whole screen would find theirs once the first has none. */
    const firstRace = () => within(screen.getByRole('group', { name: '1. trka' }))
    const length = () => firstRace().queryByLabelText(/^Dužina \(km\),/)
    const duration = () => firstRace().queryByLabelText(/^Trajanje \(h\),/)

    expect(inputElement(must(length(), 'a race of a length has no length'))).toHaveAttribute(
      'aria-required',
      'true',
    )
    /* How long a timed race lasts is not on a race of a length at all (owner, 16.10.2026), and
       not merely not asked for: a cell that is not drawn cannot be the reason a press is refused. */
    expect(duration(), 'a race of a length draws how long a timed one lasts').toBeNull()
    await user.selectOptions(kind, 'time')

    /* And the two swap over: the length is gone and the duration is there, and asked for. */
    expect(length(), 'a timed race still draws a length').toBeNull()
    expect(inputElement(must(duration(), 'a timed race has no duration'))).toHaveAttribute(
      'aria-required',
      'true',
    )

    /* ~~And the floor and the ceiling swap with them~~, through `min` and `max`, which is
       what these cells said until 02.10.2026, on the reasoning that a control announcing a
       rule the save does not hold sends a reader to fix something that is not wrong (WCAG
       2.2 SC 3.3.1). The cells are text boxes since then, so they take the comma Serbian
       writes a decimal with (owner: „Polje za broj prima i zarez i tacku"), and on a text
       box `min` and `max` announce nothing and hold nothing. What is left to announce is
       what is asked, swapped above, and the bounds are held by the save
       (`admin/raceRows.test.ts`). So neither cell claims a floor or a ceiling in either
       kind, and both offer a keyboard with a separator, because both take decimals. */
    const timed = inputElement(must(duration(), 'a timed race has no duration'))

    expect(timed, 'a cell claims a floor').not.toHaveAttribute('min')
    expect(timed, 'a cell claims a ceiling').not.toHaveAttribute('max')
    expect(timed).toHaveAttribute('inputmode', 'decimal')

    await user.selectOptions(kind, 'length')

    const measured = inputElement(must(length(), 'a race of a length has no length'))

    expect(measured, 'a cell claims a floor').not.toHaveAttribute('min')
    expect(measured, 'a cell claims a ceiling').not.toHaveAttribute('max')
    expect(measured).toHaveAttribute('inputmode', 'decimal')
  }, SLOW)

  it('will not save a timed race with no limit, and marks the cell that is missing', async () => {
    /* The other half of the same answer: what the save refuses and what it marks.
       Measured on a race that already exists rather than on a new row, because a new
       row is missing a length too and either could be the reason it is refused. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.selectOptions(
      selectElement(screen.getAllByLabelText(/^Vrsta,/)[0]),
      'time',
    )
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(/Trke nisu sačuvane/)).toBeVisible()
    expect(
      inputElement(screen.getAllByLabelText(/^Trajanje \(h\),/)[0]),
      'the limit of a timed race is not marked as the thing that is missing',
    ).toHaveAttribute('aria-invalid', 'true')
    expect(
      within(screen.getByRole('group', { name: '1. trka' })).queryByLabelText(/^Dužina \(km\),/),
      'a race that does not fix a length draws one, to be marked wrong',
    ).toBeNull()
  }, SLOW)

  it('writes the limit in seconds, whatever the table asks it in', async () => {
    /* The table asks in hours, because that is the unit the owner used („24 h") and
       the one an organiser thinks in; the record keeps seconds, because that is what
       the formula scores against. One conversion, in `storedRow`, and this is the
       case that says which way round it goes. */
    const user = await openFirstEvent(<Saved />)

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.selectOptions(
      selectElement(screen.getAllByLabelText(/^Vrsta,/)[0]),
      'time',
    )
    await user.type(inputElement(screen.getAllByLabelText(/^Trajanje \(h\),/)[0]), '24')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const written = whatWasSent(watching.asked).filter((one) => one.includes('limitSeconds='))

    expect(written.length, 'no race was written at all').toBeGreaterThan(0)
    expect(first(written), 'the race was not written as a timed one').toContain('kind=time')
    expect(first(written)).toContain('limitSeconds=86400')
  }, SLOW)

  it('writes only the measure the kind it was saved as fixes', async () => {
    /* A reader may type a limit, change their mind about the kind and save. The cell
       keeps what was typed and nothing on the screen says otherwise, so the record
       would go out as a race of a length carrying a limit of twenty four hours,
       which is the shape the guard over the file refuses (`data/data.test.tsx`) and
       which the one screen that makes races would be writing.

       Both ways round, because the fault is symmetric and a case about one says
       nothing about the other. */
    const user = await openFirstEvent(<Saved />)

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const kind = () => selectElement(screen.getAllByLabelText(/^Vrsta,/)[0])

    await user.selectOptions(kind(), 'time')
    await user.type(inputElement(screen.getAllByLabelText(/^Trajanje \(h\),/)[0]), '24')
    await user.selectOptions(kind(), 'length')
    /* AND THE NAME IS CHANGED, because the row is otherwise the race exactly as it was served, and a
       race nobody changed is not sent (owner, 20.10.2026, ADL „Čuvanje događaja šalje samo trke koje
       su promenjene"): without a change the case would be measuring a save that wrote no race. */
    await user.type(inputElement(screen.getAllByLabelText(/^Trka, /)[0]), '!')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* By a field only a race has: the event is sent in the same press and its own
       `kind` is „race", so filtering by `kind=` alone hands back the event and a round
       of this measured it instead. */
    const written = whatWasSent(watching.asked).filter((one) => one.includes('limitSeconds='))

    expect(written.length, 'no race was written at all').toBeGreaterThan(0)
    /* NULL AND NOT NOUGHT, since 03.10.2026. This read `limitSeconds=0` until then, which is
       the RECORD's shape and not the request's: the route refuses any limit sent beside a race
       of a length, nought included (`theLimitBelongsToATimedRace`), so this case was holding
       the screen to the very body that left the owner's event on QA with no races at all. */
    expect(first(written), 'a race of a length was written carrying a limit').toContain(
      'limitSeconds=null',
    )
    /* And it kept the length it always had, so this is not passing because the save
       wrote nothing. */
    expect(first(written)).toContain('kind=length')
    expect(first(written)).not.toContain('distanceKm=0 ')

  }, SLOW)

  it('writes no length on a race turned into a timed one', async () => {
    /* The other way round, which is the half the case above promised and a round of
       this did not write. A race that already has a length is what every one of the
       1612 in the file is, so this is the way somebody actually walks: open one,
       make it timed, give it a limit, save. The kilometres it used to have must not
       go with it (`data/types.ts`: on a timed race the distance is what each runner
       covered, and the race carries nought).

       Its own case and not the second half of the one above, because saving takes
       the screen back to the list and the row is no longer there to change. */
    const user = await openFirstEvent(<Saved />)

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.selectOptions(selectElement(screen.getAllByLabelText(/^Vrsta,/)[0]), 'time')
    await user.type(inputElement(screen.getAllByLabelText(/^Trajanje \(h\),/)[0]), '24')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const written = whatWasSent(watching.asked).filter((one) => one.includes('limitSeconds='))

    expect(written.length, 'no race was written at all').toBeGreaterThan(0)
    /* Null and not nought, for the reason the case above gives: the route refuses a length
       sent beside a timed race (`theDistanceBelongsToARaceOfALength`), nought included. */
    expect(first(written), 'a timed race was written carrying a length').toContain(
      'distanceKm=null',
    )
    /* AND THE CATEGORY IS NOT SENT AT ALL, which is a change of home rather than of
       rule. The record kept one because the session overlay was the whole database, and
       `raceRows.storedRow` still works it out for the row this screen draws; the route
       takes nine fields and `category` is not among them (`RaceWriteApi.Upsert`), because
       a category is read off the length and the server reads it. Sent anyway it would be
       a second opinion about a derived value, which is the fault this whole change is
       closing one table along. */
    expect(first(written), 'the screen sent a category the route works out itself').not.toContain(
      'category=',
    )
    expect(first(written)).toContain('kind=time')
    expect(first(written), 'the limit that was typed did not reach the record').toContain(
      'limitSeconds=86400',
    )
  }, SLOW)

  it('lists them under the event, and asks nobody which event it is', async () => {
    await openFirstEvent()

    expect(await screen.findByRole('heading', { name: /^Trke na događaju/ })).toBeVisible()
    /* The screen has already answered that, and a question whose answer is on
       the page above it is a question with a wrong answer available. */
    expect(screen.queryByLabelText('Događaj')).toBeNull()
  })

  it('takes the table away for a gathering, and gives it back for a race', async () => {
    /* Owner, 23.08.2026, on what changing the kind does: „prvo se sakriju sve trke
       sa ekrana, ali mogu da se vrate ukoliko vratiš da je tip Trka." So this is
       two facts and not one, and the second is the one that is easy to lose: the
       rows are held while the table is hidden rather than thrown away, so coming
       back finds them as they were. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const was = rowsOfRaces().length

    expect(was).toBeGreaterThan(0)

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'gathering')

    expect(screen.queryByRole('region', { name: /^Trke na događaju/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova trka' })).toBeNull()

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'race')

    expect(rowsOfRaces()).toHaveLength(was)
  })

  it('will not hold the save over a half typed race the kind has taken away', async () => {
    /* A row entered and left unfinished stops the press while the event is a race
       („validacija mi ne da da nastavim dalje"), and must not stop it once the
       event is a training: there is no table to finish, and that same press is
       what deletes the rows. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await user.clear(lastRow().getByLabelText(/^Dužina/))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'training')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
  })

  it('keeps the day that was typed when the event is saved with no races', async () => {
    /* An event follows its earliest morning, so a race on an earlier day makes that
       day the event's (owner, 10.08.2026). A gathering has no mornings to follow,
       and the same press that saves it takes the rows away.

       Measured by a round before this was guarded: an event on 16/01/2027 saved as a
       gathering with 15/11/2027 typed in kept January, because a race said so, and
       the address is derived from the date, so a year's difference left the event
       answering at the wrong one. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    /* A morning put before the event, which is what the fold is for: on a race this
       is exactly right, the event moves back to meet it. Typed while the table is
       still on screen, because that is the only way a row can hold a day of its own
       rather than the one it followed the event to. */
    const day = lastRow().getByLabelText(/^Datum, /)

    await user.clear(day)
    await user.type(day, '01012020')

    /* By its accessible name, which is „Datum" for the event and „Datum, 1. trka" for a race: the
       word is also the visible name of the date of every race, so asked by its label it is many. */
    const date = screen.getByRole('textbox', { name: 'Datum' })
    const asked = inputElement(date).value

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'gathering')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)

    const saved = await screen.findByRole('status', { name: 'Sačuvano' })

    expect(
      within(saved).getByText(asked),
      'a race that this very save deletes moved the day of the event',
    ).toBeVisible()
    expect(within(saved).queryByText('01/01/2020')).toBeNull()
  })

  it('keeps the races following the event while the table is off the screen', async () => {
    /* The races move with the event by the same number of days (owner, 10.08.2026),
       and the screen remembers the day they were last lined up with. Taking the
       table away used to take that memory with it, so the same two moves gave two
       answers: with the table on screen a date change moved every row, with the kind
       touched in between they all stayed where they were. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const before = inputElement(lastRow().getByLabelText(/^Datum, /)).value

    expect(before).not.toBe('')

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'gathering')

    const date = screen.getByLabelText('Datum')

    await user.clear(date)
    await user.type(date, '15112027')
    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'race')

    /* On the very day, and not merely somewhere else. The rule is that the rows move
       **by the same number of days** as the event (owner, 10.08.2026), and a round
       measured what „somewhere else" costs: the shift changed to one day more left
       all 2163 tests green, because nothing on any screen said where a row lands.
       The event went from its own day to 15/11/2027 and this row was the last of
       them, which is the day it lands on. */
    expect(
      inputElement(lastRow().getByLabelText(/^Datum, /)).value,
      'the row did not follow the event, or did not follow it by the same days',
    ).toBe('15/11/2027')
  })

  it('deletes the races it had when it is saved as something other than a race', async () => {
    /* The other half of the owner's sentence, and the half that writes: „Ako se
       sačuva kao neki drugi tip, u to čuvanje spada i brisanje svih trka koje su
       bile povezane."

       Measured through the screen rather than over the store, because what is
       being asked is that the save does it: hiding the table is not deleting, and
       the two were one moment in the first version of this. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    expect(rowsOfRaces().length).toBeGreaterThan(0)

    /* And a row opened but never saved goes with them rather than becoming one.
       Measured by a round: with the write left unguarded, this row was created as a
       real race under the gathering, and all 214 tests of the administration stayed
       green. It is typed into, so it is a row somebody meant. */
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await fill(user, lastRow(), { km: '12' })

    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'gathering')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()

    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    /* Opened again off the list already on the screen rather than by rendering
       the screen a second time: what is being asked is what the save left behind,
       and a second render would answer with a second copy of the list. */
    const again = await table('Događaji')

    await user.click(within(at(again.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori/ }))

    const form = within(await screen.findByRole('form', { name: /^Izmena događaja/ }))

    expect(form.getByLabelText(/^Vrsta događaja/), 'the kind did not survive the save').toHaveValue(
      'gathering',
    )

    await user.selectOptions(form.getByLabelText(/^Vrsta događaja/), 'race')

    /* And the section says there are none rather than drawing an empty table,
       which is what an event with no races looks like anywhere else. Asked for the
       words, because the table this test began with is gone: `rowsOfRaces` would
       fail to find it and say so as though the section itself were missing. */
    expect(await screen.findByRole('heading', { name: /^Trke na događaju/ })).toBeVisible()
    expect(screen.queryAllByRole('group', { name: /^\d+\. trka$/ })).toHaveLength(0)
    expect(screen.getByText('Ovaj događaj još nema nijednu trku.')).toBeVisible()
  })

  /** The races of the open event, and one race of them: a group of fields named by its number
   *  (`EventRaces.tsx`, a `fieldset` and its `legend`), no longer a row of a table. */
  function races() {
    return within(screen.getByRole('region', { name: /^Trke na događaju/ }))
  }

  function rowsOfRaces() {
    return races().getAllByRole('group', { name: /^\d+\. trka$/ })
  }

  function lastRow() {
    const all = rowsOfRaces()

    return within(must(all[all.length - 1], 'the row just opened'))
  }

  /** Everything a row is asked for, typed into the row itself. */
  async function fill(
    user: ReturnType<typeof setupUser>,
    row: ReturnType<typeof lastRow>,
    { day, km }: { day?: string; km: string },
  ) {
    if (day !== undefined) {
      await user.clear(row.getByLabelText(/^Datum/))
      await user.type(row.getByLabelText(/^Datum/), day)
    }

    await user.clear(row.getByLabelText(/^Dužina/))
    await user.type(row.getByLabelText(/^Dužina/), km)
  }

  it('names the button that removes a row by which row it is', async () => {
    /* In a table of rows being typed into, the number of the row is what tells one
       „Obriši" from another: a race has a name since 23.08.2026, but a row nobody
       has finished typing has none yet. Read off the length, as
       it was until 23.08.2026, a row still being typed into gave „Obriši: ", and
       one of those buttons takes results with it. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(lastRow().getByRole('button', { name: /^Obriši \d+\. trku$/ })).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Obriši: ' })).toBeNull()
    /* And nothing opens a row any more: the row is open. */
    expect(screen.queryByRole('button', { name: /^Otvori:/ })).toBeNull()
  })

  it('takes the results of the one race it removes, and leaves the rest of them', async () => {
    /* Owner, 24.08.2026: „Brisanje trke treba da pobriše i njene rezultate." A
       result of a race that does not exist still counts in the standings and in
       the boards, and until this it stayed: the sweep beside this one goes by the
       address of the event and only fires where the event stops being a race, so
       a race taken off an event that stays a race left everything behind.

       Bešnjaja trek of 15.04.2017, because the two halves have to be told apart
       and there the counts differ: one result on the 21,3 km and three on the
       32,2 km. Removing the shorter must take exactly one record, so a sweep that
       took the event's results by the address rather than the race would fail
       here on the three it should not have touched.

       Read off the session rather than off a screen. The results of these two
       races are drawn under a name they share, so counting look-alike rows on a
       profile would pass just as well with the wrong one deleted. */
    const user = setupUser()
    /* Read off the WIRE rather than off the session, which is where this fact moved on
       28.09.2026: the screen used to file a deletion into the overlay and now it asks
       the route. The question is the same one - which race went - and only the place it
       is answered has changed. */
    const watching = serverThat(() => null)

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), 'Bešnjaja')

    const listed = await table('Događaji')

    await user.click(within(at(listed.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori/ }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const km = (row: HTMLElement) =>
      Number(inputElement(within(row).getByLabelText(/^Dužina/)).value.replace(',', '.'))

    expect(rowsOfRaces().length, 'the event was filed with exactly two races').toBe(2)

    const shorter = must(
      rowsOfRaces().find((one) => km(one) === 21.3),
      'the 21,3 km race',
    )

    await user.click(within(shorter).getByRole('button', { name: /^Obriši \d+\. trku$/ }))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()

    const gone = whereItWrote(watching.asked)

    watching.stop()

    expect(gone, 'the race that was taken off the table is not the one that was deleted')
      .toContain('DELETE /api/races/141')

    /* And the other race, which nobody touched, is not addressed at all. */
    expect(gone).not.toContain('DELETE /api/races/142')

    /**
     * AND NOTHING AT ALL IS SAID ABOUT THE RESULTS, which is the half that changed.
     *
     * Until 28.09.2026 this screen filed `gone results 1241` beside the race, because
     * a result left behind goes on counting in the standing and points at a race that
     * does not exist. `result_race_fk` cascades from the race, so the statement that
     * takes race 141 takes its results with it; written on this side as well it would
     * be a second answer to a question the schema has already answered, and the day
     * the two disagreed the schema would win silently.
     */
    expect(
      gone.filter((one) => one.includes('/api/results')),
      'the screen deleted results the database was already taking',
    ).toEqual([])
  })

  it('takes a second race of the same length on the same morning', async () => {
    /* Refused until 23.08.2026, on the reasoning that a race has no name so two of
       one length on one morning are two entries a member would choose between
       blindly. The owner said that day: „u teoriji dve trke iste dužine mogu biti
       na istom događaju, čak mogu imati iste i vertikalne nagibe, ali to se retko
       dešava. Zavisi od staze koja se trči. Nemoj to da zabranjuješ."

       Measured here through the press, because it is the press that used to refuse
       it. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await fill(user, lastRow(), { km: '17' })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await fill(user, lastRow(), { km: '17' })

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
    expect(
      screen.queryByText(/već ima trku te dužine/),
      'the portal still forbids two races of one length',
    ).toBeNull()
  })

  it('opens every race under the name of its event, and follows it when that changes', async () => {
    /* Owner, 23.08.2026: „svaka trka ipak treba da ima i svoj naziv koji je po
       default-u naziv događaja, ali se može po potrebi promeniti." A race that
       still carries its event's name follows it when the event is renamed; one
       that was renamed by hand keeps what it was given, which is the whole of
       `renamed`. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const event = must(screen.getAllByLabelText(/^Naziv događaja/)[0], 'the name of the event')
    const was = inputElement(event).value
    const races = () => screen.getAllByLabelText(/^Trka,/).map((one) => inputElement(one).value)

    expect(races().length).toBeGreaterThan(0)
    expect(races().every((one) => one === was), 'a race opened under some other name').toBe(true)

    /* A second one, entered here rather than out of the file, so what is measured
       is both the race that came with the event and the race this screen made. */
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(races()[1], 'a new row opened under some other name').toBe(was)

    /* One of them is given a name of its own, and only that one stops following. */
    const own = must(screen.getAllByLabelText(/^Trka,/)[1], 'the second race')

    await user.clear(own)
    await user.type(own, 'Polumaraton')

    await user.clear(event)
    await user.type(event, 'Drugo ime')

    const after = races()

    expect(after[0], 'a race that was never renamed did not follow its event').toBe('Drugo ime')
    expect(after[1], 'a race renamed by hand was overwritten by its event').toBe('Polumaraton')

    /* And it survives the round trip: the record keeps that the name was given by
       hand, so opening the event again and renaming it once more still leaves that
       race alone. Read back rather than trusted, because between the table and the
       record the flag is a word in a store that keeps only text. */
    await user.type(must(screen.getAllByLabelText(/^Dužina/)[1], 'the second length'), '21.1')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const again = within(await screen.findByRole('table', { name: 'Događaji' }))

    await user.click(
      within(at(again.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }),
    )
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const twice = must(screen.getAllByLabelText(/^Naziv događaja/)[0], 'the name again')

    await user.clear(twice)
    await user.type(twice, 'Treće ime')

    /* Sorted, because the rows are lined up by the day and the length inside it and
       the second race has just been given a length. What is asked is which name
       each carries, not which row it sits in. */
    expect([...races()].sort(), 'the record forgot which race was renamed by hand').toEqual(
      ['Polumaraton', 'Treće ime'].sort(),
    )
  })

  it('opens a row somebody adds under the event too, and lets it go on following', async () => {
    /* The row „Nova trka" makes starts out following its event, and until this was
       written nothing measured it: a round set `renamed: true` into the new row and
       all 2150 tests stayed green. What that costs is worse on a new event, where
       the name is still empty when the row is added and the row would keep the
       screen's own fallback, „Događaji", as the name of a race.

       Measured here without touching the row's name, which is what the other guard
       does and why it cannot see this. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const event = must(screen.getAllByLabelText(/^Naziv događaja/)[0], 'the name of the event')

    await user.clear(event)
    await user.type(event, 'Drugo ime')

    const named = screen.getAllByLabelText(/^Trka,/).map((one) => inputElement(one).value)

    expect(named.length).toBeGreaterThan(1)
    expect(
      named.every((one) => one === 'Drugo ime'),
      `a row entered by hand did not follow its event: ${named.join(' | ')}`,
    ).toBe(true)
  })

  it('will not save a race with no name at all', async () => {
    /* It opens as the name of its event and may be changed, not taken away: a row
       with no name is a row nobody can pick out of a list of races. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const first = must(screen.getAllByLabelText(/^Trka,/)[0], 'the name of the first race')

    await user.clear(first)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    expect(first).toHaveAttribute('aria-invalid', 'true')
  })

  it('names every control in a row by the row it is in', async () => {
    /* „Dužina" twelve times over is twelve controls a screen reader cannot tell
       apart, and the table has no row heading to read them with. Written without
       the row for a day, and a round measured it: three rows, twelve controls, four
       names between them. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    /* Every control of the table is a text box since 02.10.2026, the measures included: they
       take a comma as well as a dot (owner, „Polje za broj prima i zarez i tacku"), which a
       number box cannot. */
    const named = within(screen.getByRole('region', { name: /^Trke na događaju/ }))
      .getAllByRole('textbox')
      .map((one) => one.getAttribute('aria-label') ?? '')

    expect(named.length).toBeGreaterThan(4)
    expect(new Set(named).size, 'two controls of the table answer to one name').toBe(named.length)
    /* And the row is in the name, rather than the name merely being unique by
       accident of the column. */
    for (const one of named) {
      expect(one).toMatch(/\d+\. trka$/)
    }
  })

  it('marks every kind of wrong in a row, not only the first thing missing', async () => {
    /* A climb of minus five hundred is as wrong as an empty length, and a cell that
       says it is fine sends a reader looking somewhere else (WCAG 2.2 SC 3.3.1).
       Measured before: the climb was marked and the fall beside it, equally wrong,
       said `aria-invalid="false"`. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const climb = must(screen.getAllByLabelText(/^Uspon/)[0], 'the climb of the first race')
    const fall = must(screen.getAllByLabelText(/^Spust/)[0], 'the fall of the first race')

    await user.clear(climb)
    await user.type(climb, '-500')
    await user.clear(fall)
    await user.type(fall, '-900')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(sr.admin.form.racesRefused)).toBeVisible()
    expect(climb).toHaveAttribute('aria-invalid', 'true')
    expect(fall, 'the second wrong cell says it is fine').toHaveAttribute('aria-invalid', 'true')
  })

  /**
   * A REFUSED CELL SAYS WHAT IS WRONG WITH IT, IN WORDS THAT STAND BESIDE THE CELL AND NOT ONLY
   * OVER THE TABLE (PENDING, review of PR 463; WCAG 2.2 SC 3.3.1 and 3.3.3, ADL A7).
   *
   * <p>The table refused „1.200" in the climb and said, in the one sentence it had, that the climb
   * and the fall may stay empty and are then read as nought. An administrator who obeyed it
   * emptied the cell and saved a climb of nought over the number he had typed. Now every marked
   * cell is described by a sentence that names the cell, says what is wrong and what to type, and
   * stands under the table where the narrow columns cannot squeeze it; the cell points at it with
   * `aria-describedby`, and the measure that is wrong is the one named.
   *
   * <p><b>Nothing is said before the first refused press.</b> A cell somebody is typing into is
   * merely unfinished, and a sentence under every half-typed number would be noise.
   */
  it('says what is wrong with a climb written with a separator, and what to type instead', async () => {
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const climb = must(screen.getAllByLabelText(/^Uspon/)[0], 'the climb of the first race')
    const fall = must(screen.getAllByLabelText(/^Spust/)[0], 'the fall of the first race')

    await user.clear(climb)
    await user.type(climb, '1.200')

    expect(screen.queryByText(sr.admin.race.wrong.notWhole), 'said before any press').toBeNull()
    expect(climb).not.toHaveAttribute('aria-describedby')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(sr.admin.race.wrong.notWhole)).toBeVisible()
    expect(climb).toHaveAttribute('aria-invalid', 'true')
    expect(climb).toHaveAccessibleDescription(sr.admin.race.wrong.notWhole)
    /* And the cell beside it, which is fine, is not described: a description on every cell of the
       row would be noise, and one that named the wrong cell would send a reader to fix nothing. */
    expect(fall).not.toHaveAttribute('aria-describedby')
  })

  it('describes each cell by its own sentence, whichever row it is in', async () => {
    /* THE SAME COLUMN IN TWO ROWS, with two different things wrong in it. The length of the first
       race is not a number and the length of the new one is empty, so a description that belonged
       to the column and not to the cell, or a row number that came out the same for both, gives one
       of the two cells the other's sentence. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const first = must(screen.getAllByLabelText(/^Dužina \(km\)/)[0], 'the length of the first race')
    const last = lastRow().getByLabelText(/^Dužina \(km\)/)

    await user.clear(first)
    await user.type(first, 'sto')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(sr.admin.race.wrong.notANumber.decimal)).toBeVisible()
    expect(first).toHaveAccessibleDescription(sr.admin.race.wrong.notANumber.decimal)
    expect(last).toHaveAccessibleDescription(sr.admin.race.wrong.missing)
  })

  it('names the cell it is about by its column and its row, in a list under the table', async () => {
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const first = must(screen.getAllByLabelText(/^Dužina \(km\)/)[0], 'the length of the first race')

    await user.clear(first)
    await user.type(first, 'sto')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const said = within(await screen.findByRole('list', { name: sr.admin.race.wrong.list }))

    expect(said.getAllByRole('listitem').map((one) => one.textContent)).toEqual([
      `Dužina (km), 1. trka: ${sr.admin.race.wrong.notANumber.decimal}`,
      `Dužina (km), 2. trka: ${sr.admin.race.wrong.missing}`,
    ])
  })

  it('describes the name and the day of a row by their own sentences too', async () => {
    /* The two cells that are not measures have one sentence each, and the day is drawn by the
       calendar control and not by the box the others are, which takes the pointer to the sentence
       through a prop of its own (`DatePicker.tsx`, `describedBy`). Both are asked, because a
       description wired into the plain box alone leaves the day marked and silent. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const row = lastRow()
    const name = row.getByLabelText(/^Trka, /)
    const day = row.getByLabelText(/^Datum, /)

    await user.clear(name)
    await user.clear(day)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByText(sr.admin.race.wrong.name)).toBeVisible()
    expect(name).toHaveAccessibleDescription(sr.admin.race.wrong.name)
    expect(day).toHaveAccessibleDescription(sr.admin.race.wrong.date)
  })

  it('takes the sentence away with the mistake', async () => {
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const climb = must(screen.getAllByLabelText(/^Uspon/)[0], 'the climb of the first race')

    await user.clear(climb)
    await user.type(climb, '1.200')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByText(sr.admin.race.wrong.notWhole)

    await user.clear(climb)
    await user.type(climb, '1200')

    expect(screen.queryByText(sr.admin.race.wrong.notWhole)).toBeNull()
    expect(screen.queryByRole('list', { name: sr.admin.race.wrong.list })).toBeNull()
    expect(climb).not.toHaveAttribute('aria-describedby')
    expect(climb).toHaveAttribute('aria-invalid', 'false')
  })

  it('says the bounds of the cell it is about, and not of another', async () => {
    /* Two cells of one row with two different ranges: the climb tops out at 30000 and the length
       starts at a tenth. A sentence that took its numbers from the wrong cell says the right words
       over the wrong numbers, which is a refusal that sends a reader to type a value the save will
       refuse again. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const climb = must(screen.getAllByLabelText(/^Uspon/)[0], 'the climb of the first race')
    const length = must(screen.getAllByLabelText(/^Dužina \(km\)/)[0], 'the length of the first race')

    await user.clear(climb)
    await user.type(climb, '30001')
    await user.clear(length)
    await user.type(length, '0,05')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    await screen.findByText(sr.admin.form.racesRefused)

    expect(climb).toHaveAccessibleDescription(
      sr.admin.race.wrong.outOfBounds.replace('{least}', '0').replace('{most}', '30000'),
    )
    expect(length).toHaveAccessibleDescription(
      sr.admin.race.wrong.outOfBounds.replace('{least}', '0,1').replace('{most}', '1000'),
    )
  })

  it('will not save while a row is missing its day or its length', async () => {
    /* Owner, 23.08.2026: „validacija mi ne da da nastavim dalje dok svaki red nema
       sve obavezne podatke". One press writes the event and every one of its
       mornings, so one unfinished row is the whole press refused.

       The climb and the fall are not asked for; empty they are read as 0/0. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The whole sentence and not a piece of it. One sentence stands for the whole
       table, so what it says is all a reader gets; asked by a fragment, a round of
       this let the half about the length be taken away without a word, and let an
       earlier half that named a length every race must have stand while two of the
       three kinds had stopped fixing one. Both directions fall here. */
    expect(
      must(await screen.findByText(/Trke nisu sačuvane/), 'the refusal').textContent,
    ).toBe(
      'Trke nisu sačuvane. Ispravi obeležena polja; ispod tabele piše šta je pogrešno u svakom od njih.',
    )
    /* AND IT NO LONGER TELLS THE CLIMB AND THE FALL TO BE LEFT EMPTY, which it did until
       02.10.2026 and which sent an administrator who obeyed it to save a climb of nought over the
       number he had typed (review of PR 463). The words are the whole of the text and not a piece
       of it, so the half that was taken out cannot come back in a different sentence. */
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

    await fill(user, lastRow(), { km: '12' })
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
  })

  it('attaches a race entered there to that event and to no other', async () => {
    /* The screen already answers which event it is, so nothing asks. What is
       measured is that the answer is the right one: the row lands under the event
       whose form it was entered under. */
    const user = await openFirstEvent()

    const named = must(
      screen.getByRole('heading', { name: /^Trke na događaju/ }).textContent,
      'the name of the event the races belong to',
    ).replace('Trke na događaju ', '')

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await fill(user, lastRow(), { km: '33' })
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const again = within(await screen.findByRole('table', { name: 'Događaji' }))

    await user.click(
      within(
        must(
          again.getAllByRole('row').find((row) => (row.textContent ?? '').includes(named)),
          'the event it was entered under',
        ),
      ).getByRole('button', { name: /^Otvori:/ }),
    )

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    expect(
      rowsOfRaces().some((row) => within(row).queryByDisplayValue('33') !== null),
      'the race is not under the event it was entered on',
    ).toBe(true)
  })

  it('gives a new row the day the form above is showing', async () => {
    /* Owner, 23.08.2026: „dan trke datepicker koji se prvo menja default u sve što
       pokazuje Datum događaja gore (mogu promeniti naknadno ako želim)". Read off
       the form as it stands rather than off the record, so a race entered under a
       day that has not been saved yet still lands on it. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const day = screen.getAllByLabelText('Datum')[0]

    await user.clear(must(day, 'the date of the event'))
    await user.type(must(day, 'the date of the event'), '05061999')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(lastRow().getByLabelText(/^Datum/)).toHaveValue('05/06/1999')
  })

  it('takes the day of its first race, when a row is moved before it', async () => {
    /* The event is the day it begins (owner, 10.08.2026), so a race moved onto an
       earlier morning makes that day the event's. Written when the one press
       saves, because that is when the mornings are known.

       Moving the event's own date is the other direction and moves the rows with
       it (see the test above), so what is measured here is a **row** moved on its
       own. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const day = must(screen.getAllByLabelText('Datum')[0], 'the date of the event')
    /* One morning earlier and no more: the list opens on what is still ahead, so
       a race moved into the past would take its event out of the list with it and
       there would be nothing left to open. */
    const before = fieldDate(shiftDate(isoDate(inputElement(day).value), -1))

    const race = must(screen.getAllByLabelText(/^Datum, /)[0], 'the first race')

    await user.clear(race)
    await user.type(race, before.replace(/\D/g, ''))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const again = within(await screen.findByRole('table', { name: 'Događaji' }))

    await user.click(
      within(at(again.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }),
    )
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    expect(
      must(screen.getAllByLabelText('Datum')[0], 'the date of the event'),
      'the event stayed on a morning nothing runs on',
    ).toHaveValue(before)
  })

  it('confirms the day and the address it really wrote, not the ones on the form', async () => {
    /* The event follows its earliest race (owner, 10.08.2026), and until this was
       measured it followed it **after** the record was written: the confirmation
       and the address were both read off the form, which still said the day
       somebody typed. Measured 23.08.2026: „Datum 30/01/2027 … Adresa
       podgoricka-desetka-2027" over a record filed on 30.12.2026, so the address
       carried a year the event was no longer in and a copy made from it would have
       gone on carrying it.

       A month earlier and not a day, so the year moves too and the address has to
       move with it. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const day = must(screen.getAllByLabelText('Datum')[0], 'the date of the event')
    const was = isoDate(inputElement(day).value)

    await user.clear(day)
    await user.type(day, '15012027'.replace(/\D/g, ''))

    const race = must(screen.getAllByLabelText(/^Datum, /)[0], 'the first race')

    await user.clear(race)
    await user.type(race, '30122026')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const said = within(await screen.findByRole('status', { name: 'Sačuvano' }))

    expect(was, 'the walk starts from a day it does not move to').not.toBe('2026-12-30')
    /* The day it was filed on, rather than the day the form was left holding. */
    expect(said.getByText('30/12/2026'), 'the confirmation shows a day nothing was written on')
      .toBeVisible()
    expect(said.queryByText('15/01/2027')).toBeNull()
    /* And the address, which is built out of that day, is in the year the event is
       really in. */
    const address = must(
      said.getByText(/^Adresa događaja/).nextElementSibling?.textContent,
      'the address of the event',
    )

    expect(address, 'the address kept a year the event is not in').toMatch(/-2026$/)
  })

  it('refuses the address it would write, not the one on the form', async () => {
    /* The event follows its earliest race, so the year in its address is not the
       year somebody typed. Checked against the typed date, the clash was measured
       on a date the save never used: an event of 2027 moved onto a race of
       05/04/2025 was let through and filed as `beogradski-maraton-2025`, which the
       event of 2025 already answers to. Two records on one address, and a result
       finds its event by the address. Measured 23.08.2026.

       Two events of the same name are entered. The first is in 2026 and says so.
       The second says 2027 on its form and runs its only race in 2026, so it
       clashes with the first **only after the day is folded in**; asked about what
       was typed, the two are a year apart and both are let through. */
    const user = await openList()

    async function enter(day: string, raceDay: string) {
      await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
      await user.type(screen.getByLabelText(/^Naziv/), 'Probni događaj')
      await user.type(screen.getByLabelText(/^Datum/), day)
      await user.type(screen.getByLabelText(/^Mesto/), 'Beograd')
      await user.click(screen.getByRole('button', { name: 'Nova trka' }))
      const row = must(screen.getAllByLabelText(/^Datum, /)[0], 'the day of the race')

      /* Emptied first: a new row opens on the day of the event (owner, 23.08.2026),
         so typing into it would append to a date that is already whole. */
      await user.clear(row)
      await user.type(row, raceDay)
      await user.type(must(screen.getAllByLabelText(/^Dužina/)[0], 'the length'), '10')
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    }

    await enter('15012026', '30122026')
    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    await enter('15012027', '30122026')

    expect(
      screen.queryByRole('status', { name: 'Sačuvano' }),
      'a second event was filed at an address the first one already answers to',
    ).toBeNull()
    expect(await screen.findByText(/već postoji/)).toBeVisible()
    /* Its own budget, and the reason for it. ADL A2 keeps the package at 5000ms as a
       **performance** budget rather than a guard against hanging, so a longer one has
       to say what it is paying for. This walk enters two whole events, each with a
       name, a date, a town and a race of its own, which is the shortest sequence that
       reaches the fault: measured 1526ms warm, and 5036ms under coverage, which is
       the run that failed. Ten seconds is six times warm; a fourfold slowdown of the
       form itself would still be caught by the other walks of this file, which keep
       the default. */
  }, SLOW)

  it('takes a race away when the row it was in is gone and the press lands', async () => {
    /* A row removed from the table is a race removed from the event, and the store
       hears about it in the same press that writes the rest. Held apart from the
       test below, which is about the table before anything is pressed. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const before = screen.getAllByLabelText(/^Dužina/).length

    expect(before).toBeGreaterThan(0)

    await user.click(
      must(screen.getAllByRole('button', { name: /^Obriši \d+\. trku$/ })[0], 'the first row'),
    )
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const again = within(await screen.findByRole('table', { name: 'Događaji' }))

    await user.click(
      within(at(again.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }),
    )
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    expect(screen.queryAllByLabelText(/^Dužina/)).toHaveLength(before - 1)
  })

  it('opens a row with no day at all where the event has none yet', async () => {
    /* A new event is entered name first, and a race may be added before the date
       is typed. The row then opens empty rather than on „NaN", and the press is
       refused until it is filled in. */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin')
    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(must(screen.getAllByLabelText(/^Datum, /)[0], 'the row just opened')).toHaveValue('')
  })

  it('leaves a row whose day was emptied where it is when the event moves', async () => {
    /* The rows move with the event (owner, 10.08.2026), and a row that has no day
       has nothing to move from: it is one somebody is still typing into. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.clear(must(screen.getAllByLabelText(/^Datum, /)[0], 'the first race'))

    const day = must(screen.getAllByLabelText('Datum')[0], 'the date of the event')

    await user.clear(day)
    await user.type(day, '11062035')

    expect(must(screen.getAllByLabelText(/^Datum, /)[0], 'the first race')).toHaveValue('')
  })

  it('gives a race entered after a deletion an identity nothing else holds', async () => {
    /* Counted rather than measured, the number a deleted race freed was handed to
       the next one entered: two records answered to one id, the table drew them
       under one key, and an edit to either reached both. Measured on this screen on
       23.08.2026, before the fix: React said „two children with the same key" and
       the third race was not drawn at all.

       Walked through the screen rather than over `nextRaceNumber` alone, because
       what was wrong was the list the number was counted from. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const put = async (km: string) => {
      await user.click(screen.getByRole('button', { name: 'Nova trka' }))

      const all = screen.getAllByLabelText(/^Dužina/)

      await user.type(must(all[all.length - 1], 'the row just opened'), km)
    }

    await put('77')
    await put('88')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const open = async () => {
      const list = within(await screen.findByRole('table', { name: 'Događaji' }))

      await user.click(
        within(at(list.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }),
      )
      await screen.findByRole('heading', { name: /^Trke na događaju/ })
    }

    await open()

    /* The row of 77, gone. */
    const seventy = must(
      screen.getAllByLabelText(/^Dužina/).findIndex((box) => inputElement(box).value === '77'),
      'the row of 77 km',
    )

    await user.click(
      must(screen.getAllByRole('button', { name: /^Obriši \d+\. trku$/ })[seventy], 'its button'),
    )
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    await open()
    await put('99')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    await open()

    const left = screen.getAllByLabelText(/^Dužina/).map((box) => inputElement(box).value)

    expect(left, 'a race took the number a deleted one had freed').toContain('99')
    expect(left.filter((km) => km === '88'), 'two records answer to one identity')
      .toHaveLength(1)
  }, SLOW)

  it('takes a row off the table without touching what is saved until the press', async () => {
    /* Nothing here saves. A row taken off the table is gone from the table, and
       the store hears about it when the one button under it is pressed: the event
       and its mornings are one question, asked once. */
    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const before = rowsOfRaces().length

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    expect(rowsOfRaces()).toHaveLength(before + 1)

    await user.click(lastRow().getByRole('button', { name: /^Obriši \d+\. trku$/ }))

    expect(rowsOfRaces()).toHaveLength(before)
  })

  it('leaves the results alone while two events answer at one address', async () => {
    /* A copy keeps the name and the day it was copied from, so until somebody
       changes the date two events answer where one did. A result names its event
       by address, so there is no telling whose is whose, and deleting them with
       either event takes the other's away. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const scoredAt = await loadResource<Result[]>('results')
    const one = must(
      events.find((each) => scoredAt.some((result) => result.eventSlug === each.slug)),
      'an event that has results',
    )

    render(
      <ClockProvider>
        <I18nProvider locale="sr">
          <MemoryRouter initialEntries={['/sr/administracija/dogadjaji']}>
            <RoleProvider initialRole="superadmin" initialModerator={null}>
              <SessionProvider>
                <Copy of={one} />
                <Routes>
                  <Route path="/sr/administracija/dogadjaji" element={<AdminEvents />} />
                </Routes>
              </SessionProvider>
            </RoleProvider>
          </MemoryRouter>
        </I18nProvider>
      </ClockProvider>,
    )

    /* The copy, made the way the button on the event makes it: same name, same
       day, so the same address. */
    await user.click(await screen.findByRole('button', { name: 'kopiraj' }))
    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), one.name)

    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find((each) => (each.textContent ?? '').includes(formatShortDate(one.date, 'sr-Latn'))),
      'that event in the list',
    )

    await user.click(within(row).getByRole('button', { name: `Obriši: ${one.name}` }))
    await sayYes(user, 'Obriši događaj?')

    /**
     * NOTHING IS SAID ABOUT THE RESULTS, AND THE REASON IS NO LONGER A GUARD ON THIS SIDE.
     *
     * <p>This screen used to delete an event's results by ADDRESS, so it needed a guard for
     * the window in which two events answer at one: a copy keeps the name and the day until
     * somebody moves it, and deleting either would have taken the other's results. The
     * cascade joins by the race's own key, which answers for one race and no other, so the
     * question the guard existed for cannot be asked any more.
     *
     * <p>What is still worth holding is that the press is ONE request naming this event -
     * the screen reasons about no addresses at all.
     */
    expect(
      whereItWrote(watching.asked).filter((each) => each.includes('/api/results')),
      'the screen took results down by address, which is what the copy made unsafe',
    ).toEqual([])
  })

  it('never says it was saved when the event went and one of its races did not', async () => {
    /**
     * AXIS 13, AND IT IS THE ONE THING THIS PRESS MUST NEVER LIE ABOUT.
     *
     * <p>One press writes an event and then its mornings, one at a time, because
     * `/api/races` takes one race. There is no door that takes them together: the only
     * other screen that writes a record and its children in one press
     * (`admin/LeagueRaceModeration.tsx`) hands the whole day to the server as `{eventId}`
     * and lets the route walk it. So a press CAN end with the event written and a race
     * refused, and nothing on this side can undo the first half.
     *
     * <p><b>What must not happen, in either direction.</b> Answering "Sačuvano" would say
     * the mornings are filed when one of them is not. Answering "it was not saved" would
     * send the reader to enter the event again, onto its own address, where the route
     * would tell him it is taken - a refusal about a collision with himself.
     *
     * <p>So the reader is told the truth: the event is saved, and the races that were not are
     * named under the table with the route's reason. The form stays open with everything he
     * typed, and his second press sends the races and nothing else (owner, 03.10.2026:
     * „ponovni pokušaj šalje samo trke, nikad drugi događaj"). Until that day it changed the
     * event a second time, and this case held it to doing so.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const mine = must(
      events.filter((one) => races.some((race) => race.eventId === one.id)).at(-1),
      'an event that has races',
    )

    /* The event goes through and every race is refused, which is the shape of the
       hazard: the halves of one press answered differently. */
    answering = (path, init) =>
      path.startsWith('/api/races') && (init?.method ?? 'GET') !== 'GET'
        ? refused('theDistanceIsNotKeptExactly')
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.type(search, mine.name)

    const shown = formatShortDate(mine.date, 'sr-Latn')
    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(mine.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      `the row for ${mine.name} on ${shown}`,
    )

    await user.click(within(row).getByRole('button', { name: `Otvori: ${mine.name}` }))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')
    /* Every race is changed, because only the races somebody changed are sent (owner, 20.10.2026, ADL
       „Čuvanje događaja šalje samo trke koje su promenjene"); one that was not touched has no write to
       be refused. */
    await touchEveryRace(user)
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const said = await screen.findAllByRole('alert')
    const words = said.map((one) => one.textContent ?? '').join(' ')

    /* It says the event IS saved, which is true, and that a race is not. */
    expect(words).toContain('Događaj je sačuvan')
    /* And it names what the route refused, in the reader's own language rather than as a
       code he cannot read - under the table, beside the race, and not as a second alert. */
    expect(screen.getByRole('list', { name: 'Trke koje nisu sačuvane' })).toHaveTextContent(
      'Dužina nije upisana u obliku koji portal čuva.',
    )

    /* No confirmation, so nothing tells him the mornings are filed. */
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    /* And the form is still there with what he typed, so he can put the row right. */
    expect(screen.getByRole('button', { name: 'Sačuvaj' })).toBeVisible()
    expect(screen.getByLabelText(/^Opis događaja/)).toHaveTextContent('jedna rečenica')

    /* The event was written once and only once: pressing again after reading why sends the
       races and nothing else. Counted AFTER the second press has sent every race, so a write
       of the event still on its way cannot pass for one that never went. */
    const ofItsRaces = races.filter((race) => race.eventId === mine.id).length
    const raceWrites = () =>
      whereItWrote(watching.asked).filter((one) => one.includes('/api/races')).length

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await waitFor(() => {
      expect(raceWrites()).toBe(2 * ofItsRaces)
    })

    expect(
      whereItWrote(watching.asked).filter((one) => one.includes('/api/events')),
      'the second press wrote the event again instead of sending only its races',
    ).toEqual([`PUT /api/events/${String(mine.id)}`])
  }, SLOW)

  it('drops the cache when a save goes through, so the next read asks the server', async () => {
    /**
     * THE OVERLAY DIES WITH THIS COMPONENT AND THE CACHE DOES NOT.
     *
     * <p>What this screen holds after a write is what the route ACCEPTED, and it holds it
     * only while it is mounted. The array fetched at its first read outlives it, so
     * without dropping that name an event entered here was gone the instant the router
     * carried a reader to another screen and back - the row was never lost, only what this
     * component remembered. A review measured exactly that one increment earlier, on the
     * competitions (25.09.2026).
     *
     * <p>Measured as a READ that really happens: `loadResource` answers from the cache
     * while it holds one, so a fetch after the save is the cache having been dropped, and
     * no fetch is the cache still standing.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.filter((one) => !kindHasRaces(one.kind)).at(-1),
      'an event with no races, so one press is one request',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.type(search, mine.name)

    const shown = formatShortDate(mine.date, 'sr-Latn')
    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(mine.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      `the row for ${mine.name} on ${shown}`,
    )

    await user.click(within(row).getByRole('button', { name: `Otvori: ${mine.name}` }))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')

    const read = () =>
      watching.asked.filter(
        (one) => one.path === '/api/events' && (one.init?.method ?? 'GET') === 'GET',
      ).length
    const before = read()

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await loadResource<BtlEvent[]>('events')

    expect(read(), 'the next reader was handed the array this visit fetched before the save')
      .toBeGreaterThan(before)
  }, SLOW)

  it('says why the route refused the event, and confirms nothing', async () => {
    /* The first half of one press. Nothing of the event was written, so the form stays as
       it was with everything typed still in it, and the reader is told why in his own
       language rather than by a code he cannot read. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.filter((one) => !kindHasRaces(one.kind)).at(-1),
      'an event with no races',
    )

    answering = (path, init) =>
      path.startsWith('/api/events/') && init?.method === 'PUT'
        ? refused('theAddressIsTaken', 409)
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    await user.click(await openRowOf(mine, user))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect((await screen.findByRole('alert')).textContent ?? '').toContain(
      'Na toj adresi već stoji jedan događaj.',
    )
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    expect(screen.getByLabelText(/^Opis događaja/)).toHaveTextContent('jedna rečenica')
  }, SLOW)

  it('says so where the route wrote it and handed back no address', async () => {
    /**
     * THE ONE ANSWER THAT IS NEITHER A REFUSAL NOR SOMETHING THIS SCREEN CAN DRAW.
     *
     * <p>The write happened - the route answered 200 - but without the identity and the
     * address there is nothing to address the row by. Drawing a row anyway is exactly the
     * fault this whole increment closes, one number further along, so nothing is drawn and
     * the reader is told the truth: it is saved, and the screen has to be reloaded.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.filter((one) => !kindHasRaces(one.kind)).at(-1),
      'an event with no races',
    )

    answering = (path, init) =>
      path.startsWith('/api/events/') && init?.method === 'PUT'
        ? new Response(JSON.stringify({ written: true }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    await user.click(await openRowOf(mine, user))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect((await screen.findByRole('alert')).textContent ?? '').toContain(
      'Događaj je sačuvan. Osveži stranu.',
    )
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
  }, SLOW)

  it('says why the route refused to take a race off the table', async () => {
    /* The row is gone from the table and the save is what really takes the race away, so a
       route that refuses the deletion must not let the press read as a clean save. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const mine = must(
      events.filter((one) => races.filter((race) => race.eventId === one.id).length > 1).at(-1),
      'an event with more than one race',
    )

    answering = (path, init) =>
      path.startsWith('/api/races/') && init?.method === 'DELETE'
        ? refused('theRaceCountsInALeagueOfItsSeason')
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    await user.click(await openRowOf(mine, user))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const rows = screen.getAllByRole('button', { name: /^Obriši \d+\. trku$/ })
    /* The race the first row stands for, in the order the table draws them, asked of the one
       place that decides it (`data/raceOrder.ts`, which `raceRows.rowsOf` calls). It has no row
       left once it is taken off, so it is named by its own name and day. */
    const first = must(
      inEventOrder(races.filter((race) => race.eventId === mine.id))[0],
      'the race of the first row',
    )

    await user.click(must(rows[0], 'the first race row'))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)

    const said = (await screen.findAllByRole('alert')).map((one) => one.textContent ?? '').join(' ')

    expect(said).toContain('Događaj je sačuvan')
    /* The race the route kept is named, with the route's reason, under the table: a deletion
       refused is a race that is still there, and the reader must be told which. */
    expect(screen.getByRole('list', { name: 'Trke koje nisu sačuvane' })).toHaveTextContent(
      `Trka ${first.name} (${formatShortDate(first.date, 'sr-Latn')}) nije obrisana: Ova trka se broji u ligi svoje sezone`,
    )
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
  }, SLOW)

  /** Opens one event's form from the list, found by its name and its day. */
  async function openRowOf(event: BtlEvent, user: Pressing): Promise<HTMLElement> {
    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.clear(search)
    await user.type(search, event.name)

    const shown = formatShortDate(event.date, 'sr-Latn')

    return within(
      must(
        (await table('Događaji'))
          .getAllByRole('row')
          .slice(1)
          .find(
            (each) =>
              (each.textContent ?? '').includes(event.name) &&
              (each.textContent ?? '').includes(shown),
          ),
        `the row for ${event.name} on ${shown}`,
      ),
    ).getByRole('button', { name: `Otvori: ${event.name}` })
  }

  it('changes a served event through its own address, and makes no second one', async () => {
    /**
     * A SAVE OVER A RECORD THAT ALREADY STANDS IS A `PUT`, AND NOTHING ELSE.
     *
     * <p>Found by a mutation that survived the first series: turning the verb into a plain
     * `POST` left every case green, and it is the worst thing this screen could do. The
     * route answers 201 and the database hands out a new identity, so every edit of an
     * event would leave the old row standing and file a second one - at the same address,
     * which is the one thing `eventClash` exists to stop - and `/api/races` would then hang
     * this event's mornings off the copy while the original kept its own.
     *
     * <p>Measured over the VERB and the address together, because either alone is
     * satisfied by the fault: the address is right in both, and a `POST` to `/api/events`
     * is right when the event is new.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.find((one) => !kindHasRaces(one.kind)),
      'an event with no races, so one press is one request',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.type(search, mine.name)

    const shown = formatShortDate(mine.date, 'sr-Latn')
    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(mine.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      `the row for ${mine.name} on ${shown}`,
    )

    await user.click(within(row).getByRole('button', { name: `Otvori: ${mine.name}` }))
    /* Any change at all, so the save is a save. */
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(whereItWrote(watching.asked).filter((one) => one.includes('/api/events'))).toEqual([
      `PUT /api/events/${String(mine.id)}`,
    ])
  }, SLOW)

  it('makes two events when Novi događaj is pressed twice, not one and a change to it', async () => {
    /**
     * `madeHere` WAS A REF ON THE WHOLE SCREEN, NOT ON ONE VISIT TO THE FORM, and a
     * nezavisna recenzija found that `onDone` cleared `chosen`, `justMade`, `held`
     * and `refused` and left it standing. The second „Novi događaj" then read the
     * FIRST event's identity off it, and `standing` (`saveOne`) preferred that ref
     * over the plain fact that this is a NEW record - so the second press `PUT` the
     * first event instead of making a second one, and the second event was never
     * made at all. The ref is `waitingFor` since 03.10.2026, set only while an
     * event's races wait, and the same question still has to come out the same way.
     */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Prvi novi događaj')
    await user.type(screen.getByLabelText(/^Datum/), '15062028')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Drugi novi događaj')
    await user.type(screen.getByLabelText(/^Datum/), '16062028')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(
      whereItWrote(watching.asked).filter((one) => one.includes('/api/events')),
      'the second event was written as a change to the first instead of a record of its own',
    ).toEqual(['POST /api/events', 'POST /api/events'])
  }, SLOW)

  it('changes the event that is open, not the one a moment ago entered and left', async () => {
    /**
     * THE SAME REF, THE OTHER DIRECTION. A served event opened AFTER a new one was
     * entered has to be changed at ITS OWN address, not at the address the ref the
     * new one left behind names: `standing` read `madeHere.current` before it
     * read `editing.record` at all, so the new event's identity outranked the
     * record the form was plainly open on, and the served event was never
     * touched. (`madeHere` is `waitingFor` since 03.10.2026; the question stands.)
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.find((one) => !kindHasRaces(one.kind)),
      'an event with no races, so one press is one request',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Uzgredni novi događaj')
    await user.type(screen.getByLabelText(/^Datum/), '17062028')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    await user.click(await openRowOf(mine, user))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'jedna rečenica')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(
      whereItWrote(watching.asked).filter((one) => one.includes('/api/events')),
      'the served event was changed at the new one s address instead of its own',
    ).toEqual(['POST /api/events', `PUT /api/events/${String(mine.id)}`])
  }, SLOW)

  it('does not delete a race the first press already wrote when the second press retries', async () => {
    /**
     * THE ROW THE TABLE HOLDS KEEPS AN EMPTY KEY AFTER ITS RACE IS MADE, and a
     * retry after a partial refusal reads that empty key as „nothing stands here
     * yet, so what the server just accepted must be swept away."
     *
     * <p>A press that writes two new races and has the second one refused leaves
     * the FIRST one on the server with a real identity, but `held.rows` still
     * shows it with `id: ''` because only the write overlay (`written`) was told
     * about it; the table itself was not. The retry recomputes `was` off the
     * overlay - which now names the first race by its real id - and `kept` off
     * the table, which still says that id does not exist, so the loop that
     * removes a filed race no surviving row keeps `DELETE`s it and then makes it
     * again.
     */
    let racePosts = 0

    answering = (path, init) => {
      if (path !== '/api/races' || (init?.method ?? 'GET') !== 'POST') {
        return null
      }

      racePosts += 1

      /* The first new race is accepted, as the server really would accept it; the
         second is refused for a reason that has nothing to do with the first, so
         the press is a PARTIAL failure and not a clean refusal of everything. */
      return racePosts >= 2 ? refused('theDistanceIsNotKeptExactly') : null
    }

    const user = await openFirstEvent()

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await user.type(must(screen.getAllByLabelText(/^Dužina/).at(-1), 'the first new race'), '10')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))
    await user.type(must(screen.getAllByLabelText(/^Dužina/).at(-1), 'the second new race'), '15')

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The partial failure: the event and the first race went through, the second
       did not, and the form stays open rather than confirming. The reason stands under
       the table, beside the race (owner, 03.10.2026). */
    await screen.findAllByRole('alert')

    expect(screen.getByRole('list', { name: 'Trke koje nisu sačuvane' })).toHaveTextContent(
      'Dužina nije upisana u obliku koji portal čuva.',
    )
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

    const beforeRetry = watching.asked.length

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const onRetry = whereItWrote(watching.asked.slice(beforeRetry))

    expect(
      onRetry.some((one) => one.startsWith('DELETE /api/races/')),
      `the retry deleted a race the first press wrote: ${onRetry.join(', ')}`,
    ).toBe(false)
  }, SLOW)

  it('writes a POST for the row a copy has not made, nothing for the one it already made, and no DELETE, when the second press retries', async () => {
    /**
     * THE COPY MEETS `held` UNSEEDED, WHICH THE CASE BESIDE THIS ONE NEVER DOES.
     *
     * <p>The case above presses „Nova trka" on a SERVED event: that calls `onRows`
     * the moment the row is added, which seeds `held` before any race of this visit
     * is ever written, so `before.of === under` from the first row on and the fix
     * below is never exercised by it. A copy is different - it opens the table
     * already holding new rows nobody has touched (`copiedRows`), so `held` is
     * still what this screen mounted with, `{ of: '', rows: [] }`, on the very
     * press that writes them.
     *
     * <p>Matched only against `before.rows` there, the row the loop is walking is
     * an object an EMPTY array does not hold: the identity a race was just given
     * never reached anywhere, and a retry after a later row's refusal read the
     * row's own key as still blank and DELETEd the race this press had just made,
     * then made it again - against a row the route had only just accepted
     * (nezavisna recenzija, 28.09.2026, visok nalaz).
     *
     * <p>So this asks what the DELETE-shaped case above cannot: not only that
     * nothing is deleted, but that the row not yet made is asked for by the one that
     * makes one (`POST`) and the row already made is NOT written again - nobody touched
     * it after the press made it (owner, 20.10.2026, ADL „Čuvanje događaja šalje samo
     * trke koje su promenjene"). Until that day the retry corrected it by its own
     * address (`PUT`). A row the retry did not recognise as the race it had made would be
     * sent again, or deleted, and both are told from this by the line below.
     */
    let racePosts = 0
    const THE_FIRST_RACE_MADE = 987654

    answering = (path, init) => {
      if (path !== '/api/races' || (init?.method ?? 'GET') !== 'POST') {
        return null
      }

      racePosts += 1

      /* Trka za dečji osmeh (2014, event 32) carries two races of a length, so the
         copy opens the table already holding two new rows and neither press has to
         touch it. The first is accepted under an identity chosen here rather than
         left to the floor's own counter, so the retry can be measured by name; the
         second is refused for a reason that has nothing to do with the first, so
         the press is a PARTIAL failure and not a clean refusal of everything. */
      return racePosts === 1
        ? new Response(
            JSON.stringify({ id: THE_FIRST_RACE_MADE, eventDate: '', eventSlug: '' }),
            { status: 201, headers: { 'content-type': 'application/json' } },
          )
        : refused('theDistanceIsNotKeptExactly')
    }

    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji?kopija=32', 'superadmin')

    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    /* Both rows are here without either press ever touching the table, which is
       what makes this the copy's path and not the served table's. */
    expect(screen.getAllByLabelText(/^Dužina/)).toHaveLength(2)

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* The reason stands under the table, beside the race (owner, 03.10.2026). */
    await screen.findAllByRole('alert')

    expect(screen.getByRole('list', { name: 'Trke koje nisu sačuvane' })).toHaveTextContent(
      'Dužina nije upisana u obliku koji portal čuva.',
    )
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

    const beforeRetry = watching.asked.length

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    const onRetry = whereItWrote(watching.asked.slice(beforeRetry))
      .filter((one) => one.includes('/api/races'))
      .sort()

    expect(
      onRetry,
      `the retry over the races of a copy: ${onRetry.join(', ')}`,
    ).toEqual(['POST /api/races'])
    expect(
      whereItWrote(watching.asked.slice(beforeRetry)).some((one) =>
        one.includes(String(THE_FIRST_RACE_MADE)),
      ),
      'the retry wrote the race the first press had just made',
    ).toBe(false)
  }, SLOW)

  it('keeps the address the route filed it under, not the one the rule would build', async () => {
    /**
     * THE ROUTE DECIDES THE ADDRESS, AND THIS SCREEN WRITES DOWN WHAT IT SAID.
     *
     * <p>Two homes hold one rule: `entityForms.addressOfEvent` here and
     * `EventAddress.keptOrRebuilt` on the server. They agree today and nothing made them,
     * so a mutation that read the address out of the local rule instead of off the answer
     * survived the whole package - both homes give the same string, so no case could tell.
     *
     * <p>What tells them apart is a route that answers something the rule would not build.
     * That is not a hypothetical: the address is the server's to decide, and the day it
     * decides differently - a collision resolved on its side, an imported shape the rule
     * cannot make - the screen must draw what really stands rather than what it guessed.
     *
     * <p>Read on the SECOND save, which is where a kept address shows: the confirmation is
     * drawn from the record the form was opened on, so the first save is what puts the
     * route's answer into the list and the second is what reads it back.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.find((one) => !kindHasRaces(one.kind)),
      'an event with no races',
    )
    const itsOwn = 'adresa-koju-je-server-dao-2099'

    answering = (path, init) =>
      path.startsWith('/api/events/') && init?.method === 'PUT'
        ? new Response(JSON.stringify({ id: mine.id, slug: itsOwn }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.type(search, mine.name)

    const shown = formatShortDate(mine.date, 'sr-Latn')
    const find = async () =>
      must(
        (await table('Događaji'))
          .getAllByRole('row')
          .slice(1)
          .find(
            (each) =>
              (each.textContent ?? '').includes(mine.name) &&
              (each.textContent ?? '').includes(shown),
          ),
        `the row for ${mine.name} on ${shown}`,
      )

    await user.click(within(await find()).getByRole('button', { name: `Otvori: ${mine.name}` }))
    await user.type(await screen.findByLabelText(/^Opis događaja/), 'prva izmena')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    /* Opened again, so the form is handed the record this visit has written, and saved
       again without touching the name or the day - which is what "keep the address"
       means on both sides of the wire. */
    await user.click(within(await find()).getByRole('button', { name: `Otvori: ${mine.name}` }))
    await user.type(await screen.findByLabelText(/^Opis događaja/), ' i druga')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(
      await screen.findByRole('status', { name: 'Sačuvano' }),
      'the screen kept the address its own rule builds and threw away the route s',
    ).toHaveTextContent(itsOwn)
  }, SLOW)

  it('shows the address the save will leave, not the one the rule would build', async () => {
    /* Fifteen pairs of events in the history share a name inside one year, so
       their address carries the month as well, which the rule cannot build. The
       save keeps it; the form and the confirmation were showing the rule's
       answer, so an administrator copying a link before saving copied one that
       answers nowhere. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const carried = must(
      events.find((one) => one.slug !== eventSlug(one.name, one.date)),
      'an event whose address carries more than the rule builds',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    await user.type(await screen.findByLabelText(/Pretraga/), carried.name)

    const row = must(
      within(await screen.findByRole('table', { name: 'Događaji' }))
        .getAllByRole('row')
        /* By the day, because the two of that name in that year are what put
           the month in the address in the first place. The list writes a date
           the way this language does. */
        .find((one) =>
          (one.textContent ?? '').includes(
            `${Number(carried.date.slice(8))}. ${Number(carried.date.slice(5, 7))}. ${carried.date.slice(0, 4)}.`,
          ),
        ),
      'the row of that event',
    )

    await user.click(within(row).getByRole('button', { name: /^Otvori/ }))

    const form = within(await screen.findByRole('form', { name: /Izmena događaja/ }))

    /* Not on the form: the row went off it on 11.08.2026, because there was
       nothing anybody could do about it there. It is still written on every
       save, and the confirmation is where it is read. */
    expect(form.queryByText(carried.slug)).toBeNull()

    await user.click(form.getByRole('button', { name: 'Sačuvaj' }))

    const said = await screen.findByRole('status', { name: 'Sačuvano' })

    expect(said).toHaveTextContent(carried.slug)
  })

  it('refuses to save a second event onto an address one already answers at', async () => {
    /* The rule itself is held in clash.test; what is held here is that the screen
       asks it, and asks it about the other events rather than about the one being
       saved. Given an empty list the check is inert and the copy goes through;
       given a list that includes the record itself, no event can ever be saved
       again. Both passed everything until this. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const one = must(
      events.find((each) => each.date > '2027-01-01'),
      'an event ahead of us',
    )
    const day = `${one.date.slice(8, 10)}${one.date.slice(5, 7)}${one.date.slice(0, 4)}`

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), one.name)
    await user.type(screen.getByLabelText(/^Datum/), day)
    await user.type(screen.getByLabelText(/^Mesto/), one.city)
    await user.selectOptions(screen.getByLabelText(/^Vrsta događaja/), 'race')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(
      await screen.findByText(/Događaj sa tim nazivom već postoji te godine/),
    ).toBeVisible()
    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()

    /* And it goes through in another year, so the refusal is about the address
       and not about saving. Another day of the same year is the same address
       since 10.08.2026, which is the whole point: an event put off a week keeps
       everything that is joined to it. */
    const date = screen.getByLabelText(/^Datum/)

    await user.clear(date)
    await user.type(date, '15062028')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByText(/Događaj sa tim nazivom već postoji te godine/)).toBeNull()
    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
  })

  it('lets an event be saved again without moving it', async () => {
    /* The other direction: an event compared against itself can never be saved,
       and every edit to any event is refused. */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    const rows = await table('Događaji')
    const first = at(rows.getAllByRole('row'), 1)
    /* The cell of the name carries the line a telephone reads under it (the day, the town, the races and
       the kind), so the name is read off the cell's title rather than off all of its text. */
    const named = must(within(first).getAllByRole('cell')[1]?.querySelector('[title]')?.textContent, 'the event')

    await user.click(within(first).getByRole('button', { name: `Otvori: ${named}` }))

    const city = await screen.findByLabelText(/^Mesto/)

    await user.clear(city)
    await user.type(city, 'Vranje')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
  })

  it('holds the measurements as numbers, because they are typed into the row', async () => {
    /* Every table on the portal writes a number the way this language writes one:
       a climb of 7120 metres as „7.120" and a distance as „42,20". This one does
       not, and that is the cost of the owner's change on 23.08.2026: the cells are
       boxes somebody types into, and a box holds the number it will be saved as.
       „42,20" typed into a number box is not a number at all.

       Said out loud rather than discovered: what a member reads is the event's own
       page, and that one still writes them this language's way
       (`pages/EventDetail.tsx`, held by its own tests). What is read here is a
       working screen, by whoever is entering the calendar. */
    const user = setupUser()
    const races = await loadResource<Race[]>('races')
    const steep = must(
      races.find((race) => race.ascentM >= 1000),
      'a race with a climb over a thousand metres',
    )
    const events = await loadResource<BtlEvent[]>('events')
    const its = must(
      events.find((one) => one.id === steep.eventId),
      'the event that race is run at',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), its.name)

    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find((each) => (each.textContent ?? '').includes(formatShortDate(its.date, 'sr-Latn'))),
      'that event in the list',
    )

    await user.click(within(row).getByRole('button', { name: `Otvori: ${its.name}` }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const climbs = screen.getAllByLabelText(/^Uspon/)

    expect(
      climbs.some((box) => inputElement(box).value === String(steep.ascentM)),
      'the climb is not in the row as the number it will be saved as',
    ).toBe(true)
    /* And nothing in the row is written with a thousands separator, which would be
       a value no number box could take back. */
    expect(climbs.every((box) => !inputElement(box).value.includes('.'))).toBe(true)
  })

  it('says so where an event has none yet', async () => {
    /* The ordinary state of an event entered a fortnight before its distances
       are known, not a fault. Entered here rather than looked for, because every
       generated event has races: an event with none is exactly what somebody
       makes on this screen. */
    const user = setupUser()

    /* A fortnight before the day the event is entered for, said out loud rather
       than left to the machine. The list of events with nothing searched for
       carries only what is still ahead (`AdminEvents.tsx`, `one.date >= today`),
       so read on a day after 1 June 2027 this case would look for a row that
       screen no longer draws - and it would start doing that on its own, with
       nothing changed but the date. */
    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, '2027-05-18')

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Trka bez trka')
    await user.type(screen.getByLabelText(/^Datum/), '01062027')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')
    /* Already chosen, and left as it is: a new event is a race until somebody
       says otherwise (owner, 10.08.2026), so entering a calendar of a hundred
       races does not mean answering the same question a hundred times. */
    expect(screen.getByLabelText(/^Vrsta događaja/)).toHaveValue('race')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const rows = await table('Događaji')
    const made = must(
      rows
        .getAllByRole('row')
        .slice(1)
        .find((row) => (row.textContent ?? '').includes('Trka bez trka')),
      'the event that was just entered',
    )

    await user.click(within(made).getByRole('button', { name: /^Otvori:/ }))

    expect(await screen.findByText('Ovaj događaj još nema nijednu trku.')).toBeVisible()
  })

  /** Goes back to the list and opens the first event again, which is what somebody
   *  adding races to one event over two sittings does. Off the list already on the
   *  screen rather than by rendering a second time, or what the save left behind is
   *  not what is read. */
  async function openAgain(user: Pressing) {
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const again = await table('Događaji')

    await user.click(within(at(again.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })
  }

  /** Adds `how many` rows to the open event and gives each a length, then saves. */
  async function addRaces(user: Pressing, howMany: number, from: number) {
    for (let each = 0; each < howMany; each += 1) {
      await user.click(screen.getByRole('button', { name: 'Nova trka' }))
      await fill(user, lastRow(), { km: String(from + each) })
    }

    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
  }

  it('hands every race made in a press a number nothing else answers to', async () => {
    /* THE COUNTER GOES DOWN, and a press that makes more than one race has to go
       down with it (`admin/raceIds.ts`, `nextIdentity`). Stepped up by one, the
       second race of a press walked straight back into the numbers taken, and the
       third reached `1`, which is a race the portal serves.

       Asked again for each row over what the press has already handed out, which
       is the shape `pages/event/EventActions.tsx` keeps for the same work: what
       `create` writes is not in this render's list of races, so a press that reads
       the list once and steps through it is reading a list of everything except
       what it is doing.

       **Three in one press and then two more**, because the two halves fail
       differently and either can be right while the other is not: three in one
       press is what reaches a number the file serves, and a second press is what
       walks back into the first one's.

       Read off the session rather than off the table. Two races under one number
       are two rows on the screen just the same, each drawn with its own name,
       until somebody changes one of them; the number itself is what is wrong, and
       this is where it is written. */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, <Saved />)

    const listed = await table('Događaji')

    await user.click(within(at(listed.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })
    await addRaces(user, 3, 31)
    await openAgain(user)
    await addRaces(user, 2, 41)

    /**
     * EVERY ONE OF THEM MADE, AND NOT ONE OF THEM ADDRESSED.
     *
     * <p>The question this case asks did not change and the place it is answered did.
     * It used to read the identities the SCREEN counted out, because the screen handed
     * them out itself (`admin/raceIds.ts`, counting down from nought), and it held them
     * against the served file so that a made race could never take a number the portal
     * already answers to.
     *
     * <p>Nothing counts an identity here any more: `POST /api/races` answers with the one
     * the database chose, so „two races under one number" is not a thing this side can
     * get wrong. What it CAN still get wrong is sending a `PUT` - writing over a race
     * that already exists instead of making a new one - and that is what five presses of
     * „Nova trka" over two saves must never do.
     */
    /* The ones that were MADE. A save writes every row of the event, so the races it
       already had go out as `PUT /api/races/{id}` beside these; counting those in would
       be counting the event's own mornings as though this press had entered them. */
    const made = whereItWrote(watching.asked).filter((one) => one === 'POST /api/races')

    expect(made, 'five races were entered over two presses').toHaveLength(5)
  })

  it('leaves every race entered over two presses standing as its own race', async () => {
    /* The same fault from the side somebody would meet it on, and the one that says
       why the number matters at all: the overlay of changes is keyed by it
       (`session/context.ts`, `recordKey`), so two races under one number are ONE
       record to every change there is. Save the event once more and whatever the
       screen holds for either of them is written over both.

       **Read off the lengths, which is what the four were entered with and the one
       thing about a race this screen lets a case name.** Measured under the fault:
       two presses of two, and what comes back is 31, 31, 32, 41 - the second race
       of the second press has lost the length somebody typed into it and answers as
       a copy of a race from the press before. The name is the same fault one field
       along, which is where review met it: a race renamed in the table renames two.

       **Held against the lengths the event had before, not against a number written
       down here.** The event out of the file brings a race of its own; what is being
       asked is that four presses of „Nova trka" leave four more races, each still
       its own. */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin')

    const listed = await table('Događaji')

    await user.click(within(at(listed.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const lengths = () =>
      rowsOfRaces()
        .map((row) => inputElement(within(row).getByLabelText(/^Dužina/)).value)
        .sort()

    const before = lengths()

    await addRaces(user, 2, 31)
    await openAgain(user)
    await addRaces(user, 2, 41)
    await openAgain(user)

    expect(lengths()).toEqual([...before, '31', '32', '41', '42'].sort())
  }, SLOW)
})

/**
 * The country an event is in, which no screen shows.
 *
 * It stopped being a field on 10.08.2026 and became the second half of the town
 * beside it (forms/types.ts). Nothing on any screen draws it, so an event
 * filed in the wrong country looks exactly like one filed in the right country,
 * and the first version of this went in carrying the word "undefined": the
 * layer that turns a form into a record walks the fields, and the country is
 * not one. Read here out of what the session was told to save, through the
 * screen and the keyboard, because a test that hands the record layer a country
 * of its own proves only that the record layer can copy a value.
 */
/**
 * EVERY COMPETITION THAT IS SERVED IS OFFERED, AND NOTHING IS HIDDEN FROM EITHER
 * SCREEN (PDL P15a, owner 22.09.2026).
 *
 * **What stood here until 24.09.2026 was the opposite claim, and it was a guard
 * over a decision that had been overturned.** Both screens filtered a row at
 * `btl-${SEASON}` off their lists, on the reading that the portal's own league was
 * a row of this table like any other and had to be kept out of it. The owner
 * settled the shape instead: „Balkanska trkačka liga je globalno takmičenje ... Ne
 * kreira se i ne moderira", and „BTL ne treba da se čuva na isti način kao ostale
 * lige jer je potpuno drugačiji koncept." So `league` is the table of the
 * competitions that run ALONGSIDE, no such row exists or will, and a filter against
 * one is dead logic resting on a wrong assumption.
 *
 * **This is what is asked in its place, and its floor is the file rather than a
 * list.** Every league the portal is served is named on both screens - so a filter
 * put back, on that address or on any other, takes a row off one of them and fails
 * here. The names come out of `/api/leagues` and are never written down in this
 * file: a list typed here would go quietly short the day the data changed, which is
 * the fault the guard it replaces was made of.
 */
describe('nothing is filtered off the list of competitions', () => {
  it('names every league that is served, on the administration screen', async () => {
    const leagues = await loadResource<League[]>('leagues')

    expect(leagues.length).toBeGreaterThan(1)

    renderAt('/sr/administracija/lige', 'superadmin')

    const rows = await table('Lige (administracija)')
    const words = rows.getAllByRole('row').map((one) => one.textContent ?? '')

    for (const league of leagues) {
      expect(words.some((one) => one.includes(league.name))).toBe(true)
    }
  }, SLOW)

  it('and on the public one, season by season', async () => {
    const leagues = await loadResource<League[]>('leagues')
    const seasons = [...new Set(leagues.map((one) => one.season))]

    expect(seasons.length).toBeGreaterThan(1)

    for (const season of seasons) {
      const { unmount } = renderAt(`/sr/lige?sezona=${season}`)

      /* Since 21.11.2026 a competition is named twice where a season has more than one, by its card
         and by the way to its table on that card (PDL „Strana „Lige” se radi po predlogu B”), so
         every link that names it is read rather than the one. */
      for (const league of leagues.filter((one) => one.season === season)) {
        const named = await screen.findAllByRole('link', { name: new RegExp(league.name) })

        expect(named.length).toBeGreaterThan(0)

        for (const one of named) {
          expect(one).toBeVisible()
        }
      }

      unmount()
    }
  }, SLOW)

  /**
   * AND THE ONE CASE THAT CAN ACTUALLY BITE THE FILTER THAT WAS TAKEN OUT.
   *
   * **The two cases above are clean and they are not enough, and that was measured rather
   * than argued (review, 24.09.2026).** They read every league the portal is served and
   * require each on both screens, which fails for a filter against a league that IS there -
   * but the filter that was removed was against `btl-${SEASON}`, and no row of the served
   * data answers at that address. Put back exactly as it stood, it changes nothing and both
   * cases above stay green. A guard that cannot fail on the thing it was written about is
   * not guarding it.
   *
   * **So the address is served.** PDL P15a settles that no such row will be written -
   * „Balkanska trkačka liga ... se ne kreira i ne moderira" - and this case is not a claim
   * that one will be. It is the other half of that decision: `league` is the table of the
   * competitions that run alongside, the route refuses no address (which is written down as
   * a boundary in `LeagueWriteApi`), so a row that ends up at that address is an ordinary
   * row and the portal must not be built to hide it. Hiding it is precisely the assumption
   * the owner overturned.
   */
  it('lists a competition at the address the old filter was written against', async () => {
    const real = globalThis.fetch
    const served = [
      { id: 1, slug: 'druga-2027', name: 'Druga liga 2027', season: 2027, rules: '', prizes: '',
        eventIds: [], raceIds: [] },
      { id: 2, slug: `btl-${SEASON}`, name: 'Liga na toj adresi', season: SEASON, rules: '',
        prizes: '', eventIds: [], raceIds: [] },
    ]

    clearResourceCache()
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).replace(/\?lang=[a-z]+$/, '').endsWith('/api/leagues')
        ? new Response(JSON.stringify(served), { status: 200 })
        : real(input))

    renderAt('/sr/administracija/lige', 'superadmin')

    const rows = await table('Lige (administracija)')

    expect(rows.getAllByRole('row').map((one) => one.textContent ?? '').join(' '))
      .toContain('Liga na toj adresi')

    cleanup()
    clearResourceCache()
    renderAt(`/sr/lige?sezona=${SEASON}`)

    for (const one of await screen.findAllByRole('link', { name: /Liga na toj adresi/ })) {
      expect(one).toBeVisible()
    }

    globalThis.fetch = real
    clearResourceCache()
  }, SLOW)
})

/**
 * The form a new event is entered on (owner, 11.08.2026).
 *
 * Four changes in one breath, and each of them is a thing that used to be asked
 * for and is not any more, or the other way round.
 */
describe('what the form for a new event asks for', () => {
  async function openNew() {
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin')
    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))

    return user
  }

  it('does not ask for an organiser, which the portal follows nowhere', async () => {
    await openNew()

    expect(screen.queryByLabelText(/^Organizator/)).toBeNull()
  })

  it('does not show the address, which the portal makes for itself', async () => {
    /* It is still made and still saved (entityForms.ts, `addressOfEvent`); what
       went is the row on the form, which was a line nobody could act on. */
    await openNew()

    expect(screen.queryByText(/^Adresa događaja/)).toBeNull()
  })

  it('asks whether the event is featured, and opens on no', async () => {
    await openNew()

    const featured = screen.getByLabelText(/^Istaknuto/)

    expect(featured).toHaveValue('no')
    expect([...selectElement(featured).options].map((one) => one.textContent)).toEqual([
      'Ne',
      'Da',
    ])
  })

  it('opens on Serbia, and takes the country from a town that is in the codebook', async () => {
    /* Two halves of one answer, in one row: the town is typed and the country
       is chosen, and a town the codebook knows fills both. */
    const user = await openNew()
    const country = screen.getByLabelText(/^Država/)

    expect(country).toHaveValue('RS')

    await user.type(screen.getByLabelText(/^Mesto/), 'Zagre')
    await user.click(
      within(await screen.findByRole('listbox', { name: 'Ponuđena mesta' })).getByRole('option', {
        name: /^Zagreb/,
      }),
    )

    expect(country).toHaveValue('HR')
  })

  it('leaves the country to be chosen for a town the codebook has never heard of', async () => {
    /* A race in a hamlet of two hundred people. What must not happen is that it
       keeps the country of whatever town was chosen before it. */
    const user = await openNew()

    await user.type(screen.getByLabelText(/^Mesto/), 'Zagre')
    await user.click(
      within(await screen.findByRole('listbox', { name: 'Ponuđena mesta' })).getByRole('option', {
        name: /^Zagreb/,
      }),
    )
    await user.clear(screen.getByLabelText(/^Mesto/))
    await user.type(screen.getByLabelText(/^Mesto/), 'Divčibare')

    /* Emptied, and on the screen: the country of a town the codebook does not
       have is chosen by hand, and nothing stands there for the form to save that
       nobody chose (owner, 20.10.2026; it was left as it was from 11.08.2026). */
    expect(screen.getByLabelText(/^Država/)).toHaveValue('')
    expect(screen.getByLabelText(/^Država/)).toBeEnabled()

    await user.selectOptions(screen.getByLabelText(/^Država/), 'RS')

    expect(screen.getByLabelText(/^Država/)).toHaveValue('RS')
  })

  it('offers the races before anything is saved, and saves them with the event', async () => {
    /* Owner, 23.08.2026: „kad se pravi novi događaj, isto treba da dodajem trke pre
       nego što sačuvam sve odjednom". The table stands under the form from the
       moment it opens, on an event that does not exist yet, and one press writes
       both.

       It used to be the other way round: a race could be hung only on a record
       that already had an identity, so the moderator saved, went back to a list of
       eleven hundred, and found the event they had made a moment ago. */
    const user = await openNew()

    expect(screen.getByRole('button', { name: 'Nova trka' })).toBeVisible()

    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Trka sa trkama')
    await user.type(screen.getByLabelText(/^Datum/), '01062027')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const rows = screen.getAllByLabelText(/^Dužina/)

    /* The row opened on the day the form above is showing. */
    expect(must(screen.getAllByLabelText(/^Datum, /)[0], 'the day of the race')).toHaveValue(
      '01/06/2027',
    )

    await user.type(must(rows[0], 'the length of the race'), '21.1')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()

    /* And the race is under the event rather than merely announced. „Sačuvano" is
       what the form says about itself, and it says it whether or not the rows were
       written: measured 23.08.2026, an `alsoSave` that skipped an event with no
       races of its own lost every row and the screen still said it was saved. The
       list is opened again and the event reopened, because that is the only thing
       that reads the record back. */
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))
    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), 'Trka sa trkama')

    const found = within(await screen.findByRole('table', { name: 'Događaji' }))

    await user.click(
      within(at(found.getAllByRole('row'), 1)).getByRole('button', { name: /^Otvori:/ }),
    )
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    expect(
      screen.getAllByLabelText(/^Dužina/).map((one) => inputElement(one).value),
      'the race entered beside the new event was not written under it',
    ).toEqual(['21.1'])
  })

  it('takes a race with no name at all, since the length is what names it', async () => {
    /* A race is known by how long it is (owner, 11.08.2026), so nothing asks for a
       name; the row has no box for one. */
    const user = await openNew()

    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Trka bez imena')
    await user.type(screen.getByLabelText(/^Datum/), '02062027')
    await user.type(screen.getByLabelText(/^Mesto/), 'Niš')
    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const under = within(screen.getByRole('region', { name: /^Trke na događaju/ }))

    expect(under.queryByLabelText(/^Naziv/), 'a race is asked for a name').toBeNull()

    await user.type(
      must(screen.getAllByLabelText(/^Dužina/)[0], 'the length of the race'),
      '21.1',
    )
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(await screen.findByRole('status', { name: 'Sačuvano' })).toBeVisible()
  })
})

describe('the country an event is filed in', () => {
  /** One town out of the list the place field offers. Asked for by the name the
   *  list carries, because the portal has other listboxes open at once (the
   *  language menu is one) and "the listbox" is not one thing. */
  async function townOffered(named: string): Promise<HTMLElement> {
    const list = await screen.findByRole('listbox', { name: 'Ponuđena mesta' })

    return within(list).getByRole('option', { name: new RegExp(`^${named}`) })
  }

  /** The control that opens one event's record.
   *
   * Found by its date as well as its name: a race is run every year under the
   * same name, so "the row saying Fruškogorski maraton" is a dozen rows, and
   * the first one is not the one whose country was read. */
  async function openRow(event: BtlEvent, user: Pressing): Promise<HTMLElement> {
    /* Searched for first: the screen shows sixty rows of eleven hundred, and
       an event from 2010 is not among them. */
    await table('Događaji')
    await user.type(screen.getByLabelText(/^Pretraga/), event.name)

    const rows = await table('Događaji')
    const day = formatShortDate(event.date, 'sr-Latn')
    const mine = must(
      rows
        .getAllByRole('row')
        .slice(1)
        .find((row) => {
          const words = row.textContent ?? ''

          return words.includes(event.name) && words.includes(day)
        }),
      `the row for ${event.name} on ${day}`,
    )

    return within(mine).getByRole('button', { name: `Otvori: ${event.name}` })
  }

  /** A server in front of the floor for the length of each case, watching and answering
   *  nothing, so what the screen sent can be read back. Stopped after every one of them:
   *  `serverThat` puts `globalThis.fetch` back only when it is told to, and a case that
   *  left it standing would be watching the next one. */
  let watching: ReturnType<typeof serverThat>

  beforeEach(() => {
    watching = serverThat(() => null)
  })

  afterEach(() => {
    watching.stop()
  })

  /**
   * WHAT THE ROUTE WAS TOLD ABOUT ONE RECORD, by whatever names it.
   *
   * <p>It read the session overlay until 28.09.2026 (`test/saved.tsx`), because that is
   * where this screen kept what it wrote. It sends now, so the same sentence is read off
   * the request - `name=value` in the same shape, deliberately, so these three cases kept
   * every word they were asking about and changed only where they look.
   *
   * <p>Found by a substring of the whole line, which covers both halves without a second
   * helper: a new event is named by something in its BODY (the name somebody typed) and a
   * changed one by its identity in the ADDRESS (`PUT /api/events/123`).
   */
  function told(what: string): string {
    return must(
      whatWasSent(watching.asked).find((one) => one.includes(what)),
      `something sent for ${what}`,
    )
  }

  it('comes with the town that was picked, on an event being entered', async () => {
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, <Saved />)

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Trka sa mestom')
    await user.type(screen.getByLabelText(/^Datum/), '01062027')

    /* Picked out of the codebook rather than typed whole, because picking is
       what carries the country. */
    await user.type(screen.getByLabelText(/^Mesto/), 'Zagre')
    await user.click(await townOffered('Zagreb'))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(told('Trka sa mestom')).toContain('country=HR')
  })

  it('changes with the town, on an event being edited', async () => {
    /* The fault this guards is written on the field itself: a race in Beograd
       edited into Zagreb would be filed in Serbia, and no screen would say so. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const serbian = must(
      events.find((one) => one.country === 'RS' && one.city !== ''),
      'an event in Serbia',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, <Saved />)

    await user.click(await openRow(serbian, user))
    await user.clear(screen.getByLabelText(/^Mesto/))
    await user.type(screen.getByLabelText(/^Mesto/), 'Zagre')
    await user.click(await townOffered('Zagreb'))
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(told(String(serbian.id))).toContain('country=HR')
  })

  it('stays as it was where the town was not touched', async () => {
    /* The other half, and the one a fix for the first half breaks: saving a
       form that nobody typed a town into must not blank the country it came
       with. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const serbian = must(
      events.find((one) => one.country === 'RS' && one.city !== ''),
      'an event in Serbia',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, <Saved />)

    await user.click(await openRow(serbian, user))
    /* Any change at all, so the save is a save: the organiser field went off
       this form on 11.08.2026 (owner), and what is under test here is the
       country beside the town rather than any particular field. */
    await user.type(screen.getByLabelText(/^Naziv događaja/), ' i prijatelji')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })

    expect(told(String(serbian.id))).toContain('country=RS')
  })
})

/**
 * WHAT A COMPETITION'S ADDRESS IS REFUSED FOR BY THE FORM, and only that.
 *
 * <p>A league is filed under an id nobody sees and answers at an address somebody chose:
 * `runtrace-2027` is not what the rule would make of "RunTrace liga 2027". So the form
 * asks for it, like a written page, rather than deriving it from the name, which would
 * take the address away from everyone who has it (PENDING, and the rule for teams and
 * events of 03.08.2026).
 *
 * <p><b>THREE CASES STOOD HERE AND ARE IN `admin/adminLeagues.test.tsx` SINCE
 * 25.09.2026</b>, which is the day this screen stopped writing into the session and began
 * calling `LeagueWriteApi` (PDL P28c point 2). They were: a competition entered by hand
 * answering at its address, an address another competition already holds, and a
 * competition saved again on its own address. Every one of them is now an answer from the
 * ROUTE rather than from a list this browser happens to hold, so they are measured where
 * there is a server to answer them, and they are not measured twice.
 *
 * <p>What is left here is what the FORM decides on its own and never sends: a required
 * field left empty, and an address that is not shaped like one.
 */
describe('the address of a league', () => {
  it('is not saved without one, since a league without an address is at /liga/', async () => {
    /* The whole of what this rule is for. Without it the address saves empty,
       the list draws a link to /liga/, and the league is the one thing the
       portal cannot answer with. */
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nova liga' }))
    await user.type(screen.getByLabelText(/^Naziv lige/), 'Liga bez adrese')
    await user.type(screen.getByLabelText(/^Sezona/), '2027')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    expect(screen.getByLabelText(/^Adresa/)).toHaveAccessibleDescription(/obavezno/)
  })

  it('takes only what an address may be made of', async () => {
    /* Lower case, digits and dashes. A capital or a space is not refused for
       tidiness: the address is what the portal answers at, and a value that
       cannot stand in one is a league nobody reaches. */
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nova liga' }))
    await user.type(screen.getByLabelText(/^Naziv lige/), 'Vojvođanska liga 2027')
    await user.type(screen.getByLabelText(/^Adresa/), 'BTL 2027')
    await user.type(screen.getByLabelText(/^Sezona/), '2027')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    expect(screen.queryByRole('status', { name: 'Sačuvano' })).toBeNull()
    /* The complaint itself, and on the address. Matched against the words the
       hint under the field uses, this passed whether or not anything was wrong:
       the hint is part of what describes the field either way. */
    expect(screen.getByLabelText(/^Adresa/)).toHaveAccessibleDescription(
      /nije u očekivanom obliku/,
    )
  })

  it('refuses a dash at either end and two of them together, as the schema does', async () => {
    /* THE THREE SHAPES THE FORM LET THROUGH UNTIL 25.09.2026, and it is measured rather
       than tidy. It carried `^[a-z0-9-]+$` while `league_slug_shape` (V14, line 47) and
       `LeagueWriteApi.AN_ADDRESS` both carry `^[a-z0-9]+(-[a-z0-9]+)*$`, so `zimska-`,
       `-zimska`, `zimska--2027` and a bare `-` passed the field and met the route. Two
       different expressions for one question, which is the same three-answers-to-one
       shape PDL P15a point 1 settled for the season: the route decides and the form
       agrees with it.

       The sentence for `theAddressIsNotShaped` stays on the screen all the same, because
       the form is the floor and never the decision (`admin/leagueWrites.ts`). */
    const user = setupUser()

    renderAt('/sr/administracija/lige', 'superadmin')

    await user.click(await screen.findByRole('button', { name: 'Nova liga' }))
    await user.type(screen.getByLabelText(/^Naziv lige/), 'Zimska liga')
    await user.type(screen.getByLabelText(/^Sezona/), '2027')

    for (const shape of ['zimska-', '-zimska', 'zimska--2027', '-']) {
      const address = screen.getByLabelText(/^Adresa/)

      await user.clear(address)
      await user.type(address, shape)
      await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

      expect(screen.queryByRole('status', { name: 'Sačuvano' }), shape).toBeNull()
      expect(screen.getByLabelText(/^Adresa/), shape).toHaveAccessibleDescription(
        /nije u očekivanom obliku/,
      )
    }

    /* And the shape the schema does take still goes through the field, so the four above
       are refused for what they are rather than by a rule that refuses everything. */
    const address = screen.getByLabelText(/^Adresa/)

    await user.clear(address)
    await user.type(address, 'zimska-2027')

    expect(screen.getByLabelText(/^Adresa/)).not.toHaveAccessibleDescription(
      /nije u očekivanom obliku/,
    )
  }, SLOW)
})

describe('teams', () => {
  it('shows each team with its organiser and its head count', async () => {
    renderAt('/sr/administracija/timovi', 'superadmin')

    const rows = await table('Timovi (administracija)')
    expect(rows.getAllByRole('columnheader').map((one) => one.textContent)).toContain(
      'Organizator',
    )
    expect(rows.getAllByRole('row').length).toBeGreaterThan(1)
  })

  it('is closed to a competitor', async () => {
    renderAt('/sr/administracija/timovi', 'competitor')

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Timovi')
  })
})

describe('leagues', () => {
  it('marks a league that carries no events', async () => {
    renderAt('/sr/administracija/lige', 'superadmin')

    const rows = await table('Lige (administracija)')

    /* WAITED FOR, SINCE 28.09.2026, and the wait is the change rather than an accident of
       timing. The cell counts the DAYS OF THE RACES the competition counts, which is what the
       box under the row counts and what the row was not counting on the day the owner read
       „Bez događaja" over a box listing four races. That answer needs the races and the
       events, and the names and the seasons in this table come out of a file a thousand times
       smaller, so the table is drawn before the count can be worked out.

       The generated file leaves every one of its three competitions counting no race at all -
       it names nineteen days between them and not one race - so what is asked here is that at
       least one says so, which is the state this case has always been about. */
    expect((await rows.findAllByText('Bez događaja')).length).toBeGreaterThan(0)
  })

  it('no longer asks whether a league groups by category', async () => {
    /* It did until 31.08.2026, when the owner settled that there is one ranking
       and it is by gender („Lige treba da imaju poredak samo po polu. Ne želim
       dodatna pravila", said „globalno!"). A column offering a yes and a no is a
       question, and a question with one answer is a way to write the wrong one.

       Held as a column that must not come back, because a setting deleted with
       nothing holding it is a setting somebody restores while tidying: the record
       lost the field, so the way back is to add it, and then this fails first. */
    renderAt('/sr/administracija/lige', 'superadmin')

    const rows = await table('Lige (administracija)')

    expect(rows.queryAllByText(/^Da$|^Ne$/)).toEqual([])
    expect(rows.queryByText('Po kategorijama')).toBeNull()
  })

  it('is closed to a competitor', async () => {
    renderAt('/sr/administracija/lige', 'competitor')

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Lige')
  })
})

describe('the written pages', () => {
  it('lists every page with its address', async () => {
    renderAt('/sr/administracija/strane', 'superadmin')

    const rows = await table('Statične strane')
    expect(rows.getByRole('link', { name: '/pravilnik' })).toBeVisible()
  })

  it('says the content is not edited through the portal, instead of a control that wrote nowhere', async () => {
    /* Replaces "changes a title in place" (removed 27.09.2026): the cell that
       test typed into is gone along with every other control that wrote,
       because none of them ever reached a route and never will (ADL.md,
       resolved 18.09.2026). What is measured instead is the sentence that took
       their place (`AdminPricing.tsx`'s `admin.pricingFixed` is the same shape,
       for the same reason), and that every one of the four controls that used
       to write here is gone rather than merely quiet: brought any one of them
       back, or taken the sentence away again, is what this is meant to catch. */
    renderAt('/sr/administracija/strane', 'superadmin')

    const rows = await table('Statične strane')

    expect(screen.getByText('Sadržaj ovih strana se ne uređuje kroz portal.')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Nova strana' })).not.toBeInTheDocument()
    expect(rows.queryByRole('button', { name: /^Otvori:/ })).not.toBeInTheDocument()
    expect(rows.queryByRole('button', { name: /^Obriši:/ })).not.toBeInTheDocument()
    expect(rows.queryByRole('button', { name: /^Naslov:/ })).not.toBeInTheDocument()
  })

  it('is closed to a competitor', async () => {
    renderAt('/sr/administracija/strane', 'competitor')

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent(
      'Statične strane',
    )
  })

  it('lists a page that has no sections yet, with an empty heading rather than being left off', async () => {
    /* The read side of what the New-page form used to prove empty-handed before
       it was removed 27.09.2026 (AdminPages.tsx, `pageRows`'s own comment: „A page
       that has not been written yet has no sections at all, and is listed with an
       empty heading rather than being left off"). Server data does not carry this
       shape today - all four written pages have at least one section - so it is
       made here rather than found, the same way the deleted form-test made it. */
    /* The address carries the language since 28.09.2026 (`/api/pages?lang=sr`), so this looks
       for the resource rather than for the end of the address. */
    const real = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) =>
      String(input).includes('/api/pages')
        ? new Response(
            JSON.stringify([{ slug: 'nova', title: 'Nova strana', language: 'sr', sections: [] }]),
            { status: 200 },
          )
        : real(input))

    try {
      renderAt('/sr/administracija/strane', 'superadmin')

      const rows = await table('Statične strane')
      const row = must(rows.getByText('Nova strana').closest('tr'), 'the row for the new page')
      const cells = within(row).getAllByRole('cell')

      // Naslov, Adresa, Naslov prve sekcije, Sekcija, in that order.
      expect(cells).toHaveLength(4)
      expect(at(cells, 2).textContent).toBe('')
      expect(at(cells, 3)).toHaveTextContent('0')
    } finally {
      globalThis.fetch = real
    }
  })
})

/** Makes a copy of an event the way the button on its own page does: the same
 *  name and the same day, so the same address (event/EventActions.tsx). */
function Copy({ of }: { of: BtlEvent }) {
  const { create } = useSession()

  return (
    <button
      type="button"
      onClick={() =>
        create('events', `${of.id}-kopija-1`, {
          name: of.name,
          date: `${of.date.slice(8, 10)}/${of.date.slice(5, 7)}/${of.date.slice(0, 4)}`,
          city: of.city,
          country: of.country,
          kind: of.kind,
        })
      }
    >
      kopiraj
    </button>
  )
}

/** What the session has been told to remove, drawn beside the screen that tells
 *  it. The only way to see a race that is no longer anywhere: nothing on the
 *  portal draws a race outside its event, which is the whole reason the deletion
 *  has to carry them. */

describe('an event that is deleted', () => {
  /** What the screen told the routes. It filed session deletions until 28.09.2026; the
   *  event goes through its own route now and the schema takes the rest. */
  let watching: ReturnType<typeof serverThat>
  /** What the server answers, so one case can leave a read hanging without taking the
   *  watcher apart. Put back to "let the floor have it" before every case. */
  let answering: (
    path: string,
    init: RequestInit | undefined,
  ) => Response | Promise<Response> | null

  beforeEach(() => {
    answering = () => null
    watching = serverThat((path, init) => answering(path, init))
  })

  afterEach(() => {
    watching.stop()
  })

  /** The row of one event, found by its name AND its day: the same race is run every
   *  year, so a dozen rows carry that name and only one of them is this morning. */
  async function rowOf(event: BtlEvent, user: Pressing): Promise<HTMLElement> {
    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.clear(search)
    await user.type(search, event.name)

    const shown = formatShortDate(event.date, 'sr-Latn')

    return must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(event.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      `the row for ${event.name} on ${shown}`,
    )
  }

  /** How many results really hang off an event, counted the way the database counts them:
   *  through its races, which is what `result_race_fk` cascades from. */
  function racesUnder(event: BtlEvent, races: Race[]): number {
    return races.filter((race) => race.eventId === event.id).length
  }

  function resultsUnder(event: BtlEvent, races: Race[], scored: Result[]): number {
    const its = new Set(races.filter((race) => race.eventId === event.id).map((race) => race.id))

    return scored.filter((one) => its.has(one.raceId)).length
  }

  /**
   * The sentence the sheet says under the name of the event: the LAST paragraph of its body, because the
   * name is the first and an event's name can carry digits of its own (`pages/admin/DeleteSheet.tsx`).
   * It was read off the button that confirmed, through `aria-describedby`, while the question was a row.
   */
  async function askedWith(): Promise<string> {
    const paragraphs = Array.from((await theSheet('Obriši događaj?')).querySelectorAll('.prompt__body p'))

    return must(paragraphs.at(-1), 'the sentence under the name').textContent ?? ''
  }

  it('says how many results go with it, and each event says its own number', async () => {
    /**
     * THE OWNER'S DECISION OF 28.09.2026, chosen between three outcomes he was priced: the
     * button works at once, and the number is said before the deletion is sent. What stood
     * here instead held the button back until the whole file of results had arrived.
     *
     * <p><b>Two events with different numbers, which is what makes this a claim at all.</b>
     * The number could come from three places that all look right on one event: the results
     * of THIS event, the results of the whole portal, or the count of its races. Measured on
     * one event, any source that happened to agree would pass. Measured on two that
     * disagree, only the right one answers both.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scored = await loadResource<Result[]>('results')
    const counted = events
      .map((one) => ({ event: one, under: resultsUnder(one, races, scored) }))
      /* And never an event whose races and results are the same number, so the races said beside them have a place
         of their own to be wrong in. */
      .filter((one) => one.under > 0 && one.under !== racesUnder(one.event, races))
    const fewest = must(
      counted.reduce((so, one) => (one.under < so.under ? one : so)),
      'an event with results',
    )
    const most = must(
      counted.reduce((so, one) => (one.under > so.under ? one : so)),
      'an event with more results',
    )

    expect(
      fewest.under,
      'the two events carry the same number, so no source can be told from another',
    ).not.toBe(most.under)

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    for (const { event, under } of [fewest, most]) {
      const row = await rowOf(event, user)
      /* AND ITS RACES BESIDE THEM (owner, 25.10.2026, „imenuje i trke i rezultate"), in their own place in the
         sentence: on an event whose two numbers differ, a sentence with one count in both places, or the two the
         wrong way round, is a different sentence. */
      const raced = racesUnder(event, races)

      expect(raced, 'one number cannot tell the races from the results').not.toBe(under)

      await user.click(within(row).getByRole('button', { name: `Obriši: ${event.name}` }))

      expect(
        await askedWith(),
        `the question does not carry the ${String(raced)} races and the ${String(under)} results of this event`,
      ).toMatch(new RegExp(`^Ovim brišeš i ${String(raced)} trk[aue] i ${String(under)} rezultata?\\.$`))

      /* Put away again, so the next event is asked from the same place. */
      await sayNo(user, 'Obriši događaj?')
    }
  }, SLOW)

  it('counts the results through the races of the event and not through its address', async () => {
    /**
     * THE CLAIM OF `AdminEvents.tsx` THAT HAD NO CASE (PENDING „Tvrdnja „broj se broji kroz TRKE, ne kroz
     * adresu" nema cuvara"): a result names its event by address as well as by race, and the database takes
     * the results that hang off the RACES. Measured over the shipped data the two counts never differ (no
     * two events answer at one address, and a copy is moved to the next season before it is saved), which
     * is why counting by address passed every case: the data cannot tell them apart.
     *
     * <p>So this case makes the data tell them apart. Seven results are added to the served file that
     * carry the ADDRESS of the event asked about and the race of another event. Counted through its races
     * the event keeps its own number; counted through its address it would say seven more, over results the
     * deletion does not take. Whether that arrangement can happen in production is not the question the
     * count answers: it is what the count is made of.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scored = await loadResource<Result[]>('results')
    const asked = must(
      events
        .map((one) => ({ event: one, under: resultsUnder(one, races, scored) }))
        .find((one) => one.under > 0 && one.under !== racesUnder(one.event, races)),
      'an event with results',
    )
    const elsewhere = must(
      scored.find((one) => !races.some((race) => race.id === one.raceId && race.eventId === asked.event.id)),
      'a result of another event',
    )
    const padded = [
      ...scored,
      ...Array.from({ length: 7 }, (_, index) => ({
        ...elsewhere,
        id: 900_000 + index,
        eventSlug: asked.event.slug,
      })),
    ]

    /* The file was read above to choose the event, so the visit holds the real one: it is dropped, or the screen
       would never ask the server for the padded file and the case would measure nothing. */
    clearResourceCache('results')
    answering = (path) =>
      path === '/api/results'
        ? new Response(JSON.stringify(padded), { status: 200, headers: { 'content-type': 'application/json' } })
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const row = await rowOf(asked.event, user)

    await user.click(within(row).getByRole('button', { name: `Obriši: ${asked.event.name}` }))

    expect(
      padded.filter((one) => one.eventSlug === asked.event.slug).length,
      'the address would have said more than the races',
    ).toBeGreaterThan(asked.under)
    expect(await askedWith()).toMatch(
      new RegExp(`^Ovim brišeš i ${String(racesUnder(asked.event, races))} trk[aue] i ${String(asked.under)} rezultata?\\.$`),
    )

    await sayNo(user, 'Obriši događaj?')
  }, SLOW)

  it('draws no race of its own when the route made one and named no identity', async () => {
    /**
     * THE WRITE HAPPENED AND THERE IS NOTHING TO ADDRESS IT BY.
     *
     * <p>`POST /api/races` answers 201 with the identity the database chose, and that is
     * the whole of what a row can then be drawn under. An answer of another shape is read
     * as "no identity here" rather than asserted into one (ADL A14, `raceWrittenIn`), so
     * the race is NOT put into this visit's list: a row drawn under a number nobody handed
     * out is the fault this change closes, one table along.
     *
     * <p>The press still confirms, because it is still true: the event is written and so is
     * the race. What the screen cannot do is show the race before it reads the file again,
     * and it drops the cache in the same breath so the next mount does.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(
      events.filter((one) => one.kind === 'race').at(-1),
      'an event that is a race',
    )

    answering = (path, init) =>
      path === '/api/races' && init?.method === 'POST'
        ? new Response(JSON.stringify({ made: true }), {
            status: 201,
            headers: { 'content-type': 'application/json' },
          })
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const row = await rowOf(mine, user)

    await user.click(within(row).getByRole('button', { name: `Otvori: ${mine.name}` }))
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    const was = screen.getAllByLabelText(/^Dužina/).length

    await user.click(screen.getByRole('button', { name: 'Nova trka' }))

    const rows = screen.getAllByLabelText(/^Dužina/)

    await user.type(must(rows[rows.length - 1], 'the row just added'), '10')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))

    /* It confirms, because the event and the race really were written. */
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))
    await user.click(
      within(await rowOf(mine, user)).getByRole('button', { name: `Otvori: ${mine.name}` }),
    )
    await screen.findByRole('heading', { name: /^Trke na događaju/ })

    expect(
      screen.getAllByLabelText(/^Dužina/).length,
      'a race was drawn under a number nobody handed out',
    ).toBe(was)
  }, SLOW)

  it('says why the route refused a deletion, beside the row it was pressed on', async () => {
    /* A deletion that did not happen must not read as one that did. The row stays, the
       reader is told in his own language, and the sentence is beside the row he pressed
       rather than somewhere that would be about one of sixty. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const mine = must(events.at(-1), 'an event')

    answering = (path, init) =>
      path.startsWith('/api/events/') && init?.method === 'DELETE'
        ? answeredWith(404)
        : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const row = await rowOf(mine, user)

    await user.click(within(row).getByRole('button', { name: `Obriši: ${mine.name}` }))
    await sayYes(user, 'Obriši događaj?')

    expect(within(row).getByRole('alert')).toBeVisible()
    /* And the row is still there, because nothing was deleted. */
    expect(within(row).getByRole('button', { name: `Otvori: ${mine.name}` })).toBeVisible()
  }, SLOW)

  it('takes an event made in this visit out of both stores when it is deleted', async () => {
    /**
     * OUT OF THE CREATIONS AS WELL AS INTO THE DELETIONS, and the second alone is not
     * enough.
     *
     * <p>An event entered during this visit is held as a CREATION and one that was served
     * is filtered out by a DELETION. Written into the second only, the row somebody just
     * made would go on standing - `recordsOf` reads deletions past the SERVED records
     * alone - and he would press Delete on it again, against an event the server has
     * already forgotten.
     */
    const user = setupUser()

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    await user.click(await screen.findByRole('button', { name: 'Novi događaj' }))
    await user.type(screen.getByLabelText(/^Naziv događaja/), 'Trka koja se briše')
    await user.type(screen.getByLabelText(/^Datum/), '01062027')
    await user.type(screen.getByLabelText(/^Mesto/), 'Zagre')
    /* Picked out of the codebook, which is what carries the country beside the town. */
    await user.click(
      within(await screen.findByRole('listbox', { name: 'Ponuđena mesta' })).getByRole('option', {
        name: /^Zagreb/,
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await screen.findByRole('status', { name: 'Sačuvano' })
    await user.click(screen.getByRole('button', { name: 'Nazad na spisak' }))

    const search = await screen.findByPlaceholderText('Naziv ili mesto')

    await user.type(search, 'Trka koja se briše')

    const made = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find((each) => (each.textContent ?? '').includes('Trka koja se briše')),
      'the event just entered',
    )

    await user.click(within(made).getByRole('button', { name: 'Obriši: Trka koja se briše' }))
    await sayYes(user, 'Obriši događaj?')

    expect(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .filter((each) => (each.textContent ?? '').includes('Trka koja se briše')),
      'the event this visit made went on standing after it was deleted',
    ).toEqual([])
  }, SLOW)

  it('sends nothing on the first press, and only on the second', async () => {
    /* The question is two presses because nothing brings any of it back, and a number said
       in it is only worth saying if it arrives BEFORE the deletion does. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scored = await loadResource<Result[]>('results')
    /* NEVER THE FIRST EVENT THE FILE CARRIES, and that is a measurement rather than
       neatness: a mutation that addressed `/api/events/1` instead of the row pressed
       SURVIVED this case, because the first event with results is id 1 and the two
       values were the same string. The one furthest down the list shares nothing with
       a number written out by hand. */
    const mine = must(
      events.filter((one) => resultsUnder(one, races, scored) > 0).at(-1),
      'an event with results',
    )

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const row = await rowOf(mine, user)

    await user.click(within(row).getByRole('button', { name: `Obriši: ${mine.name}` }))

    expect(whereItWrote(watching.asked), 'the first press already deleted it').toEqual([])

    await sayYes(user, 'Obriši događaj?')

    expect(whereItWrote(watching.asked)).toEqual([`DELETE /api/events/${String(mine.id)}`])
  }, SLOW)

  it('says the number is not known yet rather than guessing one, and still deletes', async () => {
    /**
     * THE SECOND STATE OF THE AXIS, and the one the decision does not name.
     *
     * <p>The results are the largest file the portal has and this screen draws without
     * waiting for it, so a press can land before it is here. Three things could be said
     * then and the decision itself refuses two: an approximate number is what "pita sa
     * brojem" rules out, and nought is a lie in the one direction that costs something -
     * it says nothing will be lost.
     *
     * <p>So the question says the number is not known, and the button still works, which
     * is the half of the decision that replaced the waiting. A file on its way and a file
     * that failed get one sentence between them, because to somebody about to press they
     * are the same fact: the portal cannot tell him the number at this moment.
     */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scored = await loadResource<Result[]>('results')
    /* NEVER THE FIRST EVENT THE FILE CARRIES, and that is a measurement rather than
       neatness: a mutation that addressed `/api/events/1` instead of the row pressed
       SURVIVED this case, because the first event with results is id 1 and the two
       values were the same string. The one furthest down the list shares nothing with
       a number written out by hand. */
    const mine = must(
      events
        .filter((one) => resultsUnder(one, races, scored) > 0)
        /* Whose races are not as many as its results, so the one number said is the races' and nothing else's. */
        .filter((one) => resultsUnder(one, races, scored) !== racesUnder(one, races))
        .at(-1),
      'an event with results',
    )

    clearResourceCache()
    /* Never answered rather than refused, because that is the state that really happens:
       the file is a million and a half bytes and this screen does not wait for it. */
    answering = (path) =>
      path.startsWith('/api/results') ? new Promise<Response>(() => null) : null

    renderAt('/sr/administracija/dogadjaji', 'superadmin', null, undefined, null, null)

    const row = await rowOf(mine, user)

    await user.click(within(row).getByRole('button', { name: `Obriši: ${mine.name}` }))

    const words = await askedWith()

    /* The races are this screen's to count at once and are named (owner, 25.10.2026); the results are not, and the one
       number in the sentence is the races'. */
    const raced = racesUnder(mine, races)

    expect(raced, 'one number cannot tell the races from the results').not.toBe(resultsUnder(mine, races, scored))
    expect(words, 'a number was invented while the file was still on its way').toMatch(
      new RegExp(`^Ovim brišeš i ${String(raced)} trk[aue], a broj rezultata koji odlaze još nije poznat\\.$`),
    )

    /* And the deletion is not held back, which is the whole of what changed. */
    await sayYes(user, 'Obriši događaj?')

    expect(whereItWrote(watching.asked)).toEqual([`DELETE /api/events/${String(mine.id)}`])
  }, SLOW)

  it('takes its races with it, since nothing shows a race outside its event', async () => {
    /* This is what used to leave an orphan: the race screen kept showing a race
       whose event was gone, because it was the one place a race could be seen at
       all. There is no such place now (owner, 06.08.2026), so a race left behind
       would be a record nobody can reach.

       Read off the session and not off a screen. The row goes whether or not the
       cascade runs, so the list of events proved nothing; and a record entered
       again under the same name is handed a new identity (entityForms.ts,
       `idFor`), so the races could not be made to reappear under it either. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scoredAt = await loadResource<Result[]>('results')
    /* NEVER THE FIRST EVENT THE FILE CARRIES, and that is a measurement rather than
       neatness: a mutation that addressed `/api/events/1` instead of the row pressed
       SURVIVED this case, because the first event with results is id 1 and the two
       values were the same string. The one furthest down the list shares nothing with
       a number written out by hand. */
    const one = must(
      events
        .filter(
          (each) =>
            races.some((race) => race.eventId === each.id) &&
            scoredAt.some((result) => result.eventSlug === each.slug),
        )
        .at(-1),
      'an event that has both races and results',
    )
    const its = races.filter((race) => race.eventId === one.id).map((race) => race.id)

    expect(its.length).toBeGreaterThan(0)

    render(
      <ClockProvider>
        <I18nProvider locale="sr">
          <MemoryRouter initialEntries={['/sr/administracija/dogadjaji']}>
            <RoleProvider initialRole="superadmin" initialModerator={null}>
              <SessionProvider>
                <Routes>
                  <Route path="/sr/administracija/dogadjaji" element={<AdminEvents />} />
                </Routes>
              </SessionProvider>
            </RoleProvider>
          </MemoryRouter>
        </I18nProvider>
      </ClockProvider>,
    )

    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), one.name)

    /* By the name and the day both: the same race is run every year, so eight
       rows carry that name and only one of them is this morning. */
    const shown = formatShortDate(one.date, 'sr-Latn')
    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(one.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      'that event in the list',
    )

    await user.click(within(row).getByRole('button', { name: `Obriši: ${one.name}` }))
    await sayYes(user, 'Obriši događaj?')

    /**
     * ONE STATEMENT TAKES ALL OF IT, AND THAT IS WHAT IS MEASURED NOW.
     *
     * <p>This case used to read the session, where the screen filed a deletion for the
     * event, one for each of its races and one for each of their results - because
     * nothing else would have. `DELETE /api/events/{id}` is a single statement and the
     * schema cascades the rest: `race_event_fk` from the event, `result_race_fk` from
     * the race.
     *
     * <p><b>So the claim is stronger than it was, not weaker.</b> „Every race went" is
     * satisfied by a screen that walks them; „exactly one request went, and it named the
     * event" is only satisfied by one that leaves them to the database. A loop put back
     * here falls over on the second half.
     */
    const wrote = whereItWrote(watching.asked)

    expect(scoredAt.filter((each) => each.eventSlug === one.slug).length).toBeGreaterThan(0)
    expect(wrote, 'the event was not deleted through its own route').toEqual([
      `DELETE /api/events/${String(one.id)}`,
    ])
  })

  it('takes the results too when an event is saved as something with no races', async () => {
    /* Saving an event as a gathering or a training deletes the races it had (owner,
       23.08.2026: „u to čuvanje spada i brisanje svih trka koje su bile povezane").
       The results of those races are not named in that sentence, and they are taken
       as well, because the portal already does it at both of its other mass
       deletions and says why: a result of a race that does not exist goes on
       counting in the standing and in the boards.

       Measured by a round before this was here: an event with twelve races saved as
       a gathering deleted all twelve and left thirteen results behind. */
    const user = setupUser()
    const events = await loadResource<BtlEvent[]>('events')
    const races = await loadResource<Race[]>('races')
    const scoredAt = await loadResource<Result[]>('results')
    const one = must(
      events.find(
        (each) =>
          each.kind === 'race' &&
          races.some((race) => race.eventId === each.id) &&
          scoredAt.some((result) => result.eventSlug === each.slug) &&
          !events.some((other) => other.id !== each.id && other.slug === each.slug),
      ),
      'a race with both races and results, answering at an address of its own',
    )
    const its = races.filter((race) => race.eventId === one.id).map((race) => race.id)
    const scored = scoredAt.filter((each) => each.eventSlug === one.slug).map((each) => each.id)

    expect(its.length).toBeGreaterThan(0)
    expect(scored.length).toBeGreaterThan(0)

    /* A DATA ROUTER, as the portal has (`app/App.tsx`), and no longer a plain one: the form of an event
       holds the reader while its save is out, and what holds him is the router's own refusal, which
       only a data router has (`admin/BlocksLeaving.tsx`). The other two mounts of this screen in this
       file never open the form, so they keep the plain one they had. */
    render(
      <ClockProvider>
        <I18nProvider locale="sr">
          <RoleProvider initialRole="superadmin" initialModerator={null}>
            <SessionProvider>
              <RouterProvider
                router={createMemoryRouter(
                  [{ path: '/sr/administracija/dogadjaji', element: <AdminEvents /> }],
                  { initialEntries: ['/sr/administracija/dogadjaji'] },
                )}
              />
            </SessionProvider>
          </RoleProvider>
        </I18nProvider>
      </ClockProvider>,
    )

    await user.type(await screen.findByPlaceholderText('Naziv ili mesto'), one.name)

    const shown = formatShortDate(one.date, 'sr-Latn')
    const row = must(
      (await table('Događaji'))
        .getAllByRole('row')
        .slice(1)
        .find(
          (each) =>
            (each.textContent ?? '').includes(one.name) &&
            (each.textContent ?? '').includes(shown),
        ),
      'that event in the list',
    )

    await user.click(within(row).getByRole('button', { name: /^Otvori/ }))

    const form = within(await screen.findByRole('form', { name: /^Izmena događaja/ }))

    await user.selectOptions(form.getByLabelText(/^Vrsta događaja/), 'gathering')
    await user.click(screen.getByRole('button', { name: 'Sačuvaj' }))
    await sayYesToTheSave(user)
    await screen.findByRole('status', { name: 'Sačuvano' })

    /**
     * EVERY RACE THROUGH ITS OWN ROUTE, AND THE RESULTS ARE NOT NAMED AT ALL.
     *
     * <p>Saving an event as a gathering deletes the races it had (owner, 23.08.2026: „u to
     * čuvanje spada i brisanje svih trka koje su bile povezane"), a race at a time, because
     * no route empties an event in one go. The results of those races used to be deleted
     * here beside them; `result_race_fk` cascades from the race, so each
     * `DELETE /api/races/{id}` already takes its own.
     */
    const wrote = whereItWrote(watching.asked)

    expect(scored.length).toBeGreaterThan(0)
    expect(
      wrote.filter((one) => one.startsWith('DELETE /api/races/')).sort(),
      'a race stayed under an event that has no races',
    ).toEqual(its.map((race) => `DELETE /api/races/${String(race)}`).sort())
    expect(
      wrote.filter((one) => one.includes('/api/results')),
      'the screen deleted results the database was already taking',
    ).toEqual([])
  })
})
