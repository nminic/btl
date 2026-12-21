import { useState } from 'react'
import { Prompt } from '../../components/Prompt'
import type { BtlEvent, Race, Result } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { theLeagueDeleted, THE_LEAGUE_ENTERING } from '../event/leagueResultWrites'
import { EventForm } from './EventForm'
import { whatGoesWith } from './eventDeletionWords'
import type { seasonSentenceOf } from './eventWork'
import { WHEN_WRITING_A_RACE, WHEN_WRITING_AN_EVENT } from './eventWrites'

/** Which form the window „Podaci događaja” opens, as the address names it (`AdminEvents.tsx`: `?nov=`, `?izmena=`,
 *  `?kopija=`). */
export type DataWindow = { word: 'nov' | 'izmena' | 'kopija'; value: string }

/**
 * „PODACI DOGAĐAJA” (the plan of 20.12.2026: „Današnja forma događaja sa trkama u sebi i jednim „Sačuvaj” na dnu, u
 * prozoru. Isti prozor, prazan, otvara dugme „Novi događaj” i veza iz kalendara.”), over the table.
 *
 * <p><b>The form in it IS the old screen's form</b>, `EventForm`, opened by the address as the calendar and the event's
 * page open it, and not a second form written beside it: the event and its races are one question
 * asked once, and every rule of that save (the races that wait, the kind held by its results, the day that follows the
 * first race) lives in that one file. It draws no way out of its own in the window (`inAWindow`): „Zatvori” closes the
 * window, and the table empties the address (`EventTable.tsx`).
 *
 * <p>„Kopiraj” and „Obriši događaj” stand under the form of an event that is there (the plan: „Obriši događaj, Kopiraj,
 * Odustani, Sačuvaj”); „Odustani” and „Sačuvaj” are the form's own.
 */
