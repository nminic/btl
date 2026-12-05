import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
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
import { AskedLabel, RequiredMark } from '../../forms/AskedLabel'
import { DatePicker } from '../../forms/DatePicker'
import { dogadjaj, unosRezultata } from '../../forms/definitions'
import { heldControl } from '../../forms/held'
import { PlaceField } from '../../forms/PlaceField'
import { withThePlace } from '../../forms/withThePlace'
import { limitOf, optionsFor } from '../../forms/records'
import { Suggesting } from '../../forms/Suggesting'
import { useI18n } from '../../i18n/useI18n'
import type { Answer, RowRefused } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { wordsFor as wordsOfTheServer } from '../account/serverWords'
import { Guard } from '../admin/Guard'
import { QUEUE } from '../admin/queues'
import { queueRight } from '../admin/rights'
import { everyEventToOffer } from '../member/eventsToOffer'
import { racesToOffer } from '../member/racesToOffer'
import { useSeasonsOpenForAReport } from '../member/useSeasonsOpenForAReport'
import {
  aNewEditionOf,
  changingTheDay,
  choosingTheEvent,
  choosingTheRace,
  emptyBlock,
  eventAndRaceOf,
  figuresOfANewRace,
  hintOf,
  kindOfTheRows,
  theEventPageAfter,
  theRowsAreScored,
  typingTheEvent,
  typingTheRace,
  whatIsWrongWithTheBlock,
  yearsOfTheDay,
  type TheBlock,
} from './eventAndRace'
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
  whatIsWrongWith,
  type Figure,
  type LeagueRow,
} from './leagueResultRows'
import {
  theEventSavedOn,
  theLeagueChanged,
  theLeagueEntered,
  theLeagueEnteredOnAnEvent,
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
  headingIsHidden = false,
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
  /**
   * Whether the name of the screen is kept for a reader of the screen and not drawn (`visually-hidden`).
   * The moderator's own screen, `administracija/unos-rezultata`, is an administrative screen, and PDL P21
   * (30.07.2026) says „Nijedan administrativni ekran nema vidljiv naslov ni objašnjenje iznad posla":
   * its name is in the navigation and in the tab, and stays in the code, unseen, because a page without a
   * name is one a screen reader cannot announce (`admin/PendingQueue.tsx` and the screens beside it do
   * the same). The entry on an event's own page is not an administrative screen and draws its title.
   */
  headingIsHidden?: boolean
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
  const [checked, setChecked] = useState<(string | undefined)[]>([])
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
  /** Whether „+ Dodaj člana" was just pressed, and the cursor is therefore owed to the box of the member of
   *  the row it added. Set by the press, by a mouse or by Enter alike, and spent by the effect below. */
  const added = useRef(false)

  /**
   * THE CURSOR GOES TO THE BOX OF THE MEMBER OF THE ROW „+ DODAJ ČLANA" HAS JUST ADDED (owner, 04.12.2026, PDL
   * „Ekran „Unos rezultata za događaj” po nacrtu 08”, (4): „posle pritiska na „+ Dodaj člana” (mišem ili Enterom)
   * fokus ide na polje Član novog reda”). The row is added at the end, so it is the last one; asked of the form by
   * its id after the draw that carries it. Nothing else moves the cursor here: typing, a row taken away and a
   * refusal leave `added` alone.
   */
  useEffect(() => {
    if (!added.current) {
      return
    }

    added.current = false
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
      return t(`leagueResults.${own}`)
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
    const wrong = rows.map((one) => whatIsWrongWith(one, kind, scored))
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
      <h1 className={headingIsHidden ? 'visually-hidden' : undefined}>{heading}</h1>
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
                              invalid={words !== undefined}
                              describedBy={said}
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
                              aria-invalid={words !== undefined}
                              aria-describedby={said}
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
                  added.current = true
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

/**
 * „UNOS REZULTATA ZA DOGAĐAJ”: THE MODERATOR'S OWN SCREEN, the event, the race and the members' results
 * in one save (PDL P9, owner, 19.10.2026: „Događaj, trka i rezultat u jednoj formi, i za člana na
 * „Mojim rezultatima” i za moderatora”, „Jedan ekran za sve”; the title and the words are the owner's
 * choice of the same day).
 *
 * <p><b>Who may open it</b> is who may open the event page's entry: the right that checks results, asked
 * by the portal's guard and again by the server on the save (`ResultsByTheLeagueApi`). The rows below
 * the block are that screen's own rows (`Rows`), so a member, his figures and the refusal of a row read
 * the same on both.
 *
 * <p><b>Where the save goes</b>: an event and a race of the calendar take the rows over the event page's
 * own route; anything new goes over `POST /api/results/on-a-race-of-an-event`, which makes it with the
 * rows in one transaction. After the save the screen goes to the event's page, with no sentence of its
 * own („posle čuvanja ekran vodi na stranu događaja, bez nove rečenice”).
 */
export function EnterForAnEvent() {
  return (
    <Guard need={{ of: 'right', right: queueRight(QUEUE.results) }}>
      <TheBlockAndTheRows />
    </Guard>
  )
}

/**
 * THE TWO BOXES OF THE BLOCK THAT CARRY HELP, as definitions declare a hint (`hintKey`), so the help is
 * counted with every other help of the portal (`forms/fieldHint.test.tsx`) and never typed into a call:
 * the race's box is the member's form's own, help and all, and the event's carries the moderator's own
 * sentence („kad sačuvaš rezultate”, approved 19.10.2026) under the member's word for it.
 */
const RACE_BOX = unosRezultata.fields.filter((one) => one.name === 'raceName')

/**
 * THE TWO KINDS A NEW EVENT OF THIS SCREEN MAY BE, a scored and an unscored race, in the order and the words
 * of the event's own form (`admin-dogadjaj.form.json`, PDL 14.11.2026, „Bodovana trka (podrazumevano) …,
 * Nebodovana trka"): PDL, 15.11.2026, „kad liga pravi nov događaj, bira se Bodovana ili Nebodovana trka,
 * podrazumevano Bodovana”. A training and a gathering hold no race, so they are not offered.
 */
const KINDS_OF_A_NEW_EVENT = dogadjaj.fields
  .filter((one) => one.name === 'kind')
  .flatMap((field) => optionsFor(field, {}))
  .filter((option) => option.value === 'race' || option.value === 'unscored')
const EVENT_BOX = unosRezultata.fields
  .filter((one) => one.name === 'eventName')
  .map((one) => ({ ...one, hintKey: 'leagueResults.eventHint' }))

/**
 * HOW MANY OF THE TWELVE COLUMNS OF THE BLOCK A BOX TAKES FROM 51.25em, as the approved draft `08-unos-rezultata`
 * gives them: Događaj 6, Datum 3, Vrsta događaja 3 | Mesto with Država 7, Naziv trke 5 | Vrsta trke 3 and each
 * figure 3. Handed to the sheet as a number (`EnterResults.css`), so the box keeps the one class every hand written
 * field of the portal is counted by (`forms/controlHeight.test.tsx`).
 */
function shareOf(box: string): number {
  return box === 'eventName' ? 6 : box === 'city' ? 7 : box === 'raceName' ? 5 : 3
}

/** The id of the sentence under one box of the block, which that box is described by. */
const blockProblemId = (box: string) => `league-block-${box}-problem`

/** The id of the sentence „Na vremenskoj trci vreme je ograničenje trke.", which the three boxes of the time are described by. */
const LIMIT_NOTE_ID = 'league-block-limit-note'

function TheBlockAndTheRows() {
  const { locale, t } = useI18n()
  const today = useToday()
  const events = useEvents()
  const races = useRaces()
  const runners = useRunners()
  const [block, setBlock] = useState<TheBlock>(emptyBlock)
  /* Whether a press has asked the block yet: its sentences are said after the first, as the rows' are. */
  const [pressed, setPressed] = useState(false)
  /* THE SEASONS THE SERVER SAYS ARE OPEN, for one question only: whether a new race on an event of the
     calendar may be of the other year, which is so on the morning of 1 January and never else (owner,
     22.10.2026, the exception kept beside „Ekran 7b: dan trke mora biti u godini izabranog događaja”, and
     the cost of reading them accepted) and, since 23.10.2026, whether a day of another year makes a new
     edition of a name of one edition (`aNewEditionOf`), which it never does on that morning. Not waited
     for: until they are known the day is not held to the event's year here, and the server holds it either
     way. Asked once per visit, so under a constant. */
  const open = useSeasonsOpenForAReport('league')
  const seasons = open.status === 'ready' ? open.data : null
  /* EVERY RACE EVENT BEGUN BY TODAY, OF ANY YEAR (owner, 21.10.2026: „Moderator i admin smeju da unose
     rezultate za BILO KOJU prethodnu godinu”, which overturns „NE NUDE SE STARIJI DOGAĐAJI VAN TEKUĆE
     SEZONE!” of 20.10.2026 for this screen), so no season is read off the server here. A name typed
     exactly links an event of this list only when it names one (`exactName.ts`): the same name in two
     years links neither, and the reader chooses from the list. */
  const offeredEvents = useMemo(
    () => (events.status === 'ready' ? everyEventToOffer(events.data, today) : []),
    [events, today],
  )
  const ofTheBlock = { open: seasons, offered: offeredEvents }
  /* A NEW EDITION OF THE EVENT CHOSEN (owner, 23.10.2026, „Unos trke sa imenom događaja koji ima samo
     jedno izdanje, a dan trke je u drugoj godini, pravi novo izdanje tog događaja”): the day is of another
     year than the only edition of the name, so the race goes on an event nobody has made yet and the old
     edition's races are not offered under the race's box. */
  const edition = aNewEditionOf(block, ofTheBlock)
  const linked = edition ? undefined : block.event?.eventId
  const offeredRaces = useMemo(
    () =>
      events.status === 'ready' && races.status === 'ready' && linked !== undefined
        ? racesToOffer(
            events.data.filter((one) => one.id === linked),
            races.data,
            today,
            locale,
          )
        : [],
    [events, races, linked, today, locale],
  )
  /* What a choice is looked up in: the files as they were read, and nothing while they are not, when no
     list stands under either box to choose from (the boxes say why, `unreadable`). */
  const calendar = events.status === 'ready' ? events.data : []
  const run = races.status === 'ready' ? races.data : []
  const wrong = pressed ? whatIsWrongWithTheBlock(block, today, ofTheBlock) : []
  const said = (box: string) => wrong.find((one) => one.box === box)
  const kind = kindOfTheRows(block)
  /* WHETHER THE BLOCK ASKS ABOUT THE EVENT ITSELF (its kind and its town): a new event, or a new edition of one. One
     question with one answer, so the boxes that stand beside those two (the hours, which open a line of their own
     where they are not asked) can never disagree with it (PENDING, review of PR 874, low). */
  const asksAboutTheEvent = block.event === null || edition

  /* A box of the block, with its label, its sentence when it is wrong, and the control the caller draws. */
  const box = (
    name: string,
    label: string,
    control: (described: string | undefined) => ReactNode,
    hintKey?: string,
    opensALine?: boolean,
  ) => {
    const hint = hintKey === undefined ? undefined : t(hintKey)
    const words = said(name)
    const hintId = `league-block-${name}-hint`
    const described =
      [hint === undefined ? '' : hintId, words === undefined ? '' : blockProblemId(name)]
        .filter((one) => one !== '')
        .join(' ') || undefined

    return (
      <div
        className="field league-block__box"
        key={name}
        data-opens-a-line={opensALine === true ? '' : undefined}
        style={{ '--league-box-share': shareOf(name) }}
      >
        <AskedLabel id={`league-block-${name}`} className="field__label">
          {label}
        </AskedLabel>
        {control(described)}
        {/* The help under the box, read out with it, as the member's form says the same two sentences. */}
        {hint !== undefined && (
          <p className="rate__hint" id={hintId}>
            {hint}
          </p>
        )}
        {words !== undefined && (
          <p className="field__error" id={blockProblemId(name)}>
            {t(words.key)}
          </p>
        )}
      </div>
    )
  }

  /* THE BLOCK IN THREE LINES ON A DESKTOP (the approved draft `08-unos-rezultata`: „Gornji deo forme u tri reda"):
     every box in one grid of twelve, each with the share the draft gives it (`EnterResults.css`), in the order the
     screen has always drawn them, so a box the block does not draw leaves no hole (PDL, 04.12.2026: „polja bloka
     kojih nema ne ostavljaju rupu"). The boxes keep the height of every form (04.12.2026, (1)). */
  const above = (
    <fieldset className="league-block">
      <legend className="league-block__legend">{t('newResult.eventName')}</legend>
      <div className="league-block__boxes">
        {box(
          'eventName',
          t('newResult.eventName'),
          (described) => (
            <Suggesting
              shared={{
                className: heldControl(false),
                id: 'league-block-eventName',
                name: 'eventName',
                maxLength: limitOf(dogadjaj, 'name'),
                'aria-required': true,
                'aria-invalid': said('eventName') !== undefined,
                'aria-describedby': described,
              }}
              value={block.eventName}
              suggestions={offeredEvents}
              unreadable={
                events.status === 'error' ? { said: t('data.error'), named: t('admin.events'), read: events } : undefined
              }
              onType={(next) => setBlock((now) => typingTheEvent(now, next, offeredEvents, calendar))}
              onChoose={(one) => setBlock((now) => choosingTheEvent(now, one, calendar))}
            />
          ),
          hintOf(EVENT_BOX),
        )}
        {/* A new event's one date, and a new race's own day on an event of the calendar, which starts
            as the event's; a race of the calendar has its day, so none is asked. */}
        {block.race === null &&
          box('date', t(block.event === null ? 'admin.field.date' : 'newResult.date'), (described) => (
            <DatePicker
              id="league-block-date"
              name="date"
              required
              value={block.date}
              invalid={said('date') !== undefined}
              describedBy={described}
              within={yearsOfTheDay(block, seasons, offeredEvents)}
              onChange={(next) => setBlock((now) => changingTheDay(now, next, ofTheBlock))}
            />
          ))}
        {asksAboutTheEvent &&
          box('eventKind', t('admin.field.kind'), () => (
            <select
              id="league-block-eventKind"
              className={heldControl(false)}
              aria-required="true"
              value={block.eventKind}
              onChange={(chosen) => setBlock((now) => ({ ...now, eventKind: chosen.target.value }))}
            >
              {KINDS_OF_A_NEW_EVENT.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </option>
              ))}
            </select>
          ))}
        {asksAboutTheEvent &&
          box('city', t('newResult.city'), (described) => {
            /* WHAT IS WRONG MAY BE THE COUNTRY AND NOT THE TOWN (`form.errors.countryMissing`): the field
               has a control of its own for it, and the form of the member hands it the same four things
               for the same case (`forms/FormRenderer.tsx`, `aboutCountry`). Handed only `invalid`, the
               cursor went to the town, which is not wrong, and the country that is was not marked, so a
               reader was told „Izaberi državu uz mesto." while standing on a box that had nothing to
               choose. PENDING, review of PR 600, 20.10.2026. */
            const aboutTheCountry = said('city')?.key === 'form.errors.countryMissing'
            const problem = blockProblemId('city')

            return (
              <PlaceField
                id="league-block-city"
                name="city"
                required
                value={block.city}
                country={block.country}
                wrote={block.countryWrote}
                invalid={said('city') !== undefined && !aboutTheCountry}
                countryInvalid={aboutTheCountry}
                describedBy={described}
                /* The town keeps what says how it works and stops carrying the country's sentence. */
                withoutError={
                  (described ?? '')
                    .split(' ')
                    .filter((one) => one !== '' && one !== problem)
                    .join(' ') || undefined
                }
                errorOnly={aboutTheCountry ? problem : undefined}
                onChange={(city, country, wrote) => setBlock((now) => withThePlace(now, city, country, wrote))}
              />
            )
          })}
        {box(
          'raceName',
          t('newResult.raceName'),
          (described) => (
            <Suggesting
              shared={{
                className: heldControl(false),
                id: 'league-block-raceName',
                name: 'raceName',
                maxLength: limitOf(unosRezultata, 'raceName'),
                'aria-required': true,
                'aria-invalid': said('raceName') !== undefined,
                'aria-describedby': described,
              }}
              value={block.raceName}
              suggestions={offeredRaces}
              unreadable={
                races.status === 'error' ? { said: t('data.error'), named: t('event.races'), read: races } : undefined
              }
              onType={(next) => setBlock((now) => typingTheRace(now, next))}
              onChoose={(one) => setBlock((now) => choosingTheRace(now, one, run))}
            />
          ),
          hintOf(RACE_BOX),
        )}
        {block.race === null &&
          box('raceKind', t('newResult.raceKind'), () => (
            <select
              id="league-block-raceKind"
              className={heldControl(false)}
              aria-required="true"
              value={block.kind}
              onChange={(chosen) => setBlock((now) => ({ ...now, kind: raceKind(chosen.target.value) }))}
            >
              {unosRezultata.fields
                .filter((one) => one.name === 'raceKind')
                .flatMap((field) => optionsFor(field, {}))
                .map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.labelKey)}
                  </option>
                ))}
            </select>
          ))}
        {block.race === null && block.kind === 'time' && (
          <p className="rate__hint league-block__note" id={LIMIT_NOTE_ID}>
            {t('review.limitNote')}
          </p>
        )}
        {block.race === null &&
          figuresOfANewRace(block.kind).map((figure) =>
            box(figure, t(`newResult.${figure}`), (described) => (
              <input
                id={`league-block-${figure}`}
                className={heldControl(false)}
                type="text"
                inputMode={figure === 'distanceKm' ? 'decimal' : 'numeric'}
                aria-required="true"
                aria-invalid={said(figure) !== undefined}
                aria-describedby={
                  block.kind === 'time' ? [described, LIMIT_NOTE_ID].filter((one) => one !== undefined).join(' ') : described
                }
                value={block[figure]}
                onChange={(typed) => setBlock((now) => ({ ...now, [figure]: typed.target.value }))}
              />
            ),
            undefined,
            /* The hours open a line of their own where the block has no town and no kind of event, so that the three
               boxes of the time stay together under the name and the kind of the race (`EnterResults.css`). */
            figure === 'hours' && block.kind === 'time' && !asksAboutTheEvent
              ? true
              : undefined,
            ),
          )}
      </div>
    </fieldset>
  )

  return (
    <div className="member">
      <Resource state={runners}>
        {(listed) => (
          <Rows
            heading={t('leagueResults.forAnEvent')}
            headingIsHidden
            kind={kind}
            scored={theRowsAreScored(block, ofTheBlock)}
            runners={listed}
            editing={null}
            above={above}
            blockIsWrong={() => {
              setPressed(true)

              return whatIsWrongWithTheBlock(block, today, ofTheBlock).length > 0
            }}
            save={(rows, asked) =>
              block.race !== null
                ? theLeagueEntered(
                    block.race.raceId,
                    rows.map((one) => bodyOf(one, asked)),
                  )
                : theLeagueEnteredOnAnEvent({
                    ...eventAndRaceOf(block, ofTheBlock),
                    rows: rows.map((one) => bodyOf(one, asked)),
                  })
            }
            after={(answer) => theEventPageAfter(block, theEventSavedOn(answer), locale)}
          />
        )}
      </Resource>
    </div>
  )
}
