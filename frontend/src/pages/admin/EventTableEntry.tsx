import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { raceKind } from '../../data/raceKind'
import type { Race, RaceKind, Result, Runner } from '../../data/types'
import { heldControl } from '../../forms/held'
import { parseNumber } from '../../forms/numberField'
import type { Suggestion } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import type { Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { MemberChoice } from '../event/MemberChoice'
import { mayBeLeftOut, type FiguresSent } from '../event/leagueResultRows'
import { theLeagueChanged, theLeagueEntered, THE_LEAGUE_ENTERING } from '../event/leagueResultWrites'
import { clockOf, secondsIn } from './eventTableList'

/**
 * THE ROW THAT ENTERS A RESULT UNDER ITS RACE, AND THE ROW THAT CHANGES ONE IN PLACE (owner, 19.12.2026: „Unos
 * rezultata bez prozora: „+ Rezultat” na redu trke dodaje prazan red ispod trke … polje za člana i polje za vreme,
 * Enter čuva i otvara sledeći prazan red, Esc odustaje”; the plan of 20.12.2026, „Unos u redu, precizno”).
 *
 * <p><b>Over the routes the event's page enters and changes results through</b> (`ResultsByTheLeagueApi`, PDL P9,
 * 18.10.2026), so a result entered here is approved at once, as the league's entry always was, and the server's
 * refusals are the ones that page already says (`THE_LEAGUE_ENTERING`): a member who has a report waiting on this
 * race, one with no membership of the running season, a result that is already there.
 *
 * <p><b>What a row asks for is what the route asks for</b>, by the kind of the race (`figuresAskedOn` on the event's
 * page): the time on a race of a length, the distance and the climb on a race to a time limit, and all of them on a
 * free race. The time is ONE box in the shape h:mm:ss (the plan: „„14:05” se ne pogađa nego odbija uz primer”).
 */

/** The boxes a row of a race of this kind draws, in the order they stand. */
type Box = 'clock' | 'distanceKm' | 'ascentM' | 'descentM'

function boxesOf(kind: RaceKind): Box[] {
  if (kind === 'length') {
    return ['clock']
  }

  return kind === 'time' ? ['distanceKm', 'ascentM', 'descentM'] : ['distanceKm', 'ascentM', 'descentM', 'clock']
}

type Typed = Record<Box, string>

const NOTHING_TYPED: Typed = { clock: '', distanceKm: '', ascentM: '', descentM: '' }

/** Why a row may not be sent yet, or nothing: the member, then the time, then the other figures. */
function whatIsWrong(
  memberNumber: string,
  typed: Typed,
  kind: RaceKind,
  scored: boolean,
): 'chooseMember' | 'clock' | 'figures' | null {
  if (memberNumber === '') {
    return 'chooseMember'
  }

  const boxes = boxesOf(kind)

  if (boxes.includes('clock') && secondsIn(typed.clock) === null) {
    return 'clock'
  }

  const course = boxes.filter(
    (box): box is 'distanceKm' | 'ascentM' | 'descentM' =>
      box !== 'clock' && !mayBeLeftOut(box, scored),
  )

  return course.every((box) => parseNumber(typed[box]) !== null) ? null : 'figures'
}

/** The four figures the route takes, the ones this kind asks for and nothing for the rest. */
function figuresOf(typed: Typed, kind: RaceKind): FiguresSent {
  const boxes = boxesOf(kind)
  const number = (box: 'distanceKm' | 'ascentM' | 'descentM') =>
    boxes.includes(box) && typed[box].trim() !== '' ? parseNumber(typed[box]) : null

  return {
    distanceKm: number('distanceKm'),
    ascentM: number('ascentM'),
    descentM: number('descentM'),
    seconds: boxes.includes('clock') ? secondsIn(typed.clock) : null,
  }
}

/** What a refusal of the route says under a row: where the server named the one row sent, its own reason. */
function refusalOfTheRow(answer: Exclude<Answer, { got: 'done' }>): Exclude<Answer, { got: 'done' }> {
  const row = answer.got === 'refused' ? answer.rows?.[0] : undefined

  return row === undefined ? answer : { got: 'refused', reason: row.reason }
}

/** A member as the list offers him: the name and the number (the plan: „iskaču predlozi (ime, broj, …)”). */
function offered(runners: readonly Runner[]): Suggestion[] {
  return runners.map((runner) => {
    const said = `${runner.firstName} ${runner.lastName} · ${runner.memberNumber}`

    return { id: runner.memberNumber, value: said, said, fills: {} }
  })
}

/** The words of one wrong state, for the line under the row. */
const WRONG: Record<'chooseMember' | 'clock' | 'figures', string> = {
  chooseMember: 'leagueResults.chooseMember',
  clock: 'eventTable.clockShape',
  figures: 'leagueResults.figuresMissing',
}

/** The boxes of the figures, shared by the row that enters and the row that changes. */
function Figures({
  kind,
  scored,
  typed,
  idOf,
  describedBy,
  invalid,
  locked,
  onType,
  firstRef,
}: {
  kind: RaceKind
  scored: boolean
  typed: Typed
  idOf: (box: Box) => string
  describedBy: string
  invalid: boolean
  locked: boolean
  onType: (box: Box, value: string) => void
  firstRef: (box: HTMLInputElement | null) => void
}) {
  const { t } = useI18n()

  return (
    <>
      {boxesOf(kind).map((box, at) => (
        <label key={box} className={`event-table__figure event-table__figure--${box}`}>
          <span className="event-table__figure-word">{t(`eventTable.figure.${box}`)}</span>
          <input
            id={idOf(box)}
            ref={at === 0 ? firstRef : undefined}
            className={heldControl(locked)}
            type="text"
            inputMode={box === 'clock' ? 'numeric' : 'decimal'}
            autoComplete="off"
            placeholder={box === 'clock' ? 'h:mm:ss' : undefined}
            aria-required={!mayBeLeftOut(box === 'clock' ? 'hours' : box, scored)}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            readOnly={locked}
            value={typed[box]}
            onChange={(changed) => onType(box, changed.target.value)}
          />
        </label>
      ))}
    </>
  )
}

/** The line under a row: what is wrong with it, or what the server refused, in red, and what was typed stays. */
function Problem({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="event-table__problem" role="alert">
      {children}
    </p>
  )
}

/**
 * THE EMPTY ROW UNDER A RACE. The member box offers every member ever given a number, as the event's page does, and the
 * server refuses whoever may not have a result there; Enter in the open list chooses (`MemberChoice`), Enter with a
 * member chosen goes on to the time, and Enter in the figures saves. A name typed over a chosen member is nobody again.
 * Escape closes the list first and leaves the row only when no list is open. While the save is out the row is held,
 * so a second Enter sends nothing; once it is saved the row is empty again for the next member.
 */
export function ResultEntry({
  race,
  scored,
  runners,
  onSaved,
  onClose,
}: {
  race: Race
  scored: boolean
  runners: readonly Runner[]
  onSaved: (words: ReactNode) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const id = useId()
  const kind = raceKind(race.kind)
  const [typedName, setTypedName] = useState('')
  const [memberNumber, setMemberNumber] = useState('')
  const [typed, setTyped] = useState<Typed>(NOTHING_TYPED)
  const [problem, setProblem] = useState<ReactNode>(null)
  const [sending, setSending] = useState(false)
  const out = useRef(false)
  const first = useRef<HTMLInputElement | null>(null)
  const memberId = `${id}-member`
  const problemId = `${id}-problem`
  const suggestions = offered(runners)

  useEffect(() => {
    document.getElementById(memberId)?.focus()
  }, [memberId])

  async function save() {
    if (out.current) {
      return
    }

    const wrong = whatIsWrong(memberNumber, typed, kind, scored)

    if (wrong !== null) {
      setProblem(t(WRONG[wrong]))

      return
    }

    out.current = true
    setSending(true)

    try {
      const answer = await theLeagueEntered(race.id, [{ memberNumber, ...figuresOf(typed, kind) }])

      if (answer.got !== 'done') {
        setProblem(<ServerSaid answer={refusalOfTheRow(answer)} refusals={THE_LEAGUE_ENTERING} announce={false} />)

        return
      }

      onSaved(t('eventTable.resultSaved', { who: typedName, race: race.name, figure: shownFigures(typed, kind) }))
      setTypedName('')
      setMemberNumber('')
      setTyped(NOTHING_TYPED)
      setProblem(null)
      document.getElementById(memberId)?.focus()
    } finally {
      out.current = false
      setSending(false)
    }
  }

  function onKeyDownCapture(pressed: KeyboardEvent<HTMLElement>) {
    /* ESCAPE CLOSES AN OPEN LIST FIRST: the member box answers it itself and stops it, so it is let through to the box
       while the box says its list is open, and leaves the row otherwise. Read in the capture phase because the box
       stops every Escape that reaches it. */
    if (pressed.key === 'Escape') {
      const target = pressed.target

      if (target instanceof HTMLElement && target.getAttribute('aria-expanded') === 'true') {
        return
      }

      pressed.preventDefault()
      pressed.stopPropagation()
      onClose()
    }
  }

  function onKeyDown(pressed: KeyboardEvent<HTMLElement>) {
    /* A button of the row answers its own Enter, as every button does. */
    if (pressed.key !== 'Enter' || pressed.defaultPrevented || pressed.target instanceof HTMLButtonElement) {
      return
    }

    pressed.preventDefault()

    if (pressed.target instanceof HTMLElement && pressed.target.id === memberId) {
      if (memberNumber === '') {
        setProblem(t(WRONG.chooseMember))

        return
      }

      first.current?.focus()

      return
    }

    void save()
  }

  return (
    <tr className="event-table__row event-table__row--entry" aria-level={3}>
      <td colSpan={6} className="event-table__entry-cell">
        <div className="event-table__entry" onKeyDownCapture={onKeyDownCapture} onKeyDown={onKeyDown}>
          <div className="event-table__entry-member">
            <label className="visually-hidden" htmlFor={memberId}>
              {t('eventTable.memberOf', { race: race.name })}
            </label>
            <MemberChoice
              id={memberId}
              name="member"
              value={typedName}
              suggestions={suggestions}
              invalid={problem !== null && memberNumber === ''}
              describedBy={problem === null ? undefined : problemId}
              placeholder={t('leagueResults.memberPlaceholder')}
              onType={(next) => {
                /* A NAME TYPED OVER A CHOSEN MEMBER IS NOBODY AGAIN (the plan: „promenjen tekst imena poništava izbor”). */
                setTypedName(next)
                setMemberNumber('')
              }}
              onChoose={(one) => {
                setTypedName(one.value)
                setMemberNumber(one.id)
                setProblem(null)
              }}
            />
          </div>
          <Figures
            kind={kind}
            scored={scored}
            typed={typed}
            idOf={(box) => `${id}-${box}`}
            describedBy={problem === null ? '' : problemId}
            invalid={problem !== null && memberNumber !== ''}
            locked={sending}
            onType={(box, value) => setTyped((was) => ({ ...was, [box]: value }))}
            firstRef={(box) => {
              first.current = box
            }}
          />
          <span className="event-table__keys">{t('eventTable.keys')}</span>
          <span className="event-table__entry-buttons">
            <button type="button" className="button button--secondary" onClick={onClose}>
              {t('eventTable.cancel')}
            </button>
            <button type="button" className="button" aria-disabled={sending ? true : undefined} onClick={() => void save()}>
              {t('eventTable.save')}
            </button>
          </span>
          {sending && (
            <span className="event-table__sending" role="status">
              {t('results.sending')}
            </span>
          )}
        </div>
        {problem !== null && <Problem id={problemId}>{problem}</Problem>}
      </td>
    </tr>
  )
}

/** The figures of a row as they are said back in the bubble: the time, or the distance on a race to a time limit. */
function shownFigures(typed: Typed, kind: RaceKind): string {
  return kind === 'time' ? `${typed.distanceKm.trim()} km` : typed.clock.trim()
}

/** A result put back into the boxes, for the change in place: the time in its one box, h:mm:ss. */
function typedOf(result: Result): Typed {
  return {
    clock: clockOf(result.seconds),
    distanceKm: String(result.distanceKm),
    ascentM: String(result.ascentM),
    descentM: String(result.descentM),
  }
}

/**
 * THE ROW OF A RESULT CHANGED IN PLACE (the plan: „Izmena postojećeg rezultata (klik na vreme) radi isto: red postaje
 * polja na mestu, Enter čuva, Esc vraća”). The member is fixed, as the pencil of the event's page has it („Olovka menja
 * samo polja rezultata”).
 */
export function ResultEdit({
  result,
  race,
  scored,
  who,
  onSaved,
  onClose,
}: {
  result: Result
  race: Race
  scored: boolean
  who: string
  onSaved: (words: ReactNode) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const id = useId()
  const kind = raceKind(race.kind)
  const [typed, setTyped] = useState<Typed>(() => typedOf(result))
  const [problem, setProblem] = useState<ReactNode>(null)
  const [sending, setSending] = useState(false)
  const out = useRef(false)
  const first = useRef<HTMLInputElement | null>(null)
  const problemId = `${id}-problem`

  useEffect(() => {
    first.current?.focus()
    first.current?.select()
  }, [])

  async function save() {
    if (out.current) {
      return
    }

    const wrong = whatIsWrong(result.memberNumber ?? '-', typed, kind, scored)

    if (wrong !== null) {
      setProblem(t(WRONG[wrong]))

      return
    }

    out.current = true
    setSending(true)

    try {
      const answer = await theLeagueChanged(race.id, result.id, figuresOf(typed, kind))

      if (answer.got !== 'done') {
        setProblem(<ServerSaid answer={answer} refusals={THE_LEAGUE_ENTERING} announce={false} />)

        return
      }

      onSaved(t('eventTable.resultChanged', { who, race: race.name, figure: shownFigures(typed, kind) }))
    } finally {
      out.current = false
      setSending(false)
    }
  }

  return (
    <tr className="event-table__row event-table__row--entry" aria-level={3}>
      <td colSpan={6} className="event-table__entry-cell">
        <div
          className="event-table__entry"
          onKeyDown={(pressed) => {
            if (pressed.key === 'Escape') {
              pressed.preventDefault()
              onClose()
            }

            if (pressed.key === 'Enter' && !(pressed.target instanceof HTMLButtonElement)) {
              pressed.preventDefault()
              void save()
            }
          }}
        >
          <span className="event-table__entry-member event-table__who">{`${who} · ${result.memberNumber ?? ''}`}</span>
          <Figures
            kind={kind}
            scored={scored}
            typed={typed}
            idOf={(box) => `${id}-${box}`}
            describedBy={problem === null ? '' : problemId}
            invalid={problem !== null}
            locked={sending}
            onType={(box, value) => setTyped((was) => ({ ...was, [box]: value }))}
            firstRef={(box) => {
              first.current = box
            }}
          />
          <span className="event-table__keys">{t('eventTable.keysEdit')}</span>
          <span className="event-table__entry-buttons">
            <button type="button" className="button button--secondary" onClick={onClose}>
              {t('eventTable.cancel')}
            </button>
            <button type="button" className="button" aria-disabled={sending ? true : undefined} onClick={() => void save()}>
              {t('eventTable.save')}
            </button>
          </span>
        </div>
        {problem !== null && <Problem id={problemId}>{problem}</Problem>}
      </td>
    </tr>
  )
}
