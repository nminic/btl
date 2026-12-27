import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import { outsideOf } from '../components/outsideOf'
import { useI18n } from '../i18n/useI18n'
import { standBesideItsField } from './besideItsField'
import { clockFault, inTwoBoxes, lengthFault, outOfTwoBoxes, readClock, readLength, writtenLength } from './clockField'
import { heldFigure } from './held'
import './TimeField.css'

const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/** Every five minutes. A start of 10:53 is typed; the choice is for the ones a race really has. */
const MINUTES = Array.from({ length: 12 }, (_, step) => step * 5)

/** The lengths offered at a press, in minutes: how long a course is usually open, and how long a race to a time limit
 *  usually lasts. Any other is typed. */
const OFFERED = {
  limit: [60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 720],
  duration: [60, 120, 180, 240, 360, 480, 720, 1440],
}

/** The hours and the minutes written with something between them, which is what a paste or a colon typed after them is. */
const APART = /(\d{1,3})\s*[.:,]\s*(\d{0,2})/

/** The same with both digits of the minutes, which is the only thing the box of the minutes takes for a whole hour. */
const WHOLE = /(\d{1,3})\s*[.:,]\s*(\d{2})/

const two = (figure: number) => String(figure).padStart(2, '0')

/**
 * AN HOUR OF A DAY, OR A LENGTH OF TIME, IN TWO SMALL BOXES WITH A FIXED COLON, and a choice of it beside them (owner,
 * 27.12.2026: „Unos vremena ne treba da bude sa tačkom npr 9.00, nego sa dvotačkom i da imaju dva mala polja … Hoću da
 * imam i neku lepu opciju time pickera.").
 *
 * Typing stays the main way in and the cursor walks by itself: in an hour of a day it goes on to the minutes as soon as
 * no other digit of the hours can follow, so „930" typed or pasted is half past nine, and so are „9.30", „9,30" and
 * „9:30". A length has no last hour (a course has stood open for 46 hours and a race for 100), so there it goes on after
 * four digits, a colon or a Tab, and a hundred hours are written „100:".
 *
 * The browser's own field is not used, for the reason `DatePicker` gives: it writes an hour the way the browser's
 * language does.
 *
 * What it holds is one text (`clockField.ts`), handed up at every key. On the way out the text is written whole („9:"
 * becomes „09:00"), and only then: what came off a record is written whole already, so a field nobody touched never
 * changes, not even one whose minutes are not a step of five or whose length has seconds.
 */
