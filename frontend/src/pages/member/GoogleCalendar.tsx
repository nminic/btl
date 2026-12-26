import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { SETTINGS_ADDRESS } from '../../app/routes'
import { useFilterParams } from '../../app/useFilterParams'
import { CopyField } from '../../components/CopyField'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { formatMoment } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { whatTheServerSaysOfGoogle } from '../../session/theServer'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import {
  askForGoogle,
  GOOGLE_CALENDAR_BOX,
  googleCalendarIn,
  isInsideAnotherApp,
  MY_GOOGLE_CALENDAR,
  readMyGoogleCalendar,
  returnedWith,
  WHAT_GOES_IN,
  WHEN_ADDING_TO_GOOGLE,
  WHEN_GOOGLE_IS_NOT_HIS,
  type GoogleCalendar as Calendar,
  type NotDone,
  type Returned,
  type WhatGoesIn,
} from './googleCalendarRead'
import { leaveForGoogle } from './leaveForGoogle'
import { useHeldRead } from './useHeldRead'
import './Member.css'
import './GoogleCalendar.css'

/**
 * „GOOGLE KALENDAR”: the box of the settings a member puts the BTL calendar on his Google account from, all of it on a
 * telephone (owner, 26.12.2026, PDL „BTL kalendar na članovom Google nalogu”; „napravio sam sa mobilnog, zelim tu da sve
 * zavrsim”; and that it stands in the settings and not on a page of its own, „dole desno Google kalendar”). Drawn for a
 * member whose fee stands (`Settings.tsx`).
 *
 * <p>Where the server cannot offer it, and until it has said that it can, there is no box and no room for one. A read that
 * failed is said in the box, with the button that asks again: a member who has the calendar would otherwise look for it.
 * On a server without the settings of Google there is nothing he could be looking for, and the session says which server
 * this is, so a box is not drawn there only to go when the next read is answered. Where a drawn box does go (the fee ended
 * a moment ago) with the keyboard in it, the keyboard is put on the page.
 *
 * @param settled whether the boxes above it on a telephone are drawn, so whoever is brought to it is not left under them
 */
export function GoogleCalendar({ reader, settled }: { reader: string; settled: boolean }) {
  const { t } = useI18n()
  const { hash } = useLocation()
  const heard = useHeldRead(readMyGoogleCalendar, reader, 'His Google calendar could not be read')
  /* Read once; the settings take it out of the address (`Settings.tsx`). */
  const [params] = useFilterParams()
  const [returned] = useState(() => returnedWith(params.get('google')))
  const box = useRef<HTMLElement | null>(null)
  const title = useId()
  const failed = heard.status === 'error'
  const [offered, setOffered] = useState(false)
  const drawn = failed ? offered : heard.status === 'ready' && heard.data.available
  /* From the calendar of the portal, or back from Google. */
  const broughtHere = returned !== null || hash === `#${GOOGLE_CALENDAR_BOX}`

  useEffect(() => {
    if (failed) {
      void whatTheServerSaysOfGoogle().then(setOffered)
    }
  }, [failed])

  /* The box as it stands and as it goes: called while it is still in the document, so the keyboard is not left on the
     body. */
  const held = useCallback((section: HTMLElement) => {
    box.current = section

    return () => {
      if (section.contains(document.activeElement)) {
        document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
      }
    }
  }, [])

  /* The box is drawn after the answer, so no browser can do this for the address: the keyboard and whoever listens are
     put in it, and what came of Google is then said there. */
  useEffect(() => {
    if (drawn && broughtHere) {
      box.current?.focus({ preventScroll: true })
    }
  }, [drawn, broughtHere])

  /* And the eye, once more when the boxes above it arrive and push it down (not every browser holds the place itself). */
  useEffect(() => {
    if (drawn && broughtHere) {
      box.current?.scrollIntoView?.({ block: 'start' })
    }
  }, [drawn, broughtHere, settled])

  return drawn ? (
    <section ref={held} id={GOOGLE_CALENDAR_BOX} className="member__panel google" aria-labelledby={title} tabIndex={-1}>
      <h2 className="profile__section" id={title}>
        {t('googleCalendar.title')}
      </h2>
      <Resource state={heard} inline label={t('googleCalendar.title')}>
        {(found) => <Standing found={found} returned={returned} />}
      </Resource>
    </section>
  ) : null
}

