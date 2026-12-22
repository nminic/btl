import { countryName } from '../../data/countryName'
import type { PendingItem, Team } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import '../../styles/table.css'
import './TeamTable.css'

/**
 * „Sada” and „Traži”, every one of the five fields, with „promenjeno” beside what moves (the plan, R2 09), in the window of one
 * change and in the group review alike (owner, 22.12.2026, PDL „grupni pregled, Timovi”, (b): „Izmena tima u grupi crta uvek svih pet
 * polja (naziv, mesto, država, opis, link), izmenjeno istaknuto, isto kao u pojedinačnom prozoru.”).
 */
export function NowAndAsked({ team, item }: { team: Team; item: PendingItem }) {
  const { t } = useI18n()
  const rows: { key: string; now: string; asked: string }[] = [
    { key: 'name', now: team.name, asked: item.subject },
    { key: 'city', now: team.city, asked: item.city },
    { key: 'country', now: countryName(team.country), asked: countryName(item.country) },
    { key: 'bio', now: team.bio, asked: item.body },
    { key: 'link', now: team.link ?? '', asked: item.link ?? '' },
  ]

  return (
    <div className="table-scroll">
    <table className="team-table__compare">
      <caption className="visually-hidden">{t('teamTable.compare')}</caption>
      <thead>
        <tr>
          <td />
          <th scope="col">{t('teamTable.now')}</th>
          <th scope="col">{t('teamTable.asked')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key} className={row.now === row.asked ? undefined : 'team-table__changed'}>
            <th scope="row">{t(`teamTable.field.${row.key}`)}</th>
            <td data-head={t('teamTable.now')}>{row.now === '' ? t('teamTable.nothing') : row.now}</td>
            <td data-head={t('teamTable.asked')}>
              {row.asked === '' ? t('teamTable.nothing') : row.asked}
              {row.now !== row.asked && ' '}
              {row.now !== row.asked && <span className="team-table__changed-word">{t('teamTable.changed')}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  )
}
