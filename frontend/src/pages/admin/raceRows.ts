import {
  clockFault,
  lengthFault,
  readClock,
  readLength,
  storedClock,
  writtenLength,
  type ClockFault,
  type LengthFault,
} from '../../forms/clockField'
import { isoDate } from '../../forms/dateField'
import { trka } from '../../forms/definitions'
import { isWhole, parseNumber } from '../../forms/numberField'
import { categoryOf } from '../../data/raceCategory'
import { raceKind } from '../../data/raceKind'
import { inEventOrder } from '../../data/raceOrder'
import type { Race, RaceKind } from '../../data/types'

/**
 * One race of an event while it is being entered, before anything is saved.
 *
 * The races of an event are entered in a table under the event's own form and
 * saved with it in one press (owner, 23.08.2026), so between the two there has to
 * be a shape that is neither a record nor a form value: a row that may be as
 * unfinished as somebody has left it.
 *
 * The date is kept the way it is typed, `dd/mm/gggg`, because that is what the
 * picker in the row hands back and hands out. The three measurements are kept as
 * text for the same reason: a number box holds what was typed, an empty one holds
 * an empty string, and turning that into a number before it is asked for is what
 * makes „0" and „nothing yet" the same thing.
 */
export type RaceRow = {
  /**
   * WHAT THE ROW IS KNOWN BY ON THE SCREEN, AND IT NEVER CHANGES FOR THE LIFE OF THE ROW (PENDING
   * 29316; WCAG 2.2 SC 2.4.3).
   *
   * <p>The race's own identity is not that: a row being entered has none, and the press that writes
   * it hands one back onto the very row (`AdminEvents.tsx`, `writeTheRaces`). A table that keyed its
   * rows by `id` therefore changed the key of a row in the middle of the press that saved it, and React
   * took the race out of the page and drew it again - with the reader's focus in one of its boxes. So
   * the key is this, given when the row is made and carried by every copy of it (`{ ...row }`).
   *
   * <p>Unique among the rows of one table, which is all a key has to be: `rowsOf` names a row after
   * the race it is, `newRaceRow` counts. A copy of an event (`AdminEvents.tsx`, `copiedRows`) keeps the
   * place of the race it was made from and blanks the identity, which is as unique as the races were.
   */
  place: string
  /** The race this row already is, as text, or an empty string for one being
   *  entered. Text and not the number the record keeps, because the one thing
   *  this field is read for is whether there is a race behind the row at all
   *  (`AdminEvents.tsx`, `row.id === ''`), and a row being entered has no number
   *  to stand for „none": nought is one, and every other is a race. */
  id: string
  /**
   * What the race is called. Opens as the name of its event and may be changed
   * (owner, 23.08.2026), and is the first column of the table because it is what
   * the row is read by.
   */
  name: string
  /** Whether that name was given by hand, which is what decides whether the race
   *  follows its event when the event is renamed (`data/types.ts`). */
  renamed: boolean
  date: string
  /**
   * Which of the three kinds the race is. Its limit sits beside it, in hours, which
   * is the unit this table asks in; the record keeps seconds (`data/types.ts`).
   *
   * Both are columns since 30.08.2026, and both are on the row for a second reason
   * besides being typed: saving the event writes every row back over the race it
   * came from (`AdminEvents.tsx`, `editRecord(row.id, storedRow(row, written))`), so
   * a field the row does not carry is a field that save deletes. Measured that day
   * on the record and not on the screen: without them, a race read into a row and
   * written back out of it came back a race of a length with no limit.
   *
   * One of the three words and not plain text, because the row does read it: what
   * a race must say about itself depends on which kind it is, and a race that does
   * not fix its length cannot be made to give one (`whatIsMissing`). An earlier
   * turn of this had it as text, on the reasoning that a row only carries the
   * word; that was true of the save and false of the bounds, which is the half
   * that refuses.
   */
  kind: RaceKind
  /**
   * How long a timed race lasts, in hours and minutes, „24:00" (owner, 27.12.2026: „limit i trajanje kao sati i
   * minuti"). The record keeps seconds (`data/types.ts`), so the unit is in the name on both sides and `storedRow`
   * does the one conversion there is (`forms/clockField.ts`, `readLength`).
   */
  limitHours: string
  distanceKm: string
  ascentM: string
  descentM: string
  /** When the race starts, as its two boxes hold it: „9:" and „09:00" are one hour (`forms/clockField.ts`). Never asked
   *  for (owner, 26.12.2026). */
  start: string
  /** Whether the start of a row added with „Nova trka" still follows the day of the row (`aDayChosen`): nobody has typed
   *  into its own box. */
  startFollows?: boolean
  /** Whether that start was emptied from a box, its own or that of the first race of its day, which leaves the row with no
   *  hour on purpose: nothing fills it until its day is changed or an hour is typed (`aStartTyped`). */
  startCleared?: boolean
  /** How long the course is open, in hours and minutes like the duration of a timed race above. A fact of its own: what a timed race
   *  lasts is scored and this is not, so a timed race carries none (`takesACutoff`). */
  cutoffHours: string
  /**
   * WHETHER THE ROW IS A COPY OF A RACE OF ANOTHER EVENT (`AdminEvents.tsx`, `copiedRows`), which has no
   * identity until it is written and yet carries what a race on the server holds.
   *
   * <p>One of the three places a row comes from, and the only one its identity does not tell apart: a
   * row read off a race has the race's identity (`rowsOf`), a row added with „Nova trka" has none
   * (`newRaceRow`), and a copy has none either. What it decides is the climb and the fall of a row
   * that becomes a race on time (`aKindChosen`): the owner's decision of 22.10.2026 (PDL „Nov red
   * prebačen u trku na vreme: uspon i spust idu na 0") keeps what the server holds and empties what was
   * typed into a new row, and his answer of the same day, „Trka iz kopije događaja čuva prepisan uspon
   * i spust kao upisan, i kad se sačuva kao trka na vreme", puts the copy with the server.
   */
  copied: boolean
}

