import {
  aKindChosen,
  allFinished,
  boundsOf,
  isChanged,
  isWrong,
  measuresOf,
  aDayChosen,
  aStartTyped,
  followingTheDay,
  newRaceRow,
  RACE_CELLS,
  rowsOf,
  sentenceFor,
  startingTogether,
  storedRow,
  takesACutoff,
  BOUNDS,
  whatIsMissing,
  whyWrong,
  type RaceCell,
  type RaceRow,
  type WhatIsWrong,
} from './raceRows'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fieldDate } from '../../forms/dateField'
import { RACE_KINDS, type Race } from '../../data/types'
import en from '../../i18n/en.json'
import sr from '../../i18n/sr.json'
import { translate } from '../../i18n/translate'
import { first, must } from '../../test/at'

/** A race as the store keeps one, with only what a row reads off it. */
function race(id: number, date: string, distanceKm: number): Race {
  return {
    id,
    eventId: 1,
    name: 'Trka',
    renamed: false,
    date,
    kind: 'length' as const,
    startTime: '',
    cutoffSeconds: 0,
    endsAt: '',
    startsAt: '',
    limitSeconds: 0,
    distanceKm,
    ascentM: 120,
    descentM: 140,
    category: 'short',
    dots: ['short'],
  }
}

const row = (over: Partial<RaceRow> = {}): RaceRow => ({
  place: 'entered-1',
  id: '',
  name: 'Trka',
  renamed: false,
  date: '17/10/2026',
  kind: 'length',
  limitHours: '',
  distanceKm: '10',
  ascentM: '',
  descentM: '',
  start: '',
  cutoffHours: '',
  copied: false,
  ...over,
})

