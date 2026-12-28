import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { label, settle, test } from './support/harness.ts'
import type { Answers, At } from './support/harness.ts'
import { ROSTER, THE_ROSTER, THE_ROSTER_IS_READY, WHOSE_CARDS, openTheModeration } from './support/moderation.ts'

/**
 * THE CARDS OF VERIFICATION AFTER THE APPROVED DRAFT (owner, 28.11.2026; `predlozi/admin/nacrti/07-kartice.html`),
 * measured in Chrome in the windows the cards are decided in, at 360, 768 and 1280 and at 360 with the letters doubled.
 *
 * <p>What is held, each from the draft or from a rule of the portal:
 * <ul>
 * <li><b>nothing slides sideways</b> at any width (PDL P24, „bez bočnog klizanja"), and no word of a name is broken;
 * <li><b>a text shows four lines</b> at the width of a computer (O4), so the longest biography is a card of the
 * draft's size (the draft measured 125 to 206 px) and not the 822 px of a whole biography;
 * <li><b>a proposal of a team is a closed card</b> at the width of a computer (O4: „predlog tima je zatvoren red",
 * the draft: about 64 px);
 * <li><b>on a telephone the actions are in the head of every card</b> (O3), with the card folded, and the card of a
 * picture is open with its picture (P1), whose actions are in its head as well.
 * </ul>
 */

const TALL = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800"><rect width="800" height="800" fill="#4a6a8a"/></svg>`

const LONG = `Trčim od 2009. godine, kad me je drug nagovorio da probam peticu na Adi. ${'Polumaraton sam prvi put istrčao 2011. i od tada me niko nije zaustavio, a onda su počele planine i noćne trke kroz šumu. '.repeat(12)}`

const NAMES = ['Miloje Stanojlović', 'Vukašin Todorović', 'Damjan Krstić', 'Konstantin Karađorđević-Obrenović']

function row(id: number, extra: Record<string, unknown>) {
  return {
    id,
    date: '2026-07-26',
    memberNumber: String(10 + (id % 20)).padStart(6, '0'),
    who: NAMES[id % NAMES.length],
    subject: NAMES[id % NAMES.length],
    subjectId: '',
    body: '',
    kind: '',
    city: '',
    country: '',
    photoId: null,
    crop: null,
    rating: { organisation: 0, value: 0, ambience: 0 },
    link: '',
    ...extra,
  }
}

const PROFILES = [
  row(1, { queue: 'profiles', memberNumber: WHOSE_CARDS, kind: 'bio', body: 'Rekreativac iz Čačka. Trčim zbog druženja i putovanja.' }),
  row(2, { queue: 'profiles', memberNumber: WHOSE_CARDS, kind: 'bio', body: LONG }),
  row(3, { queue: 'profiles', memberNumber: WHOSE_CARDS, kind: 'photo', photoId: 9, crop: { x: 0.5, y: 0.5, size: 0.6 } }),
  row(4, { queue: 'profiles', memberNumber: WHOSE_CARDS, kind: 'bio', body: LONG, subject: 'Konstantin Karađorđević-Obrenović' }),
]

const COMMENTS = [
  row(11, {
    queue: 'comments',
    subject: 'Južni pripravnički FG maraton',
    subjectId: '7',
    body: 'Organizacija na nivou, ali startni paket je ove godine bio slabiji nego prošle.',
    rating: { organisation: 5, value: 4, ambience: 5 },
  }),
  row(12, { queue: 'comments', subject: 'Mrazaton', subjectId: '8', body: 'Odlično', rating: { organisation: 3, value: 2, ambience: 4 } }),
  row(13, { queue: 'comments', subject: 'Resolution Run', subjectId: '9', body: LONG }),
]

const TEAMS = [
  row(21, { queue: 'teams', subject: 'Timočka trkačka družina', city: 'Zaječar', country: 'RS', body: 'Devet ljudi iz Zaječara i Knjaževca, trče zajedno od 2019.' }),
  row(22, { queue: 'teams', subject: 'Moravski maratonci', city: 'Ćuprija', country: 'RS', body: 'Ćuprija, Srbija. Drugi predlog istog člana.' }),
  row(23, { queue: 'teams', subject: 'Konstantinovi Karađorđevićevski Obrenovićevci', city: 'Novi Sad', country: 'RS', body: 'Tim iz Novog Sada.' }),
]

const ANSWERS: Answers = {
  '/api/me': { role: 'superadmin', account: 41, membershipBasis: null },
  '/api/competitors': [],
  '/api/teams': [],
  '/api/roster': ROSTER,
  '/api/verification': [...PROFILES, ...COMMENTS, ...TEAMS],
}