/** The rows an event opens with: its races, in the order they are run. */
/** What a row of the table is read off, and nothing besides. Narrow on purpose,
 *  the way `data/raceLabel.ts` is: this is the shape a row needs, not the shape a
 *  race has, and a race gains fields this table will never draw. */
export type RaceOfRow = Pick<
  Race,
  'id' | 'name' | 'renamed' | 'date' | 'distanceKm' | 'ascentM' | 'descentM'
> &
  Pick<Race, 'kind' | 'limitSeconds' | 'startTime' | 'cutoffSeconds'>

/** How many rows were opened in this visit, so that no two of them share a place (`RaceRow.place`). */
let entered = 0

/**
 * A row for a race being entered, as the table opens it.
 *
 * Its own function and not an object written into the table, because the words it
 * puts in `kind` are words `raceLabel` will read back and nothing between the two
 * checks them: written where they were, `kind: 'ludilo'` passed the whole package
 * (measured 30.08.2026). Here they are read by a case.
 *
 * A race entered by hand is a race of a length, because a length is the only thing
 * this table asks for; the day it asks for the kind as well, this is where the
 * answer comes from.
 *
 * It opens at the hour the first race of its day already starts at (owner, 26.12.2026: „Dok su starta ista, upišeš jednom
 * i važi za sve trke tog dana."), and goes on doing so when its day is changed (`aDayChosen`).
 */
export function newRaceRow(eventName: string, eventDate: string, rows: readonly RaceRow[]): RaceRow {
  entered += 1

  return {
    place: `entered-${String(entered)}`,
    id: '',
    /* Named after the event it is entered under, which is what „po default-u naziv
       događaja" means; it follows the event until somebody types into it. */
    name: eventName,
    renamed: false,
    date: isoDate(eventDate) === '' ? '' : eventDate,
    kind: 'length',
    limitHours: '',
    distanceKm: '',
    ascentM: '',
    descentM: '',
    /* The first race of its day and no other: where that one has been told no hour, another of the day speaks for
       itself alone. */
    start: rows.find((row) => isoDate(row.date) === isoDate(eventDate))?.start ?? '',
    startFollows: true,
    cutoffHours: '',
    copied: false,
  }
}

/** Whether a row is still to be given its hour: a new one that follows its day and has been told none. */
function awaitsAStart(row: RaceRow): boolean {
  return row.id === '' && row.startFollows === true && row.start === '' && row.startCleared !== true
}

/** The hour the first of these rows run on this day starts at, or nothing. A row still to be given one has none to say. */
function startOfTheDay(rows: readonly RaceRow[], day: string): string {
  return rows.find((row) => isoDate(row.date) === isoDate(day) && !awaitsAStart(row))?.start ?? ''
}

/** What a row becomes when an hour is typed into its start box or into that of the first race of its day. */
export function aStartTyped(start: string): Partial<RaceRow> {
  return { start, startCleared: start === '' }
}

/**
 * WHAT A ROW BECOMES WHEN ITS DAY IS CHOSEN: the day, and for a row being entered whose start nobody has typed, the start
 * of the first other race of that day, so a Sunday race does not keep Saturday's hour. A day half typed changes no hour.
 */
export function aDayChosen(row: RaceRow, rows: readonly RaceRow[], date: string): Partial<RaceRow> {
  return row.id === '' && row.startFollows === true && isoDate(date) !== ''
    ? { date, start: startOfTheDay(rows.filter((one) => one !== row), date), ...(row.startCleared && { startCleared: false }) }
    : { date }
}

/**
 * THE NEW ROWS OF A DAY THAT WERE LEFT WITH NO HOUR AND STILL FOLLOW IT take the hour of the first other race of that day,
 * once another row has been moved onto it: a new row is often moved to a day before the race whose hour it follows.
 */
export function followingTheDay(rows: readonly RaceRow[], day: string): RaceRow[] {
  return rows.map((row) =>
    awaitsAStart(row) && isoDate(row.date) !== '' && isoDate(row.date) === isoDate(day)
      ? { ...row, start: startOfTheDay(rows.filter((one) => one !== row), day) }
      : row,
  )
}

