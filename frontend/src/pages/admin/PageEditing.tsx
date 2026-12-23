import { useEffect, useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { Markdown } from '../../components/Markdown'
import { blocksOf } from '../../components/markdownText'
import { Prompt } from '../../components/Prompt'
import { TextEditor } from '../../components/TextEditor'
import { withoutItsDay } from '../../data/lastChange'
import type { PageInBrief } from '../../data/types'
import { formatMoment, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { BlocksLeaving } from './BlocksLeaving'
import { isProposal, type Language, type Proposal, type Section, type WholeVersion } from './pageAnswers'
import { differences } from './pageDiff'
import { ComparedText, LanguageSwitch } from './PageReading'
import {
  HEADING_AT_MOST,
  SECTION_AT_MOST,
  THE_RULEBOOK,
  theTranslationOf,
  WHEN_IT_IS_GONE,
  WHEN_PROPOSING,
  WHEN_REPLACING_A_DRAFT,
  WHEN_SAVING_A_DRAFT,
  WHEN_THE_RIGHT_IS_GONE,
} from './pageWrites'
import type { PageDraft } from './usePageDraft'

type Refusal = Exclude<Answer, { got: 'done' }>

const HEADING = 'page-heading'
const SAID = 'page-said'
const arrowAt = (way: 'up' | 'down'): string => `page-section-${way}`

/** The sections with one of them changed. */
const withSection =
  (key: string, how: (was: Section) => Section) =>
  <T extends { sections: Section[] }>(was: T): T => ({
    ...was,
    sections: was.sections.map((one) => (one.key === key ? how(one) : one)),
  })

const empty = { heading: '', body: '' }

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
  onReview: () => void
  onDone: (words: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { slug, title } = page
  const { draft, words, change } = work
  const [asking, setAsking] = useState<'delete' | 'back' | 'discard' | 'close' | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [moved, setMoved] = useState('')
  const at = words.sections.findIndex((one) => one.key === place)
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

  const toReview = words.sections.filter((one) => !one.englishReviewed).length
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
    if (!work.unsaved.current && work.saving.at !== 'moved') {
      return true
    }

    setWaiting(true)

    const said = await work.flush()

    setWaiting(false)

    return said !== null
  }

  async function review(): Promise<void> {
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
    change((was) => {
      const others = was.sections.filter((one) => one.key !== section.key)

      return { ...was, sections: [...others.slice(0, to), section, ...others.slice(to)] }
    })
    setMoved(t('pageEditor.moved', { section: nameOf(section), place: to + 1 }))
  }

  function add(): void {
    const key = crypto.randomUUID()

    change((was) => ({
      ...was,
      sections: [...was.sections, { key, gallery: null, sr: empty, en: empty, englishReviewed: true, englishOrigin: 'person' }],
    }))
    setAim({ at: HEADING })
    onPlace(key)
  }

  function remove(gone: Section): void {
    const next = words.sections[at + 1] ?? words.sections[at - 1]

    change((was) => ({ ...was, sections: was.sections.filter((one) => one.key !== gone.key) }))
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
      <BlocksLeaving out={work.unsaved} />

      <Prompt
        title={t('pageEditor.title', { page: title })}
        choices={[{ label: t('pageEditor.review'), onChoose: () => void review() }]}
        decline={t('form.close')}
        onDecline={() => void close()}
        working={waiting ? t('pageEditor.saving') : undefined}
      >
        <div className="page-window page-window--wide">
          <div className="page-window__bar">
            <LanguageSwitch
              language={language}
              english={toReview > 0 ? t('pageEditor.englishToReview', { count: toReview }) : undefined}
              onChange={onLanguage}
            />
            <Standing page={page} work={work} />
          </div>
          <NotTaken work={work} />

          <div className="field">
            <label className="field__label" htmlFor="page-title">
              {t('admin.field.pageTitle')}
            </label>
            <input
              id="page-title"
              className="field__control"
              lang={language}
              value={words.title[language]}
              maxLength={HEADING_AT_MOST}
              onChange={(typed) => {
                const { value } = typed.target

                change((was) => ({ ...was, title: { ...was.title, [language]: value } }))
              }}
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
                  <li key={one.key} className={one.key === place ? 'page-editor__one page-editor__one--open' : 'page-editor__one'}>
                    <button
                      type="button"
                      className="page-editor__open"
                      aria-current={one.key === place}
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
                    {one.key === place && (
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
                  key={`${section.key} ${language} ${String(work.loads)}`}
                  slug={slug}
                  section={section}
                  language={language}
                  work={work}
                  onRead={() => {
                    setAim({ at: HEADING })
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
                change(withSection(section.key, () => before))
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
                work.abandon()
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
  const next = page.scheduled

  return (
    <p className="page-window__quiet">
      {work.saving.at === 'saving'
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
function NotTaken({ work }: { work: PageDraft }) {
  const { t } = useI18n()
  const { saving } = work

  return (
    <div id={SAID} tabIndex={-1} role="alert" className={saving.at === 'saved' || saving.at === 'saving' ? undefined : 'page-window__notice'}>
      {saving.at === 'notSaved' && <p>{t('pageEditor.notSaved')}</p>}
      {saving.at === 'refused' && (
        <ServerSaid answer={saving.answer} refusals={WHEN_SAVING_A_DRAFT} numbers={WHEN_THE_RIGHT_IS_GONE} announce={false} />
      )}
      {saving.at === 'moved' && (
        <>
          <p>
            {saving.by === null || saving.by.savedAt === null
              ? t('pageEditor.movedAway')
              : t('pageEditor.movedOn', { name: String(saving.by.savedBy), when: formatMoment(saving.by.savedAt) })}
          </p>
          <p>{t('pageEditor.overwriteSays')}</p>
          <div className="page-window__bar">
            <button type="button" className="button" onClick={work.overwrite}>
              {t('pageEditor.overwrite')}
            </button>
            <button type="button" className="button button--secondary" onClick={work.load}>
              {t('pageEditor.load')}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** A row of a text as it reads by itself: one of a table is its cells, as the page reads them. */
function readable(row: string): string {
  const [block] = blocksOf(row)

  return block !== undefined && 'rows' in block
    ? block.rows
        .flat()
        .filter((cell) => cell !== '')
        .join(' · ')
    : row
}

type Row = { was: string; now: string; from: keyof typeof FROM }

/** Where a changed row comes from, which says what there is to check in it. */
const FROM = {
  translated: 'pageEditor.from.translated',
  person: 'pageEditor.from.person',
  version: 'pageEditor.from.version',
  machine: 'pageEditor.from.machine',
  serbian: 'pageEditor.from.serbian',
  dropped: 'pageEditor.from.dropped',
}

/** Everything a proposal changes in the English of the draft: the heading, the rows with other words, and the ones that go. */
function rowsOf({ en, headingChanged, changed, dropped }: Proposal): Row[] {
  const lines = en.body.split('\n')

  return [
    ...(headingChanged === null ? [] : [{ was: headingChanged.was ?? '', now: en.heading, from: headingChanged.from }]),
    ...changed.map(({ line, from, was }) => ({ was: readable(was ?? ''), now: readable(String(lines[line - 1])), from })),
    ...dropped.map((gone): Row => ({ was: readable(gone), now: '', from: 'dropped' })),
  ]
}

/**
 * THE HEADING AND THE TEXT OF THE OPEN SECTION, in the language being written, and over the English what it is behind
 * and the proposal of a translation (owner, 23.12.2026, „Prihvatam sve”: the machine proposes, a person reads it before
 * both languages come out together).
 */
function SectionFields({
  slug,
  section,
  language,
  work,
  onRead,
}: {
  slug: string
  section: Section
  language: Language
  work: PageDraft
  onRead: () => void
}) {
  const { t } = useI18n()
  const { key } = section
  const { change, taken } = work
  /* What the server said last of the English of it: read, or there is nothing to say yet. */
  const wasRead = work.draft.sections.find((one) => one.key === key)?.englishReviewed ?? true
  const [proposing, setProposing] = useState(false)
  const [refused, setRefused] = useState<Refusal | null>(null)
  const [nothing, setNothing] = useState(false)
  /* The English that stood before the proposal took its place. */
  const [old, setOld] = useState<Section | null>(null)
  /* What the proposal changes in it, row by row, for the person who has to read it. */
  const [fresh, setFresh] = useState<Row[]>([])
  const words = section[language]
  const english = language === 'en'

  /* WHAT A SAVE SAYS OF THE ENGLISH IT CARRIES (the contract with the server, 23.12.2026). The save that takes a proposal there
     says whose the proposal is, also where the writer corrected it before it went; every later word of his is a person's,
     and the server knows which lines nobody has read. And who said that he read the English and then went on with the
     Serbian has not read it against what the Serbian says now. */
  const type = (typed: Partial<Section['sr']>) =>
    change(
      withSection(key, (was) => ({
        ...was,
        [language]: { ...was[language], ...typed },
        englishOrigin: english && !taken.current.has(key) ? 'person' : was.englishOrigin,
        englishReviewed: was.englishReviewed && (english || wasRead),
      })),
    )

  const read = () => {
    change(withSection(key, (was) => ({ ...was, englishReviewed: true })))
    setOld(null)
    onRead()
  }

  async function propose(): Promise<void> {
    setProposing(true)
    setRefused(null)
    setNothing(false)

    /* The proposal is made of the saved draft, so what is typed goes there first; what stops that is said above. */
    const saved = await work.flush()

    if (saved !== null) {
      const answer = await askTheServer(theTranslationOf(slug), { revision: saved.revision, section: key })

      if (answer.got !== 'done') {
        setRefused(answer)
      } else if (!isProposal(answer.body)) {
        setRefused({ got: 'nothing' })
      } else if (rowsOf(answer.body).length === 0) {
        setNothing(true)
      } else {
        const { en, englishOrigin } = answer.body

        setOld(section)
        setFresh(rowsOf(answer.body))
        taken.current.add(key)
        change(withSection(key, (was) => ({ ...was, en, englishOrigin, englishReviewed: false })))
      }
    }

    setProposing(false)
  }

  const ofMore = fresh.some((row) => row.from !== 'translated')
  /* A proposal stays to be read until he says so, also where the server counts the section as reviewed already. */
  const asks = english && (old !== null || !section.englishReviewed || section.en.body.trim() === '')

  return (
    <>
      {asks && (
        <div className="page-window__notice">
          <p>{old === null ? t('pageEditor.outdated') : t(ofMore ? 'pageEditor.proposedOfMore' : 'pageEditor.proposed')}</p>
          <div className="page-window__bar">
            {old === null ? (
              <button
                type="button"
                className="button button--secondary"
                aria-disabled={proposing}
                onClick={() => {
                  if (!proposing) {
                    void propose()
                  }
                }}
              >
                {t('pageEditor.propose')}
              </button>
            ) : (
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  taken.current.delete(key)
                  change(
                    withSection(key, (was) => ({ ...was, en: old.en, englishOrigin: old.englishOrigin, englishReviewed: true })),
                  )
                  setOld(null)
                  onRead()
                }}
              >
                {t('pageEditor.keepOld')}
              </button>
            )}
            {section.en.body.trim() !== '' && (
              <button type="button" className="button button--secondary" aria-disabled={proposing} onClick={proposing ? undefined : read}>
                {t('pageEditor.reviewed')}
              </button>
            )}
          </div>
          <div role="status">
            {proposing && <p>{t('pageEditor.proposing')}</p>}
            {nothing && <p>{t('pageEditor.nothingProposed')}</p>}
            {refused !== null && <ServerSaid answer={refused} refusals={WHEN_PROPOSING} numbers={WHEN_IT_IS_GONE} announce={false} />}
          </div>
          {old !== null && (
            <details open className="page-editor__beside">
              <summary>{t('pageEditor.proposedRows', { count: fresh.length })}</summary>
              <ul className="page-findings__list">
                {fresh.map((row, at) => (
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
    </>
  )
}

function Discard({ work, onDone, onClose }: { work: PageDraft; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Refusal | null>(null)

  async function yes(): Promise<void> {
    setWorking(true)

    const answer = await work.discard()

    setWorking(false)

    if (answer.got === 'done') {
      onDone()
    } else {
      setRefused(answer)
    }
  }

  return (
    <Prompt
      title={t('pageEditor.discardTitle')}
      choices={[{ label: t('pageEditor.discard'), onChoose: () => void yes() }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('pageEditor.discardSays')}</p>
      <div role="status">
        {refused !== null && <ServerSaid answer={refused} refusals={WHEN_REPLACING_A_DRAFT} numbers={WHEN_IT_IS_GONE} />}
      </div>
    </Prompt>
  )
}
