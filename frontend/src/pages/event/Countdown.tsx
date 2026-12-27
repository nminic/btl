import { useI18n } from '../../i18n/useI18n'
import './Countdown.css'

const A_DAY = 24 * 60 * 60

/**
 * HOW LONG THERE IS TO THE START, „272 d 14:30:32" over „do starta" (owner, 27.12.2026, the approved draft: „Vrhunsko ti je
 * odbrojavanje, prihvatam"). In the last day there are no days, only the clock.
 *
 * **Nothing in it moves but the figures** (owner, the same day: „pozicija dana i tački u vremenu ne sme da mrda levo
 * desno"): every figure stands in a place of its own, and all the places are of one width whatever the letters of the
 * machine are (`Countdown.css`; measured in `geometry/countdown.geometry.ts`).
 *
 * **Whoever hears the page is told one sentence and no seconds**: how many days there are, or that it is today. It changes
 * once a day, and it is nowhere announced.
 *
 * WCAG 2.2.2 asks for a way to stop what changes by itself beside other content, unless the change is essential. It is
 * here: a countdown that was stopped would be a wrong figure and not a calmer one. Nothing slides or blinks, so there is
 * nothing to take away for a reader who asked for less motion either.
 */
export function Countdown({ left, said, to }: { left: number; said: string; to: string }) {
  return (
    <p className="event-count countdown">
      <span className="visually-hidden">{said}</span>
      <CountdownFigure left={left} />
      <span aria-hidden="true">{to}</span>
    </p>
  )
}

/** The figure of it alone, which is also the room it takes where the head keeps one (`EventHead.tsx`). */
export function CountdownFigure({ left }: { left: number }) {
  const { t } = useI18n()
  const days = Math.floor(left / A_DAY)

  return (
    <b className="countdown__figure" aria-hidden="true">
      {days > 0 && (
        <span className="countdown__days">
          <Digits of={String(days)} />
          <i className="countdown__letter">{t('event.head.dayLetter')}</i>
        </span>
      )}
      <span className="countdown__clock">
        <Digits of={twoOf(left / 3600, 24)} />
        <i className="countdown__colon">:</i>
        <Digits of={twoOf(left / 60, 60)} />
        <i className="countdown__colon">:</i>
        <Digits of={twoOf(left, 60)} />
      </span>
    </b>
  )
}

const twoOf = (all: number, inOne: number) => String(Math.floor(all) % inOne).padStart(2, '0')

function Digits({ of }: { of: string }) {
  /* By the place and not by the figure: a place stays where it is and only what stands in it changes. */
  return [...of].map((digit, place) => (
    <span key={place} className="countdown__digit">
      {digit}
    </span>
  ))
}
