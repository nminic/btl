/* A form is data, not code (PDL P30). The owner changes a field by editing a
 * JSON file; nobody touches a component. Hence a closed set of field types and
 * a closed set of rules: anything outside them cannot be described, and that is
 * on purpose.
 */

import type { FailedRead } from '../data/useResource'

export type FieldType =
  | 'text'
  | 'email'
  | 'password'
  | 'date'
  | 'number'
  /** An hour of a day, typed into two boxes and kept as „09:00" (`TimeField.tsx`, `clockField.ts`). */
  | 'clock'
  | 'select'
  /** The whole world, with the region the league runs in on top. Its own type
   *  because a list of 252 countries has no business being copied into a form
   *  definition. */
  | 'country'
  /**
   * A town, offered out of the codebook of the world from the second letter,
   * each answer carrying the country it is in (owner, 10.08.2026).
   *
   * It writes two values: its own, and `country`. That is fixed rather than
   * configured, because a form has one place on it and the country of that
   * place has one name; a setting here would be a knob with one position. The
   * country field goes off the form when a place field goes on it, so
   * `emptyValues` puts `country` in the values itself (src/forms/validate.ts).
   */
  | 'place'
  /**
   * One answer out of two or three, drawn as buttons rather than as a list.
   *
   * For the questions whose answers are short, few, and worth seeing at once:
   * „Muški / Ženski", „Početnička / Starosna" (owner, 11.08.2026).
   * Nothing is chosen to begin with and exactly one must be, which is what a
   * group of radio buttons is; the buttons are what it looks like, and the radio
   * is what it is, so the keyboard behaves the way every other one does.
   */
  | 'choice'
  | 'checkbox'
  | 'textarea'
  /**
   * A picture the member hands over. Two of them on the portal, and they are
   * not the same thing:
   *
   * - **proof beside a result**, optional, deleted once the result has been
   *   checked, so the disc does not fill with photographs of watches;
   * - ~~**the profile picture in registration**, obligatory (PDL P8)~~ — no form
   *   asks for a profile picture since 28.09.2026, when the owner moved it out of
   *   the registration („Profilna sekcija se sa slikom i svojim recima izbacuje iz
   *   registracione forme"). It is still kept for as long as the member is one and
   *   still looked at by a moderator before it shows; what changed is that it
   *   arrives as a file at `POST /api/me/photo` rather than as a field of a form.
   *   So this type has one user today, the two forms a result is reported by.
   *
   * What the field type carries is the picking; how long the file lives is the
   * business of whatever receives it.
   */
  | 'photo'

/**
 * One entry of a list a field is typed against.
 *
 * What the portal already holds, offered so it does not have to be typed again.
 * Choosing one writes `value` into the field itself and `fills` into the fields
 * beside it, which are then locked: they came off a record and editing them
 * would make the record say something it does not say (FormRenderer.tsx).
 */
export type Suggestion = {
  /** Its own, so React can key the list and two identical rows are still two. */
  id: string
  /** What goes into the field that is being typed in. */
  value: string
  /** What the row reads on the screen, which is more than the value: the value
   *  alone would offer five identical rows for five races of one event. */
  said: string
  /** What choosing it writes into the other fields, by field name. */
  fills: Record<string, string>
  /**
   * Which of `fills` choosing it LOCKS, where that is not all of them.
   *
   * Absent, every field it fills is locked, which is what a race chosen from the calendar does:
   * what the race fixes is not the reader's to change. Present, only these are, and the rest are
   * filled as a starting point the reader may change: an event chosen for a result fills the day
   * of the race with its own day, which he may move (PDL P9, owner, 19.10.2026: „Povuce se datum
   * dogadjaja po default-u, a onda se prepopuni i datum trke, ali ga mogu dalje menjati").
   */
  holds?: string[]
}