describe('the races of an event while they are being entered', () => {
  it("opens in the owner's order, the longest first and the day not asked", () => {
    /* PDL P6, 18.10.2026 (`data/raceOrder.ts`): by the length, the longest first, and the day is
       not a key. Entered in neither that order nor the order of the days, so the sort is what puts
       them right: the shortest is the earliest, and a list that asked the day first or the length
       rising would open on it. */
    const rows = rowsOf(
      [race(3, '2026-10-17', 5), race(1, '2026-10-18', 21.1), race(2, '2026-10-17', 10)],
      fieldDate,
    )

    expect(rows.map((one) => one.id)).toEqual(['1', '2', '3'])
    expect(rows[0]?.date).toBe('18/10/2026')
    expect(rows[0]?.distanceKm).toBe('21.1')
  })

  it('opens the races of a length first, then the timed ones by how long they last, then the free', () => {
    /* The kinds and the limit, which the length alone cannot order: a timed race and a free one
       carry a length of nought. Handed in with the free race first and the timed ones in neither
       order, so a table that ordered by the length would open on them as they came. */
    const rows = rowsOf(
      [
        { ...race(1, '2026-10-17', 0), kind: 'free' as const },
        { ...race(2, '2026-10-17', 0), kind: 'time' as const, limitSeconds: 6 * 3600 },
        { ...race(3, '2026-10-17', 10) },
        { ...race(4, '2026-10-17', 0), kind: 'time' as const, limitSeconds: 24 * 3600 },
      ],
      fieldDate,
    )

    expect(rows.map((one) => one.id)).toEqual(['3', '4', '2', '1'])
  })

  it('asks for the day and the length, and for nothing else', () => {
    /* Owner, 23.08.2026: „uspon i spust nisu obavezni, jer ako su prazni tumače se
       kao 0/0". A flat road race is entered that way and always was. */
    expect(whatIsMissing(row())).toBeUndefined()
    expect(whatIsMissing(row({ ascentM: '', descentM: '' }))).toBeUndefined()
    expect(whatIsMissing(row({ date: '' }))).toBe('date')
    expect(whatIsMissing(row({ date: '31/02/2026' })), 'a day that is not a day').toBe('date')
    expect(whatIsMissing(row({ distanceKm: '' }))).toBe('distanceKm')
    /* Nought passes „not empty" and is not a distance, and the whole standing is
       worked out from it. */
    expect(whatIsMissing(row({ distanceKm: '0' }))).toBe('distanceKm')
  })

  it('keeps a measurement inside what a race can be', () => {
    /* The bounds the race's own form carried until 23.08.2026, which nearly went
       with it. `min` on a number box is decoration here: the form is `noValidate`
       and nothing reads `checkValidity`, so a round measured a climb of minus five
       hundred metres saved on the real screen. The formula then works out a profile
       nobody ran: `Le = L + (5×AP + 2×AN)/1000` with a negative climb takes
       two and a half kilometres off the effective length. */
    expect(whatIsMissing(row({ ascentM: '-500' }))).toBe('ascentM')
    expect(whatIsMissing(row({ descentM: '-1' }))).toBe('descentM')
    expect(whatIsMissing(row({ distanceKm: '9999999' }))).toBe('distanceKm')
    expect(whatIsMissing(row({ distanceKm: '0.05' })), 'fifty metres is not a race').toBe(
      'distanceKm',
    )
    expect(whatIsMissing(row({ ascentM: '30001' }))).toBe('ascentM')

    /* And the ends of the range are inside it. */
    expect(whatIsMissing(row({ distanceKm: '0.1' }))).toBeUndefined()
    expect(whatIsMissing(row({ distanceKm: '1000' }))).toBeUndefined()
    expect(whatIsMissing(row({ ascentM: '30000', descentM: '0' }))).toBeUndefined()
    /* Empty is nought for a climb and a fall, and nought is inside the range. */
    expect(whatIsMissing(row({ ascentM: '', descentM: '' }))).toBeUndefined()
    /* Something that is not a number at all is refused rather than read as one. */
    expect(whatIsMissing(row({ ascentM: 'sto' }))).toBe('ascentM')
  })

  /**
   * „21,1" IS HOW A LENGTH IS WRITTEN HERE, AND THIS IS WHERE AN ADMINISTRATOR WRITES IT.
   *
   * <p>Owner, 02.10.2026 (`btl-produkt/PDL.md`, „Odluke iz ciscenja nalaza"): „Polje za broj
   * prima i zarez i tacku, a portal salje tacku." The length of a race is typed into this
   * table and not into a form, so the comma has to be read here as it is on every form: to
   * the bounds as the number it is, a tenth of a kilometre being the floor.
   */
  it('reads a measure written with a comma as the number it is', () => {
    expect(whatIsMissing(row({ distanceKm: '21,1' }))).toBeUndefined()
    expect(whatIsMissing(row({ distanceKm: '0,1' }))).toBeUndefined()
    expect(whatIsMissing(row({ distanceKm: '0,05' }))).toBe('distanceKm')
  })

  /**
   * AND THE CLIMB AND THE FALL ARE WHOLE METRES, BECAUSE THE SERVER KEEPS THEM WHOLE.
   *
   * <p>`RaceWriteApi.Upsert` reads both as `Integer` and `race.ascent_m` is an `integer`, and the
   * race's own definition says so (`admin-trka.form.json`, `"integer": true`, held to the route
   * by `forms/wholeNumbers.test.ts`). „1.200" is twelve hundred metres written with a separator
   * for the thousands as often as it is one point two, and either reading is quietly another
   * climb; refused, the administrator types it again. The coordinator's reasoning, not the
   * owner's words.
   */
  it('refuses a separator in the climb and the fall, and takes a whole number', () => {
    expect(whatIsMissing(row({ ascentM: '1.200' }))).toBe('ascentM')
    expect(whatIsMissing(row({ descentM: '1,200' }))).toBe('descentM')
    expect(whatIsMissing(row({ ascentM: '1200', descentM: '1200' }))).toBeUndefined()
    expect(isWrong(row({ ascentM: '540,5' }), 'ascentM')).toBe(true)
  })

  it('holds the save back until every row is finished', () => {
    /* Owner: „validacija mi ne da da nastavim dalje dok svaki red nema sve obavezne
       podatke". One press writes the event and all of its races, so one unfinished
       row is the whole press refused. */
    expect(allFinished([row(), row({ distanceKm: '21.1' })])).toBe(true)
    expect(allFinished([row(), row({ distanceKm: '' })])).toBe(false)
    /* An event with no races at all is finished: one is entered a fortnight before
       its distances are known, and that is the ordinary state of it. */
    expect(allFinished([])).toBe(true)
  })

  it('takes a second race of the same length on the same morning', () => {
    /* Refused until 23.08.2026, on the reasoning that a race has no name of its own
       so two of 42,2 km on one morning are two entries nothing tells apart. The
       owner said that day: „u teoriji dve trke iste dužine mogu biti na istom
       događaju, čak mogu imati iste i vertikalne nagibe, ali to se retko dešava.
       Zavisi od staze koja se trči. Nemoj to da zabranjuješ."

       So the portal takes it. What tells two such races apart is the name the
       seventh round gives every race (PDL, 23.08.2026), not a rule that says one of
       them cannot exist. */
    expect(allFinished([row(), row()])).toBe(true)
    /* Down to the climb and the fall as well, which the owner named. */
    expect(allFinished([row({ ascentM: '250' }), row({ ascentM: '250' })])).toBe(true)
    /* What is still refused is a row that is not a race: no day, or no length. */
    expect(allFinished([row(), row({ distanceKm: '' })])).toBe(false)
  })

  it('reads a name of nothing but spaces as no name at all', () => {
    /* A name is what a race is picked out by, so „   " is not one: it looks answered
       and is not. Measured by a sweep on 23.08.2026: taking the `trim` out of all
       three places that read the name walks through 2151 tests, and a race saves
       under a name nobody can see.

       Both ends, because the row is asked twice: once to refuse the press, and once
       to write the record. */
    expect(whatIsMissing(row({ name: '   ' }))).toBe('name')
    expect(allFinished([row({ name: '   ' })])).toBe(false)
    /* And what is written is the name without the spaces around it, so „ Trka " and
       „Trka" are one race and not two. */
    expect(storedRow(row({ name: '  Trka  ' }), 'evt').name).toBe('Trka')
    /* And the cell says the same thing the press says. Asked of the other three and
       not of this one, the two answers drifted apart: the press refused a name of
       three spaces and the cell that carried it reported itself fine. A round
       measured that, and this line is the reason it cannot come back. */
    expect(isWrong(row({ name: '   ' }), 'name')).toBe(true)
  })

  it('opens a new row as a race of a length, in a word the portal knows', () => {
    /* The words this row carries are words `data/raceLabel.ts` reads back, and
       nothing between the two checks them. Written into the table where it used to
       be, `kind: 'ludilo'` passed the whole package (measured 30.08.2026), so it
       lives here where a case reads it.

       Both halves. „It is one of the three" alone would pass on a row that opened
       as a timed race, and a table with no column for a limit would then refuse
       to save a race whose limit nobody can set. */
    const fresh = newRaceRow('Događaj', '17/10/2026', [])

    expect(RACE_KINDS).toContain(fresh.kind)
    expect(fresh.kind).toBe('length')
    expect(fresh.limitHours).toBe('')
  })

  it('gives every row a place of its own, which a copy of the row keeps and a saved identity does not change', () => {
    /* `place` is what the table keys a row by (`EventRaces.tsx`), so the press that hands a row its
       identity must not move it, and two rows of one table must not share it. */
    const one = newRaceRow('Događaj', '17/10/2026', [])
    const other = newRaceRow('Događaj', '17/10/2026', [])
    const served = rowsOf([race(3, '2026-10-17', 5), race(1, '2026-10-18', 21.1)], fieldDate)

    expect(new Set([one.place, other.place, ...served.map((each) => each.place)]).size).toBe(4)
    expect({ ...one, id: '77', name: 'Drugo' }.place).toBe(one.place)
  })

  it('asks a length only of a race that fixes one', () => {
    /* A timed race and a free race carry nought, which is outside the bounds on
       purpose. Without this the table would refuse a length neither of them has,
       and the event holding one could not be saved at all: `allFinished` is what
       `AdminEvents` asks before it writes anything.

       The climb and the fall are still asked for, because a course has both
       whichever way it is run, and that half is asked here too so the exemption
       cannot quietly widen to every measurement on the row. */
    const timed = row({ kind: 'time', limitHours: '24', distanceKm: '0' })

    expect(whatIsMissing(timed)).toBeUndefined()
    expect(allFinished([timed])).toBe(true)
    /* A free race draws no measure at all (owner, 17.10.2026) and a timed one draws only its
       duration (owner, 16.10.2026), so neither is refused for a climb it has no cell for; only a
       race of a length draws the climb (below). */
    expect(whatIsMissing(row({ kind: 'free', ascentM: '-5' }))).toBeUndefined()
    expect(whatIsMissing(row({ ascentM: '-5' }))).toBe('ascentM')

    /* And a race of a length is asked for one exactly as before. */
    expect(whatIsMissing(row({ distanceKm: '0' }))).toBe('distanceKm')
  })

  it('hands a timed race back as it found it, through the row and out again', () => {
    /* Saving an event writes every row back over the race it came from
       (`AdminEvents.tsx`: `editRecord(row.id, storedRow(row, written))`), and it
       does that for races that already exist as well as for ones typed here. This
       table asks for a length and knows nothing of the other two kinds, so the row
       has to carry them or the save deletes them.

       Measured on 30.08.2026 before the row carried them, and on the record
       rather than on the screen: a race read into a row and written back out of
       it came back `kind: "length"` with a limit of nought, so its name would have
       gone from „24 h" to „0,0 km" and the limit the formula scores it against
       would be gone. The screen is measured by its own case
       (`pages/timedRace.test.tsx`), because the two halves refuse in different
       places and a sentence about one of them said the other. */
    const timed: Race = {
      ...race(4, '2026-09-19', 0),
      kind: 'time',
      limitSeconds: 86_400,
    }
    const back = storedRow(first(rowsOf([timed], (iso) => iso)), 'evt')

    expect(back.kind).toBe('time')
    expect(back.limitSeconds).toBe('86400')
  })

  it('writes an empty climb and fall as nought', () => {
    expect(storedRow(row(), 'evt')).toEqual({
      eventId: 'evt',
      name: 'Trka',
      renamed: 'false',
      date: '2026-10-17',
      kind: 'length',
      limitSeconds: '0',
      distanceKm: '10',
      ascentM: '0',
      descentM: '0',
      startTime: '',
      cutoffSeconds: '0',
      category: 'short',
    })
    /* And what was typed, where something was. Read through `Number`, so „042" is
       stored as the number it is rather than as the digits somebody typed. */
    expect(storedRow(row({ ascentM: '042', descentM: '7' }), 'evt')).toMatchObject({
      ascentM: '42',
      descentM: '7',
    })
  })

  /* THE ONE PLACE A ROW OF THIS TABLE IS CONVERTED, AND IT SENDS THE DOT. A race is not entered
     through a form, so the door a form leaves by (`forms/records.ts`, `storedNumbers`) never
     sees it; `storedRow` is this table's door, and what it writes is what `raceUpsertFrom`
     puts on the wire. 21,1 rather than a round number, so the category read off it is the
     half marathon and a comma read as nothing would show here as well as in the length. */
  it('writes a length typed with a comma as a number with a dot, and a duration in hours and minutes as seconds', () => {
    expect(storedRow(row({ distanceKm: '21,1' }), 'evt')).toMatchObject({
      distanceKm: '21.1',
      category: 'half',
    })
    expect(
      storedRow(row({ kind: 'time', distanceKm: '', limitHours: '1:30' }), 'evt'),
    ).toMatchObject({ limitSeconds: '5400' })
  })

  it('writes the category the length says, and writes it again when the length changes', () => {
    /* A race carries a category (`data/types.ts`) and it is the length and nothing
       else, by the exact value and with no tolerance (PDL P5). The table stopped
       asking for it on 23.08.2026, when the owner took the column out, and the
       writing went with the asking.

       What that cost was measured by a review: a saved record is merged over the
       one before it, so a race of 42,2 km whose length is corrected to 10 kept
       `category: 'marathon'` on the record, and the record was a marathon of ten
       kilometres. Nothing draws it wrong today, because the public screens read the
       file rather than the layer of edits; the shape of the record is what the
       database phase inherits, which is why it is written rather than left.

       Both halves, because the first alone passes on a function that writes one
       category for everything. */
    expect(storedRow(row({ distanceKm: '42.2' }), 'evt')).toMatchObject({
      distanceKm: '42.2',
      category: 'marathon',
    })
    expect(storedRow(row({ distanceKm: '10' }), 'evt')).toMatchObject({
      distanceKm: '10',
      category: 'short',
    })
    /* And on the boundary, which is where „the exact value and no tolerance" means
       something: 21,1 is a half and 21,0 is not. */
    expect(storedRow(row({ distanceKm: '21.1' }), 'evt')).toMatchObject({ category: 'half' })
    expect(storedRow(row({ distanceKm: '21' }), 'evt')).toMatchObject({ category: 'short' })
  })
})

