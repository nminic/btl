import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { categoryLabel } from '../../data/categories'
import { countryName } from '../../data/countryName'
import { townKey } from '../../data/derive'
import type { RosterRow } from '../../data/types'
import { DatePicker } from '../../forms/DatePicker'
import { fieldDate, isoDate } from '../../forms/dateField'
import { formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { outsideOf } from '../../components/outsideOf'
import {
  chosenCount,
  columnOf,
  DETAILS_OF,
  FILTERS,
  FIXED_VALUES,
  isFixed,
  NO_FILTERS,
  offeredOf,
  type FilterKey,
  type Filters,
  type Sort,
  type SortDetail,
  type ValuedFilter,
} from './rosterFilters'
import { COLUMNS, type Operational } from './rosterList'
import './RosterPanel.css'

/**
 * WHERE THE PANEL IS THE WHOLE SCREEN: a telephone, the width the portal already stops being a telephone at
 * (559.98px, `styles/scale.test.ts`), in `em` because it changes the shape and takes nothing away (ADL A7). Asked here and
 * not in a stylesheet because the shape is not only a look: on a telephone every filter opens on a press and the panel
 * ends with „Prikaži N takmičara” (the draft, „5a. Telefon”), so the document itself differs.
 */
export const PHONE_PANEL = '(max-width: 34.99875em)'

/** What takes the focus in the panel and is on the way of Tab: the heading and a switched off button are not. */
const ON_THE_WAY = 'input:not([type="hidden"]):not(:disabled), select:not(:disabled), button:not(:disabled)'

/**
 * THE FOCUS CANNOT LEAVE THE PANEL ON A TELEPHONE, where it is the whole screen and everything under it is covered
 * (`components/Prompt.tsx` does the same for its sheet, and is the one other window of the portal that is `aria-modal`):
 * Tab off the last control goes to the first, Shift+Tab off the first, or off the sheet itself where the focus stands
 * when it opens, goes to the last. Read at the moment of the press, because what is on the way changes with the filters
 * opened.
 */
function keepTheFocusIn(pressed: ReactKeyboardEvent<HTMLElement>): void {
  if (pressed.key !== 'Tab') {
    return
  }

  const sheet = pressed.currentTarget
  const ring = Array.from(sheet.querySelectorAll<HTMLElement>(ON_THE_WAY))
  const back = pressed.shiftKey
  const edge = back ? ring[0] : ring[ring.length - 1]
  const wrapTo = back ? ring[ring.length - 1] : ring[0]

  if ((document.activeElement === edge || (back && document.activeElement === sheet)) && wrapTo !== undefined) {
    pressed.preventDefault()
    wrapTo.focus()
  }
}

function subscribe(changed: () => void): () => void {
  const query = window.matchMedia(PHONE_PANEL)

  query.addEventListener('change', changed)

  return () => query.removeEventListener('change', changed)
}

function usePhonePanel(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_PANEL).matches)
}

/** The filters as the panel groups them (the draft: „nalog i prijava, članstvo u izabranoj sezoni, i mesto, profil i novac”). */
const GROUPS: readonly { key: 'account' | 'membership' | 'place'; filters: readonly FilterKey[] }[] = [
  { key: 'account', filters: ['address', 'link', 'registered'] },
  { key: 'membership', filters: ['membership', 'basis', 'payment', 'category', 'shirt'] },
  { key: 'place', filters: ['country', 'place', 'viber', 'bio', 'photo', 'referrals', 'balance'] },
]

type Words = (key: string, values?: Record<string, string | number>) => string

/** The name of a filter, with the season where the filter reads it („Članstvo 2027”, „Kategorija u 2027”). */
function filterName(t: Words, key: FilterKey, season: number): string {
  return t(`rosterScreen.panel.filter.${key}`, { season })
}

/** The words of one value of a filter. */
function valueWords(t: Words, key: ValuedFilter, value: string): string {
  if (key === 'category') {
    return categoryLabel(value, t)
  }

  if (key === 'country') {
    return countryName(value)
  }

  return key === 'place' ? value : t(`rosterScreen.panel.value.${key}.${value}`)
}

/** The values a filter offers: its fixed words, or what the list holds. */
function offered(key: ValuedFilter, rows: readonly RosterRow[], season: number): string[] {
  return isFixed(key) ? Object.keys(FIXED_VALUES[key]) : offeredOf(key, rows, season)
}

