import { useEffect, useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { Markdown } from '../../components/Markdown'
import { Prompt } from '../../components/Prompt'
import { TextEditor } from '../../components/TextEditor'
import { withoutItsDay } from '../../data/lastChange'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { formatMoment, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { ServerSaid } from '../account/ServerSaid'
import { BlocksLeaving } from './BlocksLeaving'
import { isDraft, type Draft, type Language, type Section, type WholeVersion, type Words } from './pageAnswers'
import { differences } from './pageDiff'
import type { Row } from './pageDraftState'
import { ComparedText, LanguageSwitch } from './PageReading'
import {
  HEADING_AT_MOST,
  SECTION_AT_MOST,
  theDraftOf,
  theDraftsHaveChanged,
  THE_RULEBOOK,
  WHEN_IT_IS_GONE,
  WHEN_PROPOSING,
  WHEN_REPLACING_A_DRAFT,
  WHEN_SAVING_A_DRAFT,
  WHEN_THE_RIGHT_IS_GONE,
} from './pageWrites'
import type { PageDraft } from './usePageDraft'
import { useKnownWrite } from './useKnownWrite'
import { WriteSaid } from './WriteSaid'

/** Where the writing of an opened section begins: what is said of its English, or its heading where nothing is. */
export const PROPOSAL = 'page-proposal'
export const HEADING = 'page-heading'
const SAID = 'page-said'
const TITLE = 'page-title'
const NEXT = 'page-next-to-review'
/** „Učitaj sačuvano”, the one button that does not take back what it began. */
export const LOADS = 'page-load'
const arrowAt = (way: 'up' | 'down'): string => `page-section-${way}`

/**
 * „UREĐIVANJE” (the plan of 23.12.2026): the title and the sections of a page in both of its languages, one section open
 * at a time, saved by itself. On a telephone the list of the sections is one row that chooses among them, as the groups of the
 * group review are one line there.
 */
export function PageEditing({
  page,
  work,
  base,
  language,
  onLanguage,
  place,
  onPlace,
  onOpen,
  onReview,
  onDone,
  onClose,
}: {
  page: PageInBrief
  work: PageDraft
  /** The version the draft is based on, once it is read. */
  base: WholeVersion | null
  language: Language
  onLanguage: (language: Language) => void
  /** The key of the open section, or null where the page has none. */
  place: string | null
  onPlace: (place: string | null) => void
  /** Opens a section in that language, with the focus where its writing begins. */
  onOpen: (section: string, language: Language) => void
  onReview: () => void
  onDone: (words: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { slug, title } = page
  const { draft, words, run } = work
  const [asking, setAsking] = useState<'delete' | 'back' | 'discard' | 'close' | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [moved, setMoved] = useState('')
  /* The first one where the open one is there no more: the draft of another person need not have it. */
  const at = Math.max(0, words.sections.findIndex((one) => one.key === place))
  const section = words.sections[at]
  /* WHERE THE FOCUS GOES ONCE THE WINDOW IS DRAWN AGAIN, when what had it is gone or has moved. */
  /* State and not a ref: it is drawn together with what it points at, and an effect left over from the drawing before
     could take a ref for its own and look for what is not there yet. */
  const [aim, setAim] = useState<{ at: string } | null>(null)

  useEffect(() => {
    if (aim !== null) {
      document.getElementById(aim.at)?.focus()
    }
  }, [aim])

  /* THE BUTTON THAT ASKED FOR A PROPOSAL LEAVES WHEN IT COMES, and the focus with it. It goes to what is said of the
     proposal and not to the button that stands there now, which throws it away: a second Enter would. */
  const proposal = section === undefined ? undefined : work.proposing[section.key]?.taken

  useEffect(() => {
    if (document.activeElement === document.body) {
      document.getElementById(PROPOSAL)?.focus()
    }
  }, [proposal])

  /* THE ENGLISH THAT WAITS TO BE READ, beginning after the one that is open: publishing refuses the page while there is any
     (PDL, 24.12.2026), so one press goes from each to the next. */
  const from = language === 'en' ? at + 1 : at
  const toReview = [...words.sections.slice(from), ...words.sections.slice(0, from)].filter((one) => !one.englishReviewed)
  const [next] = toReview
  const changed = new Set(draft.changes.filter((one) => one.what === 'changed').map((one) => one.section))
  const added = new Set(draft.changes.filter((one) => one.what === 'new').map((one) => one.section))
  const nameOf = (one: Section) => one[language].heading || t('pageEditor.noHeading')

  /** What the list says of a section beside its name. */
  const marksOf = (one: Section): string[] => [
    ...(added.has(one.key) ? [t('pageEditor.new')] : changed.has(one.key) ? [t('pageEditor.changed')] : []),
    ...(one.englishReviewed ? [] : [t('pageEditor.toReview')]),
  ]

  /** To the section before or after the open one, from the one row a telephone has; at an end the button does nothing. */
  function step(by: number): void {
    const next = words.sections[at + by]

    if (next !== undefined) {
      onPlace(next.key)
    }
  }

  /** Saves what is left to save and goes on; what stops it is said at the top of the window, where the focus goes. */
  async function saved(): Promise<boolean> {
    if (!run.unsaved.current && work.saving.at !== 'moved') {
      return true
    }

    setWaiting(true)

    const said = await run.flush()

    setWaiting(false)

    return said !== null
  }

  async function review(): Promise<void> {
    run.look()

    if (await saved()) {
      onReview()
    } else {
      setAim({ at: SAID })
    }
  }

  async function close(): Promise<void> {
    if (await saved()) {
      onClose()
    } else {
      setAsking('close')
    }
  }

  function move(way: 'up' | 'down'): void {
    const to = way === 'up' ? at - 1 : at + 1

    if (section === undefined || to < 0 || to >= words.sections.length) {
      return
    }

    setAim({ at: arrowAt(way) })
    run.does({ what: 'movedTo', key: section.key, place: to })
    setMoved(t('pageEditor.moved', { section: nameOf(section), place: to + 1 }))
  }

  function add(): void {
    const key = crypto.randomUUID()

    run.does({ what: 'added', key })
    setAim({ at: HEADING })
    onPlace(key)
  }

  function remove(gone: Section): void {
    const next = words.sections[at + 1] ?? words.sections[at - 1]

    run.does({ what: 'removed', key: gone.key })
    setAsking(null)
    setAim({ at: next === undefined ? 'page-add' : HEADING })
    onPlace(next?.key ?? null)
  }

  /* The day at the end of a text from before there were versions is no part of what a draft goes back to: the server takes
     it out of every draft, and the portal writes it. */
  const stood = section === undefined ? undefined : base?.sections.find((one) => one.key === section.key)
  const before =
    stood === undefined
      ? undefined
      : {
          ...stood,
          sr: { ...stood.sr, body: withoutItsDay(stood.sr.body) },
          en: { ...stood.en, body: withoutItsDay(stood.en.body) },
        }

  return (
    <>
      <BlocksLeaving out={run.unsaved} />

      <Prompt
        title={t('pageEditor.title', { page: title })}
        choices={[{ label: t('pageEditor.review'), onChoose: () => void review() }]}
        decline={t('form.close')}
        onDecline={() => void close()}
        working={waiting ? t('pageEditor.saving') : undefined}
      >
        <div className="page-window page-window--wide">
          <div className="page-window__bar">
            <LanguageSwitch language={language} onChange={onLanguage} />
            {next !== undefined && (
              <button type="button" className="page-table__action" onClick={() => onOpen(next.key, 'en')}>
                {t('pageEditor.nextToReview', { count: toReview.length })}
              </button>
            )}
            <Standing page={page} work={work} />
          </div>
          <NotTaken
            work={work}
            onOverwrite={() => {
              run.overwrite()
              setAim({ at: TITLE })
            }}
            onLoad={(by) =>
              void run.load(by).then((loaded) => {
                /* Where he went on writing meanwhile, nothing takes the box from under him. */
                if (loaded !== null) {
                  setAim({ at: loaded ? TITLE : SAID })
                }
              })
            }
          />

          <div className="field">
            <label className="field__label" htmlFor={TITLE}>
              {t('admin.field.pageTitle')}
            </label>
            <input
              id={TITLE}
              className="field__control"
              lang={language}
              value={words.title[language]}
              maxLength={HEADING_AT_MOST}
              onChange={(typed) => run.does({ what: 'titled', language, title: typed.target.value })}
            />
          </div>

          <div className="page-editor">
            {section !== undefined && (
              <div className="page-editor__pick">
                <button type="button" className="page-editor__step" aria-label={t('pageEditor.previous')} aria-disabled={at === 0} onClick={() => step(-1)}>
                  <ActionSymbolIcon of={SYMBOL.up} className="page-table__symbol page-editor__side" />
                </button>
                <select
                  className="field__control"
                  aria-label={t('pageEditor.open')}
                  lang={language}
                  value={section.key}
                  onChange={(chosen) => onPlace(chosen.target.value)}
                >
                  {words.sections.map((one) => (
                    <option key={one.key} value={one.key}>
                      {[nameOf(one), ...marksOf(one)].join(' · ')}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="page-editor__step"
                  aria-label={t('pageEditor.next')}
                  aria-disabled={at === words.sections.length - 1}
                  onClick={() => step(1)}
                >
                  <ActionSymbolIcon of={SYMBOL.down} className="page-table__symbol page-editor__side" />
                </button>
              </div>
            )}
            {/* The choice above says them too, and is cut on a narrow telephone. */}
            {section !== undefined && marksOf(section).length > 0 && (
              <p className="page-editor__mark page-editor__marks" aria-hidden="true">
                {marksOf(section).join(' · ')}
              </p>
            )}
            <section className="page-editor__list" aria-label={t('pageEditor.sections')}>
              <ol className="page-editor__sections">
                {words.sections.map((one, index) => (
                  <li key={one.key} className={one === section ? 'page-editor__one page-editor__one--open' : 'page-editor__one'}>
                    <button
                      type="button"
                      className="page-editor__open"
                      aria-current={one === section}
                      onClick={() => onPlace(one.key)}
                    >
                      <span lang={language}>{nameOf(one)}</span>
                      {marksOf(one).map((mark) => (
                        <span key={mark} className="page-editor__mark">
                          {' '}
                          · {mark}
                        </span>
                      ))}
                    </button>
                    {one === section && (
                      <span className="page-editor__arrows">
                        <span className="page-editor__move" aria-hidden="true">
                          {t('pageEditor.move')}
                        </span>
                        <Arrow way="up" name={t('pageEditor.up', { section: nameOf(one) })} held={index === 0} onMove={move} />
                        <Arrow
                          way="down"
                          name={t('pageEditor.down', { section: nameOf(one) })}
                          held={index === words.sections.length - 1}
                          onMove={move}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ol>
              <p className="visually-hidden" role="status">
                {moved}
              </p>
              <button type="button" id="page-add" className="page-table__action" onClick={add}>
                {t('pageEditor.add')}
              </button>
            </section>

            {section !== undefined && (
              <div className="page-editor__section">
                <SectionFields
                  key={`${section.key} ${language}`}
                  slug={slug}
                  section={section}
                  language={language}
                  work={work}
                  next={next}
                  onOpen={onOpen}
                  onRead={() => {
                    setAim({ at: next === undefined || next === section ? HEADING : NEXT })
                  }}
                />
                <div className="page-editor__acts">
                  {changed.has(section.key) && before !== undefined && (
                    <button type="button" className="page-table__action" onClick={() => setAsking('back')}>
                      {t('pageEditor.back', { number: draft.basedOn })}
                    </button>
                  )}
                  <button type="button" className="page-table__action page-table__action--danger" onClick={() => setAsking('delete')}>
                    {t('pageEditor.delete')}
                  </button>
                </div>
              </div>
            )}
          </div>

          {draft.revision > 0 && (
            <p className="page-window__discard">
              <button type="button" className="page-table__action page-table__action--danger" onClick={() => setAsking('discard')}>
                {t('pageEditor.discard')}
              </button>
            </p>
          )}
        </div>
      </Prompt>

      {asking === 'delete' && section !== undefined && (
        <Prompt
          title={t('pageEditor.deleteTitle')}
          choices={[{ label: t('admin.form.delete'), onChoose: () => remove(section) }]}
          decline={t('admin.form.keep')}
          onDecline={() => setAsking(null)}
        >
          <p>{t('pageEditor.deleteSays', { section: nameOf(section) })}</p>
          {section.gallery !== null && <p>{t('pageEditor.deleteDrawing')}</p>}
        </Prompt>
      )}

      {asking === 'back' && section !== undefined && before !== undefined && (
        <Prompt
          title={t('pageEditor.backTitle', { number: draft.basedOn })}
          choices={[
            {
              label: t('pageEditor.backYes'),
              onChoose: () => {
                run.does({ what: 'takenBack', key: section.key, section: before })
                setAim({ at: HEADING })
                setAsking(null)
              },
            },
          ]}
          decline={t('admin.form.keep')}
          onDecline={() => setAsking(null)}
        >
          <p>{t('pageEditor.backSays', { section: nameOf(section) })}</p>
        </Prompt>
      )}

      {asking === 'discard' && (
        <Discard work={work} onDone={() => onDone(t('pageEditor.discarded', { page: title }))} onClose={() => setAsking(null)} />
      )}

      {asking === 'close' && (
        <Prompt
          title={t('pageEditor.closeTitle')}
          choices={[
            {
              label: t('pageEditor.closeYes'),
              onChoose: () => {
                run.abandon()
                onClose()
              },
            },
          ]}
          decline={t('editor.keepEditing')}
          onDecline={() => setAsking(null)}
        >
          <p>{t('pageEditor.closeSays')}</p>
        </Prompt>
      )}
    </>
  )
}

function Arrow({ way, name, held, onMove }: { way: 'up' | 'down'; name: string; held: boolean; onMove: (way: 'up' | 'down') => void }) {
  return (
    <button type="button" id={arrowAt(way)} className="page-table__icon page-editor__arrow" aria-label={name} aria-disabled={held} onClick={() => onMove(way)}>
      <ActionSymbolIcon of={way === 'up' ? SYMBOL.up : SYMBOL.down} className="page-table__symbol" />
    </button>
  )
}

/** Where the draft stands: when it was saved and by whom, and what it was written over. */
function Standing({ page, work }: { page: PageInBrief; work: PageDraft }) {
  const { locale, t } = useI18n()
  const { savedAt, savedBy, basedOn } = work.draft
  const { saving } = work
  const next = page.scheduled
  /* Refused by a draft that is still being read: nothing is saved, and what is in the way is said once it is known. */
  const onItsWay = saving.at === 'saving' || (saving.at === 'moved' && saving.by === undefined)

  return (
    <p className="page-window__quiet">
      {onItsWay
        ? t('pageEditor.saving')
        : savedAt === null
          ? t('pageEditor.notStarted')
          : t('pageEditor.savedAt', { when: formatMoment(savedAt), name: String(savedBy) })}{' '}
      {next !== null && next.validFrom !== null && next.number === basedOn
        ? t('pageEditor.basedOnScheduled', { number: basedOn, day: formatShortDate(next.validFrom, locale) })
        : t('pageEditor.basedOn', { number: basedOn })}{' '}
      {t('pageEditor.whoSees')}
    </p>
  )
}

/** WHAT WAS TYPED IS NOT SAVED, and why, and what the writer can do about it. His words stay in the window throughout. */
function NotTaken({ work, onOverwrite, onLoad }: { work: PageDraft; onOverwrite: () => void; onLoad: (by: Draft | null | undefined) => void }) {
  const { t } = useI18n()
  const { draft, saving } = work
  /* The draft that is in the way, where there is one to be read. */
  const by = saving.at === 'moved' ? (saving.by ?? null) : null
  const none = by !== null && by.savedAt === null
  const reading = saving.at === 'moved' && saving.reading !== undefined

  return (
    <div id={SAID} tabIndex={-1} role="alert" className={saving.at === 'saved' || saving.at === 'saving' ? undefined : 'page-window__notice'}>
      {saving.at === 'notSaved' && <p>{t('pageEditor.notSaved')}</p>}
      {saving.at === 'refused' && (
        <ServerSaid answer={saving.answer} refusals={WHEN_SAVING_A_DRAFT} numbers={WHEN_THE_RIGHT_IS_GONE} announce={false} />
      )}
      {saving.at === 'moved' && saving.by !== undefined && (
        <>
          <p>
            {saving.by === null
              ? t(reading ? 'pageEditor.movedReading' : 'pageEditor.movedUnread')
              : saving.by.savedAt === null
                ? saving.by.latest > draft.latest
                  ? t('pageEditor.movedPublished', { number: saving.by.latest })
                  : t('pageEditor.movedDiscarded')
                : t('pageEditor.movedOn', { name: String(saving.by.savedBy), when: formatMoment(saving.by.savedAt) })}
          </p>
          {by !== null && by.latest > draft.basedOn && <p>{t('pageEditor.withoutVersion', { number: by.latest })}</p>}
          <p>{none ? t('pageEditor.overwriteNone', { number: by.latest }) : t('pageEditor.overwriteSays')}</p>
          <div className="page-window__bar">
            <button type="button" className="button" onClick={onOverwrite}>
              {t('pageEditor.overwrite')}
            </button>
            <button
              type="button"
              id={LOADS}
              className="button button--secondary"
              aria-disabled={reading}
              onClick={() => {
                if (!reading) {
                  onLoad(saving.by)
                }
              }}
            >
              {t('pageEditor.load')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Where a changed row comes from, which says what there is to check in it. */
const FROM: Record<Row['from'], string> = {
  translated: 'pageEditor.from.translated',
  person: 'pageEditor.from.person',
  version: 'pageEditor.from.version',
  machine: 'pageEditor.from.machine',
  serbian: 'pageEditor.from.serbian',
  dropped: 'pageEditor.from.dropped',
}

/**
 * THE HEADING AND THE TEXT OF THE OPEN SECTION, in the language being written, and over the English what it is behind
 * and the proposal of a translation (owner, 23.12.2026, „Prihvatam sve”: the machine proposes, a person reads it before
 * both languages come out together). It holds nothing: what it draws is the draft's, so it is there after a look at the
 * Serbian and not there after the words were replaced.
 */
function SectionFields({
  slug,
  section,
  language,
  work,
  next,
  onOpen,
  onRead,
}: {
  slug: string
  section: Section
  language: Language
  work: PageDraft
  /** The next one whose English waits to be read, where there is one. */
  next: Section | undefined
  onOpen: (section: string, language: Language) => void
  onRead: () => void
}) {
  const { t } = useI18n()
  const { key } = section
  const { run } = work
  const { asking = null, said = null, taken = null } = work.proposing[key] ?? {}
  const words = section[language]
  const english = language === 'en'
  const proposing = asking !== null
  const type = (typed: Partial<Words>) => run.does({ what: 'typed', key, language, words: typed })
  /* The Serbian went on after the proposal was made: another may be asked for beside the way back to the old English. */
  const behind = taken === null || taken.sr.heading !== section.sr.heading || taken.sr.body !== section.sr.body
  const ofMore = taken?.rows.some((row) => row.from !== 'translated') === true
  const asks = english && !section.englishReviewed
  const canBeRead = section.en.body.trim() !== ''

  return (
    <>
      {asks && (
        <div className="page-window__notice">
          <p id={PROPOSAL} tabIndex={-1}>
            {behind ? t('pageEditor.unread') : t(ofMore ? 'pageEditor.proposedOfMore' : 'pageEditor.proposed')}
            {behind && canBeRead && ` ${t('pageEditor.readIt')}`}
          </p>
          <div className="page-window__bar">
            {behind && (
              <button
                key="propose"
                type="button"
                className="button button--secondary"
                aria-disabled={proposing}
                onClick={proposing ? undefined : () => void run.propose(key)}
              >
                {t('pageEditor.propose')}
              </button>
            )}
            {taken !== null && (
              <button
                key="keepOld"
                type="button"
                className="button button--secondary"
                aria-disabled={proposing}
                onClick={
                  proposing
                    ? undefined
                    : () => {
                        run.does({ what: 'keptTheOld', key, old: taken.old })
                        onRead()
                      }
                }
              >
                {t('pageEditor.keepOld')}
              </button>
            )}
          </div>
          {taken !== null && (
            <details open className="page-editor__beside">
              <summary>{t('pageEditor.proposedRows', { count: taken.rows.length })}</summary>
              <ul className="page-findings__list">
                {taken.rows.map((row, at) => (
                  <li key={at}>
                    <ComparedText pieces={differences(row.was, row.now)} language={language} /> <span className="page-diff__what">· {t(FROM[row.from])}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <details className="page-editor__beside">
            <summary>{t('pageEditor.serbianText')}</summary>
            <p lang="sr">
              <strong>{section.sr.heading}</strong>
            </p>
            <Markdown text={section.sr.body} lang="sr" />
          </details>
        </div>
      )}

      {/* Beside the notice and not in it: a proposal may come to nothing over a section that has nothing to be read. */}
      {english && (
        <div role="status">
          {proposing && <p>{t('pageEditor.proposing')}</p>}
          {said?.at === 'nothing' && <p>{t('pageEditor.nothingProposed')}</p>}
          {said?.at === 'late' && <p>{t('pageEditor.proposalLate')}</p>}
          {said?.at === 'refused' && <ServerSaid answer={said.answer} refusals={WHEN_PROPOSING} numbers={WHEN_IT_IS_GONE} announce={false} />}
        </div>
      )}

      <div className="field">
        <label className="field__label" htmlFor={HEADING}>
          {t('pageEditor.heading')}
        </label>
        <input
          id={HEADING}
          className="field__control"
          lang={language}
          value={words.heading}
          maxLength={HEADING_AT_MOST}
          readOnly={english && proposing}
          aria-describedby={slug === THE_RULEBOOK ? 'page-heading-hint' : undefined}
          onChange={(typed) => type({ heading: typed.target.value })}
        />
        {slug === THE_RULEBOOK && (
          <p id="page-heading-hint" className="page-window__quiet">
            {t('pageEditor.headingHint')}
          </p>
        )}
      </div>

      <div className="field">
        <span className="field__label" id="page-text-label">
          {t('pageEditor.text')}
        </span>
        <TextEditor
          id="page-text"
          value={words.body}
          maxLength={SECTION_AT_MOST}
          leftId="page-text-left"
          labelledBy="page-text-label"
          describedBy="page-text-left"
          tables
          drawing={section.gallery ?? undefined}
          locked={english && proposing}
          onChange={(body) => type({ body })}
          onLeave={() => undefined}
        />
      </div>

      {/* UNDER THE ENGLISH, where the reading of it ends, and in its place the way on to the next one. */}
      {english && (asks ? canBeRead : next !== undefined) && (
        <div className="page-window__bar">
          {asks ? (
            <button
              key="reviewed"
              type="button"
              className="button button--secondary"
              aria-disabled={proposing}
              onClick={
                proposing
                  ? undefined
                  : () => {
                      run.does({ what: 'reviewed', key })
                      onRead()
                    }
              }
            >
              {t('pageEditor.reviewed')}
            </button>
          ) : (
            next !== undefined && (
              <button key="next" type="button" id={NEXT} className="button button--secondary" onClick={() => onOpen(next.key, 'en')}>
                {t('pageEditor.nextNamed', { section: next.en.heading || t('pageEditor.noHeading') })}
              </button>
            )
          )}
        </div>
      )}
    </>
  )
}

function Discard({ work, onDone, onClose }: { work: PageDraft; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const { run, draft } = work
  const { working, told, press } = useKnownWrite<true>({
    send: run.discard,
    read: () => true,
    /* Gone, and no version came of it: one that was published is gone as well. */
    stands: async () => {
      const said = await readAs(theDraftOf(run.slug), isDraft)

      return said === null ? null : said.revision === 0 && said.latest === draft.latest
    },
    onDone: () => {
      run.abandon()
      theDraftsHaveChanged()
      onDone()
    },
    onNotDone: theDraftsHaveChanged,
  })

  return (
    <Prompt
      title={t('pageEditor.discardTitle')}
      choices={[{ id: 'press', label: told?.at === 'unknown' ? t('pageOutcome.check') : t('pageEditor.discard'), onChoose: press }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageEditor.discardSays')}</p>
      <WriteSaid told={told} refusals={WHEN_REPLACING_A_DRAFT} />
    </Prompt>
  )
}
