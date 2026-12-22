/**
 * C5: A NEW PRICE ON THE PRICE LIST REACHES THE SLIP (predlog e2e, phase 2, „članarina, uplate i cenovnik"): written on
 * one screen by the superadmin, read on two others, under the member's reading and the administration's.
 *
 * <p><b>A PROJECT OF ITS OWN, AND THE LAST OF THE ONES THAT READ A PRICE</b> (`the-price` in `playwright.config.ts`): this
 * case changes the row of the price list in force, which every other case that pays or reads what a member owes reads
 * too, and the stack is one for the whole run. So the project depends on every other project of the run, and the case
 * that stops the stack depends on it. The price is put back in `finally`, and the case asks the server that it is back.
 *
 * <p><b>Why the race is not measured by a mutation of the dependency</b>: the suite runs on one worker
 * (`workers: 1`, `fullyParallel: false`), so no two cases ever run at once, and taking the dependency away only moves
 * this case earlier in the run, where the price is back before the next case reads it. The dependency is what keeps it
 * so on the day the suite is given a second worker. What IS measured is the putting back: a case that left the new price
 * standing fails here, on the server's own answer, and not in whichever case read it next.
 *
 * <p><b>The owner's decisions this case holds</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>„Izmena reda cenovnika važi unapred; evidentirane uplate se ne diraju.": a member who owes is asked the new
 *       price, and a member who paid before stays a member of the season he paid for.</li>
 *   <li>„Evri i dinari se kucaju slobodno i nezavisno.": both are changed, each by its own amount, and each is read on
 *       the side of its own money.</li>
 *   <li>„Periodi su stalni: redovi se ne dodaju i ne brišu, menjaju se samo cene i nazivi perioda.": the row is the
 *       one in force on the day, found by its days and never by a key written here.</li>
 *   <li>ADL, the route that writes „ćutke zanemaruje ključ koji ne poznaje": every key of the body the screen sends is
 *       read back from `GET /api/pricing`.</li>
 * </ul>
 *
 * <p><b>What this case does not reach, written here as a boundary:</b> the amount of a payment booked before the change.
 * Before phase 5d no route and no screen served it (`GET /api/payments` listed only those who owe, and a statement's line is
 * the bank's amount, not the booking's). Since then `GET /api/roster` serves the payments of a member with their amounts
 * (`RosterApi.Paid`), which this case does not read yet, so „evidentirane uplate se ne diraju" is still held by the backend's own
 * suite, and here only as the member who paid before staying a member of his season.
 */
import { expect, test } from '@playwright/test'
import { THE_SLIP_IS_DRAWN_ON } from './support/league.ts'
import { aFeeMember, bookHisFee, hisRecord, theRowInForceOn, thePriceList, theSeasonOnSale, type PriceRow } from './support/fee.ts'
import {
  anAmount,
  hisDueOrNone,
  hisMembership,
  startingWith,
  theBodyOf,
  theCodeOf,
  theCodesAmount,
  theExpectedOnTheList,
  thePaymentPanel,
  theSlipSays,
  typeInto,
} from './support/feeScreens.ts'
import { whatItSaid } from './support/answers.ts'
import { aVisitorWith, open } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { theCodeIn, theFieldsOf } from './support/qr.ts'
import { theCellUnder, theRowWith } from './support/reading.ts'
import { theRosterScreen } from './support/roster.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { words } from './support/words.ts'

const day = theDay()
const theSlipIsDrawn = THE_SLIP_IS_DRAWN_ON[day]