/**
 * WHAT IS WRONG WITH ONE CELL, ASKED OF THE ONE FUNCTION EVERY READER ASKS (PENDING, the table of
 * races, review of PR 463: WCAG 3.3.1 and 3.3.3).
 *
 * <p>The table refused „1.200" in the climb and said, in the one sentence it had, that the climb
 * and the fall may stay empty and are then read as nought. An administrator who obeyed it emptied
 * the cell and saved a climb of nought. A refusal has to say WHAT is wrong with the cell it marks
 * and what to do, so the answer to „why is this cell wrong" has one home and three readers: the
 * marking of the cell (`isWrong`), the refusal of the save (`whatIsMissing`) and the sentence that
 * is drawn for it (`sentenceFor`).
 *
 * <p>The axes are the cell, the kind of race (which decides whether a cell is asked at all) and the
 * way the cell is written. A cell is asked about only where its race fixes it, so the same writing
 * is wrong in one kind and nothing in another.
 */
/**
 * THE START AND THE LIMIT OF A ROW (owner, 26.12.2026). No two rows of a case start together but where it is about that,
 * and none has the limit of another.
 */
describe('the start and the limit of a row', () => {
  it('are written as the server keeps them, whatever shape they were typed in', () => {
    expect(storedRow(row({ start: '9:', cutoffHours: '3:30' }), 'evt')).toMatchObject({ startTime: '09:00', cutoffSeconds: '12600' })
    expect(storedRow(row({ kind: 'free', distanceKm: '', start: '10:30', cutoffHours: '2:' }), 'evt')).toMatchObject({
      startTime: '10:30',
      cutoffSeconds: '7200',
    })
  })

  it('leave no limit on a race that was made one on time after it was typed, whose own is what it lasts', () => {
    const timed = row({ kind: 'time', limitHours: '6', distanceKm: '', start: '10:', cutoffHours: '900:' })

    expect(whyWrong(timed, 'cutoffHours')).toBeUndefined()
    expect(storedRow(timed, 'evt')).toMatchObject({ limitSeconds: '21600', startTime: '10:00', cutoffSeconds: '0' })
    expect(takesACutoff(timed)).toBe(false)
    expect(takesACutoff(row())).toBe(true)
    expect(takesACutoff(row({ kind: 'free' }))).toBe(true)
  })

  it('open as they are written, and a race nobody touched is not one that was changed', () => {
    const [opened] = rowsOf([{ ...race(1, '2026-10-17', 10), startTime: '09:00', cutoffSeconds: 12600 }], (day) => day)
    const [bare] = rowsOf([race(1, '2026-10-17', 10)], (day) => day)

    expect(opened).toMatchObject({ start: '09:00', cutoffHours: '3:30' })
    expect(bare).toMatchObject({ start: '', cutoffHours: '' })
  })

  it.each([
    [8400, '2:20'],
    [8388, '2:19:48'],
    [46 * 3600, '46:00'],
  ])('open a limit of %i seconds as „%s", and save it as it was', (seconds, written) => {
    const opened = first(rowsOf([{ ...race(1, '2026-10-17', 10), cutoffSeconds: seconds }], (day) => day))

    expect(opened.cutoffHours).toBe(written)
    expect(storedRow(opened, 'evt')).toMatchObject({ cutoffSeconds: String(seconds) })
    expect(isChanged(opened, { ...opened })).toBe(false)
  })

  it('change a race when either was changed, and not when an hour was only spelt another way', () => {
    const was = row({ start: '09:00', cutoffHours: '6:00' })

    expect(isChanged({ ...was, start: '9:', cutoffHours: '6:' }, was)).toBe(false)
    expect(isChanged({ ...was, start: '09:30' }, was)).toBe(true)
    expect(isChanged({ ...was, start: '' }, was)).toBe(true)
    expect(isChanged({ ...was, cutoffHours: '' }, was)).toBe(true)
  })

  it('may both be left out, and are refused where they are no hour and no limit', () => {
    expect(whyWrong(row(), 'start')).toBeUndefined()
    expect(whyWrong(row(), 'cutoffHours')).toBeUndefined()
    expect(whyWrong(row({ start: ':30' }), 'start')).toBe('notAnHour')
    expect(whyWrong(row({ start: '25:' }), 'start')).toBe('hoursPast')
    expect(whyWrong(row({ start: '9:75' }), 'start')).toBe('minutesPast')
    expect(whyWrong(row({ cutoffHours: 'šest' }), 'cutoffHours')).toBe('notALength')
    expect(whyWrong(row({ cutoffHours: '3:75' }), 'cutoffHours')).toBe('minutesPast')
    expect(whyWrong(row({ cutoffHours: '0:' }), 'cutoffHours')).toBe('outOfBounds')
    expect(whyWrong(row({ cutoffHours: '0:05' }), 'cutoffHours')).toBe('outOfBounds')
    expect(whyWrong(row({ cutoffHours: '0:06' }), 'cutoffHours')).toBeUndefined()
    expect(whyWrong(row({ cutoffHours: '200:00' }), 'cutoffHours')).toBeUndefined()
    expect(whyWrong(row({ cutoffHours: '200:01' }), 'cutoffHours')).toBe('outOfBounds')
    expect(sentenceFor('start', 'notAnHour')).toBe('admin.race.wrong.notAnHour')
    expect(boundsOf('start', 'sr')).toEqual({})
    expect(allFinished([row({ start: 'devet' })])).toBe(false)
  })

  it('are typed once for the races of a day that start together, from the first of that day', () => {
    const saturday = (place: string, start: string) => row({ place, start })
    const rows = [saturday('a', '9.00'), saturday('b', '9.00'), saturday('c', '11.15'), row({ place: 'd', date: '18/10/2026', start: '9.00' }), row({ place: 'e', date: '18/10/2026', start: '9.00' })]
    const from = (at: number) => startingTogether(rows, must(rows[at], 'a row'))

    expect(from(0)).toEqual(['b'])
    expect(from(1)).toEqual([])
    expect(from(2)).toEqual([])
    expect(from(3)).toEqual(['e'])
    expect(newRaceRow('Događaj', '18/10/2026', [...rows.slice(0, 3), row({ date: '18/10/2026', start: '12.00' })]).start).toBe('12.00')
    expect(newRaceRow('Događaj', '19/10/2026', rows).start).toBe('')
  })

  it('are one hour however it is spelt, and a box that says no hour is only itself', () => {
    const rows = [row({ place: 'a', start: '9' }), row({ place: 'b', start: '9.00' }), row({ place: 'c', start: '09:00' }), row({ place: 'd', start: '9.01' })]

    expect(startingTogether(rows, must(rows[0], 'a row'))).toEqual(['b', 'c'])

    const unread = [row({ place: 'a', start: 'devet' }), row({ place: 'b', start: 'osam' }), row({ place: 'c', start: 'devet' }), row({ place: 'd' })]

    expect(startingTogether(unread, must(unread[0], 'a row'))).toEqual(['c'])
  })

  it('are taken by a new row from the first race of its day and not from the last', () => {
    const rows = [row({ place: 'a', start: '9.00' }), row({ place: 'b', start: '11.15' })]

    expect(newRaceRow('Događaj', '17/10/2026', rows).start).toBe('9.00')
  })

  it('follow the day of a new row until one is typed into it, and no day half typed', () => {
    const others = [row({ place: 'a', start: '9.00' }), row({ place: 'b', date: '18/10/2026', start: '10.30' }), row({ place: 'c', date: '18/10/2026', start: '12.00' })]
    const fresh = row({ place: 'n', start: '9.00', startFollows: true })
    const rows = [...others, fresh]

    expect(aDayChosen(fresh, rows, '18/10/2026')).toEqual({ date: '18/10/2026', start: '10.30' })
    expect(aDayChosen(fresh, rows, '19/10/2026')).toEqual({ date: '19/10/2026', start: '' })
    expect(aDayChosen(fresh, rows, '18/10/2')).toEqual({ date: '18/10/2' })
    /* Its own hour is not the hour of the day it moves to, where it stands first in the table. */
    expect(aDayChosen(fresh, [{ ...fresh }, ...others], '18/10/2026')).toEqual({ date: '18/10/2026', start: '10.30' })
    expect(aDayChosen(fresh, [fresh, ...others], '18/10/2026')).toEqual({ date: '18/10/2026', start: '10.30' })
    expect(aDayChosen({ ...fresh, startFollows: false }, rows, '18/10/2026')).toEqual({ date: '18/10/2026' })
    expect(aDayChosen({ ...fresh, id: '7' }, rows, '18/10/2026')).toEqual({ date: '18/10/2026' })
    expect(aDayChosen(row(), rows, '18/10/2026')).toEqual({ date: '18/10/2026' })
  })
})

