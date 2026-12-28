import { useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Prompt } from '../../components/Prompt'
import { Datum } from '../../components/TwoLines'
import type { RosterRow, RosterShirtFile } from '../../data/types'
import { formatMoment, formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer } from '../account/askTheServer'
import { Said, useOneAtATime } from './RosterWindows'
import {
  changedSinceTheFile,
  columnsOfTheFile,
  shirtIn,
  shirtsBySize,
  takenBackIn,
  waitingForAShirt,
  WHEN_GIVING_A_SHIRT,
  writtenAt,
  type ShirtChange,
  type ShirtsOfASize,
} from './rosterShirts'
import { saveFile, shirtsWorkbook } from './shirtsWorkbook'
import './RosterShirtParts.css'

/** The two words under the head „Majica”, each over its own box. A box says its word itself, so a reader is not told twice. */
export function RosterShirtHeads() {
  const { t } = useI18n()

  return (
    <span className="roster-shirt__heads" aria-hidden="true">
      <span>{t('rosterScreen.shirt.headOrdered')}</span>
      <span>{t('rosterScreen.shirt.headGiven')}</span>
    </span>
  )
}

/**
 * THE TWO BOXES OF THE COLUMN „MAJICA” (owner, 28.12.2026: „dva checkboxa, prvi da govori da li je majica naručena, a drugi
 * da li je predata”). Each writes at once, as the box for Viber beside it does, and a second press takes a mistake back.
 * Not drawn for whoever does not hold the chosen season.
 *
 * <p>„Naručena” stays pressable while the shirt is given, and the press is answered with why it does not come off: a box
 * switched off would say nothing.
 */
export function RosterShirtBoxes({
  row,
  season,
  onShirt,
}: {
  row: RosterRow
  season: number
  onShirt: (row: RosterRow, season: number, change: ShirtChange) => void
}) {
  const { t } = useI18n()
  const says = useShirtWords()
  const standing = shirtIn(row, season)

  if (standing === null) {
    return null
  }

  const words = says(row, season)
  const box = (which: 'ordered' | 'given', checked: boolean, held: boolean, asks: (checked: boolean) => ShirtChange) => (
    <label className="roster__box roster-shirt__box">
      <input
        type="checkbox"
        checked={checked}
        aria-disabled={held ? true : undefined}
        aria-label={`${t(`rosterScreen.shirt.${which}Box`, { season, size: standing.size, name: `${row.firstName} ${row.lastName}` })}, ${words}`}
        onChange={(event) => onShirt(row, season, asks(event.target.checked))}
      />
      <span className="roster-shirt__word" aria-hidden="true">
        {t(`rosterScreen.shirt.${which}Word`)}
      </span>
    </label>
  )

  return (
    <span className="roster-shirt__boxes">
      {box('ordered', standing.state !== 'none', standing.state === 'given', (ordered) => ({ ordered }))}
      {box('given', standing.state === 'given', false, (given) => ({ given }))}
    </span>
  )
}

/** The size under the boxes, and beside an ordered one his size of today where he has changed it since. */
export function RosterShirtSize({ row, season }: { row: RosterRow; season: number }) {
  const { t } = useI18n()
  const says = useShirtWords()
  const standing = shirtIn(row, season)

  return standing === null ? null : (
    <Datum whole={`${standing.size} · ${says(row, season)}`}>
      <span className="roster-shirt__size-word">{`${t('rosterScreen.shirt.size')} `}</span>
      <span className="roster-shirt__size">{standing.size}</span>
      {standing.state !== 'none' && standing.now !== standing.size && (
        <span className="roster-shirt__now">{` · ${t('rosterScreen.shirt.now', { size: standing.now })}`}</span>
      )}
    </Datum>
  )
}

