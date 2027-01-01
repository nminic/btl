import '../../styles/table.css'
import { useState } from 'react'
import { Link } from 'react-router'
import type { Edition } from '../../data/servedEditions'
import { formatDate, formatShortMonth } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { EventCard } from './EventCard'
import { GroupKey, groupKey } from './GroupKey'
import { columnsOf, FIRST_OF_THE_CLUB, theClub, type Band } from './loyalty'
import { figureOfRun } from './runFigure'
import { nameOf, RunnerFace, RunnerName, type Readers } from './RunnerFace'
import { groupOf, groupsIn, lengthColour, runsOf, type Run } from './runs'
import { ShowAll } from './ShowAll'

/** Over this many runnings the years are written short on every width. */
const YEARS_IN_FULL = 14

/**
 * THE YEAR OF A RUNNING, short where there is no room for it, with the month where another running of the same year stands
 * beside it. What is seen and what is said out loud are two things, because „’24" is read as nothing.
 */
export function yearOnTop(edition: Edition, among: readonly Edition[], short: boolean, locale: string) {
  const year = edition.date.slice(0, 4)
  const again = among.some((one) => one.id !== edition.id && one.date.startsWith(year))
  const seen = short ? `’${year.slice(2)}` : year

  return again
    ? { seen: `${formatShortMonth(edition.date, locale)} ${seen}`, heard: formatDate(edition.date, locale) }
    : { seen, heard: year }
}

/**
 * „KLUB LOJALNOSTI" (owner, 26.12.2026: „Svi koji su ikad trcali, i neka se ne zove onda Stalna postava, nego Klub
 * lojalnosti"): every member who ever came, against the runnings he came to, a dot in the colour of the length he ran.
 * The first seven, and the rest on the same place.
 *
 * @param going the running still ahead and the numbers of those who are going to it, where the reader is shown them: a
 *              column of its own, „Ide", before the race. A running that has a column already, since somebody's run of it
 *              is in, gets no second one: who is going and has no run stands in that column (owner, 26.12.2026)
 */
export function LoyaltyClub({
  shown,
  here,
  whole,
  readers,
  band,
  going,
}: {
  shown: readonly Edition[]
  /** The key of the running this page is about, whose year is brighter than the others. */
  here: number
  whole: boolean
  readers: Readers
  band: Band
  going?: { edition: Edition; members: ReadonlySet<string> }
}) {
  const { locale, t } = useI18n()
  const [all, setAll] = useState(false)
  const club = theClub(shown)
  const { before, columns } = columnsOf(shown, band)
  const short = band !== 'desk' || shown.length > YEARS_IN_FULL
  const apart = columnApart(shown, going?.edition)

  return (
    <EventCard
      title={t('event.after.club.title')}
      aside={
        <GroupKey groups={groupsIn(shown.flatMap(runsOf))}>
          {going !== undefined && (
            <li>
              <i className="event-dot event-dot--goes" aria-hidden="true" />
              {t('event.after.club.going')}
            </li>
          )}
        </GroupKey>
      }
    >
      <div className="table-scroll">
        <table className={whole ? 'club club--whole' : 'club'}>
          <caption className="visually-hidden">{t('event.after.club.title')}</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="visually-hidden">{t('event.after.club.member')}</span>
              </th>
              {before.length > 0 && <th scope="col">{t('event.after.club.earlier')}</th>}
              {columns.map((edition) => (
                <Year
                  key={edition.id}
                  {...yearOnTop(edition, shown, short, locale)}
                  edition={edition.id === here ? undefined : edition}
                />
              ))}
              {apart !== undefined && <Year {...yearOnTop(apart, shown, short, locale)} />}
            </tr>
          </thead>
          <tbody>
            {club.slice(0, all ? undefined : FIRST_OF_THE_CLUB).map((member) => {
              const earlier = before.filter((one) => member.runs.has(one.id)).length

              return (
                <tr key={member.memberNumber}>
                  <th scope="row">
                    <span className="club__who">
                      <RunnerFace runner={member.runner} memberNumber={member.memberNumber} readers={readers} />
                      <RunnerName memberNumber={member.memberNumber} readers={readers}>
                        {nameOf(member.runner)}
                      </RunnerName>
                    </span>
                  </th>
                  {before.length > 0 && (
                    <td>
                      {earlier === 0 ? (
                        <Nothing />
                      ) : (
                        <>
                          <b aria-hidden="true">{`${String(earlier)}×`}</b>
                          <span className="visually-hidden">{t('event.after.club.times', { count: earlier })}</span>
                        </>
                      )}
                    </td>
                  )}
                  {columns.map((edition) => {
                    const run = member.runs.get(edition.id)

                    return (
                      <td key={edition.id}>
                        {run !== undefined ? (
                          <Dot run={run} />
                        ) : going?.edition.id === edition.id && going.members.has(member.memberNumber) ? (
                          <Goes />
                        ) : (
                          <Nothing />
                        )}
                      </td>
                    )
                  })}
                  {apart !== undefined && <td>{going?.members.has(member.memberNumber) ? <Goes /> : <Nothing />}</td>}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {club.length > FIRST_OF_THE_CLUB && <ShowAll count={club.length} all={all} onChange={setAll} />}
    </EventCard>
  )
}

/** The running of the column „Ide" alone, where the running has no column among the runs. */
export function columnApart(shown: readonly Edition[], going: Edition | undefined): Edition | undefined {
  return shown.some((one) => one.id === going?.id) ? undefined : going
}

function Goes() {
  const { t } = useI18n()

  return (
    <>
      <i className="club__dot club__dot--goes" aria-hidden="true" />
      <span className="visually-hidden">{t('event.after.club.goes')}</span>
    </>
  )
}

/**
 * The head of a column: the year, and the way to the page of that running (owner, 01.01.2027: „Kreni sa vezama između trka").
 *
 * The link says the race and the year, since a year alone does not say where it leads. The column goes on being called by
 * the year alone, because its name is read out again before every cell under it.
 *
 * @param edition the running it leads to, and nothing for the column of the page the reader is on
 */
function Year({ seen, heard, edition }: { seen: string; heard: string; edition?: Edition }) {
  const { locale, t } = useI18n()

  if (edition === undefined) {
    return (
      <th scope="col" className="club__here">
        <span aria-hidden="true">{seen}</span>
        <span className="visually-hidden">{heard}</span>
      </th>
    )
  }

  return (
    <th scope="col" aria-label={heard}>
      <Link className="club__year" to={`/${locale}/kalendar/${edition.slug}`}>
        <span aria-hidden="true">{seen}</span>
        <span className="visually-hidden">{t('event.after.club.edition', { race: edition.name, when: heard })}</span>
      </Link>
    </th>
  )
}

function Nothing() {
  return <i className="club__none" aria-hidden="true" />
}

function Dot({ run }: { run: Run }) {
  const { locale, t } = useI18n()
  const group = groupOf(run.race)
  const said = `${t(groupKey(group))}, ${figureOfRun(run, locale)}`

  return (
    <>
      <i className="club__dot" style={{ '--tone': lengthColour(group) }} title={said} aria-hidden="true" />
      <span className="visually-hidden">{said}</span>
    </>
  )
}
