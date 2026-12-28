import { join, relative, sep } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { OVER_THE_WHOLE_PROGRAM, SLOW } from '../test/slow'
import { sources, WHOLE_PORTAL } from '../test/sources'

/**
 * A READ THAT FAILED IS NEVER TURNED INTO AN EMPTY LIST WITHOUT SOMETHING SAYING SO (decision of
 * 02.10.2026, PENDING stavka 368, in the words of the PDL's record of it and not the owner's:
 * „Spisak koji ne moze da se ucita KAZE to, umesto da izgleda prazan, uz dugme „Pokusaj ponovo".
 * Vazi za sve ekrane sa spiskom.").
 *
 * <p>The one question that decision left open, whether the list of suggestions in a field of a form is
 * such a list, was answered on 03.10.2026 (chosen between the outcomes offered, in the words of the PDL's
 * record of it and not the owner's): the races on the form a result is entered on, yes
 * (`pages/member/NewResult.tsx`, below); the towns, no (the bullet about `data/places.ts` in what this does
 * not see).
 *
 * <p><b>TWO QUESTIONS ARE ASKED HERE AND THEY ARE NOT THE SAME KIND.</b> The first has a floor and
 * the second does not, and an earlier version of this file claimed the second was the first (the
 * review of PR 469 measured it: of eight realistic ways to hide a failed read, six passed).
 *
 * <p><b>1. Who OPENS a read that failed, asked of the compiler.</b> Every production file that
 * reads a field of a `ResourceState`, takes one apart, tests it with `in`, spreads it or hands it to
 * `dataOr` or `failed` is a place where a failure can be turned into something else. The set of such
 * files is DERIVED: `ts.createProgram` over the production sources, and every property access,
 * element access, destructuring, `in` and spread whose object has the type of a `ResourceState`,
 * wherever it was written and in whatever shape (`a.status === 'ready' && b.status === 'ready' ? …
 * : []` and `if (s.status !== 'ready') { return [] }` and `switch (s.status)` are all one question
 * to it). Each file in that set has a row in `OPENING` saying how it treats a failure, and the case
 * fails in BOTH directions: a file that opens a state and has no row, and a row for a file that
 * does not. So a new place does not wait for somebody to look, it is a decision the day it is
 * written. That is the floor, and it is the compiler's and not a list's: no shape is named.
 *
 * <p><b>2. Whether ONE expression stands an empty list in for a failed read, asked of the syntax
 * tree.</b> `dataOr(<state>, [])`, `<state>.status === 'ready' ? … : []`, and an `async` function
 * that calls `fetch` and `return []`s. This is a sample of shapes and nothing more, and it is kept
 * because it is the only thing here that looks at what a place DOES with the failure and not at
 * whether it looks. It follows nothing: an earlier version also asked „does the SAME function look
 * at the failure", which has to follow a value through the code and has no bottom - six rounds of the
 * guards over `profileAddress` and `valueInSentence` paid for that fault, and here it let
 * `failed(s) ? [] : dataOr(s, [])` through, because looking at a failure is not saying it. What a
 * finding needs now is a row that names it.
 *
 * <p><b>WHAT THIS DOES NOT SEE, written down so that nobody reads it as more.</b>
 * <ul>
 * <li>A read that never becomes a `ResourceState`: a promise taken straight from `loadResource` or
 * `fetch` and swallowed (`.then(set, () => {})`, `.catch(() => [])`, an `async` function that
 * returns `[]` from a `catch`). Question 1 starts from the state's own fields and cannot see them;
 * question 2 sees only the `fetch` form.</li>
 * <li>A NEW place inside a file that already has a row. The row says how THAT FILE treats a
 * failure, not that no place can be added to it: such a place is seen only if it has one of the three
 * shapes of question 2, and every other way of hiding it there is for the review that reads the
 * file.</li>
 * <li><b>One promise that is swallowed is a BOUNDARY BY DECISION and not a gap:</b> `data/places.ts`, the
 * codebook of towns, where `usePlaces` lets the failure of `/api/places` go on purpose. Decision of
 * 03.10.2026, in the words of the PDL's record of it and not the owner's: „Za mesta: NE; kad šifarnik mesta
 * ne stigne, polje ostaje obično polje za tekst koje i dalje prima ukucano mesto, pa član nije
 * zaglavljen." It is held by what the field DOES and not by a row here, because this file lists the places
 * that open a state and that one opens none. **Three cases look at it and they do not hold the same
 * things (measured by reading them, 06.11.2026):** `pages/member/racesUnreadable.test.tsx` is the one
 * that holds SILENCE, asking for no alert, no button to ask again, no list, and the town that is typed
 * taken. `pages/member/proposeTeam.test.tsx` holds no list and the town typed taken on the proposal of a
 * team, and `forms/PlaceField.test.tsx` holds no list on the field alone; neither asks whether anything is
 * said. A sentence or a button added to the field would therefore be seen by the first and by neither of
 * the other two.</li>
 * <li>Whether a reason in a row is TRUE. The guard holds that there is one. A reason that is not
 * from a recorded decision says so in its first words (MY REASONING), and one that is the file's own
 * comment says that.</li>
 * </ul>
 *
 * <p><b>Two kinds of row are not boundaries.</b> `open` is a place where what to do has not been
 * decided: it names whose decision it waits for, and it does not claim the place is right.
 * `says` is a place that tells the reader; a row may name the case that holds it, and where the
 * search for one found nothing the row says so.
 */

type Shape = 'dataOr' | 'condition' | 'fetch'

type Finding = { file: string; shape: Shape; call: string }

const emptyList = (node: ts.Node | undefined): boolean =>
  node !== undefined && ts.isArrayLiteralExpression(node) && node.elements.length === 0

const words = (node: ts.Node) => node.getText().replace(/\s+/g, ' ')

function enclosingFunction(node: ts.Node): ts.Node {
  let current: ts.Node = node

  while (current.parent !== undefined) {
    current = current.parent

    if (
      ts.isFunctionDeclaration(current) ||
      ts.isFunctionExpression(current) ||
      ts.isArrowFunction(current) ||
      ts.isMethodDeclaration(current)
    ) {
      return current
    }
  }

  return current
}

/** Every node under `scope`, `scope` included. */
function walk(scope: ts.Node, visit: (node: ts.Node) => void): void {
  visit(scope)
  ts.forEachChild(scope, (child) => {
    walk(child, visit)
  })
}

/** What `code` does that stands an empty list in for a failed read, one expression at a time. */
function findingsIn(file: string, code: string): Finding[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const found: Finding[] = []

  walk(source, (node) => {
    /* 1. dataOr(<state>, []) */
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'dataOr' &&
      emptyList(node.arguments[1])
    ) {
      found.push({ file, shape: 'dataOr', call: words(node) })
    }

    /* 2. <state>.status === 'ready' ? … : []   and its mirror, !== 'ready' ? [] : … */
    if (ts.isConditionalExpression(node) && ts.isBinaryExpression(node.condition)) {
      const { left, right, operatorToken } = node.condition
      const ready = operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken
      const unready = operatorToken.kind === ts.SyntaxKind.ExclamationEqualsEqualsToken
      const access = ts.isPropertyAccessExpression(left) ? left : undefined

      if (
        access !== undefined &&
        access.name.text === 'status' &&
        ts.isStringLiteralLike(right) &&
        right.text === 'ready' &&
        ((ready && emptyList(node.whenFalse)) || (unready && emptyList(node.whenTrue)))
      ) {
        found.push({ file, shape: 'condition', call: words(node) })
      }
    }

    /* 3. an async function that calls fetch and answers [] on some path of its own */
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isArrowFunction(node) ||
        ts.isMethodDeclaration(node)) &&
      ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Async
    ) {
      let fetches = false
      let answersEmpty = false

      walk(node, (inside) => {
        if (
          ts.isCallExpression(inside) &&
          ts.isIdentifier(inside.expression) &&
          inside.expression.text === 'fetch'
        ) {
          fetches = true
        }

        if (
          ts.isReturnStatement(inside) &&
          emptyList(inside.expression) &&
          enclosingFunction(inside) === node
        ) {
          answersEmpty = true
        }
      })

      if (fetches && answersEmpty) {
        found.push({ file, shape: 'fetch', call: node.getText().split('\n')[0] ?? '' })
      }
    }
  })

  return found
}