/** „nije naručena”, or „naručena 05.01.2027. · Milena Savić · predata 10.01.2027. · Nikola Minić”, and his size of today. */
function useShirtWords(): (row: RosterRow, season: number) => string {
  const { t } = useI18n()

  return (row, season) => {
    const standing = shirtIn(row, season)

    if (standing === null || standing.state === 'none') {
      return t('rosterScreen.shirt.notOrdered')
    }

    const { shirt } = standing

    return [
      t('rosterScreen.shirt.orderedOn', { day: formatNumericDate(shirt.orderedOn), who: shirt.orderedBy }),
      standing.state === 'given'
        ? t('rosterScreen.shirt.givenOn', { day: formatNumericDate(standing.shirt.givenOn), who: standing.shirt.givenBy })
        : t('rosterScreen.shirt.notGiven'),
      ...(standing.now === standing.size ? [] : [t('rosterScreen.shirt.now', { size: standing.now })]),
    ].join(' · ')
  }
}

/** The line „Majica 2027” of the page of a competitor: the size, and when and by whom it was ordered and given. */
export function RosterShirtLine({ row, season }: { row: RosterRow; season: number }) {
  const { t } = useI18n()
  const says = useShirtWords()
  const standing = shirtIn(row, season)

  return standing === null ? null : (
    <>
      <dt>{t('rosterScreen.shirt.line', { season })}</dt>
      <dd>{`${standing.size} · ${says(row, season)}`}</dd>
    </>
  )
}

/**
 * „MAJICE”: how many men's and women's shirts of every size wait to be ordered and were ordered, and how many were given
 * (owner, 28.12.2026). Counted over the whole list the screen already holds, whatever the search and the filters leave.
 *
 * <p><b>The file, the question and the request are the one count on the screen</b>: „Preuzmi Excel” writes these numbers,
 * and „Označi kao naručene” names these members in these sizes, men's or women's. A member who has joined since is not among them, and where
 * one of them has changed the server writes nothing and says so, and the list is read again ({@link onChanged}).
 *
 * <p><b>The question says when the file was taken and what has changed since</b>, whoever took it and wherever: the file is
 * sent to the maker, and the order is written down when he answers, so by then this window was closed and opened again. The
 * server keeps the numbers that were in it ({@link file}), and nobody's name among them.
 */
