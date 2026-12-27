/**
 * N2: A VISITOR REGISTERS THROUGH A MEMBER'S REFERRAL LINK, AND THE MEMBER WHO BROUGHT HIM IS CREDITED WHEN HIS FEE IS
 * ACTIVATED, AND NOBODY ELSE (predlog e2e, phase 2): „Šifra putuje od adrese do ključa u telu; preimenovan ključ ruta
 * tiho zanemaruje."
 *
 * <p>The decisions it walks, each by its own words in the PDL (P16):
 * <ul>
 *   <li>„Program preporuke postoji i pravi se." (12.08.2026): „personalizovani link koji donosi 5 eur / 600 din ... po
 *       novom članu koji se registrovao preko tog linka i članarina mu je postala aktivirana prvi naredni put", the
 *       amount being a row of the price list, and „Član vidi jedan iznos, u valuti u kojoj i plaća".</li>
 *   <li>„Zasluga leže na balans u trenutku kad se novom članu aktivira članarina, nikad u trenutku prijave." and
 *       „preporučilac tada dobija obaveštenje sa zahvalnicom" (12.08.2026).</li>
 *   <li>„Link preporuke nosi samo šifru u adresi strane za registraciju" and „Stari oblik ?preporuka= i dalje radi"
 *       (22.10.2026): both roads are walked, one per referrer.</li>
 *   <li>ADL, 20.10.2026: „Ruta za upis i dalje ćutke zanemaruje ključ koji ne poznaje; spoj ključa sa ekrana i ključa
 *       koji ruta čita drži test, ne ruta." So the key is held twice: on the body the screen sent, and by what the
 *       server did with it, since a key renamed on the server's side leaves the body as it was.</li>
 * </ul>
 *
 * <p><b>„... prvi naredni put" IS NOT MEASURED</b> (PENDING, PR 900, low; my reasoning, not the owner's). The case
 * activates the fee of each newcomer exactly once, so a server that paid the reward at EVERY activation instead of the
 * first one is not told apart from the right one; only the half of the sentence about WHEN the reward is written (at the
 * activation, never at the registration) and about WHOM is held.
 *
 * <p><b>Two referrers and two newcomers</b>, so that a code resolved to the wrong member, a reward written to the wrong
 * one or a thanks addressed to everybody is told from the right one: the first referrer lives in Serbia and brings his
 * newcomer through the link his own screen draws (the code in the path), the second lives abroad, is made after him,
 * and brings his through the old form of the link (`?preporuka=`), so his reward is in euro. Each newcomer is the
 * subject and never the object of the credit: his own balance stays empty.
 */
import { randomBytes } from 'node:crypto'
import { expect, test, type Response } from '@playwright/test'
import { bookHisFee, hisRecord, aTownIn, thePriceList } from './support/fee.ts'
import { holding, hisInbox } from './support/inbox.ts'
import { aMark, aPaidMember, theSuperadmin, type Member } from './support/league.ts'
import { aFreshAddress, linksIn, theLetterTo } from './support/mailbox.ts'
import { aVisitor, aVisitorWith, open, untilItStopsTalking, type Visit } from './support/opening.ts'
import { Person } from './support/portal.ts'
import { AS_LONG_AS_A_PERSON_NEEDS } from './support/seed.ts'
import { notMeasured, readState, stackIsUp, theDay, type State } from './support/stack.ts'
import { quiet, shown, withVisits } from './support/visits.ts'
import { noticeWords, words } from './support/words.ts'

const day = theDay()

let state: State

test.beforeEach(async () => {
  state = readState(day)
  await stackIsUp(state)
})

/** Thirty years before the day of the run, typed the way the date box takes it (`ddmmyyyy`, N1's own). */
const bornThirtyYearsBefore = (on: string) => `${on.slice(8, 10)}${on.slice(5, 7)}${Number(on.slice(0, 4)) - 30}`

/** What a referrer holds: how many he brought in, the balance in his own money, and the thanks in his inbox naming somebody. */
async function whatHeHolds(member: Member, newcomer: string) {
  const me = await hisRecord(member.person)
  const balanced: unknown = (await member.person.send('GET', '/api/me/balance')).json()
  const amount = typeof balanced === 'object' && balanced !== null && 'amount' in balanced ? Number(balanced.amount) : Number.NaN
  const currency = typeof balanced === 'object' && balanced !== null && 'currency' in balanced ? String(balanced.currency) : ''
  const thanks = holding(await hisInbox(member.person), newcomer).filter((one) => one.subject === noticeWords('membership', 'referralThanked.subject'))
  const counted: unknown = Reflect.get(me, 'referredCount')

  return { brought: counted, balance: { amount, currency }, thanks: thanks.length }
}

/**
 * A VISITOR REGISTERS THROUGH THE FORM, at an address of the portal reached through nginx, and what the request carried
 * and was answered. The setting is N1's, field by field.
 */