/**
 * Whether `code` hands a list to type against to a box: a `FormRenderer` element with a `suggests`
 * attribute, or the box itself, a `Suggesting` element with a `suggestions` attribute.
 *
 * <p>Asked of the syntax tree and by the names the two are drawn under, which are the only names they
 * have (each is imported by name everywhere). The second shape since R3b of the results flows, whose
 * panel hands the list of races straight to the box and not through a form: read for the first shape
 * alone, a second list to type against arrived and nothing asked what it says when it cannot be read.
 * The renderer is where every `suggests` meets the box, so it is a home and not a place that hands one
 * (`LIST_HOMES` below).
 */
function handsAListToAForm(file: string, code: string): boolean {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  let handed = false
  const carries = (node: ts.JsxOpeningLikeElement, attribute: string): boolean =>
    node.attributes.properties.some((one) => ts.isJsxAttribute(one) && one.name.getText() === attribute)

  walk(source, (node) => {
    if (
      ts.isJsxOpeningLikeElement(node) &&
      ((node.tagName.getText() === 'FormRenderer' && carries(node, 'suggests')) ||
        (node.tagName.getText() === 'Suggesting' && carries(node, 'suggestions')))
    ) {
      handed = true
    }
  })

  return handed
}

/** Where a list handed to a form meets the box, which every such list passes through: the renderer. */
const LIST_HOMES = ['forms/FormRenderer.tsx']

/**
 * HOW EACH FILE THAT OPENS A READ THAT FAILED TREATS ONE, and why.
 *
 * <p>The files are the compiler's (`openingsIn` below), the reasons are the only part that could
 * not be derived, so they are written here and held to the floor in both directions. A row is one
 * of four things: `says` (the reader is told, and the row names the sentence or the case),
 * `hands on` (the failure goes on, as a state, to somebody who says it), `boundary` (a decision to
 * say nothing, with its reason) and `open` (nobody has decided; it names who must).
 *
 * <p>`calls` names the places in that file that question 2 finds and the row excuses, each by its
 * shape and its words. They are held in the other direction too: the last case below fails on the
 * day one of them stops being found, so a row cannot outlive the code it excuses.
 *
 * <p><b>Every reason that is not from a recorded decision says what it is from</b> in its first
 * words: `MY REASONING` where nothing was written down, `THE FILE'S OWN` where it is that file's own
 * comment, which is a reason somebody wrote and not one the owner took.
 */
type How = 'says' | 'hands on' | 'boundary' | 'open'