/** The hour a start says, however far it is typed („9:" and „09:00" are one), and its own text where it says none. */
function hourOf(start: string): string {
  return readClock(start) ?? start
}

/**
 * WHICH ROWS TAKE THE START TYPED INTO THIS ONE, by their place: the races of the same day that start when it does,
 * where it is the first of that day (owner, 26.12.2026: „Dok su starta ista, upišeš jednom i važi za sve trke tog dana.").
 * Any other race of the day is typed into on its own, which is how one of them is given another hour.
 */
export function startingTogether(rows: readonly RaceRow[], typed: RaceRow): string[] {
  const ofTheDay = rows.filter((row) => isoDate(row.date) === isoDate(typed.date))

  return ofTheDay[0] === typed
    ? ofTheDay.filter((row) => row !== typed && hourOf(row.start) === hourOf(typed.start)).map((row) => row.place)
    : []
}

/** Seconds as the two boxes hold them, and empty boxes for none. */
function lengthOf(seconds: number): string {
  return seconds === 0 ? '' : writtenLength(seconds)
}

export function rowsOf(races: RaceOfRow[], fieldDate: (iso: string) => string): RaceRow[] {
  /* In the owner's order, which is the one the page of the event lists them in (PDL P6,
     18.10.2026, `data/raceOrder.ts`). Only as the table opens: a row added afterwards stays
     where it was added, so nothing moves under the hand that is typing into it. */
  return inEventOrder(races).map((race) => ({
      place: `race-${String(race.id)}`,
      id: String(race.id),
      name: race.name,
      renamed: race.renamed,
      date: fieldDate(race.date),
        kind: race.kind,
      limitHours: lengthOf(race.limitSeconds),
      distanceKm: String(race.distanceKm),
      ascentM: String(race.ascentM),
      descentM: String(race.descentM),
      start: race.startTime,
      cutoffHours: lengthOf(race.cutoffSeconds),
      copied: false,
    }))
}

/**
 * WHAT A ROW BECOMES WHEN ITS KIND IS CHOSEN, which is the kind and, for a NEW row made a race on time,
 * an empty climb and fall.
 *
 * <p>The owner, 22.10.2026 (PDL „Nov red prebačen u trku na vreme: uspon i spust idu na 0", chosen
 * between the outcomes offered): „Odluka od 21.10.2026 (trka na vreme čuva upisan uspon) važi samo za
 * uspon već upisan na serveru; ono što je otkucano u novom redu pre promene vrste se briše." A race on
 * time does not draw its climb and its fall (`measuresOf`) and writes what its row holds
 * (`climbOrFall`), so a number typed into a new row of a length stayed in the row out of sight and went
 * out with the race on time (review of PR 622). It is emptied here, at the change of the kind, so the
 * row holds what the race will hold and nothing else: written once as nought, and a row that is
 * written learns its identity and from then on keeps what it holds like any other race on the server.
 *
 * <p><b>A new row is one with no identity that is not a copy.</b> A row read off a race keeps its climb
 * (ADL „Trka na vreme zadržava upisan uspon i spust"), and so does one whose climb the administrator
 * changed through the kind (owner, 22.10.2026: „Upisanoj trci kojoj admin promeni uspon pa je prebaci u
 * trku na vreme čuva se otkucani uspon (kao danas)"); a copy keeps what it copied (`copied`). Only the
 * change to a race on time empties: a free race draws and writes neither, and one of a length draws
 * both, so on either the cells are left as they stand.
 */
export function aKindChosen(row: Pick<RaceRow, 'id' | 'copied'>, kind: RaceKind): Partial<RaceRow> {
  return row.id === '' && !row.copied && kind === 'time' ? { kind, ascentM: '', descentM: '' } : { kind }
}

/** Every measure a row carries, in the order the table draws them. A list rather
 *  than the keys of `BOUNDS`, so it can be walked without an assertion and so a
 *  measure added there and forgotten here does not compile. */
export const MEASURES = ['distanceKm', 'limitHours', 'ascentM', 'descentM', 'cutoffHours'] as const

/** The two measures that are a length of time, typed as hours and minutes (`forms/TimeField.tsx`), beside the three that
 *  are a number. */
export const LENGTHS_OF_TIME = ['limitHours', 'cutoffHours'] as const

export type LengthOfTime = (typeof LENGTHS_OF_TIME)[number]

export function isALengthOfTime(field: keyof typeof BOUNDS): field is LengthOfTime {
  return LENGTHS_OF_TIME.some((one) => one === field)
}

/** Between what a measure has to lie. The two lengths of time are bounded in hours, like the figures of the server. */
export const BOUNDS: Record<(typeof MEASURES)[number], { least: number; most: number }> = {
  distanceKm: { least: 0.1, most: 1000 },
  /* A limit of nought is not a limit, and two hundred hours is the ceiling the two
     forms that ask a member for a time already agree on
     (`definitions/unos-rezultata.form.json`). */
  limitHours: { least: 0.1, most: 200 },
  cutoffHours: { least: 0.1, most: 200 },
  ascentM: { least: 0, most: 30000 },
  descentM: { least: 0, most: 30000 },
}

