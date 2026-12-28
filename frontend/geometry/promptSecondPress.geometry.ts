import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'
import type { Locator, Page, Request } from '@playwright/test'
import { whoDraws } from '../src/test/whoDraws.ts'
import { whoIAm } from '../src/test/theAnswer.ts'
import { PHONE_CALENDAR_ON } from '../src/app/phoneCalendarSwitch.ts'
import { answer, label, LATER_THAN_THE_SECOND_PRESS, notMeasured, settle, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { THE_PAGES } from './support/writtenPages.ts'
import { THE_PRICES } from './support/priceList.ts'
import { visitsOf } from './support/visits.ts'
import { ROSTER, THE_ROSTER, THE_ROSTER_IS_READY, WHOSE_CARDS, openTheModeration } from './support/moderation.ts'

/**
 * A SECOND PRESS FROM WHERE A SHEET WAS OPENED, MADE AT ONCE, ANSWERS NO BUTTON OF IT, ON EVERY SHEET OF THE
 * PORTAL, ASKED OF CHROME (owner, 30.11.2026, PDL „Ekrani Moderatori i Članovi (PR 860 i 861)", item 4: „drugi
 * pritisak koji stigne odmah posle otvaranja, sa mesta dugmeta koje je prozor otvorilo, ne sme da aktivira dugme
 * prozora, i to važi za sve prozore portala").
 *
 * Measured on the members' screen of PR 861 at 360px and 200% text: two separate presses on the cross, each a
 * click of `detail` 1, put the second on „Odustani", which stood over the cross once the sheet was open. Vitest
 * asks `components/Prompt.tsx` the rule with boxes and a clock it is given (`Prompt.test.tsx`); what only Chrome
 * can answer is whether a second press really lands on a button of the sheet, and what comes of it.
 *
 * <p><b>THE SECOND PRESS IS PUT ON A BUTTON OF THE SHEET ON PURPOSE, not left to where the layout happens to put
 * it.</b> The sheet stands fixed at the top of the window, so the page is scrolled until the middle of the button
 * that opens the sheet stands under the middle of a button of the sheet; where no scroll does that (the two are
 * not across from each other at that width, or the page cannot scroll that far), the case presses on the opener's
 * middle all the same and names what it reached (`reached`). **Each row names one screen on which the press must
 * land on a button of the sheet** (`reaches`, chosen where it was measured to), or the row would ask nothing that
 * a sheet without the rule would not pass. Then, for each button of the sheet the press could be put on:
 *
 * 1. **Two presses on that spot**, separate, as a mouse and as a finger: one sheet stays open, nothing is sent.
 * 2. **The same two presses with more than half a second between them**: the second is an answer, and the one way
 *    out closes the sheet.
 * 3. **And a press at once somewhere else on the sheet** answers as it always did.
 *
 * <p><b>Which sheets: every file of `src` that draws `Prompt`</b>, found through the import (`test/whoDraws.ts`),
 * each with one screen and one button that opens it. The rule lives in `Prompt` and reads nothing of the caller,
 * so one opener per file measures the file; the floor below fails the day a file draws `Prompt` with no row here.
 */

test.use({ theDay: '2026-10-20' })

const MOCK = fileURLToPath(new URL('../src/test/mock/', import.meta.url))

function sample<T>(name: string): T {
  const read: T = JSON.parse(readFileSync(join(MOCK, `${name}.json`), 'utf-8'))

  return read
}

/** Every answer of the sample, under the address it answers (`/api/results/runners` from `results/runners.json`). */
function everyAnswer(dir = MOCK, prefix = ''): Record<string, unknown> {
  return Object.fromEntries(
    readdirSync(dir, { withFileTypes: true }).flatMap((entry): [string, unknown][] => {
      const at = join(dir, entry.name)

      if (entry.isDirectory()) {
        return Object.entries(everyAnswer(at, `${prefix}${entry.name}/`))
      }

      return entry.name.endsWith('.json')
        ? [[`/api/${prefix}${entry.name.slice(0, -'.json'.length)}`, JSON.parse(readFileSync(at, 'utf-8'))]]
        : []
    }),
  )
}

const ADMIN = { role: 'superadmin', account: 41, membershipBasis: null }

/** Reports waiting at the first race of the sample that has a result, as `/api/verification` serves them. */
const REPORTS = Array.from({ length: 30 }, (_, at) => {
  const races = sample<{ id: number; name: string; date: string }[]>('races')
  const results = sample<{ raceId: number }[]>('results')
  const race = races.find((one) => results.some((result) => result.raceId === one.id))
  const comment = sample<Record<string, unknown>[]>('verification').find((one) => one.queue === 'comments')

  return {
    ...comment,
    id: String(9101 + at),
    queue: 'results',
    kind: '',
    subjectId: '',
    body: '',
    memberNumber: '000003',
    who: 'Milica Pavlović',
    subject: race?.name,
    raceId: race?.id,
    raceDate: race?.date,
    raceKind: 'length',
    distanceKm: 10,
    ascentM: 50,
    descentM: 50,
    seconds: 3600 + at,
    eventKind: 'race',
  }
})

/** Somebody who registered and never paid, who is the one the page of his fee offers „Obriši nalog" to. */
const {
  memberNumber: _number,
  teamId: _team,
  teamSince: _since,
  photo: _photo,
  crop: _crop,
  membershipBasis: _basis,
  membershipSeason: _season,
  ...unpaid
} = whoIAm.member

/** What somebody who has never paid sends for the season on sale (`paySlip.geometry.ts`): without it the page of
 *  his fee says the amount did not arrive and draws nothing under it. */
const dinars = (amount: number) => ({ amount, currency: 'RSD' })
const OWED = {
  season: 2027,
  alreadyAMember: false,
  priceKey: 'early',
  fee: dinars(4200),
  balance: dinars(0),
  fromTheBalance: dinars(0),
  toTransfer: dinars(4200),
  processingFeeEur: 0,
  coveredByTheBalance: false,
  payer: 'Žarko Čačić',
}


/** The first member of the sample, who holds the team of the sample's first team page. */
const THE_FIRST_MEMBER = {
  role: 'competitor',
  account: 1,
  mailLanguage: 'sr',
  seasonsOpenForAReport: [2027],
  member: sample<Record<string, unknown>[]>('competitors').find((one) => one.memberNumber === '000001'),
}

type Sheet = {
  /** The file under `src` that draws `Prompt` for this sheet. */
  draws: string
  path: string
  /** Something only that screen has, to wait for. */
  ready: string
  answers: Answers
  /** The question the sheet asks, which names the dialog. */
  asks: string | RegExp
  /** The button that opens the sheet. */
  opener: (page: Page) => Locator
  /** What is done on the screen before the opener can be pressed. */
  before?: (page: Page) => Promise<void>
  /** An address whose answer never comes, for a sheet that stands only while something is read. */
  neverAnswered?: string
  /** Its page cannot be opened on the portal as it stands, so its cases are not run. */
  shut?: boolean
  /** The screens it is asked on, where it is not on every one of them. */
  at?: At[]
  /** The name of the box of the editor of a written text the screen draws (`components/TextEditor.tsx`), whose code
   *  arrives after the page: the case holds it back and waits for the box itself before a point is read off the page. */
  editor?: string
  /**
   * WHAT ONLY THE WINDOW THAT HAS READ HAS, on a sheet that asks the server for something as it opens. Its buttons
   * stand elsewhere, or are not there at all, while the read is out, so every opening waits for this before a point is
   * read or pressed. `NOTHING_IT_DRAWS` where the read changes nothing this row's window draws.
   */
  loaded?: ((dialog: Locator) => Locator) | typeof NOTHING_IT_DRAWS
  /** The screen on which the press MUST land on a button of the sheet, measured: without one, the row would ask
   *  nothing a sheet without the rule would not pass. None where the opener stands in a window that does not scroll with the page (the members
   *  of a team, phase 3 of „Timovi”): no scroll of the page moves it, and the press at once somewhere else on the sheet (3 below) is what that
   *  row asks. */
  reaches?: At
  /** The words of the buttons that press must land on, where they are not the way out alone: a second decision of a
   *  sheet that nothing reached was measured by nobody (review of PR 990, N1 and N2). */
  lands?: string[]
  /** What holds on the sheet where no press answered it, for a button whose answer neither shuts the sheet nor sends
   *  anything, so that „one sheet, nothing sent" could not tell a swallowed press from an answered one. */
  untouched?: (dialog: Locator) => Promise<void>
}

const THE_WRITTEN_PAGES = '/sr/administracija/strane'
const A_WRITTEN_PAGE = 'table.two-lines__table tbody tr .page-table__link'

/** The window of writing over the rulebook, open long enough for its buttons to answer, with its editor in it. */
async function writeTheRulebook(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Opšti pravilnik/ }).filter({ visible: true }).first().click()
  /* The list of the sections stands beside the text where there is room for both, and one row to choose from where there is not. */
  await page.locator('.page-editor__one, .page-editor__pick').filter({ visible: true }).first().waitFor()
  await expect(page.locator('.md-editor--waiting')).toHaveCount(0)
  await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
}

