import { fieldDate } from '../../forms/dateField'
import { WHOLE } from '../../components/crop'
import { cena, clan, dogadjaj, liga, moderator, sponzor, strana, tim, trka } from '../../forms/definitions'
import { nextMemberNumber } from '../../data/memberNumber'
import { nextIdentity } from './raceIds'
import { isoDate } from '../../forms/dateField'
import { slugify } from '../rulebookToc'
import { applyChanges, fieldValue, recordValue } from '../../forms/records'
import type { DerivedField, FieldDef, FieldError, FormDef, FormValues } from '../../forms/types'
import { ADMIN_SYMBOL, type AdminSymbol } from '../../app/adminSymbol'
import { recordKey } from '../../session/context'
import type { Created, Creations, Deletions, Edits } from '../../session/context'

/* The seven entities administration owns, described rather than programmed.
 *
 * Each one is a JSON definition of its fields and a few facts about the record
 * behind them: what it is called, where its screen lives, what its identity is
 * called, and what it carries that the form does not ask about. There is one
 * renderer, one editor and one list merger for all seven, so an eighth entity is a
 * JSON file and four lines here, never a screen (PDL P30).
 *
 * This list is also what the list of entities and the rights matrix are built
 * from, so an eighth entity appears on both the day it is added rather than on the
 * day somebody remembers a second list.
 */
export type EntityDef = {
  /**
   * Both the key its new records are remembered under in the session and the
   * stem of the two headings in the dictionary: admin.form.new.<id> and
   * admin.form.edit.<id>. Serbian will not interpolate a noun into "new", so the
   * titles are written out rather than composed.
   */
  id: string
  /** The words that name it: on the list of entities, and over its column in
   *  the rights matrix. */
  labelKey: string
  /** Where its screen lives, below the language. */
  path: string
  /**
   * Whether only the superadmin reaches it, rather than everybody on staff.
   *
   * True of moderators alone, and it is the whole difference between the two
   * roles: the superadmin does nothing a moderator cannot, he decides what the
   * moderator may (PDL P21). A moderator who could open this screen would be a
   * moderator who could tick his own boxes.
   */
  superadminOnly?: boolean
  /**
   * Whether the set of records is fixed: nothing added, nothing removed, only
   * changed.
   *
   * True of the price list alone (owner, 30.07.2026), whose rows are the four
   * windows of the year. It keeps its right in the matrix and its guard like
   * every other entity, and it leaves the section of entities, which is the
   * place for the ones that are created and removed.
   */
  fixed?: boolean
  form: FormDef
  /** The field that names a record. Taken from the form where the form asks for
   *  it, handed out or made up where it does not: the address of a written page
   *  is typed in, the id of an event is not something anybody should be typing. */
  idField: string
  /**
   * How a record gets an identity the system owns, given every identity that is
   * spoken for. Only members have one: a member number is handed out first free
   * in order and an administrator never types it (PDL P8, 30.07.2026).
   *
   * The other seven either ask for their identity on the form or get a made up
   * one, and neither of those needs to know what is taken.
   */
  handsOutIdentity?: (taken: string[]) => string
  /** What the record carries that the form leaves alone, so a created record has
   *  the same shape as a generated one and the lists cannot tell them apart. */
  blank: Record<string, unknown>
  /**
   * What a new record's form opens on, where an empty field is the wrong answer.
   *
   * Different from `blank`, which is what the record carries and the form never
   * asks about. This is asked about: the day of a race is a field somebody may
   * change, and it starts on the day of the event it is being entered under.
   */
  start?: FormValues
  /**
   * What the record carries that is read off the fields rather than asked for.
   * Shown on the form as words, and written onto the record on saving.
   *
   * The record as it was is handed in where there is one, because one derived
   * value is not a function of the fields alone: an address that was written
   * once must not be rewritten by a save that did not touch what it is made of
   * (`EVENTS`, and the events whose address carries more than the rule can
   * build).
   */
  derived?: (values: FormValues, was?: Record<string, unknown>) => DerivedValue[]
}

/** A derived value as the record needs it: the words the form shows, plus the
 *  value that is written down. */
export type DerivedValue = DerivedField & { value: string }

