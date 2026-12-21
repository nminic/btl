import { AddressesAsLinks } from '../../components/AddressesAsLinks'
import { AskedLabel } from '../../forms/AskedLabel'
import { noTime } from '../../forms/clock'
import { validateField } from '../../forms/validate'
import { countryName } from '../../data/countryName'
import { outsideHost, outsideLink } from '../../data/outsideLink'
import type { WaitingRun } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { amendedFrom, figuresAsked, type Figure } from './amendFields'
import type { Outcome } from './cardPicture'
import { KEY, onARaceNotInTheCalendar, type Fixing } from './runDecision'
import { photoPath, type Amended } from './verificationWrites'
import '../../styles/outsideLink.css'
import './Verification.css'
import './ReviewQueue.css'

/*
 * THE PIECES OF A DECISION ABOUT A WAITING RUN THAT BOTH SCREENS DRAW, moved here unchanged from `ReviewQueue.tsx` so
 * the windows of „Događaji” draw the same panel, the same picture and the same keys (owner, 21.12.2026, PDL „Događaji
 * faza 2 (radna lista)”: „logika odluke se izdvaja iz `ReviewQueue.tsx` u zajednički modul”).
 */


/**
 * THE PANEL THAT APPROVES A RUN AT FIGURES OF THE MODERATOR'S OWN.
 *
 * <p><b>What it asks is what the member's own form asks on a race of this kind</b>
 * (`admin/amendFields.ts`): the time on a race of a length, the distance, the climb and the
 * drop on a race to a limit, all four on a free race. A figure the race fixes is never
 * offered, because it is corrected on the race, where the correction reaches everybody who
 * ran it. Each box is held to the rule that box is held to on that form, in the words that
 * form uses (`forms/validate.ts`), and the time to „not nought" (owner, 31.08.2026: „Ne sme da
 * se popuni 0:0:0!").
 *
 * <p><b>Nothing is said to the member per change</b>: the owner's decision of 30.08.2026 is one
 * standing sentence in the rulebook rather than a note beside each run.
 */
