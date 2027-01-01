import ts from 'typescript'
import sr from './sr.json'
import { sources, WHOLE_PORTAL } from '../test/sources'
import { SLOW } from '../test/slow'

/**
 * Every sentence of the dictionary that has a value put into it, and — where the value is
 * written straight from the formatter module — which formatter writes it.
 *
 * **What this is for.** Serbian puts a word in a different case depending on what stands
 * around it: „Trke, 1. oktobar 2026." takes the nominative, „Učlanjenje se otvara 1.
 * oktobra 2026." the genitive, and no tool can tell which a sentence needs. What a tool
 * can do is refuse to let a new one arrive without anybody being asked. On 05.09.2026 two
 * had: the registration screen said the first under a verb, ten days from the period of
 * insight, and so did the message every inbox starts with (ADL A35).
 *
 * **Why it is written this way, which is the short version of six rounds of review.**
 * Every earlier draft tried to answer „is this value a formatted one", and every one of
 * them was found incomplete in a different direction: it named five of eight formatters,
 * then read only `.tsx`, then missed a value held in a constant, then missed a sentence
 * chosen by a ternary, then took the word a ternary is chosen by for a sentence, then
 * missed a value arriving through a helper function. Each fix was right and each left the
 * next direction open, because that question needs to follow a value through the code and
 * a guard cannot do that.
 *
 * So it stopped being asked. **What is frozen here is every sentence that takes a value at
 * all**, which is a question about the shape of a call and nothing else, and there is no
 * direction left for it to be incomplete in. The arrow is added where it can be read off
 * the same call without following anything, and its absence means „not written here", not
 * „not formatted".
 *
 * **What that costs, said plainly:** a new sentence with a value in it fails this until
 * somebody adds a line, which is the moment the question gets asked. That is the whole
 * point, and it is the only thing this guard does.
 *
 * **Where it still cannot see.** `t` bound under another name — nought of the hundred and
 * thirty three `useI18n()` bindings do that, all of them being `{ t }`, `{ locale, t }`,
 * `{ t, locale }` or `{ locale }`. And a key with no name written out in it is „?" with
 * its file rather than its own line, so several such calls in one file share an entry.
 * Both are written down rather than left to be found.
 */
/**
 * Which sentences a first word can name, by the shape of it and not by its letters.
 *
 * A choice contributes its two answers and never its question: read for words instead,
 * the word a sentence is chosen by went in as though it were a sentence of the dictionary
 * (review, 05.09.2026). Anything else names nothing, and `unknown` stands in for it.
 *
 * **One reading, because two of them disagreed.** For a while the question „is this a
 * sentence at all" read only a plain word while the question „which sentence" read all
 * four shapes, so a call through a renamed maker whose key was a choice of two real names
 * was neither counted nor marked: it vanished (review, 05.09.2026).
 */
/**
 * Whether a call is one of the dictionary's sentences being made.
 *
 * **The dictionary answers it, not a name.** A call whose first word names one of
 * `sr.json`'s own sentences is that sentence being made, whatever the thing making it is
 * called: `t` is handed to helpers as a value at twenty five places and one of them
 * renames it on the way in (`components/PriceTable.tsx`, where it arrives as `say`), so a
 * reading tied to the name had a live hole (review, 05.09.2026). A choice of two names
 * counts if either of them is one, which is the same reading `keysOf` gives.
 *
 * The name is still asked, and only where the first word names nothing: there is no
 * sentence to look up in those, so nothing but the name can say they are sentences at
 * all, and they end up as „?" with their file.
 */
function spoken(call: ts.CallExpression, said: Set<string>): boolean {
  const first = call.arguments[0]

  if (first !== undefined && !ts.isPropertyAccessExpression(call.expression)) {
    if (keysOf(first, '').some((one) => said.has(one))) {
      return true
    }
  }

  return ts.isIdentifier(call.expression) && call.expression.text === 't'
}

function keysOf(node: ts.Node, unknown: string): string[] {
  if (ts.isStringLiteral(node)) {
    return [node.text]
  }

  if (ts.isConditionalExpression(node)) {
    return [...keysOf(node.whenTrue, unknown), ...keysOf(node.whenFalse, unknown)]
  }

  if (ts.isParenthesizedExpression(node)) {
    return keysOf(node.expression, unknown)
  }

  return [unknown]
}

export function sentencesIn(path: string, code: string, said: Set<string>): string[] {
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const imported = new Set<string>()

  ts.forEachChild(source, (node) => {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.moduleSpecifier.text.endsWith('i18n/format')
    ) {
      const bound = node.importClause?.namedBindings

      if (bound !== undefined && ts.isNamedImports(bound)) {
        for (const one of bound.elements) {
          imported.add(one.name.text)
        }
      }
    }
  })

  /* Which sentences a key can name, by the shape of the key and not by its words. A
     choice contributes its two answers and never its question: read for words instead,
     the word a sentence is chosen by went in as though it were a sentence of the
     dictionary (review, 05.09.2026). */
  const unknown = `? (${path.split(/[/\\]/).slice(-1).join('')})`

  const found: string[] = []

  const walk = (node: ts.Node): void => {
    /* **Which call is a sentence being made, and it is not answered by a name.** The
       dictionary answers it: a call whose first word is a key of `sr.json` is that
       sentence being made, whatever the thing doing the making is called. `t` is handed
       to helpers as a value at twenty five places and one of them renames it on the way
       in (`components/PriceTable.tsx`, where it arrives as `say`), so a reading tied to
       the name had a live hole (review, 05.09.2026).

       The name is still asked, and only for the calls whose key is not written out: there
       is no key to look up in those, so nothing but the name can say they are sentences
       at all. */
    if (
      ts.isCallExpression(node) &&
      node.arguments.length > 1 &&
      spoken(node, said)
    ) {
      const [named, ...rest] = node.arguments

      if (named !== undefined) {
        const used = new Set<string>()
        const scan = (one: ts.Node): void => {
          if (ts.isIdentifier(one) && imported.has(one.text)) {
            used.add(one.text)
          }

          ts.forEachChild(one, scan)
        }

        rest.forEach(scan)

        const said = used.size > 0 ? ` <- ${[...used].sort().join(', ')}` : ''

        for (const key of keysOf(named, unknown)) {
          found.push(`${key}${said}`)
        }
      }
    }

    ts.forEachChild(node, walk)
  }

  walk(source)

  return found
}

/**
 * Every name the dictionary answers to, branches and leaves alike, which is what says a
 * call is one of its sentences being made. Read off the dictionary itself rather than
 * listed, so it cannot be behind.
 */
function namesOf(node: object, stem: string): string[] {
  return Object.entries(node).flatMap(([key, value]) => {
    const full = stem === '' ? key : `${stem}.${key}`

    return typeof value === 'object' && value !== null
      ? [full, ...namesOf(value, full)]
      : [full]
  })
}

/** Every sentence the dictionary holds, with the name it is looked up by. `namesOf` above walks
 *  the same tree for the names alone; this one keeps the words, which is what a rule about what a
 *  sentence carries has to read. */
function wordsOf(node: object, stem: string): { key: string; text: string }[] {
  return Object.entries(node).flatMap(([key, value]) => {
    const full = stem === '' ? key : `${stem}.${key}`

    return typeof value === 'object' && value !== null
      ? wordsOf(value, full)
      : [{ key: full, text: String(value) }]
  })
}

const SAID = new Set(namesOf(sr, ''))

