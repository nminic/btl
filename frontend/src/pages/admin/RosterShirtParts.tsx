import { Prompt } from '../../components/Prompt'
import { Datum } from '../../components/TwoLines'
import type { RosterRow } from '../../data/types'
import { formatNumber, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { shirtIn, shirtsBySize, type ShirtsOfASize } from './rosterShirts'
import './RosterShirtParts.css'

/**
 * THE BOX OF THE COLUMN „MAJICA” (owner, 27.12.2026: „Evidencija majica moze”, and the same day „pretposlednja kolona
 * treba da se zove Majica, a dole samo checkbox sa veličinom”): a tick once he has it, and his size. It writes at once, as the box for Viber beside it does, and a second press
 * takes a mistake back. Not drawn for whoever does not hold the chosen season.
 */
export function RosterShirtBox({
  row,
  season,
  onShirt,
}: {
  row: RosterRow
  season: number
  onShirt: (row: RosterRow, season: number, given: boolean) => void
}) {
  const { t } = useI18n()
  const says = useShirtWords()
  const standing = shirtIn(row, season)

  if (standing === null) {
    return null
  }

  return (
    <label className="roster__box">
      <input
        type="checkbox"
        checked={standing.given}
        aria-label={`${t('rosterScreen.shirt.boxOf', { season, size: standing.size, name: `${row.firstName} ${row.lastName}` })}, ${says(row, season)}`}
        onChange={(event) => onShirt(row, season, event.target.checked)}
      />
      <span aria-hidden="true">
        <Datum whole={says(row, season)}>{standing.size}</Datum>
      </span>
    </label>
  )
}

/** „nije data”, or „data 10.01.2027. · Milena Savić”. */
function useShirtWords(): (row: RosterRow, season: number) => string {
  const { t } = useI18n()

  return (row, season) => {
    const standing = shirtIn(row, season)

    return standing?.given === true
      ? t('rosterScreen.shirt.givenOn', { day: formatNumericDate(standing.shirt.givenOn), who: standing.shirt.givenBy })
      : t('rosterScreen.shirt.notGiven')
  }
}

/** The line „Majica 2027” of the page of a competitor: the size, and whether, when and by whom it was given. */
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
 * „MAJICE”: how many of every size the members of the season take, how many were given and how many are left to give. It
 * is counted over the whole list the screen already holds, whatever the search and the filters leave, because the shirts
 * are ordered by it.
 */
export function RosterShirtsWindow({ rows, season, onClose }: { rows: readonly RosterRow[]; season: number; onClose: () => void }) {
  const { locale, t } = useI18n()
  const sizes = shirtsBySize(rows, season)
  const sum = (of: (one: ShirtsOfASize) => number) => sizes.reduce((all, one) => all + of(one), 0)
  const numbers = (members: number, given: number) =>
    [members, given, members - given].map((count, at) => <td key={at}>{formatNumber(count, locale)}</td>)

  return (
    <Prompt title={t('rosterScreen.shirt.title', { season })} choices={[]} decline={t('rosterScreen.close')} onDecline={onClose}>
      <p>{t('rosterScreen.shirt.says')}</p>
      <div className="table-scroll">
        <table className="table roster-shirts">
          <thead>
            <tr>
              <th scope="col">{t('rosterScreen.shirt.size')}</th>
              <th scope="col">{t('rosterScreen.shirt.members')}</th>
              <th scope="col">{t('rosterScreen.shirt.given')}</th>
              <th scope="col">{t('rosterScreen.shirt.left')}</th>
            </tr>
          </thead>
          <tbody>
            {sizes.map((one) => (
              <tr key={one.size}>
                <th scope="row">{one.size}</th>
                {numbers(one.members, one.given)}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('rosterScreen.shirt.all')}</th>
              {numbers(
                sum((one) => one.members),
                sum((one) => one.given),
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </Prompt>
  )
}
