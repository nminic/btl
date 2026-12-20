import type { Competitor, Team } from './types'

/**
 * Who administers a team: the member who founded it, or whoever stands in when
 * that seat is empty.
 *
 * Owner, 04.09.2026: „Administrator tima je onaj ko je tim osnovao. Kad se mesto
 * isprazni, po podrazumevanom ga preuzima član koji je najduže u timu, dakle
 * najraniji `teamSince`, a kod izjednačenja manji broj člana. Moderator ili
 * administrator sme da dodeli drugog kad primeti da je mesto prazno."
 *
 * **Worked out rather than stored**, from two fields the record already carries.
 * A second field naming the administrator would be a second home for a fact the
 * roster already answers, and it would go stale the day somebody leaves: the
 * founder of a team can leave it, and then the record still names them.
 *
 * **The founder only while they are still in it.** The seat is who founded the
 * team and never changes; being its administrator does. A moderator moving the
 * founder to another team empties the seat, and this says who takes it without
 * anybody being asked.
 *
 * **A moderator may still name somebody else** by writing that member's number
 * into `organizerMemberNumber` on the team, which is the field the administration
 * already edits. That is the whole of „sme da dodeli drugog": the standing rule
 * below is what happens when nobody does.
 *
 * **WHAT THIS ANSWERS SINCE 21.09.2026, SAID NARROWLY, because it used to answer
 * two questions and one of them it cannot.** This is „who administers this team",
 * a fact about the TEAM, and it is answered off the seat the ANSWER carries.
 * `/api/teams` gives `organizerMemberNumber` to the administration alone, because a
 * member number is not a thing section 3 of the privacy policy makes public (P-javno, 13.09.2026). So
 * this is whole for the administration, and for everybody else it is the standing
 * rule alone - which is the right answer to „is there anybody here to decide" and
 * the WRONG answer to „may I decide".
 *
 * **„May I decide" is `readerAdministers` below, and the split is a security fix
 * rather than tidiness.** Measured 21.09.2026: read through this, a member who had
 * NOT founded a team was handed its administrator's controls, because a member is
 * not told who sits in the seat and this fell through to the standing rule. A
 * definite „no" became „maybe yes". The two questions are separated so that the one
 * about a permission can be definite and the one about a recipient can go on being
 * a best guess.
 */
export function teamAdminOf(team: Team, competitors: Competitor[]): string | null {
  /* THE SERVER'S ANSWER WHERE THERE IS ONE (owner, PDL 20.12.2026, R2: „Isti obračun važi u tabeli, prozorima,
     pravima organizatora i obradi izmena”): the administration is told who leads by the one rule, which knows the
     founder this list does not (`TeamApi.whoAdministersItBut`). What follows is for a record that carries none. */
  const inTeam = competitors.filter((one) => one.teamId === team.id)

  /* AND ONLY WHILE THE ONE IT NAMES IS IN THE ROSTER THIS WAS HANDED: on every answer of the server he is (who leads
     stands in the team), and a roster this visit has emptied since must not be led by somebody the server named
     before (PDL, 06.09.2026: „Tim koji nema nijednog člana ne dobija poruku, jer nema kome”). */
  const leader = inTeam.find((one) => one.memberNumber === team.leading?.memberNumber)

  if (leader !== undefined) {
    return leader.memberNumber
  }

  /* The seat as the ANSWER gives it, and nothing where the reader was not told:
     an empty string („nobody holds it"), a JSON null („somebody with no number
     holds it") and the key being absent („not for you") all fail the comparison
     below without a branch of their own, because no member number is any of the
     three. */
  const seat = team.organizerMemberNumber ?? null
  const founder = inTeam.find((one) => one.memberNumber === seat)

  if (founder !== undefined) {
    return founder.memberNumber
  }

  /* Longest in the team, and the smaller number where two arrived the same year.
     A member with no year at all is last rather than first: the type says a team
     and a year travel together (`teamSince`), so a missing one is a record that
     has lost something rather than somebody who has been there forever, and
     reading it as the earliest of all would hand the team to whoever is most
     broken. */
  const ordered = [...inTeam].sort(
    (left, right) =>
      (left.teamSince ?? Infinity) - (right.teamSince ?? Infinity) ||
      left.memberNumber.localeCompare(right.memberNumber),
  )

  return ordered[0]?.memberNumber ?? null
}

/**
 * WHETHER THIS READER MAY ADMINISTER THIS TEAM, and it is the question every screen
 * with a control on it actually asks.
 *
 * **It reads the RIGHT and not the SEAT, since 20.12.2026** (PDL 21.09.2026, „Server primenjuje
 * celo pravilo o sedištu administratora i članu odgovara jednim poljem: „ja administriram" ili
 * ne."). `administeredByMe` is the owner's rule of 04.09.2026 and of R2 worked out on the server
 * (the member the seat names while he stands in the team, otherwise the founder, otherwise the
 * member who has been in it longest), so a member who leads by the rule and founded nothing is
 * told yes, and a founder whose seat has been given to somebody else is told no. Until this
 * change it read `foundedByMe`, which is the seat alone and disagrees with the right in BOTH
 * directions (PENDING S-k2-1, review of PR 938).
 *
 * **Why it is not `teamAdminOf(...) === reader`, which is what it was until 21.09.2026 and was a
 * hole.** That reads the seat, and a member is not told who sits in it: `/api/teams` gives
 * `organizerMemberNumber` to the administration alone (P-javno, 13.09.2026). With no seat to read,
 * the comparison fell through to the standing rule and handed the team to a member who had not
 * founded it. A definite „no" became „maybe yes", so the field is read, not worked out here.
 *
 * - **Anybody the server knows as a member** is answered `administeredByMe`, a definite yes or a
 *   definite no. `false` is a NO and never a maybe: the standing rule may not be reached for it.
 * - **A record that carries the seat and no `administeredByMe`** has the rule worked out and
 *   compared. No answer `/api/teams` gives takes this line for a signed in reader; what walks it
 *   is the development role switch and the records administration enters by hand
 *   (`roles/RoleSwitch.tsx`).
 * - **A visitor** is answered neither and draws no control this decides.
 */
export function readerAdministers(
  team: Team,
  competitors: Competitor[],
  reader: string | null,
): boolean {
  if (reader === null) {
    return false
  }

  if (team.administeredByMe !== undefined) {
    /* The server's own answer to „do you administer this team", the rule already applied to
       the roster of this moment. Nothing is added to it here: a second reading of „is he still
       in it" would be a second home for the rule. */
    return team.administeredByMe
  }

  /* A record that carries the seat and no `administeredByMe`, which the whole rule can be worked
     out from. A visitor reaches neither line, having been sent away above. */
  return teamAdminOf(team, competitors) === reader
}
