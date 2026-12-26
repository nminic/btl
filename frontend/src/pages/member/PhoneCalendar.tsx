import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Link } from 'react-router'
import { MEMBERSHIP_ADDRESS } from '../../app/routes'
import { CopyField } from '../../components/CopyField'
import { Prompt } from '../../components/Prompt'
import { Resource } from '../../components/Resource'
import { Segmented } from '../../components/Segmented'
import { Sentence } from '../../i18n/Sentence'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { NewTabToSignIn } from '../account/SignedOutWhileSaving'
import { useMemberScreen } from './memberScreen'
import {
  asASubscription,
  CALENDAR_NAMES,
  calendarIn,
  CONTENTS,
  GOOGLE_CALENDAR,
  MY_CALENDAR,
  MY_CALENDARS_NEW_ADDRESS,
  readMyCalendar,
  WHEN_SETTING_UP_THE_CALENDAR,
  WHEN_THE_CALENDAR_IS_NOT_HIS,
  whatTheServerSaysOfMyCalendar,
  type Contents,
  type PhoneCalendar as Calendar,
} from './calendarInThePhone'
import { useHeldRead } from './useHeldRead'
import { useMyMailLanguage } from './useMyMailLanguage'
import './Member.css'
import './PhoneCalendar.css'

/**
 * „KALENDAR U TELEFONU": the page a member subscribes the calendar of his phone from (owner, 25.12.2026, PDL „kalendar u
 * telefonu": „Dugme na strani Kalendar i posebna strana"; the drawing is `kalendar-telefon-v1.html`).
 *
 * <p><b>Whether the calendar is his is the server's to say</b>, and not the session's: a member whose fee has lapsed is
 * answered with his calendar if he has one, and is told it is empty, and otherwise 404, and is told it comes with the
 * fee. Who he is at all is the session's, as on every page of a member (`useMemberScreen`).
 */
export function PhoneCalendar() {
  const who = useMemberScreen()

  return who.memberNumber === null ? who.instead : <HisCalendar key={who.memberNumber} reader={who.memberNumber} />
}

function HisCalendar({ reader }: { reader: string }) {
  const { t } = useI18n()
  const heard = useHeldRead(whatTheServerSaysOfMyCalendar, reader, 'His calendar could not be read')

  return (
    <div className="member">
      {/* Outside the Resource, so the page says what it is while it waits and when the read fails, as the calendar does. */}
      <h1>{t('phoneCalendar.title')}</h1>
      <Resource state={heard} label={t('phoneCalendar.title')}>
        {({ calendar }) =>
          <Standing found={calendar} reader={reader} />
        }
      </Resource>
    </div>
  )
}

/** His fee does not stand: what that means for the calendar he has, or that it comes with the fee, and where he renews. */
function WithoutTheFee({ said, saidAt }: { said: string; saidAt: RefObject<HTMLParagraphElement | null> }) {
  const { locale, t } = useI18n()

  return (
    <>
      <p className="member__note" ref={saidAt} tabIndex={-1}>
        {said}
      </p>
      <p className="phone__act">
        <Link className="button button--primary" to={`/${locale}/${MEMBERSHIP_ADDRESS}`}>
          {t('nav.membership')}
        </Link>
      </p>
    </>
  )
}

/** Which of the three writes is out, or which one was answered last. */
type Write = 'make' | 'contents' | 'address'

/** What a write came to: it holds, the server did nothing (asked and read back), or the server's own refusal. */
type Outcome =
  | { of: Write; said: 'done' | 'notDone'; checked: boolean }
  | { of: Write; said: 'refused'; answer: Exclude<Answer, { got: 'done' }> }

/** A write whose answer says nothing about what stands: what it was to change, told by reading the calendar back. */
type Doubt = { of: Write; holds: (read: Calendar | null) => boolean; signedOut: boolean }

/**
 * Whether an answer leaves open what the server did with the write: none came, it came cut, or it is a failure of the
 * server after which the row may or may not have been written. A refusal and a 401, 403 or 404 wrote nothing.
 */
