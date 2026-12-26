import { useEffect, useRef, useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { Prompt } from '../../components/Prompt'
import type { Competitor, Team } from '../../data/types'
import type { Suggestion } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { MemberChoice } from '../event/MemberChoice'
import { memberOfTheTeam, membersOfTheTeam, WHEN_THE_ADMINISTRATION_MOVES_A_MEMBER } from './teamWrites'
import '../Leagues.css'

/** How a member reads in the list and in the box once chosen: the two names and the number. */
function labelOf(one: Competitor): string {
  return `${one.firstName} ${one.lastName} (${one.memberNumber})`
}

/**
 * „DODAJ ČLANA” AND „IZBACI” UNDER ONE TEAM OF THE ADMINISTRATION'S LIST.
 *
 * <p>PDL P13, „[ODLUKA 23.11.2026 ...] Administracija dodaje i izbacuje članove tima direktno”: „U
 * Administracija → Timovi, uz svaki tim: „Dodaj člana” (izbor člana sa kucanjem) i „Izbaci” uz svakog
 * člana.” Both go to `TeamAdministrationWriteApi`, which asks the rules (the window, one team at a time, the
 * season paid) and tells the member; this panel decides none of them and says the route's sentence when it
 * refuses.
 *
 * <p><b>Copied rather than invented.</b> The box is `event/MemberChoice.tsx`, the administration's box of a
 * member that takes typing (PDL 23.11.2026, „Tri brze izmene administracije”), and the list with a control at
 * the end of each row and the row that adds are `LeagueRaceModeration.tsx`'s, the panel that puts races into a
 * league and takes them out, with its classes. What the box offers is every member in no team, because a
 * member in one is refused anyway; the route stays the one that decides.
 *
 * <p><b>„Izbaci” asks „Da” or „Ne” first</b> (PDL P13, „[ODLUKE 23.11.2026 ...] (3) „Izbaci” pita „Da”/„Ne”
 * u istom redu, isto kao brisanje i storno”), and the question is the storno's own, copied with its guards:
 * the one the member's row had (`components/Prompt.tsx`, one way of saying yes, „Da”, and „Ne”), and the sheet
 * telling off every press while the request is out (`working`). „Ne” puts the question away and nothing is
 * sent; the answer closes it, and a refusal is said beside the panel as for „Dodaj člana”.
 *
 * <p><b>Without the second guard of `RosterWindows.tsx` (`useOneAtATime`), the ref that holds a request to one at a time, and that is
 * measured.</b> Here „Da” is the one way to send, and `working` is set in the same press, so the next press
 * meets a sheet that answers nothing; the ref's `return` was never reached (coverage of PR 810), and the case
 * of „Da” pressed twice is held by `working` alone.
 *
 * <p><b>„Dodaj člana” has the guard „Izbaci” does not need</b> (review of PR 810, medium 1): its press is not behind a
 * sheet that answers nothing while the request is out, so a second press met the box again and sent a second
 * POST, and the second answer (`heIsAlreadyInATeam`, or a 500) overwrote the sentence of the first, „Član je dodat u
 * tim.”. The ref that holds a request to one at a time and the state beside it are
 * `DeleteSheet.tsx`'s (`outstanding`, `working`): the ref because two presses of one event see the same render, the
 * state because the reader is told the request is out.
 *
 * <p><b>After every write the list is read again</b> (`onWritten`), as after the making of a team: who is in
 * which team reaches this screen as `Competitor.teamId`, so the row moves only when the server says it did.
 */
export function TeamMembers({
  team,
  members,
  free,
  list,
  season,
  onWritten,
  afterHim,
}: {
  team: Team
  /** Who is in this team now, off `/api/competitors`. */
  members: readonly Competitor[]
  /** Who is in no team, which is what the box offers. */
  free: readonly Competitor[]
  /** The list of members both of those were made of: another one is another reading of it. */
  list: readonly Competitor[]
  /** The season a change of team takes effect in, which `theSeasonIsNotPaid` names. */
  season: number
  onWritten: () => void
  /**
   * WHAT BECOMES OF THE TEAM IF THIS MEMBER GOES, said in the question before he does: who leads it after him, or that
   * it goes with its last member (owner, PDL 20.12.2026, R2: „prozor izbacivanja imenuje naslednika; poslednji član:
   * tim nestaje, po postojećem pravilu”). Nothing where it changes nothing, and nothing on the old screen, which passes
   * none.
   */
  afterHim?: (one: Competitor) => string | null
}) {
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const [chosen, setChosen] = useState('')
  const [notChosen, setNotChosen] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [said, setSaid] = useState('')
  /** The member whose „Izbaci” was pressed and who waits for „Da” or „Ne”, or nobody. */
  const [asking, setAsking] = useState<Competitor | null>(null)
  /** Whether „Da” has been answered and the request is out, which tells off every press on the sheet. */
  const [working, setWorking] = useState(false)
  /** Whether a „Dodaj člana” is out: one at a time, held by a ref because two presses of one event see one render. */
  const adding = useRef(false)
  const [addingNow, setAddingNow] = useState(false)
  /** Every member taken out since the list was last read, with who stood after him: he stands there until it is read again. */
  const takenOut = useRef(new Map<string, readonly string[]>())
  const boxId = `team-${String(team.id)}-member`
  const notChosenId = `${boxId}-not-chosen`
  const offered: Suggestion[] = free.map((one) => ({
    id: one.memberNumber,
    value: labelOf(one),
    said: labelOf(one),
    fills: {},
  }))

  /** A refusal stays beside the panel and keeps what was typed; a write that went says so and reads again. */
  async function answered(asked: Promise<Answer>, done: string): Promise<boolean> {
    const answer = await asked

    if (answer.got !== 'done') {
      setRefused(answer)
      setSaid('')

      return false
    }

    setRefused(null)
    setSaid(done)
    onWritten()

    return true
  }

  /* HIS „IZBACI” LEAVES WITH HIS ROW, and the focus the question handed back to it with it, out of a window that still
     stands (review of PR 1004, Z1). Once the list is read without him, the focus that fell goes to the „Izbaci” of the
     one who took his place, or of the last one where he was the last; a reader who has moved keeps his place. Who took
     his place is read by member number, off who stood after him: the list may have been read again while the question
     stood, and more than one of those above him may be gone (review of PR 1011, ZAT1 and ZAT2).

     THE LIST READ AGAIN IS WHO IS IN THE TEAM, so what was remembered is forgotten with it: one it still holds was put
     back by somebody else and can be taken out again (review of PR 1008, N2). */
  useEffect(() => {
    const last = [...takenOut.current].at(-1)

    takenOut.current.clear()

    if (last === undefined || list.some((one) => one.memberNumber === last[0] && one.teamId === team.id)) {
      return
    }

    if (document.activeElement === document.body) {
      const left = [...document.querySelectorAll<HTMLElement>(`[data-team-members="${String(team.id)}"] li`)]
      const took = left.find((row) => last[1].some((number) => row.dataset.member === number)) ?? left.at(-1)

      took?.querySelector('button')?.focus()
    }
  }, [list, team.id])

  /** „Da”: the member goes, once, and the question closes with the answer. */
  async function takeOut(one: Competitor): Promise<void> {
    setWorking(true)
    const after = members.map((member) => member.memberNumber)
    const stoodAfter = after.slice(after.indexOf(one.memberNumber) + 1)

    try {
      if (
        await answered(
          askTheServer(memberOfTheTeam(team.id, one.memberNumber), {}, 'DELETE'),
          t('admin.teamMemberTakenOut'),
        )
      ) {
        takenOut.current.set(one.memberNumber, stoodAfter)
      }
    } finally {
      setAsking(null)
      setWorking(false)
    }
  }

  async function add(): Promise<void> {
    if (chosen === '') {
      setNotChosen(true)

      return
    }

    if (adding.current) {
      return
    }

    adding.current = true
    setAddingNow(true)
    setNotChosen(false)

    try {
      if (
        await answered(
          askTheServer(membersOfTheTeam(team.id), { memberNumber: chosen }, 'POST'),
          t('admin.teamMemberAdded'),
        )
      ) {
        setTyped('')
        setChosen('')
      }
    } finally {
      adding.current = false
      setAddingNow(false)
    }
  }

  const saidAfter = asking === null || afterHim === undefined ? null : afterHim(asking)

  return (
    <section
      className="team-members--in-the-frame"
      data-team-members={team.id}
      aria-label={t('admin.teamMembersOf', { team: team.name })}
    >
      {members.length === 0 ? (
        <p className="profile__empty">{t('admin.teamNoMembers')}</p>
      ) : (
        <ul className="leagues__event-races">
          {members.map((one) => (
            <li key={one.memberNumber} data-member={one.memberNumber} className="leagues__counted-race">
              <span>{labelOf(one)}</span>
              <ActionButton
                symbol={SYMBOL.cross}
                word={t('admin.teamMemberOut')}
                className="button button--secondary"
                name={t('admin.teamMemberOutNamed', { member: labelOf(one) })}
                /* Nothing is asked of the one just taken out, who stands until the list is read again (review of PR
                   1004, N3). */
                onClick={() => {
                  if (!takenOut.current.has(one.memberNumber)) {
                    setAsking(one)
                  }
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {asking !== null && (
        <Prompt
          title={t('admin.teamMemberOutAsk')}
          choices={[{ label: t('admin.yes'), onChoose: () => void takeOut(asking) }]}
          decline={t('admin.no')}
          onDecline={() => setAsking(null)}
          working={working ? t('results.sending') : undefined}
        >
          <p>{t('admin.teamMemberOutWhom', { member: labelOf(asking), team: team.name })}</p>
          {saidAfter !== null && <p>{saidAfter}</p>}
        </Prompt>
      )}

      <div className="leagues__adding">
        <div className="rankings__field leagues__adding-member">
          <label htmlFor={boxId}>{t('admin.teamMemberChoose')}</label>
          <MemberChoice
            fitted
            id={boxId}
            name={boxId}
            value={typed}
            suggestions={offered}
            invalid={notChosen}
            describedBy={notChosen ? notChosenId : undefined}
            /* A name typed is nobody until chosen, as on a row of results. */
            onType={(next) => {
              setTyped(next)
              setChosen('')
            }}
            onChoose={(one) => {
              setTyped(one.value)
              setChosen(one.id)
              setNotChosen(false)
            }}
          />
        </div>

        <button type="button" className="button" onClick={() => void add()}>
          {t('admin.teamMemberAdd')}
        </button>
      </div>

      {notChosen && (
        <p id={notChosenId} role="alert" className="entity-row-note">
          {t('admin.teamMemberNotChosen')}
        </p>
      )}

      {refused !== null && (
        <ServerSaid answer={refused} refusals={WHEN_THE_ADMINISTRATION_MOVES_A_MEMBER} params={{ season }} />
      )}

      {/* Said once and politely: the list above has already changed. */}
      <p aria-live="polite" className="visually-hidden">
        {addingNow ? t('results.sending') : said}
      </p>
    </section>
  )
}