const NOTHING_IT_DRAWS = 'the read changes nothing the window draws'

const SHEETS: Sheet[] = [
  {
    /* The three questions of an activation, asked in the window of the activation over the table „Takmičari”: Ana Kovač has a
       balance short of her fee, so „Aktiviraj” with nothing typed asks about the ground. */
    draws: 'pages/admin/Asking.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/takmicari?prikaz=svi',
    ready: THE_ROSTER_IS_READY,
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: /^Aktivacija članstva: Ana Kovač/,
    before: async (page) => {
      await page.getByRole('checkbox', { name: 'Članstvo 2027, Ana Kovač' }).filter({ visible: true }).click()
      await page.getByRole('dialog', { name: 'Aktiviranje članstva, 2027' }).waitFor()
    },
    opener: (page) => page.getByRole('button', { name: 'Aktiviraj', exact: true }).filter({ visible: true }),
  },
  {
    /* „Beleške” (27.12.2026), the window of the notes about one member, which reads them as it opens: while the read is
       out it has „Zatvori” alone. */
    draws: 'pages/admin/RosterNotesWindow.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/takmicari?prikaz=svi',
    ready: THE_ROSTER_IS_READY,
    answers: {
      ...everyAnswer(),
      '/api/me': ADMIN,
      '/api/frozen-seasons': [],
      '/api/roster/105/notes': {
        notes: [{ id: 7, body: 'Majicu preuzima na trci.', revision: 0, writtenOn: '2026-12-02', writtenBy: 'Milena Savić', editedOn: null, editedBy: null }],
      },
    },
    asks: /^Beleške: Petar Lazić/,
    opener: (page) => page.getByRole('button', { name: /^Beleške( \(\d+\))?, Petar Lazić$/ }).filter({ visible: true }),
    loaded: (dialog) => dialog.getByText('Majicu preuzima na trci.', { exact: true }),
  },
  {
    /* „Majice” (27.12.2026), the window of the sizes of the shirts, whose own three buttons ask and write inside
       it (28.12.2026) and whose „Zatvori” stands under them. The window stands at the top of the screen and its button below the one that opens
       it, at every width, so no scroll of the page puts the one under the other (measured 27.12.2026 at 360px: 561px
       against 306px). This row alone therefore stands the opener lower on the page: what is measured is the half second,
       which its place does not change. */
    draws: 'pages/admin/RosterShirtParts.tsx',
    reaches: { width: 360, text: 100 },
    before: async (page) => {
      await page.addStyleTag({ content: '.roster__shirts { margin-block-start: 30rem; }' })
    },
    path: '/sr/administracija/takmicari?prikaz=svi',
    ready: THE_ROSTER_IS_READY,
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Majice, 2027',
    opener: (page) => page.getByRole('button', { name: 'Majice', exact: true }),
  },
  {
    draws: 'pages/admin/DeleteSheet.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/tim/dunavski-trkaci',
    ready: 'h1.profile__name',
    answers: { ...everyAnswer(), '/api/frozen-seasons': [], '/api/me': THE_FIRST_MEMBER },
    asks: 'Obriši tim?',
    opener: (page) => page.getByRole('button', { name: /^Obriši: / }).filter({ visible: true }).first(),
  },
  {
    draws: 'pages/admin/EntityEditor.tsx',
    /* The question stands over the window „Podaci događaja” and not over the page; at 360px and 200% text its buttons stand
       where „Sačuvaj” can be scrolled to (measured 22.12.2026; the row had no `reaches` from phase 4 of „Događaji” on,
       review of PR 960, N2). */
    reaches: { width: 360, text: 200 },
    path: '/sr/administracija/dogadjaji?izmena=309',
    ready: '.entity-editor',
    answers: { '/api/me': ADMIN, '/api/events': sample('events'), '/api/races': sample('races'), '/api/results': sample('results') },
    asks: 'Sačuvati događaj?',
    editor: 'Opis događaja',
    /* An event with two races made a gathering: saving it takes its races away, so the form asks first. */
    before: async (page) => {
      await page.getByLabel(/^Vrsta događaja/).selectOption('gathering')
    },
    opener: (page) => page.getByRole('button', { name: 'Sačuvaj', exact: true }),
  },
  {
    /* The list of keys of the cards of verification (owner, 28.11.2026, O11; approved draft 07), opened by the
       words under the cards in the window of moderation (phase 5d of „Takmičari”), and measured in a short window. */
    draws: 'pages/admin/PendingQueue.tsx',
    /* Measured in the window (22.12.2026): the words stand at the end of it, so at the ordinary text the window cannot be
       scrolled far enough to put them under the way out of the list, and at 200% in a tall window it can. */
    reaches: { width: 1700, text: 200, height: 900 },
    path: THE_ROSTER,
    ready: THE_ROSTER_IS_READY,
    answers: {
      '/api/me': ADMIN,
      '/api/competitors': [],
      '/api/teams': [],
      '/api/roster': ROSTER,
      '/api/verification': sample<Record<string, unknown>[]>('verification')
        .filter((one) => one.queue === 'profiles')
        .map((one) => ({ ...one, memberNumber: WHOSE_CARDS })),
    },
    before: openTheModeration,
    asks: 'Prečice',
    opener: (page) => page.getByRole('button', { name: /sve prečice/ }),
    at: [
      { width: 900, text: 100, height: 500 },
      { width: 1280, text: 100, height: 500 },
      { width: 1700, text: 200, height: 900 },
    ],
  },
  /* „Prečice” of the queue of results stood here, and went with that queue in phase 4 of „Događaji” (21.12.2026); the keys of
     the work list of „Događaji” are asked in `heldLetterInTheWindow.geometry.ts`. */
  {
    /* The roster of competitors (PR 930, 19.12.2026): the question „Obriši prijavu?” of a registration that never
       confirmed its address, opened from its row. The roster is served whole, so the sample's own answer is used,
       and the first row that offers the deletion is the one pressed. The screen is the superadmin's alone. */
    draws: 'pages/admin/RosterWindows.tsx',
    reaches: { width: 360, text: 200 },
    path: '/sr/administracija/takmicari?prikaz=akcija',
    ready: '.roster table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Obriši prijavu?',
    /* Since phase 4 the deletion is a symbol of the column Akcije, named „Obriši prijavu, <ime>”; one a paired payment
       holds is named „Obriši prijavu: <ime>, nije dostupno…” and opens another window, so the comma tells them apart. */
    opener: (page) => page.getByRole('button', { name: /^Obriši prijavu, / }).filter({ visible: true }).first(),
  },
  {
    /* The window „Preporuke” of the roster (phase 5b, owner, 21.12.2026): opened from the number of referrals in a row, it
       holds only the word that shuts it and the link „Istorija balansa” (N10: a word, a link to another window), so the
       press at once is measured on those two. The sample answers the two readings the window makes. */
    draws: 'pages/admin/RosterBookWindows.tsx',
    /* On a telephone the link stands under the number that opened the window (review of PR 990, N2). Where it ends and
       whether it wraps depend on the widths of the letters of the machine that draws it (measured 24.12.2026: 16px of the
       number on Windows, none on the Linux of CI), so this row alone draws the link across its whole line: what is
       measured is the half second, which no font changes. */
    reaches: { width: 360, text: 100 },
    lands: ['Zatvori', 'Istorija balansa'],
    before: async (page) => {
      await page.addStyleTag({ content: '.roster-book__window p .roster__action { display: block; width: 100%; }' })
    },
    path: '/sr/administracija/takmicari?prikaz=svi',
    ready: 'table.two-lines__table tbody tr, .two-lines__card',
    answers: {
      ...everyAnswer(),
      '/api/me': ADMIN,
      '/api/frozen-seasons': [],
      '/api/roster/105/referrals': {
        brought: [
          { competitorId: 201, memberNumber: '000045', firstName: 'Luka', lastName: 'Marić', seasons: [2027], reward: 600, rewardCurrency: 'RSD' },
        ],
        rewardsOfTheDeleted: 0,
        balance: { amount: 600, currency: 'RSD' },
      },
    },
    asks: /^Preporuke: /,
    opener: (page) => page.getByRole('button', { name: /Preporuke: Petar Lazić$/ }).filter({ visible: true }).first(),
    /* The link to the history, which the window has only once it has read who was brought: without it the only button
       read off the sheet is the way out. */
    loaded: (dialog) => dialog.getByRole('button', { name: /Istorija balansa/ }),
  },
  {
    draws: 'pages/admin/TeamMembers.tsx',
    /* „Ne” of the question stands across from „Izbaci” of a member further down the window (measured 24.12.2026); from
       the first member's none of its buttons could be reached at any width (review of PR 990, N1). */
    reaches: { width: 768, text: 100 },
    path: '/sr/administracija/timovi?prikaz=svi',
    ready: '.team-table table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Izbaci člana iz tima?',
    /* The members of a team are the window „Članovi tima” since phase 3 of the screen „Timovi”, opened from the count in its row. */
    before: async (page) => {
      await page.getByRole('button', { name: /^\d+ člana?|^\d+ članova/ }).filter({ visible: true }).first().click()
      /* The window of the members is itself a sheet, and since 21.12.2026 (`Prompt`, the controls of its body) a press of a pointer from where it was
         opened, made at once, answers nothing on „Izbaci” either. This case is about the question „Izbaci člana iz tima?”, whose first opening is a hand
         that has read the window, so it waits out the half second the window itself holds back (`SECOND_PRESS_WITHIN`, a little more than it). */
      await page.getByRole('dialog', { name: /^Članovi tima/ }).waitFor({ state: 'visible', timeout: OPENS_WITHIN })
      await page.waitForTimeout(700)
    },
    opener: (page) => page.getByRole('button', { name: /^Izbaci/ }).filter({ visible: true }).nth(1),
  },
  {
    /* The screen „Događaji” (phase 1, 20.12.2026): the question „Obriši događaj?” of an event, opened from the symbol of
       its column Akcije, which on a telephone carries its words. The screen is the superadmin's alone; the sample's
       events are used, and the first is pressed. */
    draws: 'pages/admin/EventTableWindows.tsx',
    reaches: { width: 360, text: 200 },
    /* „Događaji”, named: since phase 2 the screen opens on „Zahteva akciju” where something waits, as the sample does. */
    path: '/sr/administracija/dogadjaji?prikaz=dogadjaji',
    ready: '.event-table__table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Obriši događaj?',
    opener: (page) => page.getByRole('button', { name: /^Obriši događaj / }).filter({ visible: true }).first(),
  },
  {
    /* The screen „Događaji”, phase 2 (21.12.2026): the window of a report waiting, opened from its orange „Odobri” in the
       work list. The sample holds no report, so one is served at the first race of the sample that has a result. */
    draws: 'pages/admin/EventTableWork.tsx',
    /* A telephone at the reader's own text: at 200% the window is taller than the screen, and no opener can be scrolled
       under its „Zatvori”, measured. */
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/dogadjaji?prikaz=akcija',
    ready: '.event-table__table tbody tr',
    /* Thirty of them, and one from the middle pressed: the list is short otherwise, its first opener stands above every
       button of the window and its last one has no page left under it to scroll by, so no scroll could put either under
       a button of the window. */
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [], '/api/verification': REPORTS },
    asks: /^Prijava rezultata: /,
    opener: (page) => page.getByRole('button', { name: /^Odobri prijavu: / }).filter({ visible: true }).nth(15),
  },
  {
    /* The group review of „Događaji” (PR 963, 22.12.2026): one window, opened by „Odobri sve” of the bar of „Zahteva akciju”,
       over two of the reports of the row above: with all thirty the head of the window names thirty steps and every button stands
       below the screen, so no press would have anything to land on (measured 22.12.2026). The opener stands at the top of a
       page that cannot scroll up, above the way out of the window on every screen, so no scroll puts „Zatvori” under it:
       what is asked of „Zatvori” is the press at once elsewhere (3 below), at 768 and 1280, and of the spot the two presses
       on „Preskoči”, at 360px. */
    draws: 'pages/admin/GroupReview.tsx',
    /* „Preskoči” of the first card, which shuts nothing and sends nothing: the card says it was skipped (review of PR 990, N1). */
    reaches: { width: 360, text: 100 },
    lands: ['Preskoči'],
    untouched: async (dialog) => {
      await expect(dialog.getByRole('button', { name: /^Vrati/ }), 'a card was skipped by the second press').toHaveCount(0)
    },
    path: '/sr/administracija/dogadjaji?prikaz=akcija',
    ready: '.event-table__table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [], '/api/verification': REPORTS.slice(0, 2) },
    asks: 'Grupni pregled: Događaji',
    opener: (page) => page.getByRole('button', { name: 'Odobri sve', exact: true }),
  },
  {
    /* The screen „Timovi” (phase 1, 20.12.2026): the question „Obriši tim?” of a team, opened from the symbol of its
       column Akcije. The screen is the superadmin's alone; the sample's teams are used, and the first symbol is pressed. */
    draws: 'pages/admin/TeamTable.tsx',
    reaches: { width: 360, text: 200 },
    path: '/sr/administracija/timovi?prikaz=svi',
    ready: '.team-table table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Obriši tim?',
    opener: (page) => page.getByRole('button', { name: /^Obriši tim / }).filter({ visible: true }).first(),
  },
  {
    /* The screen „Sponzori” (21.12.2026): the question „Obriši sponzora?” of a sponsor, opened from the symbol of its
       column Akcije. The screen is the superadmin's alone; the sample's sponsors are used, and the first symbol is pressed. */
    draws: 'pages/admin/SponsorWindows.tsx',
    reaches: { width: 360, text: 200 },
    path: '/sr/administracija/sponzori',
    ready: 'table.two-lines__table tbody tr .sponsor-switch',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Obriši sponzora?',
    opener: (page) => page.getByRole('button', { name: /^Obriši: / }).filter({ visible: true }).first(),
  },
  {
    /* The screen „Lige” (21.12.2026): the question „Obriši ligu?” of a league, opened from the symbol of its column
       Akcije, which on a telephone carries its words; the windows „Nova liga” and „Izmena lige” of the same file hold
       no question of their own. The sample's leagues are used, and the first symbol is pressed. */
    draws: 'pages/admin/LeagueWindows.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/lige',
    ready: 'table.two-lines__table tbody tr',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/frozen-seasons': [] },
    asks: 'Obriši ligu?',
    opener: (page) => page.getByRole('button', { name: /^Obriši ligu / }).filter({ visible: true }).first(),
  },
  /* THE SCREEN „STATIČNE STRANE” (23.12.2026), six files that draw a sheet, each asked over the rulebook of the sample. The
     window of writing itself is not the sheet asked of `PageEditing.tsx`: it holds a button for each of nineteen sections and
     more, and three openings for each would outlast the case; the question over it is drawn by the same file. */
  {
    draws: 'pages/admin/PageEditing.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    before: async (page) => writeTheRulebook(page),
    asks: 'Odbaci nacrt?',
    opener: (page) => page.getByRole('button', { name: 'Odbaci nacrt', exact: true }).last(),
  },
  {
    /* „Obriši sekciju” (25.12.2026), whose button stands at the top of the window, beside the heading of the section. */
    draws: 'pages/admin/PageBoxWindows.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    before: async (page) => writeTheRulebook(page),
    asks: /^Obriši: 1\. /,
    opener: (page) => page.getByRole('button', { name: 'Obriši sekciju', exact: true }).first(),
  },
  {
    draws: 'pages/admin/PageReview.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    before: async (page) => writeTheRulebook(page),
    asks: /^Pregled i razlike/,
    opener: (page) => page.getByRole('button', { name: 'Pregledaj i objavi', exact: true }),
  },
  {
    draws: 'pages/admin/PagePublish.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    before: async (page) => {
      await writeTheRulebook(page)
      await answer(page.getByRole('button', { name: 'Pregledaj i objavi', exact: true }))
      await page.locator('.page-diff__added, .page-diff__removed').first().waitFor()
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
    },
    asks: /^Objavi Verziju/,
    opener: (page) => page.getByRole('button', { name: 'Dalje: objava', exact: true }),
    /* The number of the version in its title, which the window counts once it has read the versions. */
    loaded: (dialog) => dialog.getByRole('heading', { name: /^Objavi Verziju \d+/ }),
  },
  {
    draws: 'pages/admin/PageVersions.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    before: async (page) => {
      await page.getByRole('button', { name: /^Verzije: Opšti pravilnik/ }).filter({ visible: true }).first().click()
      await page.getByRole('button', { name: 'Povuci Verziju 5' }).waitFor()
      await page.waitForTimeout(LATER_THAN_THE_SECOND_PRESS)
    },
    asks: 'Povuci Verziju 5?',
    opener: (page) => page.getByRole('button', { name: 'Povuci Verziju 5', exact: true }),
  },
  {
    /* The sheet that stands while the draft is read, the only one this file draws itself. The reading never ends here: the
       sheet of a draft that could not be read is a taller one, and its way out would move under the hand of the case. */
    draws: 'pages/admin/PageWork.tsx',
    path: THE_WRITTEN_PAGES,
    ready: A_WRITTEN_PAGE,
    answers: THE_PAGES,
    neverAnswered: '**/api/pages/pravilnik/draft?as=boxes',
    asks: /^Uređivanje/,
    opener: (page) => page.getByRole('button', { name: /^Opšti pravilnik/ }).filter({ visible: true }).first(),
    loaded: NOTHING_IT_DRAWS,
  },
  {
    draws: 'pages/admin/PriceWindow.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/cenovnik',
    ready: '.price-table__link',
    answers: THE_PRICES,
    asks: /^Izmena iznosa/,
    /* The referral while it is locked, whose one button stands inside the screen: the buttons of a row that may be changed
       stand under the account of whom it touches, below the screen, so no press would have anything to land on. */
    opener: (page) => page.locator('#price-referral-name'),
    /* The window reads the price again as it opens, for the account of whom a change touches, which a locked row does not draw. */
    loaded: NOTHING_IT_DRAWS,
  },
  {
    /* The name of a post on „Posete” (27.12.2026), opened with the pencil beside it. */
    draws: 'pages/admin/PostName.tsx',
    reaches: { width: 360, text: 200 },
    path: '/sr/administracija/posete',
    ready: '.visit-count__rename',
    answers: { ...everyAnswer(), '/api/me': ADMIN, '/api/visits': visitsOf({ from: '2027-02-16', to: '2027-03-17', since: '2027-01-20' }) },
    asks: 'Naziv objave',
    opener: (page) => page.getByRole('button', { name: 'Upiši naziv, Objava od 15. marta', exact: true }),
  },
  {
    draws: 'pages/admin/PriceHistory.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/administracija/cenovnik',
    ready: '.price-table__link',
    answers: THE_PRICES,
    asks: /^Istorija izmena/,
    /* A row nobody has changed: its history is one sentence, so its one button stands within the screen. Under three
       changes at 360px it stands below it, and no press had anything to land on (review of PR 984, S1). */
    opener: (page) => page.locator('#price-early-history'),
    /* The sentence of a row nobody has changed. While the changes are read the way out stands elsewhere: at 360px and
       200% text 270px higher (measured 24.12.2026). */
    loaded: (dialog) => dialog.getByText('Za ovaj red još nema zabeleženih izmena', { exact: false }),
  },
  {
    /* The box „Google kalendar” of the settings (26.12.2026): the question before the calendar goes from his account and from his phone. */
    draws: 'pages/member/GoogleCalendar.tsx',
    path: '/sr/podesavanja#google-kalendar',
    ready: '.google__what',
    answers: { ...everyAnswer(), '/api/me': whoIAm },
    asks: 'Da uklonimo BTL kalendar?',
    opener: (page) => page.getByRole('button', { name: 'Ukloni BTL kalendar', exact: true }),
  },
  {
    draws: 'pages/member/LeaveThePortal.tsx',
    reaches: { width: 360, text: 200 },
    path: '/sr/moja-clanarina',
    ready: '.member__leave',
    answers: {
      '/api/me/membership': OWED,
      '/api/pricing': sample('pricing'),
      '/api/results': [],
      '/api/teams': [],
      '/api/competitors': [],
      '/api/pairs': [],
      '/api/me/category': { season: 2027, firstSeason: false, firstSeasonAllowed: true, category: 'M25-39', open: true },
      /* `memberNumber: null`, which is how the page knows he never paid (`Membership.tsx`). */
      '/api/me': { ...whoIAm, mayLeave: true, member: { ...unpaid, memberNumber: null, active: false, firstSeason: 2027 } },
    },
    asks: 'Obriši nalog?',
    /* The first of its name: the sheet's own way of saying yes is called the same and stands after it. */
    opener: (page) => page.getByRole('button', { name: 'Obriši nalog', exact: true }).first(),
  },
  {
    /* „Kalendar u telefonu” (26.12.2026): the question before a new address, because the old one stops at once. */
    draws: 'pages/member/PhoneCalendar.tsx',
    /* The row stays for the floor over the files that draw the sheet; its cases run again the day the page is back. */
    shut: !PHONE_CALENDAR_ON,
    reaches: { width: 360, text: 200 },
    /* The button that sends, which is the one a second press must never answer; the way out is under no press there. */
    lands: ['Napravi novu'],
    path: '/sr/kalendar-u-telefonu',
    ready: 'section[aria-labelledby="phone-address"]',
    answers: { ...everyAnswer(), '/api/me': whoIAm },
    asks: 'Da napravimo novu adresu?',
    opener: (page) => page.getByRole('button', { name: 'Napravi novu adresu', exact: true }),
  },
  {
    /* The running passport (26.12.2026), whose way out is the cross in the corner of the sheet. */
    draws: 'pages/profile/PassportWindow.tsx',
    reaches: { width: 360, text: 100 },
    path: '/sr/takmicar/000001',
    ready: '.passport-open',
    answers: { ...everyAnswer(), '/api/me': THE_FIRST_MEMBER, '/api/frozen-seasons': [] },
    asks: 'Trkački pasoš',
    /* The picture is no JSON, so it is answered here: the file and the image are both one drawing. */
    before: async (page) => {
      await page.route('**/api/me/passport/**', (route) =>
        route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"/>' }),
      )
    },
    opener: (page) => page.getByRole('button', { name: 'Trkački pasoš', exact: true }),
    loaded: (dialog) => dialog.getByRole('img'),
    /* Choosing the other network neither shuts the sheet nor writes: a press on it would show as the choice itself. */
    untouched: (dialog) =>
      expect(dialog.getByRole('button', { name: 'Facebook / Instagram' })).toHaveAttribute('aria-pressed', 'true'),
  },
]