const OPENING: { file: string; how: How; why: string; calls?: { shape: Shape; call: string }[] }[] = [
  {
    file: 'app/AccountMenu.tsx',
    how: 'boundary',
    why: 'MY REASONING: a NAME in the header and not a list. A read that failed (or a number the list does not hold) leaves the member number where the name would be, which is also what a member with no row gets.',
  },
  {
    file: 'app/MessagesMenu.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `app/messagesUnreadable.test.tsx`: the panel says „Poruke se ne mogu ucitati" inside itself, with the button that asks again. The unread count in the name of the envelope still counts a failed read as nought: a low finding of the review of PR 469, recorded in PENDING and not fixed here.',
    calls: [{ shape: 'dataOr', call: 'dataOr(inbox, [])' }],
  },
  {
    file: 'roles/RoleSwitch.tsx',
    how: 'boundary',
    why: 'THE DEVELOPMENT SWITCH of roles, drawn only where the development controls are on (`dev/tools.ts`) and never in production: a list of moderators to be somebody else with, for whoever is building the portal.',
    calls: [{ shape: 'dataOr', call: 'dataOr(useModerators(), [])' }],
  },
  {
    file: 'forms/Suggesting.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `forms/suggestingUnreadable.test.tsx`: it is handed a read that failed as the way a field\'s list failed to come (`UnreadableList`, the field\'s `suggests`), says so under the box through `Unreadable`, and reads `reading` and `readAgain` off it to draw the asking and to ask again. It never turns the failure into an empty list: the rows of a list that failed are empty because the caller has none, and the sentence is what says why.',
  },
  {
    file: 'pages/EarlierVersions.tsx',
    how: 'says',
    why: 'The list of the versions and the text of one are each a read of their own, and a failure of either says „se ne može učitati" with the button that asks again, through `Resource` (held by `pages/earlierVersions.test.tsx`). The written pages are asked only for the NAME of the page in the heading: where they failed, the heading is „Ranije verzije" without it.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(usePages(), [])' },
    ],
  },
  {
    file: 'pages/WhenItChanges.tsx',
    how: 'boundary',
    why: 'MY REASONING, held by `pages/earlierVersions.test.tsx`: the day a page last changed and the sentence about a text still to come stand beside a text a visitor came for, and that text neither waits for them nor goes away with them. A page whose days cannot be read is the page as it was until 23.12.2026; a list of versions that cannot be read leaves the sentence about the next one without its link.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(usePageDays(), [])' },
      { shape: 'dataOr', call: 'dataOr(history, [])' },
    ],
  },
  {
    file: 'pages/admin/AdminPages.tsx',
    how: 'says',
    why: 'A failure of the list of the pages is said in place of the table through `Resource`, with the button that asks again (held by `pages/admin/adminPages.test.tsx`). The first read alone is drawn by the screen itself, as the empty table.',
  },
  {
    file: 'pages/admin/PagePublish.tsx',
    how: 'boundary',
    why: 'MY REASONING: whether the rulebook would be changed while its season runs is asked before anything is sent, so that the note can be asked for at once. Where that read failed nothing is claimed, and the server asks for the note itself (`theRulebookNeedsAReason`), which the window says in the same words (held by `pages/admin/pagePublish.test.tsx`).',
  },
  {
    file: 'pages/admin/PageVersions.tsx',
    how: 'says',
    why: 'A failure of the list, of one version or of the two that are compared is said inside its window through `Resource` (held by `pages/admin/adminPages.test.tsx`).',
  },
  {
    file: 'pages/admin/PageWork.tsx',
    how: 'says',
    why: 'A failure of the draft is said inside the window through `Resource`, and nothing can be written until it is read; a failure of the version it is based on is said where the differences would stand (held by `pages/admin/pageWork.test.tsx`).',
  },
  {
    file: 'pages/admin/AdminPricing.tsx',
    how: 'says',
    why: 'A failure of the price list is said in place of the two tables through `Resource`, with the button that asks again; the amounts alone stand under it where their own route answered, and where it did not the one sentence over them says it (held by `pages/admin/adminPricing.test.tsx`). The first read alone is drawn by the screen itself, as the empty table.',
  },
  {
    file: 'pages/admin/AdminVisits.tsx',
    how: 'says',
    why: 'A failure of the visits is said in place of the numbers through `Resource`, with the button that asks again (held by `pages/admin/adminVisits.test.tsx`). The state is looked into only to keep the period before on the screen while the next one is read.',
  },
  {
    file: 'pages/admin/PriceWindow.tsx',
    how: 'says',
    why: 'A failure to count whom a change touches is said inside the window, with what it means for a save and the button that asks again, and nothing is sent until it is counted (held by `pages/admin/priceWindow.test.tsx`).',
  },
  {
    file: 'pages/member/GoogleCalendar.tsx',
    how: 'says',
    why: 'The first read of the calendar on his Google account is said through `Resource`, with the button that asks again (held by `pages/member/googleCalendarScreen.test.tsx`, „a read that failed is said, and can be asked again"); the box looks into the state itself only not to be drawn while it is read and where the server cannot offer it.',
  },
  {
    file: 'pages/member/Settings.tsx',
    how: 'boundary',
    why: 'MY REASONING, held by `pages/member/googleCalendarScreen.test.tsx` („is brought to it again when the boxes above it arrive"): the state of the list is looked into only to know that the box of the privacy is drawn or is said to have failed, so whoever is brought to the Google calendar is not left under it. The failed read itself is said by `Resource` in that box.',
  },
  {
    file: 'pages/AskingThisTeam.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/teamJoinOnTheServer.test.tsx` („says so when what he waits on cannot be read, and asks again" and „lets go and says so when the list read after the press cannot be read"): what a member waits on, read off `/api/me/applications` for „Prijavi se u tim" and „Povuci prijavu" on a team\'s page, says `data.error` under the row of controls through `Unreadable`, with the button that asks again, and draws neither button over it, because with nothing known the first could send a second application and the second has no key to send (decision of 02.10.2026, PENDING stavka 368). While it is read, nothing, which is `useTeamQueue.ts`\'s answer to the same question. Written 10.10.2026 with T5.',
  },
  {
    file: 'pages/member/PhoneCalendar.tsx',
    how: 'boundary',
    why: 'MY REASONING, held by `pages/member/phoneCalendarScreen.test.tsx` („the name the calendar has in the phone"): the language of his mail only picks which of two names one sentence of the Android steps quotes. Where it is not read, the name of the language of the page stands in; nothing is drawn as empty and nothing is claimed about him. The calendar itself, when it cannot be read, is said through `Resource` and `Unreadable`.',
  },
  {
    file: 'pages/member/LapsedCalendar.tsx',
    how: 'boundary',
    why: 'MY REASONING, held by `pages/member/phoneCalendarScreen.test.tsx` („the sentence on Moja članarina"): one sentence about the calendar in his phone, on a page about his fee. Where that read failed nothing is claimed, and the page itself is what it was; the screen of the calendar says a failed read in its own place, with the button that asks again.',
  },
  {
    file: 'pages/Leagues.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/resourceScope.test.tsx`: two cells of a row (the days that count and the number placed) say „nepoznato" when the file failed and nothing while it is on its way, three states and not two. Numbers and not lists.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(racesState, [])' },
      { shape: 'dataOr', call: 'dataOr(eventsState, [])' },
      { shape: 'dataOr', call: 'dataOr(resultsState, [])' },
      { shape: 'dataOr', call: 'dataOr(competitorsState, [])' },
    ],
  },
  {
    file: 'pages/admin/AdminLeagues.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/admin/leagueRaceModeration.test.tsx`: the cell that counts days says „nepoznato" for a file that failed and nothing for one on its way. A number and not a list.',
  },
  {
    file: 'pages/admin/EventForm.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/adminEventKind.test.tsx`: the sheet that asks before an event is saved in a way that takes its races away says the number of results is not known for a file that failed and for one on its way, the sentence the sheet over a deletion already says (owner, 28.09.2026 and 07.11.2026); it neither waits for the file nor refuses the save, which until 07.11.2026 it did (`admin.waitingForResults`, `admin.resultsFailed`).',
  },
  {
    file: 'pages/admin/Roster.tsx',
    how: 'says',
    why: 'The list of the screen „Takmičari” is read through `Resource`, which says a failed read with the button that asks again. The frozen seasons follow the decision of 24.11.2026 (owner, PDL: „Kad ekran ne uspe da pročita koje su sezone zamrznute, ispod spiska sezona piše rečenica."): where `/api/frozen-seasons` failed, the window „Sve sezone” says `admin.pastSeasonsCannotBeChanged` under its list and every box but the season on sale is switched off, and so is the box of a past season in the table, held by `pages/admin/rosterScreen.test.tsx`. The empty list of them below is only what decides which boxes act while the read is on its way. The queue of the profiles is read here only for „Odobri sve” (22.12.2026), and where it failed `rosterScreen.profilesNotRead` stands over the list with the button that asks again (`Unreadable`), and the list and every number stay, as a part that failed does on „Događaji” (`eventTable.partNotRead`); held by `pages/admin/groupReviewOfCompetitors.test.tsx` („says over the list that the queue did not come”). The marks of the notes of the administration (27.12.2026) are read beside the list: where that read failed nobody carries a mark and the word of the act says no number, so nothing says that there are none, and the window reads the notes themselves and says its own failure; held by `pages/admin/rosterNotesScreen.test.tsx`.',
    calls: [
      {
        shape: 'condition',
        call: "notesRead.status === 'ready' ? notesRead.data.competitors.map((one) => [one.competitorId, one.notes]) : []",
      },
      { shape: 'dataOr', call: 'dataOr(frozenRead, [])' },
      { shape: 'dataOr', call: 'dataOr(profiles, [])' },
    ],
  },
  {
    file: 'pages/admin/RosterOnThePage.tsx',
    how: 'says',
    why: 'The page of a competitor draws the row of the screen „Takmičari” through the same parts and windows (phase 5c), so it says a failed read the way `Roster.tsx` does: the list through `Resource`, with the button that asks again, and the frozen seasons by the decision of 24.11.2026 (owner, PDL: „Kad ekran ne uspe da pročita koje su sezone zamrznute, ispod spiska sezona piše rečenica."): where `/api/frozen-seasons` failed, the window „Sve sezone” opened from the page says `admin.pastSeasonsCannotBeChanged` under its list, held by `pages/admin/rosterOnThePage.test.tsx`. The empty list below is only what decides which boxes act while the read is on its way.',
    calls: [{ shape: 'dataOr', call: 'dataOr(frozenRead, [])' }],
  },
  {
    file: 'pages/admin/EventTable.tsx',
    how: 'says',
    why: 'The plan of 20.12.2026, „Stanja ekrana”: „Greška pri učitavanju: Rečenica šta nije uspelo i dugme „Ponovi”; pretraga, izbor i mesto u spisku ostaju”. The events and the races are waited for, and a failure of either says `eventTable.notRead` with `eventTable.again` in place of the table; a failure of the results, the comments or the members says `eventTable.partNotRead` with the same button over the table, which stays, and the count of a row says `eventTable.notCounted` and not nought. The empty list of members and the missing comments below are only what the row draws while that sentence stands, held by `pages/admin/eventTableScreen.test.tsx`.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(runners, [])' },
    ],
  },
  {
    file: 'pages/admin/eventTableList.ts',
    how: 'hands on',
    why: 'MY REASONING: `everyResult` answers nothing (and never an empty list) while either list of results is on its way or failed, and `EventTable.tsx`, which has its row, says the failure with `eventTable.partNotRead` and writes `eventTable.notCounted` in place of a count.',
  },
  {
    file: 'pages/admin/AdminSponsors.tsx',
    how: 'says',
    why: 'The plan of 21.12.2026, „Stanja ekrana”: „Učitavanje: Zaglavlje tabele i tri sive trake visine reda” and „Greška pri učitavanju: Tabela se ne crta; stoji rečenica da portal nije mogao da učita sponzore i dugme „Pokušaj ponovo””. The screen reads the status of the list only to draw the empty table while the first read is on its way; every read after it, and a failure of any, is `Resource`\'s, which says `data.error` with the button that asks again and draws no switch over a list that did not come. Held by `pages/admin/adminSponsors.test.tsx` („offers to ask again and nothing over the list that did not come”).',
  },
  {
    file: 'pages/admin/TeamTable.tsx',
    how: 'says',
    why: 'The three lists of the screen „Timovi” (the teams, the competitors and the waiting items of the queue of teams) are read through `Resource`, which says a failed read with the button that asks again; the rows and the numbers are drawn only when all three are there (`combineResources`), so no nought is drawn that is not one (the plan of 20.12.2026, „Učitavanje: … brojevi … se ne pišu dok nisu poznati”). Held by `pages/admin/teamTableScreen.test.tsx` for the drawn screen; the failure itself is `Resource`\'s own case.',
  },
  {
    file: 'pages/admin/useRosterCount.ts',
    how: 'boundary',
    why: 'MY REASONING, the shape `useQueueCounts.ts` has: a COUNT beside „Takmičari” in the strip and inside the header\'s total, not a list. A count that waited for the file would hold up the strip and the header; while the file is on its way or failed the count is nought and no number is drawn beside the item, and the screen itself says a failed read when it is opened (`Roster.tsx`, through `Resource`).',
  },
  {
    file: 'pages/admin/useTeamTableCount.ts',
    how: 'boundary',
    why: 'MY REASONING, the shape `useRosterCount.ts` and `useQueueCounts.ts` have (the plan of 20.12.2026, phase 2, „Broj uz „Timovi” bez nule”): a COUNT beside „Timovi” in the strip, not a list. A count that waited for the two files would hold up the strip, but it does not hold up anything: while either of the two is on its way or failed (`combinePair`) it answers `undefined` and no number is drawn beside the item (owner, 19.12.2026: „broj se pokazuje samo od 1 naviše”; the plan: „brojevi uz prikaze i u navigaciji se ne pišu dok nisu poznati”), and the screen itself says a failed read when it is opened (`TeamTable.tsx`, through `Resource`). Counted over one answer and an empty list for the other, every edit and logo would be a row of its own and the strip would say four where the screen says three (PR 944, review V1); held by `pages/admin/teamTableNavigation.test.tsx` ("while the teams are on their way").',
  },
  {
    file: 'pages/admin/useEventTableCount.ts',
    how: 'boundary',
    why: 'MY REASONING, the shape `useTeamTableCount.ts` has (the plan of 20.12.2026, „Faza 2: radna lista. … broj uz „Događaji” bez nule”): a COUNT beside „Događaji” in the strip, not a list. While any of the three answers (the events, the races, what waits) is on its way or failed it answers `undefined` and no number is drawn beside the item (the plan: „brojevi uz prikaze i u navigaciji se ne pišu dok nisu poznati”), and the screen itself says a failed read when it is opened (`EventTable.tsx`). Held by `pages/admin/eventTableWork.test.tsx` ("is not written until the events and the races have arrived").',
  },
  {
    file: 'pages/admin/waitingWork.ts',
    how: 'boundary',
    why: 'It opens a read only to work its answer out and hands the state on as it came, failure included (`worked`), so there is nothing for it to say: the number of the navigation and the block „Čeka tvoju odluku” of the panel each say it, or keep silent, by their own row here.',
  },
  {
    file: 'pages/admin/panel/WaitingBlock.tsx',
    how: 'says',
    why: 'The plan of the panel (PDL, 27.12.2026, „Početni panel administracije se pravi po nacrtu”): every block stands on its own, and one whose answer did not come says so in its own place while the others work. Here each of the three columns is drawn through `Resource`; the sum beside the heading is written only when all three are known. Held by `pages/admin/panel/panel.test.tsx` („says it in the column whose answer did not come”).',
  },
  {
    file: 'pages/admin/panel/SeasonBlock.tsx',
    how: 'says',
    why: 'The plan of the panel (PDL, 27.12.2026, „Početni panel administracije se pravi po nacrtu”): every block stands on its own, and one whose answer did not come says so in its own place while the others work. The block reads the status only for the season in its heading; what is under it is drawn through `Resource`. Held by `pages/admin/panel/panel.test.tsx` („says it in the block of the season”).',
  },
  {
    file: 'pages/admin/PendingQueue.tsx',
    how: 'boundary',
    why: 'THE FILE\'S OWN: the queue of teams is drawn only in the window of one item over the screen „Timovi” since phase 3 of it (21.12.2026), and that screen draws nothing until the list of members has arrived (`combineResources`, held by `pages/member/proposeTeam.test.tsx`, „the queue of teams without the members”): a window never stands over a list that failed or is on its way, so this read has no state to say of its own. Until then the file said `verification.membersFailed` and refused the decision while the list failed; the sentence is gone with the state that could not be reached (the coverage threshold named it). MY REASONING for the second place, `state.status === \'ready\' ? state.data[0] : []`: it draws no list, it only names the cards whose change under the hand is watched (`useTheQuiet`), and a failed read has no card to watch; the failure of that same `state` is said on the screen by the `<Resource state={state}>` the queue is drawn through.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(membersState, [])' },
      { shape: 'condition', call: "state.status === 'ready' ? state.data[0] : []" },
    ],
  },
  {
    file: 'pages/admin/useQueueCounts.ts',
    how: 'says',
    why: 'THE FILE\'S OWN: read here for the strip beside administration and for the way into it since 28.11.2026 (PDL P21, O1 and O10), and said by the strip (`pages/admin/SectionNav.tsx`): the alarm says `verification.shortCount` when the file of queues failed, and every queue it feeds counts as nought. The file records that a file still on its way raises nothing. HELD since 06.11.2026 by `pages/admin/resultsQueue.test.tsx` ("says the list could not be read rather than passing for an empty one"), which asks the navigation of the section for the alarm when the file of queues fails.',
    calls: [{ shape: 'dataOr', call: 'dataOr(items, [])' }],
  },
  {
    file: 'pages/home/sponsorsOrNobody.ts',
    how: 'boundary',
    why: 'MY REASONING, not the owner\'s sentence, and held by `pages/homeSponsored.test.tsx` („when the sponsors cannot be read") and `pages/home/sponsorsOrNobody.test.ts`: the sponsors of the front page are not a list a reader came for but two boxes the owner said are not drawn when there is nobody („kad nijedan sponzor nije u rotaciji, boksa nema i kalendar ide do dna, kao danas", plan approved 24.11.2026). A read of them that failed is the page of a league with no sponsor, which is the page it was until 24.11.2026, and never a failure of the whole front page: read through the same `Resource` as the boards, it would have drawn „cannot be read" over the boards, the figures, the calendar and the calculator. Nothing is said about a box that is not on the screen, and the next visit asks again.',
  },
  {
    file: 'pages/admin/pending.ts',
    how: 'hands on',
    why: 'MY REASONING: `usePending` maps a state that is ready and gives every other state back as it is, with its way to ask again, to the two screens that read it and say it (`PendingQueue.tsx`, `SectionNav.tsx`).',
  },
  {
    file: 'data/unscoredResults.ts',
    how: 'hands on',
    why: 'MY REASONING, and held by `pages/admin/unscoredEvents.test.tsx` and `pages/adminEventKind.test.tsx` (the number a save takes waits for both lists): `useEveryResult` joins the scored and the unscored results only once both are ready, and hands any other state of the pair on as it is (`combinePair`), the failure with its way to ask again, to the screens that read it and say it (`EventForm.tsx`, `EventDetail.tsx`, `EnterResults.tsx`, `RateEvent.tsx`). Never an empty list for a list that failed.',
  },
  {
    file: 'data/useFrozenTables.ts',
    how: 'hands on',
    why: 'MY REASONING, and held by `pages/frozenScreensMore.test.tsx` („wait for the list of frozen seasons, and say where it cannot be read"): `useEveryFrozenTable` reads the status of the list of frozen seasons only to wait for it, and hands a list that failed on as it is, with its way to ask again, to the page of trophies, whose `Resource` says `data.error`. A snapshot that cannot be read is a failed state of its own (`useHeldRead`), never an empty list.',
  },
  {
    file: 'pages/event/EventComments.tsx',
    how: 'boundary',
    why: 'THE FILE\'S OWN, and held by `pages/event/eventWaiting.test.tsx`: for an event still to be run the part is drawn by nothing at all, and an alert about a part nobody was going to be shown is worse than the silence. An event that has been run goes through `<Resource>` and says it.',
  },
  {
    file: 'pages/event/AfterTheRace.tsx',
    how: 'says',
    why: 'MY REASONING, and held by `pages/event/eventWaiting.test.tsx` and `pages/event/afterTheRace.test.tsx`: the boxes and the table under them are drawn from one read, and it is the page that says it, where the boxes will stand, through `<Resource>` (`UnderTheHead`, `pages/EventDetail.tsx`); the table is silent until it is there, or one failure would be two alerts. The other runnings are read beside it (`settled`): where they failed the page stands, and the place of the two boxes they are drawn in says so with its way to ask again (`EarlierRunnings.tsx`, `PastUnreadable`). So are the courses with their maps, and without them there is one box fewer (`route/routes.ts`). The empty list handed on in that case is the runnings beside this one, of which nothing is then said.',
  },
  {
    file: 'pages/event/EarlierRunnings.tsx',
    how: 'says',
    why: 'MY REASONING, and held by `pages/event/afterTheRace.test.tsx`: before the race a failure of the runnings themselves is said in the place of the two boxes, once, with its way to ask again. The list of members is another matter: it gives a face and a link and is read by the page beside it, so while it is not there the two boxes are not drawn. Who is going is read by the lanes above (`WhoIsGoing`), which say it for the whole page; until it is known the two boxes have no column for the running to come, and never one that says nobody is going.',
    calls: [{ shape: 'condition', call: "going?.state.status === 'ready' ? going.state.data[0] : []" }],
  },
  {
    file: 'pages/event/RunTools.tsx',
    how: 'boundary',
    why: 'MY REASONING, on the owner\'s rule of 11.10.2026 („Pred moderatorom je najviše jedna ispravka po rezultatu"), and held by `pages/event/afterTheRace.test.tsx`: the reports a member has sent are read for one question, whether a correction of this very run already waits. Until that is known, or where it could not be read, there is no pencil: an offer the server might refuse is not made. The run itself and its x stand.',
  },
  {
    file: 'pages/event/NextDates.tsx',
    how: 'boundary',
    why: 'MY REASONING: „Sledeći termini” is another way of saying what the calendar says, on a page that is drawn only once the same list of events has been read, so there is no reader who meets the failure here first. While the list is asked for again nothing is drawn, and never a box with no dates in it. Held by `pages/event/nextDates.test.tsx`.',
  },
  {
    file: 'pages/event/PlanCard.tsx',
    how: 'boundary',
    why: 'MY REASONING: the list of members is read here for one circle and for nothing else, the reader\'s own face on the slider of „Koliko bodova očekuješ?”. While it is on its way, where it failed, and for somebody the portal does not know the circle is a person with no face; what the box is for, the time and the points, needs no read at all. Not a list. Held by `pages/event/racesAhead.test.tsx`.',
  },
  {
    file: 'pages/event/route/routes.ts',
    how: 'boundary',
    why: 'MY REASONING, and held by `pages/event/route/route.test.tsx`: the courses with their maps are an addition to what is entered for a race. Where they could not be read the box „Staza” is the one it was before there were any, told by the length and the climb of the race, and nothing says that a race has no map. While they are on their way the box keeps its place and is not shown, since its size depends on them.',
  },
  {
    file: 'pages/event/RacesAhead.tsx',
    how: 'boundary',
    why: 'MY REASONING: the earlier runnings and the list of members are read here for the pale circles over the line of „Koliko bodova očekuješ?” and for where the two boxes open. The course, its climb, the time and the points need neither, so where one of them is on its way or failed the boxes stand without the circles and without the sentence about them, and nothing says that nobody ran it. The results are read for where the circle of a signed in member opens: while they are on their way his two boxes keep their place and are not shown, and where they could not be read the plan is that of somebody with no run, a line and a circle he moves himself, and nothing says that he has none. Held by `pages/event/earlierRunners.test.tsx` and `pages/event/hisPlan.test.tsx`.',
    calls: [
      { shape: 'dataOr', call: 'dataOr(useEditions(event.slug), [])' },
      { shape: 'dataOr', call: 'dataOr(useCompetitors(), [])' },
      { shape: 'dataOr', call: 'dataOr(results, [])' },
    ],
  },
  {
    file: 'pages/event/OverallMark.tsx',
    how: 'boundary',
    why: 'THE FILE\'S OWN: a single figure in the head of the page, silent because a box that resolves into nothing moves the name of the race under the reader\'s eye, and an alert about a mark is noise about a figure nobody asked for. Not a list.',
  },
  {
    file: 'pages/EventDetail.tsx',
    how: 'open',
    calls: [
      { shape: 'condition', call: "races.status === 'ready' ? races.data : []" },
      { shape: 'condition', call: "results.status === 'ready' ? results.data : []" },
    ],
    why: 'MY REASONING for the two empty lists, the second of which is handed only to buttons that are neither seen nor pressed, while the results are on their way: the days of the event are read off its races, and until they are in, or where they could not be read, the event is dated by its own day, which it carries itself; `StartLanes.tsx` says the failure through `Resource`. OPEN: PENDING stavka 372, a separate PR (D). The block of actions is shown only when the races AND the results are both ready, and keeps its place unseen while they are on their way, so a failed read of either takes the buttons away without a word. (The part for the results is silent for an event still to be run for the reason `pages/event/EventComments.tsx` gives, held by `pages/event/eventWaiting.test.tsx`.)',
  },
  {
    file: 'pages/member/MyRacingPairs.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/pairInviteOnTheServer.test.tsx` („say so when they cannot be read, and the pairs stay drawn"): the questions still standing, read off `/api/me/applications`, say `data.error` under the pairs through `Unreadable`, with the button that asks again (decision of 02.10.2026, PENDING stavka 368), and the pairs above them, which are this panel\'s own read, stay drawn. While it is read, nothing. Written 10.10.2026 with P2 as `pages/profile/RacingPairLine.tsx`, and moved to „Moja članarina" on 18.10.2026 (PDL P11). MY REASONING for the call below: the empty list is what the panel counts to decide whether it is drawn at all, and a read that failed is asked for by name before that count is read (`waiting.status !== \'error\'`), so a failure draws the panel and says so rather than reading as „no questions".',
    calls: [
      {
        shape: 'condition',
        call: "waiting.status === 'ready' ? waiting.data.pairInvites.flatMap(({ id, memberNumber, sentByMe }) => memberNumber === null ? [] : [{ id, other: memberNumber, sentByMe }], ) : []",
      },
    ],
  },
  {
    file: 'pages/member/MyBalanceLine.tsx',
    how: 'boundary',
    why: 'MY REASONING, not a recorded decision: a NUMBER under a heading and not a list, so the decision of 02.10.2026 (a list that cannot be read says so) is not its question. A read that gave no balance draws no line, and above all not a nought, which is what the line said over a book of 600 on 22.10.2026; it is the box of `useMyCategory` beside it. It cannot tell a failure from the route\'s own 404 (an account with no member behind it), so a sentence with a button that asks again would be false for the second. What to say for a failure alone is the owner\'s, and is in PENDING.',
  },
  {
    file: 'pages/member/Membership.tsx',
    how: 'boundary',
    why: 'MY REASONING, and held by `pages/member/letMeIn.test.tsx` („keeps the page where the price list cannot be read again"): the SECOND reading of the price list, after a press of „Aktiviraj članstvo" was refused, and only where the first one arrived. The list that arrived stays and nothing says the second failed, because the sentence would take the place of the page, and with it the one that says nothing was taken off his balance; the amount beside the button is read apart from the list. Nothing empty is ever stood in, and a first reading that failed goes on to `Resource`, which says it.',
  },
  {
    file: 'pages/member/WhatHeSends.tsx',
    how: 'says',
    why: 'Decision of 25.10.2026 (owner, chosen as offered, PDL): when what he sends for the season on sale could not be read, the panel says „Iznos za uplatu nije stigao. Osveži stranicu i pokušaj ponovo." with the button that asks again, rather than an open renewal with no payment data under it. Held by `pages/member/whatHeSends.test.tsx`. MY REASONING, and a boundary: the route answers 404 both for an account that races for nobody and for a member freed of the season, and neither reaches this, because the panel mounts it only for a member the session says owes the season; a freeing that lands during the visit is the one way to meet the sentence for a 404.',
  },
  {
    file: 'pages/member/NewResult.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/member/racesUnreadable.test.tsx` (the screen) and `forms/suggestingUnreadable.test.tsx` (the form): when the races could not be read, the box for the race says so beside itself, with the button that asks again, and goes on taking the name typed into it (decision of 03.10.2026, PDL: the races yes, the towns no); and since 19.10.2026 (PDL P9, the event asked first) the box for the event says the same of the calendar and of the seasons open for a report (`offeringEvents`). When a read failed, the list handed to the form for that field is the failure (`suggests`), and not the empty rows held then. The road in with `?ispravka=` waits through `<Resource>`, which says it and offers to ask again. MY REASONING: the two roads that hold the name (`?ponovo=`, `?ispravka=`) say nothing about the list, because nothing is typed into a held box, and `behind` reads the same two files for hint fields of a record kept in the browser and draws nothing from them, so a failure there is not a list that looks empty.',
    calls: [
      { shape: 'condition', call: "results.status === 'ready' ? results.data : []" },
      /* And the unscored ones beside them, for the same one question, which counted result the address names
         (`?ispravka=`, PDL 14.11.2026): that road waits for both lists through `<Resource>` (`waitFor`), so
         neither is read as empty while it failed. */
      { shape: 'condition', call: "unscored.status === 'ready' ? unscored.data : []" },
    ],
  },
  {
    file: 'pages/member/reportingOpen.ts',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/member/newResult.test.tsx` („says the seasons cannot be read, with a way to ask again, and draws no form"): `useAReportIsOpen` draws the links into the form only once `/api/me` answered and named a season, so while the read is on its way or failed it draws no link, which is not a list that looks empty. The screen the links lead to (`WhileAReportIsOpen`, through `Resource`) says the failure, with the button that asks again, and never draws the form. MY REASONING: the links say nothing themselves, because a link that is absent is not a claim, and the one place that says it is the form\'s own.',
  },
  {
    file: 'pages/event/GoingToEvent.tsx',
    how: 'hands on',
    why: 'MY REASONING: `WhoIsGoing` hands the state of the pair on as it is, the failure with its way to ask again, to the lanes of the event, which stand all the same and say it once for all of them through `Resource` (`StartLanes.tsx`).',
  },
  {
    file: 'pages/calendar/MembersGoing.tsx',
    how: 'boundary',
    why: 'MY REASONING: a COUNT laid over a tile of the calendar and not a list (owner, 28.11.2026, PDL P6: „Na kalendaru hoću da se pre tačaka ispisuje sitnim brojem koliko BTL članova se prijavilo"). While `/api/attendance` or `/api/races` is read, or where either failed, every tile is drawn as every other reader sees it, with no number; the calendar itself says its own failure of `/api/races` through `Resource` on the screen. Held by `pages/calendar/membersGoing.test.tsx` for what it draws when the read lands; nothing there holds the failure, and a sentence or a button on a tile for a number nobody asked to be told about is a question for the owner, not a gap this file decides.',
  },
  {
    file: 'pages/profile/PlannedRaces.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/profile/plannedRaces.test.tsx` („says so when who is going cannot be read, with a way to ask again, and draws no planned row"): the planned races at the head of the results of a profile (owner, 28.11.2026, PDL P6) are read off `/api/attendance`, `/api/races` and `/api/events`; a failure says `profile.plannedUnreadable` above the table through `Unreadable` with the button that asks again, and is never drawn as a member who plans nothing. While it is read the results stand alone and the planned rows arrive when it lands, because the profile is not held back for the one part of it that is an addition.',
  },
  {
    file: 'pages/profile/Progress.tsx',
    how: 'says',
    why: 'Held by `pages/profile/progress.test.tsx` („says so when the places and the records cannot be read, asks again, and draws the bars all the same"): the standing and the records of a profile (owner, 25.12.2026) are read off `/api/competitors/{number}/standing`; a failure says `profile.progress.unreadable` in one card in their place, through `Unreadable` with the button that asks again. The bars beside it are worked out from his own runs, which the page has.',
  },
  {
    file: 'pages/profile/raceMap/RaceMap.tsx',
    how: 'says',
    why: 'Held by `pages/profile/raceMap/raceMap.test.tsx` („says so when the map cannot be read, and draws it once it can"): where a member ran is read off `/api/competitors/{number}/map` (owner, 28.12.2026); a failure says `profile.map.unreadable` in the card of the map, through `Unreadable` with the button that asks again, and the rest of the profile stands. The other read it opens, the races he is going to, is said by the table of the planned races on the same page (`PlannedRaces.tsx`), and the map is drawn without them.',
  },
  {
    file: 'pages/CompetitorProfile.tsx',
    how: 'boundary',
    why: 'MY REASONING: the mark „lični rekord” beside a run says what the card of the records says, and that card says the failure (`pages/profile/Progress.tsx`, the row above), so a run without the mark beside it is not a claim that there is no record.',
  },
  {
    file: 'pages/profile/InviteToPair.tsx',
    how: 'says',
    why: 'THE FILE\'S OWN, and held by `pages/pairInviteOnTheServer.test.tsx` („says so when what the reader waits on cannot be read, offers no button over it, and asks again"): what the reader waits on, read off `/api/me/applications` for „Pozovi u trkački par" on somebody else\'s profile, says `data.error` where the button would stand, through `Unreadable` with the button that asks again, and draws no button over it, because the button is a claim that no question stands between the two (decision of 02.10.2026, PENDING stavka 368). While it is read, nothing, which is `profile/InviteToTeam.tsx`\'s answer directly above it. Written 10.10.2026 with P2.',
  },
  {
    file: 'pages/profile/Passport.tsx',
    how: 'boundary',
    why: 'MY REASONING, 26.12.2026: the button of the running passport is drawn once he is known to have a run, so a read of his runs that failed is a button that is not there. „Rezultati” says that very failure itself (it draws the same two reads), and on „Priznanja” the button is an addition beside a page that has been read, whose absence claims nothing about him.',
  },
]

