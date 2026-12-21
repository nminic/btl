import { useState } from 'react'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionButton } from '../../components/ActionButton'
import { clearResourceCache } from '../../data/client'
import { raceLabel } from '../../data/raceLabel'
import { inEventOrder } from '../../data/raceOrder'
import type { BtlEvent, League, Race } from '../../data/types'
import { formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import type { Suggestion } from '../../forms/types'
import { askTheServer, type Answer } from '../account/askTheServer'
import { isTheSessionEnded } from '../account/serverWords'
import { SignedOutWhileSaving } from '../account/SignedOutWhileSaving'
import { TheSiteIsLocked } from '../account/TheSiteIsLocked'
import { MemberChoice } from '../event/MemberChoice'
import { eventsInTheLeague, offersFor, type Offer } from './leagueTableList'
import { WHEN_MODERATING_LEAGUE_RACES } from './leagueWrites'
import '../Leagues.css'

/**
 * THE PART „TRKE U LIGI” OF THE WINDOW „IZMENA LIGE”: WHICH RACES COUNT TOWARDS ONE LEAGUE, AND THE ONE BOX THAT PUTS
 * A RACE OR A WHOLE EVENT THERE.
 *
 * <p><b>Owner, PDL P15a, 22.09.2026:</b> „Mogu ih dodati sa strane lige, preko opcije +, jednu po jednu. Uzmi u obzir
 * da mogu dodavati trke u ligu i tokom godine te lige.” And 12.09.2026: „selekcijom događaja, selektujem automatski i
 * sve njegove trke, a mogu i samo da selektujem neku od trka.” Since 21.11.2026 the box stands in the change of the
 * league itself, under its prizes; since 21.12.2026 in the window of that change (the plan of the screen „Lige”,
 * accepted whole: „Jedno polje sa predlozima iz sezone lige; izbor događaja dodaje sve njegove trke, izbor trke samo
 * nju”), where every event the league counts a race of says how many of its races are in („2 od 3 trke”, owner
 * 21.12.2026, Lige (2)) and offers each race left out with „Dodaj u ligu”.
 *
 * <p><b>A FROZEN LEAGUE OFFERS NOTHING BUT TAKING A RACE OUT</b> (owner, 03.10.2026: „SME DA SE IZBACI ALI SE JEBENA
 * TABELA NE PRERAČUNAVA!”, and 22.09.2026: a change of a frozen league is refused), and says so before anything is
 * pressed, which is the plan's „razlog se kaže pre kucanja, a ne posle”.
 *
 * <p><b>THIS PART DECIDES NOTHING AND THE ROUTE DECIDES EVERYTHING.</b> Every refusal the route names is drawn as its
 * own sentence (`WHEN_MODERATING_LEAGUE_RACES`), the lock of the trial period and an ended session as the portal draws
 * them everywhere. What is counted is not held here: a write the route accepted drops the list of leagues
 * (`onWritten`), the screen reads it again and hands this part the league as the server now holds it, so the count in
 * the row and the list in the window cannot say two things about one league.
 */
export function LeagueRaceModeration({
  league,
  races,
  events,
  onWritten,
}: {
  league: League
  races: readonly Race[]
  events: readonly BtlEvent[]
  /** That the route has accepted a change, with what to say of it. */
  onWritten: (said: string) => void
}) {
  const { locale, t } = useI18n()
  /** What is typed in the box, which chooses nothing until a row of its list is chosen. */
  const [typed, setTyped] = useState('')
  const [refused, setRefused] = useState<string | null>(null)
  /** The press met the lock of the trial period (owner, 22.10.2026 and 23.10.2026), drawn as the portal draws it. */
  const [locked, setLocked] = useState(false)
  /** The session ended under the press (owner, 06.12.2026), drawn as the portal draws it. */
  const [signedOut, setSignedOut] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  const partId = `league-races-${String(league.id)}`
  const boxId = `${partId}-box`
  const listed = eventsInTheLeague(league, races, events)
  const offers: Offer[] = league.frozen
    ? []
    : offersFor(
        league,
        races,
        events,
        (event) => `${event.name} · ${formatShortDate(event.date, locale)} · ${t('admin.wholeEvent')}`,
        (race, of) => raceLabel(race, [...of], locale),
      )
  const suggestions: Suggestion[] = offers.map((one) => ({ id: one.id, value: one.label, said: one.label, fills: {} }))

  /** The sentence for a refusal the route named, and one sentence for one it has no words for. */
  function sentenceFor(reason: string | null): string {
    const known =
      reason !== null && Object.hasOwn(WHEN_MODERATING_LEAGUE_RACES, reason)
        ? WHEN_MODERATING_LEAGUE_RACES[reason]
        : undefined

    return known === undefined ? t('admin.leagueRefused.unknown') : t(known)
  }

  async function answered(asking: Promise<Answer>, said: string): Promise<void> {
    const answer = await asking

    if (answer.got === 'done') {
      setRefused(null)
      setLocked(false)
      setSignedOut(null)
      /* The list of leagues and the calendar both moved: a race in or out of a league that highlights its events moves
         what the calendar draws gold (owner, PDL 24.11.2026). */
      clearResourceCache('leagues')
      clearResourceCache('events')
      onWritten(said)

      return
    }

    const ended = isTheSessionEnded(answer)

    setLocked(answer.got === 'locked')
    setSignedOut(ended ? answer : null)
    setRefused(answer.got === 'locked' || ended ? null : sentenceFor(answer.got === 'refused' ? answer.reason : null))
  }

  function add(offer: Offer) {
    const asking = offer.race === null ? { eventId: offer.event.id } : { raceId: offer.race.id }

    void answered(askTheServer(`/api/leagues/${String(league.id)}/races`, asking), t('admin.leagueRaceAdded'))
  }

  function addOne(race: Race) {
    void answered(askTheServer(`/api/leagues/${String(league.id)}/races`, { raceId: race.id }), t('admin.leagueRaceAdded'))
  }

  function takeOut(race: Race) {
    void answered(
      askTheServer(`/api/leagues/${String(league.id)}/races/${String(race.id)}`, {}, 'DELETE'),
      t('admin.leagueRaceDropped'),
    )
  }

  return (
    <section className="league-window__part" id={partId} aria-labelledby={`${partId}-title`}>
      {/* Where the window opened at this part starts (`LeagueWindows.tsx`): the box, or the heading where there is none. */}
      <h2
        className="leagues__counting-title"
        id={`${partId}-title`}
        tabIndex={-1}
        data-part-start={league.frozen || offers.length === 0 ? true : undefined}
      >
        {t('admin.leagueRaces')}
      </h2>

      {/* A frozen league says why once, at the top of the window (`LeagueWindows.tsx`), and offers no box. */}
      {league.frozen ? null : offers.length === 0 ? (
        <p className="profile__empty">{t('admin.noEventsOfSeason', { season: league.season })}</p>
      ) : (
        <div className="rankings__field league-window__box" data-part-start>
          <label htmlFor={boxId}>{t('leagueTable.addEventOrRace', { season: league.season })}</label>
          <MemberChoice
            id={boxId}
            name={boxId}
            value={typed}
            suggestions={suggestions}
            invalid={false}
            describedBy={undefined}
            required={false}
            listLabel={t('leagueTable.offered', { season: league.season })}
            onType={setTyped}
            onChoose={(one) => {
              setTyped('')

              for (const offer of offers.filter((each) => each.id === one.id)) {
                add(offer)
              }
            }}
          />
        </div>
      )}

      {listed.length === 0 ? (
        <p className="profile__empty">{t('leagues.noCounting')}</p>
      ) : (
        <ul className="leagues__events">
          {listed.map(({ event, counted, outside }) => {
            const all = inEventOrder(races.filter((race) => race.eventId === event.id))

            return (
              <li key={event.id}>
                <h3 className="leagues__event-name league-window__event">
                  <span>
                    {event.name} · {formatShortDate(event.date, locale)}
                  </span>
                  <span className="league-window__share">
                    {t('leagueTable.ofTheRaces', { count: counted.length + outside.length, counted: counted.length })}
                  </span>
                </h3>

                <ul className="leagues__event-races">
                  {inEventOrder([...counted, ...outside]).map((race) =>
                    counted.includes(race) ? (
                      <li key={race.id} className="leagues__counted-race">
                        <span>{raceLabel(race, all, locale)}</span>
                        <ActionButton
                          symbol={SYMBOL.cross}
                          word={t('admin.dropRace')}
                          className="button button--secondary"
                          name={t('admin.dropRaceNamed', { race: raceLabel(race, all, locale) })}
                          onClick={() => takeOut(race)}
                        />
                      </li>
                    ) : (
                      <li key={race.id} className="leagues__counted-race league-window__outside">
                        <span>
                          {raceLabel(race, all, locale)} · {t('leagueTable.notInTheLeague')}
                        </span>
                        {/* A frozen league is locked but for dropping a race and being deleted (owner, 03.10.2026; the
                            plan of 21.12.2026): the race it does not count is a fact to read, with no way in. */}
                        {league.frozen ? null : (
                          <button
                            type="button"
                            className="button button--secondary"
                            aria-label={t('leagueTable.addRaceNamed', { race: raceLabel(race, all, locale) })}
                            onClick={() => addOne(race)}
                          >
                            {t('admin.addRace')}
                          </button>
                        )}
                      </li>
                    ),
                  )}
                </ul>
              </li>
            )
          })}
        </ul>
      )}

      <p className="member__note">
        {league.frozen ? t('leagueTable.frozenTable') : t('leagueTable.racesNote', { season: league.season })}
      </p>

      {locked && <TheSiteIsLocked />}

      {signedOut !== null && <SignedOutWhileSaving answer={signedOut} />}

      {refused === null ? null : (
        <p role="alert" className="entity-row-note">
          {refused}
        </p>
      )}
    </section>
  )
}