/** The telephone at the reader's own text and at 200%, the tablet and the desktop (CLAUDE.md, UI standards). */
const SCREENS: At[] = [
  { width: 360, text: 100 },
  { width: 360, text: 200 },
  { width: 768, text: 100 },
  /* 600px high, so the page is taller than the window and the desktop draws its scrollbar, which the harness asks for
     (`support/harness.ts`): since phase 4 of „Događaji” the strip has eleven entries and no longer makes every screen of the
     administration taller than 900px. Headless Chrome reserves the gutter of `scrollbar-gutter: stable` only for a page that
     scrolls, measured 21.12.2026. */
  { width: 1280, text: 100, height: 600 },
]

/** More than the half second the sheet gives a second press: one number for every guard (`support/harness.ts`). */
const LATER = LATER_THAN_THE_SECOND_PRESS

/** Drawn by no screen yet, so by no page this file can open, and asked the same on a page of its own: the window of a table in the
 *  editor of the written texts (`textEditorTable.geometry.ts`). The day a screen draws it, its row belongs above. */
const ON_A_PAGE_OF_ITS_OWN = ['components/markdownEditor/TableDialog.tsx']

test('every file that draws the sheet of a question has a row here', () => {
  const found = whoDraws('components/Prompt.tsx', 'Prompt')

  expect(found.reExports).toEqual([])
  expect([...SHEETS.map((one) => one.draws), ...ON_A_PAGE_OF_ITS_OWN].sort()).toEqual(found.draws)
})