/**
 * THE TWO FILES THAT ARE THE HOMES OF THE STATE AND NOT PLACES THAT OPEN IT: `useResource` defines it,
 * builds it and hands it on, and `Resource` is the component that says a failure of it. Every other
 * place is a row above. Held in the other direction too, because a home that stopped opening the
 * state would be an exemption for nothing.
 */
const HOMES = ['data/useResource.ts', 'components/Resource.tsx']

/** The module the state is defined in, and the types in it that ARE the state. */
const THE_STATE_IS_DEFINED_IN = 'data/useResource.ts'
const THE_STATE = ['ResourceState', 'FailedRead']

/** The two functions that are given a state and look at whether it failed. `combine…` hand it on
 *  and are not places that open it. */
const LOOK_AT_THE_FAILURE = ['dataOr', 'failed']

type Opening = { file: string; how: string; text: string }

/**
 * Every place under `root` that opens a `ResourceState`, asked of the type checker and of nothing
 * written by hand.
 *
 * <p><b>The question is about the TYPE of the thing being opened, never about its name or its
 * shape</b>, which is the whole difference from the three detectors above: a state called `s`, `a`,
 * `inbox` or `state`, narrowed or not, read in a condition, a `switch`, an early return or a
 * destructuring, has the same type. The type is recognised by where its declaration stands: inside
 * the aliases of `data/useResource.ts` that define the state. That is also why `submission.status`
 * is not one: its `status` is declared somewhere else.
 *
 * @param wanted whether a file under `root` is production, by its place under it
 */