function saysNothingAboutTheWrite(answer: Exclude<Answer, { got: 'done' }>): boolean {
  return answer.got === 'nothing' || (answer.got === 'wrong' && (answer.status === 200 || answer.status >= 500))
}

function Standing({ found, reader }: { found: Calendar | null; reader: string }) {
  const { t } = useI18n()
  const [calendar, setCalendar] = useState(found)
  const [wanted, setWanted] = useState<Contents>(CONTENTS[0])
  const [out, setOut] = useState<Write | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [doubt, setDoubt] = useState<Doubt | null>(null)
  const [asking, setAsking] = useState(false)
  /* Held beside the state, because two presses in one frame both read the state from before the first. */
  const waiting = useRef(false)
  /* How many writes have started, so a read that began before one is not drawn over what it answered. */
  const writes = useRef(0)
  const howToAdd = useRef<HTMLHeadingElement>(null)
  const check = useRef<HTMLButtonElement>(null)
  const announcer = useRef<HTMLParagraphElement>(null)
  const lapsed = useRef<HTMLParagraphElement>(null)
  const sentence = useId()
  const made = outcome?.of === 'make' && outcome.said === 'done'
  const unknown = doubt !== null
  /* What a check came to, on the button or on the return to the tab: the line that says it stands before the words. */
  const checked = outcome !== null && outcome.said !== 'refused' && outcome.checked ? outcome : null
  const stands = calendar?.active === true

  /* The button he pressed is gone and the way to add the calendar is new on the page, so he is taken to it. */
  useEffect(() => {
    if (made) {
      howToAdd.current?.focus()
    }
  }, [made])

  /* The same for the button that asks again, when it is what is left of what he pressed. */
  useEffect(() => {
    if (unknown) {
      check.current?.focus()
    }
  }, [unknown])

  /* And when a check ends, its button is gone: to the way to add the calendar it made, else to what the check says. */
  useEffect(() => {
    if (checked !== null) {
      const made = checked.of === 'make' && checked.said === 'done' ? howToAdd.current : null
      const to = stands ? (made ?? announcer.current) : lapsed.current
      to?.focus()
    }
  }, [checked, stands])

  /* Another tab of his may have made a new address or changed the choice, so coming back to this one reads it again.
     Where the page does not know what holds, coming back is the check. A read that fails keeps what is drawn. */
  useEffect(() => {
    function look(): void {
      if (document.visibilityState !== 'visible' || waiting.current) {
        return
      }

      if (doubt !== null) {
        checkAgain(doubt)
        return
      }

      const before = writes.current

      void readMyCalendar().then((heard) => {
        if (heard !== null && heard !== 'signedOut' && writes.current === before) {
          /* What was said of the last write is not said over another state. */
          if (JSON.stringify(heard.calendar) !== JSON.stringify(calendar)) {
            setOutcome(null)
          }

          setCalendar(heard.calendar)
        }
      })
    }

    /* Taken up again after every drawing, so that it sees what is drawn now. */
    document.addEventListener('visibilitychange', look)

    return () => {
      document.removeEventListener('visibilitychange', look)
    }
  })

  /** Reads the calendar back after an answer that said nothing, and only then says what holds. */
  async function readBack(of: Write, holds: Doubt['holds'], checked: boolean): Promise<void> {
    const heard = await readMyCalendar()

    waiting.current = false
    setOut(null)
    setAsking(false)

    if (heard === null || heard === 'signedOut') {
      setDoubt({ of, holds, signedOut: heard === 'signedOut' })
      return
    }

    setDoubt(null)
    setCalendar(heard.calendar)
    setOutcome({ of, said: holds(heard.calendar) ? 'done' : 'notDone', checked })
  }

  async function write(of: Write, send: () => Promise<Answer>, holds: Doubt['holds']): Promise<void> {
    if (waiting.current) {
      return
    }

    waiting.current = true
    writes.current += 1
    setOut(of)
    setOutcome(null)

    const sent = await send()
    const now = sent.got === 'done' ? calendarIn(sent.body) : null

    if (now !== null) {
      setCalendar(now)
      setOutcome({ of, said: 'done', checked: false })
    } else {
      /* A yes with nothing in it that can be drawn is not a yes: what stands is not known. */
      const answer: Exclude<Answer, { got: 'done' }> = sent.got === 'done' ? { got: 'wrong', status: 200 } : sent

      if (saysNothingAboutTheWrite(answer)) {
        await readBack(of, holds, false)
        return
      }

      setOutcome({ of, said: 'refused', answer })
    }

    waiting.current = false
    setOut(null)
    setAsking(false)
  }

  function checkAgain({ of, holds }: Doubt): void {
    if (waiting.current) {
      return
    }

    waiting.current = true
    setOut(of)
    void readBack(of, holds, true)
  }

  /* Present in every state of the page, so that what a check comes to is put into a line already there. */
  const announced = (words: string) => (
    <p
      ref={announcer}
      tabIndex={-1}
      className={`phone__said ${checked?.said === 'notDone' ? 'field__error' : 'member__note'}`}
      role="status"
    >
      {words}
    </p>
  )
  const inPage = (words: string, body: ReactNode) => (
    <>
      {announced(words)}
      {body}
    </>
  )

  if (doubt !== null) {
    return inPage(
      '',
      <>
        <Intro />
        {doubt.signedOut ? (
          <>
            <p id={sentence} className="field__error" role="alert">
              {t('signIn.needed')}
            </p>
            <NewTabToSignIn describedBy={sentence} />
          </>
        ) : (
          <p className="field__error" role="alert">
            {t('pageOutcome.unknown')}
          </p>
        )}
        <p className="phone__act">
          <button
            ref={check}
            type="button"
            className="button button--secondary"
            aria-disabled={out === null ? undefined : true}
            onClick={() => {
              checkAgain(doubt)
            }}
          >
            {t('pageOutcome.check')}
          </button>
        </p>
        {/* Under the button, so that the button stays where it was pressed. */}
        <p className="member__note phone__said" role="status">
          {out === null ? '' : t('data.loading')}
        </p>
      </>,
    )
  }

  const words =
    checked === null
      ? ''
      : checked.said === 'notDone'
        ? t('pageOutcome.notDone')
        : checked.of === 'address'
          ? t('phoneCalendar.newAddressMade')
          : checked.of === 'contents'
            ? t('account.saved')
            : ''

  if (calendar?.active !== true) {
    return inPage(
      words,
      <WithoutTheFee
        said={t((calendar?.contents ?? null) === null ? 'phoneCalendar.withTheFee' : 'phoneCalendar.emptied')}
        saidAt={lapsed}
      />,
    )
  }

  const { contents, address, canMakeAnAddress } = calendar
  const make = (one: Contents) =>
    write(
      'make',
      () => askTheServer(MY_CALENDAR, { contents: one }, 'PUT'),
      (read) => (read?.contents ?? null) !== null,
    )
  const choose = (one: Contents) =>
    write(
      'contents',
      () => askTheServer(MY_CALENDAR, { contents: one }, 'PUT'),
      (read) => read?.contents === one,
    )
  const newAddress = () =>
    write(
      'address',
      () => askTheServer(MY_CALENDARS_NEW_ADDRESS, {}),
      (read) => read !== null && read.address !== null && read.address !== address,
    )

  if (contents === null) {
    return inPage(
      words,
      <>
        <Intro />
        <WhatGoesIn value={wanted} onChange={setWanted} />
        {canMakeAnAddress ? (
          <p className="phone__act">
            <button
              type="button"
              className="button button--primary"
              aria-disabled={out === null ? undefined : true}
              onClick={() => {
                void make(wanted)
              }}
            >
              {t('phoneCalendar.make')}
            </button>
          </p>
        ) : (
          <p className="member__note">{t('phoneCalendar.cannotBeMade')}</p>
        )}
        <Said out={out} outcome={outcome} of="make" />
      </>,
    )
  }

  return inPage(
    words,
    <>
      <Intro />
      <div className="member__pair phone__pair">
        <WhatGoesIn
          value={contents}
          onChange={(one) => {
            void choose(one)
          }}
        >
          <Said out={out} outcome={outcome} of="contents" done={t('account.saved')} />
        </WhatGoesIn>
        {address !== null && <HowToAdd key={address} address={address} heading={howToAdd} reader={reader} />}
        <section className="member__panel" aria-labelledby="phone-address">
          <h2 className="profile__section" id="phone-address">
            {t('phoneCalendar.address')}
          </h2>
          {address === null ? (
            <p className="member__note">
              {t(canMakeAnAddress ? 'phoneCalendar.notShown' : 'phoneCalendar.notShownNow')}
            </p>
          ) : (
            <p className="member__note">{t('phoneCalendar.addressNote')}</p>
          )}
          {canMakeAnAddress && (
            <p className="phone__act">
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
                {t('phoneCalendar.newAddress')}
              </button>
            </p>
          )}
          <Said out={out} outcome={outcome} of="address" done={t('phoneCalendar.newAddressMade')} />
        </section>
      </div>
      {asking && (
        <Prompt
          title={t('phoneCalendar.newAddressAsk')}
          choices={[
            {
              label: t('phoneCalendar.newAddressYes'),
              onChoose: () => {
                void newAddress()
              },
            },
          ]}
          decline={t('phoneCalendar.newAddressNo')}
          onDecline={() => {
            setAsking(false)
          }}
          working={out === null ? undefined : t('results.sending')}
        >
          <p>{t('phoneCalendar.newAddressStops')}</p>
        </Prompt>
      )}
    </>,
  )
}