/** What is said after removing: a calendar that was broken may stay on his account. */
type Removed = 'removed' | 'removedHere'

/** Which of the three acts is out, or which one was answered last. */
type Act = 'start' | 'what' | 'remove'

const isConnected = ({ state }: Calendar) => state === 'on' || state === 'connecting'

/** How often the page asks again while the first writing is under way. */
const ASK_AGAIN_AFTER = 10_000

function Standing({ found, returned }: { found: Calendar; returned: Returned | null }) {
  const { locale, t } = useI18n()
  const [calendar, setCalendar] = useState(found)
  /* What he chose before adding it; until he chooses, what the server holds. */
  const [chosen, setChosen] = useState<WhatGoesIn | null>(null)
  const [news, setNews] = useState<Returned | Removed | null>(null)
  const [out, setOut] = useState<Act | null>(null)
  const [refused, setRefused] = useState<{ of: Act; answer: NotDone } | null>(null)
  const [saved, setSaved] = useState(false)
  const [asking, setAsking] = useState(false)
  /* Held beside the state, because two presses in one frame both read the state from before the first. */
  const waiting = useRef(false)
  /* How many acts have started, so a read that began before one is not drawn over what it answered. */
  const acts = useRef(0)
  const said = useRef<HTMLParagraphElement>(null)
  const { state, what, lastWritten } = calendar
  const connected = isConnected(calendar)
  const wanted = chosen ?? what
  const removed = news === 'removed' || news === 'removedHere'
  /* Whether his calendar can still be deleted there depends on what broke it, which the server does not say: so he is told
     what to do if it stays. */
  const broken = state === 'broken'

  /* Put into the line after the line is there, because a reader's program announces what is put into a live region and not
     a region that arrives with its words. */
  useEffect(() => {
    setNews(returned)
  }, [returned])

  /* The button he pressed is gone with the calendar, so he is taken to what became of it. */
  useEffect(() => {
    if (removed) {
      said.current?.focus()
    }
  }, [removed])

  /* Google opened and he came back with the Back button: the page is the one he left, still waiting. */
  useEffect(() => {
    function back(shown: PageTransitionEvent): void {
      if (shown.persisted) {
        waiting.current = false
        setOut(null)
      }
    }

    window.addEventListener('pageshow', back)

    return () => {
      window.removeEventListener('pageshow', back)
    }
  }, [])

  /* He looks into the calendar of his phone and comes back, or the first writing ends while he watches. A read that fails
     keeps what is drawn. */
  useEffect(() => {
    function look(): void {
      if (document.visibilityState !== 'visible' || waiting.current) {
        return
      }

      const before = acts.current

      void readMyGoogleCalendar().then((now) => {
        if (now?.available === true && acts.current === before) {
          setCalendar(now)
        }
      })
    }

    const again = state === 'connecting' ? setInterval(look, ASK_AGAIN_AFTER) : undefined
    document.addEventListener('visibilitychange', look)

    return () => {
      clearInterval(again)
      document.removeEventListener('visibilitychange', look)
    }
  }, [state])

  /** One act at a time, and what was said of the last one goes as the next one starts. */
  async function act(of: Act, send: () => Promise<NotDone | 'done' | 'leaving'>): Promise<void> {
    if (waiting.current) {
      return
    }

    waiting.current = true
    acts.current += 1
    setOut(of)
    setNews(null)
    setSaved(false)
    setRefused(null)

    const answer = await send()

    /* A page on its way to Google stays as it is until it is gone. */
    if (answer === 'leaving') {
      return
    }

    waiting.current = false
    setOut(null)
    setAsking(false)
    setRefused(answer === 'done' ? null : { of, answer })
  }

  const start = () =>
    act('start', async () => {
      const answer = await askForGoogle(wanted, locale)

      if ('address' in answer) {
        leaveForGoogle(answer.address)

        return 'leaving'
      }

      /* He may have added it in another window already, and then the server sends nobody to Google a second time. */
      return orWhatStands(answer, isConnected)
    })

  /**
   * After an answer that is not a yes the calendar is read again and drawn as it stands: the server may have done it and the
   * answer been lost, or he changed it in another window. It is said to have failed only where what he asked for is not so.
   */
  async function orWhatStands(answer: NotDone, holds: (now: Calendar) => boolean): Promise<NotDone | 'done'> {
    const now = answer.got === 'refused' ? null : await readMyGoogleCalendar()

    if (now?.available !== true) {
      return answer
    }

    setCalendar(now)

    return holds(now) ? 'done' : answer
  }

  const choose = (one: WhatGoesIn) =>
    act('what', async () => {
      const sent = await askTheServer(MY_GOOGLE_CALENDAR, { what: one }, 'PUT')
      const now = sent.got === 'done' ? googleCalendarIn(sent.body) : null

      if (now !== null) {
        setCalendar(now)
        setSaved(true)

        return 'done'
      }

      const stands = await orWhatStands(
        sent.got === 'done' ? { got: 'wrong', status: 200 } : sent,
        (read) => read.what === one,
      )

      setSaved(stands === 'done')

      return stands
    })

  const remove = () =>
    act('remove', async () => {
      const sent = await askTheServer(MY_GOOGLE_CALENDAR, {}, 'DELETE')
      const gone = sent.got === 'done' ? 'done' : await orWhatStands(sent, (read) => read.state === 'none')

      if (gone !== 'done') {
        return gone
      }

      setCalendar({ ...calendar, state: 'none', lastWritten: null })
      setNews(broken ? 'removedHere' : 'removed')

      return 'done'
    })

  /* What the address said is said only where the server says the same: the address can be typed by anybody. */
  const words = news !== null && (news === 'on') === connected ? t(`googleCalendar.news.${news}`) : ''

  const refusal = (of: Act): ReactNode =>
    refused?.of === of && (
      <ServerSaid answer={refused.answer} refusals={WHEN_ADDING_TO_GOOGLE} numbers={WHEN_GOOGLE_IS_NOT_HIS} />
    )

  const removeButton = (
    <p className="google__act">
      <button
        type="button"
        className="button button--secondary"
        aria-disabled={out === null ? undefined : true}
        onClick={() => {
          if (!waiting.current) {
            setAsking(true)
          }
        }}
      >
        {t('googleCalendar.remove')}
      </button>
    </p>
  )

  return (
    <>
      <p className="google__said" role="status" ref={said} tabIndex={-1}>
        {words}
      </p>
      {connected ? (
        <>
          <p className="google__stands">{t('googleCalendar.stands')}</p>
          {state === 'connecting' ? (
            <p className="member__note">{t('googleCalendar.firstWriting')}</p>
          ) : (
            lastWritten !== null && (
              <p className="member__note">{t('googleCalendar.lastWritten', { when: formatMoment(lastWritten) })}</p>
            )
          )}
          <WhatToSee
            value={what}
            busy={out !== null}
            onChange={(one) => {
              void choose(one)
            }}
          />
          <p className="member__note google__quiet" role="status">
            {out === 'what' ? t('results.sending') : saved ? t('googleCalendar.saved') : ''}
          </p>
          {refusal('what')}
          <p className="member__note">{t('googleCalendar.whereToLook')}</p>
          <p className="member__note">{t('googleCalendar.onAnIphone')}</p>
          {removeButton}
          {refusal('remove')}
        </>
      ) : (
        <>
          {broken ? (
            <p className="field__error">{t('googleCalendar.broken')}</p>
          ) : (
            <p className="member__note">{t('googleCalendar.intro')}</p>
          )}
          <WhatToSee value={wanted} busy={out !== null} explained onChange={setChosen} />
          {isInsideAnotherApp(navigator.userAgent) ? (
            <InAnotherBrowser />
          ) : (
            <>
              <p className="member__note">{t('googleCalendar.permission')}</p>
              <p className="member__note">{t('googleCalendar.onAnIphone')}</p>
              <p className="google__act">
                <button
                  type="button"
                  className="button button--primary"
                  aria-disabled={out === null ? undefined : true}
                  onClick={() => {
                    void start()
                  }}
                >
                  {t(broken ? 'googleCalendar.reconnect' : 'googleCalendar.add')}
                </button>
              </p>
              <p className="member__note google__quiet" role="status">
                {out === 'start' ? t('googleCalendar.opening') : ''}
              </p>
              {refusal('start')}
            </>
          )}
        </>
      )}
      {broken && (
        <>
          {removeButton}
          <p className="member__note">{t('googleCalendar.deleteItYourself')}</p>
          {refusal('remove')}
        </>
      )}
      {asking && (
        <Prompt
          title={t('googleCalendar.removeAsk')}
          choices={[
            {
              label: t('googleCalendar.removeYes'),
              onChoose: () => {
                void remove()
              },
            },
          ]}
          decline={t('googleCalendar.removeNo')}
          onDecline={() => {
            setAsking(false)
          }}
          working={out === null ? undefined : t('results.sending')}
        >
          <p>{t(broken ? 'googleCalendar.deleteItYourself' : 'googleCalendar.removeMeans')}</p>
        </Prompt>
      )}
    </>
  )
}