export function AmendPanel({
  fixing,
  deciding,
  working,
  onChange,
  onApprove,
  onCancel,
  approveKey,
}: {
  fixing: Fixing
  deciding: boolean
  /**
   * Whether the decision about the run this panel is open over is out with the route.
   *
   * <p><b>While it is, „Odustani" answers nothing</b> (owner, 02.10.2026: „Ne", „Odustani" i Escape
   * dok zahtev još putuje ka serveru su onemogućeni, uz vidljivo stanje rada): putting the panel away
   * would close it over an approval that goes on, with the figures the moderator typed gone while
   * the approval they belong to is still on its way. It says so with `aria-disabled`, is refused in its
   * handler as well, and the portal's own sentence for a request that is out is said under the
   * buttons. The caller closes the panel when the answer arrives, whichever answer it is. Not
   * `deciding`: that is true for any decision on the tab, and a panel open over another run has
   * nothing of its own out (`outFor` in `ReviewQueue` says why).
   */
  working: boolean
  onChange: (next: Fixing) => void
  onApprove: (amended: Amended) => void
  onCancel: () => void
  /** The letter that presses the approval from the window of „Događaji” (O, the old queue's own), or nothing. */
  approveKey?: string
}) {
  const { t } = useI18n()
  const asked = figuresAsked(fixing.kind, fixing.scored)
  const has = (name: Figure): boolean => asked.some((one) => one.name === name)
  /* Box by box, in the order they are drawn, and kept per box: a form draws each message
     under its own field, so each control says of itself that it is wrong, and the line
     below names the box its sentence came from (review, 31.08.2026). */
  const errors = new Map(
    asked.flatMap(({ name, field }) => {
      const wrong = validateField(field, fixing.written[name])

      return wrong === null ? [] : [[name, { label: field.labelKey, said: wrong }] as const]
    }),
  )
  const wrong = [...errors.values()][0] ?? null
  /* The box before the sum, and that order is the point: a box holding a minus or a word
     makes the sum negative or not a number, which reads as „no time" and would name a
     problem nobody has while hiding the one they do. */
  const waits = wrong !== null || (has('seconds') && noTime(fixing.written))

  return (
    <div className="review__reason" role="group" aria-label={t('review.amendTitle')}>
      {/* What this panel is for, said before the boxes: the figures the race fixes are not
          the moderator's to set on one run. */}
      <p className="profile__empty">{t('review.amendNote')}</p>

      {asked.map(({ name, field }) => (
        <div className="rankings__field" key={name}>
          <AskedLabel id={`amend-${name}`} asked={field.required === true}>
            {t(field.labelKey)}
          </AskedLabel>
          <input
            id={`amend-${name}`}
            type="text"
            inputMode={field.integer === true ? 'numeric' : 'decimal'}
            aria-required={field.required === true}
            aria-invalid={errors.has(name)}
            value={fixing.written[name]}
            onChange={(event) => onChange({ ...fixing, written: { ...fixing.written, [name]: event.target.value } })}
          />
        </div>
      ))}

      <div className="member__links">
        <button
          type="button"
          className="button button--primary"
          aria-disabled={waits || deciding}
          aria-describedby={waits ? 'amend-waits' : undefined}
          data-key={approveKey?.toLowerCase()}
          aria-keyshortcuts={approveKey}
          onClick={() => {
            /* Reachable means pressable, as everywhere else on this portal, so the refusal
               lives here as well as on the attribute above. A decision already out is held back
               by `decide`, as it is for every other button of this queue, and not here a
               second time. */
            if (waits) {
              return
            }

            /* Only what was asked travels, so the figures the race fixes are never sent at all;
               how a box becomes a number has one home (`amendedFrom`). */
            onApprove(amendedFrom(asked, fixing.written))
          }}
        >
          {t('review.amendSave')}
        </button>
        <button
          type="button"
          className="button button--secondary"
          aria-disabled={working ? true : undefined}
          onClick={() => {
            /* PUT AWAY ONLY WHEN NOTHING IS OUT, for the reason `working` gives. */
            if (working) {
              return
            }

            onCancel()
          }}
        >
          {t('review.amendCancel')}
        </button>
      </div>

      {/* SAID IN WORDS, ONLY WHILE IT IS TRUE (WCAG 2.2 AA, 4.1.3), in the portal's own sentence for
          a request that is out (`results.sending`), under the buttons that cannot act. */}
      {working && (
        <p className="rate__hint" role="status">
          {t('results.sending')}
        </p>
      )}

      {/* And why it will not go, said rather than left to be guessed. */}
      {waits && (
        <p className="field__error" id="amend-waits">
          {wrong === null ? t('newResult.needsTime') : `${t(wrong.label)}: ${t(wrong.said.key, wrong.said.params)}`}
        </p>
      )}
    </div>
  )
}

/**
 * THE PICTURE A MEMBER SENT AS THE PROOF OF HIS RUN, small in the row and whole behind a press.
 *
 * <p>Served by the route that serves a moderator the picture of a row he may decide
 * (`PhotoApi.waitingOn`), at the address that carries the picture's key (`photoPath`), so the picture drawn and
 * the picture the decision names are one value. The element reports what became of its picture
 * (`cardPicture.ts`), and a picture that cannot be loaded says so with the sentence the profile cards use, in
 * place of a broken image: approving it stays shut (`mayApprove`).
 *
 * <p>Nothing where the run came with no picture: there is nothing to fail, so nothing is reported missing.
 */
export function ProofPicture({
  one,
  broken,
  onOutcome,
}: {
  one: WaitingRun
  broken: boolean
  onOutcome: (id: string, photoId: number, outcome: Outcome) => void
}) {
  const { t } = useI18n()
  const { photoId } = one

  if (photoId === null) {
    return null
  }

  if (broken) {
    return <span className="review__proof review__proof--unavailable">{t('verification.pictureUnavailable')}</span>
  }

  const address = photoPath(one.id, photoId)

  return (
    /* S opens it whole from the keyboard, as a press does (O11: „S slika"). */
    <a className="review__proof" href={address} target="_blank" rel="noopener" data-key={KEY.picture.toLowerCase()}>
      <img
        key={photoId}
        className="review__proof-picture"
        src={address}
        alt={t('review.proofAlt', { who: one.who })}
        onLoad={() => onOutcome(one.id, photoId, 'loaded')}
        onError={() => onOutcome(one.id, photoId, 'failed')}
      />
    </a>
  )
}

