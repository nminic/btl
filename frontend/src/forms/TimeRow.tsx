import { useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { referenceSeconds } from '../data/scoring'
import { useI18n } from '../i18n/useI18n'
import { RequiredMark } from './AskedLabel'
import type { WrittenBoxes } from './clock'
import { heldControl } from './held'
import { boxAfter, closedAsHours, LONGEST_RUN, readRun, readWhole, ROOM, type Pace } from './timeRun'
import type { FieldDef, FieldError, FormValues } from './types'
import { REQUIRED_KEY } from './validate'
import './timeParts.css'
import './TimeRow.css'

type Box = keyof WrittenBoxes

const BOXES: readonly Box[] = ['hours', 'minutes', 'seconds']

/** Up to a marathon an hour is one digit for nearly everybody, so the cursor does not wait for the second one. */
const ONE_DIGIT_UP_TO_KM = 42.3

/** What a reader puts between two boxes of a time. */
const CLOSES_A_BOX = /[.:,\s]/

/** What the screen knows about the race the time is on. */
export type AboutTheTime = {
  /** How long the race is, or null while nobody knows. */
  km: (values: FormValues) => number | null
  /** What is said under the boxes about the time that stands in them. */
  says: (values: FormValues) => ReactNode
}

function paceOf(km: number | null): Pace {
  return km === null
    ? { oneDigitHours: true, fastest: null }
    : { oneDigitHours: km <= ONE_DIGIT_UP_TO_KM, fastest: referenceSeconds(km) }
}

/**
 * THE TIME OF A RESULT, TYPED IN ONE GO (owner, 30.12.2026, over the draft of the easier entry). Three boxes as before, each
 * with its name and each reached with Tab (owner, 20.12.2026: „tri mala polja koja se prelaze tabom"); what is new is that
 * the cursor walks by itself once a box can hold no more, as it does in the field of an hour (`TimeField.tsx`), and that the
 * three are answered with one sentence and not with three.
 *
 * <p>How digits become boxes is `timeRun.ts`; here is only which keys and which boxes. A run is what was typed since the
 * three were empty with nothing else in between; Tab, a click (in the box the cursor is in as well) or a changed digit in the
 * middle ends it, and from there each box is its own.
 *
 * <p><b>The hours hold three digits, so a fourth one typed after them, or a colon, says that a whole time is being typed over
 * what stood here,</b> and it is read as in an empty row; up to three digits change the hours and nothing else, and the cursor
 * waits there. An arrow, Home or End ends that: a digit put into the hours after it mends them. The minutes and the seconds are always their own box: what is typed in them is never a whole time.
 */
export function TimeRow({
  fields,
  values,
  errors,
  locked,
  about,
  onChange,
}: {
  fields: readonly FieldDef[]
  values: FormValues
  errors: Record<string, FieldError>
  /** The race says the time, and the member may not move it. */
  locked: boolean
  about: AboutTheTime | undefined
  onChange: (boxes: WrittenBoxes) => void
}) {
  const { t } = useI18n()
  const drawn = useRef<Partial<Record<Box, HTMLInputElement | null>>>({})
  const row = useRef<HTMLDivElement>(null)
  /** The digits typed since the three were empty, or null where each box is written on its own. */
  const run = useRef<string | null>(null)
  /** The row is moving the cursor this very moment, so the focus that follows is not the reader's. */
  const walking = useRef(false)
  /** The cursor was moved here by the row and nothing was typed since. */
  const arrived = useRef(false)
  /** The minutes were closed with a colon and no hours in front of them, so a second colon says that they were the hours. */
  const headless = useRef(false)
  /** The cursor was moved inside the box, so a digit put in there mends what stands and begins nothing. */
  const mended = useRef(false)
  const pace = paceOf(about?.km(values) ?? null)
  const boxes: WrittenBoxes = {
    hours: String(values.hours),
    minutes: String(values.minutes),
    seconds: String(values.seconds),
  }
  const wrong = BOXES.flatMap((box) => (errors[box] === undefined ? [] : [{ box, ...errors[box] }]))
  const said = wrong.find((one) => one.key === REQUIRED_KEY) ?? wrong[0]
  /* Where nothing was typed at all it is the time that is missing and not its minutes, so the first box is marked with the
     others: the cursor is brought there, and the time is typed from its beginning. */
  const nothing = BOXES.every((box) => boxes[box] === '')
  const isWrong = (box: Box) => errors[box] !== undefined || (said !== undefined && nothing)

  /* The box the cursor was walked into may already hold a digit of the run („481" is 48 : 1), and the next one goes after it. */
  useLayoutEffect(() => {
    if (run.current !== null) {
      row.current?.querySelectorAll<HTMLInputElement>('input:focus').forEach((one) => {
        one.setSelectionRange(one.value.length, one.value.length)
      })
    }
  }, [values])

  function goTo(box: Box) {
    walking.current = true
    drawn.current[box]?.focus()
    walking.current = false
    arrived.current = true
  }

  function goPast(box: Box) {
    const next = BOXES[BOXES.indexOf(box) + 1]

    if (next !== undefined) {
      goTo(next)
    }
  }

  function readTheRun(box: Box, digits: string) {
    if (digits.length > LONGEST_RUN) {
      return
    }

    const read = readRun(digits, pace)
    const next = boxAfter(digits, read, pace)

    run.current = digits
    arrived.current = false

    if (next !== box) {
      goTo(next)
    }

    onChange(read)
  }

  function typed(box: Box, text: string) {
    const was = boxes[box]
    const added = text.startsWith(was) && text.length === was.length + 1 ? text.slice(-1) : ''
    const nothing = BOXES.every((one) => boxes[one] === '')
    /* One digit put between those that stand is never a paste, whatever length the box comes to. */
    const mends = mended.current && text.length === was.length + 1
    const whole = added === '' && !mends ? readWhole(text) : null

    if (whole !== null) {
      run.current = null
      goTo('seconds')
      onChange(whole)
    } else if (CLOSES_A_BOX.test(added)) {
      parted(box)
    } else if (box === 'hours' && (nothing ? /^\d$/.test(text) : /^\d{4}$/.test(text) && !mends)) {
      readTheRun(box, text)
    } else if (run.current !== null && added !== '') {
      readTheRun(box, `${run.current}${added}`)
    } else if (run.current !== null && text === was.slice(0, -1)) {
      readTheRun(box, run.current.slice(0, -1))
    } else {
      const digits = text.replace(/\D/g, '').slice(0, ROOM[box])

      run.current = null
      arrived.current = false

      /* Only a digit that went in moves the cursor: past a full box the next one would be written over the box after it. The
         hours keep it, because a fourth digit there is the rest of a whole time. */
      if (box !== 'hours' && /\d/.test(added) && digits !== was && digits.length === ROOM[box]) {
        goPast(box)
      }

      onChange({ ...boxes, [box]: digits })
    }
  }

  /**
   * A colon in the middle of a time typed in one go. „45:" on a race an hour of one digit is usual on is 45 minutes, as it is
   * when 45:30 is pasted, and not 45 hours; a second colon („10:05:") says it was hours after all.
   */
  function parted(box: Box) {
    if (box === 'hours' && run.current === null) {
      run.current = boxes.hours
      onChange({ hours: boxes.hours, minutes: '', seconds: '' })
    }

    if (box === 'seconds' && headless.current && boxes.seconds !== '') {
      headless.current = false
      onChange({ hours: boxes.minutes, minutes: boxes.seconds, seconds: '' })
    } else if (closesAsHours() && Number(run.current) < 60) {
      onChange({ hours: '', minutes: String(run.current), seconds: '' })
      run.current = null
      goTo('seconds')
      headless.current = true
    } else {
      closed(box)
    }
  }

  /** The reader says this box is done, with Enter or Tab, or with a colon that parts nothing. */
  function closed(box: Box) {
    const digits = run.current
    const hours = digits === null ? null : closedAsHours(digits, readRun(digits, pace))

    run.current = null

    if (hours !== null) {
      goTo('minutes')
      arrived.current = false
      onChange(hours)
    } else if (justArrivedIn(box)) {
      arrived.current = false
    } else {
      goPast(box)
    }
  }

  function justArrivedIn(box: Box): boolean {
    return arrived.current && boxes[box] === ''
  }

  function onKeyDown(box: Box, event: KeyboardEvent<HTMLInputElement>) {
    if (/^(Arrow|Home$|End$)/.test(event.key)) {
      mended.current = true
    }

    if (event.key === 'Backspace' && boxes[box] === '' && box !== 'hours') {
      event.preventDefault()
      run.current = null
      goBackTo(drawn.current[box === 'seconds' ? 'minutes' : 'hours'])
    }

    if (event.key === 'Enter' && box !== 'seconds') {
      event.preventDefault()
      closed(box)
    }

    /* Whoever walks with Tab presses it after the cursor has already moved: that press is the walk that was made. */
    if (event.key === 'Tab' && !event.shiftKey && (justArrivedIn(box) || closesAsHours())) {
      event.preventDefault()
      closed(box)
    }
  }

  /** Behind the last digit and not over all of them, so the next Backspace takes one digit and not the whole box. */
  function goBackTo(one: HTMLInputElement | null | undefined) {
    one?.focus()
    one?.setSelectionRange(one.value.length, one.value.length)
  }

  function closesAsHours(): boolean {
    return run.current !== null && closedAsHours(run.current, readRun(run.current, pace)) !== null
  }

  /** The reader has chosen a box, and what is typed from here is that box's own. */
  function chosen() {
    run.current = null
    arrived.current = false
    headless.current = false
    mended.current = false
  }

  /** The box the cursor is already in gets no focus from a click, and is chosen by it all the same: all of it is written over. */
  function onClick(event: MouseEvent<HTMLInputElement>) {
    chosen()
    event.currentTarget.select()
  }

  /** Chrome takes the marking off a box pressed inside it only after the click, so none is left for it to take. */
  function onMouseDown(event: MouseEvent<HTMLInputElement>) {
    const { value } = event.currentTarget

    event.currentTarget.setSelectionRange(value.length, value.length)
  }

  function onFocus(event: FocusEvent<HTMLInputElement>) {
    if (!walking.current) {
      chosen()
    }

    event.currentTarget.select()
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (event.currentTarget.contains(event.relatedTarget)) {
      return
    }

    run.current = null
    arrived.current = false

    const tidied = { ...boxes, minutes: padded(boxes.minutes), seconds: padded(boxes.seconds) }

    if (!locked && (tidied.minutes !== boxes.minutes || tidied.seconds !== boxes.seconds)) {
      onChange(tidied)
    }
  }

  const errorId = 'field-time-error'

  return (
    <div className="timerow">
      <div className="form__row timeparts" ref={row} role="group" aria-label={t('form.runTime.name')} onBlur={onBlur}>
        {BOXES.flatMap((box) => fields.filter((one) => one.name === box).map((field) => (
          <div className="field" key={box}>
            <span className="field__head">
              <label className="field__label" htmlFor={`field-${box}`}>
                {t(field.labelKey)}
              </label>
              {field.required === true && <RequiredMark />}
            </span>
            <span className="timeparts__one">
              <input
                ref={(node) => {
                  drawn.current[box] = node
                }}
                id={`field-${box}`}
                name={box}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className={heldControl(locked)}
                aria-required={field.required === true ? true : undefined}
                aria-invalid={isWrong(box)}
                aria-describedby={isWrong(box) ? errorId : undefined}
                aria-disabled={locked ? true : undefined}
                readOnly={locked ? true : undefined}
                value={boxes[box]}
                onFocus={onFocus}
                /* A finger held on the box moves the cursor in it and clicks nothing. */
                onPointerDown={chosen}
                onMouseDown={onMouseDown}
                onClick={onClick}
                onKeyDown={(event) => onKeyDown(box, event)}
                onChange={(event) => typed(box, event.target.value)}
              />
            </span>
          </div>
        )))}
      </div>

      {said !== undefined && (
        <p className="field__error" id={errorId}>
          {said.key === REQUIRED_KEY
            ? t('form.runTime.missing')
            : said.key === 'form.errors.max'
              ? t(said.box === 'hours' ? 'form.runTime.hoursPast' : 'form.runTime.minutesPast', said.params)
              : t(said.key, said.params)}
        </p>
      )}

      {/* Always there, so what comes into it is announced. */}
      <div className="timerow__said" aria-live="polite">
        {about?.says(values)}
      </div>
    </div>
  )
}

function padded(figure: string): string {
  return figure.length === 1 ? `0${figure}` : figure
}