/**
 * Three things are deliberately not on the member form.
 *
 * Membership of a team, because a competitor joins a team through a request or an
 * invitation, and never because an administrator typed an id (PDL P13).
 *
 * The member number, because the system hands it out: first free in order, at the
 * moment somebody records that the fee arrived, and never typed by an
 * administrator (PDL P8, 30.07.2026). It was an obligatory field of six digits
 * with a rule beside it and a check that the number was still free; all three go,
 * and what they were protecting is now the property of the one function that
 * hands the number out.
 *
 * And whether the membership is active, which was a box saying that an unpaid
 * member has an account but is visible nowhere. Nothing reads it any more: a
 * member who has not paid is not in the member list at all, they wait in the
 * queue of memberships (ADL A4d). Leaving the box on the form was a way to put
 * back into the list exactly what that change took out of it, so it is gone and
 * the flag is set here, where the shape of a record is decided.
 */
export const MEMBERS: ListedEntity = {
  id: 'members',
  symbol: ADMIN_SYMBOL.memberCard,
  labelKey: 'admin.members',
  path: 'administracija/clanovi',
  form: clan,
  idField: 'memberNumber',
  handsOutIdentity: nextMemberNumber,
  /* Every field the record carries that no field on the form asks about. A missing one is
     `undefined`, not a default, and that is worse than a wrong value: `undefined` is not
     `'none'`, so a member entered here had their year of birth published without anybody
     choosing it; the profile threw before that on a biography that was not there; and a
     boolean that is absent takes the string „false" off the overlay, which is true, so a
     member could tick „hide my profile" and never untick it again (reviews, 06.09.2026).

     Held against the served record rather than against this list, in
     `entityForms.test.tsx`: a list of fields is exactly the thing that goes quietly short. */
  blank: {
    teamId: null,
    teamSince: null,
    active: true,
    bio: '',
    referralCode: '',
    referredBy: null,
    profileHidden: false,
    birthdayShown: 'none',
    /* A member entered here holds no season yet, so he stands in no table (`Competitor.categories`)
       and his card names no category until the server works one out for him (V81). */
    category: null,
    categories: [],
    /* The portrait and its square, neither of which any field here asks for and both of
       which the record carries since 26.09.2026 (PDL P28f). An administrator never types
       one: a member sends a picture and a moderator approves it (`MePhotoApi`,
       `VerificationWriteApi`), so this is exactly the „every field the record has,
       including the ones no field asks for" case the team above is under.

       **And the fault it prevents has already happened once, to a team.** `Portrait`
       decides between a photograph and a monogram by asking whether `photo` is null, and a
       field that is simply ABSENT is `undefined`, which is not null: without these two
       lines every member entered in the administration would draw an empty picture element
       where their initials belong. That is the measurement written on `logo` in `TEAMS`
       and in `entityForms.test.tsx`, word for word, on a different record.

       **BOTH ARE `null`, AND THE SQUARE IS NOT `WHOLE` THE WAY A TEAM'S IS.** The first
       draft of this line copied `TEAMS` and was caught by
       `entityForms.test.tsx`: „a field the data ever leaves empty is a field a record is
       allowed not to have". The two records differ, and the difference is in the answer
       rather than in the taste. Every served team carries a square whether or not it has a
       logo, so `WHOLE` is right there. `CompetitorApi` reads a member's two off one JOINED
       row of `photo`, so they „go out together or neither does": thirty of the thirty two
       served members answer null for both. A `WHOLE` here would claim a square for a member
       with no picture to cut, which is the exact thing `data/types.ts` writes out under
       `Team.crop` as the reason that field is nullable at all. */
    photo: null,
    crop: null,
    /* And the small one cut from it, null with the other two (PDL, 23.10.2026). */
    smallPhoto: null,
  },
}