/**
 * WHICH MEASURES THE TABLE DRAWS FOR A RACE OF THIS KIND, in the order they stand on the second line
 * of the race (owner, 16.10.2026, PDL „Ispravke sa ekrana 16.10.2026": „u prvom redu mora da se vidi
 * Trka, Datum, Vrsta, a onda u drugom redu: Ako je obeleženo Dužinska ili Slobodna, onda Dužina,
 * Uspon, Spust").
 *
 * <p>A race of a length draws the length, the climb and the fall; a timed one draws how long it
 * lasts and nothing else; <b>a free one draws nothing</b> (owner,
 * 17.10.2026, PDL „Odgovori vlasnika 17.10.2026 na pitanja posle izvođenja": „Zapravo za
 * slobodnu onda ne treba ukucavati ni jedno od tih polja, mozes izbaciti sve sto bi se dicalo
 * duzine, uspona, spusta, sati, minuta, ili sekundi."). That replaces the part of the sentence
 * above that put the length, the climb and the fall on a free race; what a member types with the
 * result of a free race is a different question and is not touched (PDL 29.08.2026).
 *
 * <p>The owner chose the timed race between the outcomes he was offered, and the reason is that the
 * points depend on the duration (PDL P4, 29.08.2026: „Na vremenskoj trci `Tsec` je ograničenje
 * same trke"), while the course of a timed race is the runner's own and the race cannot know it
 * beforehand (PDL P9, 29.08.2026). A free race fixes neither, so there is nothing to ask.
 *
 * <p><b>One home and not four.</b> The screen draws a cell by it, `isBounded` marks a cell wrong by
 * it, and `storedRow` writes a cell by it: a cell that is not drawn must be neither marked nor
 * written from what is in it, or a reader is sent to a cell that is not there and a record goes
 * out carrying a number nobody can see (WCAG 2.2 SC 3.3.1, and ADL A31 on a fact with more than one
 * home).
 *
 * <p>Through the one function that knows the three words, like every other reader of a kind.
 */
export function measuresOf(row: Pick<RaceRow, 'kind'>): readonly (typeof MEASURES)[number][] {
  const kind = raceKind(row.kind)

  if (kind === 'free') {
    return []
  }

  return kind === 'time' ? ['limitHours'] : ['distanceKm', 'ascentM', 'descentM']
}

/** Whether a race of this kind has a limit beside what it is: every kind but a timed one, whose limit is what it lasts. */
export function takesACutoff(row: Pick<RaceRow, 'kind'>): boolean {
  return raceKind(row.kind) !== 'time'
}

/**
 * Whether this row has to give a measure, which is the one home for that question.
 *
 * A race does not fix every measure there is: one of a length fixes its length, a
 * timed one fixes how long it lasts, a free one fixes neither. What a race does not
 * fix it carries as nought, and nought is outside the bounds on purpose, since it
 * passes „not empty" and is not a distance. So without this an event holding a
 * timed or a free race could not be saved at all.
 *
 * One home and not five, because the answer is read in five places and they had
 * drifted: `whatIsMissing` decides whether the save happens, `isWrong` decides
 * which cell is marked, and the table decides which cell says it is required and
 * what its `min` is. A row that the save let through was at the same time drawn as
 * required and marked wrong, which sends a screen reader into a cell it has nothing
 * to fix with (WCAG 2.2 SC 3.3.1, and ADL A31 on a fact with more than one home).
 *
 * **The words of the refusal were a fourth reader that could not be one of these, and
 * stopped being one on 02.10.2026.** One sentence stood for the whole table
 * (`admin.form.racesRefused`), so it could not name what was wrong with one row, and until
 * 30.08.2026 it said every race must give a length, which stopped being true the moment two
 * of the three kinds stopped fixing one. It then said what every race must have and sent the
 * reader to the marked cells, and told the climb and the fall to be left empty, which sent an
 * administrator who obeyed it to save a climb of nought over a number he had typed (review of
 * PR 463). What names the row and the cell now is a sentence per marked cell, drawn under the
 * table (`EventRaces.tsx`) from the answer to „why is this cell wrong" (`whyWrong`), which
 * this question and `isWrong` and `whatIsMissing` all share. The sentence over the table says
 * only that the races were not saved and where to look.
 *
 * The climb and the fall are never asked for: a course has both whichever way it is
 * run, and an empty one is read as nought. That they are nonetheless held to their
 * bounds is the other question, and it has a home of its own (`isBounded`).
 */
export function asksFor(row: Pick<RaceRow, 'kind'>, field: keyof typeof BOUNDS): boolean {
  /* Through the one function that knows the three words, like every other reader of
     a kind (`data/raceKind.ts`). The row's word is already read that way on the way
     in, so nothing here can be anything else today; asked all the same, so that
     which readers happen to be fed a checked word is not a thing anybody has to
     work out. */
  const kind = raceKind(row.kind)

  if (field === 'distanceKm') {
    return kind === 'length'
  }

  if (field === 'limitHours') {
    return kind === 'time'
  }

  return false
}

