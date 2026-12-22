import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { configure, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import sr from '../i18n/sr.json'
import { renderAt } from '../test/render'
import { serverThat } from '../test/serverAnswers'
import { SLOW } from '../test/slow'

/**
 * „OBRIŠI" AND THE QUEUE OF APPLICATIONS ARE DRAWN BY THE RIGHT AND NOT BY THE SEAT (owner, 21.09.2026, PDL „Server
 * primenjuje celo pravilo o sedištu administratora i članu odgovara jednim poljem: „ja administriram" ili ne”; review
 * of PR 942, S1 and S2). A signed in member is told a yes or a no for the seat (`foundedByMe`) and one for the right
 * (`administeredByMe`), and the two part when the founder left the team or had the seat taken off him. „Izmeni" was
 * already held in that state (`data/theRealAnswer.test.tsx`); these two were only asked where the two agree.
 */

const SLUG = 'nisavski-maraton-klub'

/* A founder who is told the seat is his, and a member who runs for the team and founded nothing. */
const HOLDS_THE_SEAT = '000005'

const LEADS_BY_THE_RULE = '000011'

configure({ asyncUtilTimeout: SLOW / 2 })

/** The teams as a member is answered them: no seat, the seat's yes and the right's yes each on their own. */
function answered(seatIsHis: boolean, leads: boolean) {
  const file: Record<string, unknown>[] = JSON.parse(readFileSync(join(process.cwd(), 'src/test/mock/teams.json'), 'utf-8'))
  const teams = file.map(({ organizerMemberNumber: _seat, ...rest }) => ({
    ...rest,
    foundedByMe: rest.slug === SLUG && seatIsHis,
    administeredByMe: rest.slug === SLUG && leads,
  }))

  return serverThat((path) =>
    path === '/api/teams'
      ? new Response(JSON.stringify(teams), { status: 200, headers: { 'content-type': 'application/json' } })
      : null,
  )
}

const asksTheQueue = (asked: { path: string }[]) => asked.some((one) => /^\/api\/teams\/\d+\/applications/.test(one.path))

describe('the page of a team, where the seat and the right disagree', () => {
  it(
    'gives „Obriši" and the queue of applications to the member who leads by the rule and founded nothing',
    async () => {
      const { asked, stop } = answered(false, true)

      try {
        renderAt(`/sr/tim/${SLUG}`, 'competitor', LEADS_BY_THE_RULE)

        expect(await screen.findByRole('button', { name: new RegExp(`^${sr.admin.form.delete}`) })).toBeVisible()
        await waitFor(() => expect(asksTheQueue(asked), 'the queue of the team was not read').toBe(true))
      } finally {
        stop()
      }
    },
    SLOW,
  )

  it(
    'gives neither to the founder whose seat holds him and who the rule does not lead by',
    async () => {
      const { asked, stop } = answered(true, false)

      try {
        renderAt(`/sr/tim/${SLUG}`, 'competitor', HOLDS_THE_SEAT)

        expect(await screen.findByRole('heading', { level: 2, name: sr.teams.members })).toBeVisible()
        expect(screen.queryByRole('button', { name: new RegExp(`^${sr.admin.form.delete}`) })).not.toBeInTheDocument()
        expect(asksTheQueue(asked), 'the queue was asked for by one the rule does not lead by').toBe(false)
      } finally {
        stop()
      }
    },
    SLOW,
  )
})