export const EVENTS: ListedEntity = {
  id: 'events',
  symbol: ADMIN_SYMBOL.eventFlag,
  labelKey: 'admin.events',
  path: 'administracija/dogadjaji',
  form: dogadjaj,
  idField: 'id',
  /* An event entered by hand came out of nothing, and says so. Without this the
     field was simply missing from the record while the type promised a string,
     and the walk of editions stopped on the second of its two guards rather
     than the first (data/editions.ts).

     The other two the same way since 27.08.2026, and for the same reason rather
     than for a new one. Both are optional, so a form saved without them writes
     nothing at all; the type promises a string, and the event's page asks each of
     them whether it is empty before it draws (EventDetail.tsx). Asked of a field
     that is missing rather than empty, `!== ''` is true, so the page would draw a
     paragraph with nothing in it and a link with no address. Nothing reaches that
     state today, because `emptyValues` seeds both with `''` (forms/validate.ts)
     and every event in the file carries them; this is the record saying what it
     is worth rather than a screen guessing. */
  /* Nothing, and not an empty string: an event nobody copied has no event
     behind it, which is what `/api/events` answers with (`CalendarApi.Event`,
     `Long copiedFrom`).

     And not highlighted: `highlighted` is the server's to work out from the event's own choice and the leagues
     that count it (owner, PDL 24.11.2026, „Istakni događaje"), and the form asks only the own choice. A record
     made here is drawn in the administration's list and nowhere gold; the calendar reads the server again,
     because the save drops `/api/events`. */
  blank: { copiedFrom: null, description: '', link: '', highlighted: false },
  /* What a new event opens holding, and every one of the three is the answer
     nearly every event gives (owner, 10. and 11.08.2026): it is a race, it is
     not featured, and it is run in Serbia. A required field whose answer is the
     same ninety nine times in a hundred is a press taken from whoever is
     entering a whole calendar.

     The country is here rather than on a field of its own, because it is the
     second half of the town and has no field (forms/types.ts): the place field
     fills it from the codebook when the town is one the codebook has, and this
     is where it starts for a town it does not. */
  start: { kind: 'race', featured: 'no', country: 'RS' },
  /**
   * The address the event answers at, from its name and its year.
   *
   * Not on the form and never will be, for the same reason the category of a
   * race is not: it is read off what the form does ask for, so there is nothing
   * to decide and nothing to get wrong. The generated events are named this way
   * (`btl-produkt/istorijski-podaci/napravi-mock.py`) and so anything entered
   * here matches what is already there.
   *
   * It used to be blank, which meant every event entered by hand answered at
   * `/kalendar/`, an address that is no event: the record was in the
   * administration's list and nowhere a visitor could reach. Nothing said so,
   * because nobody looks for an event they have just typed in. Copying an event
   * is what made it impossible to miss (owner, 03.08.2026).
   *
   * Off the form since 11.08.2026 and still in the confirmation of the save,
   * which is where an administrator about to send somebody a link reads it.
   */
  derived: (values, was) => {
    const address = addressOfEvent(values, was)

    return [
      {
        name: 'slug',
        labelKey: 'admin.field.eventSlug',
        value: address,
        shownKey: address,
        /* Not on the form any more (owner, 11.08.2026). It is made from the
           name and the year, so there was nothing to do about it there; it is
           still written on every save, which is what it is for. */
        hidden: true,
      },
    ]
  },
}

/**
 * The address a save leaves the event at.
 *
 * Worked out from the name and the year, except where nothing that goes into it
 * has changed: then the address the record already carries stays, whatever it
 * is. Two reasons, and both are about records the rule cannot build.
 *
 * The first is history. Some events of one name were run twice in one year, so
 * their address carries the month as well (Gradska liga, 2017); recomputed on a
 * save that changed the town, it would collapse onto the address its sibling
 * answers at, every result of it would come loose, and the sibling could never
 * be saved again.
 *
 * The second is the point of the year (owner, 10.08.2026): an event put off a
 * week keeps its address and everything joined to it. Rewriting an address that
 * nobody asked to change is the same fault in a smaller size.
 */
export function addressOfEvent(values: FormValues, was?: Record<string, unknown>): string {
  const wanted = eventSlug(String(values.name), String(values.date))

  if (was === undefined) {
    return wanted
  }

  const before = eventSlug(String(was.name), fieldDate(String(was.date)))

  return before === wanted ? String(was.slug) : wanted
}

/**
 * Why this event cannot be saved, or nothing.
 *
 * Two events at one address is the fault this exists to stop. The address is
 * read off the name and the year (`eventSlug`), and copying an event keeps both
 * until somebody moves it, so pressing Kopiraj and saving without touching the
 * date wrote a second record answering at the first one's address. A copy is
 * made for the next season, so moving it out of the year is the ordinary thing
 * to do with one.
 * Everything that joins to an event by address then means both of them: the
 * results of the one are the results of the other, and deleting either takes
 * the other's with it.
 *
 * Said on the form rather than refused quietly, and on the date, because the
 * date is what a copy is expected to change.
 */
export function eventClash(
  values: FormValues,
  taken: string[],
  was?: Record<string, unknown>,
): Record<string, FieldError> {
  /* The address the save will leave, not the one the rule would build out of the
     fields: an event whose address carries more than the rule can build keeps it
     (`addressOfEvent`), and asked about the rule's answer instead, a save that
     changed the town was refused for an address it was not going to take. */
  const address = addressOfEvent(values, was)

  return taken.includes(address) ? { date: { key: 'admin.eventTaken' } } : {}
}


