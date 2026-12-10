import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Competitor, WhoRanIt } from '../data/types'

/**
 * WHO RAN A RESULT BUILT IN A CASE, named as the server names him (`ResultApi.Runner`): off the record of the
 * member with that number in the served list, and null where there is no number, which is the one state in
 * which the server answers `"runner": null`.
 *
 * Read off the served file rather than written into each case, so that a case which builds a result of a
 * member who is on the list names him exactly as the list does, and the page that draws the name out of the
 * result and the link out of the list cannot be told apart from what the server would give.
 *
 * A number that is not on the served list (a case that builds its own list) gets a name of its own, spelt in
 * LETTERS and never in digits ({@link lettersOf}): a name that held the number would let a screen which drew
 * the number where the name belongs pass any case that looks for the name. A case about a member who is not on
 * the list (his fee has run out) names him itself, because what he is called is then the thing it is about.
 *
 * <p><b>THE BOUNDARY, measured by the review of PR 901 (lows 1 and 2), and said here so it is not read as more.</b>
 * A result built here names a member on the list by the name his record carries, so a case built on it cannot
 * tell a page that names him off his result (`runner`) from one that names him off his record: both read the
 * same. The one case that keeps the two apart is `pages/eventRowNames.test.tsx`, which does not use this, and
 * a case about where a name comes from is written there or in its shape. And the letters of {@link lettersOf}
 * guard nothing yet: a made-up name that carries the digits of its number, or a page that draws the number
 * where the name belongs, falls only in that same file. They are the shape for the case that will lean on
 * them.
 */
const competitors: Competitor[] = JSON.parse(
  readFileSync(join(process.cwd(), 'src/test/mock/competitors.json'), 'utf-8'),
)

export function whoRan(memberNumber: string | null): WhoRanIt | null {
  if (memberNumber === null) {
    return null
  }

  const him = competitors.find((one) => one.memberNumber === memberNumber)

  if (him === undefined) {
    return {
      firstName: 'Član',
      lastName: lettersOf(memberNumber),
      gender: 'M',
      ageBand: '25-39',
      beginner: false,
    }
  }

  return {
    firstName: him.firstName,
    lastName: him.lastName,
    gender: him.gender,
    ageBand: him.category === null ? null : him.category.ageBand,
    beginner: him.category === null ? null : him.category.beginner,
  }
}

/** The digits of a member number as the letters A to J, so a made-up name carries none of them. */
function lettersOf(memberNumber: string): string {
  return [...memberNumber].map((digit) => 'ABCDEFGHIJ'.charAt(Number(digit)) || digit).join('')
}