/**
 * A list a field is typed against that could not be read, and what the field says about it.
 *
 * <p>Decision of 03.10.2026 (`btl-produkt/PDL.md`, chosen between the outcomes offered), in the
 * words of the PDL's record of it and not the owner's: „Kad spisak trka na formi za rezultat ne
 * može da se učita, uz polje stoji da ne može, uz „Pokušaj ponovo"." It answers the question the
 * general decision of 02.10.2026 left open (`data/aFailedReadIsSaid.test.ts`): whether the list of
 * suggestions in a field of a form is a list that has to SAY it could not be read, and not look
 * empty. For the races: yes. For the towns: no, and that boundary is `data/places.ts`.
 *
 * <p>Handed to the renderer AS the list of the field (`suggests`), in the place of the rows and not
 * beside them, and the field goes on being a box that takes what is typed into it: it is the list that
 * is missing, not the field, so a reader is never stuck behind a list that did not come.
 */
export type UnreadableList = {
  /** The sentence about THIS list, in the words of the screen it stands on. */
  said: string
  /** What the list is called, so that the button can say which list it asks again for. */
  named: string
  /** The read that failed, which carries the way to ask again and whether an asking is out. */
  read: FailedRead
}

export type FieldOption = {
  value: string
  labelKey: string
}

export type FieldDef = {
  name: string
  type: FieldType
  labelKey: string
  /** Every field that carries a rule carries the rule next to it (PDL P8).
   *  Rules are never hidden in the rulebook or in a separate help page. */
  hintKey?: string
  required?: boolean
  minLength?: number
  maxLength?: number
  /**
   * A box for many words that is written with the editor of the texts of the administration
   * („vidiš šta dobijaš", `components/markdownEditor/`) and kept as Markdown, rather than typed
   * into a plain box.
   *
   * Only on a `textarea`, and only on the four the owner chose on 16.10.2026: the description of an
   * event, the terms and the prizes of a competition, and the body of a written page (PDL,
   * „Ispravke sa ekrana 16.10.2026"; the biography of a member, the comments on an event and the
   * notes to a moderator stay plain text by the same decision). `definitions.test.ts` holds the
   * list.
   */
  formatted?: boolean
  min?: number
  max?: number
  /**
   * A number the server keeps as a WHOLE number, so the box takes no separator at all.
   *
   * <p>Thirteen of the fifteen number fields the portal has (fourteen of sixteen until 23.11.2026): hours, minutes and seconds (the
   * server keeps their sum, `result.seconds integer`, so each of the three has to be whole for
   * the sum to be whole), the climb and the fall (`ascent_m`, `descent_m integer`), ~~the season
   * of a competition~~ (a box of choices since 23.11.2026, `admin/leagueSeasons.ts`), a member's first season, and since 10.10.2026 the two amounts of a price
   * (PDL, ODLUKA 02.10.2026, „Iznosi se unose kao celi brojevi", recorded as the owner's own
   * words: „Iznosi se unose bez tačaka i zareza!"; for what is typed confirmed on 10.10.2026). A
   * length is kept with decimals and does not carry it.
   *
   * <p>The two amounts of a price are the one exception to „the type a route declares says
   * whether the field is whole": `PricingWriteApi.TheForm` keeps them as `BigDecimal`, because a
   * `Long` would read `40.5` as 40 without a word, and refuses a fraction with a check instead
   * (`MembershipPrice.amountIsWhole`). `forms/wholeNumbers.test.ts` says so in its own table.
   *
   * <p><b>Why it exists, and it is the coordinator's reasoning rather than the owner's
   * words:</b> once a number box took a comma (owner, 02.10.2026, „Polje za broj prima i zarez
   * i tacku"), „30,5" seconds no longer stopped at „obavezno" and went to a server that keeps a
   * whole number, and „1.200" metres of climb, which somebody writing twelve hundred types,
   * was already quietly one point two. A field that keeps a whole number now refuses a
   * separator on the form, so the member is stopped there rather than given a different
   * number or a refusal he cannot read.
   *
   * <p>Read off the definition and held to the server by `forms/wholeNumbers.test.ts`, which
   * reads the type the route declares for every number field on disk.
   */
  integer?: boolean
  pattern?: string
  /** What is said where the shape is not the asked one, in place of the portal's own sentence. */
  patternKey?: string
  options?: FieldOption[]
  /** Must hold the same value as this field. Used by the password repeat. */
  matches?: string
  /**
   * Which row of the form this field stands in, on a screen wide enough for
   * rows (owner, 11.08.2026, for the registration form).
   *
   * A number and not a width: fields that name the same row share it, and how
   * many columns that makes is counted rather than declared, so moving a field
   * from one row to another is one number in one place. Fields without it stand
   * on a row of their own, which is what every form did before this and what
   * every form still does on a telephone.
   */
  row?: number
  /** One of the three boxes of the time of a result, which stand on one row in one frame with fixed colons between them
   *  (owner, 27.12.2026; `timeParts.css`). */
  partOfATime?: boolean
  /** One of the three ways a result is proved, drawn together as one choice (owner, 30.12.2026; `ProofFields.tsx`). The three
   *  stand on one row. */
  proof?: boolean
  /** Its row, or the town and its country, stay side by side on a telephone as well (owner, 16.10.2026: „u JEDNOM redu"; the
   *  other two pairs from the draft of 30.12.2026). Without it a row on a telephone is one field under another. */
  together?: boolean
  /** The box takes the address of a page: a telephone offers the keyboard an address is typed on, and the box shows how one
   *  begins. */
  address?: boolean
  /** How many lines tall a box for many words is, where it is not worked out from how much it takes. */
  lines?: number
  /**
   * How many of the columns of its row this field takes, where the row has columns at all
   * (`FormDef.columns`). Nothing for one, or for a town the two it takes by being a town
   * (`FormRenderer.tsx`, `columnsOf`).
   *
   * Owner, 17.10.2026, of the event form: „U formi događaja Naziv zauzima dve trećine reda, a
   * Vrsta jednu", and over a picture of it: „Iskoristi celu širinu strane za gornja polja, Prva tri
   * reda mogu u trećinama (2/3 pa 1/3)". A number counted and not a width written, for the reason
   * `row` is: the row's columns are still counted, so the name and the kind are three columns and
   * the third that was left empty beside them is gone. Two and three exist, because they are the
   * only widths anybody has asked for; another one arrives as a type error here and not as a class
   * nobody styled. Three on a town is the whole row, with the town two thirds of it and the country
   * the third (`FormRenderer.css`, `.field--full`), where a town of two is two equal halves.
   */
  span?: 2 | 3
  /**
   * Which group of the form this field belongs to, named by what the group is
   * called (owner, 28.09.2026: „organizuj je bolje, možda ponovo jedno ispod
   * drugog", answered with groups rather than with one column).
   *
   * Drawn as a `fieldset` with a `legend`, which is the one construct a screen
   * reader says before every field inside it: a heading over a run of fields
   * says nothing about which fields it covers, and a member who arrives at
   * „Broj ličnog dokumenta" by keyboard is told which part of the form he is
   * in only if the grouping is the real one.
   *
   * Grouped by walking the list in order, the same way rows are, so a group is
   * a run of neighbours and what is on screen is always in the order of the
   * file. Fields without it are drawn exactly as they were before groups
   * existed, which is what the other eleven forms rely on.
   *
   * Rows live INSIDE groups and keep their thirds (`PDL.md`, owner 12.08.2026:
   * „Podeli je racionalno na trećine horizontalno"). What the group removes is
   * only the need to fill a row to three ACROSS a boundary: before groups, the
   * three fields nothing else claimed had to share a row, and the number of an
   * identity document sat beside the size of a shirt.
   */
  groupKey?: string
  /**
   * A link inside the words of the field, where the words point somewhere.
   *
   * One case, and it is the one that matters: the confirmation that the rules
   * have been read carries a link to them (owner, 11.08.2026). The label holds
   * `{link}` where the link goes, and these two say what it reads and where it
   * leads.
   */
  linkKey?: string
  linkTo?: string
  /**
   * Shown only when the date in `field` says the person is younger than
   * `years`. The one rule of its kind, and named rather than general on
   * purpose: a general condition language in a JSON file is a small
   * programming language, and those grow teeth.
   */
  showWhenYoungerThan?: { field: string; years: number }
  /**
   * Shown only while the value named is empty. The case is the event of a result: a run on an event
   * the member chose has that event's town, and none of its own (V67), and that event's kind, which is
   * not his to choose (PDL, 14.11.2026, (4): he chooses Bodovana or Nebodovana trka for an event he
   * TYPES), so both fields go the moment an event is chosen and come back when the choice is broken.
   * Named rather than general, for the reason the rule above gives.
   */
  showWhenEmpty?: string
  /** Shown only while the value named is one of these. The case is the start of an event: a training and a gathering have
   *  one hour of their own, and an event of races has an hour per race (owner, 26.12.2026). */
  showWhenOneOf?: { field: string; values: string[] }
  /**
   * Asked of everybody, and required of everybody except somebody younger than
   * `years`, who may leave it empty.
   *
   * The mirror of the rule above, named rather than general for the same reason.
   * The one case is the number of an identity document. The register of members
   * asks for it, and an identity card is issued at sixteen, voluntarily from
   * ten, so a child usually has neither card nor passport. Demanded of them, the
   * only way to send the form is for a parent to type their own number, and the
   * association ends up holding the document number of somebody who is not a
   * member: no row in the privacy policy, no basis, no retention. A security
   * review measured exactly that on 20.08.2026, and the owner decided the same
   * day: asked of minors as well, but not required of them.
   */
  optionalWhenYoungerThan?: { field: string; years: number }
  /**
   * Required of everybody, and not of somebody who has answered `field`.
   *
   * The one case is the link to the official results, and the field that lets it
   * go is the picture (the rulebook's article „Dokazi", owner 22.08.2026): a photograph of the watch or
   * of the diploma is a proof of its own, so a member who has one is not asked
   * for a link as well.
   *
   * Named rather than general, like the two rules above and for the same reason:
   * a condition language in a JSON file is a small programming language.
   *
   * `orField` is the one more answer that lets it go, and it is the comment (owner, 09.10.2026: „tekst sam
   * je dovoljan dokaz i bez slike", put into force on 28.11.2026): words with no link and no picture are a
   * proof too. Either answer lets the link go, and the two are asked of the SAME answered-ness
   * (`validate.ts`), so a comment of blanks lets nothing go. Not a list, because a list is the first step
   * of the language above.
   */
  optionalWhenFilled?: { field: string; orField?: string }
  /**
   * Asked of everybody, and required of somebody who has answered `field`.
   *
   * The mirror of the rule above and the other half of one decision: a result
   * proved by a picture instead of a link has to say in words what the picture
   * shows, so the comment stops being optional the moment the picture is there.
   *
   * `errorKey` is the sentence an unanswered field is told while the rule holds, in place of the
   * portal's „Obavezno polje": the telephone beside the box for the community on Viber says why it
   * is asked (owner, PDL P36, 20.11.2026, „ispod telefona piše „Za Viber zajednicu upišite broj
   * telefona.”"). Left out, the field is told what every other obligatory field is told.
   *
   * `leftToTheServer` keeps the star and `aria-required` while the rule holds but does not stop the press
   * on an empty answer: the server is the one that answers it, with a sentence of its own (the card „Podaci"
   * of a member held on Viber, owner 23.11.2026, who is told the sentence of 20.11.2026 and not the form's).
   * **It does nothing without `errorKey`:** `validate.ts` looks for the flag only where the rule names its own
   * sentence, so a rule that carries the flag alone is read as one that does not carry it, and the field is told
   * the usual „Obavezno polje“ as before (`validate.test.ts`, "left to the server").
   */
  requiredWhenFilled?: { field: string; errorKey?: string; leftToTheServer?: boolean }
  /**
   * The row of the privacy policy that describes what is done with this answer.
   *
   * The first column of that row, word for word. A field is a thing the portal collects
   * about a person, and a thing collected about a person has to be declared; written as
   * a property of the field, the declaration cannot be forgotten when the field is added,
   * because a field without one fails the gate.
   *
   * It was a guard over two words in a hint before, which held exactly as long as nobody
   * reworded a hint: a review reworded one, deleted the row, and the whole suite stayed
   * green while the portal went on asking. Before that, `beginner` was collected
   * for weeks with no row at all.
   *
   * Optional on the type and demanded of the registration form by its own guard: the
   * other forms of the portal ask about a race or an event, not about a person, and a
   * property every form had to carry would say the opposite.
   */
  policyRow?: string
  /**
   * The legal basis that same row names, word for word.
   *
   * The row alone was not enough. A guard that only asks whether the row exists lets the
   * basis be rewritten under it: a review moved `Ime oca` from a legal obligation to
   * consent and nothing failed, which would tell a member they may withdraw a consent
   * that was never the ground, over data the association cannot delete on request.
   */
  policyBasis?: string
  /**
   * Drawn without „(neobavezno)" beside its words, where the words are a sentence the owner settled
   * whole: the box for the community on Viber, „Tekst uz kvadratić, jedan red: „Želim u BTL zajednicu na
   * Viberu (obaveštenja, novosti)”" (PDL P36, 20.11.2026), drawn so in the draft he chose. A field that
   * carries it is never required, which `forms/validate.test.ts` holds, so no star is lost with it.
   */
  noOptionalWord?: boolean
}