/**
 * The address an event answers at: its name, then the year it is run in.
 *
 * The year is part of it because the same race is run every year and the name on
 * its own would collide with itself: there are three events called Resolution
 * Run in the data and they are three different mornings. The year rather than
 * the whole day (owner, 10.08.2026), because an address is read and typed by
 * people: beogradski-maraton-2027 is the Belgrade marathon of that season, and
 * a day in it is a detail that also changes when the race is put off a week.
 *
 * Which is why it is the year and not the day: an event moved inside its season
 * keeps its address, and everything joined to it by address stays joined.
 */
export function eventSlug(name: string, date: string): string {
  /* Both shapes, because both reach here: a form speaks dd/mm/gggg and a record
     keeps gggg-mm-dd, and the copy of an event hands over what the record keeps.
     Read as a form value alone, the copy's address came out with no year at all
     and the rule could never have built it. */
  const day = ISO_DAY.test(date) ? date : isoDate(date)
  const written = slugify(name)

  /* The whole day where the name cannot be spelt at all. The calendar carries
     Greek races (Υψηλάντειος Αγώνας Δρόμου), and the table of letters spells
     Latin and Cyrillic: with the name gone the address would be the year and
     nothing else, so two Greek races of one season would answer at one address
     and the refusal would say the name is taken, which is not what is wrong. */
  if (written === '') {
    return day
  }

  return [written, day.slice(0, 4)].filter((part) => part !== '').join('-')
}

/** What a stored date looks like, as against what a form writes. */
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/**
 * The category of a race is not on the form and never will be: it is read off
 * the distance, by the exact value with no tolerance (PDL P5), so a race entered
 * as 42.2 km is a marathon and there is nothing to decide. It was a free choice
 * beside the distance, which let a marathon be saved as a short race and made
 * the board of most marathons lie.
 */

export const RACES: EntityDef = {
  id: 'races',
  /* Neither of these two is read by anything. A definition carries both because
     every entity does, and the races are the one entity whose screen is inside
     another: nothing routes the address since 06.08.2026, and the words are on
     the list of entities, which the races left the same day. They stay as what
     the entity is called and where it would live, so a definition is a whole
     entity rather than the part that happens to be used today. */
  labelKey: 'admin.races',
  path: 'administracija/trke',
  form: trka,
  idField: 'id',
  blank: {},
  /* Nothing derives anything here any more. The category of a race is read off
     its length where the row is drawn (`EventRaces.tsx`), which is the same rule
     in the one place a race is now entered; the form this entity carries is not
     rendered by any screen since 23.08.2026. */
}


export const TEAMS: ListedEntity = {
  id: 'teams',
  symbol: ADMIN_SYMBOL.vest,
  labelKey: 'admin.teams',
  path: 'administracija/timovi',
  /* THE SCREEN AT THIS ADDRESS IS THE SUPERADMIN'S ALONE since phase 3 (the plan of 20.12.2026; owner, 19.12.2026: „Do tada
     se ekran završava sa današnjim pravima, a vidi ga samo superadmin”; the right by page is a job of its own after all
     the screens are merged), so a box for it in the matrix would be ticked and mean nothing. */
  superadminOnly: true,
  form: tim,
  idField: 'id',
  /* What the form does not ask for but every team carries. A screen reads
     `team.bio` and splits it into paragraphs, so a team made without one is a
     team whose page cannot be drawn. */
  /* A team entered by an administrator has no logo and so nothing to cut:
     the whole picture is what a record with no picture holds
     (components/crop.ts). Without the logo the field was simply missing and a
     team made here drew an empty picture element instead of its initials,
     which is why both are written out rather than left to a default. */
  /* And nobody named on it in place of his record (`Team.alsoInTheTeam`): a team made during
     this visit is made by somebody signed in, and to him every record names its own team. */
  /* And nobody known to lead it (`Team.leading`, owner, PDL 20.12.2026, R2): who leads is the server's answer, and a
     team made in this visit has not been asked about, so `teamAdminOf` works it out of the roster instead. */
  blank: { bio: '', logo: null, crop: WHOLE, smallLogo: null, alsoInTheTeam: [], leading: null },
  /**
   * The address the team answers at, from its name.
   *
   * The same reasoning as the event's, and the same fault it had: `slug` was
   * blank on anything entered by hand, so a team entered in the administration
   * or approved out of the queue sat in the list carrying no address at all. A
   * team's name has no day to go with it, because a team is not run once a year.
   *
   * What this fixes is the record. **[ISPRAVLJENO 05.09.2026]** Until that day no
   * public screen read the overlay this prototype keeps its changes in, so a team
   * approved today was not on `/tim/…` whatever its address said (PENDING, R7). The
   * team's own page reads it now, because the two things it draws — who administers
   * the team and who is in it — are one fact and were being read from two places at
   * once (review, 05.09.2026). **And the standing of the teams reads it too**, since
   * the day „Obriši tim" was written: the owner asked that deleting a team take its
   * points out of the table, and a table reading the file went on drawing the deleted
   * team with them. R7 is what it says about the other public screens, which do still
   * read the file and go with the database.
   */
  derived: (values) => [
    {
      name: 'slug',
      labelKey: 'admin.field.teamSlug',
      value: slugify(String(values.name)),
      shownKey: slugify(String(values.name)),
    },
  ],
}