describe('a sentence with a value put into it', () => {
  /**
   * No sentence the portal says carries a year of its own.
   *
   * **Three were found this way in one day, and each was a lie waiting for a date** (review,
   * 06.09.2026): the letter every member is greeted with named the season being prepared, the
   * line a member freed of the fee reads named the season they were freed of, and the label on
   * the beginner category named the season it applies to. All three were right while the year
   * they carried happened to be the current one, and all three would have started lying on a day
   * that can be named. Two of them were found only because a review read the dictionary by hand.
   *
   * **Derived, and with no list.** Every sentence in the dictionary, and the question is asked of
   * the sentence rather than of the screen that says it: a year that belongs in a sentence
   * arrives as a value, and `valueInSentence` above is where somebody then has to write it down.
   *
   * A year that is genuinely part of the words — the name of a rulebook, a season in a title —
   * would fall here and ask the question once, which is the point. There is none today: the one there
   * was, the year the league begins in the owner's refusal of 19.10.2026 („Liga počinje 2027. godine;
   * raniji rezultati se unose CSV šablonom.”), went with that refusal on 21.10.2026, when the owner
   * decided that the moderator's screen takes any year up to today.
   */
  it('carries no year of its own', () => {
    const every = wordsOf(sr, '')

    /* The floor is the sweep, not the finding: an empty answer to „which sentences carry a year"
       is the right answer and also what a walk over nothing gives. */
    expect(every.length, 'the dictionary still has sentences in it').toBeGreaterThan(WHOLE_PORTAL)

    const carried = every.filter(({ text }) => /(?<!\d)(19|20)\d\d(?!\d)/.test(text))

    expect(carried.map(({ key, text }) => `${key}: ${text}`)).toEqual([])
  })

  it('is one of exactly these, and nothing arrives among them unasked', () => {
    const said = [
      ...new Set(sources().flatMap(({ path, code }) => sentencesIn(path, code, SAID))),
    ].sort()

    expect(said).toEqual([
      /* The ones whose key is not written out: a template, or a name held in a variable.
         There is nowhere to look up which sentence that is, so the file stands in for it
         and several such calls in one file share this line. */
      /* The tiles, the columns and the pages of „Posete” (27.12.2026), each named by a word of a closed list; the value two of
         them take is a share or a number of days in figures, 7 or 30, with its noun fixed. */
      '? (AdminVisits.tsx)',
      '? (CategoryDonut.tsx)',
      '? (Counters.tsx) <- formatNumber',
      /* What is wrong with one cell of the table of races. The key is built from the cell and
         the reason (`admin/raceRows.ts`, `sentenceFor`), so it is not written into the call. The
         only values any of them take are the two bounds of the cell, in „Dozvoljene su
         vrednosti od {least} do {most}.": numbers written in figures after „od" and „do", with
         no separator for the thousands, so they have no case to be wrong in. */
      /* A row of entered results says what a form says of a box of the clock, „Najveća dozvoljena vrednost je {max}.”: a
         figure after the sentence, with no noun to agree with it (review of PR 941, S3). */
      '? (EnterResults.tsx)',
      /* „{day}. dan", which day of an event of more than two today is: a figure before its noun. The other names that
         call may make take no value. */
      '? (EventHead.tsx)',
      '? (EventRaces.tsx)',
      /* The screen „Događaji” (phase 1, 20.12.2026): a search that found nothing, and where it would find something,
         chosen by the period and by whether a year is chosen (`eventTable.noHit*`, `eventTable.hits*`). The values are
         what was typed, in quotation marks, a year in figures after „za”, and a count in figures after „ima”, so none
         has a case to be wrong in. */
      '? (EventTable.tsx)',
      /* The same sentences under the row of „Događaji” that enters or changes a result. */
      '? (EventTableEntry.tsx)',
      /* The screen „Događaji”, phase 2 (21.12.2026): what else goes with a deletion, its key chosen by the deletion
         (`GoesToo`, `eventTable.goes.*`), with a count in figures as its one value; and the title of the window of the
         work list chosen by the kind of the task (`eventTable.work.*Title`), with the name of the race after a colon,
         where a name has no case to be wrong in. */
      '? (EventTableWindows.tsx)',
      '? (EventTableWork.tsx)',
      '? (FormRenderer.tsx)',
      /* The block „Mejlovi” of the panel (27.12.2026): how many letters were refused, chosen by the period, with a count in
         the form its number asks for and a day in figures in brackets. The other names those calls make take no value. */
      '? (MailBlock.tsx)',
      /* The rule beside the password, whose name is declared as a `hintKey` on the
         screen rather than written into the call: `t(PASSWORD_FIELD.hintKey, { count })`.
         That shape is not an accident and is not avoidable either. `forms/fieldHint.test.tsx`
         counts the rules the portal keeps by reading `hintKey`, so a rule typed straight
         into a call is a rule nothing counts, which is how three of them outlived the
         deletion of 31.08.2026. The value it takes is the one number this portal has for
         the length of a password (`pages/account/passwordRule.ts`). */
      '? (NewPassword.tsx)',
      /* THE BOXES OF A WRITTEN PAGE (25.12.2026): a sentence chosen by the level of the box, article or section. The value is a
         number in figures, or the whole name of a box after a colon, so there is no case to be wrong in. */
      '? (PageBoxParts.tsx)',
      '? (PageBoxWindows.tsx)',
      '? (PageEditing.tsx)',
      '? (PageReading.tsx)',
      /* What the portal found in a draft of a page, by the name the server gives it (`pageFinding.*`): the words quoted from the
         text stand in quotation marks, and the drawing is one of three whole phrases. */
      '? (PageReview.tsx)',
      /* What is wrong with a box of a price, in the words of its form: a bound after „vrednost je". */
      '? (PriceWindow.tsx)',
      /* The course of a race against what is entered for it (`raceCourse.length.*`, `raceCourse.ascent.*`): two measures with
         their units, after „u fajlu” and „upisano”. */
      '? (RaceCourse.tsx)',
      /* What is wrong with one box of the panel that names the race of a run the calendar does
         not hold, in the words of the form the box comes from (`forms/validate.ts`): the same
         call `ReviewQueue.tsx` makes for the panel over a run from the calendar, with the same
         values: a count of letters after „Najviše" or „Najmanje", or a bound after „vrednost
         je", all in figures, so none has a case to be wrong in. */
      '? (RaceForTheRun.tsx)',
      /* What goes in the window before a letter, by the letter's kind (`rosterScreen.whatGoesOf.*`, the season in the
         reminder's): the key is built from the kind (phase 4 of „Takmičari”). */
      /* The screen „Takmičari”, phase 5a (owner, 21.12.2026, P2 and N3): the head of a column says by which detail the table
         stands (`rosterScreen.sort.chip.*`, the detail a word in the nominative after a colon); the panel names a filter
         and a group with the chosen season in figures (`rosterScreen.panel.filter.*`, `rosterScreen.panel.group.*`), and
         its chip and the chip of the sort carry the same words. None has a case to be wrong in. */
      '? (Roster.tsx)',
      '? (RosterBookWindows.tsx)',
      '? (RosterPanel.tsx)',
      /* „Naručena” and „Predata” of a shirt: the season in figures, the size as it is printed on it and the name as it is. */
      '? (RosterShirtParts.tsx)',
      /* The size and two counts in figures, for the men's and for the women's of a changed number (28.12.2026). */
      '? (RosterShirtParts.tsx) <- formatNumber',
      '? (RosterWindows.tsx)',
      /* The panel over a run from the calendar, moved unchanged out of `ReviewQueue.tsx` into the module both screens of
         results draw (phase 2 of „Događaji”, 21.12.2026): the same call, with the same values. */
      '? (RunPanels.tsx)',
      '? (SendBack.tsx)',
      /* The sentence of the unpaid season, made by the inbox line of an invitation from a key held
         in a map (`words[standing.accept]`, `member/teamWrites.ts`), with the season as its one
         value: a year, in figures, so no case to be wrong in. The same sentence is the one
         `teams.joinWhenPaid` below is made with where its key is written out. */
      '? (ServedTeamInvite.tsx)',
      /* What a field of a table writes for an article, with the first number of the page as the example, in figures. */
      '? (TableDialog.tsx)',
      /* The screen „Timovi” (20.12.2026) names a column, a kind, a ground, a field and a title of moderation by
         the key of a closed list (`teamTableList.ts`), words of the portal and never a number. */
      '? (TeamTable.tsx)',
      /* What is wrong with a time that is not missing and not past its box: the sentence comes from the form, and takes no
         value today. */
      '? (TimeRow.tsx)',
      /* The sentence a bare number gets from the decision route, chosen by
         `whatABareNumberSays` and handed the number: „Ništa nije sačuvano (greška {status}). Pokušaj ponovo za koji minut."
         It stood under `PendingQueue.tsx` until R1 of the results flows, when the line that
         draws it moved, unchanged, into a module of its own so the table of results could
         draw it too. A status is written in figures after „brojem", so it has no case to be
         wrong in. */
      '? (WaitingBlock.tsx)',
      '? (WaitingBlock.tsx) <- formatDayMonth',
      '? (WhatTheServerSaid.tsx)',
      /* „{first} i {last}" and „{first} do {last}", two days of an event in figures and the name of a month. */
      '? (eventInTheHead.ts)',
      /* What is worth remembering of a run (26.12.2026, `pages/event/said.ts`), chosen by what it is: a difference in time or
         in kilometres before „brži", „brže" or „više", a year in figures after „ovde" or „u", and which time of coming
         here it is, a figure before its noun. None has a case to be wrong in. */
      '? (said.ts)',
      '? (said.ts) <- formatNumber, formatYear',
      '? (said.ts) <- formatYear',
      /* The refusal a route named, looked up by the word the server sent rather than by
         a name written out here: `refusals[answer.reason]`. Which sentence that is
         cannot be read off the call at all, which is the case this row stands for.
         It stood under `ServerSaid.tsx` until 03.10.2026, when the working out of the
         sentence moved, unchanged, into `wordsFor` in this file, so the list of races an
         event's press did not save can say it without an alert per race
         (`admin/EventRaces.tsx`); `ServerSaid` calls it and has no such call left. */
      '? (serverWords.ts)',
      /* The title of the calendar, „BTL kalendar trka {year}" (owner, 27.12.2026): a year in figures at the end. Every other
         page is titled by the same call and has nothing put into it. */
      '? (useRouteChrome.ts)',
      /* „Na {email} šaljemo poruku za potvrdu." (PDL P28b, 25.12.2026): the address as it was typed, which has no
         case to be wrong in. */
      'account.emailSent',
      /* „Izbaci trku {race} iz lige": the race is named by `raceLabel`, which writes the
         race's own name and adds what parts it from the races beside it. No case to be
         wrong in - it stands after „trku" as the thing being named, and a proper name in
         Serbian keeps its written form there. */
      /* The basis of the season on sale and that season, in the moderation of the members (PDL P8,
         18.10.2026, „uz godinu"): „Oslobođen članarine za 2028". The basis is the dictionary's own
         label in the nominative, and the season is a bare year after „za", which has no case to be
         wrong in. */
      /* „Promeni osnov u oslobođenje za sezonu {season}? Zapis o uplati se briše." (owner,
         18.10.2026, PDL P8): a bare year after „za sezonu", as above. */
      'admin.askChangeToExemption',
      /* „Odobri oslobođenje od članarine za sezonu {season}?" (owner, 20.10.2026, chosen with the
         recommendation): a bare year after „za sezonu", as above. */
      'admin.askGrantExemption',
      'admin.dropRaceNamed',
      /* „Ovim brišeš i {races} i {results}.", asked before an event is deleted (owner,
         28.09.2026, and the races beside the results since 25.10.2026), and its other state,
         „Ovim brišeš i {races}, a broj rezultata koji odlaze još nije poznat.". Both values
         are the two plural keys below, made in `admin/eventDeletionWords.ts`; each is the
         object of „brišeš", so the accusative, and that is answered in the forms of those
         keys („1 trku", „2 trke", „5 trka"), which is why the race is not `units.raceCount`.
         The two keys themselves take a COUNT, which governs the noun rather than being
         governed by one. */
      'admin.eventDeleteCountUnknown',
      'admin.eventDeleteRaces',
      'admin.eventDeleteResults',
      'admin.eventDeleteTakes',
      /* „Ovim čuvanjem brišeš {races} i {results}." and „Ovim čuvanjem brišeš {races}, a broj rezultata koji
         odlaze još nije poznat.", asked before an event is SAVED in a way that takes its races away (owner,
         07.11.2026, PDL „I čuvanje događaja koje briše njegove trke radi isto"). The same two values as the
         sentences over a deletion above, made by the same two plural keys in `admin/eventDeletionWords.ts`,
         and each is the object of „brišeš" in the accusative (MY REASONING for the wording). */
      'admin.eventSaveTakes',
      'admin.eventSaveTakesCountUnknown',
      'admin.form.deleteNamed',
      'admin.form.openNamed',
      'admin.form.raceNumber',
      'admin.form.removeRow',
      /* „Nova pozivnica je poslata na {email}. Prethodni link više ne važi." (owner, 25.10.2026): an
         address of post after „na", which is written as it is and has no case to be wrong in. */
      'admin.invitationSent',
      /* „Trke u ligi {name}", the accessible name of the box that folds on the list of
         competitions. The name of a competition stands after „u ligi", which governs the
         locative - and a competition's name is a proper name the portal never declines
         anywhere („Poredak takmičenja", „Događaji i trke, {name}"), so this is the same
         answer `leagues.countingOf` already gives one screen along. */
      /* „U kalendaru nema nijednog događaja iz sezone {season}.", and the season is a
         number: a year written in figures has no case to be wrong in. */
      'admin.noEventsOfSeason',
      /* „Trka {name} ({date}) nije obrisana", said under the table of races for a race an
         event's press meant to take away and the route kept (owner, 03.10.2026, „Događaj
         ostaje, trke čekaju"). The name is the race's own and stands as the subject, in the
         nominative its name is written in, so it has no case to be wrong in; and the day is
         written in figures, inside the brackets, with no word for the month. */
      'admin.race.endsLater',
      'admin.race.endsNextDay',
      'admin.race.notDeleted <- formatShortDate',
      'admin.racesOf',
      'admin.referralSettled',
      'admin.sectionNav',
      /* „Pomeri gore: {name}" and „Pomeri dole: {name}", the arrows on a sponsor's row (PDL 24.11.2026). The name
         stands after a colon as the thing named, a company's own name, which is not declined. */
      'admin.sponsorDownNamed',
      'admin.sponsorUpNamed',
      /* „Izbaci iz tima: {member}" and „Članovi tima {team}" (PDL P13, 23.11.2026, „Administracija dodaje i
         izbacuje članove tima direktno"), the name of the button on a member's row and of the panel under a
         team. The member stands after a colon as the thing named, as on „Izmeni podatke: {name}"; the team's
         name follows „tima" as its name, in the nominative (MY REASONING for the wording). */
      'admin.teamMemberOutNamed',
      /* „{member} izlazi iz tima {team}.", under the question „Izbaci člana iz tima?" (the same decision, (3)):
         the member is the subject, in the nominative, and the team's name follows „tima" as its name (MY
         REASONING for the wording). */
      'admin.teamMemberOutWhom',
      'admin.teamMembersOf',
      'awards.category',
      'awards.position <- formatNumber',
      /* „Timski plasman, {team}", the trophy of a frozen season's winning team on a member's page (PDL,
         owner, 05.11.2026). The team's name stands after a comma as the thing named, in the nominative
         its name is written in, so it has no case to be wrong in. */
      'awards.team',
      /* „Nov događaj {date}", and the date is written in numbers: „1. 10. 2026." has no
         month word in it, so it has no case to be wrong in. */
      'calendar.addOnDay <- formatShortDate',
      /* „Trke, {date}": the date stands after a comma as the thing being named, which is
         the nominative, and that is what this formatter gives. */
      'calendar.dayTitle <- formatDate',
      /* How many members are going, on a tile of the calendar (owner, 28.11.2026): a count, whose word follows
         the number through the plural forms of the dictionary. */
      /* „Trening u 18:00": the hour stands after „u", which takes it as it is written, and the kind in the nominative. */
      'calendar.kindAt',
      'calendar.membersGoing',
      'calendar.more',
      /* „od {from} do {to}", the range a bar across several days says out loud
         (PDL P35, 21.09.2026). Both prepositions govern the genitive, so both dates
         take the case this formatter makes: „od 31. maja 2019. do 1. juna 2019." The
         nominative would give „od 31. maj 2019.", which is the very fault
         `formatDayInSentence` was written for on 05.09.2026. */
      'calendar.spanDays <- formatDayInSentence',
      /* NOT A SENTENCE either, and the same shape as `results` below: `useCompetitors` asks for the
         resource `competitors` with the number that makes the moderation of the members ask again
         once a payment is recorded on a row (`data/useResource.ts`, `{ revision }`, 18.10.2026), and
         the dictionary has a branch of that very name. */
      'competitors',
      'crop.share <- formatNumber',
      'crop.tooSmall',
      'data.loadingPart',
      'ducats.again <- formatNumber',
      /* The word struck along the coin for a season: „SEZONA {season}" / „SEASON {season}". The value is a
         bare year written in figures after the word, with no case to be wrong in (`data/ducatRule.ts`,
         `periodLegend`, 25.11.2026). */
      'ducats.coin.season',
      'ducats.everyMonth',
      'ducats.everySeason',
      'ducats.sentence <- formatNumber',
      'ducats.stepUp <- formatNumber',
      /* The cross at a row and at a column of the window a table is written in, and the name of each of its fields:
         a number after the noun it counts, which is a name and has no case (23.12.2026). */
      'editor.deleteColumn',
      'editor.deleteRow',
      /* „Pomereno posle: {words}": the first words of the block a drawing now stands after, quoted after a
         colon as they are written there, so they have no case to be wrong in (23.12.2026). */
      /* Where a reference leads: its number, and its title after it in the nominative. */
      'editor.leadsToArticle',
      'editor.leadsToSection',
      'editor.movedAfter',
      'editor.tableCell',
      'editor.tableHintArticle',
      'editor.tableHintSection',
      /* THE PAGE OF AN EVENT (26.12.2026). Every number here is a figure after its noun or before one that follows it
         through the plural forms, and the race stands after a comma's worth of a name („Vreme na trci Pet 2027. (5,0
         km)"), so none has a case to be wrong in. The two pairs of days are „12. i 13. decembra 2026." and „od 12. do
         ...", both genitive, which is what `formatDayInSentence` makes; the two pairs of weekdays stand alone, „petak i
         subota", in the nominative. */
      /* The boxes of an event that is over (26.12.2026). Every number is a figure before its noun, which follows it through
         the plural forms („3 puta") or is said with its unit („uspon 420 m"); the races nobody of ours ran and the
         runnings of the history stand in a list after a colon. */
      /* „{race}, {when}", the name of a race and its year or its day, each standing by itself (01.01.2027). */
      'event.after.club.edition',
      'event.after.club.times',
      'event.after.finish.climb',
      'event.after.finish.nobody',
      'event.after.showAll',
      'event.after.visits.heard',
      /* „Prvi put na {limit} ovde." (owner, 26.12.2026): the limit of a race, in whole hours in the three forms of the
         word („1 sat", „24 sata", „48 sati"), which after „na" are the accusative the sentence asks for, and otherwise as
         a limit is written everywhere. */
      'event.after.worth.timeHere',
      'event.course.climb <- formatNumber',
      'event.course.hours',
      'event.course.laps',
      'event.course.scale',
      'event.enterResultNamed',
      'event.fromEdition',
      /* The switch of one race and the circles of who is going to it (owner, 28.11.2026): the race said the way
         every screen says it (`data/raceLabel.ts`), after „trku", where it stands as a name and has no case. */
      'event.goingOnRace',
      'event.goingTo',
      'event.head.at',
      'event.head.daysToGathering',
      'event.head.daysToStart',
      'event.head.daysToTraining',
      'event.head.moreDays <- formatDayInSentence',
      'event.head.moreWeekdays <- formatWeekday',
      'event.head.ran',
      'event.head.tookPart',
      'event.head.twoDays <- formatDayInSentence',
      'event.head.twoWeekdays <- formatWeekday',
      'event.lanes.climb',
      'event.lanes.limit',
      'event.lanes.start',
      'event.lanes.startLimit',
      'event.lanes.startUntil',
      'event.plan.kilometresOn',
      'event.plan.timeOn',
      'event.plan.value',
      'event.ratedBy',
      'event.rating.stars',
      /* The course of a race on its map (27.12.2026): a race in brackets or after a comma, a measure with its unit, a number of
         the kilometre in figures, and the name of a station between „okrepa” and „za”, as the organiser wrote it. None has a
         case to be wrong in; the number of the courses together has its forms. */
      'event.route.apart <- formatDistance',
      'event.route.climb',
      'event.route.climbFromTheStart',
      'event.route.everyPoint',
      'event.route.fromTheStart <- formatDistance',
      'event.route.fromTo <- formatDistance, formatNumber',
      'event.route.loop',
      'event.route.many <- formatNumber',
      'event.route.nextNamedAid',
      'event.route.place',
      'event.route.points',
      'event.route.startOf',
      'event.writeTo',
      'event.written',
      /* THE SCREEN „DOGAĐAJI” (phase 1, 20.12.2026). MY REASONING, every one: the values are the name of an event or of a
         race, the name of a member, a figure of a result, a limit of a race and a count, each standing as the thing
         named, after a colon or a comma or beside its own noun („događaj {name}”, „trku {name}”, „Trka {race}”), so a
         proper name keeps its written form; a count is in figures before the noun whose form the dictionary chooses by
         the count (`races`, `results`, `raceTakes`, `comments`). */
      'eventTable.addResultTo',
      'eventTable.comments',
      /* The words of the column put into the name of its button, then the event, after a comma; and the event after a
         colon in the heading of its window. */
      'eventTable.commentsOpenNamed',
      'eventTable.commentsTitle',
      'eventTable.copyNamed',
      'eventTable.copyTitle',
      'eventTable.dataOf',
      'eventTable.dataOfRace',
      'eventTable.dataTitle',
      'eventTable.deleteEventNamed',
      'eventTable.deleteRaceNamed',
      'eventTable.deleteResultNamed',
      'eventTable.editResult',
      'eventTable.fold',
      'eventTable.memberOf',
      'eventTable.newRaceNamed',
      'eventTable.raceGone',
      'eventTable.raceTakes',
      'eventTable.races',
      'eventTable.resultChanged',
      'eventTable.resultGone',
      'eventTable.resultSaved',
      'eventTable.resultWhose',
      'eventTable.results',
      /* Phase 2 of „Događaji” (21.12.2026). A season in figures after „Sezona”; a member's name and a race's name after a
         colon or in a list; a count or a place in the list in figures; a day in figures after „poslato”; what was typed,
         in quotation marks. None has a case to be wrong in. */
      'eventTable.season.frozen',
      'eventTable.season.frozenDelete',
      'eventTable.timed',
      'eventTable.unfold',
      'eventTable.work.approveCorrectionNamed',
      'eventTable.work.approveNamed',
      'eventTable.work.commentsNamed',
      'eventTable.work.commentsTitle',
      'eventTable.work.next',
      'eventTable.work.nextComments',
      'eventTable.work.noHit',
      'eventTable.work.placeRaceNamed',
      'eventTable.work.position',
      'eventTable.work.sentBy <- formatNumericDate',
      'eventTable.work.waiting',
      'form.pasteCut',
      /* The most a box of a time takes, in figures at the end of the sentence. */
      'form.runTime.hoursPast',
      'form.runTime.minutesPast',
      'form.suggested',
      /* The box „Google kalendar” (26.12.2026): a day and an hour after a colon, in figures. */
      'googleCalendar.lastWritten <- formatMoment',
      /* The group review of „Događaji” (22.12.2026). Every value is a count or a place in figures, a name of a member, a
         race, an event, a kind or a screen after a colon or in a list, or a sentence of its own after a colon. None has a
         case to be wrong in. */
      'groupReview.approveAll',
      'groupReview.arrived',
      'groupReview.barredLine',
      'groupReview.cannot',
      /* „Timovi” (22.12.2026): the names of items in a list after a colon, or one after a colon. */
      'groupReview.clash.first',
      'groupReview.clash.member',
      'groupReview.clash.name',
      /* Names of items in a list after a colon. */
      'groupReview.clashOutside.memberMore',
      'groupReview.clashOutside.memberOne',
      'groupReview.clashOutside.nameMore',
      'groupReview.clashOutside.nameOne',
      'groupReview.closeAskSaid',
      'groupReview.gotCount',
      'groupReview.groupSaid',
      'groupReview.itemName',
      /* „Takmičari” (22.12.2026): „U pregledu: 5 stavki, 4 takmičara, iz …”, two counted nouns in a list after a colon. */
      'groupReview.items',
      'groupReview.listOf',
      'groupReview.newLogo',
      'groupReview.next',
      'groupReview.people',
      'groupReview.photoAlt',
      'groupReview.ready',
      'groupReview.retry',
      'groupReview.reviewed',
      'groupReview.scope',
      'groupReview.scopeOfPeople',
      'groupReview.sending',
      'groupReview.skipNamed',
      'groupReview.skipped',
      'groupReview.stepOf',
      /* „{subject} (poslato {day})”: the name of a team and a date in figures, neither declined by the sentence. */
      'groupReview.subjectSent <- formatNumericDate',
      'groupReview.title',
      'groupReview.unskipNamed',
      /* „Grupa {at} od {of}: {kind}”: two figures and the name of a kind after a colon. */
      'groupReview.where',
      'home.place',
      /* The words under the points of a widget of totals, „BTL poen" or „BTL poena" by the number beside them. */
      'home.pointsUnit',
      /* The heading of the counters on the front page: „Sezona {season}.". The year is a
         figure after a noun in the nominative, so it has no case to be wrong in. It was
         chosen out of two keys until 16.10.2026, the other one „Sezona {season}, probni
         podaci", and so stood among the calls whose key is not written out. */
      'home.season',
      /* The name of the button of the language (16.11.2026): „Jezik, {code}“. The value is the code of the
         language in use, SR or EN, after a comma, so it has no case to be wrong in. */
      'language.button',
      /* THE LEAGUE'S OWN ENTRY OF RESULTS ON THE EVENT PAGE (19.10.2026). Every value stands after a
         colon or as a figure, so none has a case to be wrong in: „Unos rezultata: {race}" and
         „Izmena rezultata: {name}" name a race and a member in the nominative, „Izmeni rezultat:
         {name}" names whose run a pencil changes, and „{which}. red" and „Ukloni {which}. red" are
         ordinal figures. */
      'leagueResults.editNamed',
      'leagueResults.editTitle',
      'leagueResults.inRow',
      'leagueResults.removeRow',
      'leagueResults.title',
      /* „Izmeni ligu: {name}", the name of the pencil in the head of the sheet of a competition
         (owner, 21.11.2026). After a colon, so nothing governs the name and it stands as it is
         written, the shape `admin.changeNamed` („Izmeni rezultat: {name}") already has. */
      'leagueTable.addEventOrRace',
      'leagueTable.addRaceNamed',
      'leagueTable.changeTitle',
      'leagueTable.dataSaved',
      'leagueTable.deleteNamed',
      'leagueTable.filters',
      'leagueTable.frozenOn <- formatShortDate',
      'leagueTable.frozenSince <- formatShortDate',
      'leagueTable.hiddenUntil <- formatShortDate',
      'leagueTable.highlightNamed',
      'leagueTable.highlighted',
      'leagueTable.highlightedLater <- formatShortDate',
      'leagueTable.hitsElsewhere',
      'leagueTable.noHit',
      'leagueTable.noHitYear',
      'leagueTable.noneInYear',
      'leagueTable.notHighlighted',
      'leagueTable.ofTheRaces',
      'leagueTable.offered',
      'leagueTable.outside',
      'leagueTable.publicFrom <- formatShortDate',
      'leagueTable.racesNote',
      'leagueTable.removeFilter',
      'leagueTable.viewNamed',
      'leagues.change',
      /* The name of the competition inside the name of the control that opens its list of events
         and races, and inside the wait under it. Nominative, because the competition is what the
         box is about and nothing governs it: „Događaji i trke, RunTrace liga 2027". */
      'leagues.countingOf',
      /* The counts on a card and in the pills of the sheet of a competition (owner, 21.11.2026,
         proposal B): a number before its noun, whose form the number picks, „8 događaja". */
      'leagues.entrantCount <- formatNumber',
      'leagues.eventCount <- formatNumber',
      'leagues.season',
      /* The name of the showcase, a bare year after „u sezoni": „Lige u sezoni 2027". */
      'leagues.showcase',
      /* The sentence a reader by ear is given for the line through the year: a count, and the day of
         the next event in the shape every day of the portal is written, which nothing governs. */
      'leagues.yearHeld',
      'leagues.yearNext <- formatShortDate',
      /* The administration's choice of a member's category on his card (24.11.2026, `TheMembersCategory.tsx`): the
         same values as the member's own three sentences, said about him. */
      'memberData.categoryClosed',
      'memberData.categoryFor',
      'memberData.categoryHeRunsIn',
      'membership.active',
      /* The season on sale a member already holds, a bare year after „za" (PDL P8, 18.10.2026). */
      'membership.alreadyPaid',
      /* What the member actually runs in, since 18.10.2026 (PDL P7): the season is a figure
         after a noun in the locative and has no case to be wrong in, and the category is a name
         after a colon, in the nominative, which is the form `categoryLabel` gives. */
      'membership.categoryYouRunIn',
      'membership.chooseCategory',
      /* The same fee said to the member, and the same move on the same day: it was
         `PROCESSING_FEE_EUR` written straight into the sentence and it is the served row
         now, so it is formatted like the two amounts either side of it. */
      'membership.costs <- money',
      /* The season a member's balance pays for, beside the button that lets him in on it (owner,
         25.10.2026, the agent's words). A bare year after „za sezonu", which follows as a label and
         does not decline. */
      'membership.coveredByTheBalance',
      'membership.feeExempt',
      /* The sentence a member freed of the fee reads where the renewal would be, which since 10.11.2026
         (owner: „Članarina za sezonu 2027 je izmirena.") names the season on sale: a bare year after
         „za sezonu", which follows as a label and does not decline. */
      'membership.feeExemptNoRenewal',
      /* The heading of the panel somebody who has not paid pays in, which takes the season the
         way the renewal heading below takes it (`membership.renewal`): a bare number from the
         clock (`seasonBeingRenewed`), not a value with a separator or a case of its own. */
      'membership.firstPayment',
      'membership.firstSeasonClosed',
      'membership.firstSeasonOpen',
      /* What the balance takes off the slip and what is left to send (owner, 25.10.2026, the
         sentence chosen as offered). Both are amounts with their money after them, written by
         `money` inside `member/WhatHeSends.tsx`'s own `written`, so no arrow is read off this call:
         „Balans pokriva 700 RSD, a za uplatu ostaje 4.100 RSD." puts each after a verb as its object, and
         a figure with its money does not decline. */
      'membership.fromTheBalance',
      'membership.inTeam',
      'membership.junior <- money',
      /* The team a member is about to leave, and the case it wants is the one
         `membership.inTeam` two lines up already asks for: „Sigurno izlaziš iz tima
         Nišavski maraton klub?" takes the nominative, exactly as „Trenutno si u timu
         Nišavski maraton klub." does, because the preposition „iz" governs the genitive of
         „tim" and leaves the name itself alone. No formatter writes it: `Team.name` is
         handed over as the server answers it. */
      'membership.leaveTeamAsk',
      /* What the press of „Aktiviraj članstvo" came to (owner, 25.10.2026, the agent's words): the season
         the server let him in for, a bare year after „za sezonu", and his new number after „je", both
         labels that do not decline. */
      'membership.letIn',
      'membership.letInNumber',
      /* What the press takes off his balance and what it leaves, both amounts: „Aktivacijom se sa balansa skida
         4.800 RSD, a ostaje 300 RSD." A figure with its money does not decline. */
      'membership.letInTakes',
      /* And the two bases of the season on sale said in „Stanje" with the year, after „sezonu",
         which the year follows as a label and does not decline (PDL P8, 18.10.2026). */
      'membership.paidFor',
      'membership.paidFromBalance',
      'membership.priceNow <- money',
      'membership.referralNote',
      'membership.renewal',
      'membership.transferOpen',
      'messages.unread',
      'myResults.changeNamed',
      'myResults.correctionOf',
      'myResults.sendAgainNamed',
      'newResult.again',
      /* `newResult.donePoints` stood here until 28.09.2026, when the confirmation of a
         result stopped printing what the run was worth (owner: „Ne vidim razlog da se
         ispisuju bilo kome prilikom unosa parametara prijave rezultata"). */
      /* What stands under the time of a result (30.12.2026): a time and a pace in figures, and the limit of the race in the words
         of a limit (`limitInWords`). And what proved it, after a colon, so each stands in the nominative. */
      'newResult.proofGiven <- formatList',
      'newResult.timeAndPace <- formatPace',
      'newResult.tooFast',
      'newResult.tooLong',
      /* THE WRITTEN PAGES (23.12.2026): their versions in the administration and what a visitor reads of them. A page is always
         named after a colon and a section inside quotation marks, both in the nominative; a version is a number after its own
         noun; a day stands after „od”, „do” or a participle, where the genitive of the month is what is wanted in a sentence
         (`formatDayInSentence`) and figures everywhere else; and a count takes one of the three forms Serbian has for it. */
      /* WHAT A BOX IS CALLED, „Član 12. Povraćaj”, stands after a colon or after „za”, whose accusative is as the nominative, and
         after „iza člana” the number stands in figures (25.12.2026). */
      'pageDelete.place',
      'pageDelete.referEnglish',
      'pageDelete.referOnlyEnglish',
      'pageDelete.title',
      'pageDelete.withArticles',
      'pageEditor.addAfter',
      'pageEditor.addAtStart',
      'pageEditor.backSays',
      'pageEditor.basedOn',
      'pageEditor.basedOnScheduled <- formatShortDate',
      'pageEditor.discarded',
      'pageEditor.editNamed',
      'pageEditor.movedOn <- formatMoment',
      'pageEditor.movedPublished',
      'pageEditor.nextNamed',
      'pageEditor.nextToReview',
      'pageEditor.overwriteNone',
      'pageEditor.proposedRows',
      'pageEditor.savedAt <- formatMoment',
      'pageEditor.tie',
      'pageEditor.title',
      'pageEditor.typedByHand',
      'pageEditor.withoutVersion',
      'pageFinding.openArticleNamed',
      'pageFinding.openNamed',
      'pageFinding.theRulebookChangesDuringItsSeason',
      'pageMove.after',
      'pageMove.title',
      'pageMove.willBe',
      'pageNumbers.change',
      'pageNumbers.references',
      'pageNumbers.referencesAlike',
      'pagePublish.done',
      'pagePublish.doneLater <- formatShortDate',
      'pagePublish.kept',
      'pagePublish.title',
      'pagePublish.titleAlone',
      'pagePublish.willSay <- formatNumericDate',
      'pageReview.behind',
      'pageReview.calm',
      'pageReview.changes',
      'pageReview.compare',
      'pageReview.headingOfRank',
      'pageReview.more',
      'pageReview.onlyChangedNamed',
      'pageReview.place',
      'pageReview.same',
      'pageReview.title',
      'pageReview.unchanged',
      'pageReview.unchangedArticles',
      'pageReview.wholeNamed',
      'pageTable.articles',
      'pageTable.changes',
      'pageTable.goOnNamed',
      'pageTable.next <- formatShortDate',
      'pageTable.openNamed',
      'pageTable.sections',
      'pageTable.since <- formatShortDate',
      'pageTable.startNamed',
      'pageTable.toReview',
      'pageTable.toReviewNamed',
      'pageTable.versionNamed',
      'pageTable.versionsNamed',
      'pageText.announced <- formatDayInSentence',
      'pageText.earlierOf',
      'pageText.isAnnounced <- formatDayInSentence',
      'pageText.lastChanged <- formatNumericDate',
      'pageText.replaced <- formatDayInSentence',
      'pageText.replacedOneDay',
      'pageText.replacedSameDay',
      'pageText.replacedSince <- formatDayInSentence',
      'pageText.startsOn',
      'pageText.version',
      'pageText.versionOf',
      'pageVersions.compareNamed',
      'pageVersions.compareTitle',
      'pageVersions.comparedWith',
      'pageVersions.earlierFrom',
      'pageVersions.lookNamed',
      'pageVersions.restoreNamed',
      'pageVersions.restoreReplaces <- formatMoment',
      'pageVersions.restoreSays',
      'pageVersions.restoreTitle',
      'pageVersions.restoreYes',
      'pageVersions.todaySince',
      'pageVersions.withdrawNamed',
      'pageVersions.withdrawSays <- formatShortDate',
      'pageVersions.withdrawTitle',
      'pageVersions.withdrawn <- formatMoment',
      'pageVersions.withdrawnSaid',
      'pager.page <- formatNumber',
      'pager.showing <- formatNumber',
      /* The racing pair, which the owner asked for on 07.09.2026: who is asking and for which
         season, whose pair the reader is already in, and who a broken pair was broken for. */
      'pair.brokenBody',
      'pair.endedBody',
      'pair.endedBodyFemale',
      /* The season a pair runs in, and not the day it was made: that day is answered to
         nobody since 13.09.2026 and is drawn nowhere. */
      'pair.forSeason',
      /* ONE WENT FROM THIS LIST ON 10.10.2026 (P2) AND ITS KEY DID NOT: `pair.inviteBody`, the
         message „Pozovi u trkački par" wrote into the session. The press sends `POST /api/pairs`
         since that day and the server writes the message (`PairWriteApi.theInvitationBodyReads`),
         so no screen makes the sentence. The key stays because
         `PairWriteApiTest.theTwoSentencesAreThePortalsOwnWords` holds it against the Java that
         writes it, the reason given below for the team's two that went with T5. */
      'pair.received',
      'pair.sent',
      /* The running passport (26.12.2026): what its picture is, with his name after a colon and his number after its word, and
         the name of the file, which is not a sentence at all. */
      'panel.season.before',
      'panel.season.held',
      'panel.season.newcomers',
      'panel.season.payments',
      'panel.season.recent',
      'panel.season.title',
      'panelHealth.copy.oldSince',
      'panelHealth.copy.size <- formatNumber',
      'panelHealth.disk.free',
      'panelHealth.errors.last <- formatMoment',
      'panelHealth.errors.lastWas <- formatMoment',
      'panelHealth.errors.some',
      'panelHealth.errors.times',
      'panelHealth.google.broken',
      'panelHealth.google.failing',
      'panelHealth.google.last <- formatMoment',
      'panelHealth.google.linked',
      'panelHealth.lastGood',
      'panelHealth.neverGood',
      'panelHealth.proof.oldSince',
      /* The letters of a day against the limit, and of one day altogether: every value a count in figures after „od”,
         „potrošeno”, „najviše” or „ukupno”, with no noun behind it. */
      'panelMail.meter',
      'panelMail.spent',
      'panelMail.total <- formatNumber',
      'passport.alt',
      'passport.file',
      /* The name the calendar has in his phone, by the language of his mail: a proper name, in no case. */
      'phoneCalendar.android.notSeen',
      /* THE SCREEN „CENOVNIK” OF THE ADMINISTRATION (23.12.2026): counts of members and of payments, each in the form its
         number asks (`many`), days as figures, amounts with their currency after them, a season as a figure, and the name of a
         row after a colon. No word of the portal is put into a case here. */
      'priceHistory.name',
      'priceTable.everyYear',
      'priceTable.historyNamed',
      'priceTable.locksOn',
      'priceTable.next <- formatShortDate',
      'priceTable.opensOn',
      'priceTable.owing',
      'priceTable.selling',
      'priceTable.was',
      'priceTable.was <- money',
      'priceWindow.covered',
      'priceWindow.doesToday <- formatShortDate',
      'priceWindow.extraTitle',
      'priceWindow.fixed',
      'priceWindow.keptFees',
      'priceWindow.keptPayments',
      'priceWindow.keptRewards',
      'priceWindow.movedNow',
      'priceWindow.nameSaysOtherDays',
      'priceWindow.owingDinars',
      'priceWindow.owingEuro',
      'priceWindow.owingFee',
      'priceWindow.prepared',
      'priceWindow.rate <- money',
      'priceWindow.referralLocks <- formatShortDate',
      'priceWindow.referralNow',
      'priceWindow.referralOpens <- formatShortDate',
      'priceWindow.startsOn <- formatShortDate',
      'priceWindow.title',
      'profile.allDucats',
      'profile.allResults',
      'profile.inTeam',
      'profile.map.allYears',
      'profile.map.andMore',
      'profile.map.countries',
      'profile.map.countryWord',
      'profile.map.moreCountries',
      'profile.map.morePlaces',
      'profile.map.morePlannedCountries',
      'profile.map.morePlannedPlaces',
      'profile.map.noPlace',
      'profile.map.placeWord',
      'profile.map.places',
      'profile.map.plannedCountries',
      'profile.map.plannedPlaces',
      'profile.map.races',
      'profile.map.said',
      'profile.map.upTo',
      'profile.memberNumberLabel',
      'profile.memberSince',
      /* The year or the season as a number after the word it belongs to, and a place as an ordinal beside its
         total: no word in any of them changes with the number (owner, 25.12.2026, the approved drawing). */
      'profile.progress.byMonth',
      'profile.progress.finalStanding',
      'profile.progress.kilometersByMonth',
      'profile.progress.linesStart',
      'profile.progress.noPlacesBefore',
      'profile.progress.place',
      'profile.progress.placesByMonth',
      'profile.progress.placesSince',
      'profile.progress.placesSinceAndNow',
      'profile.progress.pointsByMonth',
      'profile.progress.rank',
      'profile.progress.standing',
      'profile.racesWord',
      'profile.showingDucats',
      'profile.showingResults',
      /* The adjective alone, in the case the count asks for: „1 nebodovana", „2 nebodovane",
         „5 nebodovanih". The ring says it in its middle, under the number (owner, 15.11.2026). */
      'profile.unscoredRingWord',
      /* The word for the races the league does not score, with the noun: „1 nebodovana trka". The
         table says it in the reading of a row, where the count is one. */
      'profile.unscoredWord',
      'raceCourse.of',
      'raceCourse.removeAsks',
      'raceCourse.upAndDown <- formatElevation',
      'rankings.rowCount',
      'rankings.rowCountWomen',
      'registration.bioFull',
      'registration.bioLeft',
      'registration.doneText',
      /* NOT A SENTENCE, and written down rather than dodged. `useResults` asks for the resource
         `results` together with the number that makes a screen already drawn ask again
         (`data/useResource.ts`, `{ revision }`, since R2 of the results flows), and the dictionary
         has a branch of that very name, which is all this floor reads a call by. Moved behind a
         constant, the call would leave this list, and so would a real sentence written the same
         way, which is the blind spot the note over this file already names. */
      'results',
      /* „Izabran događaj: {event}" (approved 19.10.2026): the event as the list over the box offered
         it, its name, day and town joined by dashes (`member/eventsToOffer.ts`), or the name the
         member chose it by, after a colon, where nothing asks a case of it. */
      'review.chosenEvent',
      /* „Izabrana trka: {race}": the race as the list under the box offered it, its name, day and
         measure joined by dashes (`member/racesToOffer.ts`), after a colon, where nothing asks a
         case of it. */
      'review.chosenRace',
      /* „{word} ({key})" (29.11.2026), the word in the box of a control of the queue of results and the key that
         presses it (O11): a word and a letter in brackets, where nothing asks a case of either. */
      'review.keyed',
      /* „Slika dokaza uz rezultat: {who}" (28.11.2026), the alternative text of the picture sent as the proof of a
         run in the queue of results: the member's name as the queue serves it, after a colon, where nothing asks a
         case or a gender of it. */
      'review.proofAlt',
      /* What a statement says once it is read (25.10.2026): the number of the statement and its date in figures, and the
         counts after their colons. None has a case to be wrong in. */
      /* AND WHAT THE BANK PRINTED beside a line, each after its own label: the purpose is not a sentence, the reference,
         the code, the account and the number of the statement are figures (25.10.2026). */
      'review.statement.choice.severalNotChosen',
      'review.statement.choice.unoffered',
      'review.statement.onTheStatement <- formatNumericDate',
      'review.statement.payerAccount',
      'review.statement.paymentCode',
      'review.statement.reference',
      'review.statement.taken <- formatNumericDate',
      'rights.box',
      'rights.granted',
      /* THE SCREEN „TAKMIČARI” (19.12.2026): the season a window or a box is about, the name of the man, the
         number of referrals and the days a registration has waited, each a value put into its sentence. */
      'rosterNotes.actionWith',
      'rosterNotes.deleteOf',
      'rosterNotes.editOf',
      'rosterNotes.edited <- formatNumericDate',
      'rosterNotes.editing',
      'rosterNotes.title',
      'rosterNotes.written',
      'rosterScreen.actionOf',
      'rosterScreen.activateTitle',
      /* AND OF PHASE 5b: the windows „Preporuke” and „Istorija balansa”, the season, the name, the amount of today and
         the season and the money a line of the book names. */
      'rosterScreen.balanceToday <- money',
      'rosterScreen.bookSays.conversionIn',
      'rosterScreen.bookSays.conversionOut',
      'rosterScreen.bookSays.membership',
      'rosterScreen.bookSays.overpayment',
      'rosterScreen.bookSays.referral',
      'rosterScreen.bookSays.reversalGiven',
      'rosterScreen.bookSays.reversalTaken',
      'rosterScreen.buysSeason',
      'rosterScreen.confirmReliable',
      'rosterScreen.correctPick',
      /* AND THE STORNO OF A PAYMENT THAT CREDITED A SURPLUS (owner, 20.12.2026): the season and the three amounts. */
      'rosterScreen.creditAlreadySpent <- money',
      'rosterScreen.creditCancelledPartly <- money',
      'rosterScreen.creditNow',
      'rosterScreen.creditProposal',
      'rosterScreen.creditStays <- money',
      'rosterScreen.creditTakenBack <- money',
      /* AND OF PHASE 2: the season of a deactivation, the days, amounts and names of the history of a season, the
         note a moderator wrote, and the payment a reactivation stands on. The reason, the basis and the name are
         words of the portal or a name, never a number, so no case is asked of them. */
      'rosterScreen.creditTitle',
      'rosterScreen.deactivateTitle',
      'rosterScreen.deleteHeldOf',
      'rosterScreen.deleteHeldPayment <- formatNumericDate, money',
      'rosterScreen.groupOutcome',
      'rosterScreen.historyBasisChanged',
      'rosterScreen.historyCancelled',
      'rosterScreen.historyNote',
      'rosterScreen.historyPaid <- formatNumericDate, money',
      'rosterScreen.historyPaidCancelled <- formatNumericDate, money',
      'rosterScreen.historyReactivated',
      /* When a letter last went, in the box over the age of a registration (owner, 19.12.2026, phase 4). */
      'rosterScreen.historyTitle',
      'rosterScreen.lastSentAt <- formatMoment',
      'rosterScreen.letterSent',
      'rosterScreen.lineInWindow <- formatNumericDate',
      'rosterScreen.lineInWindow <- formatNumericDate, money',
      'rosterScreen.lineSeason',
      'rosterScreen.memberIn',
      'rosterScreen.membershipOf',
      'rosterScreen.moderationTitle',
      /* The day the work list takes a man next, said first and in no case, after the letter that went when his address
         was confirmed (owner, 21.12.2026, Takmičari faza 4, tačka k). */
      'rosterScreen.nextReminderOn <- formatNumericDate',
      /* Phase 5a: the number of filters chosen and how many rows are shown of how many, in figures; a day of
         registration after „od” and „do”, in figures; the name of a filter or of a town after „Ukloni”, which has no case
         to be wrong in where it is a name; and how many the button of a telephone shows, in figures before „takmičara”,
         which is the same word for one, a few and many. */
      'rosterScreen.notMemberIn',
      'rosterScreen.openHistoryOf',
      'rosterScreen.openReferralsOf',
      'rosterScreen.panel.buttonWith <- formatNumber',
      'rosterScreen.panel.from <- formatNumericDate',
      'rosterScreen.panel.from <- formatShortDate',
      'rosterScreen.panel.removeFilter',
      'rosterScreen.panel.removePlace',
      'rosterScreen.panel.show',
      'rosterScreen.panel.shown <- formatNumber',
      'rosterScreen.panel.to <- formatNumericDate',
      'rosterScreen.paymentOf',
      'rosterScreen.paymentsOf',
      'rosterScreen.reactivateSays <- formatNumericDate, money',
      /* „Greška u evidenciji” says the season it undoes (owner, 20.12.2026). */
      'rosterScreen.recordingErrorSays.feeExempt',
      'rosterScreen.recordingErrorSays.payment',
      'rosterScreen.referrals',
      'rosterScreen.referralsTitle',
      'rosterScreen.registeredLine <- formatNumericDate',
      'rosterScreen.rewardsOfTheDeleted',
      'rosterScreen.seasonsTitle',
      'rosterScreen.sentBy <- formatNumericDate',
      /* The shirt of a season (owner, 27.12.2026): the season in figures after „Majica”, the size as it is printed on the
         shirt, the name first and as a subject, and the day in figures after „predata” and „naručena”. And its order
         (28.12.2026): how many shirts, in figures after a colon with the noun in its three forms, or in brackets with no noun;
         how many men's and women's, in figures; and the season in the name of the file and of its sheet. */
      'rosterScreen.shirt.ask',
      'rosterScreen.shirt.askSays',
      'rosterScreen.shirt.done',
      'rosterScreen.shirt.downloaded',
      'rosterScreen.shirt.file',
      'rosterScreen.shirt.givenOn <- formatNumericDate',
      'rosterScreen.shirt.line',
      'rosterScreen.shirt.mark',
      'rosterScreen.shirt.now',
      'rosterScreen.shirt.orderedOn <- formatNumericDate',
      'rosterScreen.shirt.sheet',
      'rosterScreen.shirt.takenOn <- formatMoment',
      'rosterScreen.shirt.title',
      'rosterScreen.shirt.undone',
      'rosterScreen.standingHead',
      'rosterScreen.unconfirmedFor',
      'rosterScreen.viberOf',
      'rosterScreen.viberOff',
      'rosterScreen.viberOn',
      /* „{date}: sve trke tog dana…": the date opens the sentence as its subject. */
      'seo.calendarDay.recordDescription <- formatDate',
      'seo.calendarDay.recordTitle <- formatDate',
      'seo.competitor.awardsDescription',
      'seo.competitor.awardsTitle',
      'seo.competitor.dataTitle',
      'seo.competitor.recordDescription',
      'seo.competitor.recordTitle',
      /* „{name} u Balkanskoj trkačkoj ligi": the name opens the sentence as its subject (owner,
         15.11.2026), and the server writes the same sentence for a shared profile. */
      'seo.competitor.shareTitle',
      /* „{city}, {days}": the town and the days, both named (owner, 27.12.2026, „Samo mesto i datum"). */
      'seo.event.recordDescription',
      /* „{name}, {days}, {city}": the event, the days it is run and the town, all named. */
      'seo.event.recordTitle <- formatDayAndMonth',
      'seo.league.recordDescription',
      'seo.league.recordTitle',
      'seo.team.recordDescription',
      'seo.team.recordTitle',
      /* What the server answered, in the case where the screen can only repeat it: the
         name of a refusal this portal does not know. A value the server chose, so it
         cannot be written into the words. The number of an answer that is not one of the
         shapes the portal reads is the same kind of value, and its sentence is chosen at
         run time (`pages/account/serverWords.ts`), so it stands under the two files that
         ask for it, `? (serverWords.ts)` among them, and not under a name
         of its own: `server.wrong` stood here until 02.10.2026, when the last screen that
         wrote its key into a call went through that function instead. */
      'server.refused',
      /* The number of the account somebody is signed in as, in the header, and it takes
         no case at all: the sentence is „Nalog 41", the word stands first and the number
         after it is a label rather than a thing being counted. It is drawn only where the
         league has given the caller no number - administration, and somebody who has
         registered and is not a member yet (app/AccountMenu.tsx).

         **This is the THIRD reason written here and the first two both expired**: „a
         portal still reading its members out of `/mock`", which went with the mock on
         21.09.2026, and „a portal that does not read one off `GET /api/me` yet", which
         went on 24.09.2026 when it began to. The sentence is still drawn, and what has
         changed each time is only who reads it. */
      'shell.accountNumber',
      'shell.unread',
      'shell.waiting',
      /* „Logo sponzora {name}", the name of a sponsor's logo in its box in the administration: the sponsor's
         own name after „sponzora", which names it and is not declined. */
      'sponsorLogo.alt',
      /* THE SCREEN „SPONZORI” (21.12.2026): a sponsor's name after a colon or after the word „sponzor” it stands beside
         („Sponzor Sofra je sada u traci.”), which names it and is not declined, so a name of either gender reads the same;
         a count of sponsors standing alone before „u boksu” and „u traci”, which takes no noun; the letters of a
         description against its ceiling („Srpski · 46/200”); and a place in the strip written as an ordinal figure. */
      'sponsorTable.addLogoNamed',
      'sponsorTable.boxNamed',
      'sponsorTable.dataTitle',
      'sponsorTable.english',
      'sponsorTable.frontPageNamed',
      'sponsorTable.inTheBox',
      'sponsorTable.inTheStrip',
      'sponsorTable.logoNamed',
      'sponsorTable.main',
      'sponsorTable.mainTakesOver',
      'sponsorTable.now',
      'sponsorTable.nowBoxOnly',
      'sponsorTable.nowStripOnly',
      'sponsorTable.onWithoutALogo',
      'sponsorTable.outOfTheBox',
      'sponsorTable.outOfTheStrip',
      'sponsorTable.place',
      'sponsorTable.saved',
      'sponsorTable.savedLogoNot',
      'sponsorTable.serbian',
      'sponsorTable.stripNamed',
      'sponsorTable.unseenBoth',
      'sponsorTable.unseenBox',
      'sponsorTable.unseenStrip',
      /* THE SCREEN „TIMOVI” (20.12.2026): the name of a team or a member, a member number, a season, the number of
         members (a plural, so the case is the dictionary's), the words a reader searched for, and the day an item
         was sent. */
      'teamTable.dataTitle',
      'teamTable.deleteNamed',
      'teamTable.deleteSays',
      'teamTable.deleteWho',
      'teamTable.lastMemberGoes',
      'teamTable.logoTitle',
      'teamTable.members',
      'teamTable.membersTitle',
      'teamTable.nextLeads',
      'teamTable.noneFound',
      'teamTable.scoresFrom',
      'teamTable.sentBy <- formatNumericDate',
      'teams.editDone',
      /* And the four an invitation is written with. Same answer as the ones below and for the
         same reason: every value is either the team's name inside quotation marks, which is
         how this portal has written a team since `teams.proposeDone`, or the invited member's
         name at the head of a sentence, which is the nominative for the same reason
         `admin.form.deleteNamed` is. `inviteMissedBody` carries both at once.

         TWO WENT FROM THIS LIST ON 10.10.2026 (T5) AND THEIR KEYS DID NOT: `teams.inviteSubject`
         and `teams.inviteBody`, the message „Pozovi u tim" wrote into the session. The press
         sends `POST /api/teams/{id}/invitations` since that day and the server writes the
         message (`TeamJoiningWriteApi.theInvitationReads` and `theInvitationBodyReads`), so no
         screen makes either sentence. The keys stay for the reason given below for the four
         that went on 29.09.2026: `TeamJoiningWriteApiTest.theSentencesAreThePortalsOwnWords`
         holds both against the Java that writes them. */
      'teams.inviteAccepted',
      'teams.inviteAcceptedFemale',
      'teams.inviteMissedBody',
      'teams.inviteMissedBodyFemale',
      'teams.inviteOvertaken',
      'teams.inviteOvertakenFemale',
      /* The third control of the same kind, added 29.09.2026 with the team's own queue going
         to the server: „Povuci poziv: {name}", a person's name after a colon, which is the
         nominative for the same reason `teams.joinRefusedNamed` is. The two sentences beside
         it (`teams.decideRefused.*`) take no value at all and are not here. */
      'teams.inviteWithdrawNamed',
      'teams.invited',
      /* The four an answer to an application is written with, and the two that name the
         member each control is about. One answer covers all six: every value is either the
         team's name inside quotation marks, which is how this portal has written it since
         `teams.proposeDone`, or a person's name after a colon, which is the nominative for
         the same reason `admin.form.deleteNamed` is. */
      /* FOUR WENT FROM THIS LIST ON 29.09.2026 AND THEIR KEYS DID NOT: `teams.joinDoneBody`,
         `joinDoneSubject`, `joinNoBody` and `joinNoSubject`. They were the messages the team's
         own page posted into the applicant's inbox out of the session; the server writes them
         now (`TeamJoiningWriteApi.heIsInTheTeamReads` and its three neighbours), so no screen
         makes those sentences and this list is derived from the calls that do.

         THE KEYS THEMSELVES ARE STILL LOAD-BEARING AND MUST NOT BE DELETED, which is measured
         rather than assumed: `TeamJoiningWriteApiTest.theSentencesAreThePortalsOwnWords` reads
         `frontend/src/i18n/sr.json` and holds all four against the Java that writes them, so
         the dictionary is where that Serbian sentence is decided even though nothing on this
         side draws it. */
      'teams.joinRefusedNamed',
      'teams.joinTakenNamed',
      /* „U tim za sezonu {season} ulaziš kad platiš članarinu za tu sezonu": the owner's sentence of
         30.10.2026, word for word. A year in figures, after „sezonu" and before the verb, so it has
         no case to be wrong in. */
      'teams.joinWhenPaid',
      'teams.proposeDone',
      'topBoards.place',
      /* „Napredak takmičara se meri tek od sezone {season}." (owner, 13.11.2026, for the league's first
         season only). The year is the season after `FIRST_SEASON`, in figures after „sezone", so it has
         no case to be wrong in. */
      'topBoards.progressFirstSeason',
      /* The races a pair ran together, under the points they scored on them (owner, 04.08.2026).
         A plural, so the number decides which of the three Serbian forms the sentence takes. */
      'topBoards.sharedRaces',
      'units.btlPoints <- pointsSaid',
      'units.memberCount <- formatNumber',
      /* „bod", „boda", „bodova", the word alone beside a figure drawn on its own (owner, 27.12.2026): asked with the
         number, which is what chooses it. */
      'units.pointsWord',
      'units.pointsWord <- pointsSaid',
      /* NOT A SENTENCE, and written here because the guard reads names and cannot tell: the queue
         of results (R3b, `useWaitingRuns`) and the queue of cards (after a refusal of a decision about
         a picture, OS, `usePending`) are each read again with a revision
         (`useResource('verification', { revision })` in `admin/pending.ts`), and `verification` is
         also the name of a section of the dictionary, which counts as a name here on purpose (a
         plural is a branch, „knows the dictionary by its own names" below). Nothing is put into any
         sentence by either call. */
      'verification',
      /* „{whose}, sezona {season}." - the name and the year under the question asking whether
         a season is to be granted free of the fee. Both stand as the thing being NAMED, which
         is the nominative and is what a name arrives as; a year in figures has no case to be
         wrong in. The season is written straight in for the same reason
         `verification.paymentsSeason` is - see the note on it below - and the name comes off
         the served row rather than off a session, because the moderator is being asked about
         somebody who is not him. */
      'verification.askExemptionWhose',
      /* „Aktivacija članstva: {whose}, sezona {season}." - the same pair after a colon, which
         is again the nominative. Two sentences and not one because they head two different
         questions, and the owner's grid asks them of different rows. */
      'verification.askGround',
      /* „Balans: {amount}", „Očekivan iznos: {amount}" and, since 10.10.2026, „Članarina:
         {amount}". The amount arrives already written with its currency („12,75 EUR"), which is
         the shape `pages/member/Membership.tsx` already writes for the member's own side of this.
         After a colon it is the thing being named, so the nominative, and the currency is a code
         that never declines.
         AND THE AMOUNT IS NEVER A BARE NUMBER: it is put together by one helper on the screen
         so that the number and the currency cannot come apart, which matters because the two
         currencies stand in NO ratio anywhere in this portal - there is no rate in it at all.
         The third is the owner's choice of 10.10.2026 for the prompt of the balance (PDL, the entry
         „Odgovori na pitanja skupljena dok je bio odsutan", item „Članstvo i uplate"), and it is
         the fee WITHOUT the processing charge: `MembershipDue.price`, not `expected`. */
      'verification.askGroundBalance',
      'verification.askGroundExpected',
      'verification.askGroundFee',
      /* „Nedostaje: {amount}" - what is still missing under the question „Prihvatam umanjen
         ukupan iznos? Da / Ne", which is the owner's cases 3 and 3b (PDL section 19). After a
         colon it is the thing being named, so the nominative, exactly as the two amounts above
         it; and it is written by the same helper on the same screen, so the number and its
         currency cannot come apart.
         WHAT THE NUMBER IS, and it is worth saying on this line because the case is the easy half
         of the question: it is the shortfall left AFTER everything being counted - what arrived,
         plus the balance where the box is ticked - and never the expected amount and never the
         balance. The owner's own sentence for case 3 is what fixes that („ukljucen balans koji
         kad se iskoristi POTPUNO i dalje nije ukupan zbir jednak ocekivanog"), so the moderator
         is accepting a total short by this much rather than being shown what the fee was. */
      'verification.askShortfallShort',
      /* The same name in the same marks, in the owner's words of 28.12.2026 for a card that changed. */
      'verification.changedCardNamed',
      /* The name of the proposal of a team that somebody else decided, in the same marks (owner, 28.12.2026). */
      'verification.decidedProposalNamed',
      'verification.deleteNamed',
      'verification.foldCardNamed',
      /* „uključi balans ({amount})" - the owner's own label for the tick box, with the amount
         in brackets so it is read as an aside rather than as part of the instruction. In
         brackets it is the nominative. The value is the member's balance IN HIS CURRENCY, and
         that is the owner's decision of 27.09.2026 rather than a choice made here: when the
         balance covers a difference, both numbers have to be in one currency for the taking
         away to be visible at all. */
      'verification.includeBalance',
      'verification.openCardNamed',
      /* „Uplaćeno ({currency})" - the name of the field the moderator types into, and the
         value is a currency CODE rather than an amount, so there is nothing to format and no
         case to get wrong. It is in the name rather than only beside the box because a reader
         who cannot see the mark would otherwise be told which amount to type and not in what,
         on a screen where the row above may be in the other currency. */
      'verification.paidIn',
      /* `verification.pictureAlt` left this list on 27.09.2026 when the only call passing a
         value into it went with the frame it named (`admin/PendingQueue.tsx` said the whole
         of why). It is back: `WaitingPicture` feeds it `{ who: item.who }` for the picture
         served from `GET /api/verification/{id}/photo` (PR 399), and the guard in
         `data/theRealAnswer.test.tsx` is written against exactly this literal call. */
      'verification.pictureAlt',
      /* „Odgovor za "{name}" nije prihvaćen. Otvori karticu." (approved 20.10.2026): the heading of the
         card the route refused, as the card shows it (for a comment the member who wrote it, owner, 28.12.2026), between quotation marks - the name of a team or of
         a subject, so there is nothing to format and no case to get wrong
         (`pages/admin/PendingQueue.tsx`, `overTheCards`). */
      'verification.refusedCardNamed',
      'verification.teamChangeOf',
      /* The numbers of „Posete” (27.12.2026): written in figures, with forms wherever the noun after one follows it, and the
         days written by the calendar in the case of the sentence. */
      'visits.chart.plot',
      'visits.chart.plotWeeks',
      'visits.chart.posted',
      'visits.chart.range <- formatDayOfTheYearInSentence',
      'visits.hours.from',
      'visits.lead <- formatDayInSentence',
      'visits.leadSeason <- formatDayOfTheYearInSentence',
      'visits.posts.all',
      'visits.posts.hint',
      'visits.posts.last',
      'visits.posts.renameOf',
      'visits.posts.unnamed',
      'visits.posts.unnamedNext',
      'visits.sources.elsewhere <- formatNumber',
      'visits.tiles.onePageOf',
      'visits.tiles.perDay',
      'visits.tiles.perHundred',
      'visits.tiles.perVisit',
      'visits.tiles.phoneOrNot',
      'visits.tiles.signedInOf',
      'visits.todaySoFar <- formatNumber',
    ])
  }, SLOW)

  it('knows the dictionary by its own names, and the frozen list cannot say so', () => {
    /* **Written because nothing else could fail for it.** Every call that makes a
       sentence is named `t` today, so the whole of the list above is held by the name
       alone and emptying this set changes nothing there — measured, and the whole guard
       stayed green (05.09.2026). What the set is for is the call whose maker is **not**
       named `t`, and the portal has no such call yet. So it is asked here directly.

       Branches as well as leaves, because a plural key is a branch (`one`, `few`,
       `other`) and is called by the name of the branch. */
    expect(SAID.has('teams.title')).toBe(true)
    expect(SAID.has('units.raceCount')).toBe(true)
    expect(SAID.has('units.raceCount.one')).toBe(true)
    expect(SAID.has('teams')).toBe(true)
    /* And nothing it does not say. */
    expect(SAID.has('nema.ovoga')).toBe(false)
    expect(SAID.has('')).toBe(false)
    /* A floor under the whole of it, so a reading that answers a handful cannot pass. */
    expect(SAID.size).toBeGreaterThan(1000)
  })

  it('is read by the shape of the call, which is all it ever asks', () => {
    /* A dictionary of its own, so the reading is measured against names written here
       rather than against whatever the portal happens to say today. */
    const KNOWN = new Set(['x.y', 'x.a', 'x.b', 'pricing.ranking'])
    const read = (path: string, code: string) => sentencesIn(path, code, KNOWN)
    const brought = "import { formatDate } from '../i18n/format'\n"

    /* A sentence with a value in it, whatever the value is. */
    expect(read('proba.tsx', "const a = t('x.y', { name: n })")).toEqual(['x.y'])
    /* And the arrow when the formatter is written in the same call. */
    expect(read('proba.tsx', `${brought}const a = t('x.y', { date: formatDate(d, l) })`)).toEqual([
      'x.y <- formatDate',
    ])
    /* Two of them, named in one order however they were written. */
    expect(
      read(
        'proba.tsx',
        "import { formatDate, money } from '../i18n/format'\nconst a = t('x.y', { b: money(m, l), a: formatDate(d, l) })",
      ),
    ).toEqual(['x.y <- formatDate, money'])
    /* A choice names both answers and never the question it is asked by. */
    expect(
      read('proba.tsx', `${brought}const a = t(p === 'results' ? 'x.a' : 'x.b', { d: formatDate(d, l) })`),
    ).toEqual(['x.a <- formatDate', 'x.b <- formatDate'])
    /* A key with no name written out in it is the file it stands in. */
    expect(read('proba.tsx', "const a = t(someKey, { name: n })")).toEqual(['? (proba.tsx)'])
    /* And a file that draws nothing is read the same, because ten `.ts` modules of this
       portal build sentences too. */
    expect(read('proba.ts', "const a = t('x.y', { name: n })")).toEqual(['x.y'])

    /* What it does not do. A sentence with nothing put into it is not one of these: it
       has no value whose case anybody could get wrong. */
    expect(read('proba.tsx', "const a = t('x.y')")).toEqual([])
    /* A value drawn on its own is a value and not a sentence. */
    expect(read('proba.tsx', `${brought}const a = <span>{formatDate(d, l)}</span>`)).toEqual([])

    /* And the arrow says „written here", not „not formatted". A value that reaches the
       sentence through a helper is still a sentence with a value in it and is still held,
       but the formatter behind it is not named — following one through the code is the
       question five earlier drafts of this tried to answer and none could (review,
       05.09.2026, `data/raceLabel.ts` among the live ones). */
    expect(read('proba.tsx', `${brought}const label = () => formatDate(d, l)\nconst a = t('x.y', { d: label() })`)).toEqual(
      ['x.y'],
    )

    /* And the name does not matter, which is the whole of why the dictionary answers
       this and not a name. `t` is handed to helpers as a value at twenty five places and
       one of them renames it on the way in, so a reading tied to the name had a live hole
       (review, 05.09.2026, `components/PriceTable.tsx`). */
    expect(read('proba.tsx', "const a = say('x.y', { name: n })")).toEqual(['x.y'])
    expect(read('proba.tsx', "const a = reci('pricing.ranking', { count: 1 })")).toEqual([
      'pricing.ranking',
    ])

    /* What is still asked of the name, and only there: a call whose first word names
       nothing has no sentence to look up, so only the name can say it is one. */
    expect(read('proba.tsx', 'const a = say(someKey, { name: n })')).toEqual([])

    /* And a choice of two real names through a maker with another name, which is where
       the two readings used to disagree: „is this a sentence" read one shape while „which
       sentence" read four, so this was neither counted nor marked and vanished (review,
       05.09.2026). */
    expect(read('proba.tsx', "const a = say(x ? 'x.a' : 'x.b', { count: 1 })")).toEqual([
      'x.a',
      'x.b',
    ])
    /* A choice named on one side only is named on one side only: the half nobody wrote
       out takes its values under „?", which breaks the list. Filtered away instead, that
       half is a sentence the list no longer holds and nobody is asked about; through a
       maker with another name the whole call disappears (review, 05.09.2026). */
    expect(read('proba.tsx', "const a = t(x ? 'x.a' : other, { name: n })")).toEqual([
      'x.a',
      '? (proba.tsx)',
    ])
    expect(read('proba.tsx', "const a = say(x ? 'x.a' : other, { name: n })")).toEqual([
      'x.a',
      '? (proba.tsx)',
    ])

    /* And a sentence is made by something called, not by something reached through
       another thing: `obj.say('x.y', …)` is a method of somebody else's object that
       happens to share a word with the dictionary. The portal writes none, and the
       condition that says so had nothing holding it. */
    expect(read('proba.tsx', "const a = obj.say('x.y', { name: n })")).toEqual([])

    /* And a word that is not one of the dictionary's names is not a sentence, whatever is
       called with it. Written as a word rather than as a list, because a list is not a
       word and this would pass without the dictionary being asked at all. */
    expect(read('proba.tsx', "const a = mineIn('team-dunav', mine, locale)")).toEqual([])
  })
})