/** What this is, how soon it moves and what it does not replace. */
function Intro() {
  const { t } = useI18n()

  return (
    <>
      <p className="member__note">{t('phoneCalendar.intro')}</p>
      <p className="member__note">{t('phoneCalendar.noApp')}</p>
    </>
  )
}

/** The choice, and the sentence of the one that is chosen. */
function WhatGoesIn({
  value,
  onChange,
  children,
}: {
  value: Contents
  onChange: (one: Contents) => void
  children?: ReactNode
}) {
  const { t } = useI18n()

  return (
    <section className="member__panel phone__contents" aria-labelledby="phone-contents">
      <h2 className="profile__section" id="phone-contents">
        {t('phoneCalendar.contents')}
      </h2>
      <Segmented
        fit
        label={t('phoneCalendar.contentsChoice')}
        options={CONTENTS.map((key) => ({ key, content: t(`phoneCalendar.choice.${key}`) }))}
        value={value}
        onChange={onChange}
      />
      <p className="member__note">{t(`phoneCalendar.choiceNote.${value}`)}</p>
      {children}
    </section>
  )
}

/**
 * What one write came to, beside what was pressed. The line is there before it has anything to say, because a reader's
 * program announces what is put into a live region and not a region that arrives with its words.
 */
function Said({ out, outcome, of, done }: { out: Write | null; outcome: Outcome | null; of: Write; done?: string }) {
  const { t } = useI18n()
  /* What a check came to is said by the line of the page and not here. */
  const mine = outcome?.of === of && !(outcome.said !== 'refused' && outcome.checked) ? outcome : null

  return (
    <>
      <p className="member__note phone__said" role="status">
        {out === of ? t('results.sending') : mine?.said === 'done' ? done : ''}
      </p>
      {mine?.said === 'notDone' && (
        <p className="field__error" role="alert">
          {t('pageOutcome.notDone')}
        </p>
      )}
      {mine?.said === 'refused' && (
        <ServerSaid
          answer={mine.answer}
          refusals={WHEN_SETTING_UP_THE_CALENDAR}
          numbers={WHEN_THE_CALENDAR_IS_NOT_HIS}
        />
      )}
    </>
  )
}