/** Which events count towards a league is not on the form: there is no field
 *  type for a list of records, and inventing one to hold forty-six event ids
 *  would be a worse screen than the one that assigns them properly. */
/**
 * A competition that runs alongside the league, which is what this table is for and
 * the Balkan league is not one (PDL P15a, owner 22.09.2026: „Ne kreira se i ne
 * moderira", „BTL ne treba da se čuva na isti način kao ostale lige").
 *
 * **THE SEASON THE FORM OFFERS AND THE SEASON THE ROUTE TAKES.** Until 24.09.2026 the
 * form offered every year from 2014, the schema demanded 2027 or later, and the owner's
 * decision said „tekuća ili naredna" - three answers to one question, and the first entry
 * with 2014 passed the form and came back a 500. He settled it the same day: the ROUTE
 * decides, the form agrees with it, the schema stays as the floor.
 *
 * ~~The floor here is `admin-liga.form.json`, whose `min` is now the first season the
 * league has. It is the nearest a written definition can come: a JSON file cannot read a
 * clock.~~ Since 23.11.2026 the season is a box of choices worked out of the portal's day
 * (owner, PDL „Tri brze izmene administracije": „Želim dropdown gde mogu izabrati naredne
 * dve sezone", the year and the next and never before 2027), handed to the form by
 * `AdminLeagues.tsx` out of `leagueSeasons.ts`, so the form offers exactly what the route
 * takes. `LeagueWriteApi.add` still holds the whole sentence and refuses everything else BY
 * NAME, which is what this screen says when a request loses a race against the turning year.
 */
export const LEAGUES: ListedEntity = {
  id: 'leagues',
  symbol: ADMIN_SYMBOL.medal,
  labelKey: 'admin.leagues',
  path: 'administracija/lige',
  form: liga,
  idField: 'id',
  /* No address here: the form asks for one, and an empty default is exactly what
     left a league answering at /liga/ (PENDING, 10.08.2026).

     **Both lists, because a record made during a visit has to be a `League` and the type says it
     carries both** (`data/types.ts`, since 01.10.2026): a competition that has just been made
     counts no race, and so names no day. The races are what is counted; the days are the empty list
     the server would derive from them.

     **And no mark** (V108, owner 23.11.2026, PDL „Pravi logo lige”): a competition is made with none and
     drawn with its initials, the three halves null together as the server answers them, so the box of the
     mark in its form starts from what a new one really is. */
  blank: { raceIds: [], eventIds: [], logo: null, crop: null, smallLogo: null },
}

/**
 * THE SPONSORS OF THE FRONT PAGE (owner, PDL 24.11.2026, „Strana za upravljanje sponzorima u
 * Administraciji → Podaci → Sponzori": „Zelim da mogu da u sekciji Administracija > Podaci odem na
 * Sponzori, i da tu dodajem, menjam ili brisem sponzore").
 *
 * <p>An entity like the others, so it is in the navigation of „Podaci", behind its own door
 * (`needs.ts`) and a column of the moderators' matrix, the right `entity:sponsors`: „Sponzore uređuje i
 * moderator sa pravom (novo pravo „Sponzori”, kao ostala prava), ne samo administrator."
 *
 * <p>Filed under the id the database hands out (`SponsorWriteApi.Written`), never typed. The form is the
 * name, the link, the two descriptions and three boxes; the logo and the place in the order are not on
 * it, because each writes at once through a route of its own (`admin/SponsorLogo.tsx`, and the arrows of
 * the list), the arrangement a league's mark has.
 *
 * <p>Its screen re-reads the server after every write instead of laying what was typed over the list
 * (`admin/AdminSponsors.tsx` says why), so nothing makes a record out of `blank` on that screen; the
 * blank is the record a new sponsor really is, all the same: no English description and no logo.
 */
