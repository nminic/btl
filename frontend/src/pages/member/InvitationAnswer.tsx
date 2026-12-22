import { teamOf } from '../../data/derive'
import { afterJoining } from '../../data/afterJoining'
import { aTeamMayBeEntered, seasonATeamIsEnteredFor } from '../../data/season'
import { useI18n } from '../../i18n/useI18n'
import { useSession } from '../../session/useSession'
import { recordKey } from '../../session/context'
import { MEMBERS } from '../admin/entityForms'
import { useToday } from '../../clock/useClock'
import type { Competitor, Team } from '../../data/types'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { useHisOwnRecord } from '../profile/useHisOwnRecord'

/**
 * The two buttons under an invitation, and the sentence that stands where they
 * were.
 *
 * This is the one message on the portal that asks rather than tells, and the
 * whole of what it remembers is which invitation it is about (`Message`). Every
 * other question it might be asked is worked out here, when it is drawn:
 *
 * - **May this still be answered?** Only while the invitation is open and the
 *   member has no team. Three teams may ask the same person on the same day and
 *   none of them knows about the others, so „already answered" cannot be a flag
 *   on any one of them (PDL, 06.09.2026).
 * - **If not, why not?** Read off where the member ended up, which is the same
 *   source the buttons were held against. Nothing is remembered about the
 *   answer, and nothing needs to be: joining the team that asked is an accepted
 *   invitation, joining another is being overtaken, and having no team at all
 *   after the question closed is a refusal.
 *
 * The message itself never goes away. Deleting somebody's mail would delete the
 * answer to „what happened to that invitation", which is the question this
 * screen exists to answer.
 *
 * **THE READER'S SEX COMES FROM THE READER'S OWN RECORD, AND THE WHOLE ANSWER WAITS FOR IT**
 * (PDL, 20.10.2026, „Odgovor na poziv u tim čeka pol sa članovog naloga": „(1) Dok se nalog čitaoca
 * još čita, ceo odgovor čeka: dugmad i rečenica se pojave zajedno kad nalog stigne, kao svuda drugde
 * na portalu, pa članica nikad ne vidi muški oblik. (2) Ako nalog ne može da se pročita, ekran kaže da
 * čitanje nije uspelo, uz ponovni pokušaj, kao svako drugo neuspelo čitanje; ništa se ne pogađa.").
 * It was read off `competitors`, which is the public list and `AMemberIsActive`, so a woman whose fee
 * has lapsed was on no row of it and read „Prihvatio" and „ušao" (PENDING, review of PR 604, read
 * off the source). `GET /api/me` answers one row and that row is hers
 * (`profile/useHisOwnRecord.ts`), and `member/ServedTeamInvite.tsx` has read it the same way since
 * PR 604.
 *
 * **What `competitors` is still read for, and it is not the sex:** the reader's team and name, and
 * the other teams' questions the acceptance closes (`data/afterJoining.ts`). Those are the
 * prototype's own store and are held against the list the record is written to, so a list that
 * cannot be read still takes this answer away (`member/MessageDetail.tsx`, one `Resource` over the
 * three), and it says so.
 */
export function InvitationAnswer({
  reader,
  ...rest
}: {
  invitation: string
  competitors: Competitor[]
  teams: Team[]
  /** The member number of whoever is reading, which `member/MessageDetail.tsx` already holds
   *  (`useMemberScreen`) and which is the one home of that fact on the screen. */
  reader: string
}) {
  /* Waited for as a whole, inline so the message above stays readable, and with the portal's own
     sentence and button when it fails (`components/Resource`): no state of the record is looked at
     below this line, so none can be guessed from. */
  return (
    <Resource state={useHisOwnRecord(reader)} inline>
      {(him) => <TheInvitationAnswered reader={reader} woman={him.gender === 'F'} {...rest} />}
    </Resource>
  )
}