describe('a new row left with no hour', () => {
  const DAY = '18/10/2026'
  const follower = row({ place: 'n', date: DAY, start: '', startFollows: true })

  it('takes the hour of the first other race of the day another row is moved to, wherever it stands', () => {
    const moved = row({ place: 'm', date: DAY, start: '9.00' })
    const later = row({ place: 'l', date: DAY, start: '11.00' })
    const elsewhere = row({ place: 'e', start: '7.00' })

    expect(followingTheDay([elsewhere, follower, moved, later], DAY).map((one) => one.start)).toEqual(['7.00', '9.00', '9.00', '11.00'])
    expect(followingTheDay([elsewhere, moved, later, follower], DAY).map((one) => one.start)).toEqual(['7.00', '9.00', '11.00', '9.00'])
  })

  it('is left as it is where it was typed into, is on the server, is a copy or stands on another day', () => {
    const other = row({ place: 'm', date: DAY, start: '9.00' })
    const kept = [
      { ...follower, startFollows: false },
      { ...follower, id: '7' },
      { ...follower, startFollows: undefined },
      { ...follower, start: '8.00' },
    ]

    for (const one of kept) {
      expect(followingTheDay([other, one], DAY)).toEqual([other, one])
    }

    expect(followingTheDay([other, follower], '19/10/2026')).toEqual([other, follower])
    expect(followingTheDay([other, { ...follower, date: '18/10/2' }], '18/10/2')[1]?.start).toBe('')
  })
})