const DEVICES = ['iphone', 'android', 'computer'] as const

type Device = (typeof DEVICES)[number]

/** The way to add it, one device at a time, because what each of them asks is another thing. */
function HowToAdd({
  address,
  heading,
  reader,
}: {
  address: string
  heading: RefObject<HTMLHeadingElement | null>
  reader: string
}) {
  const { t } = useI18n()
  const [device, setDevice] = useState<Device>(DEVICES[0])

  return (
    <section className="member__panel phone__how-panel" aria-labelledby="phone-how">
      <h2 className="profile__section" id="phone-how" tabIndex={-1} ref={heading}>
        {t('phoneCalendar.add')}
      </h2>
      <Segmented
        fit
        label={t('phoneCalendar.device')}
        options={DEVICES.map((key) => ({ key, content: t(`phoneCalendar.devices.${key}`) }))}
        value={device}
        onChange={setDevice}
      />
      <div className="phone__how">
        {device === 'iphone' ? (
          <OnAnIPhone address={address} />
        ) : device === 'android' ? (
          <OnAnAndroid address={address} reader={reader} />
        ) : (
          <OnAComputer address={address} />
        )}
      </div>
    </section>
  )
}

function TheAddress({ address }: { address: string }) {
  const { t } = useI18n()

  return (
    <CopyField
      value={address}
      copyButtonLabel={t('phoneCalendar.copy')}
      copiedMessage={t('phoneCalendar.copied')}
      failedMessage={t('phoneCalendar.notCopied')}
    />
  )
}

