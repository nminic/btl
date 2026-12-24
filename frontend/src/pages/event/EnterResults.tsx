import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useFilterParams } from '../../app/useFilterParams'
import { useToday } from '../../clock/useClock'
import { Resource } from '../../components/Resource'
import { raceKind } from '../../data/raceKind'
import { raceLabel } from '../../data/raceLabel'
import { inEventOrder } from '../../data/raceOrder'
import { combineFour, useEvents, useRaces, useRunners } from '../../data/useResource'
import { useEveryResult } from '../../data/unscoredResults'
import type { RaceKind, Result, Runner } from '../../data/types'
import { RequiredMark } from '../../forms/AskedLabel'
import { heldControl } from '../../forms/held'
import { useI18n } from '../../i18n/useI18n'
import type { Answer, RowRefused } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { wordsFor as wordsOfTheServer } from '../account/serverWords'
import { Guard } from '../admin/Guard'
import { QUEUE } from '../admin/queues'
import { queueRight } from '../admin/rights'
import {
  bodyOf,
  figuresAskedOn,
  figuresOf,
  mayBeLeftOut,
  newLeagueRow,
  rowOf,
  runnerLabel,
  runnersToOffer,
  theOnlyRow,
  faultOf,
  type RowFault,
  type Figure,
  type LeagueRow,
} from './leagueResultRows'
import {
  theLeagueChanged,
  theLeagueEntered,
  THE_LEAGUE_ENTERING,
} from './leagueResultWrites'
import '../admin/Entity.css'
import '../member/Member.css'
import { SYMBOL } from '../../app/actionSymbol'
import { MemberChoice } from './MemberChoice'
import { ActionButton } from '../../components/ActionButton'
import './EnterResults.css'

/**
 * THE LEAGUE ENTERS THE RESULTS OF SEVERAL MEMBERS ON ONE RACE, OR CHANGES ONE, FROM THE EVENT PAGE.
 *
 * <p>PDL P9, „Unos rezultata sa strane događaja, za moderatora i administratora (18.10.2026)": „Moderator
 * i administrator unose, menjaju i brišu rezultate članova sa strane događaja, i ti rezultati su odmah
 * odobreni." The owner: „Klikom na unesi rezultat, očekivano je da unosim rezultate za takmičare koje
 * potvrđujem automatski, pa nema potrebe za slikom, komentarom i sl. Želim dropdown za odabir takmičara,
 * a nakon toga polja zavisno od vrste trke ... I na kraju dugme za dodaj novog, (+) ili mogu da obrišem i
 * taj red (x)”.
 *
 * <p><b>Who may open it</b> is the right that checks results („[izabrao uz moju preporuku, 18.10.2026]
 * Unos rezultata sa strane događaja otvara pravo provere rezultata"), asked by the portal's own guard,
 * and the server asks it again on every write (`ResultsByTheLeagueApi`).
 *
 * <p><b>Which race</b> rides in the address (`?trka=`), as on the member's own form: the row of the
 * event page the moderator pressed already knows it, and an address naming no race the event has run is
 * answered with a sentence rather than a guess. <b>The pencil</b> is the same screen with one row and
 * `?rezultat=`: the member is fixed and only the figures change („Olovka menja samo polja rezultata;
 * trka ostaje ista").
 *
 * <p><b>Several rows, one press, nothing written if one is wrong</b> („ako ijedan red nije ispravan,
 * ništa se ne čuva i portal kaže koji red i zašto"): the server names each row it refused, by its place
 * in what was sent, and each sentence stands in its own row.
 */
export function EnterResults() {
  return (
    <Guard need={{ of: 'right', right: queueRight(QUEUE.results) }}>
      <TheRows />
    </Guard>
  )
}

/** The id of the sentence under one row, which every control of that row is described by. */
const problemId = (at: number) => `league-row-${String(at)}-problem`