/** Whether this row has to give a length, by name, since that is the question most
 *  of its readers ask. `asksFor` underneath, so there is still one answer. */
export function asksLength(row: Pick<RaceRow, 'kind'>): boolean {
  return asksFor(row, 'distanceKm')
}

/** And whether it has to give a limit. */
export function asksLimit(row: Pick<RaceRow, 'kind'>): boolean {
  return asksFor(row, 'limitHours')
}

/**
 * Whether a cell refuses anything at all, which is a different question from whether
 * it is required and has to be asked separately.
 *
 * The climb and the fall are never required and always bounded: a course has both
 * whichever way it is run, and an empty one is read as nought. A length and a limit
 * are bounded exactly where they are asked for, because a race that does not fix one
 * carries nought and nought is outside the bounds on purpose.
 *
 * Both questions have one home each, and every reader asks through them: the save
 * (`whatIsMissing`), the marking of a refused cell (`isWrong`), what the control
 * itself announces as required (`EventRaces.tsx`), and what the record is written with
 * (`storedRow`, which writes nought for the length and the limit the kind does not fix). They were three separate
 * readings once and drifted; then a fourth was added and drifted again, announcing a
 * floor on a cell nothing checks. ~~The control announced the floor and the ceiling as
 * well~~, through `min` and `max`, until 02.10.2026: the cell became a text box that day
 * so it could take a comma, and on a text box those two announce nothing to anybody.
 */
export function isBounded(row: Pick<RaceRow, 'kind'>, field: keyof typeof BOUNDS): boolean {
  /* The climb and the fall are bounded wherever the table draws them, and only there: a timed race
     draws neither (`measuresOf`), and a cell that is not on the screen cannot be the reason a
     press is refused. */
  return (
    asksFor(row, field) ||
    (field === 'cutoffHours' && takesACutoff(row)) ||
    ((field === 'ascentM' || field === 'descentM') && measuresOf(row).includes(field))
  )
}

/**
 * What a cell of this table holds, as a number: read the way every number box on the portal is
 * read (`forms/numberField.ts`), which takes the comma Serbian writes a decimal with (owner,
 * 02.10.2026: „Polje za broj prima i zarez i tacku, a portal salje tacku"). Not a number at
 * all is `NaN`, as `Number()` made it, so every bound refuses it.
 */
function read(said: string): number {
  return parseNumber(said) ?? Number.NaN
}

/** And a length of time as the seconds it is stored in, the same way. */
function secondsOf(said: string): number {
  return readLength(said) ?? Number.NaN
}

/**
 * Whether the server keeps this measure as a WHOLE number, read off the race's own definition
 * and not written here: `admin-trka.form.json` says so of the climb and the fall
 * (`"integer": true`), and `forms/wholeNumbers.test.ts` holds that to `RaceWriteApi`. The limit
 * has no field there, because it is typed as hours and minutes and stored as whole seconds
 * (`storedRow`), so it is not a number of this kind at all.
 *
 * <p>Asked by the refusal below and by the keyboard the cell offers (`EventRaces.tsx`), so the
 * two cannot disagree about which cells take a separator.
 */
export function keptWhole(field: RaceCell): boolean {
  return trka.fields.some((one) => one.name === field && one.integer === true)
}

/** Every cell of a row, in the order the table draws them, and the one list `RACE_CELLS` and the
 *  readers below walk, so a cell added to the table is asked about without anybody remembering to. */
export type RaceCell = keyof typeof BOUNDS | 'date' | 'name' | 'start'

/** The ways one cell of this table can be wrong, which are the things a reader is told to do
 *  something different about: write it, write a number, write a whole one, write one inside
 *  the range, and what is wrong with an hour or with a length of time (`forms/clockField.ts`). */
export type WhatIsWrong =
  | 'missing'
  | 'notANumber'
  | 'notWhole'
  | 'outOfBounds'
  | ClockFault
  | LengthFault

/** Every cell of a row in the order the table draws them: the name, the day, what the race is, when it starts and how
 *  long the course is open. */
export const RACE_CELLS: readonly RaceCell[] = [
  'name',
  'date',
  ...MEASURES.filter((one) => one !== 'cutoffHours'),
  'start',
  'cutoffHours',
]

/**
 * WHY ONE CELL OF ONE ROW IS WRONG, or nothing where it is not: the one home for the question.
 *
 * <p>It has three readers and used to have two answers. The marking of a cell (`isWrong`) and the
 * refusal of the save (`whatIsMissing`) asked „is it wrong"; the words under the table
 * (`sentenceFor`) have to ask WHY, and a third reading of the same bounds would have been a third
 * chance to disagree (ADL A31). All three ask here, and the first two are one line each.
 *
 * <p><b>Why it is a reason and not a yes or a no.</b> The table refused „1.200" in the climb with
 * one sentence for the whole table, and that sentence told the climb and the fall to be left
 * empty. An administrator who obeyed it saved a climb of nought over the number he had typed
 * (review of PR 463; WCAG 2.2 SC 3.3.1 and 3.3.3). What is wrong with a cell decides what it is
 * told to type, and four things can be.
 *
 * <p>The order the reasons are asked in is the order a reader can act on them: a cell that is
 * empty is asked for, one that is not a number is asked for a number, one that is a number but
 * is written with a separator is asked for a whole one, and only a number that is whole is asked
 * about its range. A climb of „30.001" is therefore `notWhole` and not `outOfBounds`, because
 * typing 30001 would not be what he meant either.
 *
 * <p>Nothing is wrong with a measure the race does not fix, whichever measure it is: it carries
 * nought on purpose, and nought is outside the bounds on purpose.
 */