export type FormDef = {
  id: string
  titleKey: string
  submitKey: string
  /**
   * How many columns every row of this form has, whatever its fields fill.
   *
   * Without it a row is as wide as the fields standing on it, which is right for
   * ten of the twelve forms: they have no shape of their own and a row of two
   * is two halves. The registration has one, and the event form has since
   * 16.10.2026 (owner: „Naziv, Vrsta; Datum, istaknuto; Mesto, država"). Owner, 12.08.2026: „Podeli je
   * racionalno na trećine horizontalno", and on 28.09.2026 he said what happens
   * where a row does not fill them, three times over: „Prvi red je Adresa i
   * telefon (Treća kolona je prazna)", „Drugi red su jednake trećine za Mesto i
   * Državu (Treća kolona je prazna)", „Takmičenje ima Kategoriju i Veličinu
   * majice po trećinama, treća trećina je prazna".
   *
   * So the empty third is a decision and not what is left over: a field on a row
   * of two is HALF the form wide, and he asked for it to be a third and for the
   * rest to stay empty. Counted per row, „Adresa, Telefon" cannot say that;
   * declared once on the form, every row says it and there is one number to
   * move.
   *
   * A row that needs MORE than this keeps what it needs (`FormRenderer.tsx`), so
   * this is a floor and never a ceiling: it cannot push a field off a row into a
   * second line, which is the one way a number written here could break a form
   * silently. `drawsEveryRowOfTheRegistrationInThirds` in `fieldHint.test.tsx`
   * measures that no row of the registration reaches for it.
   */
  columns?: number
  /** What is said where no proof was given (`FieldDef.proof`), on a form that says it in its own words. */
  proofMissingKey?: string
  fields: FieldDef[]
}

