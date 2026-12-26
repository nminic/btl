import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { Segmented } from '../../components/Segmented'
import { Unreadable } from '../../components/Unreadable'
import type { Competitor } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import {
  canShareAPicture,
  PASSPORT_SHAPES,
  passportAddress,
  readPassport,
  savePassport,
  type PassportShape,
  type WhyNoPassport,
} from './passportPicture'

/** How far one shape of the picture has come. A read `after` a failure is the reader's second asking, during which the button
 *  that asked stays where it is, because it has the focus. */
type Stage =
  | { is: 'reading'; after: WhyNoPassport | null }
  | { is: 'ready'; file: File }
  | { is: 'none'; why: WhyNoPassport }

const NOT_YET: Stage = { is: 'reading', after: null }

/** The word of each shape and of each reason, out of the dictionary. */
const NETWORK = { feed: 'passport.feed', story: 'passport.story' } as const
const SAID = { busy: 'passport.busy', offline: 'passport.offline', failed: 'passport.failed' } as const

/**
 * WHAT A SHARING THAT DID NOT HAPPEN IS CALLED WHEN NOTHING WENT WRONG: the reader put the menu of his telephone away, or
 * pressed twice and the menu of the first press is still open.
 */
const NOTHING_WENT_WRONG = ['AbortError', 'InvalidStateError']

const wentWrong = (refused: unknown): boolean =>
  !NOTHING_WENT_WRONG.includes(String(Reflect.get(Object(refused), 'name')))

/**
 * THE WINDOW OF THE RUNNING PASSPORT: the picture, for which network, and the two things to do with it.
 *
 * <p>ONE „PODELI" AND NOT A BUTTON PER NETWORK (owner, 15.11.2026, 6: „meni ne treba dugme podeli za sve ove mreže"): it
 * opens the telephone's own menu, which knows the applications its reader has. It stands only where the browser says it can
 * hand on a file; „Sačuvaj sliku" always does.
 *
 * <p><b>THE FILE IS READ BEFORE THE PRESS</b>, because a browser opens that menu only while it is still answering the press:
 * a file fetched after it comes too late. So both buttons are told off until the file is there, and neither starts a read.
 *
 * <p><b>WHAT IS KEPT IS KEPT UNDER THE SHAPE IT WAS ASKED FOR</b>, so a picture that comes after the reader has chosen the
 * other shape can only ever be the file of its own. A shape once read is not read again while the window stands; opening the
 * window anew reads anew, since he may have run a race in between.
 */
export function PassportWindow({ competitor, onClose }: { competitor: Competitor; onClose: () => void }) {
  const { locale, t } = useI18n()
  const which = useId()
  const place = useRef<HTMLDivElement>(null)
  const number = competitor.memberNumber
  const name = `${t('passport.file', { number })}.jpg`

  const [shape, setShape] = useState<PassportShape>('feed')
  const [stages, setStages] = useState<Record<PassportShape, Stage>>({ feed: NOT_YET, story: NOT_YET })
  const [notShared, setNotShared] = useState(false)
  const [shares] = useState(() => canShareAPicture(name))

  const stage = stages[shape]
  const address = passportAddress(shape, locale)
  const file = stage.is === 'ready' ? stage.file : null
  const reading = stage.is === 'reading'

  /* THE FOCUS STARTS ON THE CHOSEN SHAPE, since the title it would have started on is not drawn. Given as the choice is put
     on the page, which is before the sheet looks for a place of its own and finds the focus already in it. */
  const startAtTheChosen = useCallback((which: HTMLDivElement | null) => {
    which?.querySelectorAll<HTMLElement>('[aria-pressed="true"]').forEach((chosen) => chosen.focus())
  }, [])

  const put = (of: PassportShape, now: Stage) => setStages((before) => ({ ...before, [of]: now }))

  useEffect(() => {
    if (!reading) {
      return
    }

    let left = false

    void readPassport(address, name).then((read) => {
      /* A read he has walked away from answers nobody: whoever chose the shape again asks again. */
      if (!left) {
        put(shape, 'file' in read ? { is: 'ready', file: read.file } : { is: 'none', why: read.why })
      }
    })

    return () => {
      left = true
    }
  }, [reading, shape, address, name])

  const failure = stage.is === 'none' ? stage.why : stage.is === 'reading' ? stage.after : null
  const told = file === null ? true : undefined

  return (
    <Prompt title={t('passport.title')} titleHidden choices={[]} decline={t('form.close')} onDecline={onClose} inTheCorner>
      <div className="passport__which" ref={startAtTheChosen}>
        <p className="passport__ask" id={which}>
          {t('passport.which')}
        </p>
        <Segmented
          options={PASSPORT_SHAPES.map((key) => ({ key, content: t(NETWORK[key]) }))}
          value={shape}
          onChange={(chosen) => {
            setNotShared(false)
            setShape(chosen)
          }}
          labelledBy={which}
        />
      </div>

      <div className="passport__picture" ref={place} tabIndex={-1}>
        {stage.is === 'ready' ? (
          <img
            key={shape}
            src={address}
            alt={t('passport.alt', { name: `${competitor.firstName} ${competitor.lastName}`, number })}
            onError={() => put(shape, { is: 'none', why: 'failed' })}
          />
        ) : failure === null ? (
          <div className="passport__making loader--inline" role="status">
            <span className="loader__ring" aria-hidden="true" />
            <span>{t('passport.making')}</span>
          </div>
        ) : (
          <Unreadable
            said={t(SAID[failure])}
            reading={reading}
            onRetry={() => put(shape, { is: 'reading', after: failure })}
            /* The button that asked again goes with the failure it stood by, and the focus would fall out of the window with
               it, where neither Escape nor Tab reaches the sheet. The place of the picture takes it. */
            onLeaveWithFocus={() => place.current?.focus()}
          />
        )}
      </div>

      <div className="passport__acts">
        {shares && (
          <button
            type="button"
            className="button"
            aria-disabled={told}
            onClick={() => {
              if (file === null) {
                return
              }

              setNotShared(false)
              navigator.share({ files: [file] }).catch((refused: unknown) => setNotShared(wentWrong(refused)))
            }}
          >
            {t('passport.share')}
          </button>
        )}
        <button
          type="button"
          className="button"
          aria-disabled={told}
          onClick={() => {
            if (file !== null) {
              savePassport(address, name)
            }
          }}
        >
          {t('passport.save')}
        </button>
        <p className="passport__said" role="status">
          {notShared && t('passport.notShared')}
        </p>
      </div>
    </Prompt>
  )
}