describe('a start emptied, and a new row with none ahead of another', () => {
  const DAY = '18/10/2026'
  const waiting = (place: string) => row({ place, date: DAY, start: '', startFollows: true })

  it('passes over the new rows that still have no hour, so two entered ahead of a race take its own', () => {
    const rows = [waiting('a'), waiting('b'), row({ place: 'c', date: DAY, start: '10' })]

    expect(followingTheDay(rows, DAY).map((one) => one.start)).toEqual(['10', '10', '10'])
  })

  it('gives a new row the hour of the first race of its day, and of no other', () => {
    const later = row({ place: 'c', date: DAY, start: '10' })

    expect(newRaceRow('Događaj', DAY, [waiting('a'), later]).start).toBe('')
    expect(newRaceRow('Događaj', DAY, [row({ place: 'a', date: DAY, start: '' }), later]).start).toBe('')
    expect(newRaceRow('Događaj', DAY, [row({ place: 's', date: '19/10/2026', start: '7' }), later, waiting('a')]).start).toBe('10')
  })

  it('takes no hour from another race where it was emptied for the whole day, until its day is chosen again', () => {
    const first = { ...row({ place: 'f', date: DAY, start: '' }), ...aStartTyped('') }
    const emptied = { ...waiting('n'), ...aStartTyped('') }
    const moved = row({ place: 'm', date: DAY, start: '11.15' })

    expect(followingTheDay([first, emptied, moved], DAY).map((one) => one.start)).toEqual(['', '', '11.15'])
    expect(newRaceRow('Događaj', DAY, [emptied, moved]).start).toBe('')

    const elsewhere = [row({ place: 's', date: '19/10/2026', start: '8.00' })]

    expect(aDayChosen(emptied, elsewhere, '19/10/2026')).toEqual({ date: '19/10/2026', start: '8.00', startCleared: false })
  })

  it('is followed again once an hour is typed over the emptied box', () => {
    expect(aStartTyped('9')).toEqual({ start: '9', startCleared: false })
    expect(followingTheDay([{ ...waiting('n'), ...aStartTyped(''), ...aStartTyped('9') }], DAY)[0]?.start).toBe('9')
  })
})

/* One bound, two languages: the route refuses what the form would (`RaceWriteApi`). */
describe('how long a course may be said to stay open', () => {
  it('is bounded on the server by the numbers the form bounds it by', () => {
    const route = readFileSync(join(__dirname, '../../../../backend/src/main/java/com/btl/portal/web/RaceWriteApi.java'), 'utf-8')
    const seconds = (name: string) => {
      const said = must(new RegExp(`${name} = ([\\d *]+);`).exec(route)?.[1], name)

      return said.split('*').reduce((so, one) => so * Number(one), 1)
    }

    expect(seconds('THE_SHORTEST_A_COURSE_IS_OPEN')).toBe(BOUNDS.cutoffHours.least * 3600)
    expect(seconds('THE_LONGEST_A_COURSE_IS_OPEN')).toBe(BOUNDS.cutoffHours.most * 3600)
  })
})

