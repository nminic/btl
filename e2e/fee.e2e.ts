/**
 * C1, C2, C3 AND C6: THE FEE, FROM WHAT A MEMBER IS ASKED TO SEND TO WHAT THE ADMINISTRATION BOOKS (predlog e2e, phase
 * 2, „članarina, uplate i cenovnik"). C5, the price list, is a project of its own (`pricing.e2e.ts`), because it changes
 * a price every other case reads.
 *
 * <p>Each case makes its own members (`support/fee.ts`) and asserts about them and nothing else. What a case needs to
 * stand before it measures (a member with a number and no season on sale, a member with a balance) is made through the
 * routes; what is measured goes through the screens.
 *
 * <p><b>The owner's decisions these cases hold</b>, by the words they are found with in PDL:
 * <ul>
 *   <li>„Poziv na broj je `YYYYNNNNNN`." (20.10.2026), the owner's „neka sifra uplate bude formata YYYYNNNNNN gde ne
 *       YYYY godina, a NNNNNN clanski broj": always ten digits, the season and then the number with its noughts.</li>
 *   <li>„Prvu članarinu nov član plaća bez poziva na broj.": the slip and the code of somebody with no number carry
 *       everything but the reference.</li>
 *   <li>„Način plaćanja zavisi od države člana, do daljnjeg." and „QR kod postoji samo za uplate iz Srbije.": a member of
 *       Serbia is drawn the slip and its code and no PayPal, a member from abroad PayPal and no code.</li>
 *   <li>„Uplatnica dobija polje PLATIOCA" (23.09.2026): the code names who pays.</li>
 *   <li>„Balans umanjuje uplatnicu, a troši se tek kad uplata stigne." (26.09.2026): the code is minted on the fee less
 *       the balance.</li>
 *   <li>„Sezona se otvara 15. oktobra, ne 1. oktobra." (29.09.2026): on 30.09.2026 nothing is sold and no slip is drawn
 *       (`THE_SLIP_IS_DRAWN_ON`), while the server already prices the season and the administration may book it, which
 *       is not a fault and is not asserted against.</li>
 *   <li>„Članstvo i takmičarski status su dve stvari." … „članstvo proizvodi dejstvo po evidentiranoj uplati": the
 *       number and the season follow the booking, under the member's own reading.</li>
 *   <li>ADL, the route that writes „ćutke zanemaruje ključ koji ne poznaje; spoj ključa sa ekrana i ključa koji ruta
 *       čita drži test, ne ruta": every key of the body a screen sends is read back from the route.</li>
 *   <li>C3: „Uplata bez poziva na broj knjiži se sama po imenu" only for a member with a number, so „Prijavljen koji još
 *       nema članski broj se po imenu ne knjiži sam; njegova uplata ostaje predlog sa „Potvrdi”."; „Stavka koja nije
 *       članarina (donacija, uplatilac nije član, povraćaj) zatvara se dugmetom „Nije članarina", bez knjiženja"; and „sa
 *       dinarske stavke izvoda ne knjiži se članu koji plaća u evrima".</li>
 *   <li>C6: „Oslobođenje se odobrava za svaku sezonu posebno, nikad zauvek.", the window „Odobri oslobođenje od
 *       članarine za sezonu {godina}?" and „Oslobođenje je upisano.", and „Prozor za potvrdu storna glasi po osnovu:".</li>
 * </ul>
 *
 * <p><b>THE TRAIL OF AN EXEMPTION IS NOT MEASURED HERE, and that is a boundary, not a pass</b> (the coordinator's choice,
 * 08.12.2026, his reasoning and not a decision of the owner's). ADL „Trag ko je odobrio ide uz svaku radnju koja prašta
 * novac" asks that an exemption carries who granted it and when; but the server takes both from the session of whoever
 * asks (`GrantingASeason`), no route serves them and no screen reads them, so between a screen and the server there is
 * nothing to hold. The proposal's sentence for C6, „ekran mora da ga traži i pošalje", does not describe the portal and
 * was wrong: the body of `POST /api/memberships` is `{competitorId, ground}` and the row's is `{basis, season}`, and
 * neither names a person or an instant.
 *
 * <p><b>C6 CANNOT TELL „THE SEASON HE TICKED" FROM „THE SEASON ON SALE", and that is a boundary, not a pass</b> (PENDING,
 * PR 898, low; my reasoning, not the owner's). The row of the members' table drew the exemption for `granting(open.season)`
 * where the screen could have drawn it for another season, and swapping the one for `granting(season)` in its `MemberRow.tsx`
 * is, by the reading of the days and NOT BY A RUN, not told apart on any day of the suite: a frozen season, the only other one the box could name, does not exist on
 * 30.09.2026, 22.11.2027 or 15.03.2027 (2027 freezes on 01.01.2028), so on each of them the two values are the same.
 *
 * <p><b>What these cases do not reach either:</b> PayPal's own page and a card; „Odobri iz balansa" and the reduced
 * amount it asks about (the balance is measured only on the slip); a statement line „Već evidentirano" and its
 * „Potvrdi" (C3 measures the four ways a line is not booked by itself, and the one booked); the renewal window and a
 * shut running season (C4, phase 3); the English screens; and widths other than the browser's own.
 */