export function whyWrong(row: RaceRow, field: RaceCell): WhatIsWrong | undefined {
  if (field === 'name') {
    /* Cut the same way the press cuts it. Asked without `trim`, a name of three
       spaces was refused by the press and the cell that carried it said
       `aria-invalid="false"`: the reader was told the row is wrong and every control
       in it said it was fine, which in a table of twelve rows leaves nowhere to look
       (WCAG 2.2 SC 3.3.1). Measured 23.08.2026. Of the four fields this knows, the
       name was the only one whose two answers disagreed. */
    return row.name.trim() === '' ? 'missing' : undefined
  }

  if (field === 'date') {
    return isoDate(row.date) === '' ? 'missing' : undefined
  }

  if (field === 'start') {
    return clockFault(row.start)
  }

  if (!isBounded(row, field)) {
    return undefined
  }

  const said = row[field]

  /* An empty climb or fall is nought and is inside the range, and a course with no limit is the ordinary one; an empty
     length or duration is not a measure at all. */
  if (said === '') {
    return asksFor(row, field) ? 'missing' : undefined
  }

  const { least, most } = BOUNDS[field]

  if (isALengthOfTime(field)) {
    const seconds = secondsOf(said)

    return lengthFault(said) ?? (seconds >= least * 3600 && seconds <= most * 3600 ? undefined : 'outOfBounds')
  }

  const number = parseNumber(said)

  if (number === null) {
    return 'notANumber'
  }

  /* A measure the server keeps whole takes no separator, asked of the writing: „1.200" metres is
     twelve hundred as often as it is one point two (`forms/numberField.ts`, `isWhole`). The
     coordinator's reasoning, not the owner's words. */
  if (keptWhole(field) && !isWhole(said)) {
    return 'notWhole'
  }

  return number >= least && number <= most ? undefined : 'outOfBounds'
}

/**
 * Whether that one cell of that row is wrong, whatever else in the row is.
 *
 * `whatIsMissing` answers with the **first** thing wrong, which is what the refusal
 * needs; a cell needs to know about itself. Asked by the first, a climb of minus
 * five hundred was marked and the fall of minus nine hundred beside it said
 * `aria-invalid="false"`, so a reader was sent looking somewhere else
 * (WCAG 2.2 SC 3.3.1). Measured 23.08.2026.
 */
export function isWrong(row: RaceRow, field: RaceCell): boolean {
  return whyWrong(row, field) !== undefined
}

/**
 * The key of the sentence that says what is wrong with one cell, built from the cell and the
 * reason and never written out per pair.
 *
 * <p>The name and the day have one sentence each, because for them there is one thing to say. A
 * measure has the four, and the one reason that is worded differently by cell is „not a number":
 * a cell that is kept whole is told a whole number and one that is not is told a number with a
 * comma, because the example in the sentence is what the administrator copies.
 * `admin/raceRows.test.ts` asks the dictionaries about every pair this function can answer.
 */
export function sentenceFor(field: RaceCell, why: WhatIsWrong): string {
  if (field === 'name' || field === 'date') {
    return `admin.race.wrong.${field}`
  }

  /* The two a field of time says itself while it is typed (`forms/TimeField.tsx`), in the same words. */
  if (why === 'hoursPast' || why === 'minutesPast') {
    return `form.errors.${why}`
  }

  if (why === 'notANumber') {
    return `admin.race.wrong.notANumber.${keptWhole(field) ? 'whole' : 'decimal'}`
  }

  return `admin.race.wrong.${why}`
}

/**
 * The bounds of a cell as the sentence about them writes them: the numbers the save holds the cell
 * to (`BOUNDS`), with the decimal separator of the language and no separator for the thousands.
 *
 * <p>No separator for the thousands because the sentence is about a cell that refuses one: „od 0 do
 * 30.000" would be the very writing it has just been told is wrong. And a number of the cell is
 * written by `String`, which is also how the portal sends it, so „0.1" and „1000" come out as
 * themselves. A cell with no bounds (the name and the day) answers nothing.
 */
export function boundsOf(field: RaceCell, locale: string): Record<string, string> {
  if (field === 'name' || field === 'date' || field === 'start') {
    return {}
  }

  /* A length of time in the shape it is typed in, „od 0:06 do 200:00". */
  const written = (number: number) =>
    isALengthOfTime(field)
      ? writtenLength(Math.round(number * 3600))
      : String(number).replace('.', locale === 'sr' ? ',' : '.')

  return { least: written(BOUNDS[field].least), most: written(BOUNDS[field].most) }
}

