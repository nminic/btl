import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { addressOf } from '../../app/head'
import { MY_DATA_ADDRESS } from '../../app/routes'
import { useToday } from '../../clock/useClock'
import { useSession } from '../../session/useSession'
import { whoTheServerSaysIAm } from '../../session/theServer'
import { CopyField } from '../../components/CopyField'
import { Resource } from '../../components/Resource'
import { FIRST_SEASON_POINTS, categoryLabel } from '../../data/categories'
import { aTeamMayBeEnteredAloneDuringTheSeason, inYearlyWindow } from '../../data/season'
import { useResults } from '../../data/useResource'
import {
  methodsFor,
  paysInDinars,
  paymentPurpose,
  paymentReferenceOrNone,
} from '../../data/paymentQr'
import { registrationOpen, seasonBeingPaidFor, seasonBeingRenewed } from '../../data/pricing'
import {
  A_FEE,
  A_LEVEL,
  A_REFERRAL,
  inForceOn,
  ofKind,
  pricedInBoth,
} from '../../data/priceList'
import { combineResources, useHowManyTimesDropped, usePricing, useTeams } from '../../data/useResource'
import { money } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { type Answer } from '../account/askTheServer'
import { WHEN_LEAVING_A_TEAM } from '../account/refusals'
import { ServerSaid } from '../account/ServerSaid'
import { useScreenForTheUnpaidToo } from './memberScreen'
import { useMyCategory } from './useMyCategory'
import { theServerWasToldILeft } from './teamExit'
import { MyRacingPairs } from './MyRacingPairs'
import { MyBalanceLine } from './MyBalanceLine'
import { LapsedCalendar } from './LapsedCalendar'
import { LeaveThePortal } from './LeaveThePortal'
import { WhatHeSends } from './WhatHeSends'
import { WHEN_LETTING_MYSELF_IN } from './fromTheBalance'
import { useLetMeIn } from './useLetMeIn'
import { THE_PICTURE_AND_THE_WORDS } from '../profile/finishTheProfile'
import './Member.css'

/**
 * An amount in the currency this member pays and is credited in.
 *
 * Serbia in dinars, everyone else in euro, decided by the same country on the
 * profile that decides how the fee itself may be paid, and by the same predicate
 * rather than a second copy of it (data/paymentQr.ts). Two figures side by side
 * would have said „five euro, that is six hundred dinars", which is a
 * conversion, and this list holds no rate: the dinar figure is chosen, not
 * converted (data/pricing.ts).
 *
 * Used for what a referral brings. It was also what the slip's amount was written
 * with until 25.10.2026, when that amount became the server's and arrived with its
 * own money (`member/WhatHeSends.tsx`), so it is not converted or relabelled here.
 */
function inTheirCurrency(
  country: string,
  /* The two amounts and nothing else, because that is all this needs. Asked for
     a whole `PriceRow`, the junior fee could not be handed to it: it is a price
     with no period, since it holds „bez obzira na datum". */
  row: { eur: number; rsd: number },
  locale: string,
): string {
  return paysInDinars(country) ? `${money(row.rsd, locale)} RSD` : `${money(row.eur, locale)} EUR`
}

/* HOW MANY MEMBERS THIS ONE BROUGHT IN USED TO BE COUNTED HERE, AND SINCE
 * 21.09.2026 IT ARRIVES COUNTED.
 *
 * The rule has not moved and is the owner's, 12.08.2026 and 13.08.2026: the link
 * records who brought whom, the credit falls when that member's own membership is
 * first ACTIVATED rather than paid, so somebody who registered through a link and
 * never went active pays nobody, and somebody the league freed of the fee still
 * counts („OK je da se za preporuku dobije balans čak i ako je preporučen član
 * oslobođen članarine", PDL P16).
 *
 * What moved is where it can be worked out. It read
 * `everybody.filter((one) => one.referredBy === me.referralCode && one.active)`,
 * and `/api/competitors` answers NEITHER of those two fields to anybody:
 * `referred_by` is the KEY of whoever brought a member (V7) and never a code, and
 * a member whose fee has lapsed is not on the list at all (owner, 13.09.2026). So
 * both halves are known in one place, the database, and the answer carried the
 * number itself as `referredCount` - on the caller's own row and on no other.
 *
 * **Left as it stood it would have shown nought to everybody, with nothing
 * failing.** Every row would have answered `undefined === <code>` false, which is
 * the same screen a member with no referrals sees, and the tests would have gone
 * on reading a generated file that still carries both fields.
 *
 * AND ON 25.09.2026 BOTH LEFT THE PUBLIC LIST ALTOGETHER, WHICH IS THE SAME FAULT
 * ONE STEP FURTHER ALONG.
 *
 * Owner, PDL P26a: „Licni link za preporuku se sklanja sa javne liste takmicara" i
 * ostaje samo na strani „Moja clanarina". The `AMemberIsActive` that had broken the
 * COUNTING broke the ANSWERING too: a member whose fee has lapsed has no row on that
 * list, so he reached neither field - and he is the one man V24 section 6 promises
 * the link to, on exactly this page, which is the page he opens to renew.
 *
 * **Both come off `GET /api/me` now, through the session** (`session/theServer.ts`,
 * `session/context.ts`), which answers ONE row and that row is his whether or not his
 * fee is standing. It is the road `membershipBasis` already takes, for a reason of
 * the same shape, and this screen therefore reads all three the same way.
 *
 * **AND SINCE 22.10.2026 THE COUNT IS NOT READ HERE AT ALL, which is a correction and not a
 * move.** This whole paragraph is about where the count of members he brought in can be had,
 * and it was had to be multiplied by the amount of a referral and drawn as his BALANCE. That
 * was never what a balance is (`MeApi`, on `referredCount`: „AND IT IS NOT HIS BALANCE"): measured on 22.10.2026, an
 * administrator activated a member the owner had brought in, the book held 600 RSD, and the
 * screen said „0 RSD". The balance is the book's, and `MyBalanceLine` reads it off
 * `GET /api/me/balance`. `referredCount` stays on `GET /api/me` and in the session
 * (`myReferredCount`), where nothing reads it any more; the server's field is not removed by
 * the branch that stopped reading it, because the count has a meaning of its own („you have
 * brought in six people") that somebody may yet want to show.
 *
 * **AND THE RECORD ITSELF FOLLOWED THEM THE SAME DAY, WHICH IS THE DECISION THIS
 * PARAGRAPH USED TO SAY NOBODY HAD TAKEN.**
 *
 * It said: „What is still read off the public list is his RECORD, and that is a boundary
 * rather than an oversight... Moving the record is a decision nobody has taken and it is
 * not this one." The owner took it on 25.09.2026 (PDL P8a, „Strana za obnovu cita svoj
 * zapis sa `/api/me`"), choosing it over writing the boundary down and over leaving it
 * for another day. The old sentence is corrected here rather than deleted, because a
 * sentence saying „this is a boundary" is an instruction to the next reader to leave it
 * alone.
 *
 * **What it was costing, measured before the decision rather than after:** this screen
 * looked the caller up in `/api/competitors`, that query ends `AMemberIsActive`, so the
 * member whose fee had LAPSED found no row, and the screen he opens **in order to renew**
 * answered him „Ovog profila nema." He is not an edge of this page; he is what it is for.
 *
 * **So the five facts it needs about him all come off `GET /api/me` now** - his number,
 * his country, his first season, his team and how his membership is held - and all five
 * are components `MeApi.MyOwnRecord` already declared, so nothing was added to the server
 * for this. The public list is not read here at all any more: the resources below are
 * the results, the teams and the price list, and none of them is the list of members.
 */