export type FormValues = Record<string, string | boolean>

export type FieldError = {
  key: string
  params?: Record<string, string | number>
}

/**
 * A value a form shows but never asks for, because it is read off the values it
 * does ask for: the category of a race is its distance, exactly (PDL P5).
 *
 * Not a field type, on purpose. A field is something a person fills in, and the
 * whole point of these is that nobody can, so they carry no rules and no state.
 */
export type DerivedField = {
  /**
   * Worked out and saved, and not drawn on the form.
   *
   * The address of an event is made from its name and its year and there is
   * nothing anybody can do about it on the form, so the owner took the row off
   * (11.08.2026). It is still written into the record on every save, and it is
   * still in the confirmation of that save, which is where somebody about to
   * send a link reads it (admin/EntityEditor.tsx): what is hidden is the row
   * that asks, not the value.
   */
  hidden?: boolean
  /** The field on the record it fills. */
  name: string
  labelKey: string
  /* Where the value comes from used to be said here, in words, on the ground that
     a value nobody can change has to say who decided it or it reads as a fault.
     Both of the two the portal has, the address of an event and the address of a
     team, were on the numbered list of sixty one the owner read on 31.08.2026, and
     neither is among the seven he kept: „Sve ostalo treba obrisati." The property
     goes with them rather than staying as a shape nothing fills, and the reason it
     existed is written here so it is not learned again. */
  /** The words shown for it: a dictionary key where there is one, and the value
   *  itself where there is not, which is what translate() does with a key it
   *  does not know. */
  shownKey: string
}