/**
 * What a row is missing, or nothing where it is finished.
 *
 * The day and its measure are what a race is; a race with no measure the kind it is
 * fixes is not one, and a morning nothing runs on is not a morning. **The climb and the fall are
 * not asked for** (owner, 23.08.2026: „uspon i spust nisu obavezni, jer ako su
 * prazni tumače se kao 0/0"), which is also what the calendar already holds for
 * a flat road race.
 *
 * A length of nought is refused rather than kept: it passes „not empty" and is
 * not a distance, and the whole standing is worked out from it.
 */
export function whatIsMissing(row: RaceRow): RaceCell | undefined {
  /* Walked over every cell the table draws rather than listed, in the order it draws them, so a
     measure added to `BOUNDS` is asked about without anybody remembering to, and the first thing
     wrong is the first one a reader meets.

     A race always has a name, and it cannot be emptied: it opens as the name of its event and may
     be changed, not taken away (owner, 23.08.2026). A row with no name is a row nobody can pick
     out of a list of races.

     The bounds are the ones the race's own form carried until 23.08.2026
     (`definitions/admin-trka.form.json`). The form went with the owner's change and the bounds
     nearly went with it: `min` on a number box is decoration here, because the form is
     `noValidate` and nothing reads `checkValidity`. Measured on the real screen: a climb of
     **minus five hundred** metres saved. `Le = L + (5×AP + 2×AN)/1000` then works out a
     profile that was never run, and the whole standing is worked out from it. */
  return RACE_CELLS.find((field) => whyWrong(row, field) !== undefined)
}

/**
 * Whether every row is finished, which is what the one save button asks before it
 * writes anything at all.
 *
 * Finished and nothing more. Two rows of one length on one morning were refused
 * until 23.08.2026, on the reasoning that a race has no name so nothing tells them
 * apart; the owner said that day that a course can genuinely be run twice over the
 * same distance and the same climb, rarely but really, and that the portal must not
 * forbid it. What tells them apart is the race's own name, which the seventh round
 * gives it (PDL, 23.08.2026).
 */
export function allFinished(rows: RaceRow[]): boolean {
  return rows.every((row) => whatIsMissing(row) === undefined)
}

/**
 * What a row is worth as a record: the three measurements as they will be stored,
 * with an empty climb or fall read as nought.
 *
 * **The category comes with them, and it is not a choice.** A race carries one
 * (`data/types.ts`) and it is the length and nothing else, by the exact value and
 * with no tolerance (PDL P5), so `categoryOf` says it and nobody is asked. The
 * table stopped asking on 23.08.2026, when the owner took the column out („U
 * dodavanju trka na događaju (administriranje) ne treba da postoji Kategorija
 * kolona ipak"), and the writing went with the asking.
 *
 * What that cost was measured by a review: a saved record is merged over the one
 * before it, so a race of 42,2 km whose length is corrected to 10 kept
 * `category: 'marathon'` on the record. Nothing draws it wrong today, because the
 * public screens read the file rather than the layer of edits, and that is
 * precisely why it had to be put back rather than left: the shape of the record is
 * what the database phase inherits, and it would inherit a race that is a marathon
 * and ten kilometres at once.
 *
 * Written here and not left to whoever calls this, because there is one way to
 * store a row and this is it: a second caller working it out again is a second
 * chance to work it out differently (ADL A31).
 */
/**
 * THE TWELVE FIELDS A STORED RACE CARRIES, named rather than left as an index signature.
 *
 * <p>It answered `Record<string, string>` until 28.09.2026, which says nothing about WHICH
 * keys are there: under `noUncheckedIndexedAccess` every read of one is `string | undefined`,
 * so `admin/eventWrites.ts` had to write a fallback for a key this function always fills -
 * a branch nothing could ever take, and the coverage floor is what found it. The shape is
 * written once here, where the keys are, instead of being guessed at wherever they are read.
 */
export type StoredRace = {
  eventId: string
  name: string
  renamed: string
  date: string
  kind: string
  limitSeconds: string
  distanceKm: string
  ascentM: string
  descentM: string
  startTime: string
  cutoffSeconds: string
  category: string
}

/**
 * THE CLIMB OR THE FALL A ROW IS WRITTEN WITH (owner, 21.10.2026, ADL „Trka na vreme zadržava upisan
 * uspon i spust kad ih admin nije menjao, i onda kad je na njoj menjao nešto drugo", cause the
 * review of PR 620: renaming a timed race wiped its climb and its fall).
 *
 * <p>A race of a length writes what its cell holds, an empty one as nought. <b>A timed race writes
 * what its ROW holds as well</b>, and not nought as it did until that day: the table does not draw
 * the two for a timed race (`measuresOf`), so a row read off a race (`rowsOf`) carries the served
 * climb unchanged and that is what goes back, while one the administrator changed (through the kind,
 * which is the only way to reach the cell) goes with the new number. A NEW row holds no climb by then:
 * what was typed into it is emptied when it is made a race on time (`aKindChosen`, owner, 22.10.2026),
 * so what a row on time holds is what the server holds, what a copy copied, or what was typed over a
 * race that is written. Only a number the table would
 * itself have accepted goes, since nothing checks a cell that is not drawn (`isBounded`): a text
 * that is not a number or lies outside its bounds is nought, as it was for every timed race before.
 * A free race carries none (PDL 17.10.2026, `measuresOf`).
 */
