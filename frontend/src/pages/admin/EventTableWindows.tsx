import { useState } from 'react'
import { Prompt } from '../../components/Prompt'
import type { BtlEvent, Race, Result } from '../../data/types'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { theLeagueDeleted, THE_LEAGUE_ENTERING } from '../event/leagueResultWrites'
import { AdminEvents } from './AdminEvents'
import { whatGoesWith } from './eventDeletionWords'
import { WHEN_WRITING_A_RACE, WHEN_WRITING_AN_EVENT } from './eventWrites'

/** Which form the window „Podaci događaja” opens, as the address names it (`AdminEvents.tsx`: `?nov=`, `?izmena=`,
 *  `?kopija=`). */
export type DataWindow = { word: 'nov' | 'izmena' | 'kopija'; value: string }

/**
 * „PODACI DOGAĐAJA” (the plan of 20.12.2026: „Današnja forma događaja sa trkama u sebi i jednim „Sačuvaj” na dnu, u
 * prozoru. Isti prozor, prazan, otvara dugme „Novi događaj” i veza iz kalendara.”), over the table.
 *
 * <p><b>The form in it IS the old screen's form</b>, `AdminEvents` opened by the address exactly as the calendar and
 * the event's page open it there, and not a second form written beside it: the event and its races are one question
 * asked once, and every rule of that save (the races that wait, the kind held by its results, the day that follows the
 * first race) lives in that one file, which this phase does not touch. The old form empties the address when it is
 * done, and the table closes the window on that (`EventTable.tsx`).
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
  const event = asked.word === 'nov' ? undefined : events.find((one) => String(one.id) === asked.value)
  const title =
    event === undefined
      ? t('eventTable.newEvent')
      : t(asked.word === 'kopija' ? 'eventTable.copyTitle' : 'eventTable.dataTitle', { name: event.name })

  return (
    <div className="event-table__window">
      <Prompt title={title} choices={[]} decline={t('eventTable.close')} onDecline={onClose}>
        <AdminEvents />
        {asked.word === 'izmena' && event !== undefined && (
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
  onDone,
  onClose,
}: {
  event: BtlEvent
  races: number
  results: number | null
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
  onDone,
  onClose,
}: {
  race: Race
  /** The results at the race, or nothing while they are not known (a read on its way or failed). */
  results: number | null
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
  onDone,
  onClose,
}: {
  result: Result
  race: Race
  who: string
  /** The time, or the distance on a race to a time limit, as the row says it. */
  figure: string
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
      <p>{t('eventTable.cannotBeUndone')}</p>
      <Refused answer={refused} refusals={THE_LEAGUE_ENTERING} />
    </Prompt>
  )
}