function openingsIn(program: ts.Program, root: string, wanted: (place: string) => boolean): Opening[] {
  const checker = program.getTypeChecker()
  const placeOf = (fileName: string) => relative(root, fileName).split(sep).join('/')

  const insideTheState = (declaration: ts.Node): boolean => {
    for (let node: ts.Node | undefined = declaration; node !== undefined; node = node.parent) {
      if (
        ts.isTypeAliasDeclaration(node) &&
        THE_STATE.includes(node.name.text) &&
        placeOf(node.getSourceFile().fileName) === THE_STATE_IS_DEFINED_IN
      ) {
        return true
      }
    }

    return false
  }

  const declaredInside = (symbol: ts.Symbol | undefined): boolean =>
    symbol?.declarations?.some(insideTheState) ?? false

  const isAState = (type: ts.Type): boolean =>
    declaredInside(type.aliasSymbol) ||
    declaredInside(type.symbol) ||
    (type.isUnion() && type.types.some(isAState))

  const found: Opening[] = []

  for (const file of program.getSourceFiles()) {
    const place = placeOf(file.fileName)

    if (!wanted(place)) {
      continue
    }

    const note = (how: string, node: ts.Node) => {
      found.push({ file: place, how, text: words(node).slice(0, 80) })
    }

    walk(file, (node) => {
      if (
        (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
        isAState(checker.getTypeAtLocation(node.expression))
      ) {
        note('a field is read', node)
      }

      if (ts.isObjectBindingPattern(node) && isAState(checker.getTypeAtLocation(node))) {
        note('it is taken apart', node)
      }

      if (
        ts.isBinaryExpression(node) &&
        node.operatorToken.kind === ts.SyntaxKind.InKeyword &&
        isAState(checker.getTypeAtLocation(node.right))
      ) {
        note('it is tested with in', node)
      }

      if (
        (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) &&
        isAState(checker.getTypeAtLocation(node.expression))
      ) {
        note('it is spread', node)
      }

      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
        const symbol = checker.getSymbolAtLocation(node.expression)
        const target =
          symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(symbol)
            : symbol

        if (
          target !== undefined &&
          LOOK_AT_THE_FAILURE.includes(target.name) &&
          (target.declarations ?? []).some(
            (declaration) =>
              placeOf(declaration.getSourceFile().fileName) === THE_STATE_IS_DEFINED_IN,
          )
        ) {
          note('it is looked at by a function', node)
        }
      }
    })
  }

  return found
}

