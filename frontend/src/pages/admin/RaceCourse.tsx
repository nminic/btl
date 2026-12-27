import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { dropTheCourses } from '../../data/client'
import { POINT_KINDS, pointKind, type PointKind } from '../../data/courses'
import { AskedLabel } from '../../forms/AskedLabel'
import { heldControl } from '../../forms/held'
import { formatDistance, formatElevation, formatNumber } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { DeleteSheet } from './DeleteSheet'
import {
  raceCourseIn,
  readTheCourseOf,
  theCourseOf,
  TOO_BIG_TO_ARRIVE,
  WHEN_SENDING_A_COURSE,
  type AdminPoint,
  type RaceCourseRead,
} from './courseOfARace'
import './RaceCourse.css'

/** What the picker offers. What decides is the route, which reads the file itself. */
const THE_FILES_OFFERED = '.gpx,application/gpx+xml'

type Known = RaceCourseRead | null | 'unread' | 'reading'

type Done = 'saved' | 'removed' | 'kinds'

type How = 'POST' | 'PUT' | 'DELETE'

/**
 * THE COURSE OF ONE RACE, UNDER ITS FIELDS, SENT AND TAKEN DOWN AT ONCE (owner, 27.12.2026, PDL „Staze trka sa kartom i
 * visinskim profilom dolaze na stranu događaja"; the shape of the logo of a sponsor, `SponsorLogo.tsx`).
 *
 * <p>It is a write of its own and not a part of what the button under the form saves, because it is held under the number
 * of the race: a race that is not saved has none, and says when it will take a course. What the file measures is shown
 * beside what was entered and changes nothing („mere i bodovi se nikad ne čitaju iz staze"), so a difference is said and
 * refuses nothing.
 */
export function RaceCourse({ raceId, which, locked }: { raceId: string; which: string; locked: boolean }) {
  const { t } = useI18n()
  /* A race made in this window is given its number in the middle of the save that makes it. It takes a file once the window is
     opened again and not before: the window closes with that save, and where another race was refused the table keeps the
     controls it had, so nothing moves under the hand that is correcting it. */
  const [saved] = useState(raceId)

  return (
    <div className="race-course" role="group" aria-label={t('raceCourse.of', { race: which })}>
      <p className="race-course__title">{t('raceCourse.title')}</p>
      {saved === '' ? (
        <p className="race-course__note">{t('raceCourse.whenSaved')}</p>
      ) : (
        <OfASavedRace key={saved} raceId={saved} which={which} locked={locked} />
      )}
    </div>
  )
}

function OfASavedRace({ raceId, which, locked }: { raceId: string; which: string; locked: boolean }) {
  const { t } = useI18n()
  const [known, setKnown] = useState<Known>('reading')
  const [sending, setSending] = useState<How | null>(null)
  const [answer, setAnswer] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  /* How many files were sent from here: the field is drawn afresh after each, since it cannot be emptied by a value. */
  const [sent, setSent] = useState(0)
  /* The write that is out, read in the handler: the state is true only after the render the press causes. */
  const outstanding = useRef(false)
  const sentence = useRef<HTMLParagraphElement>(null)

  const asked = known === 'reading'

  useEffect(() => {
    if (!asked) {
      return
    }

    let here = true

    void readTheCourseOf(raceId).then((read) => {
      if (here) {
        setKnown(read)
      }
    })

    return () => {
      here = false
    }
  }, [raceId, asked])

  useEffect(() => {
    if (done === 'saved' || done === 'removed') {
      sentence.current?.focus()
    }
  }, [done])

  /** One write, and what stands after it; false where it was refused, which is said. */
  async function write(said: object, how: How, then: Done): Promise<boolean> {
    outstanding.current = true
    setSending(how)
    setAnswer(null)
    setDone(null)

    const answered = await askTheServer(theCourseOf(raceId), said, how)

    outstanding.current = false
    setSending(null)

    if (answered.got !== 'done') {
      setAnswer(answered)

      return false
    }

    dropTheCourses()
    /* An answer that is not a course is read again rather than believed. */
    setKnown(how === 'DELETE' ? null : (raceCourseIn(answered.body) ?? 'reading'))
    setDone(then)

    return true
  }

  function send(file: File | undefined): void {
    if (file === undefined || locked || outstanding.current) {
      return
    }

    const body = new FormData()

    body.append('file', file)
    void write(body, 'POST', 'saved').then(() => setSent((many) => many + 1))
  }

  if (known === 'reading') {
    return <p className="race-course__note">{t('raceCourse.reading')}</p>
  }

  if (known === 'unread') {
    return (
      <p className="race-course__note">
        {t('raceCourse.unread')}{' '}
        <button type="button" className="button button--secondary" onClick={() => setKnown('reading')}>
          {t('data.retry')}
        </button>
      </p>
    )
  }

  const held = locked || sending !== null
  const id = `race-course-${raceId}`

  return (
    <>
      {known === null ? (
        <p className="race-course__note">{t('raceCourse.none')}</p>
      ) : (
        <WhatTheFileSays
          course={known}
          remove={
            /* Told off while anything but the deletion itself is out: the sheet stands until the answer to that is in. */
            held && sending !== 'DELETE' ? (
              <ActionButton symbol={SYMBOL.cross} word={t('raceCourse.remove')} className="button button--secondary entity-delete" aria-disabled />
            ) : (
              <DeleteSheet
                name={which}
                opener={t('raceCourse.remove')}
                asks={t('raceCourse.removeAsks', { race: which })}
                look="button button--secondary"
                onDelete={() => write({}, 'DELETE', 'removed')}
              >
                <p>{t('raceCourse.removeMeans')}</p>
              </DeleteSheet>
            )
          }
        />
      )}

      <div className="field">
        <AskedLabel id={id} asked={false} unmarked>
          {t(known === null ? 'raceCourse.choose' : 'raceCourse.replace')}
        </AskedLabel>
        <input
          id={id}
          key={sent}
          type="file"
          className={heldControl(held)}
          accept={THE_FILES_OFFERED}
          aria-disabled={held ? true : undefined}
          readOnly={held}
          aria-describedby={`${id}-at-once`}
          onClick={(event) => {
            if (held) {
              event.preventDefault()
            }
          }}
          onChange={(event) => send(event.target.files?.[0])}
        />
      </div>
      <p className="race-course__note" id={`${id}-at-once`}>
        {t('raceCourse.atOnce')}
      </p>

      {sending !== null && (
        <p className="race-course__note" role="status">
          {t('raceCourse.sending')}
        </p>
      )}
      {done !== null && (
        <p className="race-course__note" ref={sentence} tabIndex={-1} role="status">
          {t(`raceCourse.done.${done}`)}
        </p>
      )}
      {answer !== null && <ServerSaid answer={answer} refusals={WHEN_SENDING_A_COURSE} numbers={TOO_BIG_TO_ARRIVE} />}

      {known !== null && known.points.length > 0 && (
        <KindsOfThePoints
          key={known.points.map((one) => one.id).join()}
          raceId={raceId}
          points={known.points}
          held={held}
          onSave={(points) => {
            if (!locked && !outstanding.current) {
              void write({ points: points.map(({ id: point, kind }) => ({ id: point, kind })) }, 'PUT', 'kinds')
            }
          }}
        />
      )}
    </>
  )
}