async function registersAt(visit: Visit, address: string, firstName: string, email: string, password: string): Promise<{ sent: Response; body: unknown }> {
  await open(visit, address)

  const page = visit.page

  await page.getByLabel(words('registration.firstName'), { exact: true }).fill(firstName)
  await page.getByLabel(words('registration.lastName'), { exact: true }).fill('Dovedenović')
  await page.getByLabel(words('registration.fatherName'), { exact: true }).fill('Seed')
  await page.getByLabel(words('registration.idNumber'), { exact: true }).fill('AB1234567')
  await page.getByLabel(new RegExp(words('registration.email'))).fill(email)
  await page.getByLabel(words('registration.password'), { exact: true }).fill(password)
  await page.getByLabel(new RegExp(words('registration.passwordRepeat'))).fill(password)
  await page.getByLabel(new RegExp(words('registration.birthDate'))).pressSequentially(bornThirtyYearsBefore(state.day))
  await page.getByRole('radio', { name: words('registration.genderMale') }).click()
  await page.getByLabel(words('registration.address'), { exact: true }).fill('Ulica probe 1')
  await page.getByLabel(new RegExp(`^${words('registration.phone')}`)).fill('+381 64 765 4321')
  await page.getByLabel(words('registration.city'), { exact: true }).fill('Beograd')
  await page.getByRole('listbox', { name: words('form.places') }).getByRole('option').first().click()
  await page.getByLabel(new RegExp(words('registration.shirtSize'))).selectOption('L')
  await page.getByLabel(new RegExp('zdravstveno stanje')).check()

  /* A person takes longer than this to fill the form in; a browser driven by a case does not, and would be taken for a machine. */
  await page.waitForTimeout(AS_LONG_AS_A_PERSON_NEEDS)

  const [sent] = await Promise.all([
    page.waitForResponse((one) => new URL(one.url()).pathname === '/api/registration' && one.request().method() === 'POST'),
    page.getByRole('button', { name: words('registration.submit') }).click(),
  ])

  if (sent.status() === 429) {
    throw notMeasured('nginx refused the registration with 429: the suite registered faster than its limit allows')
  }

  return { sent, body: sent.request().postDataJSON() }
}

/** The newcomer confirms his address through his letter, straight on the backend: the setting, never what is measured. */
async function confirms(email: string) {
  const [link] = linksIn(await theLetterTo(state.mailbox, email))
  const token = link === undefined ? null : new URL(link).searchParams.get('token')

  if (token === null || token === '') {
    throw notMeasured(`the letter to ${email} carries no token`)
  }

  const confirmed = await new Person(state.backend).send('POST', '/api/email-confirmation', { token })

  if (confirmed.status < 200 || confirmed.status > 299) {
    throw notMeasured(`confirming ${email} answered ${confirmed.status}: ${confirmed.text.slice(0, 200)}`)
  }
}

/** The balance of the newcomer himself, signed in with the password he registered with. */
async function hisOwnBalance(email: string, password: string): Promise<number> {
  const person = new Person(state.backend)
  const signed = await person.send('POST', '/api/sign-in', { email, password })

  if (signed.status !== 204) {
    throw notMeasured(`the newcomer ${email} could not sign in: ${String(signed.status)}`)
  }

  const read: unknown = (await person.send('GET', '/api/me/balance')).json()

  return typeof read === 'object' && read !== null && 'amount' in read ? Number(read.amount) : Number.NaN
}