const SRC = join(process.cwd(), 'src')

const named = (path: string) => relative(SRC, path).split(sep).join('/')

/** A file of the portal itself and not of the compiler's libraries or of `node_modules`, by its place
 *  under `src`. It is NOT where production is told from tests: that is the roots the program is
 *  built from (`portal` below), and a rule written here too would be a second home for it that
 *  nothing could tell from its absence - taken out, every case stayed green, because a test file is
 *  never in the program unless production imports it.
 *
 *  <p>What this one is for is TIME, and that is measured and said rather than hidden: taken out,
 *  nothing fails and every scan walks the compiler's own libraries. A case that pretended to hold
 *  it would be measuring the clock. */
const underSrc = (place: string) => !place.startsWith('..')

let thePortal: ts.Program | undefined

/** The production sources of the portal as one program, built once because it takes seconds. The
 *  settings are the project's own, so a specifier is resolved the way the bundler resolves it.
 *
 *  <p><b>What is production is what `sources()` lists</b> (`test/sources.ts`: the files on the disc
 *  that are not in a folder called `test` and are not test files), and it is the ROOTS of the
 *  program, so a test that builds a state by hand is never read as a place that opens one. */
function portal(): ts.Program {
  if (thePortal === undefined) {
    const configPath = join(process.cwd(), 'tsconfig.app.json')
    const config = ts.readConfigFile(configPath, ts.sys.readFile)
    const options = ts.parseJsonConfigFileContent(config.config, ts.sys, process.cwd()).options

    thePortal = ts.createProgram(
      sources().map((one) => one.path),
      options,
    )
  }

  return thePortal
}