export function RosterShirtsWindow({
  rows,
  season,
  file,
  onChanged,
  onClose,
}: {
  rows: readonly RosterRow[]
  season: number
  /** The last file of this season, while no order was written down after it. */
  file: RosterShirtFile | undefined
  /** Asks for the list again, the window staying where it is. */
  onChanged: () => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const { working, refused, send } = useOneAtATime()
  const [asking, setAsking] = useState(false)
  const [said, setSaid] = useState<string | null>(null)
  /** The order this window has just written down, while it can be taken back. */
  const [written, setWritten] = useState<{ at: string; count: number } | null>(null)
  const acts = useRef<HTMLDivElement>(null)
  const whyId = useId()

  const sizes = shirtsBySize(rows, season)
  const waiting = waitingForAShirt(rows, season)
  const sum = (of: (one: ShirtsOfASize) => number) => sizes.reduce((all, one) => all + of(one), 0)
  const total: Omit<ShirtsOfASize, 'size'> = {
    waiting: { M: sum((one) => one.waiting.M), F: sum((one) => one.waiting.F) },
    ordered: { M: sum((one) => one.ordered.M), F: sum((one) => one.ordered.F) },
    given: sum((one) => one.given),
  }
  const count = waiting.length
  const nobody = count + total.ordered.M + total.ordered.F === 0

  /* THE FOCUS STAYS IN THE WINDOW when the button that was pressed is replaced by others (WCAG 2.2, 2.4.3): on the box
     that holds them, which is always there. Once they are drawn, so what is brought into sight on a telephone is the
     question and its answers. */
  function now(next: { asking?: boolean; said?: string | null; written?: { at: string; count: number } | null }) {
    flushSync(() => {
      setAsking(next.asking ?? false)
      setSaid(next.said ?? null)
      setWritten(next.written ?? null)
    })
    acts.current?.focus()
  }

  function download() {
    const line = (name: string, one: Record<'M' | 'F', number>) => ({ name, men: one.M, women: one.F })

    write('/api/roster/shirts/file', { season, ...columnsOfTheFile(sizes) }, () => {
      saveFile(
        shirtsWorkbook(
          t('rosterScreen.shirt.sheet', { season }),
          [t('rosterScreen.shirt.size'), t('rosterScreen.shirt.men'), t('rosterScreen.shirt.women')],
          sizes.map((one) => line(one.size, one.waiting)),
          line(t('rosterScreen.shirt.all'), total.waiting),
        ),
        t('rosterScreen.shirt.file', { season }),
      )
      setSaid(t('rosterScreen.shirt.downloaded', { count }))
      setWritten(null)
    })
  }

  /** Sends one of the three, and reads the list again whatever came back: a refusal says the numbers here are old. */
  function write(path: string, body: object, done: (body: unknown) => void) {
    send(
      async () => {
        const answer = await askTheServer(path, body)

        onChanged()

        /* What is read may leave nobody to order for, and the button that was pressed goes with the question. */
        if (answer.got !== 'done') {
          acts.current?.focus()
        }

        return answer
      },
      WHEN_GIVING_A_SHIRT,
      done,
    )
  }

  function order() {
    write('/api/roster/shirts/order', { season, shirts: waiting }, (body) => {
      const at = writtenAt(body)

      now({ said: t('rosterScreen.shirt.done', { count }), written: at === null ? null : { at, count } })
    })
  }

  function undo(one: { at: string; count: number }) {
    write('/api/roster/shirts/order/undo', { season, at: one.at }, (body) => {
      const shirts = takenBackIn(body) ?? one.count

      now({
        said: [
          t('rosterScreen.shirt.undone', { count: shirts }),
          ...(shirts < one.count ? [t('rosterScreen.shirt.undoneNotAll')] : []),
        ].join(' '),
      })
    })
  }

  const cell = (value: number, look = '') => (
    <td className={`${look}${value === 0 ? ' roster-shirts__nought' : ''}`}>{formatNumber(value, locale)}</td>
  )
  const numbers = (one: Omit<ShirtsOfASize, 'size'>) => (
    <>
      {cell(one.waiting.M, 'roster-shirts__waiting roster-shirts__edge')}
      {cell(one.waiting.F, 'roster-shirts__waiting')}
      {cell(one.ordered.M, 'roster-shirts__edge')}
      {cell(one.ordered.F)}
      {cell(one.given, 'roster-shirts__edge')}
    </>
  )
  const menAndWomen = (look: string) => (
    <>
      <th scope="col" className={`roster-shirts__whose roster-shirts__edge ${look}`}>
        <b>{t('rosterScreen.shirt.men')}</b> <small>{t('rosterScreen.shirt.menWord')}</small>
      </th>
      <th scope="col" className={`roster-shirts__whose ${look}`}>
        <b>{t('rosterScreen.shirt.women')}</b> <small>{t('rosterScreen.shirt.womenWord')}</small>
      </th>
    </>
  )
  const act = (words: string, look: 'primary' | 'secondary', onPress: () => void) => (
    <button
      type="button"
      className={`button button--${look}`}
      aria-disabled={count === 0 || working ? true : undefined}
      aria-describedby={count === 0 ? whyId : undefined}
      onClick={() => {
        if (count > 0 && !working) {
          onPress()
        }
      }}
    >
      {words}
    </button>
  )

  return (
    <Prompt
      title={t('rosterScreen.shirt.title', { season })}
      choices={[]}
      decline={t('rosterScreen.close')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('rosterScreen.shirt.says')}</p>
      <div className="table-scroll">
        <table className="table roster-shirts">
          <thead>
            <tr>
              <th scope="col" rowSpan={2} className="roster-shirts__name">
                {t('rosterScreen.shirt.size')}
              </th>
              <th scope="colgroup" colSpan={2} className="roster-shirts__group roster-shirts__waiting roster-shirts__edge">
                {t('rosterScreen.shirt.waiting')}
              </th>
              <th scope="colgroup" colSpan={2} className="roster-shirts__group roster-shirts__edge">
                {t('rosterScreen.shirt.ordered')}
              </th>
              <th scope="col" rowSpan={2} className="roster-shirts__group roster-shirts__edge">
                {t('rosterScreen.shirt.given')}
              </th>
            </tr>
            <tr>
              {menAndWomen('roster-shirts__waiting')}
              {menAndWomen('')}
            </tr>
          </thead>
          <tbody>
            {sizes.map((one) => (
              <tr key={one.size}>
                <th scope="row" className="roster-shirts__name">
                  <span className="roster-shirts__size">{one.size}</span>
                </th>
                {numbers(one)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="roster-shirts__name">
                {t('rosterScreen.shirt.all')}
              </th>
              {numbers(total)}
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="roster-shirts__said" role="status">
        {said !== null && <p>{said}</p>}
        {count === 0 && <p id={whyId}>{t(nobody ? 'rosterScreen.shirt.nobody' : 'rosterScreen.shirt.everybody')}</p>}
      </div>
      <div ref={acts} tabIndex={-1} role="group" aria-label={t('rosterScreen.shirt.acts')} className="roster-shirts__acts">
        {asking && count > 0 ? (
          <div className="roster-shirts__ask">
            <p>
              <strong>{t('rosterScreen.shirt.ask', { count })}</strong>
            </p>
            <p>{t('rosterScreen.shirt.askSays', { men: total.waiting.M, women: total.waiting.F })}</p>
            <WhatTheFileHolds file={file} sizes={sizes} />
            <div className="roster-shirts__buttons">
              {act(t('rosterScreen.shirt.yes'), 'primary', order)}
              {act(t('rosterScreen.shirt.no'), 'secondary', () => now({}))}
            </div>
          </div>
        ) : (
          <div className="roster-shirts__buttons">
            {written !== null && (
              <button type="button" className="button button--secondary" aria-disabled={working ? true : undefined} onClick={() => undo(written)}>
                {t('rosterScreen.shirt.undo')}
              </button>
            )}
            {act(t('rosterScreen.shirt.download'), 'primary', download)}
            {act(t('rosterScreen.shirt.mark', { count }), 'secondary', () => now({ asking: true }))}
          </div>
        )}
      </div>
      <Said refused={refused} />
    </Prompt>
  )
}

/** When the Excel file was taken and by whom, and every number in it that is another one now, or that there is none yet. */
function WhatTheFileHolds({ file, sizes }: { file: RosterShirtFile | undefined; sizes: readonly ShirtsOfASize[] }) {
  const { locale, t } = useI18n()

  if (file === undefined) {
    return <p className="roster-shirts__warning">{t('rosterScreen.shirt.notDownloaded')}</p>
  }

  const changed = changedSinceTheFile(file, sizes)
  const taken = t('rosterScreen.shirt.takenOn', { when: formatMoment(file.takenAt), who: file.takenBy })

  if (changed.length === 0) {
    return <p>{`${taken} ${t('rosterScreen.shirt.sameAsTheFile')}`}</p>
  }

  return (
    <div className="roster-shirts__warning">
      <p>{`${taken} ${t('rosterScreen.shirt.changedSinceTheFile')}`}</p>
      <ul>
        {changed.map(({ size, whose, before, now }) => (
          <li key={`${size}${whose}`}>
            {t(`rosterScreen.shirt.difference.${whose}`, { size, before: formatNumber(before, locale), now: formatNumber(now, locale) })}
          </li>
        ))}
      </ul>
      <p>{t('rosterScreen.shirt.takeItAgain')}</p>
    </div>
  )
}