if (theSlipIsDrawn === undefined) {
  throw notMeasured(`${day} is a day of the suite and THE_SLIP_IS_DRAWN_ON does not name it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** What the route keeps of a row, the three things its form writes. */
const written = (row: PriceRow | undefined) => (row === undefined ? undefined : { label: row.label, eur: row.eur, rsd: row.rsd })

test('C5: the superadmin changes the price of the period in force, and the slip of a member of Serbia and the screen Takmičari ask the new one, in each money, while a member who paid before keeps his season', async ({ browser }) => {
  test.setTimeout(300_000)

  const admin = Person.fromTheSessionIn(state.backend, state.roles.superadmin ?? '')
  const season = await theSeasonOnSale(admin)
  const inForce = theRowInForceOn(await thePriceList(state), day)
  const before = written(inForce)

  if (before === undefined || inForce.rsd === null) {
    throw notMeasured(`the period in force on ${day} has no price in dinars: ${JSON.stringify(inForce)}`)
  }

  /* EACH MONEY BY AN AMOUNT OF ITS OWN, so a figure written to the other side is a figure nobody expects. */
  const newEur = inForce.eur + 7
  const newRsd = inForce.rsd + 1130
  const ofSerbia = await aFeeMember(state, 'Novacena', { from: 'RS', paid: 'never' })
  const abroad = await aFeeMember(state, 'Novacenaeur', { from: 'abroad', paid: 'never' })
  const paidBefore = await aFeeMember(state, 'Platioranije', { from: 'RS', paid: 'never' })

  await bookHisFee(admin, paidBefore.firstName)

  const desk = await aVisitorWith(browser, state, state.roles.superadmin)
  const his = await aVisitorWith(browser, state, ofSerbia.session)

  try {
    await withVisits([desk, his], async () => {
      await open(desk, `${state.portal}/sr/administracija/cenovnik`)

      const table = desk.page.getByRole('table', { name: words('admin.pricing'), exact: true })

      await press(theRowWith(table, inForce.label).getByRole('button', { name: words('admin.form.openNamed', { name: inForce.label }), exact: true }))
      await typeInto(desk.page.getByLabel(startingWith(words('admin.field.eur'))), String(newEur))
      await typeInto(desk.page.getByLabel(startingWith(words('admin.field.rsd'))), String(newRsd))

      const [answered] = await Promise.all([
        desk.page.waitForResponse((one) => /^\/api\/pricing\/[^/]+$/.test(new URL(one.url()).pathname) && one.request().method() === 'PUT'),
        press(desk.page.getByRole('button', { name: words('form.submit'), exact: true })),
      ])

      expect(answered.status(), `what PUT /api/pricing answered: ${await whatItSaid(answered)}`).toBeLessThan(300)
      expect(new URL(answered.url()).origin, 'the price did not go through nginx').toBe(new URL(state.portal).origin)
      expect(new URL(answered.url()).pathname, 'the screen wrote another row than the one opened').toBe(`/api/pricing/${inForce.key}`)
      /* THE TABLE OF THE PRICE LIST DRAWS THE NEW PRICES, each under its own money, once the editor is left. */
      await press(desk.page.getByRole('button', { name: words('admin.form.back'), exact: true }))
      await shown(table)

      const figure = (written: string) => Number(written.replace(/\./g, '').replace(',', '.'))
      const hisRow = theRowWith(table, inForce.label)

      expect(figure(await theCellUnder(table, hisRow, 'EUR')), 'the price list does not draw the new price in euro').toBe(newEur)
      expect(figure(await theCellUnder(table, hisRow, 'RSD')), 'the price list does not draw the new price in dinars').toBe(newRsd)

      /* EVERY KEY THE SCREEN SENT IS ONE THE ROUTE KEPT, read back from the served list, key by key. */
      const sent = theBodyOf(answered.request(), `PUT /api/pricing/${inForce.key}`)
      const now = (await thePriceList(state)).find((row) => row.key === inForce.key)

      expect(Object.keys(sent).length, 'the price carried no key').toBeGreaterThan(0)

      for (const [key, value] of Object.entries(sent)) {
        expect(now !== undefined && key in now ? Reflect.get(now, key) : undefined, `the route did not keep ${key} as the screen sent it`).toEqual(value)
      }

      expect(written(now), 'the row in force does not hold the prices typed, each in its own money').toEqual({ label: inForce.label, eur: newEur, rsd: newRsd })

      /* THE SCREEN TAKMIČARI asks the new price, of each member in his own money: the dinars of a member of Serbia, the
         euro and the processing fee of a member from abroad. */
      const processing = (await thePriceList(state)).find((row) => row.kind === 'fee')?.eur ?? Number.NaN

      expect((await hisDueOrNone(admin, ofSerbia)).expected, 'the server expects of a member of Serbia another amount than the new price').toBe(newRsd)
      expect((await hisDueOrNone(admin, abroad)).expected, 'the server expects of a member from abroad another amount than the new price and the fee').toBe(newEur + processing)
      await theRosterScreen(desk, state)
      expect(await theExpectedOnTheList(desk.page, ofSerbia), 'the screen Takmičari shows a member of Serbia another amount than the new price').toEqual({ figure: newRsd, currency: 'RSD' })
      expect(await theExpectedOnTheList(desk.page, abroad), 'the screen Takmičari shows a member from abroad another amount than the new price and the fee').toEqual({
        figure: newEur + processing,
        currency: 'EUR',
      })

      /* THE SLIP, WHERE THE DAY DRAWS ONE: its written amount and its code ask the new price. */
      if (theSlipIsDrawn) {
        await hisMembership(his, state)

        const panel = thePaymentPanel(his.page, true)

        expect(anAmount((await theSlipSays(panel))[words('membership.amountLabel')]), 'the slip asks another amount than the new price').toEqual({ figure: newRsd, currency: 'RSD' })
        expect(theCodesAmount(theFieldsOf(await theCodeIn(theCodeOf(panel))).I), 'the code asks another amount than the new price').toBe(newRsd)
      }

      /* A MEMBER WHO PAID BEFORE keeps the season he paid for. */
      expect(await hisRecord(paidBefore.person), 'a member who paid before the change is no longer a member of his season').toMatchObject({ active: true, membershipSeason: season })

      quiet(desk, 'the superadmin changed a price')
      quiet(his, 'a member read his slip')
    })
  } finally {
    /* THE PRICE IS PUT BACK, whatever happened above, and the server is asked that it is. */
    await admin.send('PUT', `/api/pricing/${inForce.key}`, before)
  }

  expect(written((await thePriceList(state)).find((row) => row.key === inForce.key)), 'the price of the period in force was not put back').toEqual(before)
})
