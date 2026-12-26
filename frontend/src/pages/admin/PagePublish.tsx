import { useCallback, useRef, useState } from 'react'
import { useToday } from '../../clock/useClock'
import { Prompt } from '../../components/Prompt'
import { PRESIDENT_PAGE } from '../../data/pages'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { fieldDate, isoDate } from '../../forms/dateField'
import { DatePicker } from '../../forms/DatePicker'
import { LongBox } from '../../forms/LongBox'
import { formatNumericDate, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer } from '../account/askTheServer'
import { useHeldRead } from '../member/useHeldRead'
import { isDraft, isPublished, isVersions, isWholeVersion, type Draft } from './pageAnswers'
import { changesBetween } from './pageDiff'
import {
  NOTE_AT_MOST,
  PROMISES_A_LETTER,
  theDraftFor,
  thePublicationOf,
  theVersionInBoxes,
  theVersionsHaveChanged,
  theVersionsOf,
  THE_RULEBOOK,
  WHEN_PUBLISHING,
} from './pageWrites'
import { useKnownWrite } from './useKnownWrite'
import { WriteSaid } from './WriteSaid'

const NOTE = 'page-note'
const DAY = 'page-day'
const READ = 'page-read'

/** A note in which nothing is seen is none, as the server reads it: a space of any width and a mark that is not drawn. */
const says = (note: string): boolean => /[^\s\p{Z}\p{Cf}]/u.test(note)

/**
 * WHETHER THE RULEBOOK WOULD BE CHANGED WHILE ITS SEASON RUNS, were the draft in force from that day. Asked of the server
 * and never worked out here: it knows which articles were changed and that the one on the awards of the sponsors may be.
 */
function useChangesInSeason(slug: string, day: string): boolean {
  const asked = slug === THE_RULEBOOK && day !== '' ? day : ''
  const read = useCallback(
    async () => (asked === '' ? null : readAs(theDraftFor(slug, asked), isDraft)),
    [slug, asked],
  )
  const state = useHeldRead(read, asked, 'The warnings about a draft could not be read')

  return state.status === 'ready' && state.data.warnings.some((one) => one.what === 'theRulebookChangesDuringItsSeason')
}

/** The number the version about to be published will carry, as the server counts it: a withdrawn one keeps its own. Nothing
 *  where it is not known. */
function useNextNumber(slug: string, turn: number): number | null {
  const read = useCallback(() => {
    void turn

    return readAs(theVersionsOf(slug), isVersions)
  }, [slug, turn])
  const state = useHeldRead(read, slug, 'The versions of a page could not be read')

  return state.status === 'ready' ? Math.max(...state.data.map((one) => one.number)) + 1 : null
}

/**
 * „OBJAVI VERZIJU” (the plan of 23.12.2026): from when it is in force, a note nobody outside the administration sees, and
 * the word of the writer that he has read what he publishes. What is published is the revision that was looked at: a draft
 * saved from elsewhere in the meantime is refused by the server and not published unseen.
 */