import { expect, test, type Locator, type Page } from '@playwright/test'
import { THE_CATEGORY_IS_CHOSEN_ON, THE_SLIP_IS_DRAWN_ON, aMark, dayFrom } from './support/league.ts'
import { THE_WINDOW_IS_OPEN_ON } from './support/seed.ts'
import { aFeeMember, aMemberWithABalance, hisRecord, theRowInForceOn, thePriceList, theSeasonOnSale, type FeeMember } from './support/fee.ts'
import { aVisitorWith, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { theInboxOf } from './support/profile.ts'
import { anAmount, hisDue, hisDueOrNone, hisMembership, typeInto, theBodyOf, theCodeOf, theCodesAmount, theOrderOf, thePaymentPanel, theSlipSays } from './support/feeScreens.ts'
import { theAccountMenu } from './support/signingIn.ts'
import { theCodeIn, theFieldsOf } from './support/qr.ts'
import { literally, theRowWith } from './support/reading.ts'
import { hisRowOnTheRoster, theRosterScreen, theWindow } from './support/roster.ts'
import { whatItSaid } from './support/answers.ts'
import { aStatement } from './support/statement.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { press, quiet, shown, withVisits } from './support/visits.ts'
import { noticeWords, words } from './support/words.ts'

const day = theDay()
const theSlipIsDrawn = THE_SLIP_IS_DRAWN_ON[day]
const theCategoryIsChosen = THE_CATEGORY_IS_CHOSEN_ON[day]

if (theSlipIsDrawn === undefined || theCategoryIsChosen === undefined) {
  throw notMeasured(`${day} is a day of the suite and the tables of the slip and of the category do not both name it`)
}

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

const theSuperadminOf = (on: State) => Person.fromTheSessionIn(on.backend, on.roles.superadmin ?? '')

/** The value a copy field of PayPal shows under its label. */
async function theCopyFieldUnder(panel: Locator, label: string): Promise<string> {
  const labelled = panel.getByText(label, { exact: true })

  await expect(labelled, `PayPal has no field „${label}"`).toHaveCount(1)

  return labelled.evaluate((one) => (one.nextElementSibling?.querySelector('.pay__link')?.textContent ?? '').trim())
}

test.describe('C1: what a member who owes the season is asked to send, and the category he chooses', () => {
  test('C1: a member of Serbia with no number is drawn the slip and its code for the price in force, a member abroad PayPal, and a member with a number and a balance the reference and the fee less the balance', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const inForce = theRowInForceOn(await thePriceList(state), day)
    const ofSerbia = await aFeeMember(state, 'Uplatnica', { from: 'RS', paid: 'never' })
    const abroad = await aFeeMember(state, 'Inostranstvo', { from: 'abroad', paid: 'never' })
    const withABalance = theSlipIsDrawn ? await aMemberWithABalance(state, 'Balans') : null
    const visits = [ofSerbia, abroad, ...(withABalance === null ? [] : [withABalance.member])].map(
      async (member) => [member, await aVisitorWith(browser, state, member.session)] as const,
    )
    const opened = await Promise.all(visits)

    await withVisits(
      opened.map(([, visit]) => visit),
      async () => {
        for (const [member, visit] of opened) {
          await hisMembership(visit, state)

          const neverPaid = member.memberNumber === null
          const panel = thePaymentPanel(visit.page, neverPaid)

          await shown(panel, `„Moja članarina" of ${member.name} has no panel of the payment`)

          if (!theSlipIsDrawn) {
            /* NOTHING IS SOLD ON THIS DAY (PDL „Sezona se otvara 15. oktobra, ne 1. oktobra."): the shut panel's sentence,
               and no slip, no code and no PayPal. */
            await expect(panel.getByText(words('membership.renewalShut'), { exact: true })).toBeVisible()
            await expect(panel.getByRole('heading', { name: words('membership.payNow'), exact: true })).toHaveCount(0)
            await expect(theCodeOf(panel)).toHaveCount(0)
            await expect(panel.getByRole('heading', { name: words('membership.paypal'), exact: true })).toHaveCount(0)
            quiet(visit, `${member.name} read „Moja članarina"`)
            continue
          }

          await expect(panel.getByRole('heading', { level: 2 }), 'the panel names another season than the server sells').toHaveText(
            words(neverPaid ? 'membership.firstPayment' : 'membership.renewal', { season }),
          )
        }

        if (!theSlipIsDrawn) {
          return
        }

        /* A MEMBER OF SERBIA WITH NO NUMBER: the slip in dinars, for the period in force, with no reference anywhere. */
        const [, hisVisit] = opened[0] ?? []

        if (hisVisit === undefined || inForce.rsd === null) {
          throw notMeasured(`no visit of ${ofSerbia.name}, or the period in force has no price in dinars`)
        }

        const hisPanel = thePaymentPanel(hisVisit.page, true)
        const hisSlip = await theSlipSays(hisPanel)

        expect(anAmount(hisSlip[words('membership.amountLabel')]), 'the slip of a member of Serbia asks another amount than the period in force').toEqual({
          figure: inForce.rsd,
          currency: 'RSD',
        })
        expect(Object.keys(hisSlip), 'the slip of somebody with no number has a row „Poziv na broj"').not.toContain(words('membership.reference'))
        await expect(hisPanel.getByRole('heading', { name: words('membership.paypal'), exact: true }), 'a member of Serbia is drawn PayPal').toHaveCount(0)

        const hisCode = theFieldsOf(await theCodeIn(theCodeOf(hisPanel)))

        expect(hisCode.I === undefined ? undefined : theCodesAmount(hisCode.I), 'the code asks another amount than the slip').toBe(inForce.rsd)
        expect(hisCode.P, 'the code names another payer').toBe(ofSerbia.name)
        expect(hisCode.RO, 'the code of somebody with no number carries a reference').toBeUndefined()
        expect(hisCode.R, 'the code names another account than the slip').toBe(hisSlip[words('membership.account')])
        expect(hisCode.S, 'the code says another purpose than the slip').toBe(hisSlip[words('membership.purposeLabel')])
        expect(hisCode.K).toBe('PR')

        /* A MEMBER FROM ABROAD: PayPal, in euro, the period in force and the processing fee together (owner, 27.09.2026,
           „cena ostaje 35, clan salje 38"), and no code at all. His fee is the server's processing row, read off the list. */
        const [, abroadVisit] = opened[1] ?? []

        if (abroadVisit === undefined) {
          throw notMeasured(`no visit of ${abroad.name}`)
        }

        const abroadPanel = thePaymentPanel(abroadVisit.page, true)
        const processing = (await thePriceList(state)).find((row) => row.kind === 'fee')

        await expect(abroadPanel.getByRole('heading', { name: words('membership.paypal'), exact: true }), 'a member from abroad is not drawn PayPal').toBeVisible()
        expect(
          Number((await theCopyFieldUnder(abroadPanel, words('membership.paypalAmountLabel'))).replace(/\./g, '').replace(',', '.')),
          'PayPal asks a member from abroad another amount than the period in force and the processing fee',
        ).toBe(inForce.eur + (processing?.eur ?? Number.NaN))
        await expect(theCodeOf(abroadPanel), 'a member from abroad is drawn the code of a Serbian slip').toHaveCount(0)
        await expect(abroadPanel.getByRole('heading', { name: words('membership.payNow'), exact: true }), 'a member from abroad is drawn the slip').toHaveCount(0)
        await expect(abroadPanel.getByText(words('membership.paypalNoteLabel'), { exact: true }), 'PayPal of somebody with no number asks for a reference').toHaveCount(0)

        /* A MEMBER OF SERBIA WITH A NUMBER AND A BALANCE: the reference is the season and his number, ten digits, on the
           slip and in the code alike, and both ask the price less the balance (PDL, 26.09.2026). */
        const [, balanceVisit] = opened[2] ?? []

        if (balanceVisit === undefined || withABalance === null || withABalance.member.memberNumber === null) {
          throw notMeasured('no visit of the member with a balance, or he has no number')
        }

        const balancePanel = thePaymentPanel(balanceVisit.page, false)
        const balanceSlip = await theSlipSays(balancePanel)
        const reference = `${String(season)}${withABalance.member.memberNumber}`
        const toTransfer = inForce.rsd - withABalance.balance

        expect(reference, 'the reference this case expects is not ten digits').toMatch(/^\d{10}$/)
        expect(balanceSlip[words('membership.reference')], 'the slip names another reference than the season on sale and his number').toBe(reference)
        expect(anAmount(balanceSlip[words('membership.amountLabel')]), 'the slip of a member with a balance does not ask the price less it').toEqual({
          figure: toTransfer,
          currency: 'RSD',
        })
        /* WHY THE SLIP ASKS LESS, said with the two amounts, which add back up to the price (owner, 25.10.2026). */
        const [before, between, after] = words('membership.fromTheBalance', { fromTheBalance: '\u0000', toTransfer: '\u0000' }).split('\u0000')
        const why = new RegExp(`^${literally(before ?? '')}(.+)${literally(between ?? '')}(.+)${literally(after ?? '')}$`)
        const said = balancePanel.getByText(why)

        await expect(said, 'the panel does not say why the slip asks less than the price').toHaveCount(1)

        const [, covered, left] = why.exec((await said.textContent()) ?? '') ?? []

        expect([anAmount(covered), anAmount(left)], 'the sentence about the balance says other amounts than the balance and the slip').toEqual([
          { figure: withABalance.balance, currency: 'RSD' },
          { figure: toTransfer, currency: 'RSD' },
        ])

        const balanceCode = theFieldsOf(await theCodeIn(theCodeOf(balancePanel)))

        expect(balanceCode.RO, 'the code carries another reference than the slip').toBe(reference)
        expect(balanceCode.I === undefined ? undefined : theCodesAmount(balanceCode.I), 'the code asks another amount than the slip').toBe(toTransfer)
        expect(balanceCode.P, 'the code names another payer').toBe(withABalance.member.name)

        for (const [member, visit] of opened) {
          quiet(visit, `${member.name} read „Moja članarina"`)
        }
      },
    )
  })

  test('C1: the category is chosen on „Moja članarina" where the day leaves it open, every key the screen sends is one the route keeps, and where it is shut nothing can be sent', async ({ browser }) => {
    test.setTimeout(180_000)

    const member = await aFeeMember(state, 'Kategorija', { from: 'RS', paid: 'never' })
    const visit = await aVisitorWith(browser, state, member.session)

    await withVisits([visit], async () => {
      await hisMembership(visit, state)

      const byAge = visit.page.getByRole('radio', { name: words('membership.ageBand'), exact: true })
      const beginners = visit.page.getByRole('radio', { name: words('membership.firstSeasonBand'), exact: true })

      /* HE REGISTERED AS A BEGINNER, so the box opens on the beginners' category, off the server's answer. */
      await expect(beginners, 'a member who registered as a beginner is not drawn the beginners\' category').toBeChecked()

      if (!theCategoryIsChosen) {
        await expect(byAge, `the category is shut on ${day} and the screen offers it`).toBeDisabled()
        await expect(beginners, `the category is shut on ${day} and the screen offers it`).toBeDisabled()
        quiet(visit, 'a member read a shut choice of category')

        return
      }

      const [answered] = await Promise.all([
        visit.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/me/category' && one.request().method() === 'PUT'),
        press(byAge),
      ])

      expect(answered.status(), `what PUT /api/me/category answered: ${await whatItSaid(answered)}`).toBeLessThan(300)
      expect(new URL(answered.url()).origin, 'the choice did not go through nginx').toBe(new URL(state.portal).origin)

      /* EVERY KEY THE SCREEN SENT IS ONE THE ROUTE KEPT (ADL, „spoj ključa sa ekrana i ključa koji ruta čita drži test, ne
         ruta"): read back from the route the member reads his choice from, key by key, as the screen sent it. */
      const sent: unknown = answered.request().postDataJSON()

      if (typeof sent !== 'object' || sent === null || Array.isArray(sent)) {
        throw notMeasured(`the body of PUT /api/me/category could not be read as an object: ${String(answered.request().postData())}`)
      }

      expect(Object.keys(sent).length, 'the choice of category carried no key').toBeGreaterThan(0)

      const kept: unknown = (await member.person.send('GET', '/api/me/category')).json()

      for (const [key, value] of Object.entries(sent)) {
        expect(typeof kept === 'object' && kept !== null && key in kept ? Reflect.get(kept, key) : undefined, `the route did not keep ${key} as the screen sent it`).toEqual(value)
      }

      expect(Reflect.get(sent, 'firstSeason'), 'pressing the age band sent another wish than the age band').toBe(false)

      /* AND THE SCREEN DRAWS IT AGAIN after a load, off the server and not off what the visit remembers. */
      await hisMembership(visit, state)
      await expect(byAge, 'after a load the screen does not draw the category he chose').toBeChecked()
      quiet(visit, 'a member chose his category')
    })
  })
})

