import { clearResourceCache } from '../../data/client'
import { askTheServer, type Answer } from '../account/askTheServer'
import type { MyBalance } from './myBalance'
import { MY_MEMBERSHIP } from './myMembership'

/**
 * A MEMBER LETTING HIMSELF IN ON HIS OWN BALANCE, which is `POST /api/me/membership`
 * (`MyMembershipWriteApi`) and this module is its only caller on this side.
 *
 * <p><b>Owner, 26.09.2026:</b> „Balans veći ili jednak članarini aktivira članstvo bez uplate." The route
 * has stood since that decision and nothing on the portal sent it; letter G (owner, 24.10.2026) tells the
 * member to „Aktivirajte članstvo jednim klikom na strani Moja članarina", and the owner's answers of
 * 25.10.2026 (PDL, „Dugme „Aktiviraj članstvo" na „Mojoj članarini"") put the button there: „Aktiviraj
 * članstvo", with no window asking him to confirm it.
 *
 * <p><b>The same address as the read beside it, `MY_MEMBERSHIP`, and only the verb differs</b>, so the
 * two cannot part: the route that says what he owes and the route that lets him in are one resource.
 *
 * <p><b>IT SENDS WHAT HE WAS SHOWN, AND NOTHING ELSE.</b> The owner, 23.12.2026, chosen among the outcomes
 * put to him: „Pokaži nov iznos, traži potvrdu”. The route compares it with what it would take and takes
 * nothing where the two differ. No member and no season: the route names nobody but the caller and reads
 * the season off its own clock (`SeasonClock.seasonBeingPaidFor`), so there is no shape of this request in
 * which one member could spend another's balance or buy a year the day does not sell.
 *
 * <p><b>`competitors` IS DROPPED WHERE THE SERVER LET HIM IN</b>, the rule `member/teamExit.ts` keeps for
 * its own write: the public list answers `AMemberIsActive`, and this write is what makes him active, so a
 * list held from before would go on leaving him out of it. So is `roster`, whose row says he is not a member yet. 
 *
 * <p><b>AND `pricing` WHERE THE SERVER REFUSED</b>: a refusal is a fact that changed under the screen, the
 * price among them, and the panel writes the price of the list above the amount it takes. A list held from
 * before would leave the old price standing over the new amount.
 *
 * @param seen what the sentence beside the button says it takes, off the very answer it was drawn from
 */
export async function theServerWasAskedToLetMeIn(seen: MyBalance): Promise<Answer> {
  const answer = await askTheServer(MY_MEMBERSHIP, { seen: { amount: seen.amount, currency: seen.currency } })

  if (answer.got === 'done') {
    clearResourceCache('competitors')
    clearResourceCache('roster')
  }

  if (answer.got === 'refused') {
    clearResourceCache('pricing')
  }

  return answer
}

/** `MyMembershipWriteApi.THE_FEE_HAS_MOVED`: the one refusal after which the same button stands with another amount. */
export const THE_FEE_HAS_MOVED = 'theFeeHasMoved'

/** What the route says it did: the season he is now a member of and his number, old or newly drawn. */
export type LetIn = { season: number; memberNumber: string }

/**
 * What the route says it did, narrowed by looking at the answer (ADL A14), or nothing.
 *
 * <p>`MyMembershipWriteApi.Activated` carries a third component, `fromTheBalance`; it is the amount the
 * sentence beside the button already named, so the screen does not say it twice and it is not narrowed.
 */
export function letInBy(body: unknown): LetIn | null {
  if (typeof body !== 'object' || body === null) {
    return null
  }

  const season: unknown = Reflect.get(body, 'season')
  const memberNumber: unknown = Reflect.get(body, 'memberNumber')

  if (typeof season !== 'number' || !Number.isInteger(season) || typeof memberNumber !== 'string') {
    return null
  }

  return { season, memberNumber }
}

/**
 * `MyMembershipWriteApi`, which names five, each answered in its own words (PDL, 25.10.2026, „Odbijanja
 * servera dobijaju svaka svoju rečenicu").
 *
 * <p>Four are what can change between the read the button was drawn from and the press: another tab or a
 * moderator let him in first, the administration freed him of the season or made it free, his balance no
 * longer reaches the fee, or the fee is not the one he was shown. The fifth is a request that does not say
 * what he was shown. The screen asks the server again after each of them, so what is
 * drawn under the sentence is what now stands.
 */
export const WHEN_LETTING_MYSELF_IN: Record<string, string> = {
  alreadyAMemberOfThisSeason: 'membership.letInAlready',
  thereIsNoFeeToPay: 'membership.letInNothingToPay',
  theBalanceDoesNotCoverTheFee: 'membership.letInNotEnough',
  [THE_FEE_HAS_MOVED]: 'membership.letInFeeMoved',
  theFormIsNotComplete: 'membership.letInRefresh',
}
