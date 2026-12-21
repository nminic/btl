import type { ReactNode } from 'react'
import { formatNumber } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { Segmented } from './Segmented'
import './FilterRow.css'

/**
 * THE ROW OF FILTERS OVER A TABLE OF THE ADMINISTRATION: the operational filters with their counts, the
 * kinds of the work list each chosen apart, and whatever the screen puts beside them (a search, a season,
 * a button). Owner, 19.12.2026 (PDL „Ekran „Takmičari” u administraciji”): „Radna lista ima zasebne vrste
 * ... filtriraju se i pojedinačno. Broj radne liste je broj jedinstvenih takmičara.” Built to be taken over
 * by the other screens of the administration, as the table of two lines is (`TwoLines.tsx`).
 */
export function FilterRow<K extends string, C extends string>({
  label,
  operational,
  value,
  onChange,
  kinds,
  kindsLabel,
  onKind,
  children,
}: {
  /** What the group of operational filters is, for a reader. */
  label: string
  /** Each with how many it holds, or with no number where the screen draws none beside it (the view „Događaji”, and
   *  any view while its number is not known: „brojevi uz prikaze … se ne pišu dok nisu poznati”). */
  operational: readonly { key: K; label: string; count?: number }[]
  value: K
  onChange: (key: K) => void
  /** The kinds a work list is made of, each with how many it holds and whether it is chosen. */
  kinds?: readonly { key: C; label: string; count: number; on: boolean }[]
  kindsLabel?: string
  onKind?: (key: C) => void
  children?: ReactNode
}) {
  const { locale } = useI18n()

  return (
    <div className="filter-row">
      <div className="filter-row__tools">
        <Segmented
          label={label}
          value={value}
          onChange={onChange}
          options={operational.map((one) => ({
            key: one.key,
            content: (
              <>
                {one.label}
                {one.count !== undefined && (
                  <>
                    {' '}
                    <span className="filter-row__count">{formatNumber(one.count, locale)}</span>
                  </>
                )}
              </>
            ),
          }))}
        />
        {children}
      </div>
      {kinds !== undefined && kinds.length > 0 && (
        <div className="filter-row__kinds" role="group" aria-label={kindsLabel}>
          {kinds.map((kind) => (
            <button
              key={kind.key}
              type="button"
              className={kind.on ? 'filter-row__kind filter-row__kind--on' : 'filter-row__kind'}
              aria-pressed={kind.on}
              onClick={() => onKind?.(kind.key)}
            >
              {kind.label} <span className="filter-row__count">{formatNumber(kind.count, locale)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