/** Whether a member's account menu offers his public profile, which is offered only to a member who has paid (`accountMenuFor`). */
async function theMenuOffersHisProfile(page: Page): Promise<boolean> {
  await press(theAccountMenu(page))

  const offered = await page.getByRole('link', { name: words('nav.myProfile'), exact: true }).count()

  await page.keyboard.press('Escape')

  return offered > 0
}

/**
 * The table of the screen Takmičari, on „Svi takmičari”, searched for `search`, and the row of `member` in it, which is not the first.
 * „NOT THE FIRST” HOLDS BECAUSE OF HOW THE SCREEN ORDERS (`inTheOrderOfAll`, owner, 19.12.2026): by member number, and the
 * registrations with no number last, the newest first. A case that makes two with no number therefore makes the one it presses
 * on BEFORE the other, so the other is the one on the first row.
 */
async function hisRowAmongTheMembers(visit: Visit, search: string, member: FeeMember): Promise<Locator> {
  const table = await theRosterScreen(visit, state, search)
  const row = theRowWith(table, member.name)

  await expect(row, `the table of the screen Takmičari has no single row of ${member.name}`).toHaveCount(1)
  expect((await theOrderOf(table, search)).findIndex((one) => one.includes(member.name)), 'his row is the first of the competitors found').toBeGreaterThan(0)

  return row
}