/** The words of a chip, or of the shut line of a filter on a telephone: what is chosen, „ili” between (the draft). */
function chosenWords(t: Words, key: FilterKey, filters: Filters): string {
  if (key === 'registered') {
    return [
      filters.from === null ? null : t('rosterScreen.panel.from', { day: formatNumericDate(filters.from) }),
      filters.to === null ? null : t('rosterScreen.panel.to', { day: formatNumericDate(filters.to) }),
    ]
      .filter((one) => one !== null)
      .join(' ')
  }

  return filters.values[key].map((value) => valueWords(t, key, value)).join(` ${t('rosterScreen.panel.or')} `)
}

function isChosen(key: FilterKey, filters: Filters): boolean {
  return key === 'registered' ? filters.from !== null || filters.to !== null : filters.values[key].length > 0
}

/** The detail of a sort, as a select and a chip name it („Preporuke: balans”). */
function detailWords(t: Words, detail: SortDetail): string {
  return t(`rosterScreen.sort.detail.${detail}`)
}

/**
 * THE BUTTON „FILTERI” AND ITS PANEL (owner, 21.12.2026, N1: „panel „Filteri” na računaru je preklop ispod dugmeta preko
 * tabele, a izbor deluje odmah, bez „Primeni””). A choice in it goes into the address at once, so the list behind it
 * changes while the panel is open; Esc, „Zatvori” or a press outside it shut it, and the choice stays.
 */