function TheRows() {
  const { locale, t } = useI18n()
  const { slug } = useParams()
  const [params] = useFilterParams()
  const today = useToday()
  /* Every result, so the pencil on a row of an unscored event finds its run (`useEveryResult`). */
  const state = combineFour(useEvents(), useRaces(), useRunners(), useEveryResult())

  return (
    <div className="member">
      <Resource state={state}>
        {([events, races, runners, results]) => {
          const event = events.find((one) => one.slug === slug)

          if (event === undefined) {
            return <h1>{t('event.notFound')}</h1>
          }

          /* Only a race that has been run, which is what the server refuses otherwise
             (`theRaceHasNotBeenRun`) and what the button on the event page is drawn for. */
          const run = inEventOrder(races.filter((one) => one.eventId === event.id)).filter(
            (one) => one.date <= today,
          )
          const race = run.find((one) => String(one.id) === params.get('trka'))

          if (race === undefined) {
            return (
              <>
                <h1>{event.name}</h1>
                <p className="profile__empty">{t(run.length === 0 ? 'report.noRaces' : 'report.noRace')}</p>
              </>
            )
          }

          const asked = params.get('rezultat')

          const back = `/${locale}/kalendar/${event.slug}`

          if (asked === null) {
            return (
              <Rows
                heading={t('leagueResults.title', { race: raceLabel(race, run, locale) })}
                kind={raceKind(race.kind)}
                scored={event.kind !== 'unscored'}
                runners={runners}
                editing={null}
                save={(rows, kind) =>
                  theLeagueEntered(
                    race.id,
                    rows.map((one) => bodyOf(one, kind)),
                  )
                }
                after={() => back}
              />
            )
          }

          const result = results.find((one) => String(one.id) === asked && one.raceId === race.id)

          if (result === undefined) {
            return (
              <>
                <h1>{event.name}</h1>
                <p className="profile__empty">{t('leagueResults.notThere')}</p>
              </>
            )
          }

          /* Whose run the pencil was pressed on, off the list of everybody ever given a number, which
             is every member a result can name; his number where the list does not know it, and where a
             run has no number at all the portal's own word for a member it cannot name
             (`event.someMember`, as the pencil on the event page is named), never the word `null`. */
          const runner = runners.find((one) => one.memberNumber === result.memberNumber)
          const name = runner === undefined ? (result.memberNumber ?? t('event.someMember')) : runnerLabel(runner)

          return (
            <Rows
              heading={t('leagueResults.editTitle', { name })}
              kind={raceKind(race.kind)}
              scored={event.kind !== 'unscored'}
              runners={runners}
              editing={{ result, name }}
              save={(rows, kind) => theLeagueChanged(race.id, result.id, figuresOf(theOnlyRow(rows), kind))}
              after={() => back}
            />
          )
        }}
      </Resource>
    </div>
  )
}

/**
 * THE ROWS OF MEMBERS AND THEIR FIGURES, AND THE ONE PRESS THAT SAVES THEM, which the event page's
 * entry and the moderator's own screen share („Jedan ekran za sve”, PDL P9, 19.10.2026): the caller
 * names the heading, the kind the rows are asked under, what the press sends and where it goes after.
 * What stands `above` the rows is the caller's too, and the press asks it first (`blockIsWrong`).
 */