describe('a read that failed', () => {
  it('reads the whole portal', () => {
    /* The floor under the cases below: a sweep narrowed by accident answers with nothing, and
       „no failed read is drawn as an empty list" is then true of a portal nobody looked at. */
    expect(sources().length).toBeGreaterThan(WHOLE_PORTAL)
    expect(
      portal()
        .getSourceFiles()
        .filter((file) => underSrc(named(file.fileName))).length,
      'the compiler read fewer production files than the portal has',
    ).toBeGreaterThan(WHOLE_PORTAL)
  }, SLOW)

  it('is opened only by files that have a row, and every row is a file that opens one', () => {
    const opening = openingsIn(portal(), SRC, underSrc)
    const files = [...new Set(opening.map((one) => one.file))].filter((one) => !HOMES.includes(one)).sort()
    const rows = OPENING.map((one) => one.file).sort()

    expect(
      files.filter((one) => !rows.includes(one)),
      'a file opens a read that failed and no row says how it treats one: add the row, and say why',
    ).toEqual([])
    expect(
      rows.filter((one) => !files.includes(one)),
      'a row names a file that no longer opens a read that failed: delete the row',
    ).toEqual([])
    expect(new Set(rows).size, 'a file has two rows').toBe(rows.length)
  }, OVER_THE_WHOLE_PROGRAM)

  it('still sees the two homes of the state open it, which is what shows the question reaches the portal', () => {
    const files = new Set(openingsIn(portal(), SRC, underSrc).map((one) => one.file))

    expect(HOMES.filter((one) => !files.has(one))).toEqual([])
  }, OVER_THE_WHOLE_PROGRAM)

  it('is never drawn as an empty list unless a row names the place', () => {
    const found = sources().flatMap(({ path, code }) => findingsIn(named(path), code))
    const unexcused = found.filter(
      (one) =>
        !OPENING.some(
          (row) =>
            row.file === one.file &&
            (row.calls ?? []).some((call) => call.shape === one.shape && call.call === one.call),
        ),
    )

    expect(
      unexcused.map((one) => `${one.file}: ${one.call}`),
      'a failed read looks like an empty list here, and no row names the place',
    ).toEqual([])
  }, SLOW)

  it('still finds every place a row names, and fails on the day it does not', () => {
    const found = sources().flatMap(({ path, code }) => findingsIn(named(path), code))
    const gone = OPENING.flatMap((row) =>
      (row.calls ?? [])
        .filter(
          (call) =>
            !found.some(
              (one) => one.file === row.file && one.shape === call.shape && one.call === call.call,
            ),
        )
        .map((call) => `${row.file}: ${call.call}`),
    )

    expect(gone, 'a place that no longer stands in the code: delete it from the row').toEqual([])
    /* `SLOW`, like the cases above: it parses the whole portal, and on a runner under load it passed 5 s (CI of PR 946, 21.12.2026). */
  }, SLOW)
})

/**
 * THE FORMS THAT ARE HANDED A LIST TO TYPE AGAINST ARE COUNTED BY THE SYNTAX TREE AND NOT BY MEMORY
 * (decision of 03.10.2026, chosen between the outcomes offered, in the words of the PDL's record of it
 * and not the owner's: „Kad spisak trka na formi za rezultat ne može da se učita, uz polje stoji da ne
 * može, uz „Pokušaj ponovo"." The towns are the boundary, in the bullet about `data/places.ts` in the header).
 *
 * <p>There are two today, and both offer the same list, the races under the name of a race: the
 * member's own form (`pages/member/NewResult.tsx`, through the renderer), and since R3b the panel that
 * names the race of a run the calendar does not hold (`pages/admin/RaceForTheRun.tsx`, straight into the
 * box). It is a list made from a read, so it can fail, and what a box does when it does is the decision
 * above. The member's form says it beside the box. The panel answers it with the whole screen since phase 4 of
 * „Događaji”: it stands only in a window over the table of that screen, which is handed the events and the races and
 * draws nothing until both are here, saying a read that failed with its „Pokušaj ponovo” (`EventTable.tsx`), so the
 * panel is never drawn over a list that did not come. The floor of the first question catches another one only if the file that hands it
 * down also opens a state; a list that reaches a box through a prop would pass it. So the set is derived
 * here and held in both directions, and a third box with a list to type against is a decision the day it
 * is written: whether its list says it cannot be read, as the races do, or is a boundary, as the towns are
 * (`UnreadableList`, `forms/types.ts`).
 *
 * <p><b>There was a third from 19.10.2026 to phase 4 of „Događaji”</b>: the moderator's own screen „Unos rezultata za
 * događaj” in `pages/event/EnterResults.tsx`, gone with the old screens. The league's own entry of results on the event page
 * in the same file offers the members as well. Its answer to the decision is the
 * whole screen rather than the box: the members are read together with the event, its races and its
 * results, and the screen waits for all four (`components/Resource.tsx`), so a list that cannot be
 * read is said by that sentence, with its „Pokušaj ponovo", before any box is drawn. There is never a
 * box standing over a list that did not come.
 */
describe('a form that is handed a list to type against', () => {
  /* **THE CLOCK OF ITS SIBLINGS, AND THE WALK MADE ONCE.** This case reads every production file on the
     disc and builds a syntax tree of each, synchronously, so there is nothing in it to wait for and
     nothing to cut in half: what it spends is the time of a whole walk. Alone it takes about 0,3 s; on a
     runner busy with the rest of the suite it ran past the five seconds Vitest gives a case by default
     and was reported as `Test timed out in 5000ms`, in a file whose other whole-portal cases already
     carry `SLOW` (above). It walked twice, once for each of the two assertions; it walks once now and
     the second assertion asks the same list. */
  it('is one of these, and no other: a second one is a decision, not a thing that happens', () => {
    const everyOne = sources()
      .filter(({ path, code }) => handsAListToAForm(named(path), code))
      .map(({ path }) => named(path))
    const handed = everyOne.filter((one) => !LIST_HOMES.includes(one)).sort()

    expect(
      handed,
      'a form is handed a list to type against: say what it does when the list cannot be read (UnreadableList), then add it here',
    ).toEqual(['pages/admin/RaceForTheRun.tsx', 'pages/member/NewResult.tsx'])
    /* And the home is still where the lists meet the box, so leaving it out above excuses something. */
    expect(everyOne.filter((one) => LIST_HOMES.includes(one))).toEqual(LIST_HOMES)
  }, SLOW)

  it('sees a FormRenderer or the box itself given a list, and nothing else', () => {
    expect(handsAListToAForm('x.tsx', 'const A = () => <FormRenderer form={f} suggests={{ a: [] }} />')).toBe(true)
    expect(handsAListToAForm('x.tsx', 'const A = () => <FormRenderer form={f} />')).toBe(false)
    expect(handsAListToAForm('x.tsx', 'const A = () => <Other suggests={{ a: [] }} />')).toBe(false)
    expect(handsAListToAForm('x.tsx', 'const A = () => <Suggesting value={v} suggestions={[]} />')).toBe(true)
    expect(handsAListToAForm('x.tsx', 'const A = () => <Suggesting value={v} />')).toBe(false)
    expect(handsAListToAForm('x.tsx', 'const A = () => <Other suggestions={[]} />')).toBe(false)
  })
})