export function RosterFiltersButton({
  rows,
  season,
  operational,
  filters,
  sort,
  shown,
  onFilters,
  onSort,
}: {
  rows: readonly RosterRow[]
  season: number
  operational: Operational
  filters: Filters
  sort: Sort | null
  /** How many rows the list shows now, for „Prikaži N takmičara” on a telephone. */
  shown: number
  onFilters: (next: Filters) => void
  onSort: (next: Sort | null) => void
}) {
  const { t, locale } = useI18n()
  const phone = usePhonePanel()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const id = useId()
  const count = chosenCount(filters)

  function shut() {
    setOpen(false)
    button.current?.focus()
  }

  useEffect(() => {
    if (!open) {
      return
    }

    sheet.current?.focus()

    function onPointerDown(event: MouseEvent) {
      if (outsideOf(box.current, event)) {
        setOpen(false)
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        button.current?.focus()
      }
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)

    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div
      className="roster-panel"
      ref={box}
      /* ON A COMPUTER AND A TABLET THE PANEL SHUTS WHEN THE FOCUS LEAVES THE BOX, the way `app/Dropdown.tsx` does it (its
         `onBlur`, and its note on why `relatedTarget` that is null leaves it open): Tab past the last control of the panel
         otherwise walked on to the controls of the table that the panel lies over, and the focus stood on something
         nobody could see (WCAG 2.2, 2.4.11). The focus is not put back: it went where the reader sent it. On a telephone the
         panel is the whole screen and the focus cannot leave it at all (`keepTheFocusIn`). */
      onBlur={(event) => {
        const to = event.relatedTarget

        if (!phone && to !== null && !event.currentTarget.contains(to)) {
          setOpen(false)
        }

        /* A CONTROL OF THE PANEL THAT THE PRESS SWITCHES OFF OR TAKES AWAY („Poništi filtere”, the ✕ of a chosen place)
           blurs with a null `relatedTarget` and leaves the focus on the `body`, so the panel stays open and the next Tab
           starts from nowhere and walks the controls it lies over (WCAG 2.2, 2.4.11). The focus stays in the panel, on
           the sheet that takes it when it opens. Asked one turn later, because while the blur runs the focus is on the
           `body` for a press on plain text too, and for the window losing the focus, which leave it where it was. */
        if (to === null) {
          window.setTimeout(() => {
            if (sheet.current !== null && document.activeElement === document.body) {
              sheet.current.focus()
            }
          }, 0)
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className={count > 0 ? 'roster-panel__button roster-panel__button--chosen' : 'roster-panel__button'}
        aria-expanded={open}
        aria-controls={id}
        onKeyDown={refuseAHeldEnter}
        onClick={() => setOpen((was) => !was)}
      >
        {count > 0 ? t('rosterScreen.panel.buttonWith', { count: formatNumber(count, locale) }) : t('rosterScreen.panel.button')}
      </button>
      {open && (
        <div
          ref={sheet}
          id={id}
          role="dialog"
          aria-labelledby={`${id}-title`}
          {...(phone ? { 'aria-modal': true, onKeyDown: keepTheFocusIn } : {})}
          tabIndex={-1}
          className={phone ? 'roster-panel__sheet roster-panel__sheet--phone' : 'roster-panel__sheet'}
        >
          <div className="roster-panel__head">
            <h2 id={`${id}-title`} className="roster-panel__title">
              {t('rosterScreen.panel.title')}
            </h2>
            <button type="button" className="roster-panel__close" onClick={shut}>
              {t('rosterScreen.close')}
            </button>
          </div>
          {!phone && <p className="roster-panel__says">{t('rosterScreen.panel.says')}</p>}
          <SortChoice operational={operational} sort={sort} onSort={onSort} />
          {GROUPS.map((group) => (
            <fieldset key={group.key} className="roster-panel__group">
              <legend className="roster-panel__legend">{t(`rosterScreen.panel.group.${group.key}`, { season })}</legend>
              {group.filters.map((key) => (
                <Filter key={key} name={key} rows={rows} season={season} filters={filters} phone={phone} onFilters={onFilters} />
              ))}
            </fieldset>
          ))}
          <div className="roster-panel__foot">
            <button
              type="button"
              className="roster__action"
              disabled={count === 0}
              onClick={() => onFilters(NO_FILTERS)}
            >
              {t('rosterScreen.panel.clear')}
            </button>
            {phone ? (
              <button type="button" className="button roster-panel__show" onClick={shut}>
                {t('rosterScreen.panel.show', { count: shown })}
              </button>
            ) : (
              <span className="roster-panel__note">{t('rosterScreen.panel.note')}</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

/**
 * „POREĐAJ PO”: one choice with every detail of every column, and the two buttons of the direction (owner,
 * 21.12.2026, P2). The first option is the default order of the view.
 */
function SortChoice({
  operational,
  sort,
  onSort,
}: {
  operational: Operational
  sort: Sort | null
  onSort: (next: Sort | null) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const details = COLUMNS.flatMap((column) => DETAILS_OF[column])

  return (
    <div className="roster-panel__sort">
      <label className="roster-panel__sort-label" htmlFor={id}>
        {t('rosterScreen.panel.sortBy')}
      </label>
      <select
        id={id}
        className="roster-panel__select"
        value={sort?.detail ?? ''}
        onChange={(event) => {
          const detail = details.find((one) => one === event.target.value)

          onSort(detail === undefined ? null : { detail, order: sort?.order ?? 'ascending' })
        }}
      >
        <option value="">{t(operational === 'action' ? 'rosterScreen.sort.defaultAction' : 'rosterScreen.sort.defaultAll')}</option>
        {details.map((detail) => (
          <option key={detail} value={detail}>
            {`${t(`rosterScreen.columns.${columnOf(detail)}`)}: ${detailWords(t, detail)}`}
          </option>
        ))}
      </select>
      {/* The two directions turn a chosen detail; with the default order there is nothing to turn, and they are drawn
          switched off. */}
      <span className="roster-panel__orders" role="group" aria-label={t('rosterScreen.panel.order')}>
        {(['ascending', 'descending'] as const).map((order) => (
          <button
            key={order}
            type="button"
            className="roster-panel__order"
            aria-pressed={sort?.order === order}
            {...(sort === null ? { disabled: true } : { onClick: () => onSort({ detail: sort.detail, order }) })}
          >
            <span aria-hidden="true">{order === 'ascending' ? '↑ ' : '↓ '}</span>
            {t(`rosterScreen.sort.${order}`)}
          </button>
        ))}
      </span>
      <p className="roster-panel__hint">{t('rosterScreen.panel.sortHint')}</p>
    </div>
  )
}

/**
 * ONE FILTER: its values as boxes, any of them meaning „bilo koja” (the draft); the day of registration as two days; the
 * town as a field that proposes the towns the list holds, with the chosen ones as small marks („Mesta ima mnogo, pa nisu
 * kućice nego polje sa izabranim mestima kao malim oznakama”). On a telephone a filter opens on a press and its shut line
 * says what is chosen („Svaka grupa se otvara dodirom i u zatvorenom redu piše šta je izabrano”).
 */
function Filter({
  name,
  rows,
  season,
  filters,
  phone,
  onFilters,
}: {
  name: FilterKey
  rows: readonly RosterRow[]
  season: number
  filters: Filters
  phone: boolean
  onFilters: (next: Filters) => void
}) {
  const { t } = useI18n()
  const [opened, setOpened] = useState(false)
  const id = useId()
  const label = filterName(t, name, season)
  const shut = phone && !opened

  return (
    <fieldset className="roster-panel__filter">
      <legend className={phone ? 'visually-hidden' : 'roster-panel__name'}>{label}</legend>
      {phone && (
        <button
          type="button"
          className="roster-panel__toggle"
          aria-expanded={opened}
          aria-controls={id}
          onClick={() => setOpened((was) => !was)}
        >
          <span className="roster-panel__toggle-name">{label}</span>{' '}
          <span className="roster-panel__toggle-chosen">
            {isChosen(name, filters) ? chosenWords(t, name, filters) : t('rosterScreen.panel.any')}
            <span aria-hidden="true"> ▾</span>
          </span>
        </button>
      )}
      {!shut && (
        <div id={id} className="roster-panel__values">
          {name === 'registered' ? (
            <Days filters={filters} onFilters={onFilters} />
          ) : name === 'place' ? (
            <Places rows={rows} season={season} filters={filters} onFilters={onFilters} />
          ) : (
            offered(name, rows, season).map((value) => {
              const chosen = filters.values[name]
              const on = chosen.includes(value)

              return (
                <label key={value} className={on ? 'roster-panel__box roster-panel__box--on' : 'roster-panel__box'}>
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() =>
                      onFilters({
                        ...filters,
                        values: {
                          ...filters.values,
                          [name]: on ? chosen.filter((one) => one !== value) : [...chosen, value],
                        },
                      })
                    }
                  />
                  <span>{valueWords(t, name, value)}</span>
                </label>
              )
            })
          )}
        </div>
      )}
    </fieldset>
  )
}

/** The two days of registration, typed or picked, each written into the address once it is a whole day. */
function Days({ filters, onFilters }: { filters: Filters; onFilters: (next: Filters) => void }) {
  const { t } = useI18n()
  const id = useId()
  const [from, setFrom] = useState(() => (filters.from === null ? '' : fieldDate(filters.from)))
  const [to, setTo] = useState(() => (filters.to === null ? '' : fieldDate(filters.to)))

  /* A day cleared elsewhere (a chip, „Poništi filtere”) is cleared in its box as well. */
  useEffect(() => {
    if (filters.from === null) {
      setFrom((was) => (isoDate(was) === '' ? was : ''))
    }

    if (filters.to === null) {
      setTo((was) => (isoDate(was) === '' ? was : ''))
    }
  }, [filters.from, filters.to])

  function written(which: 'from' | 'to', typed: string) {
    ;(which === 'from' ? setFrom : setTo)(typed)

    const day = isoDate(typed)

    if (day !== '' || typed === '') {
      onFilters({ ...filters, [which]: day === '' ? null : day })
    }
  }

  return (
    <span className="roster-panel__days">
      {(['from', 'to'] as const).map((which) => (
        <span key={which} className="roster-panel__day">
          <span className="roster-panel__day-word" aria-hidden="true">
            {t(`rosterScreen.panel.${which}Word`)}
          </span>
          <DatePicker
            id={`${id}-${which}`}
            name={`${id}-${which}`}
            value={which === 'from' ? from : to}
            invalid={false}
            describedBy={undefined}
            label={t(`rosterScreen.panel.${which}Label`)}
            onChange={(typed) => written(which, typed)}
          />
        </span>
      ))}
    </span>
  )
}

/** The towns: a field that proposes what the list holds, and every chosen town a mark with its ✕. */
function Places({
  rows,
  season,
  filters,
  onFilters,
}: {
  rows: readonly RosterRow[]
  season: number
  filters: Filters
  onFilters: (next: Filters) => void
}) {
  const { t } = useI18n()
  const id = useId()
  const [typed, setTyped] = useState('')
  const held = offeredOf('place', rows, season)
  const chosen = filters.values.place
  /* An address may name a town in another spelling than the one the list offers, and it is the same town. */
  const isChosen = (town: string) => chosen.map(townKey).includes(townKey(town))

  function take(value: string) {
    const town = held.find((one) => townKey(one) === townKey(value))

    if (town !== undefined && !isChosen(town)) {
      onFilters({ ...filters, values: { ...filters.values, place: [...chosen, town] } })
      setTyped('')
    }
  }

  return (
    <span className="roster-panel__places">
      {chosen.map((town) => (
        <span key={town} className="roster-panel__mark">
          {town}
          <button
            type="button"
            className="roster-panel__unmark"
            aria-label={t('rosterScreen.panel.removePlace', { place: town })}
            onClick={() => onFilters({ ...filters, values: { ...filters.values, place: chosen.filter((one) => one !== town) } })}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </span>
      ))}
      <input
        className="roster-panel__place"
        type="text"
        list={`${id}-towns`}
        value={typed}
        placeholder={t('rosterScreen.panel.typePlace')}
        aria-label={t('rosterScreen.panel.typePlace')}
        onChange={(event) => {
          setTyped(event.target.value)

          /* A town picked off the list arrives whole in one change, and is taken at once. */
          if (held.includes(event.target.value)) {
            take(event.target.value)
          }
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            take(typed)
          }
        }}
      />
      <datalist id={`${id}-towns`}>
        {held
          .filter((town) => !isChosen(town))
          .map((town) => (
            <option key={town} value={town} />
          ))}
      </datalist>
    </span>
  )
}

/**
 * A HELD ENTER IS ONE PRESS (review of PR 988, N3; the rule of `components/Prompt.tsx`). A ✕ takes itself away and the
 * focus goes on to the next control, so every repeat pressed the one it had just reached: five repeats took every filter
 * off and opened the panel from „Filteri”.
 */
function refuseAHeldEnter(pressed: ReactKeyboardEvent<HTMLElement>) {
  if (pressed.repeat && pressed.key === 'Enter') {
    pressed.preventDefault()
  }
}

/**
 * THE ROW OF THE CHOICE OVER THE TABLE (the draft: „„Prikazano N od M”, čip za svaki filter sa ✕, čip redosleda i
 * „Poništi filtere”. Red se crta samo kad je nešto izabrano (filter, pretraga ili redosled), pa prazan ekran izgleda kao
 * danas”). M is how many rows the chosen view holds, the kinds chosen included (owner, 21.12.2026, N2), and N how many
 * stay after the search and the filters; no value of the panel carries a number.
 */
export function RosterChoiceRow({
  filters,
  sort,
  season,
  searched,
  shown,
  total,
  onFilters,
  onSort,
}: {
  filters: Filters
  sort: Sort | null
  season: number
  searched: boolean
  shown: number
  total: number
  onFilters: (next: Filters) => void
  onSort: (next: Sort | null) => void
}) {
  const { t, locale } = useI18n()
  const chosen = FILTERS.filter((key) => isChosen(key, filters))
  const box = useRef<HTMLDivElement>(null)
  /* Which of the controls of the row was pressed, until the row is drawn without it. */
  const pressed = useRef<number | null>(null)

  /* A ✕ AND „Poništi filtere” TAKE THEMSELVES AWAY, and the focus with them, to the `body` (review of PR 956). It goes
     to the control that stands where that one stood, else to the last one left, and to „Filteri” where the row is gone. */
  useLayoutEffect(() => {
    const at = pressed.current
    pressed.current = null

    if (at === null || document.activeElement !== document.body) {
      return
    }

    const left = box.current === null ? [] : [...box.current.querySelectorAll('button')]

    ;(left[Math.min(at, left.length - 1)] ?? document.querySelector<HTMLElement>('.roster-panel__button'))?.focus()
  })

  if (chosen.length === 0 && sort === null && !searched) {
    return null
  }

  function without(key: FilterKey): Filters {
    return key === 'registered'
      ? { ...filters, from: null, to: null }
      : { ...filters, values: { ...filters.values, [key]: [] } }
  }

  return (
    <div
      className="roster-choice"
      role="group"
      aria-label={t('rosterScreen.panel.choice')}
      ref={box}
      onKeyDown={refuseAHeldEnter}
    >
      <span className="roster-choice__shown" role="status">
        {t('rosterScreen.panel.shown', { shown: formatNumber(shown, locale), total: formatNumber(total, locale) })}
      </span>
      {chosen.map((key, at) => (
        <Chip
          key={key}
          words={`${filterName(t, key, season)}: ${chosenWords(t, key, filters)}`}
          remove={t('rosterScreen.panel.removeFilter', { filter: filterName(t, key, season) })}
          onRemove={() => {
            pressed.current = at
            onFilters(without(key))
          }}
        />
      ))}
      {sort !== null && (
        <Chip
          words={t(`rosterScreen.sort.chip.${sort.order}`, { detail: detailWords(t, sort.detail) })}
          remove={t('rosterScreen.sort.backToDefault')}
          onRemove={() => {
            pressed.current = chosen.length
            onSort(null)
          }}
        />
      )}
      {chosen.length > 0 && (
        <button type="button" className="roster__action roster-choice__clear"
          onClick={() => {
            pressed.current = chosen.length
            onFilters(NO_FILTERS)
          }}
        >
          {t('rosterScreen.panel.clear')}
        </button>
      )}
    </div>
  )
}

function Chip({ words, remove, onRemove }: { words: ReactNode; remove: string; onRemove: () => void }) {
  return (
    <span className="roster-choice__chip">
      <span className="roster-choice__words">{words}</span>
      <button type="button" className="roster-choice__remove" aria-label={remove} onClick={onRemove}>
        <span aria-hidden="true">✕</span>
      </button>
    </span>
  )
}