export function EventData({
  asked,
  events,
  onCopy,
  onDelete,
  onClose,
}: {
  asked: DataWindow
  events: readonly BtlEvent[]
  onCopy: (event: BtlEvent) => void
  onDelete: (event: BtlEvent) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  /* WHETHER THE FORM'S SAVE IS OUT, and with it the window's „Zatvori”, Escape and the two buttons under the form: the form
     cannot be left in any way while its save is out (owner, 04.10.2026, PDL, P6, „Dok čuvanje događaja traje”). */
  const [held, setHeld] = useState(false)
  const event = asked.word === 'nov' ? undefined : events.find((one) => String(one.id) === asked.value)
  const title =
    event === undefined
      ? t('eventTable.newEvent')
      : t(asked.word === 'kopija' ? 'eventTable.copyTitle' : 'eventTable.dataTitle', { name: event.name })

  return (
    <div className="event-table__window">
      <Prompt title={title} choices={[]} decline={t('eventTable.close')} onDecline={onClose} working={held ? t('results.sending') : undefined}>
        <EventForm onClose={onClose} onHeld={setHeld} />
        {asked.word === 'izmena' && event !== undefined && !held && (
          <p className="event-table__window-actions">
            <button type="button" className="button button--secondary" onClick={() => onCopy(event)}>
              {t('eventTable.copy')}
            </button>
            <button
              type="button"
              className="button button--secondary event-table__danger"
              onClick={() => onDelete(event)}
            >
              {t('eventTable.deleteEvent')}
            </button>
          </p>
        )}
      </Prompt>
    </div>
  )
}

/** What the server refused, said in the window, and nothing while it has refused nothing. */
function Refused({ answer, refusals }: { answer: Exclude<Answer, { got: 'done' }> | null; refusals: Record<string, string> }) {
  return <div role="status">{answer === null ? null : <ServerSaid answer={answer} refusals={refusals} />}</div>
}

/** One request out of a window at a time, and the refusal it met (the shape of the screen „Timovi”, PR 938). */
function useOneRequest() {
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  /* No second guard of its own: the window tells off every press while `working` stands (`components/Prompt.tsx`). */
  async function send(request: () => Promise<Answer>, done: () => void) {
    setWorking(true)

    try {
      const answer = await request()

      if (answer.got === 'done') {
        setRefused(null)
        done()
      } else {
        setRefused(answer)
      }
    } finally {
      setWorking(false)
    }
  }

  return { working, refused, send }
}

/** What else goes with a deletion: a sentence only where there is something, and unknown where it is not known. */
function GoesToo({ count, words, unknown }: { count: number | null; words: string; unknown: string }) {
  const { t } = useI18n()

  if (count === null) {
    return <p>{t(unknown)}</p>
  }

  return count === 0 ? null : <p>{t(words, { count })}</p>
}

/**
 * „OBRIŠI DOGAĐAJ?”, from the symbol of the column Akcije or from the window „Podaci događaja” (owner, 20.12.2026:
 * „Akcije usvajam”; the plan: „Destruktivne radnje (brisanje) su crvena dugmad u prozoru i uvek pitaju još jednom”),
 * over the route the old screen deletes through, in the old screen's words of what goes with it
 * (`eventDeletionWords.ts`). Enter never confirms it: the window opens on its heading.
 */
export function DeleteEvent({
  event,
  races,
  results,
  reports,
  comments,
  onDone,
  onClose,
}: {
  event: BtlEvent
  races: number
  results: number | null
  /** The reports and corrections waiting at its races, which go with it, or nothing while not known (phase 2). */
  reports: number | null
  /** Its comments, published and waiting, which go with it, or nothing while not known (phase 2). */
  comments: number | null
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneRequest()

  return (
    <Prompt
      title={t('eventTable.deleteEventAsk')}
      choices={[
        {
          label: t('eventTable.deleteEvent'),
          onChoose: () => void send(() => askTheServer(`/api/events/${String(event.id)}`, {}, 'DELETE'), onDone),
        },
      ]}
      decline={t('eventTable.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{event.name}</p>
      <p>{whatGoesWith(t, races, results)}</p>
      {/* AND WHAT WAITS AND WHAT WAS WRITTEN ABOUT IT (owner, 20.12.2026, (g): „Pitanje pred brisanje događaja broji i
          prijave na čekanju i komentare tek u fazi 2”), each said only where there is one, and said unknown where it
          is not known: never a nought that is not one. */}
      <GoesToo count={reports} words="eventTable.goes.reportsEvent" unknown="eventTable.goes.reportsUnknown" />
      <GoesToo count={comments} words="eventTable.goes.commentsEvent" unknown="eventTable.goes.commentsUnknown" />
      <p>{t('eventTable.cannotBeUndone')}</p>
      <Refused answer={refused} refusals={WHEN_WRITING_AN_EVENT} />
    </Prompt>
  )
}

/**
 * „OBRIŠI TRKU?” (the plan: „Isti oblik imaju „Obriši trku?” (broji rezultate trke)”), over `DELETE /api/races/{id}`,
 * which takes the race's results with it and tells nobody (owner, 24.08.2026 and 11.08.2026, `RaceWriteApi.remove`).
 */
export function DeleteRace({
  race,
  results,
  reports,
  onDone,
  onClose,
}: {
  race: Race
  /** The results at the race, or nothing while they are not known (a read on its way or failed). */
  results: number | null
  /** The reports and corrections waiting at the race, which go with it (R4, 5), or nothing while not known. */
  reports: number | null
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneRequest()

  return (
    <Prompt
      title={t('eventTable.deleteRaceAsk')}
      choices={[
        {
          label: t('eventTable.deleteRace'),
          onChoose: () => void send(() => askTheServer(`/api/races/${String(race.id)}`, {}, 'DELETE'), onDone),
        },
      ]}
      decline={t('eventTable.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{race.name}</p>
      <p>
        {results === null
          ? t('eventTable.raceTakesUnknown')
          : results === 0
            ? t('eventTable.raceTakesNothing')
            : t('eventTable.raceTakes', { count: results })}
      </p>
      <GoesToo count={reports} words="eventTable.goes.reportsRace" unknown="eventTable.goes.reportsUnknown" />
      <p>{t('eventTable.cannotBeUndone')}</p>
      <Refused answer={refused} refusals={WHEN_WRITING_A_RACE} />
    </Prompt>
  )
}

/**
 * „OBRIŠI REZULTAT?” (the plan: „„Obriši rezultat?” (ime, trka, vreme…)”), over the route the event's page deletes a
 * result through (`ResultsByTheLeagueApi`, PDL P9, 18.10.2026).
 */
export function DeleteResult({
  result,
  race,
  who,
  figure,
  corrections,
  season,
  onDone,
  onClose,
}: {
  result: Result
  race: Race
  who: string
  /** The time, or the distance on a race to a time limit, as the row says it. */
  figure: string
  /** The correction waiting on it, which goes with it (R4, 5), or nothing while not known. */
  corrections: number | null
  /** What the season of its race makes of the deletion (the plan: „u zamrznutoj sezoni sa rečenicom da tabela ostaje
   *  kakva je”), or nothing. */
  season: ReturnType<typeof seasonSentenceOf>
  onDone: () => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const { working, refused, send } = useOneRequest()

  return (
    <Prompt
      title={t('eventTable.deleteResultAsk')}
      choices={[
        {
          label: t('eventTable.deleteResult'),
          onChoose: () => void send(() => theLeagueDeleted(race.id, result.id), onDone),
        },
      ]}
      decline={t('eventTable.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p>{t('eventTable.resultWhose', { who, race: race.name, figure })}</p>
      <GoesToo count={corrections} words="eventTable.goes.correctionResult" unknown="eventTable.goes.reportsUnknown" />
      {season !== null && (
        <p>
          {season.said === 'before'
            ? t('eventTable.season.before')
            : t('eventTable.season.frozenDelete', { season: season.season })}
        </p>
      )}
      <p>{t('eventTable.cannotBeUndone')}</p>
      <Refused answer={refused} refusals={THE_LEAGUE_ENTERING} />
    </Prompt>
  )
}