describe('what is wrong with one cell of a row', () => {
  const NONE = undefined

  it.each<[string, Partial<RaceRow>, RaceCell, WhatIsWrong | undefined]>([
    ['an empty name', { name: '' }, 'name', 'missing'],
    ['a name of spaces', { name: '   ' }, 'name', 'missing'],
    ['a name', {}, 'name', NONE],
    ['no day', { date: '' }, 'date', 'missing'],
    ['a day that is not a day', { date: '31/02/2026' }, 'date', 'missing'],
    ['a day', {}, 'date', NONE],
    ['no length', { distanceKm: '' }, 'distanceKm', 'missing'],
    ['a length that is not a number', { distanceKm: 'sto' }, 'distanceKm', 'notANumber'],
    ['a length under the floor', { distanceKm: '0.05' }, 'distanceKm', 'outOfBounds'],
    ['a length over the ceiling', { distanceKm: '1001' }, 'distanceKm', 'outOfBounds'],
    ['a length with a comma', { distanceKm: '21,1' }, 'distanceKm', NONE],
    ['a length on the floor', { distanceKm: '0.1' }, 'distanceKm', NONE],
    ['a length on a timed race, which it does not ask', { kind: 'time', distanceKm: 'sto' }, 'distanceKm', NONE],
    ['no limit on a timed race', { kind: 'time', limitHours: '' }, 'limitHours', 'missing'],
    ['a limit that is no length', { kind: 'time', limitHours: 'sto' }, 'limitHours', 'notALength'],
    ['a limit of nought', { kind: 'time', limitHours: '0' }, 'limitHours', 'outOfBounds'],
    ['a limit over the ceiling', { kind: 'time', limitHours: '201:' }, 'limitHours', 'outOfBounds'],
    ['a limit in minutes alone', { kind: 'time', limitHours: ':30' }, 'limitHours', NONE],
    ['a limit on a race of a length, which it does not ask', { limitHours: 'sto' }, 'limitHours', NONE],
    ['an empty climb, which is nought', { ascentM: '' }, 'ascentM', NONE],
    ['a climb written with a dot for the thousands', { ascentM: '1.200' }, 'ascentM', 'notWhole'],
    ['a climb written with a comma for the thousands', { ascentM: '1,200' }, 'ascentM', 'notWhole'],
    ['a climb with a fraction that is nought', { ascentM: '10,0' }, 'ascentM', 'notWhole'],
    ['a climb written as a power of ten', { ascentM: '1e3' }, 'ascentM', 'notWhole'],
    ['a whole climb', { ascentM: '1200' }, 'ascentM', NONE],
    ['a climb that is not a number', { ascentM: 'sto' }, 'ascentM', 'notANumber'],
    ['a negative climb', { ascentM: '-500' }, 'ascentM', 'outOfBounds'],
    ['a climb over the ceiling', { ascentM: '30001' }, 'ascentM', 'outOfBounds'],
    ['a climb that is both separated and over the ceiling', { ascentM: '30.001' }, 'ascentM', 'notWhole'],
    ['an empty fall, which is nought', { descentM: '' }, 'descentM', NONE],
    ['a fall written with a dot for the thousands', { descentM: '1.200' }, 'descentM', 'notWhole'],
    ['a fall that is not a number', { descentM: 'sto' }, 'descentM', 'notANumber'],
    ['a negative fall', { descentM: '-1' }, 'descentM', 'outOfBounds'],
    /* THE CLIMB AND THE FALL ARE ASKED WHERE THE RACE DRAWS THEM: a race of a length does, a timed
       one draws only how long it lasts (owner, 16.10.2026) and a free one draws nothing (owner,
       17.10.2026). A cell that is not on the screen cannot be the reason a press is refused, so the
       same writing that is wrong on the first is nothing on the other two. */
    ['a negative climb on a free race, which it does not draw', { kind: 'free', ascentM: '-500' }, 'ascentM', NONE],
    ['a climb that is not a number on a free race', { kind: 'free', ascentM: 'sto' }, 'ascentM', NONE],
    ['a negative fall on a free race', { kind: 'free', descentM: '-1' }, 'descentM', NONE],
    ['a negative climb on a timed race, which it does not draw', { kind: 'time', limitHours: '2', ascentM: '-500' }, 'ascentM', NONE],
    ['a climb that is not a number on a timed race', { kind: 'time', limitHours: '2', ascentM: 'sto' }, 'ascentM', NONE],
    ['a fall written with a separator on a timed race', { kind: 'time', limitHours: '2', descentM: '1.200' }, 'descentM', NONE],
    ['a negative fall on a timed race', { kind: 'time', limitHours: '2', descentM: '-1' }, 'descentM', NONE],
  ])('says %s', (_what, over, cell, expected) => {
    expect(whyWrong(row(over), cell)).toBe(expected)
  })

  /**
   * ONE ANSWER AND THREE READERS, so a cell cannot be marked that the save lets through or the
   * other way round (ADL A31). Asked over every combination of a few writings of each cell rather
   * than over a list of cases, so a state nobody thought of is asked too.
   */
  it('is the one answer the marking and the refusal of the save read', () => {
    const axes: Partial<RaceRow>[][] = [
      [{ name: '' }, { name: 'x' }],
      [{ date: '' }, { date: '17/10/2026' }],
      RACE_KINDS.map((kind) => ({ kind })),
      [{ distanceKm: '' }, { distanceKm: '10' }, { distanceKm: 'sto' }],
      [{ limitHours: '' }, { limitHours: '2' }, { limitHours: 'sto' }],
      [{ ascentM: '' }, { ascentM: '1200' }, { ascentM: '1.200' }],
      [{ descentM: '' }, { descentM: '-1' }],
    ]
    let rows: Partial<RaceRow>[] = [{}]

    for (const axis of axes) {
      rows = rows.flatMap((made) => axis.map((one) => ({ ...made, ...one })))
    }

    expect(rows.length, 'the grid is the whole of the combinations').toBe(
      2 * 2 * RACE_KINDS.length * 3 * 3 * 3 * 2,
    )

    for (const over of rows) {
      const one = row(over)
      const wrong = RACE_CELLS.filter((cell) => whyWrong(one, cell) !== undefined)

      for (const cell of RACE_CELLS) {
        expect(isWrong(one, cell), `${cell} of ${JSON.stringify(over)}`).toBe(wrong.includes(cell))
      }

      /* The save is held back exactly where some cell is wrong, and names the FIRST of them in
         the order the table draws them. */
      expect(whatIsMissing(one), JSON.stringify(over)).toBe(wrong[0])
      expect(allFinished([one])).toBe(wrong.length === 0)
    }
  })

  it('names every cell of the table, in the order it is drawn', () => {
    expect(RACE_CELLS).toEqual([
      'name',
      'date',
      'distanceKm',
      'limitHours',
      'ascentM',
      'descentM',
      'start',
      'cutoffHours',
    ])
  })
})

/**
 * THE SECOND LINE OF A RACE IS READ OFF ITS KIND, and the kind is the whole of the answer (owner,
 * 16.10.2026, PDL „Ispravke sa ekrana 16.10.2026": „Ako je obeleženo Dužinska ili Slobodna, onda
 * Dužina, Uspon, Spust", and for a timed race only „Trajanje", chosen between the outcomes he
 * was offered; and for a free one, 17.10.2026, nothing: „Zapravo za slobodnu onda ne treba
 * ukucavati ni jedno od tih polja").
 *
 * <p>Asked of the one function the screen, the marking and the writing all ask, over every kind
 * the portal has: a fourth kind arrives here as a red gate and not as a race that draws nothing.
 */