function Rows({
  heading,
  kind,
  scored,
  runners,
  editing,
  save,
  after,
  above,
  blockIsWrong,
}: {
  heading: string
  /** Read through the one function that knows the three words (`data/raceKind.ts`) by the caller. */
  kind: RaceKind
  /** Whether the race the rows are on is scored: at an unscored one the climb and the fall may be left
   *  out (`mayBeLeftOut`, PDL 14.11.2026). */
  scored: boolean
  runners: Runner[]
  editing: { result: Result; name: string } | null
  save: (rows: LeagueRow[], kind: RaceKind) => Promise<Answer>
  /** Where the screen goes once the save is written. */
  after: (answer: Answer) => string
  above?: ReactNode
  /** Asked before the rows on every press, and the save waits while it says something is wrong. */
  blockIsWrong?: () => boolean
}) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [rows, setRows] = useState<LeagueRow[]>(() =>
    editing === null
      ? [newLeagueRow()]
      : /* A row names somebody or the press is refused (`whatIsWrongWith`), and the pencil's row is
           the member the result already has: his number, and for a run with no number the name the
           screen shows for him, never the word `null`. The pencil sends the figures alone. */
        [rowOf(editing.result, editing.result.memberNumber ?? editing.name, editing.name)],
  )
  /* What the screen found wrong with each row before sending, by row, after the last press. */
  const [checked, setChecked] = useState<(RowFault | undefined)[]>([])
  const [refusal, setRefusal] = useState<Exclude<Answer, { got: 'done' }> | null>(null)
  const [sending, setSending] = useState(false)
  /* A ref and not the state beside it, because two presses can arrive before one redraw (the shape
     `ReportResult.tsx` keeps): a second save of the same rows would be refused as a result the
     member already has. */
  const outstanding = useRef(false)
  const offered = runnersToOffer(runners)
  /** The form itself, so the cursor can be put on a control inside it without asking the whole
   *  document for an address (`forms/FormRenderer.tsx` keeps the same ref). */
  const sheet = useRef<HTMLFormElement>(null)
  /** Whether the last press was refused by this screen's own check, and the cursor is therefore owed
   *  to the first control that is wrong. Set on the press and spent by the effect below, so a redraw
   *  for any other reason (typing, a row taken away, the server's refusal) never moves the cursor. */
  const owed = useRef(false)
  /** How many rows there are once the row of a press of „+ Dodaj člana" is drawn, while the cursor is still owed
   *  to the box of its member. Set by the press, by a mouse or by Enter alike, and spent by the effect below. */
  const added = useRef<number | null>(null)

  /**
   * THE CURSOR GOES TO THE BOX OF THE MEMBER OF THE ROW „+ DODAJ ČLANA" HAS JUST ADDED (owner, 04.12.2026, PDL
   * „Ekran „Unos rezultata za događaj” po nacrtu 08”, (4): „posle pritiska na „+ Dodaj člana” (mišem ili Enterom)
   * fokus ide na polje Član novog reda”). The row is added at the end, so it is the last one; asked of the form by
   * its id after the draw that carries it. Nothing else moves the cursor here: typing, a row taken away and a
   * refusal leave `added` alone.
   */
  useEffect(() => {
    /* A number and not a yes: an effect still waiting from the draw before the press (the first one of the screen
       among them) is run with the press already made and the old number of rows, and a yes would send the cursor to
       the row before the new one (seen in loaded runs of the tests, 22.12.2026). */
    /* Fewer rows than are owed is that earlier draw; as many or more pays the debt, so two presses answered by one
       draw cannot leave one behind for a later draw to move the cursor with. */
    if (added.current === null || rows.length < added.current) {
      return
    }

    added.current = null
    sheet.current?.querySelector<HTMLElement>(`#league-row-${String(rows.length)}-member`)?.focus()
  })

  /**
   * THE CURSOR GOES TO THE FIRST CONTROL THAT IS WRONG, AFTER A PRESS THIS SCREEN REFUSED ITSELF.
   *
   * <p>The precedent is `forms/FormRenderer.tsx` (`owed`, and the effect that spends it). The list of
   * errors above its forms was taken away on 28.09.2026 and the cursor took over its job: the sentences
   * of the fields are announced by the cursor being put on the first of them, and `role="alert"` is
   * kept only for a sentence with no field to stand beside. A sentence drawn into a row says nothing
   * to a keyboard or a screen reader by itself: the press that was refused otherwise leaves the
   * cursor on the button, as if it had done something.
   *
   * <p>Every control of a wrong row, and every box of a wrong block, already carries
   * `aria-invalid="true"` and is described by its sentence, and the document holds them in the order
   * the screen draws them (the block first, then the rows). So the first one found is the first
   * thing that is wrong, and the document is asked rather than a row index worked out again here. No
   * dependency list, on purpose: it must run after the draw that carries the new sentences, whichever
   * draw that is, and `owed` decides whether it does anything. The server's refusal never sets it,
   * because that one is announced as an alert under the form (`ServerSaid`).
   */
  useEffect(() => {
    if (!owed.current) {
      return
    }

    owed.current = false
    sheet.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  })

  /* The server's word for each row it refused, by the row's place in what was sent. */
  const refusedRows: RowRefused[] = refusal !== null && refusal.got === 'refused' ? (refusal.rows ?? []) : []

  const wordsFor = (at: number): string | undefined => {
    const own = checked[at]

    if (own !== undefined) {
      /* The box the sentence is about stands in front of it, as the head of its column names it. */
      const said = t(own.key, own.params)

      return own.figure === undefined ? said : `${t(`newResult.${own.figure}`)}: ${said}`
    }

    const refused = refusedRows.find((one) => one.row === at)

    /* The words of a row are worked out where every refusal's are (`account/serverWords.ts`), so a
       reason this screen does not know is said the way the portal says one everywhere else. */
    return refused === undefined
      ? undefined
      : wordsOfTheServer({ got: 'refused', reason: refused.reason }, THE_LEAGUE_ENTERING, t)
  }

  const change = (at: number, next: Partial<LeagueRow>) => {
    setRows((were) => were.map((one, which) => (which === at ? { ...one, ...next } : one)))
  }

  async function send() {
    const wrong = rows.map((one) => faultOf(one, kind, scored))
    /* Both asked on every press, so the block and the rows say what is wrong with them together. */
    const blockWrong = blockIsWrong?.() === true

    setChecked(wrong)
    setRefusal(null)

    const refused = blockWrong || wrong.some((one) => one !== undefined)

    owed.current = refused

    if (refused) {
      return
    }

    outstanding.current = true
    setSending(true)

    const answer = await save(rows, kind)

    outstanding.current = false
    setSending(false)

    if (answer.got !== 'done') {
      setRefusal(answer)

      return
    }

    void navigate(after(answer))
  }

  function onSubmit(submitted: FormEvent<HTMLFormElement>) {
    submitted.preventDefault()

    if (outstanding.current) {
      return
    }

    void send()
  }

  return (
    <>
      <h1>{heading}</h1>
      <form noValidate onSubmit={onSubmit} ref={sheet} className="league-entry">
        {above}
        {/* THE MEMBERS AS THE ROWS OF A TABLE (owner, 28.11.2026: „Odobravam ekrane", the approved draft
            `08-unos-rezultata`; 04.12.2026, PDL „Ekran „Unos rezultata za događaj” po nacrtu 08”, (2): „tabela
            članova važi i za unos sa strane događaja u Kalendaru, a olovka postaje tabela od jednog reda sa
            zaključanim članom"). One table at every width, drawn in two shapes by `EnterResults.css`: a row of
            about 44px from 62.5em, and below it the member on a line of his own with the figures and the cross
            under him (O3: „radnje ostaju vidljive u redu"). The heads of the columns are the words the boxes
            always had, and every box carries its own name with the number of its row, unseen, as in the draft
            („Član, 1. red"), because the legend that said the row for it went with the group of fields. */}
        <fieldset className="league-rows-set">
          <legend className="league-rows-set__legend">{t('leagueResults.results')}</legend>
          <div className="table-scroll">
            <table className="league-rows">
              <thead>
                <tr className="league-rows__heads">
                  <td className="league-rows__number" />
                  <th scope="col" className="league-rows__member">
                    {t('leagueResults.member')}
                    <RequiredMark />
                  </th>
                  {figuresAskedOn(kind).map((figure: Figure) => (
                    <th scope="col" className="league-rows__figure" key={figure}>
                      {t(`newResult.${figure}`)}
                      {mayBeLeftOut(figure, scored) ? (
                        <span className="field__optional"> ({t('form.optional')})</span>
                      ) : (
                        <RequiredMark />
                      )}
                    </th>
                  ))}
                  <td className="league-rows__act" />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, at) => {
                  const words = wordsFor(at)
                  /* The one box the sentence is about, where it is about one; else the whole row is marked. */
                  const theBox = checked[at]?.figure
                  const said = words === undefined ? undefined : problemId(at)
                  const which = String(at + 1)
                  const inRow = (field: string) => t('leagueResults.inRow', { field, which })

                  return (
                    /* Keyed by place: a row has no identity of its own until it is written, and the
                       rows are taken away from wherever the reader presses, which re-draws the ones
                       after it with what they hold. */
                    <Fragment key={`league-row-${which}`}>
                      <tr className={words === undefined ? 'league-rows__row' : 'league-rows__row league-rows__row--said'}>
                        <th scope="row" className="league-rows__number">
                          {which}.
                        </th>
                        <td className="league-rows__member">
                          <label className="visually-hidden" htmlFor={`league-row-${which}-member`}>
                            {inRow(t('leagueResults.member'))}
                          </label>
                          {editing === null ? (
                            /* A LIST TO CHOOSE FROM THAT TAKES TYPING, opened over the boxes below (owner,
                               23.11.2026, PDL „Tri brze izmene administracije": „polje za člana postaje padajući
                               izbor u koji se kuca. Spisak predloga se otvara preko sadržaja ispod, ne gura ga
                               nadole."). It was a `Suggesting` box, whose list pushes the figures down. */
                            <MemberChoice
                              id={`league-row-${which}-member`}
                              name={`member-${which}`}
                              invalid={words !== undefined && theBox === undefined}
                              describedBy={theBox === undefined ? said : undefined}
                              value={row.typed}
                              suggestions={offered}
                              placeholder={t('leagueResults.memberPlaceholder')}
                              /* Typing over a chosen member lets go of him, as typing over a chosen race
                                 does on the member's own form: a name typed is nobody until chosen. */
                              onType={(next) => change(at, { typed: next, memberNumber: '' })}
                              onChoose={(one) => change(at, { typed: one.value, memberNumber: one.id })}
                            />
                          ) : (
                            <input
                              id={`league-row-${which}-member`}
                              className={heldControl(true)}
                              type="text"
                              readOnly
                              aria-disabled
                              value={row.typed}
                            />
                          )}
                        </td>
                        {figuresAskedOn(kind).map((figure: Figure) => (
                          <td className="league-rows__figure" key={figure}>
                            {/* The head of the column again, over the box, for the eye alone, drawn only where the
                                heads cannot stand in a line of their own over a narrow row (`EnterResults.css`): the
                                box is named by its label below whatever is drawn. */}
                            <span className="league-rows__word" aria-hidden="true">
                              {t(`newResult.${figure}`)}
                            </span>
                            <label className="visually-hidden" htmlFor={`league-row-${which}-${figure}`}>
                              {inRow(t(`newResult.${figure}`))}
                            </label>
                            <input
                              id={`league-row-${which}-${figure}`}
                              className={heldControl(false)}
                              type="text"
                              inputMode={figure === 'distanceKm' ? 'decimal' : 'numeric'}
                              value={row[figure]}
                              aria-required={!mayBeLeftOut(figure, scored)}
                              aria-invalid={words !== undefined && (theBox ?? figure) === figure}
                              aria-describedby={(theBox ?? figure) === figure ? said : undefined}
                              onChange={(typed) => change(at, { [figure]: typed.target.value })}
                            />
                          </td>
                        ))}
                        {/* The cell stays where there is no cross, so the columns of every row stand under
                            their heads (PDL, 04.12.2026: „krstić samo kad ima više od jednog reda, a kolona mu
                            ostaje"). */}
                        <td className="league-rows__act">
                          {editing === null && rows.length > 1 && (
                            <ActionButton
                              symbol={SYMBOL.cross}
                              word={t('leagueResults.remove')}
                              className="entity-open entity-delete"
                              name={t('leagueResults.removeRow', { which })}
                              onClick={() => {
                                setRows((were) => were.filter((_, one) => one !== at))
                                setChecked([])
                                setRefusal(null)
                              }}
                            />
                          )}
                        </td>
                      </tr>
                      {/* What is wrong with the row, under the whole of it (PDL, 04.12.2026: „rečenica greške
                          stoji ispod reda"). */}
                      {words !== undefined && (
                        <tr className="league-rows__said">
                          <td colSpan={figuresAskedOn(kind).length + 3}>
                            <p className="field__error" id={said}>
                              {words}
                            </p>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          {editing === null && (
            <p className="league-rows-set__more">
              <button
                type="button"
                className="button button--secondary"
                onClick={() => {
                  /* Enter on the button presses it as a click does, so both arrive here (PDL, 04.12.2026, (3):
                     „Enter na „+ Dodaj člana” dodaje red"); Enter in a box still saves, as the form's own. */
                  added.current = rows.length + 1
                  setRows((were) => [...were, newLeagueRow()])
                }}
              >
                + {t('leagueResults.addRow')}
              </button>
            </p>
          )}
        </fieldset>
        <p className="league-entry__save">
          <button type="submit" className="button button--primary">
            {t('leagueResults.save')}
          </button>
        </p>
        {sending && <p role="status">{t('leagueResults.saving')}</p>}
        {refusal !== null && <ServerSaid answer={refusal} refusals={THE_LEAGUE_ENTERING} />}
      </form>
    </>
  )
}
