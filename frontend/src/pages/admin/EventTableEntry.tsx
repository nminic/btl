import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { raceKind } from '../../data/raceKind'
import type { Race, RaceKind, Result, Runner } from '../../data/types'
import { useCursorOnTheFault } from '../../forms/cursorOnTheFault'
import { heldControl } from '../../forms/held'
import { fromBoxes, inBoxes } from '../../forms/clock'
import type { Suggestion } from '../../forms/types'
import { useI18n } from '../../i18n/useI18n'
import type { Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import '../../forms/timeParts.css'
import { MemberChoice } from '../event/MemberChoice'
import {
  FIGURES,
  figuresAskedOn,
  figuresOf as figuresOfARow,
  mayBeLeftOut,
  newLeagueRow,
  faultOf,
  type RowFault,
  type Figure,
  type FiguresSent,
} from '../event/leagueResultRows'
import { theLeagueChanged, theLeagueEntered, THE_LEAGUE_ENTERING } from '../event/leagueResultWrites'
import { clockOf } from './eventTableList'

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
 * free race. The time is THREE small boxes, hours, minutes and seconds, that Tab walks through, as on the event's page
 * (owner, 20.12.2026: „Ja bih najradije tri mala polja koja se prelaze tabom. Isto vazi i ako je vremenska trka, pa
 * imaju tri polja za duzinu, uspon, spust"), and they are read by the very functions that page reads its boxes with
 * (`leagueResultRows.ts`): an empty box of the time is nought, something has to be typed, and the whole is more than
 * nought.
 */

/** The boxes a row of a race of this kind draws, in the order they stand: the ones the event's page draws. */
type Box = Figure

type Typed = Record<Box, string>

const NOTHING_TYPED: Typed = { distanceKm: '', ascentM: '', descentM: '', hours: '', minutes: '', seconds: '' }

/** The row as the event's page holds it, once a member is chosen: what is asked of the boxes is asked there. */
const asARow = (typed: Typed) => ({ ...newLeagueRow(), memberNumber: 'chosen', ...typed })

/** Why the figures of a row may not be sent yet, or nothing. */
function whatIsWrong(typed: Typed, kind: RaceKind, scored: boolean): RowFault | undefined {
  return faultOf(asARow(typed), kind, scored)
}

/** The sentence under a row, with the box it is about named in front of it, as that box is named over the row. */
function saidOfARow(wrong: RowFault, t: ReturnType<typeof useI18n>['t']): string {
  const said = t(wrong.key, wrong.params)

  return wrong.figure === undefined ? said : `${t(`eventTable.figure.${wrong.figure}`)}: ${said}`
}

/** Where the cursor is owed after a row of the table was refused: the box that lacks its value, where the sentence is
 *  about the whole row, else the first marked control (review of PR 994, S2 and N4). */
function theBoxOwed(wrong: RowFault, id: string): string | undefined {
  return wrong.missing === undefined ? undefined : `[id="${id}-${wrong.missing}"]`
}

/** The four figures the route takes, the ones this kind asks for and nothing for the rest. */
function figuresOf(typed: Typed, kind: RaceKind): FiguresSent {
  return figuresOfARow(asARow(typed), kind)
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

/** The boxes of the figures, shared by the row that enters and the row that changes. */
function Figures({
  kind,
  scored,
  typed,
  idOf,
  describedBy,
  invalid,
  only,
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
  /** The one box what is wrong is about, where it is about one: that box alone is marked and described by it. */
  only: Box | undefined
  locked: boolean
  onType: (box: Box, value: string) => void
  firstRef: (box: HTMLInputElement | null) => void
}) {
  const { t } = useI18n()
  const asked = figuresAskedOn(kind)
  const course = asked.filter((box) => FIGURES.indexOf(box) < 3)
  const time = asked.filter((box) => FIGURES.indexOf(box) > 2)

  const input = (box: Box) => (
    <input
      id={idOf(box)}
      ref={box === asked[0] ? firstRef : undefined}
      className={heldControl(locked)}
      type="text"
      inputMode={FIGURES.indexOf(box) > 2 ? 'numeric' : 'decimal'}
      autoComplete="off"
      placeholder={t(`eventTable.hint.${box}`)}
      aria-required={!mayBeLeftOut(box, scored) && FIGURES.indexOf(box) < 3}
      aria-invalid={invalid && (only ?? box) === box}
      aria-describedby={(only ?? box) === box ? describedBy : ''}
      readOnly={locked}
      value={typed[box]}
      onChange={(changed) => onType(box, changed.target.value)}
    />
  )

  return (
    <>
      {course.map((box) => (
        <label key={box} className="event-table__figure">
          <span className="event-table__figure-word">{t(`eventTable.figure.${box}`)}</span>
          {input(box)}
        </label>
      ))}
      {/* The three boxes of the time in one frame (`forms/timeParts.css`). A race to a time limit asks for none of them. */}
      {time.length > 0 && (
        <span className="event-table__clock timeparts">
          {time.map((box) => (
            <label key={box} className="event-table__figure">
              <span className="event-table__figure-word">{t(`eventTable.figure.${box}`)}</span>
              <span className="timeparts__one">{input(box)}</span>
            </label>
          ))}
        </span>
      )}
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
  /* What the sentence under the row is about, set with every sentence: the member, one box, or the whole row. */
  const [about, setAbout] = useState<Box | 'member'>()
  const [row, oweTheCursor] = useCursorOnTheFault<HTMLTableRowElement>()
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

    /* A row with no member chosen says so before anything about its figures. */
    const wrong: RowFault | undefined =
      memberNumber === '' ? { key: 'leagueResults.chooseMember' } : whatIsWrong(typed, kind, scored)

    if (wrong !== undefined) {
      setProblem(saidOfARow(wrong, t))
      setAbout(memberNumber === '' ? 'member' : wrong.figure)
      oweTheCursor(theBoxOwed(wrong, id))

      return
    }

    out.current = true
    setSending(true)

    try {
      const answer = await theLeagueEntered(race.id, [{ memberNumber, ...figuresOf(typed, kind) }])

      if (answer.got !== 'done') {
        setAbout(undefined)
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
        setProblem(t('leagueResults.chooseMember'))
        setAbout('member')

        return
      }

      first.current?.focus()

      return
    }

    void save()
  }

  return (
    <tr ref={row} className="event-table__row event-table__row--entry" aria-level={3}>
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
              invalid={problem !== null && about === 'member'}
              describedBy={problem !== null && (about === 'member' || about === undefined) ? problemId : undefined}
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
            describedBy={problem === null || about === 'member' ? '' : problemId}
            invalid={problem !== null && about !== 'member'}
            only={about === 'member' ? undefined : about}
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
            <button type="button" className="button" aria-disabled={sending} onClick={() => void save()}>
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
  return kind === 'time' ? `${typed.distanceKm.trim()} km` : clockOf(fromBoxes(typed))
}

/** A result put back into the boxes, for the change in place: the time in its three boxes, as the pencil of the event's page has it. */
function typedOf(result: Result): Typed {
  return {
    ...inBoxes(result.seconds),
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
  /* The box the sentence under the row is about, set with every sentence the screen says itself. */
  const [only, setOnly] = useState<Box>()
  const [row, oweTheCursor] = useCursorOnTheFault<HTMLTableRowElement>()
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

    const wrong = whatIsWrong(typed, kind, scored)

    if (wrong !== undefined) {
      setProblem(saidOfARow(wrong, t))
      setOnly(wrong.figure)
      oweTheCursor(theBoxOwed(wrong, id))

      return
    }

    out.current = true
    setSending(true)

    try {
      const answer = await theLeagueChanged(race.id, result.id, figuresOf(typed, kind))

      if (answer.got !== 'done') {
        setOnly(undefined)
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
    <tr ref={row} className="event-table__row event-table__row--entry" aria-level={3}>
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
          <span className="event-table__entry-member event-table__who">{[who, result.memberNumber].filter(Boolean).join(' · ')}</span>
          <Figures
            kind={kind}
            scored={scored}
            typed={typed}
            idOf={(box) => `${id}-${box}`}
            describedBy={problem === null ? '' : problemId}
            invalid={problem !== null}
            only={only}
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
            <button type="button" className="button" aria-disabled={sending} onClick={() => void save()}>
              {t('eventTable.save')}
            </button>
          </span>
        </div>
        {problem !== null && <Problem id={problemId}>{problem}</Problem>}
      </td>
    </tr>
  )
}
