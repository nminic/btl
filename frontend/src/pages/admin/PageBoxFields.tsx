import { Markdown } from '../../components/Markdown'
import type { References } from '../../components/references'
import { TextEditor } from '../../components/TextEditor'
import { useI18n } from '../../i18n/useI18n'
import { ServerSaid } from '../account/ServerSaid'
import type { Box, Language, Words } from './pageAnswers'
import { AN_ARTICLE, tied, typedIn, wasTyped, withNumbers, type Typed } from './pageBoxes'
import { HEADING, nameIn, PROPOSAL, TEXT_LABEL, type Outline } from './PageBoxParts'
import { differences } from './pageDiff'
import type { Row } from './pageDraftState'
import { ComparedText } from './PageReading'
import { HEADING_AT_MOST, SECTION_AT_MOST, THE_RULEBOOK, WHEN_IT_IS_GONE, WHEN_PROPOSING } from './pageWrites'
import type { PageDraft } from './usePageDraft'

export const NEXT = 'page-next-to-review'

/** Where a changed row comes from, which says what there is to check in it. */
const FROM: Record<Row['from'], string> = {
  translated: 'pageEditor.from.translated',
  person: 'pageEditor.from.person',
  version: 'pageEditor.from.version',
  machine: 'pageEditor.from.machine',
  serbian: 'pageEditor.from.serbian',
  dropped: 'pageEditor.from.dropped',
}

/** THE HEADING OF A BOX, with the number before it that the portal writes and nobody can type. */
export function HeadingField({
  id,
  box,
  language,
  outline,
  held,
  onType,
}: {
  id: string
  box: Box
  language: Language
  outline: Outline
  held: boolean
  onType: (heading: string) => void
}) {
  const { t } = useI18n()
  const number = outline.numbers.get(box.key)
  const named = t(box.level === 'article' ? 'pageEditor.articleHeading' : 'pageEditor.heading')
  /* The address of a section carries its number and its heading, and an article has none of its own. */
  const hint = outline.slug === THE_RULEBOOK && box.level === 'section' ? `${id}-hint` : undefined

  return (
    <div className="page-heading">
      <label className={number === undefined ? 'field__label' : 'page-heading__number'} htmlFor={id}>
        {number !== undefined && <span lang={language}>{box.level === 'article' ? `${AN_ARTICLE[language]} ${number}.` : `${number}.`} </span>}
        <span className={number === undefined ? undefined : 'visually-hidden'}>{named}</span>
      </label>
      <input
        id={id}
        className="field__control page-heading__words"
        lang={language}
        value={box[language].heading}
        maxLength={HEADING_AT_MOST}
        placeholder={named}
        readOnly={held}
        aria-describedby={hint}
        onChange={(typed) => onType(typed.target.value)}
      />
      {hint !== undefined && (
        <p id={hint} className="page-window__quiet page-heading__hint">
          {t('pageEditor.headingHint')}
        </p>
      )}
    </div>
  )
}

/**
 * THE HEADING AND THE TEXT OF THE OPEN BOX, in the language being written, and over the English what it is behind
 * and the proposal of a translation (owner, 23.12.2026, „Prihvatam sve”: the machine proposes, a person reads it before
 * both languages come out together). It holds nothing of the draft: what it draws is the draft's, so it is there after a look
 * at the Serbian and not there after the words were replaced.
 */