export const SPONSORS: ListedEntity = {
  id: 'sponsors',
  symbol: ADMIN_SYMBOL.diamond,
  labelKey: 'admin.sponsors',
  path: 'administracija/sponzori',
  form: sponzor,
  idField: 'id',
  blank: { descriptionEn: null, logo: null },
}

/* The one entity whose rows are the year itself: four windows that tile it and
 * repeat, plus the junior price that has none. Nothing is added and nothing is
 * removed (owner, 30.07.2026), so it is not in the section that is about
 * creating and removing; it is a screen of administration. */
export const PRICING: ListedEntity = {
  id: 'pricing',
  symbol: ADMIN_SYMBOL.priceTag,
  labelKey: 'admin.pricing',
  path: 'administracija/cenovnik',
  form: cena,
  idField: 'key',
  fixed: true,
  blank: {},
}

/** A written page is a title and a list of sections. The form reaches the first
 *  section, which is what a page starts with; the rest wait for the editor that
 *  arrives with the database. */
export const PAGES: ListedEntity = {
  id: 'pages',
  symbol: ADMIN_SYMBOL.page,
  labelKey: 'admin.pages',
  path: 'administracija/strane',
  form: strana,
  idField: 'slug',
  blank: { sectionCount: 1 },
}

/**
 * The sixth, and the one that is unlike the other six in what it is for rather
 * than in how it is entered (PDL P28a, 30.07.2026).
 *
 * The form asks for three things and nothing else. What a moderator may do is
 * not on it and must not be: rights are ticked in the matrix on the same screen,
 * a box per entity and a box per queue, and a second place to set them would be
 * a second answer to one question. A moderator entered here therefore starts
 * with none, which is exactly what a newly made moderator is.
 *
 * The identity is made up rather than typed, like four of the other six. The
 * address of a moderator is the obvious candidate and is deliberately not used:
 * it is the one field on the form somebody may have to correct, and an identity
 * that changes takes every right hung off it with it.
 */
export const MODERATORS: ListedEntity = {
  id: 'moderators',
  symbol: ADMIN_SYMBOL.key,
  labelKey: 'admin.moderators',
  path: 'administracija/moderatori',
  superadminOnly: true,
  form: moderator,
  idField: 'id',
  blank: { rights: [] },
}

/**
 * Every entity with a screen of its own, in the order the section lists them
 * (owner, 06.08.2026).
 *
 * The races are not among them: a race is one length of one morning and is
 * edited inside its event, which is the only place that knows which event it
 * is. Its definition stands above all the same, because the form is the same
 * form (`racesOf`).
 *
 * Nor are the ducats: they are a catalogue in the rulebook and a collection on
 * a profile (PDL P11), and the definitions behind them are not something
 * administration edits day to day.
 */
export const ENTITY_FORMS: ListedEntity[] = [
  MEMBERS,
  EVENTS,
  TEAMS,
  LEAGUES,
  /* After the competitions and before the written pages (24.11.2026): an entity of the league's own
     records rather than of its texts. MY CHOICE of place, and not a decision: the owner named the
     section („Administracija > Podaci") and not the row. */
  SPONSORS,
  PAGES,
  MODERATORS,
  PRICING,
]

/**
 * An entity with a screen of its own, and so with a place in the strip beside administration.
 *
 * Its drawing is asked of the type rather than of a list somewhere else (owner, 28.11.2026, PDL P21, O10:
 * „samo ikonice i oblačić sa imenom”): an entity added to `ENTITY_FORMS` without one is a compilation
 * error, never a blank square in the strip. The races have no such place, so they are a plain `EntityDef`.
 */
export type ListedEntity = EntityDef & {
  symbol: AdminSymbol
}

/** What the editor is open on: a record being changed, or a new one. */
export type Editing =
  | {
      mode: 'new'
      /**
       * What the empty form opens holding, over and above the entity's own
       * `start`. The calendar uses it: a `+` pressed on a Saturday opens the
       * form with that Saturday already in the date, which is the whole of what
       * the shortcut saves (owner, 12.08.2026).
       */
      start?: FormValues
    }
  | { mode: 'one'; record: Record<string, unknown> }

/** Whether the form itself asks for the identity of the record it creates. */
export function namesItself(entity: EntityDef): boolean {
  return entity.form.fields.some((field) => field.name === entity.idField)
}

