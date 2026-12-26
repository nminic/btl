import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Prompt } from '../../components/Prompt'
import type { References } from '../../components/references'
import { readAs } from '../../data/shape'
import type { PageInBrief } from '../../data/types'
import { formatMoment, formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { ServerSaid } from '../account/ServerSaid'
import { BlocksLeaving } from './BlocksLeaving'
import { isDraft, type Box, type Draft, type Language, type WholeVersion } from './pageAnswers'
import {
  consequenceOf,
  groupOf,
  groupsOf,
  hasArticles,
  isEmpty,
  isReferredTo,
  isNumbered,
  isWithin,
  leadNowhere,
  leftWithout,
  movedTo,
  newBox,
  numbersOf,
  placeOf,
  putIn,
  stepsOf,
  type Consequence,
  type Level,
} from './pageBoxes'
import { BoxFields, HeadingField, NEXT } from './PageBoxFields'
import {
  Adder,
  arrowAt,
  Arrows,
  ClosedBox,
  entryOf,
  HEADING,
  nameIn,
  OPEN_BOX,
  outlineOf,
  PageList,
  PagePicker,
  PROPOSAL,
  Signature,
  TEXT_LABEL,
  type Way,
} from './PageBoxParts'
import { DeleteABox, MoveABox } from './PageBoxWindows'
import type { DraftEvent } from './pageDraftState'
import { LanguageSwitch, NumbersMoved } from './PageReading'
import {
  HEADING_AT_MOST,
  theDraftOf,
  theDraftsHaveChanged,
  WHEN_REPLACING_A_DRAFT,
  WHEN_SAVING_A_DRAFT,
  WHEN_THE_RIGHT_IS_GONE,
} from './pageWrites'
import type { PageDraft } from './usePageDraft'
import { useKnownWrite } from './useKnownWrite'
import { WriteSaid } from './WriteSaid'

const SAID = 'page-said'
const TITLE = 'page-title'
const SECTION_HEADING = 'page-section-heading'
const ADD = 'page-add'
/** „Učitaj sačuvano”, the one button that does not take back what it began. */
export const LOADS = 'page-load'

/** What he did last to the order of the boxes, said beside the box it is about until he does something else to it. */
type Done = {
  words: string
  consequence: Consequence
  /** The box it is said over, and `undefined` in words where the page has none left. */
  over: string
  /** What takes it back, and which box is open then. */
  back: { does: DraftEvent; opens: string }
  /** Only while nothing is written in what he added: what takes that back is „Obriši”, which asks. */
  whileEmpty: string | null
}

/**
 * „UREĐIVANJE” (the plan of 23.12.2026, and of 25.12.2026 for the boxes): the title of a page and its boxes in both of its
 * languages, one box open at a time, saved by itself. On the rulebook a box is an article and the articles of one section are
 * seen together; on the other pages it is a numbered section and all of them are. No number is typed anywhere: it follows from
 * where a box stands (owner, 25.12.2026), and what each act does to the numbers is said where it was done.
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
  /** The key of the open box, or null where the page has none. */
  place: string | null
  onPlace: (place: string | null) => void
  /** Opens a box in that language, with the focus where its writing begins. */
  onOpen: (box: string, language: Language) => void
  onReview: () => void
  onDone: (words: string) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { slug, title } = page
  const { draft, words, run } = work
  const { boxes } = words
  const [asking, setAsking] = useState<'back' | 'discard' | 'close' | { act: 'delete' | 'move'; key: string } | null>(null)
  const [waiting, setWaiting] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  /* What a reader who sees nothing is told of it. */
  const [told, setTold] = useState('')
  const [asText, setAsText] = useState<readonly string[]>([])
  /* The section he said he wants to write something in before its articles. */
  const [intro, setIntro] = useState<string | null>(null)
  const empty = t('pageEditor.noHeading')

  /* THE NAMES AND NUMBERS ARE MADE AGAIN ONLY WHEN ONE OF THEM IS ANOTHER ONE: every closed box is drawn from them. */
  const shape = JSON.stringify(boxes.map((one) => [one.key, one.level, one.sr.heading, one.en.heading]))
  const [sr, en] = useMemo(() => {
    const read = boxes
    const numbers = numbersOf(slug, read)
    const groups = groupsOf(read)

    return [outlineOf(slug, read, groups, numbers, 'sr', empty), outlineOf(slug, read, groups, numbers, 'en', empty)]
    /* `shape` is everything of the boxes that is read here. */
    // oxlint-disable-next-line react/exhaustive-deps
  }, [slug, shape, empty])
  const outline = language === 'sr' ? sr : en
  const references = useMemo<References | undefined>(
    () => (isNumbered(slug) ? { kind: hasArticles(slug) ? 'article' : 'section', targets: outline.targets } : undefined),
    [slug, outline],
  )
  const groups = groupsOf(boxes)
  /* The first one where the open one is there no more: the draft of another person need not have it. */
  const group = groupOf(groups, place) ?? groups[0]
  const open = boxes.find((one) => one.key === place) ?? (group === undefined ? undefined : boxes.find((one) => one.key === entryOf(group)))
  const at = open === undefined ? 0 : placeOf(boxes, open.key)

  /* A section whose words before its articles are taken out keeps the box they were in while it is open. */
  if (open !== undefined && open.level === 'section' && intro !== open.key && (open.sr.body.trim() !== '' || open.en.body.trim() !== '')) {
    setIntro(open.key)
  }

  /* WHERE THE FOCUS GOES ONCE THE WINDOW IS DRAWN AGAIN, when what had it is gone or has moved. */
  /* State and not a ref: it is drawn together with what it points at, and an effect left over from the drawing before
     could take a ref for its own and look for what is not there yet. */
  const [aim, setAim] = useState<{ at: string } | null>(null)

  /* THE BOX THAT OPENS COMES INTO SIGHT, and its row in the list with it: the one that closed over it was as long as its text.
     Before the focus, which is then where the eye already is. A window that has just come up at the first of them stays at its
     top, where its title and the two languages are. */
  const opened = open?.key
  const first = groups[0]
  const seen = useRef(first === undefined ? undefined : entryOf(first))

  useEffect(() => {
    if (seen.current === opened) {
      return
    }

    seen.current = opened
    document.querySelector('.page-editor__sections [aria-current]')?.scrollIntoView?.({ block: 'nearest' })
    document.getElementById(OPEN_BOX)?.scrollIntoView?.({ block: 'nearest' })
  }, [opened])

  useEffect(() => {
    if (aim !== null) {
      document.getElementById(aim.at)?.focus()
    }
  }, [aim])

  /* THE BUTTON THAT ASKED FOR A PROPOSAL LEAVES WHEN IT COMES, and the focus with it. It goes to what is said of the
     proposal and not to the button that stands there now, which throws it away: a second Enter would. */
  const proposal = open === undefined ? undefined : work.proposing[open.key]?.taken

  useEffect(() => {
    if (document.activeElement === document.body) {
      document.getElementById(PROPOSAL)?.focus()
    }
  }, [proposal])

  /* THE ENGLISH THAT WAITS TO BE READ, beginning after the one that is open: publishing refuses the page while there is any
     (PDL, 24.12.2026), so one press goes from each to the next. */
  const from = language === 'en' ? at + 1 : at
  const toReview = [...boxes.slice(from), ...boxes.slice(0, from)].filter((one) => !one.englishReviewed)
  const [next] = toReview
  const changed = new Set(draft.changes.filter((one) => one.what === 'changed').map((one) => one.section))
  const added = new Set([
    ...draft.changes.filter((one) => one.what === 'new').map((one) => one.section),
    ...(base === null ? [] : boxes.filter((one) => !base.boxes.some(({ key }) => key === one.key)).map((one) => one.key)),
  ])
  const astray = new Set(isNumbered(slug) ? leadNowhere(boxes).map((one) => one.key) : [])

  /** What the list says of these beside their name: of one box by itself, or of a whole section that is closed. */
  const marksOf = (these: readonly Box[]): string[] => {
    const [one, more] = these
    const waits = these.filter((box) => !box.englishReviewed).length

    return [
      ...(more === undefined && one !== undefined && added.has(one.key)
        ? [t(one.level === 'article' ? 'pageEditor.newArticle' : 'pageEditor.new')]
        : these.some(({ key }) => added.has(key) || changed.has(key))
          ? [t('pageEditor.changed')]
          : []),
      ...(waits === 0 ? [] : [more === undefined ? t('pageEditor.toReview') : t('pageTable.toReview', { count: waits })]),
      ...(these.some(({ key }) => astray.has(key)) ? [t('pageEditor.leadsNowhere')] : []),
    ]
  }

  /** Opens a box from another one, with the focus where its writing begins. */
  const go = useCallback(
    (key: string): void => {
      onPlace(key)
      setAim({ at: HEADING })
    },
    [onPlace],
  )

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

  /** Another order of the boxes, with what it does to the numbers said beside the box, and what takes it back. */
  function arrange(
    does: DraftEvent,
    after: readonly Box[],
    { said, over, back, whileEmpty = null }: { said: string; over: string; back: Done['back']; whileEmpty?: string | null },
  ): void {
    const consequence = consequenceOf(slug, boxes, after)

    run.does(does)
    setAsking(null)
    setTold(said)
    setDone({ words: said, consequence, over, back, whileEmpty })
  }

  /** „Član 9. Povraćaj”, by the number it has once the boxes stand so. */
  const named = (sentence: string, key: string, after: readonly Box[]): string => {
    const box = after.find((one) => one.key === key)
    const number = numbersOf(slug, after).get(key)
    const heading = box?.[language].heading.trim() || empty

    return t(`pageNumbers.${sentence}.${number === undefined ? 'plain' : box?.level === 'article' ? 'article' : 'section'}`, { number: number ?? 0, title: heading })
  }

  function move(key: string, to: number): void {
    const after = movedTo(boxes, key, to)

    arrange({ what: 'movedTo', key, place: to }, after, {
      said: named('moved', key, after),
      over: key,
      back: { does: { what: 'movedTo', key, place: placeOf(boxes, key) }, opens: String(opened) },
    })
  }

  function step(of: 'section' | 'box', key: string, way: Way, to: number): void {
    setAim({ at: arrowAt(of, way) })
    move(key, to)
  }

  function add(level: Level, to: number): void {
    const key = crypto.randomUUID()
    const after = putIn(boxes, [newBox(key, level)], to)

    arrange({ what: 'added', key, level, place: to }, after, {
      said: named('added', key, after),
      over: key,
      back: { does: { what: 'removed', key }, opens: String(opened) },
      whileEmpty: key,
    })
    go(key)
  }

  function remove(gone: Box): void {
    const goes = isWithin(boxes, gone.key)
    const its = boxes.filter(goes)
    const after = leftWithout(boxes, gone.key)
    const to = placeOf(boxes, gone.key)
    /* The one after it of its own kind, else the one before it, which for the only article of a section is the section. */
    const beside = after[to]?.level === gone.level ? after[to] : after[to - 1]
    const group = groupOf(groupsOf(after), beside?.key ?? null)
    const opens = beside === undefined || group === undefined ? undefined : gone.level === 'article' ? beside.key : entryOf(group)

    arrange({ what: 'removed', key: gone.key }, after, {
      said: named('removed', gone.key, boxes),
      over: String(opens),
      back: { does: { what: 'putBack', boxes: its, place: to }, opens: gone.level === 'article' ? gone.key : String(opened) },
    })
    onPlace(opens ?? null)
    setAim({ at: opens === undefined ? ADD : HEADING })
  }

  function takeBack({ does, opens }: Done['back']): void {
    run.does(does)
    setDone(null)
    setTold(t('pageNumbers.takenBack'))
    go(opens)
  }

  const before = open === undefined ? undefined : base?.boxes.find((one) => one.key === open.key)
  const asked = typeof asking === 'object' && asking !== null ? asking : null
  const about = asked === null ? undefined : boxes.find((one) => one.key === asked.key)
  const articles = hasArticles(slug)
  const nameOf = (key: string): string => nameIn(outline, key)

  /** What he did last, over the box it is about. */
  const said = (key: string) => {
    if (done === null || done.over !== key) {
      return null
    }

    const added = done.whileEmpty === null ? undefined : boxes.find((one) => one.key === done.whileEmpty)
    const goesBack = done.whileEmpty === null || (added !== undefined && isEmpty(added))

    return (
      <div className="page-window__notice page-moved">
        <p>
          <strong>{done.words}</strong> <NumbersMoved {...done.consequence} />{' '}
          {goesBack && (
            <button
              type="button"
              className="page-table__action"
              onClick={() =>
                /* Somebody refers to the new box already: the question that deletes it names those places. */
                added !== undefined && isReferredTo(boxes, added.key) ? setAsking({ act: 'delete', key: added.key }) : takeBack(done.back)
              }
            >
              {t('pageNumbers.takeBack')}
            </button>
          )}
        </p>
      </div>
    )
  }

  /** The box that is open, with everything that can be done to it. */
  const drawnOpen = (box: Box) => {
    const isSection = box.level === 'section'
    const headed = !(articles && isSection)
    const says = !isSection || !articles || intro === box.key || box.gallery !== null || box.sr.body.trim() !== '' || box.en.body.trim() !== ''
    const canGoBack = changed.has(box.key) && before !== undefined
    const isNew = added.has(box.key)

    /* A section that says nothing before its articles has no box of its own, only the way to one. */
    return (
      <div key={box.key} id={OPEN_BOX} className={`page-box page-box--open${isNew ? ' page-box--new' : ''}`}>
        {headed && isNew && <p className="page-editor__mark page-box__new">{t(isSection ? 'pageEditor.new' : 'pageEditor.newArticle')}</p>}
        <BoxFields
          key={`${box.key} ${language}`}
          box={box}
          boxes={boxes}
          outline={outline}
          references={references}
          work={work}
          before={before}
          next={next}
          headed={headed}
          written={says}
          asText={asText.filter((one) => one.startsWith(`${box.key} `)).map((one) => one.slice(box.key.length + 1))}
          onAsText={(typed) => setAsText([...asText, `${box.key} ${typed}`])}
          onOpen={onOpen}
          onRead={() => {
            setAim({ at: next === undefined || next === box ? HEADING : NEXT })
          }}
        />
        {!says && (
          <button
            type="button"
            className="page-table__action"
            onClick={() => {
              setIntro(box.key)
              setAim({ at: TEXT_LABEL })
            }}
          >
            {t('pageEditor.addIntro')}
          </button>
        )}
        {(headed || canGoBack) && (
          <div className="page-editor__acts">
            {headed && (
              <Arrows
                of="box"
                name={nameOf(box.key)}
                steps={stepsOf(boxes, box.key)}
                onMove={(way, to) => step('box', box.key, way, to)}
              />
            )}
            {!isSection && (
              <button type="button" className="page-table__action" onClick={() => setAsking({ act: 'move', key: box.key })}>
                {t('pageEditor.moveElsewhere')}
              </button>
            )}
            {canGoBack && (
              <button type="button" className="page-table__action" onClick={() => setAsking('back')}>
                {t(`pageEditor.back.${box.level}`, { number: draft.basedOn })}
              </button>
            )}
            {headed && (
              <button
                type="button"
                className="page-table__action page-table__action--danger"
                onClick={() => setAsking({ act: 'delete', key: box.key })}
              >
                {t(isSection ? 'pageEditor.delete' : 'pageEditor.deleteArticle')}
              </button>
            )}
          </div>
        )}
      </div>
    )
  }

  const drawn = (box: Box) =>
    box === open ? (
      drawnOpen(box)
    ) : (
      <ClosedBox key={box.key} box={box} title={nameOf(box.key)} marks={marksOf([box]).join(' · ')} outline={outline} onOpen={go} />
    )

  /** One section of the rulebook: its heading, what it says before its articles, and them. */
  const drawnGroup = ({ section, articles: its }: NonNullable<typeof group>) => {
    const isOpen = section === open
    const says = section.gallery !== null || section[language].body.trim() !== '' || (language === 'en' && !section.englishReviewed)

    return (
      <>
        <div className="page-section">
          <HeadingField
            id={isOpen ? HEADING : SECTION_HEADING}
            box={section}
            language={language}
            outline={outline}
            held={language === 'en' && (work.proposing[section.key]?.asking ?? null) !== null}
            onType={(heading) => run.does({ what: 'typed', key: section.key, language, words: { heading } })}
          />
          <div className="page-section__acts">
            <Arrows
              of="section"
              name={nameOf(section.key)}
              steps={stepsOf(boxes, section.key)}
              onMove={(way, to) => step('section', section.key, way, to)}
            />
            <button
              type="button"
              className="page-table__action page-table__action--danger"
              onClick={() => setAsking({ act: 'delete', key: section.key })}
            >
              {t('pageEditor.delete')}
            </button>
          </div>
        </div>
        {said(section.key)}
        {isOpen ? (
          drawnOpen(section)
        ) : says ? (
          <ClosedBox
            box={section}
            title={t(section[language].body.trim() === '' && section.gallery === null ? 'pageEditor.heading' : 'pageEditor.introText')}
            marks={marksOf([section]).join(' · ')}
            outline={outline}
            onOpen={go}
          />
        ) : (
          <button
            type="button"
            className="page-table__action"
            onClick={() => {
              setIntro(section.key)
              onPlace(section.key)
              setAim({ at: TEXT_LABEL })
            }}
          >
            {t('pageEditor.addIntro')}
          </button>
        )}
        <Adder level="article" after={null} onAdd={() => add('article', placeOf(boxes, section.key) + 1)} />
        {its.map((one) => (
          <div key={one.key} className="page-editor__item">
            {said(one.key)}
            {drawn(one)}
            <Adder level="article" after={nameOf(one.key)} onAdd={() => add('article', placeOf(boxes, one.key) + 1)} />
          </div>
        ))}
        {section === groups.at(-1)?.section && <Signature slug={slug} language={language} />}
      </>
    )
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

                /* What he did to the order of the text that is gone is not said over the one that came. */
                if (loaded === true) {
                  setDone(null)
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

          <p className="visually-hidden" role="status">
            {told}
          </p>

          <div className="page-editor">
            {group !== undefined && open !== undefined && (
              <PagePicker groups={groups} outline={outline} group={group} marksOf={marksOf} onOpen={onPlace} />
            )}
            <div className="page-editor__contents">
              {group !== undefined && open !== undefined && (
                <PageList groups={groups} outline={outline} group={group} open={open.key} marksOf={marksOf} onOpen={onPlace} />
              )}
              <button type="button" id={ADD} className="page-table__action page-editor__add" onClick={() => add('section', boxes.length)}>
                {t('pageEditor.add')}
              </button>
            </div>

            {/* The last one is gone, and there is no box to say it over. */}
            {open === undefined && said(String(open))}

            {group !== undefined && (
              <div className="page-editor__section">
                {articles ? (
                  drawnGroup(group)
                ) : (
                  <>
                    <Adder level="section" after={null} onAdd={() => add('section', 0)} />
                    {boxes.map((one) => (
                      <div key={one.key} className="page-editor__item">
                        {said(one.key)}
                        {drawn(one)}
                        <Adder level="section" after={nameOf(one.key)} onAdd={() => add('section', placeOf(boxes, one.key) + 1)} />
                      </div>
                    ))}
                    <Signature slug={slug} language={language} />
                  </>
                )}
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

      {asked?.act === 'move' && about !== undefined && (
        <MoveABox
          box={about}
          boxes={boxes}
          outline={outline}
          onMove={(to) => {
            setAim({ at: HEADING })
            move(about.key, to)
          }}
          onClose={() => setAsking(null)}
        />
      )}

      {asked?.act === 'delete' && about !== undefined && (
        <DeleteABox box={about} boxes={boxes} outline={outline} sr={sr} en={en} onDelete={() => remove(about)} onClose={() => setAsking(null)} />
      )}

      {asking === 'back' && open !== undefined && before !== undefined && (
        <Prompt
          title={t(`pageEditor.backTitle.${open.level}`, { number: draft.basedOn })}
          choices={[
            {
              label: t('pageEditor.backYes'),
              onChoose: () => {
                run.does({ what: 'takenBack', key: open.key, box: before })
                setAim({ at: HEADING })
                setAsking(null)
              },
            },
          ]}
          decline={t('admin.form.keep')}
          onDecline={() => setAsking(null)}
        >
          <p>{t('pageEditor.backSays', { section: nameOf(open.key) })}</p>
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