const WIDTHS: At[] = [
  { width: 360, text: 100, height: 740 },
  { width: 768, text: 100, height: 1024 },
  /* 500px high, so the table „Takmičari” under the window is taller than it and the desktop draws its scrollbar, which the
     harness asks for (`support/harness.ts`). */
  { width: 1280, text: 100, height: 500 },
  { width: 360, text: 200, height: 740 },
]

const measured = (page: Page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll<HTMLElement>('.pending__item')]
    const heights = cards.map((one) => one.getBoundingClientRect().height)
    const broken: string[] = []

    for (const name of document.querySelectorAll('.pending__subject')) {
      const walk = document.createTreeWalker(name, NodeFilter.SHOW_TEXT)

      for (let node = walk.nextNode(); node !== null; node = walk.nextNode()) {
        for (const word of (node.textContent ?? '').matchAll(/[^\s-]+/g)) {
          const range = document.createRange()

          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)

          if (new Set([...range.getClientRects()].map((one) => Math.round(one.top / 4))).size > 1) {
            broken.push(word[0])
          }
        }
      }
    }

    /* The actions of each card: drawn, and inside the card's own head. */
    const acts = cards.map((one) => {
      const head = one.querySelector('.pending__head')
      const approve = one.querySelector<HTMLElement>('[data-key="o"]')

      return approve !== null && head !== null && head.contains(approve) && approve.getClientRects().length > 0
    })

    /* Whatever sticks out of its card. NOT the member's own control of the circle (`CropChooser`), which the card
       draws as it is (owner, P2, „Kartice verifikacije, pitanja P1 do P5"): measured on this branch, at 360 with the
       letters doubled its row „Pomeri levo i desno" stands 7 to 9 px past the card's right edge, which is that
       control's own width and the same on the member's screen. Reported as a finding of its own, not measured here. */
    const out = cards.flatMap((one) => {
      const box = one.getBoundingClientRect()

      return [...one.querySelectorAll<HTMLElement>('*')]
        .filter((inner) => inner.closest('.crop__choosing') === null)
        .filter((inner) => inner.getClientRects().length > 0)
        .filter((inner) => {
          const at = inner.getBoundingClientRect()

          return at.width > 0 && (at.right > box.right + 0.5 || at.left < box.left - 0.5)
        })
        .map((inner) => {
          const at = inner.getBoundingClientRect()

          return `${inner.tagName}.${inner.className} "${(inner.textContent ?? '').slice(0, 24)}" ${String(Math.round(at.left - box.left))}..${String(Math.round(at.right - box.right))}`
        })
    })

    return {
      heights: heights.map((one) => Math.round(one * 10) / 10),
      firstTop: Math.round(cards[0]?.getBoundingClientRect().top ?? 0),
      firstScreen: cards.filter((one) => one.getBoundingClientRect().bottom <= innerHeight).length,
      broken,
      acts,
      out,
      page: `${String(document.documentElement.scrollWidth)}/${String(document.documentElement.clientWidth)}`,
    }
  })