/** The name of the file with the cross that deletes it, beside it and not beside the box that takes another, since the race
 *  under it has a cross of its own; and its measures beside those entered. */
function WhatTheFileSays({ course, remove }: { course: RaceCourseRead; remove: ReactNode }) {
  const { locale, t } = useI18n()
  const { measured, entered, warnings } = course

  const line = (what: 'length' | 'ascent', inTheFile: string | null, asEntered: string | null, differs: boolean): ReactNode =>
    inTheFile !== null && (
      <li key={what} className={differs ? 'race-course__differs' : undefined}>
        {asEntered === null
          ? t(`raceCourse.${what}.alone`, { file: inTheFile })
          : t(`raceCourse.${what}.${differs ? 'differs' : 'agrees'}`, { file: inTheFile, entered: asEntered })}
      </li>
    )
  const far = (km: number | null) => (km === null ? null : formatDistance(km, locale, 1))
  /* Both, since the warning is over both (`CourseWriteApi`): one of them alone would say that the same number differs. */
  const high = ({ ascentM, descentM }: RaceCourseRead['measured']) =>
    ascentM === null || descentM === null
      ? null
      : t('raceCourse.upAndDown', { up: formatElevation(ascentM, locale), down: formatElevation(descentM, locale) })

  return (
    <>
      <div className="race-course__name">
        <p>
          <b>{course.fileName}</b>{' '}
          <small>{formatNumber(Math.max(1, Math.round(course.fileBytes / 1024)), locale)} KB</small>
        </p>
        {remove}
      </div>
      <ul className="race-course__says">
        {line('length', far(measured.km), far(entered.km), warnings.includes('theLengthDiffers'))}
        {line('ascent', high(measured), high(entered), warnings.includes('theAscentDiffers'))}
        {warnings.includes('theCourseHasNoHeights') && <li className="race-course__differs">{t('raceCourse.noHeights')}</li>}
        <li>{t(`raceCourse.map.${course.mapState}`)}</li>
      </ul>
      {warnings.some((one) => one !== 'theCourseHasNoHeights') && <p className="race-course__note">{t('raceCourse.nothingChanges')}</p>}
    </>
  )
}

/** What each point of the course is: proposed by the server out of the words of the file, settled here. */
function KindsOfThePoints({
  raceId,
  points,
  held,
  onSave,
}: {
  raceId: string
  points: readonly AdminPoint[]
  held: boolean
  onSave: (points: readonly AdminPoint[]) => void
}) {
  const { locale, t } = useI18n()
  const [chosen, setChosen] = useState<ReadonlyMap<number, PointKind>>(new Map())
  const now = points.map((one) => ({ ...one, kind: chosen.get(one.id) ?? one.kind }))
  const changed = now.some((one, at) => one.kind !== points[at]?.kind)

  return (
    <div className="race-course__points">
      <p className="race-course__note">{t('raceCourse.look')}</p>
      <ol>
        {now.map((point) => {
          const id = `race-course-${raceId}-point-${String(point.id)}`

          return (
            <li key={point.id}>
              <label htmlFor={id}>
                {point.name} <small>{formatDistance(point.km, locale, 1)}</small>
              </label>
              <select
                id={id}
                className={heldControl(held)}
                aria-disabled={held ? true : undefined}
                value={point.kind}
                onChange={(event) => {
                  if (!held) {
                    setChosen(new Map(chosen).set(point.id, pointKind(event.target.value)))
                  }
                }}
              >
                {POINT_KINDS.map((one) => (
                  <option key={one} value={one}>
                    {t(`raceCourse.kind.${one}`)}
                  </option>
                ))}
              </select>
            </li>
          )
        })}
      </ol>
      <p>
        <button
          type="button"
          className="button button--secondary"
          aria-disabled={!changed || held}
          onClick={() => {
            if (changed) {
              onSave(now)
            }
          }}
        >
          {t('raceCourse.saveKinds')}
        </button>
      </p>
    </div>
  )
}
