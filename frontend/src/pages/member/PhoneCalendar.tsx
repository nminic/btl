import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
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
import { useMemberScreen } from './memberScreen'
import {
  asASubscription,
  calendarIn,
  CONTENTS,
  GOOGLE_CALENDAR,
  MY_CALENDAR,
  MY_CALENDARS_NEW_ADDRESS,
  WHEN_SETTING_UP_THE_CALENDAR,
  WHEN_THE_CALENDAR_IS_NOT_HIS,
  whatTheServerSaysOfMyCalendar,
  type Contents,
  type PhoneCalendar as Calendar,
} from './calendarInThePhone'
import { useHeldRead } from './useHeldRead'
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
          calendar?.active === true ? (
            <Standing found={calendar} />
          ) : (
            <WithoutTheFee said={t((calendar?.contents ?? null) === null ? 'phoneCalendar.withTheFee' : 'phoneCalendar.emptied')} />
          )
        }
      </Resource>
    </div>
  )
}

/** His fee does not stand: what that means for the calendar he has, or that it comes with the fee, and where he renews. */
function WithoutTheFee({ said }: { said: string }) {
  const { locale, t } = useI18n()

  return (
    <>
      <p className="member__note">{said}</p>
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

type Outcome = { of: Write; answer: Answer }

function Standing({ found }: { found: Calendar }) {
  const { t } = useI18n()
  const [calendar, setCalendar] = useState(found)
  const [wanted, setWanted] = useState<Contents>(CONTENTS[0])
  const [out, setOut] = useState<Write | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [asking, setAsking] = useState(false)
  /* Held beside the state, because two presses in one frame both read the state from before the first. */
  const waiting = useRef(false)
  const howToAdd = useRef<HTMLHeadingElement>(null)
  const { contents, address, canMakeAnAddress } = calendar
  const made = outcome?.of === 'make' && outcome.answer.got === 'done'

  /* The button he pressed is gone and the way to add the calendar is new on the page, so he is taken to it. */
  useEffect(() => {
    if (made) {
      howToAdd.current?.focus()
    }
  }, [made])

  async function write(of: Write, send: () => Promise<Answer>): Promise<void> {
    if (waiting.current) {
      return
    }

    waiting.current = true
    setOut(of)
    setOutcome(null)

    const answer = await send()
    const now = answer.got === 'done' ? calendarIn(answer.body) : null

    waiting.current = false
    setOut(null)
    setAsking(false)
    /* A yes with nothing in it that can be drawn is not a yes: what stands is not known, and is not said. */
    setOutcome({ of, answer: answer.got === 'done' && now === null ? { got: 'wrong', status: 200 } : answer })

    if (now !== null) {
      setCalendar(now)
    }
  }

  const choose = (one: Contents) => write('contents', () => askTheServer(MY_CALENDAR, { contents: one }, 'PUT'))

  if (contents === null) {
    return (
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
                void write('make', () => askTheServer(MY_CALENDAR, { contents: wanted }, 'PUT'))
              }}
            >
              {t('phoneCalendar.make')}
            </button>
          </p>
        ) : (
          <p className="member__note">{t('phoneCalendar.cannotBeMade')}</p>
        )}
        <Said out={out} outcome={outcome} of="make" />
      </>
    )
  }

  return (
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
        {address !== null && <HowToAdd key={address} address={address} heading={howToAdd} />}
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
                void write('address', () => askTheServer(MY_CALENDARS_NEW_ADDRESS, {}))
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
    </>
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
    <section className="member__panel" aria-labelledby="phone-contents">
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
  const mine = outcome?.of === of ? outcome.answer : null

  return (
    <>
      <p className="member__note phone__said" role="status">
        {out === of ? t('results.sending') : mine?.got === 'done' ? done : ''}
      </p>
      {mine !== null && mine.got !== 'done' && (
        <ServerSaid
          answer={mine}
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
function HowToAdd({ address, heading }: { address: string; heading: RefObject<HTMLHeadingElement | null> }) {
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
          <OnAnAndroid address={address} />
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

function OnAnAndroid({ address }: { address: string }) {
  const { t } = useI18n()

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
      <p className="member__note">{t('phoneCalendar.android.notSeen')}</p>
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