export function PagePublish({
  page,
  draft,
  onDone,
  onStale,
  onBack,
}: {
  page: PageInBrief
  draft: Draft
  onDone: (words: string) => void
  /** Another version is the latest one now: what the draft is measured against has to be asked again. */
  onStale: () => void
  onBack: () => void
}) {
  const { locale, t } = useI18n()
  const { slug, title } = page
  const today = useToday()
  /* The day the server offers: a rulebook changed in its season begins at the next one. Today, or none, is „at once”. */
  const suggested = draft.suggestedFrom !== null && draft.suggestedFrom > today ? draft.suggestedFrom : null
  /* What the writer chose, or nothing while he has not. */
  const [chosen, setChosen] = useState<'now' | 'later' | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const when = chosen ?? (suggested === null ? 'now' : 'later')
  const field = typed ?? (suggested === null ? '' : fieldDate(suggested))
  const day = when === 'now' ? today : isoDate(field)
  const asksForAReason = useChangesInSeason(slug, day)
  const [note, setNote] = useState('')
  const [read, setRead] = useState(false)
  /* What was missing when he pressed; `reason` also where the server said so itself. */
  const [missing, setMissing] = useState<{ day?: boolean; reason?: boolean; read?: boolean }>({})
  const fields = useRef<HTMLDivElement>(null)
  const point = (id: string) => fields.current?.querySelector<HTMLElement>(`[id="${id}"]`)?.focus()
  const [turn, setTurn] = useState(0)
  const number = useNextNumber(slug, turn)
  const ahead = day > today
  const { working, told, press } = useKnownWrite({
    send: () =>
      askTheServer(thePublicationOf(slug), {
        revision: draft.revision,
        validFrom: when === 'now' ? null : day,
        note: says(note) ? note.trim() : null,
        material: false,
      }),
    read: (body) => (isPublished(body) ? body : null),
    /* A version newer than the one the draft was measured against, with the very words that were looked at. */
    stands: async () => {
      const versions = await readAs(theVersionsOf(slug), isVersions)
      const newest = versions?.find((one) => one.standing !== 'withdrawn')

      if (newest === undefined || newest.number <= draft.latest) {
        return versions === null ? null : false
      }

      const whole = await readAs(theVersionInBoxes(slug, newest.number), isWholeVersion)

      return whole === null
        ? null
        : changesBetween(whole, draft).length === 0 && { number: newest.number, validFrom: String(newest.validFrom) }
    },
    onDone: (said) => {
      theVersionsHaveChanged()
      onDone(
        said.validFrom > today
          ? t('pagePublish.doneLater', { page: title, number: said.number, day: formatShortDate(said.validFrom, locale) })
          : t('pagePublish.done', { page: title, number: said.number }),
      )
    },
    onNotDone: (answer) => {
      theVersionsHaveChanged()
      setTurn((was) => was + 1)
      onStale()

      if (answer?.got === 'refused' && answer.reason === 'theRulebookNeedsAReason') {
        setMissing({ reason: true })
        point(NOTE)
      }
    },
  })

  function publish(): void {
    const lacks = { day: day === '', reason: asksForAReason && !says(note), read: !read }

    setMissing(lacks)

    if (lacks.day || lacks.reason || lacks.read) {
      point(lacks.day ? DAY : lacks.reason ? NOTE : READ)

      return
    }

    press()
  }

  return (
    <Prompt
      title={number === null ? t('pagePublish.titleAlone', { page: title }) : t('pagePublish.title', { number, page: title })}
      choices={[{ id: 'press', label: told?.at === 'unknown' ? t('pageOutcome.check') : t('pagePublish.yes'), onChoose: publish }]}
      decline={t('groupReview.back')}
      onDecline={onBack}
      working={working ? t('pagePublish.working') : undefined}
    >
      <div className="page-window" ref={fields}>
        {asksForAReason && (
          <div className="page-window__notice">
            <p>{t('pageFinding.theRulebookChangesDuringItsSeason', { detail: day.slice(0, 4) })}</p>
          </div>
        )}

        <fieldset className="page-publish__when">
          <legend className="field__label">{t('pagePublish.when')}</legend>
          {(['now', 'later'] as const).map((one) => (
            <label key={one} className="page-publish__choice">
              <input type="radio" name="page-when" checked={when === one} onChange={() => setChosen(one)} />
              {t(`pagePublish.${one}`)}
            </label>
          ))}
        </fieldset>

        {when === 'later' && (
          <div className="field">
            <label className="field__label" htmlFor={DAY}>
              {t('pagePublish.day')}
            </label>
            <DatePicker
              id={DAY}
              name={DAY}
              value={field}
              invalid={missing.day === true && day === ''}
              required
              describedBy={missing.day === true && day === '' ? 'page-day-error' : undefined}
              onChange={setTyped}
            />
            {missing.day === true && day === '' && (
              <p id="page-day-error" className="field__error">
                {t('pagePublish.dayNeeded')}
              </p>
            )}
          </div>
        )}

        <div className="field">
          <label className="field__label" htmlFor={NOTE}>
            {t('pagePublish.note')}
          </label>
          <p id="page-note-hint" className="page-window__quiet">
            {t(asksForAReason ? 'pagePublish.noteWhy' : 'pagePublish.noteHint')}
          </p>
          <LongBox
            id={NOTE}
            className="field__control"
            value={note}
            maxLength={NOTE_AT_MOST}
            leftId="page-note-left"
            aria-required={asksForAReason}
            aria-invalid={missing.reason === true && !says(note)}
            aria-describedby={
              missing.reason === true && !says(note) ? 'page-note-error page-note-hint page-note-left' : 'page-note-hint page-note-left'
            }
            onChange={setNote}
          />
          {missing.reason === true && !says(note) && (
            <p id="page-note-error" className="field__error">
              {t('pagePublish.noteNeeded')}
            </p>
          )}
        </div>

        <div className="field">
          <label className="page-publish__choice">
            <input
              id={READ}
              type="checkbox"
              checked={read}
              aria-invalid={missing.read === true && !read}
              aria-describedby={missing.read === true && !read ? 'page-read-error' : undefined}
              onChange={(ticked) => setRead(ticked.target.checked)}
            />
            {t('pagePublish.read')}
          </label>
          {missing.read === true && !read && (
            <p id="page-read-error" className="field__error">
              {t('pagePublish.readNeeded')}
            </p>
          )}
        </div>

        {day !== '' && slug !== PRESIDENT_PAGE && <p>{t('pagePublish.willSay', { day: formatNumericDate(day) })}</p>}
        {ahead && slug !== PRESIDENT_PAGE && <p>{t('pagePublish.untilThen')}</p>}
        <p>{t('pagePublish.kept', { number: draft.latest })}</p>
        {PROMISES_A_LETTER.includes(slug) && <p>{t('pagePublish.letter')}</p>}

        {/* The one refusal that is about a field is said under it. */}
        <WriteSaid told={missing.reason === true && told?.at === 'refused' ? null : told} refusals={WHEN_PUBLISHING} />
      </div>
    </Prompt>
  )
}
