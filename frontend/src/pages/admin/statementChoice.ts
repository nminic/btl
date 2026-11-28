import type { MembershipDue } from '../../data/types'
import type { Suggestion } from '../../forms/types'
import type { Candidate, StatementLine } from './statement'

/**
 * THE ONE CHOICE OF A MEMBER ON A LINE OF A STATEMENT THAT WAITS (owner, 28.11.2026, O9 of the plan of
 * administration: „predlog po imenu i „Drugi član” postaju jedan izbor člana sa jednom kvačicom „Potvrdi”
 * (predloženi unapred izabran; ispod „predlog po imenu uplatioca” ili „drugi član”). Menja oblik odluke od
 * 26.11.2026 (dva dugmeta), ne njen smisao.”).
 *
 * <p>What the two controls of 26.11.2026 offered is offered here in one list, in the same order a reader met them:
 * the members the line suggests who owe this season in the line's money first, then everybody else who owes in it.
 * A member billed in euro is offered nowhere: the line is dinars, and the route refuses it anyway
 * (`theMemberDoesNotPayInDinars`). Nobody is offered twice, which is the guard of the review of PR 843 kept in the
 * new shape: one member, one row of the list.
 */
export type Choice = {
  /** Who can be chosen, the suggested members first. */
  offered: Suggestion[]
  /** The members the line suggests who can be chosen, in the line's own order. */
  suggested: Candidate[]
  /** The member chosen before anybody touches the line: the one suggested member who can be chosen, the one who
   *  had a tick of his own until 28.11.2026, and nobody when two can be (the draft approved on 28.11.2026: „Kod dva
   *  imenjaka ništa nije unapred izabrano”). */
  first: Candidate | null
  /** The members the line suggests who cannot be chosen (they hold the season, or pay in euro), still named under
   *  the box, as the column „Predlog" named them until 28.11.2026. */
  unoffered: Candidate[]
}

/**
 * @param line  the line that waits
 * @param due   everybody who owes this season, the rows a line can be confirmed on
 * @param whose how a member reads, the same words the list and the box show
 */
export function choiceOf(
  line: StatementLine,
  due: readonly MembershipDue[],
  whose: (one: Candidate) => string,
): Choice {
  const owing = due.filter((member) => member.currency === line.currency)
  const suggested = line.candidates.filter((candidate) =>
    owing.some((member) => member.competitorId === candidate.competitorId),
  )
  const others = owing.filter(
    (member) => !suggested.some((candidate) => candidate.competitorId === member.competitorId),
  )
  const offer = (one: Candidate): Suggestion => {
    const said = whose(one)

    return { id: String(one.competitorId), value: said, said, fills: {} }
  }

  return {
    offered: [...suggested.map(offer), ...others.map(offer)],
    suggested,
    first: suggested.length === 1 ? (suggested[0] ?? null) : null,
    unoffered: line.candidates.filter((candidate) => !suggested.includes(candidate)),
  }
}

/** Which of the words under the box is said, and with what. */
export type ChoiceSaid =
  | { said: 'byName' }
  | { said: 'byReference' }
  | { said: 'another' }
  | { said: 'none' }
  /* The line suggests somebody, and nobody who can be chosen: the members it names are said under the box, and
     „nema predloga" beside them would contradict them. */
  | { said: 'onlyUnoffered' }
  | { said: 'notChosen'; source: 'byName' | 'byReference' }
  | { said: 'severalNotChosen'; count: number }

/**
 * WHERE THE MEMBER IN THE BOX CAME FROM, read off the member chosen and the line's own suggestion, never off
 * whether something was chosen before anybody touched the line: a member chosen by hand who happens to be the
 * suggested one is the suggestion, and a member chosen by hand who is not is „drugi član".
 *
 * <p><b>„Po pozivu na broj" where the line's reference names the member</b> (`StatementApi.candidatesFor`: a
 * reference that names a member's number suggests him, whatever else stands on the line). The owner's sentence
 * names the payer's name, which is the source of the suggestion on a line without a reference; on a line whose
 * reference names him, saying „po imenu uplatioca" would name the wrong source (coordinator's derivation, written
 * in the PR, for the owner to overturn).
 *
 * @param line   the line that waits
 * @param choice what `choiceOf` made of it
 * @param chosen the member in the box, or null while a name typed has not been chosen
 */
export function choiceSaid(line: StatementLine, choice: Choice, chosen: number | null): ChoiceSaid {
  const sourceOf = (one: Candidate): 'byName' | 'byReference' =>
    one.memberNumber !== '' && line.reference.length === 10 && line.reference.slice(4) === one.memberNumber
      ? 'byReference'
      : 'byName'

  if (chosen !== null) {
    const suggested = choice.suggested.find((one) => one.competitorId === chosen)

    return suggested === undefined ? { said: 'another' } : { said: sourceOf(suggested) }
  }

  const [only, ...more] = choice.suggested

  if (only === undefined) {
    return line.candidates.length === 0 ? { said: 'none' } : { said: 'onlyUnoffered' }
  }

  return more.length === 0
    ? { said: 'notChosen', source: sourceOf(only) }
    : { said: 'severalNotChosen', count: choice.suggested.length }
}
