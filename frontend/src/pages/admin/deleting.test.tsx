import { SLOW } from '../../test/slow'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { configure, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { livePage } from '../../data/pages'
import { I18nProvider } from '../../i18n/I18nProvider'
import { RoleProvider } from '../../roles/RoleProvider'
import { SessionProvider } from '../../session/SessionProvider'
import { must } from '../../test/at'
import { Decided } from '../../test/decided'
import { sayYes } from '../../test/deleteSheet'
import { moderatorWith, expectFrontPage, renderAt } from '../../test/render'
import { setupUser } from '../../test/user'
import { Entities } from './Entities'
import { TEAMS } from './entityForms'
import { RowActions } from './EntityEditor'
import { Verification } from './Verification'
import { fakeQueue } from '../../test/fakeQueue'
import { THE_WINDOW } from '../../test/theWindowOfModeration'

/* THE SERVER'S TEAMS ARE IN FRONT OF EVERY CASE HERE since 23.11.2026, because the screens of teams
 * speak to routes (`POST /api/teams/direct`, `PUT` and `DELETE /api/teams/{id}`) and read the lists
 * again after a write instead of keeping the row in the session. `fakeQueue()` remembers what was
 * written and serves the two lists it changes. */
let theServerOfTeams: { stop: () => void } | null = null

beforeEach(() => {
  theServerOfTeams = fakeQueue()
})

afterEach(() => {
  theServerOfTeams?.stop()
  theServerOfTeams = null
})

/* Every wait is given half of what a case is given, for the reason `rowMembership.test.tsx` gives: a
   mutation then fails on its assertion and not on the clock of the case. */
configure({ asyncUtilTimeout: SLOW / 2 })

/* Deleting a record, and the two things it must not quietly do: leave the
 * identity behind, and leave the record behind. */

/**
 * „A RECORD ENTERED UNDER AN IDENTITY A DELETION HAD JUST FREED" MOVED TO
 * `adminMemberWrites.test.tsx` ON 26.09.2026, AND BOTH OF ITS ENDS CHANGED ON THE WAY.
 *
 * <p>It deleted a member and then entered one on the member form, which was the second place
 * that handed member numbers out. That form is gone (PDL P8b, and the note on
 * `admin/AdminMembers.tsx`), so the case had no second end - but nothing it measures has gone
 * anywhere: the deletion is a real `DELETE /api/competitors/{memberNumber}` now, and numbers
 * are still handed out when a membership is activated (`admin/memberNumbers.ts:121`, ADL A4d).
 *
 * <p>So it lives there as „hands a number a deletion freed to an activation, without the old
 * row coming with it", walked across two screens in one visit. The fault underneath is
 * unchanged and is worth restating where somebody looking for it would come: deletions were
 * one flat list of identities and the list of records was filtered by it AFTER this visit's
 * entries had been merged in, so a member arriving on a freed number saved, confirmed, and was
 * then not in the list - and the overlay of changes being keyed by the identity, a record that
 * survived would have worn the deleted member's town and name.
 */


/**
 * THE THREE CASES THAT DELETED A TEAM THROUGH THE ROW OF THE OLD SCREEN OF TEAMS WENT WITH IT (phase 3 of the screen „Timovi”, the plan of
 * 20.12.2026: „Obriši tim” is the cross of the column Akcije and a button of the window „Podaci tima”, and both open the one question „Obriši tim?”).
 * The question and its answers are measured on that screen (`admin/teamTableScreen.test.tsx`); the focus after a deletion in the rows of the other
 * screens that delete is measured below and in `admin/deletionSheet.test.tsx`. What the new screen does with the focus after a deletion is not measured
 * here (see the report of the phase).
 */
describe('the focus after a row is deleted', () => {
  it('does not go looking for it where there is none', async () => {
    /* RowActions drawn on its own, without the strip that carries the control.
       Nothing to move the focus to is not a reason to refuse to delete. */
    const user = setupUser()

    render(
      <I18nProvider locale="sr">
        <SessionProvider>
          <RowActions
            entity={TEAMS}
            record={{ id: 'tim-1', name: 'Probni' }}
            name="Probni"
            asks="Obriši tim?"
            onOpen={vi.fn()}
          />
        </SessionProvider>
      </I18nProvider>,
    )

    const cross = screen.getByRole('button', { name: 'Obriši: Probni' })

    await user.click(cross)
    await sayYes(user, 'Obriši tim?')

    /* Nothing here reads the list, so the row is still drawn; what matters is
       that asking for an anchor that is not on the page neither threw nor moved
       the focus anywhere unexpected: the sheet is put away and the focus is on the cross it was asked
       from (`components/Prompt.tsx`). */
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(cross).toHaveFocus()
  })
})

describe('a deleted written page', () => {
  it('stops being served, rather than going off the list and answering as before', () => {
    const page = { slug: 'pravilnik', title: 'Pravilnik', language: 'sr', sections: [] }

    expect(livePage([page], 'pravilnik', [])).toBe(page)
    expect(livePage([page], 'pravilnik', ['pravilnik'])).toBeUndefined()
  })
})

describe('a section with nothing in it', () => {
  /* Behind the door, which asks the same question first (needs.ts), so nobody
     reaches these through the route table. Here in case the door is ever
     loosened: a section that is empty must go to the front page and not draw
     itself with nothing in it. */
  const nobody = () => (
    <I18nProvider locale="sr">
      <SessionProvider>
        <RoleProvider initialRole="moderator" initialModerator={moderatorWith([])}>
          <MemoryRouter initialEntries={['/sr/administracija/entiteti']}>
            <Entities />
            <Verification />
          </MemoryRouter>
        </RoleProvider>
      </SessionProvider>
    </I18nProvider>
  )

  it('sends whoever reached it to the front page', () => {
    // Both render a redirect and nothing else, so nothing of either is drawn.
    const { container } = render(nobody())

    expect(container).toBeEmptyDOMElement()
  })
})

describe('the front page is where a closed door ends', () => {
  it('is reached from a section a moderator holds nothing in', async () => {
    renderAt('/sr/administracija/verifikacija', 'moderator', null, moderatorWith([]))

    await expectFrontPage()
  })
})

describe('an approval of a biography', () => {
  it('writes down no text for it', async () => {
    /* Since 06.08.2026 nothing about the text is written down (PDL P22).

       It used to be the opposite. A biography was approved by publishing
       whatever the moderator had left in the box, so the settled row had to
       carry the text: without it, nothing would have said what actually went
       onto the profile. There is no box now, so an approval publishes what the
       card shows and the item is its own record. This is the same test turned
       around. */
    const user = setupUser()

    renderAt(`/sr/${THE_WINDOW}`, 'superadmin', null, undefined, null, <Decided />)

    const waiting = await screen.findByRole('list', { name: /Čeka/ })
    const card = must(
      within(waiting)
        .getAllByRole('listitem')
        .find((one) => within(one).queryByText(/^Tekst biografije · /) !== null),
      'a card of a biography',
    )

    /* The words of the biography the card draws, as the queue serves them, so the assertion below names
       words the moderator read and not the member's own name above them. */
    const queue: { queue: string; kind: string; body: string }[] = JSON.parse(
      readFileSync(join(process.cwd(), 'src/test/mock/verification.json'), 'utf-8'),
    )
    const text = must(
      queue.find((one) => one.queue === 'profiles' && one.kind === 'bio' && (card.textContent ?? '').includes(one.body)),
      'the words of that card in the file',
    ).body

    await user.click(within(card).getByRole('button', { name: 'Odobri' }))

    /* `hidden`: the page behind a window is out of reach of the readers of the screen. */
    const decided = within(await screen.findByRole('list', { name: 'session decisions', hidden: true }))

    await waitFor(() => {
      expect(decided.getAllByRole('listitem', { hidden: true })).toHaveLength(1)
    })
    expect(String(decided.getByRole('listitem', { hidden: true }).textContent)).toContain('| approved')

    const word = must(text.match(/[A-ZŠĐČĆŽ][a-zšđčćž]{4,}/), 'a word of the biography')

    expect(decided.queryAllByText(new RegExp(word[0]))).toEqual([])
  }, SLOW)
})