export function BoxFields({
  box,
  boxes,
  outline,
  references,
  work,
  before,
  next,
  headed,
  written,
  asText,
  onAsText,
  onOpen,
  onRead,
}: {
  box: Box
  boxes: readonly Box[]
  outline: Outline
  /** What its text may refer to, where the page has numbers. */
  references: References | undefined
  work: PageDraft
  /** The box as it stands in the version, where it is there. */
  before: Box | undefined
  /** The next one whose English waits to be read, where there is one. */
  next: Box | undefined
  /** Whether its heading is written here, or already over the articles of its section. */
  headed: boolean
  /** Whether it has a text to be written: a section may have none, and then only its articles follow. */
  written: boolean
  /** The numbers he typed here and said that they are no article of this page. */
  asText: readonly string[]
  onAsText: (said: string) => void
  onOpen: (box: string, language: Language) => void
  onRead: () => void
}) {
  const { t } = useI18n()
  const { slug, language, numbers } = outline
  const { key, level } = box
  const { run } = work
  const { asking = null, said = null, taken = null } = work.proposing[key] ?? {}
  const words = box[language]
  const english = language === 'en'
  const proposing = asking !== null
  const type = (typed: Partial<Words>) => run.does({ what: 'typed', key, language, words: typed })
  /* The Serbian went on after the proposal was made: another may be asked for beside the way back to the old English. */
  const behind = taken === null || taken.sr.heading !== box.sr.heading || taken.sr.body !== box.sr.body
  const ofMore = taken?.rows.some((row) => row.from !== 'translated') === true
  const asks = english && !box.englishReviewed
  /* A section that says nothing before its articles is read by its heading alone. */
  const canBeRead = box.en.body.trim() !== '' || (box.sr.body.trim() === '' && box.en.heading.trim() !== '')
  const numbered = (body: string) => withNumbers(body, numbers)

  return (
    <>
      {asks && (
        <div className="page-window__notice">
          <p id={PROPOSAL} tabIndex={-1}>
            {behind ? t(`pageEditor.unread.${level}`) : t(ofMore ? 'pageEditor.proposedOfMore' : 'pageEditor.proposed')}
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
                    <ComparedText pieces={differences(numbered(row.was), numbered(row.now))} language={language} />{' '}
                    <span className="page-diff__what">· {t(FROM[row.from])}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <details className="page-editor__beside">
            <summary>{t(`pageEditor.serbianText.${level}`)}</summary>
            <p lang="sr">
              <strong>{box.sr.heading}</strong>
            </p>
            <Markdown text={numbered(box.sr.body)} lang="sr" />
          </details>
        </div>
      )}

      {/* Beside the notice and not in it: a proposal may come to nothing over a box that has nothing to be read. */}
      {english && (
        <div role="status">
          {proposing && <p>{t('pageEditor.proposing')}</p>}
          {said?.at === 'nothing' && <p>{t('pageEditor.nothingProposed')}</p>}
          {said?.at === 'late' && <p>{t('pageEditor.proposalLate')}</p>}
          {said?.at === 'refused' && <ServerSaid answer={said.answer} refusals={WHEN_PROPOSING} numbers={WHEN_IT_IS_GONE} announce={false} />}
        </div>
      )}

      {headed && (
        <HeadingField
          id={HEADING}
          box={box}
          language={language}
          outline={outline}
          held={english && proposing}
          onType={(heading) => type({ heading })}
        />
      )}

      {written && (
        <div className="field">
          <span className="field__label" id={TEXT_LABEL} tabIndex={-1}>
            {t(level === 'article' ? 'pageEditor.articleText' : headed ? 'pageEditor.text' : 'pageEditor.introText')}
          </span>
          <TextEditor
            id="page-text"
            value={words.body}
            maxLength={SECTION_AT_MOST}
            leftId="page-text-left"
            labelledBy={TEXT_LABEL}
            describedBy="page-text-left"
            tables
            drawing={box.gallery ?? undefined}
            references={references}
            locked={english && proposing}
            onChange={(body) => type({ body })}
            onLeave={() => undefined}
          />
          <TypedByHand
            found={typedIn(slug, words.body, boxes, numbers).filter(
              (one) => !asText.includes(one.said) && (before === undefined || !wasTyped(one, before[language].body)),
            )}
            nameOf={(one) => nameIn(outline, one.box)}
            held={english && proposing}
            onAsText={(typed) => {
              onAsText(typed.said)
              document.getElementById(TEXT_LABEL)?.focus()
            }}
            onTie={(one) => {
              type({ body: tied(words.body, one) })
              document.getElementById(TEXT_LABEL)?.focus()
            }}
          />
        </div>
      )}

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
                {t('pageEditor.nextNamed', { section: nameIn(outline, next.key) })}
              </button>
            )
          )}
        </div>
      )}
    </>
  )
}

/**
 * „ČLANA 14” TYPED BY HAND DOES NOT FOLLOW THE ARTICLE (the plan of 25.12.2026): said under the text the moment it stands in
 * it, with one press that makes it follow. Or it stays as it is, which is right for the article of another document, and then
 * it is not asked about again while the window is open.
 */
function TypedByHand({
  found: [one],
  nameOf,
  held,
  onTie,
  onAsText,
}: {
  found: readonly Typed[]
  nameOf: (one: Typed) => string
  held: boolean
  onTie: (one: Typed) => void
  onAsText: (one: Typed) => void
}) {
  const { t } = useI18n()

  return (
    <div role="status" className={one === undefined ? undefined : 'page-window__notice page-typed'}>
      {one !== undefined && (
        <p>
          {t('pageEditor.typedByHand', { said: one.said })}{' '}
          <button type="button" className="page-table__action" aria-disabled={held} onClick={held ? undefined : () => onTie(one)}>
            {t('pageEditor.tie', { name: nameOf(one) })}
          </button>{' '}
          ·{' '}
          <button type="button" className="page-table__action" onClick={() => onAsText(one)}>
            {t('pageEditor.leaveAsText')}
          </button>
        </p>
      )}
    </div>
  )
}