/**
 * A NEW ROW MADE A RACE ON TIME LOSES WHAT WAS TYPED INTO ITS CLIMB AND ITS FALL, AND NO OTHER ROW DOES
 * (owner, 22.10.2026, PDL „Nov red prebačen u trku na vreme: uspon i spust idu na 0", and his answers of
 * the same day on a copy and on a climb changed over a written race; review of PR 622).
 *
 * <p>The three places a row comes from are each a row here, and the climb and the fall are never the same
 * number, nor the number a race of the setup was served with, so a climb taken from the wrong place is a
 * different answer.
 */
describe('the climb and the fall of a row whose kind is chosen', () => {
  const typed = { ascentM: '300', descentM: '200' }
  /** Read off a race of the server: served with 120 and 140 (`race`), then changed to what was typed. */
  const served = first(rowsOf([race(7, '2026-09-19', 10)], fieldDate))
  /** Added with „Nova trka". */
  const fresh = row({ id: '', copied: false, ...typed })
  /** A copy of a race of another event: no identity yet, and what it copied. */
  const copy = { ...served, id: '', copied: true }

  const writtenAfter = (one: RaceRow, kind: 'length' | 'time' | 'free') =>
    storedRow({ ...one, ...aKindChosen(one, kind), limitHours: '2' }, 'evt')

  it('writes nought for a new row made a race on time, and keeps nothing of it in the row', () => {
    expect(aKindChosen(fresh, 'time')).toEqual({ kind: 'time', ascentM: '', descentM: '' })
    expect(writtenAfter(fresh, 'time')).toMatchObject({ ascentM: '0', descentM: '0' })
  })

  it('keeps what the server holds for a row read off a race, and what was typed over it', () => {
    expect(aKindChosen(served, 'time')).toEqual({ kind: 'time' })
    expect(writtenAfter(served, 'time')).toMatchObject({ ascentM: '120', descentM: '140' })
    expect(writtenAfter({ ...served, ...typed }, 'time')).toMatchObject({ ascentM: '300', descentM: '200' })
  })

  it('keeps what a copy copied, as written', () => {
    expect(aKindChosen(copy, 'time')).toEqual({ kind: 'time' })
    expect(writtenAfter(copy, 'time')).toMatchObject({ ascentM: '120', descentM: '140' })
  })

  it('leaves the cells of a new row as they stand when it is made a race of a length or a free one', () => {
    expect(aKindChosen(fresh, 'length')).toEqual({ kind: 'length' })
    expect(aKindChosen(fresh, 'free')).toEqual({ kind: 'free' })
    expect(writtenAfter(fresh, 'length')).toMatchObject({ ascentM: '300', descentM: '200' })
  })

  it('takes a row that was written as a race of the server, once it has its identity', () => {
    /* The press that writes a new row hands it the identity the database gave (`AdminEvents.tsx`), and from
       then on what it holds is what the server holds. */
    expect(aKindChosen({ ...fresh, id: '41' }, 'time')).toEqual({ kind: 'time' })
  })
})

describe('the measures a race draws on its second line', () => {
  it.each([
    ['length', ['distanceKm', 'ascentM', 'descentM']],
    ['time', ['limitHours']],
    ['free', []],
  ] as const)('are, for a race of the kind %s, those the owner named', (kind, expected) => {
    expect(measuresOf(row({ kind }))).toEqual(expected)
  })

  it('is asked of every kind there is, so a kind added later has to be answered', () => {
    expect(RACE_KINDS.map((kind) => measuresOf(row({ kind })).length)).toEqual([3, 1, 0])
  })

  it('writes nought for a free race, and what the row holds for a race of a length or a timed one', () => {
    const typed = { ascentM: '120', descentM: '90' }

    /* A timed race keeps the climb its row carries (owner, 21.10.2026, ADL „Trka na vreme zadržava upisan
       uspon i spust"), the served one when nobody changed it and the new one when somebody did. */
    expect(storedRow(row({ kind: 'time', limitHours: '2', ...typed }), 'evt')).toMatchObject({
      ascentM: '120',
      descentM: '90',
    })
    /* And a free one, which draws none of them since 17.10.2026: a climb that was typed, or that a
       free race stored before that day, is written as nought (the route does not read it for such a
       race, `WhatARaceCarries.figuresOf`). */
    expect(storedRow(row({ kind: 'free', ...typed }), 'evt')).toMatchObject({
      ascentM: '0',
      descentM: '0',
      distanceKm: '0',
      limitSeconds: '0',
    })
    /* The one that draws them keeps them. */
    expect(storedRow(row(typed), 'evt')).toMatchObject({ ascentM: '120', descentM: '90' })
  })

  it('writes a timed race the climb it was served with, through the row and out again', () => {
    const timed: Race = {
      ...race(4, '2026-09-19', 0),
      kind: 'time',
      limitSeconds: 86_400,
      ascentM: 500,
      descentM: 400,
    }

    expect(storedRow(first(rowsOf([timed], (iso) => iso)), 'evt')).toMatchObject({
      ascentM: '500',
      descentM: '400',
    })
  })

  it('writes nought for the climb of a timed race that is empty, or that the table would not have accepted', () => {
    const timed = { kind: 'time' as const, limitHours: '2' }

    /* Nothing checks a cell that is not drawn (`isBounded`), so what goes out is held to the bounds here:
       it would have been `NaN` on the wire, or a number the route refuses, and it was nought before. */
    expect(storedRow(row({ ...timed, ascentM: '', descentM: '' }), 'evt')).toMatchObject({
      ascentM: '0',
      descentM: '0',
    })
    expect(storedRow(row({ ...timed, ascentM: 'sto' }), 'evt')).toMatchObject({ ascentM: '0' })
    expect(storedRow(row({ ...timed, ascentM: '-500' }), 'evt')).toMatchObject({ ascentM: '0' })
    expect(storedRow(row({ ...timed, descentM: '30001' }), 'evt')).toMatchObject({ descentM: '0' })
    expect(storedRow(row({ ...timed, descentM: '30000' }), 'evt')).toMatchObject({ descentM: '30000' })
    expect(storedRow(row({ ...timed, ascentM: '0' }), 'evt')).toMatchObject({ ascentM: '0' })
  })
})