/* **THIS SCREEN IS DRAWN FOR SOMEBODY WHO HAS NOT PAID, AND SINCE 11.10.2026 IT ASKS THE HOOK
 * THAT SAYS SO** (`useScreenForTheUnpaidToo`, `memberScreen.tsx`, which carries the reasoning for
 * why there are four answers). He is the reason the page exists at all: a member registers, is
 * given no number (30.07.2026), and the only way to the payment slip is this page. Until that
 * day he met „Ovaj deo je za takmičare" here and nowhere found a slip.
 *
 * What changes for him, and ONLY for him - a member who has a number is drawn byte for byte as
 * he was, standing or lapsed:
 *
 * - **No reference.** PDL P8, owner 10.10.2026 („Prvu članarinu nov član plaća bez poziva na
 *   broj"): the slip and the QR code carry everything but the reference, and a sentence says the
 *   payment is recognised by name; a moderator confirms it by hand, by name and town, from the
 *   list of payments. The reference row, the `RO` tag of the code and the PayPal note are all
 *   asked of ONE value (`paymentReferenceOrNone`), so they cannot disagree about whether there is
 *   one. The PayPal half is the record's own derivation and not the owner's word (PDL P8,
 *   „Član bez članskog broja plaća PayPalom bez broja u napomeni", marked as derived on
 *   10.10.2026).
 * - **No sentence that is false of him.** „Član od {season}. sezone.", „Ne registruješ se
 *   ponovo: članski broj, profil i istorija ostaju tvoji" and „tvoje članstvo se produžava" are
 *   said of a member renewing; he is none of that yet, so the status, the heading of the payment
 *   panel and its two sentences are his own words.
 * - **No panel about a team.** He may not join one (PDL P8, 10.10.2026, „Šta sme neplaćen
 *   član": the list of what he may not do names the teams), and the panel's one sentence about
 *   getting into a team would promise him what the server refuses.
 *
 * **Outside the window he pays at once, for the running season (PDL P8, the owner's confirmation
 * of 16.10.2026: „moze da uplati odmah za tekucu godinu bez rangiranja, pricali smo o ovome 5
 * puta").** This said until that day that nobody had said how somebody who registers in March
 * pays and that a panel opened for him then would be a rule invented here. It was not
 * undecided: the price list has a row for exactly that stretch („1. aprila do 10. novembra",
 * 40 EUR, no right to be ranked) and the owner had been asked about it before. From 11 November to
 * 31 December the panel is the renewal's, for the next season; from 1 January to 14 October it is
 * the same panel for the running one (`seasonBeingPaidFor`), drawn to whoever owes a fee for it -
 * him, and a member whose fee has lapsed - and not to a member whose fee stands. The referral
 * panel is drawn to him as to everybody: no entry says he may not have a link or a balance.
 */