/** The membership box of the season on sale on a row opens the window „Aktiviranje članstva”, which is where a payment is booked. */
async function opensTheActivation(page: Page, row: Locator, member: FeeMember, season: number): Promise<Locator> {
  await press(row.getByRole('checkbox', { name: words('rosterScreen.membershipOf', { season, name: member.name }), exact: true }))

  const sheet = theWindow(page, words('rosterScreen.activateTitle', { season }))

  await shown(sheet, 'the box of the membership opened no window of the activation')

  return sheet
}

/** How many times a subject stands in a member's inbox. */
const timesIn = async (person: Person, subject: string) => (await theInboxOf(person)).filter((one) => one === subject).length

test.describe('C2: the administration books a payment and the member is a member, under his own reading', () => {
  test('C2: on the screen Takmičari the superadmin books what a member of Serbia owes, and he alone gets a number and the season on sale', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const mark = `Uplata${aMark()}`
    /* HIS ROW IS NEVER THE FIRST: somebody of the same search is made AFTER him, and the screen lists a registration with no number
       newest first, so that one stands on the first row. */
    const member = await aFeeMember(state, `${mark}B`, { from: 'RS', paid: 'never' })
    const first = await aFeeMember(state, `${mark}A`, { from: 'RS', paid: 'never' })
    const due = await hisDueOrNone(admin, member)
    const desk = await aVisitorWith(browser, state, state.roles.superadmin)
    const his = await aVisitorWith(browser, state, member.session)

    await withVisits([desk, his], async () => {
      await hisMembership(his, state)
      expect(await theMenuOffersHisProfile(his.page), 'a member who has never paid is offered his public profile').toBe(false)

      const row = await hisRowAmongTheMembers(desk, mark, member)
      const sheet = await opensTheActivation(desk.page, row, member, season)

      await typeInto(sheet.getByLabel(words('verification.paidIn', { currency: due.currency }), { exact: true }), String(due.expected))

      const [answered] = await Promise.all([
        desk.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/payments' && one.request().method() === 'POST'),
        press(sheet.getByRole('button', { name: words('verification.activate'), exact: true })),
      ])
      const sent = theBodyOf(answered.request(), 'POST /api/payments')

      expect(answered.status(), `what POST /api/payments answered: ${await whatItSaid(answered)}`).toBe(201)
      expect(new URL(answered.url()).origin, 'the booking did not go through nginx').toBe(new URL(state.portal).origin)
      expect(sent.competitorId, 'the row booked somebody else than the member it was pressed on').toBe(due.competitorId)
      expect(sent.received, 'the row sent another amount than was typed').toBe(due.expected)

      /* UNDER HIS OWN READING: a number, the season the server sells, and the menu of a member who has paid. */
      const booked: unknown = await answered.json()
      const hisNow = await hisRecord(member.person)

      expect(hisNow.memberNumber, 'the member was not given a number').toMatch(/^\d{6}$/)
      expect(typeof booked === 'object' && booked !== null && 'memberNumber' in booked ? booked.memberNumber : undefined).toBe(hisNow.memberNumber)
      expect(hisNow.active, 'a member whose payment was booked is not active').toBe(true)
      expect(hisNow.membershipSeason, 'the payment bought another season than the one on sale').toBe(season)

      await hisMembership(his, state)
      await expect(his.page.getByText(words('membership.paidFor', { season }), { exact: true }), '„Moja članarina" does not say the season on sale is paid').toBeVisible()
      expect(await theMenuOffersHisProfile(his.page), 'a member who has paid is not offered his public profile').toBe(true)

      /* THE ONE BESIDE HIM IS UNTOUCHED: still owing, with no number. */
      expect((await hisRecord(first.person)).memberNumber, 'the member beside him on the screen was given a number').toBeUndefined()
      expect(await hisDue(admin, first), 'the member beside him on the screen no longer owes').toBeDefined()
      expect(await hisDue(admin, member), 'a member who has paid still owes the season on sale').toBeUndefined()

      quiet(desk, 'the superadmin booked a payment')
      quiet(his, 'the member read his membership')
    })
  })

  test('C2: on the row of a member with a number the superadmin records his payment, and he is told and is a member of the season on sale', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const mark = `Red${aMark()}`
    const other = await aFeeMember(state, `${mark}A`, { from: 'abroad', paid: 'lapsed' })
    const member = await aFeeMember(state, `${mark}B`, { from: 'abroad', paid: 'lapsed' })
    const due = await hisDueOrNone(admin, member)
    const told = await timesIn(member.person, noticeWords('membership', 'paymentRecorded.subject'))
    /* Counted before and not taken to be none: both were paid for once by the seed, and that payment told each of them too. */
    const otherTold = await timesIn(other.person, noticeWords('membership', 'paymentRecorded.subject'))
    const desk = await aVisitorWith(browser, state, state.roles.superadmin)

    await withVisits([desk], async () => {
      const row = await hisRowAmongTheMembers(desk, mark, member)

      const sheet = await opensTheActivation(desk.page, row, member, season)

      await typeInto(sheet.getByLabel(words('verification.paidIn', { currency: due.currency }), { exact: true }), String(due.expected))

      /* THE ONE ROUTE THAT BOOKS A PAYMENT IS `POST /api/payments` since phase 5d (owner, 22.12.2026, Q3), which names the
         member in its BODY and no longer in its address: so the member is asked of the body, and the address is the one route. */
      const [answered] = await Promise.all([
        desk.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/payments' && one.request().method() === 'POST'),
        press(sheet.getByRole('button', { name: words('verification.activate'), exact: true })),
      ])
      const sent = theBodyOf(answered.request(), 'the payment on the row')

      expect(answered.status(), `what the payment on the row answered: ${await whatItSaid(answered)}`).toBeLessThan(300)
      expect(sent.competitorId, 'the row recorded the payment of another member').toBe(due.competitorId)
      expect(sent.received, 'the row sent another amount than was typed').toBe(due.expected)
      await shown(desk.page.getByText(words('admin.paymentRecorded'), { exact: true }))

      const hisNow = await hisRecord(member.person)

      expect(hisNow.active, 'a member whose payment was recorded is not active').toBe(true)
      expect(hisNow.membershipSeason, 'the payment bought another season than the one on sale').toBe(season)
      expect(hisNow.memberNumber, 'recording a payment gave him another number').toBe(member.memberNumber)
      expect(await timesIn(member.person, noticeWords('membership', 'paymentRecorded.subject')), 'the member is not told, once, that his payment was recorded').toBe(told + 1)

      /* THE OTHER MEMBER OF THE SAME SEARCH IS UNTOUCHED, and is told nothing. */
      expect((await hisRecord(other.person)).active, 'the other member of the search became active').toBe(false)
      expect(await timesIn(other.person, noticeWords('membership', 'paymentRecorded.subject')), 'the other member was told of a payment').toBe(otherTold)

      quiet(desk, 'the superadmin recorded a payment on a member\'s row')
    })
  })
})