for (const at of WIDTHS) {
  test(`the cards of a racing profile, in their window, slide nowhere and keep their actions in their heads, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, THE_ROSTER, THE_ROSTER_IS_READY, ANSWERS)

    await page.route('**/api/verification/*/photo*', (route) =>
      route.fulfill({ status: 200, contentType: 'image/svg+xml', body: TALL }),
    )
    await openTheModeration(page)
    await settle(page, '.pending__item')

    const seen = await measured(page)

    info.annotations.push({
      type: 'measured',
      description: `profiles, ${label(at)}: cards ${seen.heights.join(', ')} px; first at ${String(seen.firstTop)}, ${String(seen.firstScreen)} in the first screen; page ${seen.page}`,
    })

    expect(seen.heights, 'the cards in the window').toHaveLength(PROFILES.length)
    expect(probe.sideways).toBe(0)
    expect(probe.widened).toBe(0)
    expect(seen.page.split('/')[0], 'the page scrolls sideways with the window open').toBe(seen.page.split('/')[1])
    expect(seen.broken).toEqual([])
    expect(seen.out).toEqual([])
    expect(seen.acts.every(Boolean), JSON.stringify(seen.acts)).toBe(true)

    if (at.text === 100 && at.width === 1280) {
      /* Four lines and „Prikaži ceo tekst": a whole biography would be hundreds of pixels more (the draft measured
         the longest card at 206 px, and the plan 822 px before it). The card of a picture is the picture's. */
      const texts = seen.heights.filter((_, card) => card !== 2)

      expect(Math.max(...texts), JSON.stringify(seen.heights)).toBeLessThanOrEqual(220)
    }
  })
}

/**
 * THE CARDS OF THE PROPOSALS OF TEAMS, EACH IN THE WINDOW OF ITS ITEM over the screen „Timovi” (phase 3 of it, 21.12.2026), which is where the
 * queue „Novi timovi” went. The same questions as above of the same card: it slides nowhere, no name is broken inside a word, and its actions
 * stand in its head. A team: the row of the name holds the symbols of 32 px, so a closed card is that row and the line under it, measured 71.3
 * px at 1280 (the draft measured 58 px with the symbols beside both lines; they stand on the line of the name here, which
 * `actionTip.geometry.ts` asks of every symbol).
 */
for (const at of WIDTHS) {
  test(`the cards of the proposals of teams, in their windows, slide nowhere and keep their actions in their heads, at ${label(at)}`, async ({ open }, info) => {
    const { page, probe } = await open(at, '/sr/administracija/timovi', '.team-table table tbody tr', ANSWERS)

    const opening = page.getByRole('button', { name: /^Odobri predlog/ })
    const count = await opening.count()

    expect(count, 'the proposals waiting in the table').toBeGreaterThan(1)

    const heights: number[] = []
    const long: number[] = []

    for (let one = 0; one < count; one += 1) {
      await opening.nth(one).click()

      const window = page.getByRole('dialog', { name: /^Predlog tima:/ })

      await window.waitFor()

      const seen = await measured(page)

      const named = await page.evaluate(() => document.querySelector('.pending__subject')?.textContent ?? '')

      heights.push(...seen.heights)

      if (named.startsWith('Konstantinovi')) {
        long.push(...seen.heights)
      }
      expect(seen.broken).toEqual([])
      expect(seen.out).toEqual([])
      expect(seen.acts.every(Boolean), JSON.stringify(seen.acts)).toBe(true)
      expect(seen.page.split('/')[0], 'the page scrolls sideways with the window open').toBe(seen.page.split('/')[1])

      /* The window is put away without a decision, so the table is as it was and the next proposal is the next of it.
         After the half second in which a second press where the window was opened from is not taken (`Prompt.tsx`): at 360px with
         the text at 200 % „Zatvori" can stand on the very spot. */
      await page.waitForTimeout(600)
      await window.getByRole('button', { name: 'Zatvori' }).click()
      await window.waitFor({ state: 'detached' })
    }

    info.annotations.push({ type: 'measured', description: `teams, ${label(at)}: cards ${heights.join(', ')} px` })
    expect(probe.sideways).toBe(0)
    expect(probe.widened).toBe(0)

    if (at.text === 100 && at.width === 1280) {
      /* In the window, which is narrower than the queue was and carries its own padding, a closed card is 8 px more than in the queue (79.3
         against 71.3, measured 21.12.2026), and the one proposal whose name is longer than the line goes on to a second line (102.3). Nothing
         is hundreds of pixels, which is what the ceiling asks. */
      expect(long.length, 'the proposal with the long name was not among the cards looked at').toBeGreaterThan(0)
      expect(Math.max(...heights.filter((one) => !long.includes(one))), JSON.stringify(heights)).toBeLessThanOrEqual(80)
      expect(Math.max(...long), JSON.stringify(heights)).toBeLessThanOrEqual(104)
    }
  })
}

/**
 * A BIOGRAPHY AND A TEAM STILL START FOLDED ON A TELEPHONE (owner, P1, „Kartice verifikacije, pitanja P1 do P5"; the
 * card of a comment alone was taken out of it, 22.12.2026, PDL „Komentari nisu redovi tabele”).
 */
test('a biography and a team start folded at 360px', async ({ open }) => {
  const at: At = { width: 360, text: 100, height: 740 }
  const profile = await open(at, THE_ROSTER, THE_ROSTER_IS_READY, ANSWERS)

  await openTheModeration(profile.page)

  const biographies = profile.page.getByRole('dialog').locator('.pending__item .pending__body')

  await expect(biographies).toHaveCount(PROFILES.filter((one) => one.kind === 'bio').length)
  await expect(biographies.filter({ visible: true })).toHaveCount(0)

  const team = await open(at, '/sr/administracija/timovi', '.team-table table tbody tr', ANSWERS)

  await team.page.getByRole('button', { name: /^Odobri predlog/ }).first().click()

  const part = team.page.getByRole('dialog', { name: /^Predlog tima:/ }).locator('.pending__card')

  await expect(part).toHaveCount(1)
  await expect(part).toBeHidden()
})