function TheInvitationAnswered({
  invitation: id,
  competitors,
  teams,
  reader: memberNumber,
  woman: mineIsAWoman,
}: {
  invitation: string
  competitors: Competitor[]
  teams: Team[]
  reader: string
  woman: boolean
}) {
  const { t } = useI18n()
  const today = useToday()
  const { invitations, close, editRecord, notify } = useSession()

  const invitation = invitations.find((one) => one.id === id)
  /* The reader's team as the team itself rather than as its identity, so „they are
     in none" and „the one they name is not there" are one answer and not two. The
     second is a state nothing can reach, because deleting a team clears its
     identity off every record that named it. */
  const mine = teams.find(
    (one) => one.id === teamOf(competitors.find((each) => each.memberNumber === memberNumber)),
  )
  /* The name of whoever this invitation names, for the notice the other teams get.
     Joined rather than taken out of the list, so „the portal no longer has this
     member" needs no question of its own: nothing matches, the name is empty, and
     the loop that would use it has no team to write to either. */
  const mineName = competitors
    .filter((one) => one.memberNumber === memberNumber)
    .map((one) => `${one.firstName} ${one.lastName}`)
    .join('')
  /* The season he runs for his team from, off the same record his team is read off, and never off the
     day the message is read on: from 1 January to 31 March a member enters for the season being run and
     in the transfer window for the next one (`seasonATeamIsEnteredFor`), so a sentence that worked it
     out again would change its answer as the year goes by. The two travel together (`data/types.ts`,
     `teamSince`), so it is there wherever `mine` is. */
  const season = competitors
    .filter((one) => one.memberNumber === memberNumber)
    .map((one) => String(one.teamSince))
    .join('')
  /* `mineIsAWoman`, the word that notice says he did, and the two sentences below follow the
     READER'S sex ("ušao" or "ušla", PDL P18, 18.10.2026), never the sex of the team leader who
     reads the notice. It is handed in from the reader's own record (see the note over
     `InvitationAnswer`), not worked out here from `competitors`. */

  if (invitation === undefined || mine !== undefined) {
    /* **Three sentences, and none of them is remembered.** An accepted invitation
       is one whose team the member is now in; a refused one is one that is closed
       while they are still in none; and being overtaken is having a team that is
       not the one this message is about. Nothing has to be written down when the
       button is pressed, which is what lets three teams ask the same person
       without any of them knowing about the others (PDL, 06.09.2026).

       The accepted one is the only invitation that is **not** closed, and that is
       what makes the first sentence possible: closed, it would take the name of
       the team that asked with it, and the message would say the member joined
       somewhere else. What keeps it out of the team's list of open questions is
       the team's own page, which drops anybody who now has a team, exactly as it
       does for applications. */
    return (
      <p className="messages__answered">
        {mine === undefined
          ? /* **What can be said about a closed invitation of somebody who is in no
               club, and nothing more.** It used to say „you refused this", and that
               became a lie the day closing got a second cause: accepting one club's
               invitation closes the others, and if that club is then deleted the
               member is in no club again and reads that they refused a question they
               never saw open (review, 06.09.2026). Nothing here remembers which of
               the two it was, and nothing should: what is true either way is that the
               question is over. */
            t('teams.inviteClosed')
          : /* **Both sentences are said in the word of HER OR HIS sex** („Prihvatio"/„Prihvatila",
               „ušao"/„ušla", PDL P18, 18.10.2026): the member they are about is the reader, who
               accepted this invitation or joined the other team, so `mineIsAWoman` above is the
               right question and there is no second one. */
            t(
              mine.id === invitation?.teamId
                ? mineIsAWoman
                  ? 'teams.inviteAcceptedFemale'
                  : 'teams.inviteAccepted'
                : mineIsAWoman
                  ? 'teams.inviteOvertakenFemale'
                  : 'teams.inviteOvertaken',
              { team: mine.name, season },
            )}
      </p>
    )
  }

  /* A team that has been deleted since it asked cannot take anybody in, and the
     member is told so rather than handed a button that would put them in nothing.
     Named here rather than above, because until this line an invitation with no
     team is not different from one whose team is there. */
  const asking = teams.find((one) => one.id === invitation.teamId)

  if (asking === undefined) {
    return <p className="messages__answered">{t('teams.inviteGone')}</p>
  }

  /* **And only while a team may be entered (`aTeamMayBeEntered`), for the same reason the
     team's own page answers an application only then**: inside the transfer window, and since
     22.12.2026 also from 1 January to 31 March, when a member with no team may enter one for the
     season being run (PDL P13). The season itself is `seasonATeamIsEnteredFor`, the one the
     server writes on the day of the answer.

     On a day no team may be entered the invitation has expired (owner, 22.12.2026, PDL P13, (b)),
     and this says so instead of offering the button.

     **„Odbij" is not held by the window and stays.** Refusing writes nothing about
     any squad, it only ends a question; held by the same condition, a member asked
     on 30 December could neither take the offer nor be rid of it until the following
     October, while the club kept them on its list of open questions the whole time
     (review, 06.09.2026). The window governs joining a club, not answering a
     letter. */
  const shut = !aTeamMayBeEntered(today)

  return (
    <p className="messages__answer">
      {shut ? (
        <span className="messages__answered">{t('teams.inviteWaits')}</span>
      ) : (
      <ActionButton
        symbol={SYMBOL.check}
        word={t('teams.inviteAccept')}
        className="button button--secondary"
        onClick={() => {
          /* What the team's own page writes when it takes somebody in, and what
             the moderator's queue writes when it approves a proposed team: the
             team on the record and the season they run for it from, which is the
             next one (PDL, 05.09.2026). One fact by a third road, written the
             same way rather than a third way. */
          editRecord(recordKey(MEMBERS.id, invitation.memberNumber), {
            teamId: String(invitation.teamId),
            teamSince: String(seasonATeamIsEnteredFor(today)),
          })

          /* **Every other team that asked is told, and its question is closed.** The rule
             itself is in `data/afterJoining.ts`, because there are three doors into a club
             and this is one of them: written only here, the other two left every other team
             waiting on a question nobody could answer (review, 06.09.2026). */
          const { close: ending, tell } = afterJoining({
            member: invitation.memberNumber,
            joined: invitation.teamId,
            keep: invitation.id,
            invitations,
            teams,
            competitors,
          })

          for (const id of ending) {
            close(id)
          }

          for (const to of tell) {
            notify({
              from: t('app.name'),
              to,
              subject: t('teams.inviteMissedSubject'),
              body: t(mineIsAWoman ? 'teams.inviteMissedBodyFemale' : 'teams.inviteMissedBody', {
                name: mineName,
                team: asking.name,
              }),
              date: today,
            })
          }
        }}
      />
      )}{' '}
      <ActionButton
        symbol={SYMBOL.cross}
        word={t('teams.inviteRefuse')}
        className="button button--quiet"
        onClick={() => {
          close(invitation.id)
        }}
      />
    </p>
  )
}