/** The window „Import izvoda” of the screen Takmičari, opened over the screen read afresh. */
async function opensTheStatement(visit: Visit): Promise<Locator> {
  await theRosterScreen(visit, state)
  await press(visit.page.getByRole('button', { name: words('rosterScreen.importStatement'), exact: true }))

  const sheet = theWindow(visit.page, words('rosterScreen.statementTitle'))

  await shown(sheet, 'the button „Import izvoda" opened no window')

  return sheet
}

/** The ids of the lines of statements that wait, as the route serves them. */
async function theWaitingLines(admin: Person): Promise<{ id: number; payer: string; state: string }[]> {
  const read: unknown = (await admin.send('GET', '/api/statements/lines')).json()

  return (Array.isArray(read) ? read : []).flatMap((one: unknown) =>
    typeof one === 'object' && one !== null && 'id' in one && 'payer' in one && 'state' in one ? [{ id: Number(one.id), payer: String(one.payer), state: String(one.state) }] : [],
  )
}

test.describe('C3: a statement of the bank, sent through the screen, read by the server and settled line by line', () => {
  test('C3: the superadmin sends a statement, nothing is booked by itself, the reliable lines are booked when he confirms them, the rest wait with their reasons, and „Nije članarina" closes one line and no other', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const mark = aMark()
    /* FOUR MEMBERS, EACH ONE LINE: the reference of the season on sale and the amount he owes (PDL „Kad poziv na broj
       imenuje člana i sezonu (`YYYYNNNNNN`) i iznos je tačno očekivani, uplata se evidentira sama."); the same shape for
       the season after it (anything else „ide na ručnu potvrdu"); a member with no number named by the payer's name
       („Prijavljen koji još nema članski broj se po imenu ne knjiži sam"); and a member who pays in euro, whose dinars
       are not booked (`theMemberDoesNotPayInDinars`). */
    /* THE MEMBERS A LINE IS RELIABLE FOR ARE FREED OF THE FEE AND THAT CANCELLED: a number, no season on sale and no
       payment of it. A member paid and cancelled holds a cancelled payment of the season, and his line waits for a
       person (owner, 20.12.2026, phase 3 (c)); `cancelledBefore` below is that one. */
    const byReference = await aFeeMember(state, `Izvodpoziv${mark}`, { from: 'RS', paid: 'freedThenCancelled' })
    const cancelledBefore = await aFeeMember(state, `Izvodstorno${mark}`, { from: 'RS', paid: 'lapsed' })
    const anotherSeason = await aFeeMember(state, `Izvodsezona${mark}`, { from: 'RS', paid: 'lapsed' })
    const byName = await aFeeMember(state, `Izvodime${mark}`, { from: 'RS', paid: 'never' })
    const inEuro = await aFeeMember(state, `Izvodevri${mark}`, { from: 'abroad', paid: 'lapsed' })
    /* TWO MEMBERS, BOTH WITH A NUMBER AND BOTH OWING THE SAME, ON ONE LINE: the reference names the first and the payer's
       name is the second's („Sve ostalo (manji ili veći iznos, nepoznat broj) ide na ručnu potvrdu", owner, 24.10.2026: a
       line WITH a reference is never booked by the name). The line of `byReference` above cannot tell the two apart, for
       its payer is the very member the reference names, so a server that books by the payer's name first and uses the
       reference only when no name is found books it all the same (review of PR 898, round 1). Here the two answers are
       two members, and each is one that could be booked: the second has a number and owes what the line pays. */
    const namedByTheReference = await aFeeMember(state, `Izvodbroj${mark}`, { from: 'RS', paid: 'freedThenCancelled' })
    const namedByThePayer = await aFeeMember(state, `Izvodplatilac${mark}`, { from: 'RS', paid: 'lapsed' })
    /* TWO MORE, EACH ANSWERING A HALF THE LINES ABOVE LEAVE OPEN (PENDING, PR 898, round 1, medium):
       - a member with a number who pays LESS than he owes, with the right reference and the right season: the line waits
         with its own reason and he is not booked (the line of `byReference` pays the exact amount, so the check of the
         amount is never reached by a line that fails it);
       - a member WITH a number on a line with NO reference, whom the payer's name books by itself (the line of `byName`
         is a member with no number and the others carry a reference, so only the negative half of „Uplata bez poziva na
         broj knjiži se sama po imenu" was held). */
    const paysLess = await aFeeMember(state, `Izvodmanje${mark}`, { from: 'RS', paid: 'lapsed' })
    const byNameWithANumber = await aFeeMember(state, `Izvodimebroj${mark}`, { from: 'RS', paid: 'freedThenCancelled' })
    const owed = await hisDueOrNone(admin, byReference)

    for (const one of [namedByTheReference, namedByThePayer, paysLess, byNameWithANumber, cancelledBefore]) {
      const his = await hisDueOrNone(admin, one)

      if (his.currency !== owed.currency || his.expected !== owed.expected) {
        throw notMeasured(`${one.name} owes ${String(his.expected)} ${his.currency} and the line pays ${String(owed.expected)} ${owed.currency}: the line could not book him, so it would measure nothing`)
      }
    }

    const nobody = `Nepoznat${mark} Uplatilac`
    /* THE DAY OF THE STATEMENT AND THE DAY IT IS BOOKED ARE TWO DAYS WHERE THE WINDOW IS OPEN (PENDING, PR 898, round 1,
       medium; PDL [ODLUKA 13.09.2026] „Uplata kupuje sezonu po danu knjiženja."): the season a payment buys is read off
       the clock of the server on the day it is booked, so a statement printed two days earlier, before the window of
       the next season opened on 21.11, still buys the season on sale and not the one its own date would. On the other
       days the two are the same season, and the statement is dated the day of the run. */
    const printed = THE_WINDOW_IS_OPEN_ON[day] === true ? dayFrom(day, -2) : day
    const dated = `${printed.slice(8, 10)}.${printed.slice(5, 7)}.${printed.slice(0, 4)}`
    const number = 100 + Math.floor(Math.random() * 9000)
    const theReferenceOf = (member: FeeMember, of: number) => `${String(of)}${member.memberNumber ?? ''}`
    /* HIS LINE IS NEVER THE FIRST: the stranger's stands before it. AND THE LINE NEXT TO THE STRANGER'S IS ONE THAT WAITS,
       so „Nije članarina" landing on the line beside the one pressed closes a line that could be closed, and is seen as
       the wrong line closed and not as a refusal (measured: next to a booked line it was answered with an error). */
    const file = aStatement(number, dated, [
      { payer: nobody, amount: 1500, reference: null, order: `${String(number)}0001`, purpose: 'Donacija' },
      { payer: anotherSeason.name, amount: owed.expected, reference: theReferenceOf(anotherSeason, season + 1), order: `${String(number)}0002`, purpose: 'Članarina' },
      { payer: byReference.name, amount: owed.expected, reference: theReferenceOf(byReference, season), order: `${String(number)}0003`, purpose: `Članarina za ${String(season)}. godinu` },
      { payer: byName.name, amount: owed.expected, reference: null, order: `${String(number)}0004`, purpose: 'Članarina' },
      { payer: inEuro.name, amount: owed.expected, reference: theReferenceOf(inEuro, season), order: `${String(number)}0005`, purpose: 'Članarina' },
      { payer: namedByThePayer.name, amount: owed.expected, reference: theReferenceOf(namedByTheReference, season), order: `${String(number)}0006`, purpose: 'Članarina' },
      { payer: paysLess.name, amount: owed.expected - 100, reference: theReferenceOf(paysLess, season), order: `${String(number)}0007`, purpose: 'Članarina' },
      { payer: byNameWithANumber.name, amount: owed.expected, reference: null, order: `${String(number)}0008`, purpose: 'Članarina' },
      { payer: cancelledBefore.name, amount: owed.expected, reference: theReferenceOf(cancelledBefore, season), order: `${String(number)}0009`, purpose: 'Članarina' },
    ])

    if (owed.currency !== 'RSD') {
      throw notMeasured(`${byReference.name} lives in Serbia and owes in ${owed.currency}`)
    }

    const desk = await aVisitorWith(browser, state, state.roles.superadmin)

    await withVisits([desk], async () => {
      const statement = await opensTheStatement(desk)

      const [answered] = await Promise.all([
        desk.page.waitForResponse((one) => new URL(one.url()).pathname === '/api/statements' && one.request().method() === 'POST', { timeout: 60_000 }),
        statement.getByLabel(words('review.statement.choose'), { exact: true }).setInputFiles({ name: `izvod-${String(number)}.pdf`, mimeType: 'application/pdf', buffer: file }),
      ])

      expect(answered.status(), `what POST /api/statements answered: ${await whatItSaid(answered)}`).toBe(200)
      expect(new URL(answered.url()).origin, 'the statement did not go through nginx').toBe(new URL(state.portal).origin)

      /* THE SCREEN SAYS WHAT THE SERVER MADE OF IT: nothing booked by itself (owner, 19.12.2026, „Uvoz izvoda ne knjiži
         ništa sam”), eight lines waiting, three of them reliable, none recorded before. */
      const taken = new RegExp(
        `^${literally(words('review.statement.taken', { number, dated: '\u0000', reliable: 3, waiting: 9, already: 0 })).replace('\u0000', literally(`${dated}.`))}$`,
      )

      await shown(statement.getByRole('status').filter({ hasText: taken }), 'the window does not say nine payments wait, three of them reliable')

      for (const member of [byReference, byNameWithANumber, namedByTheReference]) {
        expect((await hisRecord(member.person)).active, `${member.name} was booked by the taking itself`).toBe(false)
      }

      /* „POTVRDI SVE POUZDANE (N)”, as the window of the screen Takmičari sends it: the three reliable lines and no other. */
      const reliable = (await theWaitingLines(admin)).filter((one) =>
        [byReference.name, byNameWithANumber.name, namedByThePayer.name].includes(one.payer),
      )

      expect(reliable, 'the route does not serve the three reliable lines').toHaveLength(3)

      const confirmed = await admin.send('POST', '/api/statements/lines/confirm-reliable', { lines: reliable.map((one) => one.id) })
      const outcomes: unknown = confirmed.json()

      expect(
        (Array.isArray(outcomes) ? outcomes : []).map((one: unknown) => (typeof one === 'object' && one !== null && 'outcome' in one ? one.outcome : null)),
        'the group did not book the three reliable lines',
      ).toEqual(['booked', 'booked', 'booked'])

      /* THE WINDOW IS OPENED AGAIN OVER A SCREEN READ AFRESH, and it reads the lines that wait from the server. */
      const waiting = await opensTheStatement(desk)

      /* THE ONE BOOKED IS A MEMBER OF THE SEASON ON SALE, AND THE OTHERS ARE NOT. */
      expect(await hisRecord(byReference.person), 'the payment whose reference names him and the season on sale did not make him a member of it').toMatchObject({ active: true, membershipSeason: season })

      /* A LINE WITH NO REFERENCE WHOSE PAYER IS A MEMBER WITH A NUMBER IS BOOKED BY HIS NAME, and the line of a member who
         paid less is not, although its reference is the right one. */
      expect(await hisRecord(byNameWithANumber.person), 'he has a number, owes what the line pays and is named by the payer, and he was not booked').toMatchObject({ active: true, membershipSeason: season })

      /* THE LINE WHOSE REFERENCE NAMES ONE MEMBER AND WHOSE PAYER IS ANOTHER BOOKS THE ONE THE REFERENCE NAMES, and not
         the one the payer's name is: the two are told apart here and nowhere else. */
      expect(await hisRecord(namedByTheReference.person), 'the reference names him and the season on sale, and he was not booked').toMatchObject({ active: true, membershipSeason: season })

      for (const [member, why] of [
        [namedByThePayer, 'only his name stands on the line as the payer, and a line with a reference is never booked by the name'],
        [anotherSeason, 'the reference names the season after the one on sale'],
        [byName, 'he has no number and is named only by the payer'],
        [inEuro, 'he pays in euro and the money came in dinars'],
        [paysLess, 'the amount is less than the one expected of him'],
        [cancelledBefore, 'the season holds a cancelled payment of his, which sends the line to a person'],
      ] as const) {
        expect((await hisRecord(member.person)).active, `${member.name} was booked although ${why}`).toBe(false)
      }

      /* EACH OF THE REST WAITS, WITH ITS OWN REASON, as a line of the window of the statement, which says the reason after the group. */
      const lineOf = (payer: string) => waiting.getByRole('listitem').filter({ hasText: payer })

      for (const [payer, why] of [
        [nobody, 'nobodyNamed'],
        [anotherSeason.name, 'anotherSeason'],
        [byName.name, 'noNumber'],
        [inEuro.name, 'notInDinars'],
        [paysLess.name, 'notTheExpectedAmount'],
        [cancelledBefore.name, 'aCancelledPayment'],
      ] as const) {
        await expect(lineOf(payer), `the window shows no single line of ${payer}`).toHaveCount(1)
        await expect(lineOf(payer), `the line of ${payer} waits for another reason`).toContainText(words(`review.statement.why.${why}`))
      }

      await expect(lineOf(byReference.name), 'the line booked by the group still waits').toHaveCount(0)

      /* „NIJE ČLANARINA" ON THE STRANGER'S LINE: it is closed, and every other line still waits. */
      const before = (await theWaitingLines(admin)).filter((one) =>
        [nobody, anotherSeason.name, byName.name, inEuro.name, paysLess.name, cancelledBefore.name].includes(one.payer),
      )
      const strangers = before.find((one) => one.payer === nobody)

      expect(before, 'the route does not serve the six lines that wait').toHaveLength(6)

      const [setAside] = await Promise.all([
        desk.page.waitForResponse((one) => /^\/api\/statements\/lines\/\d+\/set-aside$/.test(new URL(one.url()).pathname) && one.request().method() === 'POST'),
        press(lineOf(nobody).getByRole('button', { name: words('rosterScreen.lineNotAFee'), exact: true })),
      ])

      expect(setAside.status(), `what „Nije članarina" answered: ${await whatItSaid(setAside)}`).toBeLessThan(300)
      expect(new URL(setAside.url()).pathname, '„Nije članarina" closed another line').toBe(`/api/statements/lines/${String(strangers?.id)}/set-aside`)
      await expect(lineOf(nobody), 'the line set aside is still in the window').toHaveCount(0)

      const after = await theWaitingLines(admin)

      expect(after.map((one) => one.id), 'the line set aside is still served as waiting').not.toContain(strangers?.id)

      for (const one of before.filter((line) => line.payer !== nobody)) {
        expect(after.map((line) => line.id), `the line of ${one.payer} no longer waits after another was set aside`).toContain(one.id)
        await expect(lineOf(one.payer), `the line of ${one.payer} left the window when another was set aside`).toHaveCount(1)
      }

      quiet(desk, 'the superadmin sent a statement and set a line aside')
    })
  })
})