/** The choice of the owner, „ceo BTL kalendar ili samo trke na koje ide”, each with what it brings until he has it. */
function WhatToSee({
  value,
  busy,
  explained = false,
  onChange,
}: {
  value: WhatGoesIn
  busy: boolean
  explained?: boolean
  onChange: (one: WhatGoesIn) => void
}) {
  const { t } = useI18n()
  const id = useId()

  return (
    <fieldset className="field field--radio google__what">
      <legend className="field__label">{t('googleCalendar.what')}</legend>
      {WHAT_GOES_IN.map((one) => (
        <div key={one} className="field__confirm">
          <input
            className="field__control"
            type="radio"
            name={id}
            id={`${id}-${one}`}
            aria-describedby={explained ? `${id}-${one}-note` : undefined}
            aria-disabled={busy ? true : undefined}
            checked={value === one}
            onChange={() => {
              if (!busy) {
                onChange(one)
              }
            }}
          />
          <div className="google__choice">
            <label className="field__label" htmlFor={`${id}-${one}`}>
              {t(`googleCalendar.choice.${one}`)}
            </label>
            {explained && (
              <p className="member__note" id={`${id}-${one}-note`}>
                {t(`googleCalendar.choiceNote.${one}`)}
              </p>
            )}
          </div>
        </div>
      ))}
    </fieldset>
  )
}

/** In place of the button, where Google would turn him away: the address of this box, to open where it works. */
function InAnotherBrowser() {
  const { locale, t } = useI18n()

  return (
    <>
      <p>{t('googleCalendar.elsewhere')}</p>
      <CopyField
        value={`${window.location.origin}/${locale}/${SETTINGS_ADDRESS}#${GOOGLE_CALENDAR_BOX}`}
        copyButtonLabel={t('googleCalendar.copy')}
        copiedMessage={t('googleCalendar.copied')}
        failedMessage={t('googleCalendar.notCopied')}
      />
    </>
  )
}