/** Google's own page for it, in a tab of its own, so the address he is to paste stays on this one. */
function GoogleCalendar({ asAButton = false }: { asAButton?: boolean }) {
  const { t } = useI18n()

  return (
    <a
      className={asAButton ? 'button button--primary' : undefined}
      href={GOOGLE_CALENDAR}
      target="_blank"
      rel="noreferrer noopener"
    >
      {t('phoneCalendar.openGoogle')}
    </a>
  )
}

function OnAnIPhone({ address }: { address: string }) {
  const { t } = useI18n()

  return (
    <>
      <p>{t('phoneCalendar.iphone.open')}</p>
      <p>
        <a className="button button--primary" href={asASubscription(address)}>
          {t('phoneCalendar.iphone.add')}
        </a>
      </p>
      <ol className="phone__steps">
        <li>{t('phoneCalendar.iphone.confirm')}</li>
        <li>{t('phoneCalendar.iphone.account')}</li>
      </ol>
      <details className="phone__more">
        <summary>{t('phoneCalendar.iphone.notOpening')}</summary>
        <p>{t('phoneCalendar.iphone.byHand')}</p>
        <TheAddress address={address} />
      </details>
    </>
  )
}

function OnAnAndroid({ address, reader }: { address: string; reader: string }) {
  const { locale, t } = useI18n()
  /* The phone lists the calendar under the name of the language of his mail, not of this page. While that is not heard,
     the language of the page stands in. */
  const mail = useMyMailLanguage(reader)

  return (
    <>
      <p>{t('phoneCalendar.android.why')}</p>
      <ol className="phone__steps">
        <li>{t('phoneCalendar.android.copy')}</li>
        <li>{t('phoneCalendar.android.open')}</li>
        <li>{t('phoneCalendar.android.paste')}</li>
      </ol>
      <TheAddress address={address} />
      <p>
        <GoogleCalendar asAButton />
      </p>
      <p className="member__note">
        {t('phoneCalendar.android.notSeen', {
          name: CALENDAR_NAMES[mail.status === 'ready' ? mail.data : locale],
        })}
      </p>
    </>
  )
}

function OnAComputer({ address }: { address: string }) {
  const { t } = useI18n()

  return (
    <>
      <p>{t('phoneCalendar.computer.copy')}</p>
      <TheAddress address={address} />
      <dl className="phone__where">
        <dt>{t('phoneCalendar.computer.google')}</dt>
        <dd>
          <Sentence text={t('phoneCalendar.computer.googleHow')} slot="open">
            <GoogleCalendar />
          </Sentence>
        </dd>
        <dt>{t('phoneCalendar.computer.mac')}</dt>
        <dd>{t('phoneCalendar.computer.macHow')}</dd>
        <dt>{t('phoneCalendar.computer.outlook')}</dt>
        <dd>{t('phoneCalendar.computer.outlookHow')}</dd>
      </dl>
    </>
  )
}