/**
 * THE RACE OF A RUN, ON ONE LINE AT THE WIDTH OF A DESKTOP (owner, 28.11.2026, the approved draft: one row of
 * 40 px at 1280), in two parts: the race's name, which keeps its whole width while it fits, and after it what
 * the run carries besides, which the dots take first, from its end: the town, then the member's words or the
 * address, then the marks (plan of administration, 28.11.2026: „tri tačke prvo dobija mesto trke, pa veza, pa
 * naziv trke"). On a telephone the arrow opens it, a part to a line (`ReviewQueue.css`).
 */
export function RaceLine({ one }: { one: WaitingRun }) {
  const { t } = useI18n()
  const link = outsideLink(one.link)

  return (
    <span className="review-table__trk">
      <span className="review-table__name">
        {/* That the calendar does not hold this race, said before its name (owner, 31.08.2026: „te trke
            treba da imaju posebnu naznaku NOVO negde u ćošku"). A run with a day and no race is what that
            is; a row naming no run has neither and is not one. */}
        {onARaceNotInTheCalendar(one) && (
          <span className="review__new">
            {t('review.newRace')}
            {/* And what it means, for whoever cannot see a corner. */}
            <span className="visually-hidden">{t('review.newRaceTitle')}</span>
          </span>
        )}
        {/* A link only where the address is one this portal is willing to hand a browser
            (`data/outsideLink.ts` says why both sides ask), and the name alone otherwise. The race and
            not the event it was run at (owner, 23.08.2026), as it is named today. `noreferrer` because
            the host is one the member chose, and without it the address of this administrative screen
            travels there in the `Referer`; `noopener` is written out rather than left to a browser's
            default. */}
        {link === undefined ? (
          one.subject
        ) : (
          <a href={link} rel="noreferrer noopener" target="_blank">
            {one.subject}
            <span className="outside-host">{outsideHost(one.link)}</span>
          </a>
        )}
      </span>
      <span className="review-table__rest">
        {/* That this corrects a result already counted, and nothing about what changed (owner,
            27.08.2026: „samo labela, ne šta je ispravljano"). */}
        {one.kind === 'correction' && <span className="tag tag--corrected">{t('admin.corrected')}</span>}
        {/* THAT THE MEMBER SENT IT AS A RUN OF AN UNSCORED RACE, as a fact and never as a choice (PDL,
            15.11.2026, „moderator vrstu ne menja. Vrsta je onakva kakvu je član izabrao; ako je pogrešio,
            moderator odbija prijavu uz razlog"). A scored race is the ordinary case and carries no word. */}
        {one.eventKind === 'unscored' && <span className="tag">{t('event.kind.unscored')}</span>}
        {/* That something was sent which the portal will not open. */}
        {link === undefined && one.link !== '' && <span className="outside-host">{t('review.unusableLink')}</span>}
        {/* What the member wrote in his own words: a start number, a watch that stopped. Its own part
            and never the link under the name, which it once was, and became an address made of his
            sentence. An address IN the words is a link the moderator may press, and only one that
            `addressesIn` accepts (owner, 03.10.2026, PDL P9: „prepoznavanje linka kao u opisu lige");
            every other word stays as it was typed. */}
        {one.body !== '' && (
          <span className="review__said">
            <AddressesAsLinks text={one.body} />
          </span>
        )}
        {/* WHERE THE MEMBER SAID THE RACE WAS RUN, and its country: the owner's answer of 10.10.2026,
            „moderator u redu vidi mesto koje je član upisao", the town the event his approval makes will
            stand in. Typed by a member, so it stands in its own direction (`bdi`). A run from the
            calendar is answered with no town (`VerificationApi`). */}
        {one.city !== '' && (
          <span className="review__town">
            {t('newResult.city')}: <bdi>{one.city}</bdi>
            {one.country !== '' && ` (${countryName(one.country)})`}
          </span>
        )}
      </span>
    </span>
  )
}
