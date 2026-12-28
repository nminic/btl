import type { CSSProperties, ReactNode } from 'react'
import '../styles/table.css'
import './TwoLines.css'
import { TWO_LINES } from './twoLinesMeasures'

/**
 * A TABLE WHOSE EVERY ROW HOLDS EXACTLY TWO LINES, AND A CARD WHERE THE TABLE DOES NOT FIT (owner,
 * 19.12.2026, PDL „Ekran „Takmičari” u administraciji”, the points of the author of the specification the
 * owner accepted: „svi redovi iste visine; svi prvi podredovi na jednoj liniji, svi drugi na drugoj; ...
 * prazan podred zadržava prostor; promena statusa ili naziva akcije ne pomera ništa; nijedan element ne
 * prelama tekst niti menja visinu reda. Zajednički raspored i zajedničke konstante za dimenzije
 * podredova”).
 *
 * <p><b>One component and one set of numbers, never a position per cell.</b> Every cell draws the same two
 * boxes ({@link Lines}), each of a fixed height, so a cell with one line, with none, with a box to tick or
 * with a long name stands its lines where every other cell stands them. The numbers live here, in
 * `twoLinesMeasures.ts`, and reach the stylesheet as custom properties on the table, so a geometry test and
 * the drawing read one source.
 *
 * <p><b>The table or the cards is decided by the width the CONTENT has, not by the window</b> (owner,
 * 19.12.2026: „Kartice umesto tabele ispod oko 1040 px raspoložive širine sadržaja”): a container query on
 * the box around the table, at 65em. Built to be taken over by the other screens of the administration
 * („Komponente reda filtera i tabele sa dva podreda pravi kao zajedničke”, the coordinator's brief).
 */
/** The numbers, as the stylesheet reads them. */
const MEASURES: CSSProperties = {
  '--two-lines-first': `${TWO_LINES.first}px`,
  '--two-lines-first-size': `${TWO_LINES.firstSize}px`,
  '--two-lines-second': `${TWO_LINES.second}px`,
  '--two-lines-second-size': `${TWO_LINES.secondSize}px`,
  '--two-lines-gap': `${TWO_LINES.gap}px`,
  '--two-lines-padding': `${TWO_LINES.padding}px`,
}

export type TwoLinesColumn = {
  key: string
  /** The words over the column, and the label beside the datum on a card. */
  head: string
  /** A quieter line under the word of the head, drawn in the table and not on a card (the two boxes of „Majica”). */
  under?: ReactNode
  /** Its width, in per cent of the table. */
  width: number
  /**
   * A column the table may be sorted by: the head becomes a button that asks for the next order, and the head says
   * the order it stands in (`aria-sort`). The first such column is Akcije of the screen Takmičari (phase 4).
   */
  sort?: {
    order: 'ascending' | 'descending' | 'none'
    label: string
    /** What the box under the pointer says of the head, where it says more than its name (the screen Takmičari: by which
     *  detail of the column the table stands, owner, 21.12.2026, N3). */
    tip?: string
    onSort: () => void
  }
}

/**
 * The table. Its rows are the caller's ({@link TwoLinesRow}), so what a cell holds is the screen's, and how
 * it stands is this component's.
 */
export function TwoLinesTable({
  label,
  columns,
  children,
}: {
  /** What the table is, for a reader („Takmičari (administracija)”). */
  label: string
  columns: readonly TwoLinesColumn[]
  children: ReactNode
}) {
  return (
    <div className="two-lines table-scroll">
      <table className="two-lines__table" aria-label={label} style={MEASURES}>
        <colgroup>
          {columns.map((column) => (
            <col key={column.key} style={{ width: `${column.width}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="two-lines__head"
                aria-sort={column.sort === undefined ? undefined : column.sort.order}
              >
                {column.sort === undefined ? (
                  column.head
                ) : (
                  <>
                    {/* The word of the head alone, drawn where the head is not: a card clips the head away and takes
                        its button out, and this is the name the column keeps for a reader (review of PR 994, S1). */}
                    <span className="two-lines__word">{column.head}</span>
                    <button
                      type="button"
                      className="two-lines__sort"
                      aria-label={column.sort.label}
                      title={column.sort.tip}
                      onClick={column.sort.onSort}
                    >
                      {column.head}
                      <span aria-hidden="true">
                        {column.sort.order === 'ascending' ? ' ↑' : column.sort.order === 'descending' ? ' ↓' : ''}
                      </span>
                    </button>
                  </>
                )}
                {column.under}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/**
 * One row. `attention` draws the line at its start that says the row asks for something (owner, 19.12.2026:
 * „Narandžasta vertikalna crta na početku reda koji zahteva akciju ostaje”), and never colours the row.
 */
export function TwoLinesRow({ attention, children }: { attention: boolean; children: ReactNode }) {
  return <tr className={attention ? 'two-lines__row two-lines__row--attention' : 'two-lines__row'}>{children}</tr>
}

/**
 * One cell: its two lines, and the head of its column, which a card draws beside the datum and a table does
 * not draw at all (the head is over the column there).
 */
export function TwoLinesCell({ head, first, second }: { head: string; first: ReactNode; second?: ReactNode }) {
  return (
    <td className="two-lines__cell">
      <span className="two-lines__label" aria-hidden="true">
        {head}
      </span>
      <Lines first={first} second={second} />
    </td>
  )
}

/** The two boxes of a cell, each of its own height whether it holds anything or not. */
export function Lines({ first, second }: { first: ReactNode; second?: ReactNode }) {
  return (
    <span className="two-lines__lines">
      <span className="two-lines__first">{first}</span>
      <span className="two-lines__second">{second}</span>
    </span>
  )
}

/**
 * A DATUM THAT MAY BE CUT: a name, a town, a country. It is cut at its end with the whole of it in the box
 * the pointer opens (owner, 19.12.2026: „Skraćuje se samo podatak (ime, mesto), uz pun tekst u
 * oblačiću”). An action is never put in one of these: „Akcioni linkovi se nikad ne skraćuju trima
 * tačkama”.
 */
export function Datum({ children, whole }: { children: ReactNode; whole: string | undefined }) {
  return (
    <span className="two-lines__datum" title={whole}>
      {children}
    </span>
  )
}