describe('the sentence that says what is wrong with a cell', () => {
  it.each<[RaceCell, WhatIsWrong, string]>([
    ['name', 'missing', 'admin.race.wrong.name'],
    ['date', 'missing', 'admin.race.wrong.date'],
    ['distanceKm', 'missing', 'admin.race.wrong.missing'],
    ['limitHours', 'missing', 'admin.race.wrong.missing'],
    ['distanceKm', 'notANumber', 'admin.race.wrong.notANumber.decimal'],
    ['limitHours', 'notALength', 'admin.race.wrong.notALength'],
    ['limitHours', 'minutesPast', 'form.errors.minutesPast'],
    ['start', 'hoursPast', 'form.errors.hoursPast'],
    ['start', 'notAnHour', 'admin.race.wrong.notAnHour'],
    ['ascentM', 'notANumber', 'admin.race.wrong.notANumber.whole'],
    ['descentM', 'notANumber', 'admin.race.wrong.notANumber.whole'],
    ['ascentM', 'notWhole', 'admin.race.wrong.notWhole'],
    ['descentM', 'notWhole', 'admin.race.wrong.notWhole'],
    ['distanceKm', 'outOfBounds', 'admin.race.wrong.outOfBounds'],
    ['ascentM', 'outOfBounds', 'admin.race.wrong.outOfBounds'],
  ])('is the one for %s, %s', (cell, why, key) => {
    expect(sentenceFor(cell, why)).toBe(key)
  })

  /**
   * THE FLOOR UNDER THE KEYS: every sentence a cell of this table can be given resolves in both
   * dictionaries. The keys are built from the cell and the reason, so a sentence that is not
   * written is a key drawn as ITSELF in front of an administrator (`i18n/translate.ts` answers the
   * key for a name it does not know), and nothing else fails on it. Derived from the cells and the
   * four reasons and not written out, so a fifth reason is a failure here before it is a screen.
   */
  it.each([
    ['sr', sr],
    ['en', en],
  ] as const)('resolves, for every cell and every reason it can have, in %s', (locale, dictionary) => {
    const reasons: WhatIsWrong[] = ['missing', 'notANumber', 'notWhole', 'outOfBounds']
    const unresolved: string[] = []

    for (const cell of RACE_CELLS) {
      for (const why of reasons) {
        const key = sentenceFor(cell, why)

        if (translate(dictionary, locale, key, boundsOf(cell, locale)) === key) {
          unresolved.push(`${cell} ${why} -> ${key}`)
        }
      }
    }

    expect(unresolved).toEqual([])
  })

  /**
   * WHICH ROW IS A RACE SOMEBODY CHANGED (owner, 20.10.2026, ADL „Čuvanje događaja šalje samo trke koje
   * su promenjene"), asked of the row against the same race as the table opens it.
   */
  describe('whether a row is a race somebody changed', () => {
    const served = (over: Partial<Race> = {}) =>
      first(rowsOf([{ ...race(7, '2026-10-17', 10), ...over }], fieldDate))

    it('is not changed when it is the very row the table opened', () => {
      expect(isChanged(served(), served())).toBe(false)
    })

    it('is changed when a cell the reader can edit differs, one cell at a time', () => {
      const was = served()

      for (const over of [
        { name: 'Druga' },
        { renamed: true },
        { date: '18/10/2026' },
        { kind: 'free' as const },
        { distanceKm: '11' },
        /* The served race climbs 120 and falls 140 (`race` above), so these differ from it by one. */
        { ascentM: '121' },
        { descentM: '141' },
      ]) {
        expect(isChanged({ ...was, ...over }, was), JSON.stringify(over)).toBe(true)
      }

      const timed = served({ kind: 'time', limitSeconds: 6 * 3600, distanceKm: 0 })

      expect(isChanged({ ...timed, limitHours: '7' }, timed)).toBe(true)
    })

    it('is changed when only the kind differs, which is a change of its own and not a side of the length', () => {
      /* Against a race of a length the kind cannot be changed alone: the length, the climb and the fall
         are written as nought for a free race (the length for a timed one too), so they differ as well. A free race with none of
         the three is the one where nothing but the kind is written differently. */
      const free = served({ kind: 'free', distanceKm: 0, ascentM: 0, descentM: 0 })

      expect(isChanged({ ...free, kind: 'length' }, free)).toBe(true)
    })

    it('is changed when the race it is a row of is not among the served ones, and when it is new', () => {
      expect(isChanged(served(), undefined)).toBe(true)
    })

    it('does not count a spelling as a change: a comma for the dot, an empty climb for a nought', () => {
      const was = served({ distanceKm: 10.5, ascentM: 0, descentM: 0 })

      expect(isChanged({ ...was, distanceKm: '10,5', ascentM: '', descentM: '' }, was)).toBe(false)
    })

    it('does not count the climb a race on time holds but does not draw, and counts one that was changed', () => {
      /* PENDING 29091. The table draws a timed race's limit and nothing else, so the climb and the fall the
         row still carries are not a thing the reader can have changed; they go back as they were served
         (owner, 21.10.2026), so the very row is no change and a different climb is one. */
      const timed = served({
        kind: 'time',
        limitSeconds: 6 * 3600,
        distanceKm: 0,
        ascentM: 500,
        descentM: 400,
      })

      expect(isChanged({ ...timed }, timed)).toBe(false)
      expect(isChanged({ ...timed, ascentM: '0', descentM: '0' }, timed)).toBe(true)
      expect(isChanged({ ...timed, ascentM: '700' }, timed)).toBe(true)
    })
  })

  /**
   * THE NUMBERS IN THE SENTENCE ARE THE ONES THE SAVE HOLDS THE CELL TO, and written the way the
   * reader writes them: a comma for the decimals in Serbian and a dot in English, and no separator
   * for the thousands, because the sentence is about a cell that refuses one.
   */
  it('says the bounds of its own cell, in the way its language writes them', () => {
    expect(boundsOf('distanceKm', 'sr')).toEqual({ least: '0,1', most: '1000' })
    expect(boundsOf('distanceKm', 'en')).toEqual({ least: '0.1', most: '1000' })
    expect(boundsOf('limitHours', 'sr')).toEqual({ least: '0:06', most: '200:00' })
    expect(boundsOf('ascentM', 'sr')).toEqual({ least: '0', most: '30000' })
    expect(boundsOf('descentM', 'en')).toEqual({ least: '0', most: '30000' })
    expect(boundsOf('name', 'sr')).toEqual({})
    expect(boundsOf('date', 'en')).toEqual({})
  })
})