function climbOrFall(row: RaceRow, field: 'ascentM' | 'descentM'): number {
  if (raceKind(row.kind) === 'free' || row[field] === '') {
    return 0
  }

  const figure = read(row[field])

  if (measuresOf(row).includes(field)) {
    return figure
  }

  return figure >= BOUNDS[field].least && figure <= BOUNDS[field].most ? figure : 0
}

export function storedRow(row: RaceRow, eventId: string): StoredRace {
  /* Every measure through `read`, so a cell typed with a comma is written as the number it
     is, with the dot the server reads: this is the one door a row of this table leaves by,
     the way `storedNumbers` is the door a form leaves by (owner, 02.10.2026). */
  const distanceKm = read(row.distanceKm)

  return {
    eventId,
    name: row.name.trim(),
    renamed: String(row.renamed),
    date: isoDate(row.date),
    /* Written back as the row carries it, not as a fixed word. A row entered here
       opens as a race of a length, because a length is the only thing this table
       asks for; a row read off a race that already exists carries whatever that
       race is, and saving the event must hand it back unchanged. */
    kind: row.kind,
    /* Hours and minutes in the table, seconds on the record, and nought where the race does
       not run to a limit at all.

       Nought rather than whatever the cell still holds, because a reader may type a
       limit, change their mind about the kind and save: the cell keeps what was
       typed and nothing on the screen says otherwise, so without this the record
       goes out as a race of a length carrying a limit of twenty four hours. That is
       the shape `data/data.test.tsx` refuses in the file, written by the one screen
       that makes races.

       Read without a fallback: a timed race with an empty limit never reaches here,
       because the save asks `allFinished` first and a limit outside its bounds is
       what that refuses. A fallback would be a second answer to a question that has
       one, and nothing could ever fell it. */
    limitSeconds: asksLimit(row) ? String(secondsOf(row.limitHours)) : '0',
    /* And the same the other way: a length belongs to a race that fixes one, so a
       race turned into a timed one does not carry the kilometres somebody typed
       before they changed their mind. */
    distanceKm: asksLength(row) ? String(distanceKm) : '0',
    /* What the row holds for a race of a length or a timed one, and nought for a free one
       (`climbOrFall`): a timed race keeps the climb and the fall it was stored with whenever it is
       saved for something else (owner, 21.10.2026, ADL „Trka na vreme zadržava upisan uspon i spust").
       The route takes the two as numbers whichever kind the race is (`RaceWriteApi`,
       `whatTheEditLeftOut`), and for a free race it does not read them
       (`WhatARaceCarries.figuresOf`), so nought is both accepted and harmless. */
    ascentM: String(climbOrFall(row, 'ascentM')),
    descentM: String(climbOrFall(row, 'descentM')),
    startTime: storedClock(row.start),
    /* Nought of an empty cell, and of a timed race whatever its cell held before the kind was changed. */
    cutoffSeconds:
      takesACutoff(row) && row.cutoffHours !== '' ? String(secondsOf(row.cutoffHours)) : '0',
    category: categoryOf(asksLength(row) ? distanceKm : 0),
  }
}

/**
 * WHETHER A ROW IS A RACE SOMEBODY CHANGED, which is the only kind the save sends (owner,
 * 20.10.2026, ADL „Čuvanje događaja šalje samo trke koje su promenjene": „Trka koju niko nije
 * dirao ne šalje se, pa joj se ništa ne može obrisati", cause PENDING 29091: a timed race lost
 * its climb and its fall each time the event was saved, because the record was written back
 * from a row whose climb and fall the table does not draw, and `storedRow` wrote nought where
 * the table does not draw).
 *
 * <p>`served` is the same race read the way the table opens it (`rowsOf` over what the server
 * has), found by its identity. A row that is new (no identity) or whose race is not among the
 * served ones is always sent: there is nothing to say it is unchanged against.
 *
 * <p><b>Compared as what would be WRITTEN (`storedRow`), not as the text of the cells.</b> A cell
 * typed with a comma against the served dot is the same number; an empty climb is nought; and the
 * climb a timed race holds but does not draw is what it holds on the way out (`climbOrFall`). Compared as
 * text, a race the reader never touched but that this very press had just made (its climb left
 * empty, served back as „0") would be sent again by the retry. A field that differs in what it
 * would write is a field somebody changed; one that differs only in how it is spelt is not. The
 * identity and `place` are what the row is found by and are not compared.
 */
export function isChanged(row: RaceRow, served: RaceRow | undefined): boolean {
  if (served === undefined) {
    return true
  }

  const now = storedRow(row, '')
  const was = storedRow(served, '')

  return Object.entries(now).some(([key, value]) => value !== Reflect.get(was, key))
}
