import { useState } from 'react'
import { Prompt } from '../../components/Prompt'
import { useI18n } from '../../i18n/useI18n'
import type { Box, Language } from './pageAnswers'
import { consequenceOf, groupOf, groupsOf, isWithin, leftWithout, movedTo, numbersOf, placeOf, placesThatReferTo, type Place } from './pageBoxes'
import { nameIn, type Outline } from './PageBoxParts'
import { NumbersMoved } from './PageReading'

const SECTION = 'page-move-section'
const AFTER = 'page-move-after'
const AT_THE_START = ''

/** What becomes of the others: the one that is moved is said by itself. */
const ofTheOthers = (all: ReturnType<typeof consequenceOf>, its: number | undefined) => ({
  ...all,
  runs: all.runs.filter(({ level, was }) => level !== 'article' || was[0] !== its || was[1] !== its),
})

/**
 * „PREMESTI U DRUGU SEKCIJU” (the plan of 25.12.2026): the section and the place in it, and before he presses, which number
 * the article gets and what becomes of the others.
 */
export function MoveABox({
  box,
  boxes,
  outline,
  onMove,
  onClose,
}: {
  box: Box
  boxes: readonly Box[]
  outline: Outline
  /** The place in the list the others make. */
  onMove: (place: number) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { slug, language } = outline
  const others = leftWithout(boxes, box.key)
  const groups = groupsOf(others)
  const before = boxes[placeOf(boxes, box.key) - 1]
  const [to, setTo] = useState(String(groupOf(groupsOf(boxes), box.key)?.section.key))
  const [after, setAfter] = useState(before?.level === 'article' ? before.key : AT_THE_START)
  const articles = groups.flatMap((one) => (one.section.key === to ? one.articles : []))
  const place = placeOf(others, after === AT_THE_START ? to : after) + 1
  const moved = movedTo(boxes, box.key, place)
  const number = numbersOf(slug, moved).get(box.key)
  const stays = moved.every((one, at) => one === boxes[at])
  const name = nameIn(outline, box.key)

  return (
    <Prompt
      title={t('pageMove.title', { name })}
      choices={[{ label: t('pageMove.yes'), onChoose: () => (stays ? onClose() : onMove(place)) }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
    >
      <div className="page-move">
        <div className="field">
          <label className="field__label" htmlFor={SECTION}>
            {t('pageMove.section')}
          </label>
          <select
            id={SECTION}
            className="field__control"
            lang={language}
            value={to}
            onChange={({ target }) => {
              const last = groupOf(groups, target.value)?.articles.at(-1)
  
              setTo(target.value)
              /* After the last of that section, which is where an article that comes from elsewhere is put most often. */
              setAfter(last?.key ?? AT_THE_START)
            }}
          >
            {groups.map(({ section }) => (
              <option key={section.key} value={section.key}>
                {nameIn(outline, section.key)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor={AFTER}>
            {t('pageMove.place')}
          </label>
          <select id={AFTER} className="field__control" value={after} onChange={({ target }) => setAfter(target.value)}>
            <option value={AT_THE_START}>{t('pageMove.atTheStart')}</option>
            {articles.map((one) => (
              <option key={one.key} value={one.key}>
                {t('pageMove.after', { number: Number(outline.numbers.get(one.key)), title: one[language].heading.trim() || t('pageEditor.noHeading') })}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p role="status">
        {stays ? (
          t('pageMove.stays')
        ) : (
          <>
            {t('pageMove.willBe', { number: Number(number) })} <NumbersMoved {...ofTheOthers(consequenceOf(slug, boxes, moved), outline.numbers.get(box.key))} will />
          </>
        )}
      </p>
    </Prompt>
  )
}

/** One place, said by the box it is in and its words. */
function Places({ places, outline }: { places: readonly Place[]; outline: Outline }) {
  const { t } = useI18n()

  return (
    <ul className="page-findings__list">
      {places.map(({ box, language, quote }, at) => (
        <li key={at} lang={language}>
          {t('pageDelete.place', { name: nameIn(outline, box.key), quote })}
        </li>
      ))}
    </ul>
  )
}

/** Whether two lists are the same boxes as often: one sentence then says that the English is as the Serbian. */
const alike = (one: readonly Place[], other: readonly Place[]): boolean => one.map(({ box }) => box.key).join() === other.map(({ box }) => box.key).join()

/**
 * „OBRIŠI ČLAN” (the plan of 25.12.2026): every place of the text that refers to it is named before he presses, because each
 * of them has to be put right before the page can be published. In both languages: a place that only the English has stops
 * the publication as well.
 */
export function DeleteABox({
  box,
  boxes,
  outline,
  sr: serbian,
  en: english,
  onDelete,
  onClose,
}: {
  box: Box
  boxes: readonly Box[]
  outline: Outline
  /** The names in each language, for the places its text has. */
  sr: Outline
  en: Outline
  onDelete: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const goes = isWithin(boxes, box.key)
  const inIt = boxes.filter((one) => one !== box && goes(one)).length
  const placesIn = (language: Language) => placesThatReferTo(boxes, goes, language, outline.numbers)
  const [sr, en] = [placesIn('sr'), placesIn('en')]
  const same = alike(sr, en)
  const kind = box.level === 'article' ? 'article' : 'section'
  const drawing = boxes.some((one) => goes(one) && one.gallery !== null)

  return (
    <Prompt
      title={t('pageDelete.title', { name: nameIn(outline, box.key) })}
      choices={[{ label: t(`pageDelete.yes.${kind}`), onChoose: onDelete }]}
      decline={t('admin.form.keep')}
      onDecline={onClose}
    >
      {inIt > 0 && <p>{t('pageDelete.withArticles', { count: inIt })}</p>}
      {sr.length > 0 && (
        <>
          <p>{t(`pageDelete.refer.${inIt > 0 ? 'within' : kind}`, { count: sr.length })}</p>
          <Places places={sr} outline={serbian} />
        </>
      )}
      {en.length > 0 && (same ? <p>{t('pageDelete.sameInEnglish')}</p> : <p>{t(sr.length > 0 ? 'pageDelete.referEnglish' : 'pageDelete.referOnlyEnglish', { count: en.length })}</p>)}
      {en.length > 0 && !same && <Places places={en} outline={english} />}
      {drawing && <p>{t('pageDelete.drawing')}</p>}
      <p>
        {sr.length + en.length > 0 && `${t('pageDelete.stopsPublishing')} `}
        {t('pageDelete.inForce')}
      </p>
    </Prompt>
  )
}
