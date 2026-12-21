import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Markdown } from '../../components/Markdown'
import { Prompt } from '../../components/Prompt'
import { useToday } from '../../clock/useClock'
import { clearResourceCache } from '../../data/client'
import type { BtlEvent, League, Race } from '../../data/types'
import type { FormValues } from '../../forms/types'
import { formatShortDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { LeagueMark } from '../league/LeagueMark'
import { EntityEditor, type Saving } from './EntityEditor'
import { LEAGUES, recordsOf, type Overlay } from './entityForms'
import { LeagueMarkModeration } from './LeagueMarkModeration'
import { LeagueRaceModeration } from './LeagueRaceModeration'
import { seasonChoices } from './leagueSeasons'
import { freezesOn } from './leagueTableList'
import { identityIn, upsertFrom, WHEN_WRITING_A_LEAGUE } from './leagueWrites'

/** Nothing of a league is held beside the server's answer: the list is read again after every write. */
const NOTHING: Overlay = { edits: {}, creations: {}, deletions: {} }

/** The parts of the window „Izmena lige”, in the order of the old form (the plan: „Tri dela, istim redom kao danas”),
 *  and the two fields of the part „Podaci” a press in the column „Tekst” opens it at. */
export type LeaguePart = 'data' | 'rules' | 'prizes' | 'mark' | 'races'

/**
 * THE WRITE OF THE FORM OF A LEAGUE, A NEW ONE TO `POST /api/leagues` AND ONE THAT STANDS TO `PUT` ON ITS OWN ADDRESS.
 *
 * <p>The identity of a new one is the database's, read off the 201 by `identityIn`, which refuses anything that is not
 * a whole number above nought; a 201 with none in it is said as a league saved that cannot be drawn yet (the sentence
 * of the old screen, `admin.leagueSavedUnseen`). The list of leagues and the calendar are dropped on every write that
 * went through, because the box „Istakni događaje” this save may have moved decides what the calendar draws gold.
 */
async function saveTheLeague(values: FormValues, league: League | null, t: (key: string) => string): Promise<Saving> {
  const answer = await askTheServer(
    league === null ? '/api/leagues' : `/api/leagues/${String(league.id)}`,
    upsertFrom(values),
    league === null ? 'POST' : 'PUT',
  )

  if (answer.got !== 'done') {
    return { said: <ServerSaid answer={answer} refusals={WHEN_WRITING_A_LEAGUE} /> }
  }

  clearResourceCache('leagues')
  clearResourceCache('events')

  if (league !== null) {
    return { written: String(league.id) }
  }

  const made = identityIn(answer.body)

  if (made === null) {
    return {
      said: (
        <p className="field__error" role="alert">
          {t('admin.leagueSavedUnseen')}
        </p>
      ),
    }
  }

  return { written: String(made) }
}

/**
 * „NOVA LIGA”: the form of the old screen, in a window, with the box „Istakni događaje” and no mark and no races, which
 * a league has no identity to be given before it is saved. After the first „Sačuvaj” the same window becomes „Izmena
 * lige” on its part „Trke u ligi” (the plan: „Posle prvog „Sačuvaj” isti prozor postaje „Izmena lige” i otvara deo
 * Trke u ligi, pa se trke dodaju bez novog traženja”).
 */
export function LeagueNew({ onMade, onClose }: { onMade: (id: number) => void; onClose: () => void }) {
  const { t } = useI18n()
  const today = useToday()

  return (
    <Prompt title={t('leagueTable.newLeague')} choices={[]} decline={t('leagueTable.close')} onDecline={onClose}>
      <div className="league-window">
        <EntityEditor
          entity={LEAGUES}
          editing={{ mode: 'new' }}
          titleKey="leagueTable.part.data"
          options={{ season: seasonChoices(today, '') }}
          save={(values) => saveTheLeague(values, null, t)}
          onCreated={(id) => onMade(Number(id))}
          onDone={onClose}
        />
      </div>
    </Prompt>
  )
}

/** The words of the part links, in the order the parts stand. */
const PARTS: { part: 'data' | 'mark' | 'races'; key: string }[] = [
  { part: 'data', key: 'leagueTable.part.data' },
  { part: 'mark', key: 'leagueTable.part.mark' },
  { part: 'races', key: 'leagueTable.part.races' },
]

/**
 * WHERE A PART OF THE WINDOW STARTS, for the press that opens the window at it and for the links at its top: the part
 * „Podaci” itself and its two fields of text, the heading of „Znak lige”, and in „Trke u ligi” the box of races or,
 * where a frozen league or a season with nothing left to take has none, its heading (`data-part-start`,
 * `LeagueRaceModeration.tsx`).
 */
function startOf(league: League, part: LeaguePart): string {
  const id = String(league.id)

  return {
    data: `#league-data-${id}`,
    rules: `#league-data-${id} #field-rules`,
    prizes: `#league-data-${id} #field-prizes`,
    mark: `#league-mark-${id}`,
    races: `#league-races-${id} [data-part-start], #league-races-${id} [data-part-start] input`,
  }[part]
}

/** Scrolls to every element the selector finds and gives the last of them the focus, in the order of the document. */
function goTo(selector: string) {
  for (const start of document.querySelectorAll<HTMLElement>(selector)) {
    start.scrollIntoView({ block: 'start' })
    start.focus()
  }
}

/**
 * „IZMENA LIGE”: THE THREE PARTS OF THE OLD FORM, IN ITS ORDER, IN ONE WINDOW OVER THE TABLE (the plan, accepted whole
 * 21.12.2026: „Prozor Izmena lige, isti delovi istim redom; trke ostaju u izmeni lige, ispod nagrada (odluka od
 * 21.11.2026)”). A press in the table opens it at the part it is about: the name at „Podaci”, „Propozicije” and
 * „Nagrade” at their fields, the mark at „Znak lige”, the count and „Dodaj trku” at „Trke u ligi”.
 *
 * <p><b>A FROZEN LEAGUE IS READ AND NOT CHANGED, AND IT IS SAID BEFORE ANYTHING IS TYPED</b> (the plan: „Prozor Izmena
 * lige se otvara sa zaključanim poljima i rečenicom „Sezona ove lige je zamrznuta. Trke se mogu samo izbaciti.””, and
 * „da zamrznuta liga u prozoru ne nudi nijedno polje koje bi server odbio”): its data and its mark are text, and the
 * only control left is taking a race out (owner, 03.10.2026). Frozen is the server's word (`League.frozen`), the one
 * question its routes ask before they refuse.
 *
 * <p>The league drawn is the one the list holds now, read again after every write, so the window and the row never
 * say two things.
 */
export function LeagueChange({
  league,
  races,
  events,
  part,
  onSaid,
  onClose,
}: {
  league: League
  races: readonly Race[]
  events: readonly BtlEvent[]
  part: LeaguePart
  onSaid: (words: ReactNode) => void
  onClose: () => void
}) {
  const { locale, t } = useI18n()
  const today = useToday()
  /* A save of the data hands back the confirmation of the form; the form is drawn again over the league as it now
     stands once it is put away, and the window stays: two parts beside it are still to be worked in. */
  const [round, setRound] = useState(0)
  const saved = useRef(false)
  const record = recordsOf(LEAGUES, [league], NOTHING)[0]

  /* AT THE PART IT WAS OPENED FOR, after the window has put the focus on its own title (`components/Prompt.tsx`), so
     what the press was about is the first thing in view and under the cursor. The editor of the texts arrives a moment
     after the window (`TextEditor`), so the part is waited for as the document changes, and once found it is not
     looked for again: a list read again must not take the reader back to where he started. */
  useEffect(() => {
    if (part === 'data') {
      return undefined
    }

    const selector = startOf(league, part)
    const watching = new MutationObserver(look)
    const frame = requestAnimationFrame(() => {
      watching.observe(document.body, { childList: true, subtree: true })
      look()
    })

    function look() {
      for (const start of document.querySelectorAll<HTMLElement>(selector)) {
        watching.disconnect()
        start.scrollIntoView({ block: 'start' })
        start.focus()
      }
    }

    return () => {
      cancelAnimationFrame(frame)
      watching.disconnect()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Prompt
      title={t('leagueTable.changeTitle', { league: league.name })}
      choices={[]}
      decline={t('leagueTable.close')}
      onDecline={onClose}
    >
      <div className="league-window">
        <nav className="league-window__parts" aria-label={t('leagueTable.parts')}>
          {PARTS.map((one) => (
            <button key={one.part} type="button" className="league-window__part-link" onClick={() => goTo(startOf(league, one.part))}>
              {t(one.key)}
            </button>
          ))}
        </nav>

        {league.frozen ? (
          <FrozenData league={league} />
        ) : (
          <section className="league-window__part" id={`league-data-${String(league.id)}`} tabIndex={-1}>
            {record !== undefined && (
              <EntityEditor
                key={round}
                entity={LEAGUES}
                editing={{ mode: 'one', record }}
                titleKey="leagueTable.part.data"
                openAt={part === 'rules' || part === 'prizes' ? part : undefined}
                options={{ season: seasonChoices(today, String(league.season)) }}
                save={async (values) => {
                  const outcome = await saveTheLeague(values, league, t)

                  if ('written' in outcome) {
                    saved.current = true
                    onSaid(t('leagueTable.dataSaved', { league: String(values.name) }))
                  }

                  return outcome
                }}
                onDone={() => {
                  if (saved.current) {
                    saved.current = false
                    setRound((was) => was + 1)

                    return
                  }

                  onClose()
                }}
              />
            )}
            <p className="member__note">{t('leagueTable.highlightHint')}</p>
          </section>
        )}

        {league.frozen ? (
          <section className="leagues__counting" aria-labelledby={`league-mark-${String(league.id)}`}>
            <h2 className="leagues__counting-title" id={`league-mark-${String(league.id)}`} tabIndex={-1}>
              {t('leagueMark.title')}
            </h2>
            <p className="leagues__mark-standing">
              <LeagueMark league={league} />
              <span>{t(league.logo === null ? 'leagueMark.none' : 'leagueMark.standing')}</span>
            </p>
          </section>
        ) : (
          <LeagueMarkModeration league={league} />
        )}

        <LeagueRaceModeration league={league} races={races} events={events} onWritten={onSaid} />

        {league.frozen && (
          <p className="member__note">
            {t('leagueTable.frozenSince', { day: formatShortDate(freezesOn(league.season), locale) })}
          </p>
        )}
      </div>
    </Prompt>
  )
}

/** The data of a frozen league, read and not changed: every field the form would have offered, as text. */
function FrozenData({ league }: { league: League }) {
  const { t } = useI18n()

  return (
    <section
      className="league-window__part"
      id={`league-data-${String(league.id)}`}
      tabIndex={-1}
      aria-labelledby={`league-data-${String(league.id)}-title`}
    >
      <h2 className="leagues__counting-title" id={`league-data-${String(league.id)}-title`}>
        {t('leagueTable.part.data')}
      </h2>
      <p className="league-window__frozen" role="note">
        {t('admin.leagueRefused.theSeasonIsFrozen')}
      </p>
      <p className="member__note">{t('leagueTable.frozenReadOnly')}</p>
      <dl className="league-window__read">
        <div>
          <dt>{t('admin.field.leagueName')}</dt>
          <dd>{league.name}</dd>
        </div>
        <div>
          <dt>{t('admin.address')}</dt>
          <dd>/liga/{league.slug}</dd>
        </div>
        <div>
          <dt>{t('rankings.season')}</dt>
          <dd>{league.season}</dd>
        </div>
        <div>
          <dt>{t('leagues.rules')}</dt>
          <dd>{league.rules === '' ? t('leagueTable.noRules') : <Markdown text={league.rules} />}</dd>
        </div>
        <div>
          <dt>{t('leagues.prizes')}</dt>
          <dd>{league.prizes === '' ? t('leagueTable.noPrizes') : <Markdown text={league.prizes} />}</dd>
        </div>
        <div>
          <dt>{t('admin.field.highlightsEvents')}</dt>
          <dd>{t(league.highlightsEvents ? 'leagueTable.yes' : 'leagueTable.no')}</dd>
        </div>
      </dl>
    </section>
  )
}

/**
 * „OBRIŠI LIGU?” from the column „Akcije”, over the route the old screen calls, at any moment and whatever its season
 * (owner, 22.09.2026: „Propratna liga se briše u bilo kom trenutku, bez obzira na to da li je sezona zamrznuta”), with
 * what stays said before the press (the plan: „isto pitanje, uz rečenicu šta ostaje”).
 */
export function DeleteLeague({ league, onDone, onClose }: { league: League; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n()
  const [working, setWorking] = useState(false)
  const [refused, setRefused] = useState<Exclude<Answer, { got: 'done' }> | null>(null)

  async function send() {
    setWorking(true)

    try {
      const answer = await askTheServer(`/api/leagues/${String(league.id)}`, {}, 'DELETE')

      if (answer.got === 'done') {
        clearResourceCache('leagues')
        clearResourceCache('events')
        onDone()
      } else {
        setRefused(answer)
      }
    } finally {
      setWorking(false)
    }
  }

  return (
    <Prompt
      title={t('admin.leagueDeleteAsk')}
      choices={[{ label: t('leagueTable.deleteYes'), onChoose: () => void send() }]}
      decline={t('leagueTable.cancel')}
      onDecline={onClose}
      working={working ? t('results.sending') : undefined}
    >
      <p className="league-window__who">{league.name}</p>
      <p>{t('leagueTable.deleteSays')}</p>
      <div role="status">{refused === null ? null : <ServerSaid answer={refused} refusals={WHEN_WRITING_A_LEAGUE} />}</div>
    </Prompt>
  )
}