/** Every request that is not a read, as the page sent it. */
async function writesOf(page: Page): Promise<string[]> {
  const writes: string[] = []

  await page.route('**/api/**', (route) => {
    if (route.request().method() !== 'GET') {
      writes.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`)

      return route.fulfill({ status: 200, json: {} })
    }

    return route.fallback()
  })

  return writes
}

type Box = { left: number; right: number; top: number; bottom: number; text: string }

const middle = (box: Box) => ({ x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 })

/** The box of an element, in the window. */
const boxOf = (one: Locator): Promise<Box> =>
  one.evaluate((element) => {
    const box = element.getBoundingClientRect()

    return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, text: (element.textContent ?? '').trim() }
  })

/** The buttons of the open sheet, in the window. */
const buttonsOf = (page: Page): Promise<Box[]> =>
  page.evaluate(() =>
    /* The sheet on top, which is the last one drawn: the question that lets a member go stands over the window „Članovi tima” (phase 3 of the
       screen „Timovi”), and the buttons of the window under it are not the sheet's. */
    [...(([...document.querySelectorAll('[role="dialog"].prompt__sheet')].at(-1))?.querySelectorAll('button') ?? [])]
      /* The way out last, as the cases take it: the cross in the corner of a sheet stands first in the document. */
      .sort((one, other) => Number(one.matches('.prompt__corner')) - Number(other.matches('.prompt__corner')))
      .map((element) => {
        const box = element.getBoundingClientRect()

        return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, text: (element.textContent ?? '').trim() }
      }),
  )

/** The words of the button of the sheet standing at a point, or nothing. */
const sheetButtonAt = (page: Page, point: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    const button = document.elementFromPoint(x, y)?.closest('[role="dialog"].prompt__sheet button')
    const top = [...document.querySelectorAll('[role="dialog"].prompt__sheet')].at(-1)

    return button === null || button === undefined || top === undefined || !top.contains(button) ? null : (button.textContent ?? '').trim()
  }, point)

/** What stands at a point and where the page is scrolled, said in words (for the sentence of a press that opened nothing). */
const sceneAt = (page: Page, point: { x: number; y: number }): Promise<string> =>
  page.evaluate(({ x, y }) => {
    const one = document.elementFromPoint(x, y)
    const words = one === null ? 'nothing' : `${one.tagName.toLowerCase()} "${(one.textContent ?? '').trim().slice(0, 30)}"`

    return `${words} at (${String(Math.round(x))}, ${String(Math.round(y))}), the page scrolled ${String(Math.round(scrollY))}px`
  }, point)

/** Presses at a point, and says what stood there at that instant. */
async function pressAt(page: Page, at: At, point: { x: number; y: number }): Promise<string> {
  const scene = await sceneAt(page, point)

  await tapAt(page, at, point)

  return scene
}

/** The press alone, for one that comes at once after another: nothing is asked of the page before it. */
async function tapAt(page: Page, at: At, point: { x: number; y: number }): Promise<void> {
  if (at.touch === true) {
    await page.touchscreen.tap(point.x, point.y)
  } else {
    await page.mouse.click(point.x, point.y)
  }
}

/**
 * THE SHEET MUST OPEN WITHIN ITS OWN TIME, and say what was pressed when it did not (review of PR 871, the case that
 * closed the page at 360px: it waited for the sheet until the 90 s of the whole case ran out, and what Playwright said
 * was „Target page, context or browser has been closed", which names nothing). 15 s is far longer than the sheet takes to
 * arrive on the slowest runner measured and far shorter than the case, so the wait that never comes fails on this
 * sentence and not on the clock of the case.
 */
const OPENS_WITHIN = 15_000

async function opened(
  page: Page,
  sheet: Sheet,
  dialog: Locator,
  pressed: string,
  point: { x: number; y: number },
): Promise<void> {
  try {
    await dialog.waitFor({ state: 'visible', timeout: OPENS_WITHIN })
  } catch {
    const now = await sceneAt(page, point).catch(() => 'the page is gone')

    throw new Error(`the press opened no sheet within ${String(OPENS_WITHIN)} ms. At the press: ${pressed}. Afterwards: ${now}`)
  }

  if (typeof sheet.loaded === 'function') {
    await expect(sheet.loaded(dialog), 'the sheet opened and what it reads never stood in it').toBeVisible({ timeout: OPENS_WITHIN })
  }
}

/**
 * WAITS FOR AN ELEMENT TO STAND STILL BEFORE A POINT IS TAKEN OFF IT (review of PR 871: the case that closed the page).
 * The editor of an event lays out late - on a loaded runner the box of its description is drawn after the page has been
 * read - so a point taken off the opener a moment too early is, by the time of the press, a point on the box above it,
 * which a finger focuses and no sheet opens. Measured under ten workers at once: the press landed on an `input` at
 * 449px of scroll, and the sentence below says so. Ten frames in a row with the same box and the same scroll; where they
 * never come the case is not measured.
 *
 * <p><b>Ten still frames are not the editor's arrival</b> (review of PR 872): on the editor of an event they came 159 to
 * 163 ms into the wait while the editor's code arrived 234 to 284 ms in, 9 runs of 9. So where a screen draws the
 * editor, the case waits for the editor itself first (`theEditorArrived`), and every point read off the page after a
 * stand still is read with no place for the editor left on it (`standStill`).
 */
const standsStill = (one: Locator): Promise<boolean> =>
  one.evaluate(
    (element) =>
      new Promise<boolean>((resolve) => {
        const started = performance.now()
        let last = ''
        let same = 0

        const look = () => {
          const box = element.getBoundingClientRect()
          const now = `${String(box.left)},${String(box.top)},${String(box.width)},${String(box.height)},${String(scrollY)}`

          same = now === last ? same + 1 : 0
          last = now

          if (same >= 10) {
            resolve(true)
          } else if (performance.now() - started > 5000) {
            resolve(false)
          } else {
            requestAnimationFrame(look)
          }
        }

        look()
      }),
  )

async function standStill(one: Locator, what: string): Promise<void> {
  if (!(await standsStill(one))) {
    throw notMeasured(`${what} kept moving for five seconds`)
  }

  expect(await one.page().locator('.md-editor--waiting').count(), `${what} stood still before the editor of a written text arrived`).toBe(0)
}

/** How long the editor's code is held back: longer than the case takes from reading the page to its first point, so a
 *  wait that is satisfied before the editor arrives is caught every time and not on a slow runner only. */
const EDITOR_LATE = 2_000

/**
 * THE EDITOR OF A WRITTEN TEXT HAS ARRIVED, asked of the editor and not of a page standing still. Its code is held back
 * (`EDITOR_LATE`) and the page read again, so the editor comes late on every runner, and the case goes on once its box
 * can be typed into and the place held for it is gone. A code never asked for after the page was read again was not
 * held back, and the case says it measured nothing.
 */
async function theEditorArrived(page: Page, sheet: Sheet): Promise<void> {
  if (sheet.editor === undefined) {
    return
  }

  let asked = 0

  await page.route('**/assets/MarkdownEditor-*.js', async (route) => {
    asked += 1
    await new Promise((done) => setTimeout(done, EDITOR_LATE))
    await route.fallback()
  })
  await page.reload()
  await settle(page, sheet.ready)
  await page.getByRole('textbox', { name: sheet.editor }).waitFor({ state: 'visible', timeout: OPENS_WITHIN })
  await expect(page.locator('.md-editor--waiting')).toHaveCount(0)

  if (asked === 0) {
    throw notMeasured('the code of the editor was not asked for after the page was read again, so it was not held back')
  }
}

/**
 * WHERE THE OPENER STANDS IN A BODY OF ANOTHER SHEET, a fresh opening press has to come more than a double click after the last
 * press at that spot: the browser counts two clicks close together as one double press (`detail` 2), which a sheet answers nothing
 * to on any control of its body since 21.12.2026 (`Prompt`). On the page itself that count is nobody's rule, so only a sheet
 * with a `before` (a window opened first) waits.
 */
async function aDoubleClickApart(page: Page, sheet: Sheet): Promise<void> {
  if (sheet.before !== undefined) {
    await page.waitForTimeout(600)
  }
}


/** Moves the opener up the window by that much: the page, or for an opener in the body of another sheet the box that sheet scrolls in,
 *  since the page under a sheet moves nothing of what stands in it. */
async function scrollUnder(page: Page, sheet: Sheet, opener: Locator, by: number): Promise<void> {
  if (sheet.before === undefined) {
    await page.evaluate((down) => window.scrollBy(0, down), by)

    return
  }

  await opener.evaluate((element, down) => {
    let box = element.parentElement

    while (box !== null && !(box.scrollHeight > box.clientHeight && ['auto', 'scroll'].includes(getComputedStyle(box).overflowY))) {
      box = box.parentElement
    }

    ;(box ?? window).scrollBy(0, down)
  }, by)
}

/**
 * TWO PRESSES THAT WERE TO COME AT ONCE, MADE AGAIN WHERE THEY DID NOT: a second press later than the half second is an
 * answer and asks nothing of the rule. On a sheet that reads, the read and then Chrome's own taking of the press stand
 * between the two (measured 24.12.2026: a tap of 2 to 12 ms came back after 479 now and then). Three late pairs in a
 * row are not a measurement, and on a sheet that reads nothing the first late one is judged by what follows, as before.
 */
async function pairAtOnce(
  page: Page,
  sheet: Sheet,
  dialog: Locator,
  what: string,
  pair: () => Promise<number>,
): Promise<void> {
  for (let attempt = 1; (await pair()) >= 450; attempt += 1) {
    if (typeof sheet.loaded !== 'function' && what === 'the second press') {
      return
    }

    if (typeof sheet.loaded !== 'function' || attempt === 3) {
      throw notMeasured(`${what} came later than half a second after the opening one`)
    }

    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
}

/** Waits for the sheet's arrival to end, so a box read off it is where it stays. */
const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().length === 0, undefined, { timeout: OPENS_WITHIN })

for (const sheet of SHEETS) {
  for (const base of sheet.at ?? SCREENS) {
    for (const at of [base, ...(base.width === 360 ? [{ ...base, touch: true }] : [])]) {
      const how = at.touch === true ? 'a finger' : 'a mouse'

      test(`${sheet.draws}: a second press from the opener at once answers nothing, later it does, by ${how}, at ${label(at)}`, async ({
        open,
      }) => {
        /* Up to three openings of the page's sheet for each of its buttons, with a wait of more than half a second. */
        test.setTimeout(90_000)
        test.skip(sheet.shut === true, 'its page is taken off the portal')

        const { page } = await open(at, sheet.path, sheet.ready, sheet.answers)
        const writes = await writesOf(page)
        const dialog = page.getByRole('dialog', { name: sheet.asks })

        if (sheet.neverAnswered !== undefined) {
          await page.route(sheet.neverAnswered, () => new Promise<void>(() => {}))
        }

        await theEditorArrived(page, sheet)
        await sheet.before?.(page)

        const opener = sheet.opener(page)

        await opener.scrollIntoViewIfNeeded()
        await standStill(opener, 'the opener')

        /* WHERE THE BUTTONS OF THE SHEET STAND, read off it once: it stands fixed in the window, so it stands
           there however the page under it is scrolled. This first opening has its own time and its own sentence too
           (review of PR 872), like every opening after it, so a sheet that never comes fails here by name and not on
           the 90 s of the whole case. */
        const first = middle(await boxOf(opener))
        let asked = 0
        const countsAReading = (request: Request) => {
          asked += new URL(request.url()).pathname.startsWith('/api/') ? 1 : 0
        }

        page.on('request', countsAReading)
        await opener.click({ timeout: OPENS_WITHIN })
        await opened(page, sheet, dialog, 'the first press on the opener, which reads where the buttons of the sheet stand', first)
        await settled(page)
        await standStill(dialog.getByRole('button').last(), 'the way out of the sheet')
        page.off('request', countsAReading)

        if (asked > 0 && sheet.loaded === undefined) {
          throw notMeasured('the sheet asks the server as it opens, and its row does not say what only the window that has read has')
        }

        const buttons = await buttonsOf(page)

        await page.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)

        if (buttons.length === 0) {
          throw notMeasured(`the sheet „${sheet.asks}" has no button`)
        }

        const reached: string[] = []

        for (const target of buttons) {
          /* THE PAGE SCROLLED SO THE OPENER'S MIDDLE STANDS UNDER THE MIDDLE OF THIS BUTTON, where a scroll can
             do that: across, the two must already overlap, and down, the page must be able to move that far. */
          await opener.scrollIntoViewIfNeeded()

          const from = await boxOf(opener)
          const aim = middle(target)
          /* Across, at the point of the opener nearest its middle that stands under the button as well: the middle where
             it does, else an end of the opener, which a hand presses as well as the middle. */
          const left = Math.max(from.left, target.left) + 2
          const right = Math.min(from.right, target.right) - 2
          const across = left <= right
          const x = across ? Math.min(Math.max(middle(from).x, left), right) : middle(from).x

          if (across) {
            await scrollUnder(page, sheet, opener, middle(from).y - aim.y)
          }

          await standStill(opener, 'the opener')

          const point = { x, y: middle(await boxOf(opener)).y }

          /* Where the scroll put the opener under something that stands fixed over the page (the head of the page on
             a telephone), a press there is not a press on the opener, so this button cannot be reached from it. */
          if (!(await opener.evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), point))) {
            continue
          }

          /* 1. TWO PRESSES ON THAT SPOT, the first opening the sheet. */
          let under: string | null = null

          await pairAtOnce(page, sheet, dialog, 'the second press', async () => {
            await aDoubleClickApart(page, sheet)

            const openedAt = performance.now()

            await opened(page, sheet, dialog, await pressAt(page, at, point), point)

            under = await sheetButtonAt(page, point)
            await tapAt(page, at, point)

            return performance.now() - openedAt
          })

          await page.waitForTimeout(150)

          await expect(dialog, `a second press on „${String(under)}" put the sheet away`).toHaveCount(1)
          expect(writes, `a second press on „${String(under)}" sent something`).toEqual([])
          await sheet.untouched?.(dialog)

          await page.keyboard.press('Escape')
          await expect(dialog).toHaveCount(0)

          if (under !== target.text) {
            continue
          }

          reached.push(target.text)

          /* 2. THE SAME TWO PRESSES, MORE THAN HALF A SECOND APART: the second is an answer. Asked of the one way
             out, whose answer is the same on every sheet and writes nothing: it puts the sheet away. */
          if (target === buttons[buttons.length - 1]) {
            await aDoubleClickApart(page, sheet)
            await opened(page, sheet, dialog, await pressAt(page, at, point), point)
            await page.waitForTimeout(LATER)
            await pressAt(page, at, point)

            await expect(dialog, `„${target.text}" pressed later did not answer`).toHaveCount(0)
          }
        }

        /* 3. A PRESS AT ONCE SOMEWHERE ELSE ON THE SHEET: the one way out, at its middle or at the middle of one of its
           ends a quarter of its width in (never a corner, which a round button does not cover and Chrome does not count
           as the button's), wherever that is more than a finger's slop from the opener. Worked out before the sheet is
           opened, from where its buttons were read, so the press is made at once and not after a reading of the page;
           and timed, because a press made later is an answer wherever it lands and would ask nothing of the place. */
        const out = buttons[buttons.length - 1]

        if (out === undefined) {
          throw notMeasured('the sheet has no way out')
        }

        await opener.scrollIntoViewIfNeeded()
        await standStill(opener, 'the opener')

        const from = await boxOf(opener)
        const height = await page.evaluate(() => innerHeight)
        const quarter = (out.right - out.left) / 4
        const away = [
          middle(out),
          { x: out.left + quarter, y: middle(out).y },
          { x: out.right - quarter, y: middle(out).y },
        ].find(
          (one) =>
            one.y < height && (one.x < from.left - 16 || one.x > from.right + 16 || one.y < from.top - 16 || one.y > from.bottom + 16),
        )

        if (away !== undefined) {
          await pairAtOnce(page, sheet, dialog, 'the press elsewhere', async () => {
            await aDoubleClickApart(page, sheet)

            const pressed = performance.now()

            await opened(page, sheet, dialog, await pressAt(page, at, middle(from)), middle(from))
            await tapAt(page, at, away)

            return performance.now() - pressed
          })

          await expect(dialog, `„${out.text}" pressed elsewhere at once did not answer`).toHaveCount(0)
        }

        /* 4. THE WORDS OF THE PAGE PRESSED, THEN THE SHEET OPENED FROM THE KEYBOARD, THEN A PRESS AT ONCE ON THE WAY
           OUT. The words stand inside the `main` of the shell, which takes the focus from a script (`tabindex="-1"`) and
           covers the whole page: a press on them must be the box of the words and not of the `main`, or every press
           above it is taken for the hand that opened the sheet. Where the way out stands within a finger's slop of the
           words, the press would be a second press from there with the right box too, and nothing is asked. */
        let afterWords = 'none'

        if (away !== undefined) {
          const heading = page.getByRole('heading', { level: 1 }).first()

          await heading.scrollIntoViewIfNeeded()
          await standStill(heading, 'the heading')

          const words = await boxOf(heading)
          const wordsAt = middle(words)
          const onWords = await heading.evaluate((element, { x, y }) => element.contains(document.elementFromPoint(x, y)), wordsAt)
          const nearWords =
            away.x >= words.left - 16 && away.x <= words.right + 16 && away.y >= words.top - 16 && away.y <= words.bottom + 16

          if (onWords && !nearWords) {
            await pressAt(page, at, wordsAt)
            await opener.scrollIntoViewIfNeeded()
            await opener.focus()
            await page.keyboard.press('Enter')

            const pressed = performance.now()

            await opened(page, sheet, dialog, 'Enter on the opener', away)
            await tapAt(page, at, away)

            if (performance.now() - pressed >= 450) {
              throw notMeasured('the press after the words came later than half a second after the sheet opened')
            }

            await expect(dialog, `„${out.text}" pressed at once after the words of the page did not answer`).toHaveCount(0)
            afterWords = 'pressed'
          }
        }

        test.info().annotations.push({ type: 'afterWords', description: afterWords })
        test.info().annotations.push({ type: 'elsewhere', description: away === undefined ? 'none' : 'pressed' })
        test.info().annotations.push({ type: 'reached', description: reached.join(', ') || 'none' })

        if (sheet.reaches !== undefined && label(base) === label(sheet.reaches) && base.height === sheet.reaches.height) {
          /* The way out among them unless the row names others, so the press made later (2) was asked on this screen
             as well. */
          for (const words of sheet.lands ?? [out.text]) {
            expect(reached, `no press of this screen landed on „${words}", so it measured nothing`).toContain(words)
          }
        }
        expect(writes).toEqual([])
      })
    }
  }
}