test('N2: a visitor registers through a member\'s link, the code reaches the body, and the member who brought him is credited and thanked when the fee is activated, and nobody else', async ({ browser }) => {
  test.setTimeout(300_000)

  const admin = theSuperadmin(state)
  const referral = (await thePriceList(state)).find((row) => row.kind === 'referral')

  if (referral === undefined || referral.rsd === null) {
    throw notMeasured('the price list serves no referral row with an amount in dinars')
  }

  /* THE REFERRER OF SERBIA, AND A THIRD MEMBER ABROAD MADE AFTER HIM. */
  const referrer = await aPaidMember(state, 'Preporucilac', { placeId: await aTownIn(state, 'RS') })
  const third = await aPaidMember(state, 'Treci')
  const hisCode = (await hisRecord(referrer.person)).referralCode
  const theirCode = (await hisRecord(third.person)).referralCode

  if (hisCode === undefined || theirCode === undefined || hisCode === theirCode) {
    throw notMeasured(`the two members do not hold two referral codes: ${String(hisCode)}, ${String(theirCode)}`)
  }

  const mark = aMark()
  const newcomer = { firstName: `E2eDoveden${mark}`, email: aFreshAddress('doveden'), password: `E2e-${randomBytes(12).toString('hex')}` }
  const later = { firstName: `E2eKasnije${mark}`, email: aFreshAddress('kasnije'), password: `E2e-${randomBytes(12).toString('hex')}` }
  const nameOf = (one: { firstName: string }) => `${one.firstName} Dovedenović`
  const his = await aVisitorWith(browser, state, referrer.session)
  const visitor = await aVisitor(browser, state)
  const another = await aVisitor(browser, state)

  await withVisits([his, visitor, another], async () => {
    /* HIS LINK, AS HIS OWN SCREEN DRAWS IT: the code in the path of the registration page, and his code. */
    await open(his, `${state.portal}/sr/moja-clanarina`)

    const panel = his.page.getByRole('region', { name: words('membership.referral'), exact: true })

    await shown(panel, 'the screen of his membership draws no panel of the referral')

    const drawn = (await panel.locator('.pay__link').allTextContents()).map((one) => one.trim())

    expect(drawn, 'the panel of the referral does not draw exactly one link').toHaveLength(1)

    const link = new URL(drawn[0] ?? 'http://nowhere.invalid/')

    expect(link.pathname, 'the link of his panel is not the registration page with his code in it').toBe(`/sr/registracija/${hisCode}`)
    quiet(his, 'he read his membership')

    expect(await whatHeHolds(referrer, nameOf(newcomer)), 'what he holds before anybody was brought').toEqual({ brought: 0, balance: { amount: 0, currency: 'RSD' }, thanks: 0 })

    /* THE VISITOR OPENS IT THROUGH NGINX AND REGISTERS: THE CODE REACHES THE BODY UNDER THE KEY THE ROUTE READS. */
    const { sent, body } = await registersAt(visitor, `${state.portal}${link.pathname}`, newcomer.firstName, newcomer.email, newcomer.password)

    expect(sent.status(), 'what POST /api/registration answered through nginx').toBe(204)
    expect(new URL(sent.url()).origin, 'the registration did not go through nginx').toBe(new URL(state.portal).origin)
    expect(typeof body === 'object' && body !== null && 'referredBy' in body ? body.referredBy : undefined, 'the body of the registration does not carry his code as referredBy').toBe(hisCode)
    await expect(visitor.page.getByText(words('registration.doneReferral')), 'the screen does not say the registration was recorded as a referral').toBeVisible()
    await untilItStopsTalking(visitor)
    quiet(visitor, 'a visitor registered through a link')

    /* REGISTERED AND CONFIRMED, NOT YET A MEMBER: nothing is credited yet. */
    await confirms(newcomer.email)
    expect(await whatHeHolds(referrer, nameOf(newcomer)), 'what he holds once the newcomer registered, before his fee was activated').toEqual({
      brought: 0,
      balance: { amount: 0, currency: 'RSD' },
      thanks: 0,
    })

    /* HIS FEE IS ACTIVATED: the referrer is credited the row of the price list in dinars, and thanked. */
    await bookHisFee(admin, newcomer.firstName)
    expect(await whatHeHolds(referrer, nameOf(newcomer)), 'what he holds once the fee of the member he brought was activated').toEqual({
      brought: 1,
      balance: { amount: referral.rsd, currency: 'RSD' },
      thanks: 1,
    })
    expect(await whatHeHolds(third, nameOf(newcomer)), 'what the member who brought nobody holds').toEqual({ brought: 0, balance: { amount: 0, currency: 'EUR' }, thanks: 0 })
    expect(await hisOwnBalance(newcomer.email, newcomer.password), 'the newcomer was credited for being brought').toBe(0)

    /* THE OLD FORM OF THE LINK, `?preporuka=`, AND THE MEMBER ABROAD: credited in euro, and the first referrer not again. */
    const old = await registersAt(another, `${state.portal}/sr/registracija?preporuka=${theirCode}`, later.firstName, later.email, later.password)

    expect(old.sent.status(), 'what POST /api/registration answered through nginx to the old link').toBe(204)
    expect(typeof old.body === 'object' && old.body !== null && 'referredBy' in old.body ? old.body.referredBy : undefined, 'the body of the registration does not carry the code of the old link').toBe(theirCode)
    await expect(another.page.getByText(words('registration.doneReferral')), 'the screen does not say the registration through the old link was recorded as a referral').toBeVisible()
    await untilItStopsTalking(another)
    quiet(another, 'a visitor registered through the old link')

    await confirms(later.email)
    await bookHisFee(admin, later.firstName)
    expect(await whatHeHolds(third, nameOf(later)), 'what the member abroad holds once the member he brought paid').toEqual({ brought: 1, balance: { amount: referral.eur, currency: 'EUR' }, thanks: 1 })
    expect(await whatHeHolds(referrer, nameOf(later)), 'what the first referrer holds once somebody else\'s newcomer paid').toEqual({
      brought: 1,
      balance: { amount: referral.rsd, currency: 'RSD' },
      thanks: 0,
    })
    expect(await hisOwnBalance(later.email, later.password), 'the second newcomer was credited for being brought').toBe(0)
  })
})
