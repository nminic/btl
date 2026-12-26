import { useRef, type ReactNode } from 'react'
import { evenRows, useHowManyFit } from './evenRows'
import './Segmented.css'

const classes = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ')

/**
 * One row of buttons, one of them pressed: the shape every filter of this kind has on the portal (owner,
 * 21.11.2026, PDL: „ostali filteri istog smisla na portalu dobijaju isti vizuelni oblik, istu komponentu").
 * The length filter of the front page and the profile and the category filter of the BTL tables are this
 * component, so the three cannot drift apart.
 *
 * **Each button says what its `content` draws; a name read out in full goes in a `.visually-hidden` span of
 * that content.** The group is named by `label` (an `aria-label`) or by `labelledBy` (the id of a visible
 * word), and a button says whether it is pressed with `aria-pressed`, never by colour alone.
 *
 * **`fit` makes the row as wide as its buttons ask, from the left**; without it the row is as wide as its
 * parent, as the length filter of the front page is (the profile and the BTL tables ask for `fit`).
 *
 * **`even` is for a group that may hold more buttons than a row has room for**: it breaks into rows of buttons of one width,
 * no two of which differ by more than one button (`evenRows.ts`). While all of them stand in one row it changes nothing.
 */
export function Segmented<K extends string>({
  options,
  value,
  onChange,
  label,
  labelledBy,
  fit = false,
  even = false,
}: {
  options: readonly { key: K; content: ReactNode }[]
  value: K
  onChange: (key: K) => void
  label?: string
  labelledBy?: string
  fit?: boolean
  even?: boolean
}) {
  const group = useRef<HTMLDivElement>(null)
  const inARow = useHowManyFit(group, even)
  const rows = inARow === null ? null : evenRows(options.length, inARow)

  return (
    <div
      ref={group}
      className={classes('seg', fit && 'seg--fit', rows !== null && 'seg--even')}
      style={rows === null ? undefined : { '--columns': rows.columns }}
      role="group"
      aria-label={label}
      aria-labelledby={labelledBy}
    >
      {options.map((option, at) => (
        <button
          key={option.key}
          type="button"
          className={classes('seg__b', option.key === value && 'seg__b--on', rows?.starts.has(at) && 'seg__b--first')}
          aria-pressed={option.key === value}
          onClick={() => onChange(option.key)}
        >
          {option.content}
        </button>
      ))}
    </div>
  )
}
