import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { GOOGLE_CALENDAR_ADDRESS } from '../../app/routes'
import { useFilterParams } from '../../app/useFilterParams'
import { CopyField } from '../../components/CopyField'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { formatMoment } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { NotFound } from '../NotFound'
import {
  askForGoogle,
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
import { useActiveMemberScreen } from './memberScreen'
import { useHeldRead } from './useHeldRead'
import './Member.css'
import './GoogleCalendar.css'

/**
 * „BTL U GOOGLE KALENDARU”: the page a member adds the BTL calendar to his Google account from, all of it on a telephone
 * (owner, 26.12.2026, PDL „BTL kalendar na članovom Google nalogu”; „napravio sam sa mobilnog, zelim tu da sve zavrsim”).
 *
 * <p>Where the server cannot offer it the address is one the portal does not have.
 */
export function GoogleCalendar() {
  const who = useActiveMemberScreen()

  return who.memberNumber === null ? who.instead : <HisCalendar key={who.memberNumber} reader={who.memberNumber} />
}

function HisCalendar({ reader }: { reader: string }) {
  const { t } = useI18n()
  const heard = useHeldRead(readMyGoogleCalendar, reader, 'His Google calendar could not be read')
  const [params, setParams] = useFilterParams()
  const [returned] = useState(() => returnedWith(params.get('google')))

  /* Read once and taken out of the address, so that a page opened again or sent to a friend does not say it. */
  useEffect(() => {
    if (params.has('google')) {
      setParams({}, { replace: true })
    }
  }, [params, setParams])

  if (heard.status === 'ready' && !heard.data.available) {
    return <NotFound />
  }

  return (
    <div className="member">
      <h1>{t('googleCalendar.title')}</h1>
      <Resource state={heard} label={t('googleCalendar.title')}>
        {(found) => <Standing found={found} returned={returned} />}
      </Resource>
    </div>
  )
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
          <section className="member__panel" aria-labelledby="google-stands">
            <h2 className="profile__section" id="google-stands">
              {t('googleCalendar.stands')}
            </h2>
            {state === 'connecting' ? (
              <p className="member__note">{t('googleCalendar.firstWriting')}</p>
            ) : (
              lastWritten !== null && (
                <p className="member__note">{t('googleCalendar.lastWritten', { when: formatMoment(lastWritten) })}</p>
              )
            )}
            <p className="member__note">{t('googleCalendar.whereToLook')}</p>
            <p className="member__note">{t('googleCalendar.onAnIphone')}</p>
          </section>
          <div className="member__panel">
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
          </div>
          <div className="member__panel">
            {removeButton}
            {refusal('remove')}
          </div>
        </>
      ) : (
        <div className="member__panel">
          {broken ? (
            <p className="field__error">{t('googleCalendar.broken')}</p>
          ) : (
            <p className="member__note">{t('googleCalendar.intro')}</p>
          )}
          <WhatToSee value={wanted} busy={out !== null} onChange={setChosen} />
          {isInsideAnotherApp(navigator.userAgent) ? (
            <InAnotherBrowser />
          ) : (
            <>
              <p className="google__act">
                <button
                  type="button"
                  className="button button--primary google__add"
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
              <p className="member__note">{t('googleCalendar.permission')}</p>
              <p className="member__note">{t('googleCalendar.onAnIphone')}</p>
            </>
          )}
        </div>
      )}
      {broken && (
        <div className="member__panel">
          <p className="member__note">{t('googleCalendar.deleteItYourself')}</p>
          {removeButton}
          {refusal('remove')}
        </div>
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

/** The choice of the owner, „ceo BTL kalendar ili samo trke na koje ide”, each with what it brings. */
function WhatToSee({
  value,
  busy,
  onChange,
}: {
  value: WhatGoesIn
  busy: boolean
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
            aria-describedby={`${id}-${one}-note`}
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
            <p className="member__note" id={`${id}-${one}-note`}>
              {t(`googleCalendar.choiceNote.${one}`)}
            </p>
          </div>
        </div>
      ))}
    </fieldset>
  )
}

/** In place of the button, where Google would turn him away: the address of this page, to open where it works. */
function InAnotherBrowser() {
  const { locale, t } = useI18n()

  return (
    <>
      <p>{t('googleCalendar.elsewhere')}</p>
      <CopyField
        value={`${window.location.origin}/${locale}/${GOOGLE_CALENDAR_ADDRESS}`}
        copyButtonLabel={t('googleCalendar.copy')}
        copiedMessage={t('googleCalendar.copied')}
        failedMessage={t('googleCalendar.notCopied')}
      />
    </>
  )
}
