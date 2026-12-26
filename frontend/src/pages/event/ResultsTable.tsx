import '../../styles/table.css'
import { useState, type ReactNode } from 'react'
import { rowClass, mineClass } from '../../components/mine'
import { isActiveMember } from '../../roles/activeMemberOrAdministration'
import { useSession } from '../../session/useSession'
import { Segmented } from '../../components/Segmented'
import { raceKind } from '../../data/raceKind'
import { raceMeasure } from '../../data/raceLabel'
import type { Race, Result } from '../../data/types'
import { formatDuration, formatNumber } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import type { Band } from './loyalty'
import { Points } from './MyDay'
import { nameOf, RunnerFace, RunnerName, type Readers } from './RunnerFace'
import type { RunDeletion } from './runDeletion'
import { RunTools, useEntersForOthers } from './RunTools'
import { ShowAll } from './ShowAll'

/** The rows the table opens with. */
const FIRST_ROWS = 12

/**
 * „REZULTATI ČLANOVA": every run of the event, in the order of the page, with the choice of one length where there was more
 * than one.
 *
 * It is one table on every width, and what a narrow page has no column for stands inside the ones it has: on a tablet
 * the length and the climb under the name of the race, on a telephone the race under the name of the member and the points
 * under the time. No cell is drawn and hidden, so what is seen is what is read out.
 */
export function ResultsTable({
  results,
  races,
  slug,
  scored,
  readers,
  band,
  deletion,
  entry,
}: {
  /** In the order they are drawn. */
  results: readonly Result[]
  /** The races of the event, in its order. */
  races: readonly Race[]
  slug: string
  scored: boolean
  readers: Readers
  band: Band
  deletion: RunDeletion
  /** The way into the form, for whoever enters results and whose own box above has no place for it. */
  entry?: ReactNode
}) {
  const { locale, t } = useI18n()
  const [chosen, setChosen] = useState('all')
  const [all, setAll] = useState(false)
  const league = useEntersForOthers()
  const run = races.filter((race) => results.some((one) => one.raceId === race.id))
  const one = run.find((race) => String(race.id) === chosen)
  const listed = one === undefined ? results : results.filter((result) => result.raceId === one.id)
  const { signedIn } = useSession()
  const drawn = listed.slice(0, all ? undefined : FIRST_ROWS)
  /* The column stands where a row that is drawn has something in it (`RunTools.tsx`): for the league always, and for a
     member on a run of his own while his fee stands. */
  const tools =
    league || (isActiveMember(signedIn) && readers.me !== null && drawn.some((result) => result.memberNumber === readers.me))
  const lengths = run.map((race) => ({ race, measure: raceMeasure(race, locale, 2, 0) }))

  return (
    <section className="ran-results" aria-labelledby="ran-results">
      <div className="ran-results__head">
        <h2 className="profile__section" id="ran-results">
          {t('event.results')} <span className="profile__count">{listed.length}</span>
        </h2>
        {run.length > 1 && (
          <Segmented
            fit
            label={t('profile.columns.race')}
            value={one === undefined ? 'all' : chosen}
            onChange={(key) => {
              setChosen(key)
              setAll(false)
            }}
            options={[
              { key: 'all', content: t('event.after.all') },
              /* Two races of one length are told apart by their names, and so is one that has none. */
              ...lengths.map(({ race, measure }) => ({
                key: String(race.id),
                content:
                  measure === '' || lengths.filter((other) => other.measure === measure).length > 1
                    ? race.name
                    : measure,
              })),
            ]}
          />
        )}
        {entry}
      </div>

      <div className="table-scroll">
        <table className={`ran-table ran-table--${band}`}>
          <caption className="visually-hidden">{t('event.results')}</caption>
          {band !== 'phone' && (
            <colgroup>
              <col />
              <col />
              {Array.from({ length: (band === 'desk' ? 5 : 2) + (tools ? 1 : 0) }, (_, at) => (
                <col key={at} className="ran-table__figure" />
              ))}
            </colgroup>
          )}
          <thead>
            <tr>
              <th scope="col">{t('event.competitor')}</th>
              {band === 'phone' ? (
                <th scope="col">{t('event.after.figures')}</th>
              ) : (
                <>
                  <th scope="col">{t('profile.columns.race')}</th>
                  {band === 'desk' &&
                    ['length', 'ascent', 'descent'].map((column) => (
                      <th scope="col" key={column}>
                        {t(`profile.columns.${column}`)}
                      </th>
                    ))}
                  <th scope="col">{t('profile.columns.time')}</th>
                  <th scope="col">{t('profile.columns.points')}</th>
                  {tools && <th scope="col">{t('event.options')}</th>}
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {drawn.map((result) => {
              const mine = mineClass(result.memberNumber, readers.me)
              const race = races.find((of) => of.id === result.raceId)
              const length = formatNumber(result.distanceKm, locale, 2)
              const ascent = formatNumber(result.ascentM, locale)
              const descent = formatNumber(result.descentM, locale)
              const climbs = result.ascentM > 0 || result.descentM > 0
              const time = formatDuration(result.seconds)
              const points = <Points run={{ result }} scored={scored} />
              const options = <RunTools result={result} slug={slug} me={readers.me} deletion={deletion} />

              return (
                <tr key={result.id} className={rowClass(mine)}>
                  <th scope="row">
                    <span className="ran-table__who">
                      <RunnerFace runner={result.runner} memberNumber={result.memberNumber} readers={readers} />
                      <span>
                        {/* An unlisted member is his name in words, and a run of somebody with no number is nobody's:
                            `memberOf` in `data/derive.ts` says why the two are not one question. */}
                        <RunnerName memberNumber={result.memberNumber} readers={readers}>
                          {result.runner === null ? t('event.someMember') : nameOf(result.runner)}
                        </RunnerName>
                        {mine !== undefined && <span className="visually-hidden"> {t('rankings.myRow')}</span>}
                        {band === 'phone' && (
                          <small>
                            {result.raceName}
                            {race !== undefined && raceKind(race.kind) !== 'length' && `, ${length} km`}
                          </small>
                        )}
                      </span>
                    </span>
                  </th>
                  {band === 'phone' ? (
                    <td>
                      <span className="ran-table__time">{time}</span>
                      <span className="ran-table__points">
                        <b>{points}</b>
                        {scored && ` ${t('event.after.pointsShort')}`}
                      </span>
                      {options}
                    </td>
                  ) : (
                    <>
                      <td className="ran-table__race">
                        {result.raceName}
                        {band === 'tablet' && (
                          <small>
                            {`${length} km`}
                            {climbs && (
                              <>
                                <span aria-hidden="true">{` · +${ascent} / −${descent} m`}</span>
                                <span className="visually-hidden">
                                  {`, ${t('event.after.finish.climb', { ascent, descent })}`}
                                </span>
                              </>
                            )}
                          </small>
                        )}
                      </td>
                      {band === 'desk' && (
                        <>
                          <td>{length}</td>
                          <td>{ascent}</td>
                          <td>{descent}</td>
                        </>
                      )}
                      <td>{time}</td>
                      <td className="ran-table__points">
                        <b>{points}</b>
                      </td>
                      {tools && <td>{options}</td>}
                    </>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {listed.length > FIRST_ROWS && <ShowAll count={listed.length} all={all} onChange={setAll} />}
    </section>
  )
}