export function Membership() {
  const { locale, t } = useI18n()
  const who = useScreenForTheUnpaidToo()
  /* ALL SIX OFF THE ONE ANSWER THAT KNOWS WHO IS ASKING, and it was three until
     25.09.2026 and one until the day before that. (The count of members he brought in
     was read here too until 22.10.2026: it was never his balance, and the balance is drawn
     by `MyBalanceLine` off the book.)

     **The six are here for two different reasons and the difference is worth keeping.**
     The basis and the link are here because they have NO OTHER DOOR: P26a took the link
     off the public list outright, and the basis was never on it for a member. The
     country, the season and the team DO have another door, and are read here anyway
     because that door answers `AMemberIsActive` - which is to say it answers everybody
     except the one man this screen exists for (P8a). */
  const {
    myMembershipBasis,
    myMembershipSeason,
    myCountry,
    myFirstSeason,
    myTeamId,
    myReferralCode,
    theServerSignedMeIn,
    handovers,
  } = useSession()
  /* THE PRICE LIST AS THE SERVER HAS IT, SINCE 26.09.2026, AND UNTIL THAT DAY AS THE
     BUNDLE HAD IT.
   *
     Every amount on this screen was read off `data/pricing.ts` with the session's overlay
     laid over it, and that overlay never reached a server: a price the administration
     changed lasted exactly as long as one visit in one browser. What that cost once
     `PUT /api/pricing/{key}` existed is named in `PricingWriteApi`'s own heading, and this
     screen is the sharpest end of it - the amount here goes into the IPS QR CODE A MEMBER
     SCANS, so an administrator who raised the fee raised what the next payment was booked
     at while the code still asked for the old figure.
   *
     THREE RESOURCES AND NOT FOUR: the list of members was the fourth and is gone since
     25.09.2026 (P8a) - the caller's own row comes off `GET /api/me` through the session
     above, and it answers him whether or not his fee is standing, which `/api/competitors`
     (`AMemberIsActive`) never did. `combineResources` is the same three-argument combiner
     this screen read the members list through until today, now pointed at the price list
     instead (`data/useResource.ts`).
   *
     THE PRICE LIST IS READ AGAIN WHILE THIS SCREEN STANDS when a press of „Aktiviraj članstvo" is refused
     (`member/fromTheBalance.ts` drops it), so the price above cannot stand beside another amount below. WHERE THAT
     SECOND READING FAILS THE FIRST LIST STANDS: a screen replaced by „could not be read" would take away the
     sentence that nothing was taken off his balance, and the amount beside the button is read apart from the list. */
  const pricesAtFirst = usePricing()
  const pricesNow = usePricing(useHowManyTimesDropped('pricing'))
  const prices = pricesNow.status === 'error' && pricesAtFirst.status === 'ready' ? pricesAtFirst : pricesNow
  const state = combineResources(useResults(), useTeams(), prices)
  /* Renewal only opens inside its window and the price changes three times
     inside it, so this screen is the one that changes most with the date. It
     reads the same clock as everything else (src/clock). */
  const today = useToday()

  /* THE CATEGORY BOX READS THE SERVER AND NOTHING ELSE, since 27.09.2026.
   *
     It is not one of the three resources above and must not be: those are public
     collections with a mock behind them, and this is one member's own answer on
     `/api/me/category`. It is also why this box no longer waits on anything the three
     carry - it draws as soon as its own read comes back, or not at all.
   *
     WHAT MOVED TO THE SERVER AND WHY EACH HALF HAD TO. `firstSeasonAllowed` was worked
     out here off `bestOfficialSeason(results, memberNumber)`, and PDL P7 (owner,
     11.08.2026) says whose question it is: „Ko sme da bude u pocetnickoj kategoriji
     proverava portal, ne clan." And `open` could never have been answered here at all:
     the deadline is 10:00 on 1 January (`SeasonClock.categoryMayBeChosenFor`) and this
     portal's clock reads whole days with no notion of an hour (`data/season.ts`). Drawn
     under `inYearlyWindow` the box vanished at midnight on 1 January and took the last
     ten hours of the member's own deadline with it. */
  const { standing, choosing, refusal, failure, choose } = useMyCategory()

  /**
   * LEAVING THE TEAM: THE QUESTION, THE REASON IT WAS REFUSED, AND WHETHER ONE IS OUT.
   *
   * <p><b>Asked twice before it is sent, and that is MY REASONING over what the portal does
   * rather than a decision of the owner's.</b> No entry in the journal asks for a
   * confirmation here; the one that asks for „Da li ste sigurni?" is about DELETING a team
   * (PDL, 04.09.2026) and is a different act. What is measured is that a member cannot undo
   * this by himself: since T5 (10.10.2026) he may ask to be let back in from the team's page,
   * but whether he is taken is the team's to decide (PDL, 05.09.2026, „prijavu odobrava
   * administrator tima"), and the question itself says so (`membership.leaveTeamAsk`, the agent's
   * wording the owner chose on 10.10.2026: „Nazad se vraćaš samo ako tim prihvati tvoju prijavu
   * ili te ponovo pozove").
   * Until that day joining was not a member's action on this portal at all, and the reasoning
   * was stronger. So a mis-press costs him his team until somebody else agrees, and the
   * question is what stands between the two. <b>It is written down as my reasoning so that the
   * next reader can overturn it without looking for an owner's sentence that is not there.</b>
   *
   * <p><b>And it is asked with this screen's own words rather than through
   * `admin/DeleteSheet.tsx`</b> (`DeleteRecord` until 24.10.2026). Those labels are about deleting a RECORD
   * („Obriši", „Obriši tim?") - which is not what happens here, since nothing of his is deleted and the
   * team goes on standing, and the owner left this question as it is (PDL „Odgovori od 24.10.2026
   * (popodne)": „Sigurno izlaziš iz tima" ostaje kakvo jeste).
   */
  const [asking, setAsking] = useState(false)
  /** Why the leaving did not happen, for the one person who pressed it. */
  const [refusedTheExit, setRefusedTheExit] = useState<Exclude<Answer, { got: 'done' }> | null>(
    null,
  )
  /**
   * WHETHER A LEAVING IS STILL OUT WITH THE SERVER, so a second press before the first has
   * answered cannot send a second one.
   *
   * <p><b>A ref and not the state beside it</b>, the shape of `admin/RosterWindows.tsx`'s
   * `outstanding`, and the finding that put it there (VISOK 1, review of PR 411): a value set
   * inside this handler is not visible to a second click fired before the render it would
   * cause, and two clicks fired without waiting are exactly what a double press is.
   *
   * <p><b>What the second request would really cost, which is smaller here than there and is
   * still worth the guard.</b> `TeamWriteApi.leaving` answers the second one 404 - he is no
   * longer in a team it could be about - so nothing on the server is spent. What it costs is
   * on the screen: `ServerSaid` would draw „ništa nije promenjeno" over an act that had just
   * succeeded, which is the portal telling a member his leaving failed when it did not.
   */
  const outstanding = useRef(false)
  /** The same fact as a render can see, so the button can say out loud that it cannot act
   *  while its own request is out (`aria-disabled` below, told off rather than switched off:
   *  a control that goes away takes the keyboard focus with it). */
  const [leaving, setLeaving] = useState(false)
  /**
   * WHETHER THE QUESTION WAS LAST CLOSED BY AN ANSWER, so the button that asks it takes the focus the
   * confirming button had (owner, 02.10.2026, after a refusal). Raised by an answer and lowered by asking again, so „Odustani" - the member's own
   * act, which moved nothing before this branch either - still moves nothing, and nothing is focused
   * when the page first draws. The effect below depends on the flag, so it runs when the flag CHANGES:
   * lowering it when the question is asked again is what lets the next refusal raise it again and run
   * the effect again (`leaveTeam.test.tsx`, „puts the focus on the button again after a second refusal").
   *
   * <p><b>A ref and an effect, and NOT `autoFocus`</b>, for the reason `DeleteRecord` (deleted 24.10.2026,
   * `admin/EntityEditor.tsx`) gave at the same state: React reuses the confirming button's element for the
   * button that asks, so an attribute that acts when an element is created acts on neither road.
   */
  const [afterAnAnswer, setAfterAnAnswer] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)

  /* A LAYOUT EFFECT, for the reason `DeleteRecord` gave: the focus is on the button in the very
     commit that draws it, and not a task later. */
  useLayoutEffect(() => {
    if (afterAnAnswer) {
      opener.current?.focus()
    }
  }, [afterAnAnswer])

  /**
   * LETTING HIMSELF IN ON HIS BALANCE (owner, 25.10.2026, PDL „Dugme „Aktiviraj članstvo" na „Mojoj
   * članarini""): the press, what it came to, and how many times the server has been asked again since.
   *
   * <p><b>What it came to is drawn HERE, at the head of the renewal panel, and not beside the button</b>,
   * because every answer takes the button away: let in, he holds the season and the panel says so;
   * refused for holding it or owing nothing, the same; refused because the balance no longer reaches the
   * fee, the part is read again and draws the slip instead; refused because the fee moved, it is read again and
   * draws the button with the new amount. A sentence drawn beside the button would go
   * with it. The focus goes to the sentence, for the reason the button that took it is gone (WCAG 2.2,
   * 2.4.3), and to the heading of the panel on the one road that draws no sentence.
   */
  const lettingIn = useLetMeIn()
  const saidAboutLettingIn = useRef<HTMLDivElement>(null)
  const renewalHeading = useRef<HTMLHeadingElement>(null)
  /** Whether the part that says what he sends is drawing the button, told by that part (it is the one
   *  that reads the answer): somebody who has not paid gets his number from it, and „Stanje" says so. */
  const [coveredNow, setCoveredNow] = useState(false)

  useLayoutEffect(() => {
    if (lettingIn.outcome !== null) {
      const said = saidAboutLettingIn.current ?? renewalHeading.current

      said?.focus()
    }
  }, [lettingIn.outcome])

  /**
   * LEAVES THE TEAM, AND THEN ASKS THE SERVER WHO IT NOW THINKS THIS MEMBER IS.
   *
   * <p><b>The second half is not optional and is not a refresh for tidiness.</b> The route
   * answers 204, so it answers NOTHING about what stands afterwards, and the fact this
   * section draws - `myTeamId` - is not a resource at all: it comes off `GET /api/me` through
   * the session, and `data/useResource.ts` says in as many words that dropping a resource
   * cache „says nothing to anybody holding a state that came out of it". This screen does not
   * go anywhere when the button is pressed, so nothing would ask again on its own and the
   * member would go on reading „Trenutno si u timu X" over a team he had just left.
   *
   * <p><b>Both steps are `member/SignIn.tsx`'s, in its order</b>, and the role is deliberately
   * not touched: `become` is the other half of what that screen does and leaving a team
   * changes nobody's role.
   *
   * <p><b>An answer that never came writes nothing at all</b>, which is
   * `session/useTheServersSession.ts`'s rule in its own words. A `null` here is no server to
   * reach, so the session keeps what it had rather than being cleared by a question that
   * failed - and the caches are already dropped, so the next mount asks again anyway.
   */
  async function leaveTheTeam(team: number): Promise<void> {
    outstanding.current = true
    setLeaving(true)
    setRefusedTheExit(null)

    /* THE COUNT BEFORE THE FIRST REQUEST GOES OUT and not before the second (PENDING, PR 897 security review,
       low): a reader who signed out while the exit itself was on its way has moved it too, and the answer about
       him that lands afterwards must be dropped like any other. */
    const handedWhenAsked = handovers()

    try {
      const answer = await theServerWasToldILeft(team)

      if (answer.got !== 'done') {
        setRefusedTheExit(answer)

        return
      }

      /* A reader who signed out while either request was on its way must not be drawn again by the answer, with
         his number, his country and his referral link, and a role that stayed the visitor's (security review of
         PR 892, low; the count is noted at the top of this function). Same shape as
         `session/useTheServersSession.ts`. */
      const who = await whoTheServerSaysIAm()

      if (who !== null && handovers() === handedWhenAsked) {
        theServerSignedMeIn(who)
      }
    } finally {
      /* In a `finally`, so a route that rejects outright still lets the next press in - the
         same correction `admin/RosterWindows.tsx` carries for the same reason.

         THE QUESTION CLOSES HERE, ON ANY ANSWER AND NOT BEFORE: with the request out „Odustani"
         does nothing (below), so this is the one road by which the question goes once „Potvrdi
         izlazak" has been pressed - which is the owner's „list se zatvara sam kad stigne odgovor"
         (02.10.2026), and since the same day it holds for a refusal as well (PDL, „Odbijanje
         zatvara pitanje kao i uspeh"). The reason returned above stands under the row, beside the
         button that asked, and the focus goes to that button. */
      outstanding.current = false
      setLeaving(false)
      setAsking(false)
      setAfterAnAnswer(true)
    }
  }

  /* The referral link, built here rather than where it is drawn: it needs only the
     locale and the session's own code, neither of which waits on the resources below,
     and the copy button needs the exact same string the paragraph prints. Built twice
     it could say two different things; built once, both read the one variable.

     THE CODE IN THE PATH OF THE REGISTRATION PAGE, AND NO WORD ABOUT A REFERRAL, since
     25.10.2026 (owner, 22.10.2026: „Link preporuke nosi samo šifru u adresi strane za
     registraciju, bez ijedne reči o preporuci", for the reason he gave in his own words, „samo
     da ljudima ne bude jasno da će onaj ko ih preporučuje zaraditi od njih"). The old
     `?preporuka=` still works where it was already sent (`pages/Registration.tsx`), and the portal
     shares only this one. A list of none or one: no code, no link (owner, 25.10.2026), because
     the registration page without a code is a link that works and credits nobody, and a member
     would send it believing it credits him. */
  const referralLinks =
    myReferralCode === null ? [] : [addressOf(locale, `registracija/${myReferralCode}`)]

  if (who.standing === null) {
    return who.instead
  }

  /* NULL IS SOMEBODY WHO HAS NOT PAID, and the number is the one fact everything below that is
     different for him is asked of: the hook guarantees that a `neverPaid` has none and that
     everybody else has one, so there is no second question about „is he a member yet" to
     answer differently in two places of this file. */
  const { memberNumber } = who
  const neverPaid = memberNumber === null

  /**
   * THE ANSWER NAMED A MEMBER AND DID NOT CARRY HIS RECORD, which after 25.09.2026 is
   * the only way to be standing here.
   *
   * **Who this used to be, and it is the whole reason P8a exists.** It read
   * `competitors.find(...)` over `/api/competitors`, that query ends `AMemberIsActive`,
   * so the man it turned away was the member WHOSE FEE HAD LAPSED - on the one page he
   * opens in order to pay it. First he met a bare `h1`; from 25.09.2026 a heading with a
   * way home; and neither is what he wanted, which was to renew. He does not reach this
   * branch at all any more: `GET /api/me` answers one row and that row is his, standing
   * fee or not.
   *
   * **Who reaches it now, said exactly, because the sentence on the screen had to be
   * rewritten for him.** Somebody the answer gave a member number but no country or no
   * first season: a server one release ahead, a proxy answering something else, an
   * address that is not ours. It cannot happen against this backend - {@code MeApi}
   * writes „never absent" against both, and the schema behind each one is why (V7) - and
   * that is exactly the reason it is drawn rather than asserted (ADL A14). „Ovog profila
   * nema." was the old sentence and it would be a lie here: his profile is fine, and the
   * portal is the one that cannot read it.
   *
   * **Both fields and not one**, because they are two facts and either can be the one
   * missing. The country decides the currency of every figure on the page and whether
   * there is a payment slip at all, so a fallback would put a member abroad on a dinar
   * slip; the season is the sentence „Član od {season}. sezone."
   *
   * **The team is deliberately NOT in this condition.** Null there means „in no team",
   * which is sixteen of the thirty two members in the data and is drawn in as many words
   * further down. Putting it here would have turned the commonest ordinary state on this
   * screen into an error.
   *
   * Asked before the resources rather than inside them: nothing below can be drawn
   * without these two, so there is no reason to wait for a fetch first.
   */
  if (myCountry === null || myFirstSeason === null) {
    return (
      <div className="member">
        {/* **A HEADING OF ITS OWN AND NOT „Moja članarina", WHICH IS A MEASUREMENT AND
            NOT A PREFERENCE.** It was the page's own name for one draft. Every screen
            in this portal is mounted before `GET /api/me` has answered - the question
            is asked in an effect (`session/useTheServersSession.ts`) - so for one tick
            the session holds no record and this branch is what is on screen. Sharing
            the heading made „the answer did not carry my record" and „the answer is
            still on its way" the same screen, and it was measured the hard way: four
            cases resolved `findByRole('heading', { name: 'Moja članarina' })` against
            THIS h1 and then failed, because React had replaced the node underneath them
            by the time the assertion ran.

            So the two states say two different things, which is what they are. */}
        <h1>{t('membership.noRecordTitle')}</h1>
        <p className="member__note">{t('membership.noRecord')}</p>
        {/* The way out, in the portal's own words (`shell.home`), which is the shape
            `SignedOut` and `NotRacing` already use for a screen somebody cannot be
            given. */}
        <Link className="button button--primary" to={`/${locale}`}>
          {t('shell.home')}
        </Link>
      </div>
    )
  }

  return (
    <Resource state={state}>
      {/* THE FIRST RESOURCE IS FETCHED AND NO LONGER READ, and that is a boundary rather
          than an oversight. The list of results was here for one line - the sum that
          decided the beginners' category - and that question is the server's since
          27.09.2026 (see `useMyCategory` above). Dropping the resource itself needs a
          two-resource combiner and `data/useResource.ts` has only three and four
          (`combineResources`, `combineFour`), so it would be a change to a module every
          screen reads. Left as a hole here, named, and worth its own increment. */}
      {([, teams, prices]) => {
        /* The season the renewal is for, which is never the one already
           running: in August 2027 the renewal that opens in October is for
           2028, and the heading said 2027. */
        const nextSeason = seasonBeingRenewed(today)
        const windowOpen = inYearlyWindow(today)
        /* THE SEASON A PAYMENT MADE TODAY BUYS, AND WHETHER THE PANEL THAT TAKES IT IS DRAWN
           (PDL P8, the price list, owner's confirmation of 16.10.2026, item U1: „moze da
           uplati odmah za tekucu godinu bez rangiranja").

           **Inside the window nothing changed, byte for byte**: the season is the next one and
           the panel is drawn to everybody who is not freed of the fee, a member whose fee
           stands included, because he may renew early. **Outside it the panel is drawn to the
           two who owe a fee for the running season** - somebody who has never paid and a
           member whose fee has lapsed - and not to the member whose fee stands, who has paid
           for it already and is told when renewal opens, as before. The season it buys is
           the running one, the same value the server books the payment under
           (`SeasonClock.seasonBeingPaidFor`), so the purpose, the reference and the heading
           cannot name a year the money will not buy.

           `registrationOpen` is asked as well, and it is what keeps the days before the
           league's first sale (15.10.2026) as they were: there is nothing to pay for yet, and
           the sentence that says so stays where it was. The transfer panel below is NOT
           read off `payable`: a transfer window is the window and nothing else. */
        const payingSeason = seasonBeingPaidFor(today)
        const payable = windowOpen || (registrationOpen(today) && who.standing !== 'standing')
        const team = teams.find((one) => one.id === myTeamId)
        /* FROM 1 JANUARY TO 31 MARCH A MEMBER WITH NO TEAM MAY STILL ENTER ONE OR FOUND ONE (owner,
           22.12.2026, PDL P13), and the panel below says it by his state: to him that the door is open
           until 31 March, to a member in a team that the window is shut and when it opens („Moja
           članarina” od 1. januara piše dve rečenice po stanju, the owner's addition of the same day). */
        const enteringAlone = team === undefined && aTeamMayBeEnteredAloneDuringTheSeason(today)
        /* THE FOUR AMOUNTS THIS SCREEN QUOTES, EACH AS A LIST OF NONE OR ONE.
         *
           A list even where exactly one row is expected, which is the portal's own idiom
           for a row that might not be there (`ofKind`, `data/priceList.ts`):
           „Walked as a list, the case where it is missing is the empty list and needs no
           guard at all." Read off a constant, all four were always there and none of them
           could be absent; read off an answer, what arrives is whatever the table holds.
         *
           **Which is a boundary rather than a fear, and it is named where it is drawn.**
           The four periods tile the year with no gap and no overlap, and the side that can
           hold them to it does (`PriceListRowsTest` on the server). This side cannot, so a
           sentence with no amount to put in it is not drawn at all rather than drawn around
           a figure nobody sent. */
        const inBoth = pricedInBoth(prices)
        const due = inForceOn(inBoth, today)
        const junior = ofKind(inBoth, A_LEVEL)
        /* What a member is credited for everyone they bring in. Nobody pays it, so it is
           not a price of membership at all, and it is set on the price list because the
           owner asked for it there (12.08.2026: „ovo admin treba da konfiguriše na strani
           cenovnika takođe"). */
        const credited = ofKind(inBoth, A_REFERRAL)
        /* And what a payment from abroad costs to process, which is the one row with no
           dinar side - there is no intermediary there to pay (PDL, owner 04.08.2026) - so
           it is read off the whole answer and never off `inBoth`. */
        const processing = ofKind(prices, A_FEE)
        /* A member freed of the fee owes nothing at all (the rulebook's article „Cena i rokovi", PDL P16),
           and twenty nine of the thirty two members in the data are freed of the fee. */
        /* **OFF THE ANSWER THAT CARRIES IT TO HIM, AND NOT OFF THE PUBLIC LIST**
           (21.09.2026). This read `me.membershipBasis`, and `/api/competitors` decides
           that field by asking whether the CALLER is the administration rather than
           whether the row is his (`CompetitorApi`), so a member is not given it even on
           his own row. Read there it came back nothing for every member, „freed of the
           fee" was false, and this screen opened the renewal with a payment slip on it:
           a member who owes the league nothing, asked for money.

           The owner's decision has both halves in one sentence, 20.09.2026: „Clan vidi
           SVOJ osnov clanstva; tudj ne vidi niko osim administracije." `/api/me` is
           where the first half lives, and the session remembers what it said
           (`session/context.ts`).

           **AND IT IS THE BASIS OF THE SEASON ON SALE, since 18.10.2026** (owner, PDL P8, „Osnov
           članstva ima jedan dom, zapis po sezoni"): „do 14.10. je osnova 2027, od 15.10 je osnova
           2028." The server answers the basis of its season on sale with that season beside it,
           off his membership row of it. This screen takes it as the basis of ITS season on sale
           only when the two name the same year, so a basis the server gave about another season
           never stands in for the one being sold here. Until that day the basis came off a
           per-person column, so a member freed of 2027 was asked to pay and one let in on his
           balance was told nothing; both are now one row of one season.

           `held` is whether he holds the season on sale AT ALL, on whichever basis: a member who
           holds it is offered no payment for it. It is read off the season rather than off the
           word, so a word the portal does not know is still a season he holds and is never
           turned into „you pay" (`session/theServer.ts`). */
        const held = myMembershipSeason !== null && myMembershipSeason === payingSeason
        const heldOn = held ? myMembershipBasis : null
        const feeExempt = heldOn === 'feeExempt'
        /* THE LIST OF MEMBERS USED TO BE READ HERE AND IS NOT ANY MORE, and the
           reason it was is worth keeping: the credit was counted off it, and counted
           straight off the FILE somebody an administrator had deleted went on earning
           their referrer six hundred dinars (ADL A8, a deleted record is freed from
           everything and not only from a list). Since 21.09.2026 the count arrives
           WORKED OUT by the one place that still knows both halves of the rule, so
           there is no list here to lay an overlay over. It arrived on the caller's own
           row of that very list until 25.09.2026, and P26a moved it to `/api/me` with
           the link beside it; the sentence above is about the LIST and is untouched by
           that, because the list stopped being counted either way.

           **What that costs, said rather than left to be found:** a member an
           administrator deletes during THIS VISIT is still in the server's count until
           the deletion reaches the server, because the overlay cannot reach a number
           that was added up before it was handed over. The overlay is a stand-in for a
           database that does not take writes yet (ADL A8); the day it does, this is one
           of the places that stops having a gap rather than one that needs a fix. */
        /* WHAT THIS MEMBER ACTUALLY OWES IS NOT WORKED OUT HERE ANY MORE, since 25.10.2026.

           It was: the slip, the code and PayPal read the price list's row of the period in force,
           which is the adult fee with no balance taken off it. The junior fee could not be applied
           on this side at all (the year of birth left the record on 13.09.2026, and an age band
           cannot answer it), so a junior was quoted the adult figure, and a member with a balance
           was asked for the whole fee. The server knows both, and `GET /api/me/membership` answers
           what he sends (`member/WhatHeSends.tsx`). The price list below stays for what it says to
           everybody: what a membership costs today and the junior rate. */
        const methods = methodsFor(myCountry)
        /* What the member scans and what the association books. It named the
           first season for ever, so from October 2027 the heading would have
           said 2028 while the reference said 2027.

           The purpose says what the money is for and the reference says whose it
           is, which is the split a bank statement is reconciled by (owner,
           31.07.2026). */
        const purpose = paymentPurpose(payingSeason)
        /* THE EMPTY STRING FOR SOMEBODY WITH NO NUMBER, and it is the value the code, the slip and
           PayPal are all asked of (see the note above `Membership`). */
        const reference = paymentReferenceOrNone(payingSeason, memberNumber)

        return (
          <div className="member">
            <h1>{t('membership.title')}</h1>

            <section className="member__panel" aria-labelledby="membership-status">
              <h2 className="profile__section" id="membership-status">
                {t('membership.status')}
              </h2>
              <p className="membership__state">
                {neverPaid
                  ? /* NOT „Član od {season}. sezone.", which is said of somebody who is one. He has
                       registered and the league has not recorded a fee, so he is told exactly that
                       and what follows from it (`membership.notPaidYet`). And where his balance
                       covers the fee, how he gets the number is the button and not a moderator
                       (PDL, 25.10.2026). */
                    t(coveredNow ? 'membership.notPaidYetCovered' : 'membership.notPaidYet')
                  : feeExempt
                  ? /* **The season being sold, since 18.10.2026, and no longer the one he is in.**
                       The owner on that day (PDL P8, „Koja sezona se prikazuje"): „do 14.10. je
                       osnova 2027, od 15.10 je osnova 2028", in the moderation and in „Stanje"
                       alike, with the year. That overturns the reading of 06.09.2026 that stood
                       here, by which this line named the season running and the panel below the
                       one being renewed.

                       The year is the season on sale, which `held` has already required the
                       server's answer to name, so it is read from the clock and never typed
                       (ADL, 31.07.2026): before the league's first season that is 2027, inside
                       the window the season after the one running. */
                    t('membership.feeExempt', { season: payingSeason })
                  : t('membership.active', { season: myFirstSeason })}
              </p>
              {/* AND THE OTHER TWO BASES OF THE SEASON ON SALE, said with its year (PDL P8,
                  18.10.2026, „u „Stanje” na „Moja članarina” stoji osnov sezone koja se tog
                  dana prodaje, uz godinu"). A member freed of it is told so in the line above,
                  in place of the line about since when he is a member; these two stand under
                  that line instead of replacing it, because paying is the ordinary way to be
                  one. The words are the agent's and the owner changes them on QA. */}
              {heldOn === 'payment' && (
                <p className="member__note">{t('membership.paidFor', { season: payingSeason })}</p>
              )}
              {heldOn === 'balance' && (
                <p className="member__note">
                  {t('membership.paidFromBalance', { season: payingSeason })}
                </p>
              )}
              {/* Both amounts, side by side, and no choice between them (PDL
                  P8, owner 31.07.2026): the price follows from where a member
                  lives, the portal works it out, and what the older rule
                  forbade was reading one as a conversion of the other. The ban
                  on showing them together was replaced by a ban on picking. */}
              {/* Nothing about a PRICE to somebody who owes none for the season on sale: the line
                  that says what it costs today and the junior rate. The slip was taken away from a
                  member freed of the fee and these sentences were not, so the screen still quoted
                  the fee and the junior rate to somebody it had just told they pay nothing.

                  **ON `held` AND NOT ON `feeExempt` ALONE, since the review of PR 562 (PENDING
                  29388).** A member who holds the season on sale by a payment or on his balance owes
                  nothing for it either, and the panel above tells him it is paid (`paidFor`,
                  `paidFromBalance`) and then went on to quote what it costs today: measured on
                  1 November 2027 for `payment 2028`, „Članarina za sezonu 2028 je plaćena." followed
                  by „Danas članarina košta 40 EUR". `held` is the season on sale and that season
                  only (PDL P8, 18.10.2026), so a member who holds the RUNNING season after 15
                  October is still quoted the price of the next one, which is the one thing he can
                  still be asked for; the running season is not touched anywhere (owner, from
                  15.10: no payment, no basis, no cancellation on it).

                  **THE PROCESSING FEE IS NOT A PRICE IN THIS SENSE AND IS NOT BEHIND `held`** (the
                  sentence below the price line; review of PR 609, round 1). */}
              {!held &&
                (registrationOpen(today) ? (
                  /* One walk of the list of none or one. The sentence carries two amounts
                     and there is no honest sentence with only one of them, so where the
                     answer holds no period in force this says nothing rather than quoting
                     a figure nobody sent. */
                  due.map((row) => (
                    <p className="member__note" key={row.key}>
                      {t('membership.priceNow', {
                        eur: money(row.eur, locale),
                        rsd: money(row.rsd, locale),
                      })}
                    </p>
                  ))
                ) : (
                  <p className="member__note">{t('membership.notYetSold')}</p>
                ))}
              {/* What a payment carries besides the fee, said to EVERY member on this screen,
                  whatever he holds and whether he is freed of the fee or not (PDL P8, owner
                  04.08.2026, „Taksa se prikazuje svima, samo je ne plaćaju svi.": „a ekran
                  članarine ima jednu rečenicu za sve, koja kaže i ko je plaća"). The fee is
                  something a member should be able to look up, the same way both prices are shown
                  to everybody and only the choice between them is not offered. What differs is
                  who pays it, and the sentence says that.

                  So it is behind neither `feeExempt` nor `held`. It was behind `!feeExempt` with
                  no decision recorded for it, and PR 609 first moved it behind `!held` with the
                  price; both took it from somebody the decision says it is shown to (review of
                  PR 609, round 1: on 1 March 2027 a member holding 2027 read it before and none
                  after). Only the date gate stays, since before the sale opens there is nothing
                  to carry it.

                  Beside the price rather than inside the renewal window: for
                  the nine months a season is running the price is quoted and
                  the window is shut, and the sentence was missing exactly
                  then. */}
              {registrationOpen(today) &&
                processing.map((fee) => (
                  <p className="member__note" key={fee.key}>
                    {t('membership.costs', { fee: money(fee.eur, locale) })}
                  </p>
                ))}
              {!held &&
                junior.map((row) => (
                  <p className="member__note" key={row.key}>
                    {t('membership.junior', {
                      eur: money(row.eur, locale),
                      rsd: money(row.rsd, locale),
                    })}
                  </p>
                ))}
              {who.standing === 'lapsed' && <LapsedCalendar reader={who.memberNumber} />}
            </section>

            {/* THE CHOICE OF CATEGORY IS A SECTION OF ITS OWN, AND NOT PART OF RENEWING.
                PDL §12, owner 27.09.2026: „Clanove radnje na strani clanarine su tacno dve:
                uplata (izvan portala) i izbor kategorije." Two acts, so two sections - and
                nested inside the renewal's own conditions it was gated on both of them by
                accident:

                - `feeExempt` hid it from a member freed of the fee, which is TWENTY NINE of
                  the thirty two members in the shipped data. The owner's sentence of
                  26.09.2026 names payment and dismisses it in the same breath: „Clan je nov,
                  uplatio je clanarinu (ili nije), ali moze da bira u koju ce kategoriju."
                - `windowOpen` is `inYearlyWindow`, which shuts at the end of 31 December,
                  while the member's own deadline is 10:00 on 1 January. Ten hours of it were
                  unreachable, on the one morning of the year every input arrives at once.

                Now it is drawn exactly when the server says there is a choice to draw, which
                is the only side that can answer either question. */}
            {standing !== null && (
              <section className="member__panel">
                {/* THE LEGEND IS THE BOX'S NAME, EXACTLY AS IT WAS, and the first draft of
                    this change got that wrong in a way jsdom could never see (ADL A18).
                    It moved the question into an `<h2 className="profile__section">` and
                    pointed the fieldset at it with `aria-labelledby` - which reads fine and
                    left `.renewal legend` in `Member.css` matching NOTHING in the portal,
                    seven declarations of it, with `.renewal` having exactly one user. The
                    box lost the only styling its own name had and every case stayed green,
                    which is the fault A18 is written about arriving through the markup
                    instead of through the sheet.

                    So the appearance is not redesigned here at all. What this increment
                    changes is WHERE the box stands and that it is wired; the question is
                    still the legend, styled by the rule written for it. A heading for the
                    section was considered and dropped for the same reason: it would have
                    said the question a second time. */}
                <fieldset className="renewal">
                  <legend>{t('membership.chooseCategory', { season: standing.season })}</legend>

                  {/* CHECKED OFF THE ANSWER AND NOT `defaultChecked`, which is the whole of
                      what wiring these changed. PDL §13, owner 27.09.2026: the age category
                      „svakako treba da bude automatski izabrana od pocetka, a korisnik uvek
                      moze da prebaci na ovu drugu opciju" - so the default is the age band
                      and it is the SERVER's default, written down in the column at
                      registration. Left on `defaultChecked` the box opened on the age band
                      every visit, and a member who chose the beginners' category in October
                      came back in November to find his own screen disagreeing with the
                      portal. */}
                  <div className="field field--checkbox">
                    <div className="field__confirm">
                      <input
                        className="field__control"
                        type="radio"
                        id="cat-age"
                        name="category"
                        checked={!standing.firstSeason}
                        disabled={!standing.open || choosing}
                        onChange={() => void choose(false)}
                      />
                      <label className="field__label" htmlFor="cat-age">
                        {t('membership.ageBand')}
                      </label>
                    </div>
                  </div>

                  {/* DISABLED FOR TWO DIFFERENT REASONS AND BOTH COME FROM THE SERVER: he has
                      left the beginners' category for good (PDL P7, „izlazak je nepovratan"),
                      or his deadline has passed. Kept as one condition because a disabled
                      control says only „not now" either way, and the sentence underneath is
                      what says which: the deadline over both options where it has passed, and
                      otherwise whether the beginners' category is his. */}
                  <div className="field field--checkbox">
                    <div className="field__confirm">
                      <input
                        className="field__control"
                        type="radio"
                        id="cat-first"
                        name="category"
                        checked={standing.firstSeason}
                        disabled={!standing.firstSeasonAllowed || !standing.open || choosing}
                        onChange={() => void choose(true)}
                      />
                      <label className="field__label" htmlFor="cat-first">
                        {t('membership.firstSeasonBand')}
                      </label>
                    </div>
                  </div>

                  {/* THE DEADLINE, over both options: once it has passed, or where the server has just refused
                      the press for it, which `useMyCategory` answers by holding the box. Said once, and as a
                      status where it answers something he did (WCAG 2.2 SC 4.1.3): the focus stays where he put
                      it, and swallowed the radio would move back on its own with nothing saying why, which
                      PDL.md:1659 calls worse than no control at all. */}
                  {(!standing.open || refusal !== null) && (
                    <p className="member__note" role={refusal !== null ? 'status' : undefined}>
                      {t('membership.choiceRefused')}
                    </p>
                  )}

                  {/* AND WHY THE BEGINNERS' CATEGORY IS NOT HIS, which the deadline does not take away: his
                      wish stays ticked and he runs in his age band, so without it the page reads as if the
                      portal had lost his choice (PDL P7, 27.09.2026). That it is still open to him is said
                      only while it is. */}
                  {(standing.open || !standing.firstSeasonAllowed) && (
                    <p className="member__note">
                      {standing.firstSeasonAllowed
                        ? t('membership.firstSeasonOpen', { points: FIRST_SEASON_POINTS })
                        : t('membership.firstSeasonClosed', { points: FIRST_SEASON_POINTS })}
                    </p>
                  )}

                  {/* WHAT HE ACTUALLY RUNS IN, AND NOT WHAT HE TICKED (PDL P7, owner, 18.10.2026,
                      „Izbor kategorije se vidi odmah i svuda": „strana članarine kaže koju
                      kategoriju član zaista dobija za tu sezonu (izvedenu: želja i pravo)"). Read
                      off `category`, the one field of the route that is the wish AND the right
                      together (`TheChoiceAsItStands`), so a member whose wish was overtaken by a
                      verified result reads his age band here while his radio stays on the wish -
                      which is what the journal's „čuva se ŽELJA, ne kategorija" means on a screen.
                      Both the season and the category are the route's, never this side's. */}
                  <p className="member__note">
                    {t('membership.categoryYouRunIn', {
                      season: standing.season,
                      category: categoryLabel(standing.category, t),
                    })}
                  </p>

                  {/* AND EVERY OTHER WAY THE CHOICE CAN FAIL, said as the rest of the portal says it
                      (owner, 25.10.2026, PDL „Poruka o probnoj šifri na svakom ekranu koji upisuje:
                      odgovori od 25.10.2026": „Izbor kategorije kaže svaki neuspeh, kao ostali ekrani").
                      The site locked is one of them, and `ServerSaid` draws it with the way to a new tab
                      (`TheSiteIsLocked`). No refusal reaches this, so no route's words are handed in. */}
                  {failure !== null && <ServerSaid answer={failure} refusals={{}} />}
                </fieldset>
              </section>
            )}

            <section className="member__panel" aria-labelledby="membership-renewal">
              <h2 className="profile__section" id="membership-renewal" tabIndex={-1} ref={renewalHeading}>
                {t(neverPaid ? 'membership.firstPayment' : 'membership.renewal', {
                  /* THE SEASON OF THE PAYMENT ONLY WHERE A PAYMENT IS TAKEN. The heading stands
                     over the sentence for a shut panel too, and for a member whose fee stands
                     or who is freed of it that sentence is about the renewal still to open, which
                     is the next season: measured on 120 renderings, every one of those read
                     „2028" before this branch and read „2027" when this was `payingSeason`
                     alone. */
                  season: !held && payable ? payingSeason : nextSeason,
                })}
              </h2>

              {/* WHAT THE PRESS OF „AKTIVIRAJ ČLANSTVO" CAME TO, here and not beside the button, which
                  every answer takes away (`lettingIn` above). Let in: the season the server names and,
                  where he had none, the number it gave him (owner, 25.10.2026, the agent's words). Refused
                  or unanswered: the route's own sentence for each, through `ServerSaid`, which draws it as
                  an alert. Nothing for a „done" the screen cannot read: the page the server is then asked
                  for says what stands, and the focus goes to the heading above. */}
              {lettingIn.outcome !== null && lettingIn.outcome.got !== 'unread' && (
                  <div
                    ref={saidAboutLettingIn}
                    tabIndex={-1}
                    role={lettingIn.outcome.got === 'in' ? 'status' : undefined}
                  >
                    {lettingIn.outcome.got === 'in' ? (
                      <>
                        <p className="member__note">
                          {t('membership.letIn', { season: lettingIn.outcome.season })}
                        </p>
                        {lettingIn.outcome.newNumber !== null && (
                          <p className="member__note">
                            {t('membership.letInNumber', { number: lettingIn.outcome.newNumber })}
                          </p>
                        )}
                        {/* AND THE WAY TO THE PICTURE AND THE WORDS ABOUT HIMSELF, beside the sentence
                            that he is in (owner, 06.11.2026, PDL „Boksovi „Profilna slika" i „Tekst o
                            sebi" prelaze sa Podešavanja": „Veza ka slici i opisu uz rečenicu „Članstvo za
                            sezonu ... je aktivirano." na Mojoj članarini ostaje"). To the boxes on „Moji
                            podaci" since 07.11.2026 (owner, PDL „Član svojim podacima pristupa iz glavnog
                            menija”: „Veza uz „Članstvo za sezonu ... je aktivirano.” vodi na „Moji
                            podaci”"), at `#slika`, which is where the boxes stand on that page. No number in
                            it: the page is his whoever he is. The words are the assistant's. */}
                        <p className="member__note">
                          <Link to={`/${locale}/${MY_DATA_ADDRESS}#${THE_PICTURE_AND_THE_WORDS}`}>
                            {t('membership.letInBoxes')}
                          </Link>
                        </p>
                      </>
                    ) : (
                      <ServerSaid answer={lettingIn.outcome.answer} refusals={WHEN_LETTING_MYSELF_IN} />
                    )}
                  </div>
                )}

              {/* A member freed of the fee owes nothing, ever (the rulebook's article „Cena i rokovi", PDL
                  P16). Only the line about their status said so, while the
                  whole of the renewal underneath went on being drawn: a price,
                  „Uplati sada", the recipient, a reference number and a QR code
                  for 4.800 RSD they do not owe. Twenty nine of the thirty
                  members in the data are freed of the fee, so that was very nearly the
                  only thing this screen ever showed. */}
              {feeExempt ? (
                <p className="member__note">{t('membership.feeExemptNoRenewal', { season: payingSeason })}</p>
              ) : held && payable ? (
                /* HE HOLDS THE SEASON ON SALE ALREADY, on a payment or on his balance, so there
                   is nothing to pay for it and no slip, no QR code and no reference are drawn
                   (PDL P8, 18.10.2026). Until that day only an exemption shut this panel, and a
                   member who had paid for next season was shown the slip for it again.

                   ONLY WHERE A PAYMENT WOULD OTHERWISE BE OFFERED (`held && payable`), and not
                   wherever he holds it. From 1 January to 14 October the season on sale is the
                   running one and every member whose fee stands holds it, so `held` alone drew
                   this sentence to all of them and took away the one they were told before:
                   when renewal opens (PDL P8, 16.10.2026: the member whose fee stands and the freed one „ostaju
                   kako su bili"). Where nothing would be offered anyway, the shut panel's
                   sentence below stays. */
                /* NOT DRAWN TWICE (owner, 11.11.2026): where the state line above already says `membership.paidFor`,
                   which reads the same, the renewal panel draws nothing. */
                heldOn === 'payment' ? null : (
                  <p className="member__note">
                    {t('membership.alreadyPaid', { season: payingSeason })}
                  </p>
                )
              ) : payable ? (
                <>
                  <p className="member__note">
                    {t(neverPaid ? 'membership.firstPaymentOpen' : 'membership.renewalOpen')}
                  </p>

                  {/* THE ONE SENTENCE A PAYMENT MADE OUTSIDE THE WINDOW OWES HIM (PDL P8, the row
                      „1. aprila do 10. novembra: 40 EUR, bez prava rangiranja"): what he pays
                      now does not give the right to be ranked. Read off the row in force and
                      not off the date, so it is drawn exactly where the served list says the
                      period carries no such right, and never inside the window, where every
                      period does. The words are mine and the owner changes them on QA. */}
                  {due
                    .filter((row) => row.ranking === false)
                    .map((row) => (
                      <p className="member__note" key={row.key}>
                        {t('membership.noRanking')}
                      </p>
                    ))}

                  {/* WHAT HE SENDS IS THE SERVER'S, since 25.10.2026 (PDL, 26.09.2026: „QR se kuje na
                      iznos minus balans"), and it is a part of its own because its read writes the
                      promise of the season: mounted here, inside the one branch of the panel that
                      offers a payment, it is asked exactly where a slip is about to be drawn and
                      nowhere else (`member/WhatHeSends.tsx`). */}
                  {/* KEYED BY HOW MANY TIMES THE SERVER WAS ASKED AGAIN after a press of „Aktiviraj
                      članstvo", so a refusal because the balance no longer reaches the fee reads what
                      he owes once more and draws the slip for the rest (`useLetMeIn`). */}
                  <WhatHeSends
                    key={lettingIn.readAgain}
                    asked={who.standing === 'neverPaid' ? who.account : who.memberNumber}
                    season={payingSeason}
                    methods={methods}
                    neverPaid={neverPaid}
                    purpose={purpose}
                    reference={reference}
                    sending={lettingIn.sending}
                    movedFrom={lettingIn.outcome?.got === 'not' ? lettingIn.outcome.movedFrom : null}
                    onLetMeIn={(seen) => {
                      void lettingIn.letMeIn(neverPaid, seen)
                    }}
                    onCovered={setCoveredNow}
                  />
                </>
              ) : (
                <p className="member__note">{t('membership.renewalShut')}</p>
              )}
            </section>

            {/* NOT DRAWN TO SOMEBODY WHO HAS NOT PAID, and the whole panel rather than its
                sentences one by one. It is about getting into a team, getting out of one and
                when either can be done, and he may do neither: PDL P8, „Šta sme neplaćen član"
                (10.10.2026), „Ne sme [...] timove". Its „U tim ulaziš prijavom na strani tima"
                would be a promise the server answers 404, and „Trenutno nisi ni u jednom timu"
                under a heading about a window he cannot use is a sentence about nothing. Derived
                from that entry rather than asked, and said so here and in the pull request. */}
            {!neverPaid && (
            <section className="member__panel" aria-labelledby="membership-transfer">
              <h2 className="profile__section" id="membership-transfer">
                {t('membership.transferWindow')}
              </h2>
              <p className="member__note">
                {team === undefined
                  ? t('membership.noTeam')
                  : t('membership.inTeam', { team: team.name })}
              </p>
              <p className="member__note">
                {windowOpen
                  ? t('membership.transferOpen', { season: nextSeason })
                  : enteringAlone
                    ? t('membership.transferAlone')
                    : t('membership.transferShut')}
              </p>
              {/* HOW A MEMBER GETS INTO A TEAM, in the words the owner chose on 10.10.2026 (T5,
                  between offered outcomes, the agent's wording): „U tim ulaziš prijavom na
                  strani tima ili prihvatanjem poziva koji ti stigne u sanduče." A sentence and
                  not a button, because both ways in are pressed elsewhere: „Prijavi se u tim"
                  on the team's own page (`pages/AskingThisTeam.tsx`) and „Prihvati" in the
                  inbox (`member/ServedTeamInvite.tsx`).

                  It said until that day that moving to another team „se dogovara van portala"
                  and that the administration enrols the member, which was written on
                  26.09.2026 while neither way in had a route a screen called. From T5 on that
                  was the opposite of PDL P13, „Učlanjenje ide u oba smera kroz portal". */}
              {(windowOpen || enteringAlone) && <p className="member__note">{t('membership.askToJoin')}</p>}

              {/* AND THE ONE THING A MEMBER MAY REALLY DO TO HIS OWN MEMBERSHIP OF A TEAM,
                  since this branch: `DELETE /api/teams/{id}/membership` has existed since
                  24.09.2026 and no screen called it (`member/teamExit.ts`).

                  DRAWN ONLY INSIDE THE WINDOW, WHICH IS THE DECISION AND NOT THIS SCREEN'S
                  CAUTION. Owner, 24.09.2026: „Iz tima se izlazi u ISTOM PROZORU u kom se i
                  ulazi (1.10-31.12)", and the shape a shut window takes is the one PDL of
                  05.09.2026 already fixed for the other direction: „Van tog roka dugmeta
                  „Predloži tim" NEMA, a na njegovom mestu stoji rečenica kad se rok otvara."
                  That sentence is `membership.transferShut` two paragraphs up, which the
                  portal has drawn here since before this button existed, and it is the same
                  condition `membership.askToJoin` right above is drawn under. So there is
                  nothing to add for the shut case and nothing here invents a second one.

                  WHICH IS A DIFFERENT ANSWER FROM `pages/TeamDetail.tsx`, AND THE DIFFERENCE
                  IS RECORDED RATHER THAN LEFT TO LOOK LIKE A SLIP. That screen offers its
                  „Obriši" on every day of the year and lets the route refuse it, because the
                  same act is the administration's (PDL P13b: „ista radnja") and the
                  administration's screen has no sentence about the window to put in its
                  place. This one has, and it is already on the page.

                  AND THE REFUSAL STILL COMES OFF THE ANSWER, because the condition above is
                  not the window's second home but the same predicate the route reads
                  (`data/season.ts#inYearlyWindow` and `SeasonClock.transferWindowOpen` are
                  one pair of constants, which `SeasonClock` states on its own side). What is
                  left is the race the condition cannot close: the window shuts at midnight on
                  31 December, and a member who drew this button at 23.59 and pressed it a
                  minute later meets a route that has changed its mind. `useMyCategory`
                  answers exactly that case for the category box and gives the reason - being
                  told why beats watching a control do nothing (PDL.md:1659).

                  ONLY WHERE THERE IS A TEAM TO LEAVE. `myTeamId` is null for sixteen of the
                  thirty two members in the data, and „Trenutno nisi ni u jednom timu." is
                  what they read above instead. */}
              {windowOpen && team !== undefined && (
                <>
                  {/* THE QUESTION STANDS ABOVE THE ROW AND NOT INSIDE IT, WHICH IS MEASURED
                      RATHER THAN A PREFERENCE. `member__links` is a flex row with `wrap`, so
                      a paragraph put among the buttons is a flex item: at 360 it took a line
                      of its own and the two buttons dropped under it, and at 1280 it sat on
                      ONE line with „Potvrdi izlazak" jammed against the full stop after
                      „administracija." Two widths, two different things being read. Outside
                      the row it is a paragraph at every width and the row underneath holds
                      buttons only, which is the arrangement `pages/TeamDetail.tsx` states the
                      reason for on its own refusal sentence.

                      It carries the name of the team, so the two buttons under it need no
                      name of their own: `aria-describedby` hands a screen reader the whole
                      sentence when „Potvrdi izlazak" takes focus. There is one of these on
                      the page, so there is no second question it could be confused with -
                      which is why `admin/EntityEditor.tsx` puts the name on all three of ITS
                      buttons and this does not. */}
                  {asking && (
                    <p className="member__note" id="leave-team-ask">
                      {t('membership.leaveTeamAsk', { team: team.name })}
                    </p>
                  )}
                  <div className="member__links">
                    {asking ? (
                      <>
                        <button
                          type="button"
                          className="button button--primary"
                          aria-describedby="leave-team-ask"
                          aria-disabled={leaving ? true : undefined}
                          onClick={() => {
                            /* Reachable means pressable, as everywhere else on this portal:
                               `aria-disabled` does not stop a click by itself, so the refusal
                               lives here as well as on the attribute. */
                            if (outstanding.current) {
                              return
                            }

                            void leaveTheTeam(team.id)
                          }}
                        >
                          {t('membership.leaveTeamSure')}
                        </button>
                        <button
                          type="button"
                          className="button"
                          /* TOLD OFF WHILE THE LEAVING IS OUT, which is what „Potvrdi izlazak"
                             beside it already is and for the same reason: a control that goes
                             away takes the keyboard focus with it. Owner, 02.10.2026, choosing
                             between three outcomes he was priced: „Ne", „Odustani" and Escape do
                             nothing while a request is out, and the question closes itself when
                             the answer arrives, whichever answer it is (`leaveTheTeam`). */
                          aria-disabled={leaving ? true : undefined}
                          onClick={() => {
                            /* Reachable means pressable, so the refusal lives here as well as
                               on the attribute - and it reads the REF, as „Potvrdi izlazak"
                               does, so a press that arrives before the render the state would
                               cause finds the same answer. Put away with the request out, the
                               question would say „I took it back" over a leaving that goes on:
                               a 409 was then drawn under „Izađi iz tima" and a 204 took him out
                               of the team without the screen having said so. */
                            if (outstanding.current) {
                              return
                            }

                            setAsking(false)
                            /* The reason of the last attempt goes when the member, having
                               asked again, puts the question away. Left standing,
                               „Prelazni rok je zatvoren..." would sit under a button that
                               asks nothing and read as a refusal of the NEXT thing
                               pressed. (After a refusal itself it stands: it is the
                               answer, and it stands beside the button that asked.) */
                            setRefusedTheExit(null)
                          }}
                        >
                          {t('membership.leaveTeamKeep')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="button"
                        ref={opener}
                        onClick={() => {
                          setAfterAnAnswer(false)
                          setAsking(true)
                        }}
                      >
                        {t('membership.leaveTeam')}
                      </button>
                    )}
                  </div>
                  {/* SAID IN WORDS, ONLY WHILE IT IS TRUE (WCAG 2.2 AA, 4.1.3), and in the
                      portal's own sentence for a request that is out: `results.sending` is read
                      by the two forms that send a result and four other keys carry the same
                      words, so nothing new was written. Under the row rather than inside it,
                      which is where the refusal that replaces it is drawn, for the reason that
                      note gives. */}
                  {leaving && (
                    <p className="member__note" role="status">
                      {t('results.sending')}
                    </p>
                  )}
                </>
              )}
              {/* WHY A LEAVING DID NOT HAPPEN, under the row it was pressed in rather than
                  inside it, which is `pages/TeamDetail.tsx`'s own arrangement: `member__links`
                  is a flex row, so a sentence of this length put among the buttons would be a
                  flex item stretching the row. `ServerSaid` draws it as an alert, so the
                  reader hears it as it appears; the question has closed with the answer and
                  the focus is on „Izađi iz tima", the button the sentence stands beside. */}
              {refusedTheExit !== null && (
                <ServerSaid answer={refusedTheExit} refusals={WHEN_LEAVING_A_TEAM} />
              )}
            </section>
            )}

            {/* HIS RACING PAIRS, RIGHT UNDER THE TRANSFER WINDOW (PDL P11, owner, 18.10.2026: „Može
                ispod prelazni rok u Mojoj članarini"): the way to end each and the questions still
                standing, moved here off his profile, whose line keeps only „Trkački par: [ime]".
                Not drawn to somebody who has not paid, for the reason the panel above is not: PDL
                P8, „Šta sme neplaćen član", „Ne sme [...] parove". */}
            {memberNumber !== null && <MyRacingPairs memberNumber={memberNumber} />}

            {/* The referral programme, and the balance it pays into.
             *
                One amount and not two, and it is the one this member is
                credited in: whoever pays in dinars is credited in dinars
                (data/paymentQr.ts decides that by the country on the profile,
                and it decides it here too, so the two can never disagree). The
                balance underneath used to be „0 EUR" for everybody, under a
                sentence promising dinars.

                **The balance underneath is the book's and not a sum worked out here.** It
                was the amount of a referral times how many he had brought in whose fee
                stands, until 22.10.2026, and that is not a balance: it knows nothing of
                what was spent, moves with the price list, falls to nought when the member
                he brought lapses, and does not see one whose link was taken off or whose
                profile was deleted, though the money in the book stays. Measured: an
                administrator activated a member the owner had brought in, the book held 600
                RSD, and this line said „0 RSD". `MyBalanceLine` reads it off
                `GET /api/me/balance`, in the currency the server keeps it in, and that route answers every
                member (the owner is freed of the fee) and writes nothing.
                The sentence above it, about what ONE referral brings, is still the price
                list's and still drawn from it.

                Read off `GET /api/pricing` since 26.09.2026, because that is where an
                administrator sets it (owner, 12.08.2026) and what is typed there has to
                be what is promised here. It used to be the bundled row with the
                session's overlay on top, which meant the promise a member read was
                whatever THIS build shipped: a figure the administration had raised
                reached the price table in his own browser and nowhere else.

                It says when the credit lands, and that is not a detail: it lands
                when the new member's fee is activated, never at registration, so
                nobody is paid for an account that was opened and left. */}
            <section className="member__panel" aria-labelledby="membership-referral">
              <h2 className="profile__section" id="membership-referral">
                {t('membership.referral')}
              </h2>
              {/* The list of none or one again. Walked twice rather than once around the
                  whole section, which is measured rather than tidy: the LINK between the
                  two is this member's own and has nothing to do with what a referral is
                  worth, so an answer that carried no referral row would have taken his
                  personal link off the screen with it - and the link is the one thing on
                  this section he is meant to copy and send. */}
              {credited.map((row) => (
              <p className="member__note" key={row.key}>
                {t('membership.referralNote', { amount: inTheirCurrency(myCountry, row, locale) })}
              </p>
              ))}
              {/* The code and not the member number. That number is public and
                  consecutive: it is the address of a profile and the sign in
                  list prints it beside every name, so anybody could assemble
                  somebody else's link, or credit themselves with a member they
                  never brought. The origin comes from the one place that holds
                  it, so a change of domain does not leave this link behind.

                  AND THE CODE ITSELF COMES OFF THE SESSION, never off a list. It
                  was on the caller's own row of `/api/competitors` until P26a;
                  the owner took it off that list so that a list anybody may read
                  carries nobody's link under any condition, and so that the
                  member whose fee has lapsed - who has no row there at all - is
                  told what V24 section 6 promises him. */}
              {/* Nothing where the answer carried no code, and since 25.10.2026 that means no
                  box to copy at all (owner, 25.10.2026, chosen as offered). It means the one
                  road there is left, `GET /api/me`, saying nothing - a visitor, an account that
                  races for nobody, or a value the portal does not read. Until that day the
                  address was drawn with nothing after `?preporuka=`, a link that plainly did not
                  credit anybody; in the path the same nothing is the registration page itself,
                  which works, so it is not drawn. */}
              {/* The copy button and its confirmation, in the one shape the whole portal
                  now uses for a value a member copies by hand (`components/CopyField.tsx`,
                  pulled out of this exact spot on 27.09.2026 when the PayPal fields below
                  needed the same shape). No label: the heading and the sentence above
                  already say what the box holds, and a label repeating that would be the
                  same fact said twice. */}
              {referralLinks.map((link) => (
                <CopyField
                  key={link}
                  value={link}
                  copyButtonLabel={t('membership.copyReferralLink')}
                  copiedMessage={t('membership.linkCopied')}
                  failedMessage={t('membership.copyFailed')}
                />
              ))}
              {/* Keyed by whose it is, which is the number of a member and the account of
                  somebody who has not paid: the screen above has already told the two apart. And by
                  how many times the server was asked again after „Aktiviraj članstvo", because a
                  member who had a number keeps it, so the key above does not move when his balance
                  pays for the season. */}
              <MyBalanceLine
                key={lettingIn.readAgain}
                asked={who.standing === 'neverPaid' ? who.account : who.memberNumber}
              />
              <p className="member__note">{t('membership.balanceNote')}</p>
            </section>

            {/* „OBRIŠI NALOG", THE LAST THING ON THE PAGE (owner, 20.11.2026, „na kraju strane Moja
                Članarina"), for somebody who never became a member and for nobody else. Asked only for
                somebody with no number, because a number already says no; whether he may is the
                server's answer, not this line's (`LeaveThePortal`). */}
            {who.standing === 'neverPaid' && <LeaveThePortal account={who.account} />}
          </div>
        )
      }}
    </Resource>
  )
}