/** Presses „Da" in the window of a question and hands back the answer of the route it writes to. */
async function answersYes(page: Page, question: string, path: RegExp, method: string) {
  const asked = page.getByRole('dialog', { name: question, exact: true })

  await shown(asked, `no window asks „${question}"`)

  const [answered] = await Promise.all([
    page.waitForResponse((one) => path.test(new URL(one.url()).pathname) && one.request().method() === method),
    press(asked.getByRole('button', { name: words('admin.yes'), exact: true })),
  ])

  return answered
}

/** On what basis the roster says a member holds a season, or nothing where he holds none. */
async function hisBasisIn(admin: Person, firstName: string, season: number): Promise<string | undefined> {
  return (await hisRowOnTheRoster(admin, firstName)).memberships.find((one) => one.season === season)?.basis
}

test.describe('C6: a season granted from the administration, freed of the fee and cancelled, under the member\'s reading', () => {
  test('C6: on the screen Takmičari the superadmin frees a member of the fee for the season on sale, he is told and owes nothing, and the cancellation takes it back', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const mark = `Oslobodjen${aMark()}`
    const other = await aFeeMember(state, `${mark}A`, { from: 'RS', paid: 'lapsed' })
    const member = await aFeeMember(state, `${mark}B`, { from: 'RS', paid: 'lapsed' })
    const granted = noticeWords('membership', 'exemptionGranted.subject')
    const cancelled = noticeWords('membership', 'membershipCancelled.subject')
    const toldBefore = [await timesIn(member.person, granted), await timesIn(member.person, cancelled)]
    const otherBefore = [await timesIn(other.person, granted), await timesIn(other.person, cancelled)]
    const desk = await aVisitorWith(browser, state, state.roles.superadmin)
    const his = await aVisitorWith(browser, state, member.session)

    if (member.memberNumber === null) {
      throw notMeasured(`${member.name} was made with a number and has none`)
    }

    await withVisits([desk, his], async () => {
      const row = await hisRowAmongTheMembers(desk, mark, member)

      /* THE SEASON ON SALE, TICKED IN HIS LIST OF SEASONS („Sve sezone"): a season at a time, never for ever (PDL „Oslobođenje se
         odobrava za svaku sezonu posebno, nikad zauvek."), asked in the owner's words of „Odobri oslobođenje". */
      await press(row.getByRole('button', { name: words('rosterScreen.allSeasons'), exact: true }))

      const seasons = theWindow(desk.page, words('rosterScreen.seasonsTitle', { name: member.name }))

      await shown(seasons, 'the button „Sve sezone" opened no window')
      await press(seasons.getByRole('checkbox', { name: String(season), exact: true }))

      const grant = await answersYes(desk.page, words('admin.askGrantExemption', { season }), /^\/api\/members\/\d+\/membership$/, 'POST')

      expect(grant.status(), `what the exemption answered: ${await whatItSaid(grant)}`).toBeLessThan(300)
      expect(new URL(grant.url()).pathname, 'the exemption was granted to another member').toBe(`/api/members/${member.memberNumber}/membership`)
      expect(theBodyOf(grant.request(), 'the exemption').season, 'the exemption was asked for another season than the one ticked').toBe(season)
      await shown(desk.page.getByText(words('admin.exemptionGranted'), { exact: true }))

      /* UNDER HIS OWN READING: a member of the season on sale, freed of it, told so once, and asked for nothing. */
      expect(await hisRecord(member.person), 'the member freed of the fee is not a member of the season on sale').toMatchObject({ active: true, membershipSeason: season })
      expect(await hisBasisIn(admin, member.firstName, season), 'the season was granted on another basis than the exemption').toBe('feeExempt')
      expect(await timesIn(member.person, granted), 'the member is not told, once, that he is freed of the fee').toBe((toldBefore[0] ?? 0) + 1)
      expect((await member.person.send('GET', '/api/me/membership')).status, 'a member freed of the season is still sent what he owes for it').toBe(404)

      await hisMembership(his, state)
      await expect(his.page.getByText(words('membership.feeExempt', { season }), { exact: true }), '„Moja članarina" does not say he is freed of the season on sale').toBeVisible()
      await expect(his.page.getByRole('heading', { name: words('membership.payNow'), exact: true }), 'a member freed of the fee is drawn a slip').toHaveCount(0)
      await expect(his.page.getByRole('heading', { name: words('membership.paypal'), exact: true }), 'a member freed of the fee is drawn PayPal').toHaveCount(0)

      /* THE BOX OF THE SEASON, CLEARED: the window „Deaktiviranje članstva" asks a reason before it sends (owner, 19.12.2026,
         the four reasons): „Greška u evidenciji”, the one that undoes what was booked, as the storno always did. */
      await press(row.getByRole('checkbox', { name: words('rosterScreen.membershipOf', { season, name: member.name }), exact: true }))

      const asking = theWindow(desk.page, words('rosterScreen.deactivateTitle', { season }))

      await shown(asking, 'no window asks the reason of the cancellation')
      await press(asking.getByRole('radio', { name: new RegExp(`^${words('rosterScreen.reason.recordingError')}`) }))

      const [cancel] = await Promise.all([
        desk.page.waitForResponse((one) => /^\/api\/members\/\d+\/membership$/.test(new URL(one.url()).pathname) && one.request().method() === 'DELETE'),
        press(asking.getByRole('button', { name: words('rosterScreen.deactivate'), exact: true })),
      ])

      expect(cancel.status(), `what the cancellation answered: ${await whatItSaid(cancel)}`).toBeLessThan(300)
      expect(new URL(cancel.url()).pathname, 'the cancellation was of another member').toBe(`/api/members/${member.memberNumber}/membership`)
      expect(theBodyOf(cancel.request(), 'the cancellation'), 'the cancellation named another basis, season or reason').toMatchObject({ basis: 'feeExempt', season, reason: 'recordingError' })
      await shown(desk.page.getByText(words('rosterScreen.deactivated'), { exact: true }))
      expect((await hisRecord(member.person)).active, 'the member whose exemption was cancelled is still active').toBe(false)
      /* „Bez poruke za storno bilo kome” (owner, 19.12.2026), while the exemption above told him once. */
      expect(await timesIn(member.person, cancelled), 'the member was told that his season was cancelled').toBe(toldBefore[1] ?? 0)

      /* THE OTHER MEMBER OF THE SAME SEARCH IS UNTOUCHED, and is told nothing. */
      expect((await hisRecord(other.person)).active, 'the other member of the search became active').toBe(false)
      expect([await timesIn(other.person, granted), await timesIn(other.person, cancelled)], 'the other member of the search was told of an exemption or a cancellation').toEqual(otherBefore)

      quiet(desk, 'the superadmin freed a member of the fee and cancelled it')
      quiet(his, 'the member read his membership')
    })
  })

  test('C6: on the screen Takmičari „Aktiviraj" with no amount asks for an exemption, and the member with no number is given one and the season on sale', async ({ browser }) => {
    test.setTimeout(300_000)

    const admin = theSuperadminOf(state)
    const season = await theSeasonOnSale(admin)
    const mark = `Bezuplate${aMark()}`
    /* MADE AFTER HIM, so the screen (registrations with no number, newest first) lists the other one on the first row. */
    const member = await aFeeMember(state, `${mark}B`, { from: 'RS', paid: 'never' })
    const first = await aFeeMember(state, `${mark}A`, { from: 'RS', paid: 'never' })
    const due = await hisDueOrNone(admin, member)
    const desk = await aVisitorWith(browser, state, state.roles.superadmin)

    await withVisits([desk], async () => {
      const row = await hisRowAmongTheMembers(desk, mark, member)
      const sheet = await opensTheActivation(desk.page, row, member, season)

      /* „AKTIVIRAJ" WITH NO AMOUNT TYPED asks about the exemption, in the window of the activation as on the old list. */
      await press(sheet.getByRole('button', { name: words('verification.activate'), exact: true }))

      const granted = await answersYes(desk.page, words('verification.askExemption'), /^\/api\/memberships$/, 'POST')
      const sent = theBodyOf(granted.request(), 'POST /api/memberships')

      expect(granted.status(), `what POST /api/memberships answered: ${await whatItSaid(granted)}`).toBeLessThan(300)
      expect(sent.competitorId, 'the exemption was granted to another member than the row').toBe(due.competitorId)

      const hisNow = await hisRecord(member.person)

      expect(hisNow, 'the member freed of the fee is not a member of the season on sale').toMatchObject({ active: true, membershipSeason: season })
      expect(hisNow.memberNumber, 'the member freed of the fee was not given a number').toMatch(/^\d{6}$/)
      expect(await hisBasisIn(admin, member.firstName, season), 'the season was granted on another basis than the exemption').toBe('feeExempt')
      expect((await hisRecord(first.person)).memberNumber, 'the member beside him on the screen was given a number').toBeUndefined()

      quiet(desk, 'the superadmin freed a member with no number of the fee')
    })
  })
})