/**
 * THE DETECTORS, ASKED OF CODE THAT IS WRITTEN FOR THE QUESTION. A guard that cannot be told from
 * its own absence is not a guard (ADL A2): without these, a walk that found nothing anywhere would
 * pass the portal-wide case above for the wrong reason.
 */
describe('the walk that finds them', () => {
  const found = (code: string) => findingsIn('x.tsx', code).map((one) => one.shape)

  it('finds a list stood in for a state', () => {
    expect(found('function A() { const s = useX(); return dataOr(s, []) }')).toEqual(['dataOr'])
  })

  it('finds a state that is a call, because it has no name to be looked at by', () => {
    expect(found('function A() { return dataOr(useX(), []) }')).toEqual(['dataOr'])
  })

  it('does not let the same function looking at the failure excuse it, because looking is not saying', () => {
    expect(found('function A() { const s = useX(); return failed(s) ? 1 : dataOr(s, []) }')).toEqual(['dataOr'])
    expect(found("function A() { const s = useX(); return s.status === 'error' ? 1 : dataOr(s, []) }")).toEqual([
      'dataOr',
    ])
    expect(found('function A() { const s = useX(); return failed(s) ? [] : dataOr(s, []) }')).toEqual(['dataOr'])
  })

  it('finds a condition that answers an empty list for a state that is not ready', () => {
    expect(found("function A() { const s = useX(); return s.status === 'ready' ? s.data : [] }")).toEqual([
      'condition',
    ])
    expect(found("function A() { const s = useX(); return s.status !== 'ready' ? [] : s.data }")).toEqual([
      'condition',
    ])
  })

  it('does not take a condition that answers something else, or tests something else, for one', () => {
    expect(found("function A() { const s = useX(); return s.status === 'ready' ? s.data : null }")).toEqual([])
    expect(found("function A() { const s = useX(); return s.status === 'pending' ? s.data : [] }")).toEqual([])
  })

  it('does not take a fallback that is not a list for one', () => {
    expect(found('function A() { const s = useX(); return dataOr(s, null) }')).toEqual([])
  })

  it('finds an async function that calls fetch and answers an empty list', () => {
    expect(found('async function read() { try { await fetch(p) } catch { return [] } return [1] }')).toEqual([
      'fetch',
    ])
    expect(found('const read = async () => { await fetch(p); return [] }')).toEqual(['fetch'])
  })

  it('does not take an async function that answers an empty list without asking a server for one', () => {
    expect(found('async function read() { return [] }')).toEqual([])
    expect(found('function read() { fetch(p); return [] }')).toEqual([])
  })
})

/**
 * THE COMPILER'S QUESTION, ASKED OF CODE THAT IS WRITTEN FOR IT, in a project that exists only here.
 *
 * <p>The state is the real one in shape (a copy of the two aliases, in a file at the place the real
 * one lives, because that is how the question recognises it), and every file below is one way to hide
 * a failed read. They are the eight realistic shapes the review of PR 469 listed and the ones found
 * after it, and they are examples and not the claim: what is claimed is the question, which names no
 * shape. What these cases hold is that the question SEES what it says it sees, and that it does not
 * see what it says it does not - a promise taken straight from a loader is not a state, and a
 * `status` on something else is not one either.
 */
describe('the compiler asked of code written for the question', () => {
  /** A place under `src` that does not exist on the disc, so nothing here can be confused with the
   *  portal. */
  const HERE = join(process.cwd(), 'imagined', 'src')

  const STATE = `
export type FailedRead = { status: 'error'; error: Error; readAgain: () => void; reading: boolean }
export type ResourceState<T> = { status: 'loading' } | { status: 'ready'; data: T } | FailedRead
export declare function dataOr<T>(state: ResourceState<T>, fallback: T): T
export declare function failed(...states: ResourceState<unknown>[]): boolean
export declare function combinePair<A, B>(a: ResourceState<A>, b: ResourceState<B>): ResourceState<[A, B]>
export declare function useX(): ResourceState<string[]>
export declare function useY(): ResourceState<string[]>
export declare function loadResource(name: string): Promise<string[]>
`

  const HEAD = "import { combinePair, dataOr, failed, loadResource, useX, useY } from '../data/useResource'\n"

  /** Each way to hide a failed read, as the file that has it. The two that are NOT a state are below. */
  const OPEN: Record<string, string> = {
    'Called.ts': 'export function A() { const s = useX(); return dataOr(s, []) }',
    'Condition.ts': "export function A() { const s = useX(); return s.status === 'ready' ? s.data : [] }",
    'Double.ts':
      "export function A() { const a = useX(); const b = useY(); return a.status === 'ready' && b.status === 'ready' ? [...a.data, ...b.data] : [] }",
    'Constant.ts': 'const NONE: string[] = []\nexport function A() { const s = useX(); return dataOr(s, NONE) }',
    'Early.ts': "export function A() { const s = useX(); if (s.status !== 'ready') { return [] } return s.data }",
    'FailedThenEmpty.ts': 'export function A() { const s = useX(); return failed(s) ? [] : dataOr(s, []) }',
    'Switch.ts':
      "export function A() { const s = useX(); switch (s.status) { case 'ready': return s.data; default: return [] } }",
    'Element.ts': "export function A() { const s = useX(); return s['status'] === 'ready' ? [1] : [] }",
    'TakenApart.ts': "export function A() { const { status } = useX(); return status === 'ready' ? [1] : [] }",
    'Tested.ts': "export function A() { const s = useX(); return 'data' in s ? [1] : [] }",
    'Spread.ts': 'export function A() { const s = useX(); return { ...s } }',
  }

  const NOT_OPEN: Record<string, string> = {
    /* Handed on, which is what `Resource` and the combiners do: nothing is read. */
    'HandedOn.ts':
      'export function A() { const s = useX(); return combinePair(s, useY()) }\nexport function B() { return use(useX()) }\ndeclare function use(state: unknown): void',
    /* A promise that never becomes a state: the boundary written in the header, held here so that
       it is a measured limit and not a hope. */
    'PromiseThen.ts':
      'export function A(set: (rows: string[]) => void) { loadResource("races").then(set, () => {}) }',
    'PromiseCatch.ts': 'export function A() { return loadResource("races").catch(() => []) }',
    /* A `status` that is somebody else's: the type is what is asked, never the word. */
    'OtherStatus.ts':
      "type Submission = { status: 'pending' | 'approved' }\nexport function A(one: Submission) { return one.status === 'approved' }",
  }

  function opened(files: Record<string, string>): string[] {
    const all: Record<string, string> = { 'data/useResource.ts': STATE }

    for (const [name, code] of Object.entries(files)) {
      all[`pages/${name}`] = HEAD + code
    }

    const options: ts.CompilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      lib: ['lib.es2022.d.ts'],
      types: [],
    }
    const real = ts.createCompilerHost(options)
    const imagined = (name: string): string | undefined => all[relative(HERE, name).split(sep).join('/')]
    /* A folder of the imagined project is a folder, or the compiler records a failure for every
       file it would have looked for in it and resolves nothing. */
    const folderOfTheImagined = (name: string): boolean => {
      const place = relative(HERE, name).split(sep).join('/')

      return !place.startsWith('..') && Object.keys(all).some((one) => one.startsWith(`${place}/`))
    }
    const host: ts.CompilerHost = {
      ...real,
      directoryExists: (name) => folderOfTheImagined(name) || (real.directoryExists?.(name) ?? false),
      fileExists: (name) => imagined(name) !== undefined || real.fileExists(name),
      readFile: (name) => imagined(name) ?? real.readFile(name),
      getSourceFile: (name, languageVersion, onError, shouldCreate) => {
        const text = imagined(name)

        return text === undefined
          ? real.getSourceFile(name, languageVersion, onError, shouldCreate)
          : ts.createSourceFile(name, text, languageVersion, true)
      },
    }
    const program = ts.createProgram(
      Object.keys(all).map((name) => join(HERE, name)),
      options,
      host,
    )

    return [...new Set(openingsIn(program, HERE, underSrc).map((one) => one.file))].sort()
  }

  it.each(Object.keys(OPEN))('sees %s as a place that opens a state', (name) => {
    expect(opened({ [name]: OPEN[name] ?? '' })).toEqual([`pages/${name}`])
  })

  it.each(Object.keys(NOT_OPEN))('does not take %s for one', (name) => {
    expect(opened({ [name]: NOT_OPEN[name] ?? '' })).toEqual([])
  })

})