/**
 * Whether this entity's records are identified by a number the system counts up.
 *
 * **Read off the name of the identity, which is not a coincidence but the shape of
 * the schema.** Everything the backend files under `id` is a `bigserial` it hands
 * out (`CalendarApi`, `TeamApi`, `LeagueApi`, `ModeratorApi`); everything with a
 * natural key is named for that key instead, and there are three of them: a member
 * is `memberNumber`, a written page is `slug`, a price window is `key`. So this
 * needs no list to keep in step with, and `entityForms.test.tsx` holds it against
 * the files the portal actually serves.
 *
 * Two callers and one rule: `idFor`, which hands out the next one, and
 * `recordFrom`, which puts it on the record as a number rather than as the text
 * the session carries it in.
 */
export function numbersItsRecords(entity: EntityDef): boolean {
  return entity.idField === 'id'
}

/**
 * The identity a record about to be created gets, in the three ways an entity can
 * come by one: handed out by the system out of what is free, typed where the form
 * asks for it, or made up where nobody should be typing it.
 *
 * `taken` is every identity that is spoken for, which is what makes the first of
 * the three possible. The list is the one the screen is showing rather than the
 * file it read, so numbers taken by records entered during this visit are in it.
 */
export function idFor(
  entity: EntityDef,
  values: FormValues,
  made: string[],
  taken: string[],
): string {
  if (entity.handsOutIdentity !== undefined) {
    return entity.handsOutIdentity(taken)
  }

  if (namesItself(entity)) {
    return String(values[entity.idField])
  }

  /* What is left is a record filed under a number, and that is not a fallback but
   * the only remaining case: an entity either hands out its own identity, or asks
   * for it on the form, or is filed under `id`, and `id` is a `bigserial`
   * (`numbersItsRecords`). `overlayKeys.test.ts` holds that against the files the
   * portal serves.
   *
   * **Counted DOWN from nought over what this visit has made**, which is the whole
   * of what it has to be counted over: a `bigserial` never reaches here, so a
   * record out of the file cannot hold the number this hands out and does not have
   * to be looked at (`raceIds.ts`, `nextIdentity`). Never the length of the list:
   * the length goes back down, so making two, deleting the first and making a
   * third hands the third the identity the second holds, the list draws two rows
   * under one key, and a change to either reaches both.
   *
   * Anything on the list that is not a whole number is stepped over rather than
   * read as one; `Number('')` is nought and `Number('x')` is not a number, and
   * either read as an identity is the one fault this counter exists to prevent. */
  return String(nextIdentity(made.map(Number).filter((one) => Number.isInteger(one))))
}

/**
 * Whether the address typed into the form is answered at by something already,
 * as an error beside that field.
 *
 * An address is unique or it is not an address. Without this it was taken as
 * typed: two written pages answered on /pravilnik, the list drew two rows under
 * one key, and one change reached both, because the overlay of changes is keyed
 * by the identity a page is filed under, which is its address.
 *
 * Only for the two entities whose form asks for one: a written page, filed under
 * its address, and a league, filed under an id nobody sees and answering at an
 * address somebody chose (`addressField`). An event's address is worked out from
 * the name and the year and refused by a rule of its own (`eventClash`). A member
 * number is unique too (PDL P8) and kept so by being handed out rather than
 * checked: the number the system gives is the first nobody holds, so there is no
 * typed value to refuse. The rest are filed under an identity nobody types.
 */
export function takenAddress(
  entity: EntityDef,
  values: FormValues,
  taken: string[],
): Record<string, FieldError> {
  /* The field the address is typed into, which is the identity for a written
     page and a field of its own for a league: a league is filed under an id it
     never shows and answers at an address somebody chose (`zimska-liga` is not
     what the rule would make of "Zimska liga 2028"). Either way it is the one
     field two records must not share. */
  const named = addressField(entity)
  const typed = String(values[named] ?? '').trim()

  return named !== '' && taken.includes(typed) ? { [named]: { key: 'form.errors.taken' } } : {}
}

/**
 * Which field of a form carries the address, or nothing where the form does not
 * ask for one.
 *
 * It is the field called `slug`, wherever it appears, and that is the whole
 * rule. A written page is filed under its address, so for it the field is the
 * identity as well; a league is filed under an id nobody sees and answers at an
 * address somebody chose, so there it is a field like any other. An event is
 * neither: its address is worked out from the name and the year and never typed,
 * so its form has no such field and this answers with nothing.
 */
export function addressField(entity: EntityDef): string {
  return entity.form.fields.some((field) => field.name === 'slug') ? 'slug' : ''
}

/**
 * What a form holds, value by value, with the field each value belongs to.
 *
 * Walked from the values and matched to the fields, rather than walked from the
 * fields and reaching into the values by name. The two are one thing seen twice:
 * a form's values are written from that same form's fields and cover them
 * exactly (forms/validate.ts, emptyValues). Reaching in by name is nevertheless
 * a question that can be asked about a field the values say nothing about, and
 * whatever the answer to that question were, it would be a value nobody typed
 * being written into a record or shown on a confirmation as though somebody had.
 * Paired this way there is no such question: every value that comes out arrived
 * with the field that describes it.
 */