export function TimeField({
  id,
  name,
  kind,
  value,
  label,
  invalid,
  required = false,
  describedBy,
  openAt = false,
  locked = false,
  onEnter,
  onChange,
}: {
  /** The address of the box of the hours, which is the one the field's label and the cursor go to. */
  id: string
  name?: string
  /** An hour of a day, how long a course is open (which may be nothing), or how long a race lasts (which may not). */
  kind: 'clock' | 'limit' | 'duration'
  value: string
  /** What the field is called, with whatever tells it from the others: „Start, 2. trka". Both boxes and the button are
   *  named by it, because a reader who lands on one of them hears nothing else. */
  label: string
  /** Whether the screen has refused it. Its own sentence is then the screen's and is not said here again. */
  invalid: boolean
  required?: boolean
  describedBy?: string
  openAt?: boolean
  /** Held by the portal: neither a key nor a choice changes it (`forms/held.ts`). */
  locked?: boolean
  /** Said once as somebody comes into the field, by either box or by the button, and before anything in it changes. */
  onEnter?: () => void
  onChange: (value: string) => void
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const hoursBox = useRef<HTMLInputElement>(null)
  const minutesBox = useRef<HTMLInputElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  /** Whether somebody is in the field already. Kept and not read off the focus: a press on a button moves no focus in
   *  every browser. */
  const inside = useRef(false)
  /** Whether a box has just taken the focus, so the press that gave it does not leave a cursor among the digits. */
  const fresh = useRef(false)
  const words = useId()
  const isClock = kind === 'clock'
  const { hours, minutes } = inTwoBoxes(value)

  const fault = isClock ? clockFault(value) : lengthFault(value)
  /* Said while it is typed only of a figure that no further digit can put right. */
  const saidHere = !invalid && (fault === 'hoursPast' || fault === 'minutesPast')
  const marked = invalid || saidHere
  const inTheMinutes = fault === 'minutesPast'
  const faultId = `${id}-fault`
  const described = [describedBy, saidHere ? faultId : undefined].filter(Boolean).join(' ') || undefined

  useLayoutEffect(() => {
    const drawn = pop.current
    const field = box.current

    /* Drawn only while it is open, so this is also where a closed one stops. */
    if (drawn === null || field === null) {
      return
    }

    const stand = () => {
      standBesideItsField(drawn, field)
    }

    stand()
    window.addEventListener('scroll', stand, true)
    window.addEventListener('resize', stand)

    return () => {
      window.removeEventListener('scroll', stand, true)
      window.removeEventListener('resize', stand)
    }
  }, [open])

  /* And one that stands open closes the moment the field is held (`DatePicker`). */
  useEffect(() => {
    if (locked) {
      setOpen(false)
    }
  }, [locked])

  useEffect(() => {
    if (!open) {
      return
    }

    const onPointerDown = (event: MouseEvent) => {
      if (outsideOf(box.current, event)) {
        inside.current = false
        setOpen(false)
      }
    }

    document.addEventListener('mousedown', onPointerDown)

    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  function put(text: string) {
    if (!locked && text !== value) {
      onChange(text)
    }
  }

  function enter() {
    if (!inside.current) {
      inside.current = true
      onEnter?.()
    }
  }

  /** Closed from within, so what the focus stood on is about to go: it goes back to the button. */
  function close() {
    setOpen(false)
    opener.current?.focus()
  }

  /** The text written whole, and left as it is where it says no hour or no length. */
  function tidied(): string {
    if (isClock) {
      return readClock(value) ?? value
    }

    const seconds = readLength(value)

    return seconds === null ? value : writtenLength(seconds)
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    const leaving = !event.currentTarget.contains(event.relatedTarget)

    /* A run of digits is read as soon as its own box is left, so the minutes in it are in the box of the minutes. */
    if (leaving || !value.includes(':')) {
      put(tidied())
    }

    if (leaving) {
      inside.current = false
    }

    /* Out by the keyboard, or by a press on another control: a sheet left open behind the reader covers what he went to.
       A press on nothing at all takes the focus nowhere, and `mousedown` above answers that one. */
    if (leaving && event.relatedTarget !== null) {
      setOpen(false)
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && open) {
      /* And stops here, so the same press does not also close the window the form stands in (`PlaceField`). */
      event.stopPropagation()

      if (pop.current?.contains(document.activeElement) === true) {
        close()
      } else {
        setOpen(false)
      }
    }
  }

  /* The focus goes first and the text after it: leaving the box of the hours reads what stood in it (`onBlur`), and what
     is written now has to be the last word. */
  function onToTheMinutes(text: string) {
    minutesBox.current?.focus()
    put(text)
  }

  function typedHours(typed: string) {
    const [, before, after] = APART.exec(typed) ?? []
    const digits = typed.replace(/\D/g, '').slice(0, 4)

    if (before !== undefined) {
      onToTheMinutes(`${before}:${String(after)}`)
    } else if (digits.length === 4 || (isClock && digits.length === 3)) {
      onToTheMinutes(`${digits.slice(0, -2)}:${digits.slice(-2)}`)
    } else if (digits.length === 3) {
      put(digits)
    } else if (isClock && (digits.length === 2 || Number(digits) > 2)) {
      onToTheMinutes(outOfTwoBoxes(digits, minutes))
    } else {
      put(outOfTwoBoxes(digits, minutes))
    }
  }

  function typedMinutes(typed: string) {
    const [, before, after] = WHOLE.exec(typed) ?? []

    put(
      before === undefined
        ? outOfTwoBoxes(hours, typed.replace(/\D/g, '').slice(0, 2))
        : `${before}:${String(after)}`,
    )
  }

  const asked = t(`form.time.choose.${kind}`)

  /** What both boxes are, which is everything but whose figure they hold. */
  const either = {
    className: heldFigure(locked),
    type: 'text',
    inputMode: 'numeric',
    autoComplete: 'off',
    placeholder: '--',
    'aria-required': required,
    'aria-describedby': described,
    'aria-disabled': locked ? true : undefined,
    readOnly: locked ? true : undefined,
    onFocus: (event: FocusEvent<HTMLInputElement>) => {
      fresh.current = true
      event.currentTarget.select()
    },
    onClick: (event: { currentTarget: HTMLInputElement }) => {
      if (fresh.current) {
        fresh.current = false
        event.currentTarget.select()
      }
    },
  } as const

  return (
    <div className="timebox" ref={box} role="group" aria-label={label} onFocus={enter} onBlur={onBlur} onKeyDown={onKeyDown}>
      <div className={['timebox__frame', locked && 'timebox__frame--held', marked && 'timebox__frame--wrong'].filter(Boolean).join(' ')}>
        <input
          {...either}
          ref={hoursBox}
          id={id}
          name={name}
          autoFocus={openAt}
          aria-label={`${label}, ${t('form.time.hours')}`}
          aria-invalid={marked && !inTheMinutes}
          value={hours}
          onChange={(event) => typedHours(event.target.value)}
        />
        {!isClock && <Unit>h</Unit>}
        <span className="timebox__colon" aria-hidden="true">
          :
        </span>
        <input
          {...either}
          ref={minutesBox}
          aria-label={`${label}, ${t('form.time.minutes')}`}
          aria-invalid={marked && inTheMinutes}
          value={minutes}
          onChange={(event) => typedMinutes(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Backspace' && minutes === '') {
              event.preventDefault()
              hoursBox.current?.focus()
            }
          }}
        />
        {!isClock && <Unit>min</Unit>}

        <button
          ref={opener}
          type="button"
          className="timebox__open"
          aria-disabled={locked ? true : undefined}
          aria-expanded={open}
          aria-label={`${asked}: ${label}`}
          onClick={() => {
            /* Told off and refused, like the calendar of a held date (`DatePicker`). */
            if (!locked) {
              enter()
              setOpen((was) => !was)
            }
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            {isClock ? (
              <>
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v5l3.2 2" />
              </>
            ) : (
              <path d="M6 9l6 6 6-6" />
            )}
          </svg>
        </button>
      </div>

      {/* Always here and mostly empty, because words that arrive together with the element that says them are not read. */}
      <div aria-live="polite">
        {saidHere && (
          <p className="field__error timebox__fault" id={faultId}>
            {t(`form.errors.${fault}`)}
          </p>
        )}
      </div>

      {open && (
        <div
          className="timebox__pop"
          ref={pop}
          role="group"
          aria-label={asked}
          /* A press beside a button of the sheet takes the focus nowhere, so Escape still answers. */
          onMouseDown={(event) => event.preventDefault()}
        >
          {kind === 'clock' ? (
            <>
              <p className="timebox__word" id={`${words}-hours`}>
                {t('form.time.theHours')}
              </p>
              <div className="timebox__grid" role="group" aria-labelledby={`${words}-hours`}>
                {HOURS.map((hour) => (
                  <button
                    key={hour}
                    type="button"
                    className="timebox__one"
                    aria-pressed={hours !== '' && Number(hours) === hour}
                    onClick={() => put(outOfTwoBoxes(two(hour), minutes === '' ? '00' : minutes))}
                  >
                    {two(hour)}
                  </button>
                ))}
              </div>
              <p className="timebox__word" id={`${words}-minutes`}>
                {t('form.time.theMinutes')}
              </p>
              <div className="timebox__grid" role="group" aria-labelledby={`${words}-minutes`}>
                {MINUTES.map((minute) => (
                  <button
                    key={minute}
                    type="button"
                    className="timebox__one"
                    aria-pressed={minutes !== '' && Number(minutes) === minute}
                    onClick={() => {
                      put(outOfTwoBoxes(hours, two(minute)))

                      /* Minutes with no hour are not an hour yet, so the choice is not over. */
                      if (hours !== '') {
                        close()
                      }
                    }}
                  >
                    {two(minute)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="timebox__word" id={`${words}-offered`}>
                {t(`form.time.offered.${kind}`)}
              </p>
              <div className="timebox__grid timebox__grid--lengths" role="group" aria-labelledby={`${words}-offered`}>
                {OFFERED[kind].map((length) => (
                  <button
                    key={length}
                    type="button"
                    className="timebox__one"
                    aria-pressed={readLength(value) === length * 60}
                    onClick={() => {
                      put(writtenLength(length * 60))
                      close()
                    }}
                  >
                    {writtenLength(length * 60)}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="timebox__foot">
            {/* A race to a time limit lasts something, so nothing here takes its duration away. */}
            {kind !== 'duration' && (
              <button
                type="button"
                className="timebox__way"
                onClick={() => {
                  put('')
                  close()
                }}
              >
                {t(`form.time.none.${kind}`)}
              </button>
            )}
            <button type="button" className="timebox__way timebox__way--done" onClick={close}>
              {t('form.time.done')}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** What the figure before it is counted in. The names of the boxes say it to a reader who hears them. */
function Unit({ children }: { children: string }) {
  return (
    <span className="timebox__unit" aria-hidden="true">
      {children}
    </span>
  )
}