export function fieldValues<T extends string | boolean>(
  form: FormDef,
  values: Record<string, T>,
): { field: FieldDef; value: T }[] {
  return Object.entries(values).flatMap(([name, value]) =>
    form.fields.filter((field) => field.name === name).map((field) => ({ field, value })),
  )
}

/**
 * A created record in the shape the lists read.
 *
 * Everything that was written, and not only what a field asked for. A record is
 * what was made; a form is one way of filling it, and there are values that
 * reach here without a field of their own: the country a place field writes
 * beside the town (forms/types.ts), and the event a copy says it came out of
 * (event/EventActions.tsx). A loop over the fields drops both in silence, which
 * is how an event once went in filed in no country at all while the form had
 * been holding one the whole time.
 *
 * Written before the fields rather than after, so a value that is a field is
 * converted by `recordValue` and a value that is not stays the text it was.
 */
export function recordFrom(entity: EntityDef, created: Created): Record<string, unknown> {
  const record: Record<string, unknown> = { ...entity.blank }

  for (const [name, value] of Object.entries(created.values)) {
    /* Through the same door a change goes through, so a value the form never asked
       for lands in the shape the record keeps rather than as the text the session
       carried it in (`forms/records.ts`, `applyChanges`). The event a copy came out
       of is such a value: written straight, a copy said it came out of the event
       „1" and the chain of editions, which reads numbers, found nothing. */
    record[name] = fieldValue(applyChanges({ [name]: record[name] }, { [name]: value }), name)
  }

  for (const { field, value } of fieldValues(entity.form, created.values)) {
    record[field.name] = recordValue(field, value)
  }

  /* What the form did not ask for but the record carries all the same, read off
     what it did ask for: the category of a race is its distance (PDL P5). */
  for (const value of entity.derived?.(created.values) ?? []) {
    record[value.name] = value.value
  }

  /* As a number where the entity is filed under one, because that is what the
     record carries and what the served file holds; the session keeps every
     identity as text, so this is where the two meet (`numbersItsRecords`). */
  record[entity.idField] = numbersItsRecords(entity) ? Number(created.id) : created.id

  return record
}

/**
 * Everything administration has changed, handed over whole.
 *
 * One argument rather than three, so a tenth screen cannot be written that reads
 * the changes and the creations and forgets the deletions: the type says all
 * three or none, and a record somebody deleted going on standing in a list is
 * the kind of thing nobody reports because it reads as a screen that has not
 * refreshed.
 */
export type Overlay = { edits: Edits; creations: Creations; deletions: Deletions }

/**
 * Everything the list shows: what was created during this visit first, then what
 * was generated, all of it read through the overlay of changes.
 *
 * The cast is the one place the prototype admits it has no database. A created
 * record is built out of a form definition and a table of defaults, so nothing
 * can prove its shape at compile time; the tests prove it at run time instead.
 *
 * ADL A14 bans assertions and the linter refuses them, so this one is refused
 * by name rather than left to pass unnoticed. What takes it away is a backend
 * that answers with records of a known shape, not a rewrite here: any other
 * spelling of it (`any`, a hand-written type guard) makes the same claim with
 * less said.
 */
export function recordsOf<T extends object>(
  entity: EntityDef,
  base: T[],
  { edits, creations, deletions }: Overlay,
): T[] {
  // oxlint-disable-next-line typescript/consistent-type-assertions
  const made = (creations[entity.id] ?? []).map((one) => recordFrom(entity, one) as T)
  const gone = deletions[entity.id] ?? []
  /* The family and the identity together, because a `bigserial` is only unique
     inside its own table (`session/context.ts`, `recordKey`). */
  const identity = (one: T) => String(fieldValue(one, entity.idField))
  const key = (one: T) => recordKey(entity.id, identity(one))

  /* Deletions are read past the generated records only. What was entered during
     this visit is dropped when it is deleted (SessionProvider), so it is never
     in here to be filtered; filtering it here as well would mean that entering a
     member under a number that a deletion had just freed produced a member who
     saved, confirmed, and was then not in the list, with the next member handed
     the same number again, and again after that. */
  return [...made, ...base.filter((one) => !gone.includes(identity(one)))].map((one) =>
    applyChanges(one, edits[key(one)]),
  )
}
