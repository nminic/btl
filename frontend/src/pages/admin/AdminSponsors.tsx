import { useEffect, useRef, useState, type ReactNode } from 'react'
import { SYMBOL, type ActionSymbol } from '../../app/actionSymbol'
import { ActionSymbolIcon } from '../../app/icons'
import { useTip } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { Datum, TwoLinesCell, TwoLinesRow, TwoLinesTable } from '../../components/TwoLines'
import { useToast } from '../../components/useToast'
import type { SponsorEntered } from '../../data/types'
import { useEnteredSponsors, useHowManyTimesDropped } from '../../data/useResource'
import { useI18n } from '../../i18n/useI18n'
import { askTheServer, type Answer } from '../account/askTheServer'
import { ServerSaid } from '../account/ServerSaid'
import { SponsorSwitch } from './SponsorSwitch'
import { DESCRIPTION_AT_MOST, domainOf, lettersIn, needsALogo, onTheFrontPage, sponsorColumns, type SponsorColumn } from './sponsorTableList'
import { DeleteSponsor, FrontPageToday, SponsorData, SponsorLogoWindow, UnseenSentence } from './SponsorWindows'
import { aPressOf, theMoveOf, theSponsorsHaveChanged, theSwitchesOf, WHEN_WRITING_A_SPONSOR, type Place } from './sponsorWrites'
import '../member/Member.css'
import './Sponsors.css'

/** Every window a row or the bar can open, one at a time. */
export type Opened =
  | { act: 'data'; sponsor: SponsorEntered | null; at?: 'descriptionSr' | 'descriptionEn' }
  | { act: 'logo'; sponsor: SponsorEntered; refused?: Exclude<Answer, { got: 'done' }> }
  | { act: 'frontPage' }
  | { act: 'delete'; sponsor: SponsorEntered }

/** The arrow pressed last, put back under the focus once the list stands in its new order, which is a
 *  list that is not the one the press was made on (`from`). */
type Moved = { id: number; way: 'up' | 'down'; from: SponsorEntered[] }

/** The address of an arrow, which is how the focus finds it again after the rows have moved. */
function arrowOf(id: number, way: 'up' | 'down'): string {
  return `sponsor-${String(id)}-${way}`
}

/** The key of one switch of one sponsor, for what this screen holds about a press that is out. */
const switchOf = (id: number, place: Place): string => `${String(id)}-${place}`

/**
 * THE SCREEN „SPONZORI” OF THE ADMINISTRATION, IN ONE PHASE (owner, PDL 21.12.2026, „Potvrdjujem sve, radi dalje bez
 * stajanja”: the plan `predlozi/finalno/sponzori-plan-v1.html` accepted whole, „Radi se u jednoj fazi”).
 *
 * <p><b>The shape of the screens „Takmičari”, „Timovi” and „Događaji”</b>: one table of rows of two lines and a card
 * under about 1040 px of content (`TwoLines`), every action that opens something opens a window over the table
 * (`Prompt`), and the outcome of an action is the bubble in the corner (`Toast`). The old form over the whole page is
 * gone in the same stroke („Stara forma preko cele strane nestaje u istom potezu, jer ekran ionako koristi samo
 * superadmin”).
 *
 * <p><b>The two switches of the front page are in the row and act at once</b> (owner, 21.12.2026, (1): „prekidač u
 * redu deluje odmah, uz oblačić, i isti klik vraća”), through a door of their own (`SponsorWriteApi.shown`). A switch
 * that is refused goes back to where it stood and the bubble says why (the plan, „Greška pri radnji”).
 *
 * <p><b>The sentence over the table counts what the front page draws</b>, not how the switches stand
 * (`onTheFrontPage`). There is no list „Zahteva akciju” and no number in the navigation (owner, 21.12.2026, (6)): a
 * sponsor switched on with no logo is orange in its own row and named over the table, and that is all.
 *
 * <p><b>THE LIST IS READ AGAIN AFTER EVERY WRITE</b>, rather than what was pressed laid over the list, because one write
 * here moves more than its own row: marking a new main sponsor takes the mark off the old one, and an arrow swaps two
 * places at once. A switch alone is held at the state it was pressed to while its write and the new list are on their
 * way, so it does not jump back and forth.
 */
export function AdminSponsors() {
  const { t } = useI18n()
  const state = useEnteredSponsors(useHowManyTimesDropped('sponsors/all'))
  const [said, say] = useToast()
  /* THE FIRST READ IS DRAWN AS THE EMPTY TABLE (the plan, „Učitavanje”: „Zaglavlje tabele i tri sive trake visine reda,
     da se strana ne pomeri kad podaci stignu”). Every read after it, and whatever it answered, is the shared `Resource`,
     which says a read that failed and knows where to put the focus of the reader who pressed „Pokušaj ponovo”. */
  const first = useRef(true)

  if (state.status !== 'loading') {
    first.current = false
  }

  return (
    <div className="member sponsor-table">
      {/* The name of the screen is in the navigation beside it and in the tab; it stays in the markup so the page has
          a name for anyone who cannot see which entry is marked. */}
      <h1 className="visually-hidden">{t('admin.sponsors')}</h1>

      {state.status === 'loading' && first.current ? (
        <Waiting />
      ) : (
        <Resource state={state}>{(sponsors) => <Sponsors sponsors={sponsors} say={say} />}</Resource>
      )}

      <Toast said={said} />
    </div>
  )
}

/** The head of a column, in the reader's language. */
function useHead(): (column: SponsorColumn) => string {
  const { t } = useI18n()

  return (column) => t(`sponsorTable.columns.${column}`)
}

/** The table before the list is here: its head and three grey rows of the height of a row, and „Novi sponzor”. */
function Waiting() {
  const { t } = useI18n()
  const head = useHead()

  return (
    <>
      <div className="sponsor-table__bar">
        <p className="sponsor-table__now" />
        <button type="button" className="button sponsor-table__new" aria-disabled={true}>
          {t('sponsorTable.newSponsor')}
        </button>
      </div>
      <div aria-busy={true}>
        <TwoLinesTable label={t('admin.sponsors')} columns={sponsorColumns().map((one) => ({ ...one, head: head(one.key) }))}>
          {[0, 1, 2].map((one) => (
            <TwoLinesRow key={one} attention={false}>
              <td className="two-lines__cell sponsor-table__waiting" colSpan={sponsorColumns().length}>
                <span className="sponsor-table__bar-of-a-row" />
              </td>
            </TwoLinesRow>
          ))}
        </TwoLinesTable>
      </div>
    </>
  )
}

function Sponsors({ sponsors: served, say }: { sponsors: SponsorEntered[]; say: (words: ReactNode) => void }) {
  const { t } = useI18n()
  const head = useHead()
  /* THE SPONSORS THIS VISIT HAS DELETED, out of the list in the turn the route says yes, and not only once the list
     has been read again. Only what a route has accepted is held here, and the list read again no longer carries it. */
  const [gone, setGone] = useState<number[]>([])
  const sponsors = served.filter((one) => !gone.includes(one.id))
  const [opened, setOpened] = useState<Opened | null>(null)
  /* An arrow whose move is out, read in the handler: a second press before the list is read again would move the
     sponsor from a place it has already left. */
  const moving = useRef(false)
  const [moved, setMoved] = useState<Moved | null>(null)
  /* THE SWITCHES WHOSE PRESS IS OUT OR WHOSE NEW LIST IS NOT HERE YET, at the state they were pressed to. The ref
     refuses a second press in the tick of the first; the state draws it. A list read again is the server's word on
     every switch, so it lets go of all of them. */
  const pressing = useRef(new Set<string>())
  const [held, setHeld] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setHeld({})
  }, [served])

  /* THE FOCUS FOLLOWS THE SPONSOR IT MOVED, and not the place it was in (the old screen's rule, kept). */
  useEffect(() => {
    if (moved !== null && moved.from !== served) {
      document.getElementById(arrowOf(moved.id, moved.way))?.focus()
      setMoved(null)
    }
  }, [served, moved])

  const notMain = sponsors.filter((one) => !one.main)
  const now = onTheFrontPage(sponsors)

  /** One press of a switch: drawn at once, sent, and put back with the reason where the server refuses it. */
  async function press(sponsor: SponsorEntered, place: Place, on: boolean): Promise<void> {
    const key = switchOf(sponsor.id, place)

    if (pressing.current.has(key)) {
      return
    }

    pressing.current.add(key)
    setHeld((was) => ({ ...was, [key]: on }))

    const answer = await askTheServer(theSwitchesOf(sponsor.id), aPressOf(place, on), 'PUT')

    pressing.current.delete(key)

    if (answer.got !== 'done') {
      setHeld((was) => Object.fromEntries(Object.entries(was).filter(([one]) => one !== key)))
      say(<ServerSaid answer={answer} refusals={WHEN_WRITING_A_SPONSOR} />)

      return
    }

    theSponsorsHaveChanged()
    say(afterAPress(t, place, on, sponsor.logo !== null, sponsor.name))
  }

  /** One place earlier or later among the sponsors that are not main. */
  async function move(sponsor: SponsorEntered, way: 'up' | 'down'): Promise<void> {
    moving.current = true

    const answer = await askTheServer(theMoveOf(sponsor.id, way), {})

    moving.current = false

    if (answer.got !== 'done') {
      say(<ServerSaid answer={answer} refusals={WHEN_WRITING_A_SPONSOR} />)

      return
    }

    setMoved({ id: sponsor.id, way, from: served })
    theSponsorsHaveChanged()
  }


  function theWindow(): ReactNode {
    if (opened === null) {
      return null
    }

    const close = () => setOpened(null)

    switch (opened.act) {
      case 'data':
        return (
          <SponsorData
            sponsor={opened.sponsor}
            sponsors={sponsors}
            at={opened.at}
            onSaved={(name) => {
              close()
              say(t('sponsorTable.saved', { name }))
            }}
            onLogoRefused={(sponsor, refused) => setOpened({ act: 'logo', sponsor, refused })}
            onClose={close}
          />
        )
      case 'logo':
        /* THE SPONSOR AS THE LIST HOLDS IT NOW where the list has it, so the sentence of the logo follows its switches;
           a sponsor made a moment ago is the one the window was opened with until the list read again carries it. */
        return (
          <SponsorLogoWindow
            sponsor={sponsors.find((one) => one.id === opened.sponsor.id) ?? opened.sponsor}
            refused={opened.refused}
            onClose={close}
          />
        )
      case 'frontPage':
        return <FrontPageToday unseen={now.unseen} onClose={close} />
      case 'delete':
        return (
          <DeleteSponsor
            sponsor={opened.sponsor}
            onDone={() => {
              theSponsorsHaveChanged()
              setGone((were) => [...were, opened.sponsor.id])
              close()
              say(t('admin.sponsorGone'))
            }}
            onClose={close}
          />
        )
    }
  }

  return (
    <>
      <div className="sponsor-table__bar">
        <Now now={now} empty={sponsors.length === 0} />
        <button type="button" className="button sponsor-table__new" onClick={() => setOpened({ act: 'data', sponsor: null })}>
          {t('sponsorTable.newSponsor')}
        </button>
      </div>

      {now.unseen.map((one) => (
        <UnseenSentence key={one.sponsor.id} one={one} />
      ))}

      {sponsors.length === 0 ? (
        <p className="sponsor-table__empty">{t('sponsorTable.empty')}</p>
      ) : (
        <TwoLinesTable label={t('admin.sponsors')} columns={sponsorColumns().map((one) => ({ ...one, head: head(one.key) }))}>
          {sponsors.map((sponsor) => {
            const place = notMain.indexOf(sponsor)
            const shown = (where: Place, served: boolean): boolean => held[switchOf(sponsor.id, where)] ?? served

            return (
              <SponsorRow
                key={sponsor.id}
                sponsor={sponsor}
                number={sponsors.indexOf(sponsor) + 1}
                first={place === 0}
                last={place === notMain.length - 1}
                box={shown('box', sponsor.inRotation)}
                strip={shown('strip', sponsor.inStrip)}
                out={(where) => switchOf(sponsor.id, where) in held}
                onPress={(where, on) => void press(sponsor, where, on)}
                onMove={(way) => {
                  if (!moving.current) {
                    void move(sponsor, way)
                  }
                }}
                onOpen={setOpened}
              />
            )
          })}
        </TwoLinesTable>
      )}

      {theWindow()}
    </>
  )
}

/** The words of the bubble after a press that the server took. */
function afterAPress(t: ReturnType<typeof useI18n>['t'], place: Place, on: boolean, hasALogo: boolean, name: string): string {
  if (on && !hasALogo) {
    return t('sponsorTable.onWithoutALogo', { name })
  }

  if (place === 'box') {
    return on ? t('sponsorTable.inTheBox', { name }) : t('sponsorTable.outOfTheBox', { name })
  }

  return on ? t('sponsorTable.inTheStrip', { name }) : t('sponsorTable.outOfTheStrip', { name })
}

/**
 * THE ONE SENTENCE OVER THE TABLE, in place of a search: what the front page draws now, and who is main (the plan,
 * „Rečenica iznad tabele”; „Kad nijedan sponzor nije u boksu, rečenica to kaže rečima”, the behaviour written down on
 * 18. and 20.11.2026). Nothing while there is no sponsor at all: the empty table says it then.
 */
function Now({ now, empty }: { now: ReturnType<typeof onTheFrontPage>; empty: boolean }) {
  const { t } = useI18n()

  if (empty) {
    return <p className="sponsor-table__now" />
  }

  const words =
    now.box > 0 && now.strip > 0
      ? t('sponsorTable.now', { box: now.box, strip: now.strip })
      : now.box > 0
        ? t('sponsorTable.nowBoxOnly', { box: now.box })
        : now.strip > 0
          ? t('sponsorTable.nowStripOnly', { strip: now.strip })
          : t('sponsorTable.nowNone')

  return (
    <p className="sponsor-table__now">
      {words}
      {now.main !== null && (
        <>
          {' '}
          <span className="sponsor-table__main">{t('sponsorTable.main', { name: now.main.name })}</span>
        </>
      )}
    </p>
  )
}

/** One sponsor: one row of two lines on a computer, one card under about 1040 px of content. */
function SponsorRow({
  sponsor,
  number,
  first,
  last,
  box,
  strip,
  out,
  onPress,
  onMove,
  onOpen,
}: {
  sponsor: SponsorEntered
  /** Its place in the order of the strip, the main one first: „Mesto u traci”. */
  number: number
  first: boolean
  last: boolean
  box: boolean
  strip: boolean
  out: (where: Place) => boolean
  onPress: (where: Place, on: boolean) => void
  onMove: (way: 'up' | 'down') => void
  onOpen: (opened: Opened) => void
}) {
  const { t } = useI18n()
  const head = useHead()
  const asking = needsALogo({ ...sponsor, inRotation: box, inStrip: strip })
  const english = sponsor.descriptionEn

  return (
    <TwoLinesRow attention={asking}>
      <TwoLinesCell
        head={head('sponsor')}
        first={
          <button
            type="button"
            className="sponsor-table__link two-lines__datum"
            title={sponsor.name}
            onClick={() => onOpen({ act: 'data', sponsor })}
          >
            {sponsor.name}
          </button>
        }
        second={<Datum whole={sponsor.url}>{domainOf(sponsor.url)}</Datum>}
      />
      <TwoLinesCell
        head={head('logo')}
        first={
          sponsor.logo === null ? (
            <span className="sponsor-table__muted">{t('sponsorTable.noLogo')}</span>
          ) : (
            <span className="sponsor-table__logo">
              <span className="sponsor-table__thumb">
                <img src={sponsor.stripLogo ?? sponsor.logo} alt="" />
              </span>
              <button
                type="button"
                className="sponsor-table__action"
                aria-label={t('sponsorTable.logoNamed', { name: sponsor.name })}
                onClick={() => onOpen({ act: 'logo', sponsor })}
              >
                {t('sponsorTable.logo')}
              </button>
            </span>
          )
        }
        second={
          sponsor.logo === null ? (
            <button
              type="button"
              className={asking ? 'sponsor-table__action sponsor-table__action--attention' : 'sponsor-table__action sponsor-table__action--quiet'}
              aria-label={t('sponsorTable.addLogoNamed', { name: sponsor.name })}
              onClick={() => onOpen({ act: 'logo', sponsor })}
            >
              {t('sponsorTable.addLogo')}
            </button>
          ) : (
            <span className="sponsor-table__muted">{t('sponsorTable.ready')}</span>
          )
        }
      />
      <TwoLinesCell
        head={head('description')}
        first={
          <button type="button" className="sponsor-table__action" onClick={() => onOpen({ act: 'data', sponsor, at: 'descriptionSr' })}>
            {t('sponsorTable.serbian', { count: lettersIn(sponsor.descriptionSr), most: DESCRIPTION_AT_MOST })}
          </button>
        }
        second={
          <button
            type="button"
            className={english === null ? 'sponsor-table__action sponsor-table__action--quiet' : 'sponsor-table__action'}
            onClick={() => onOpen({ act: 'data', sponsor, at: 'descriptionEn' })}
          >
            {english === null
              ? t('sponsorTable.addEnglish')
              : t('sponsorTable.english', { count: lettersIn(english), most: DESCRIPTION_AT_MOST })}
          </button>
        }
      />
      <TwoLinesCell
        head={head('frontPage')}
        first={
          <SponsorSwitch
            label={t('sponsorTable.box')}
            name={t('sponsorTable.boxNamed', { name: sponsor.name })}
            on={box}
            out={out('box')}
            onPress={() => onPress('box', !box)}
          />
        }
        second={
          <SponsorSwitch
            label={t('sponsorTable.strip')}
            name={t('sponsorTable.stripNamed', { name: sponsor.name })}
            on={strip}
            out={out('strip')}
            onPress={() => onPress('strip', !strip)}
          />
        }
      />
      <TwoLinesCell
        head={head('order')}
        first={
          sponsor.main ? (
            t('sponsorTable.mainPlace')
          ) : (
            <span className="sponsor-table__order">
              <span className="sponsor-table__place">{t('sponsorTable.place', { place: number })}</span>
              <Arrow sponsor={sponsor} way="up" held={first} onMove={() => onMove('up')} />
              <Arrow sponsor={sponsor} way="down" held={last} onMove={() => onMove('down')} />
            </span>
          )
        }
        second={sponsor.main ? t('sponsorTable.alwaysFirst') : null}
      />
      <TwoLinesCell
        head={head('actions')}
        first={
          <span className="sponsor-table__actions">
            <IconAction
              symbol={SYMBOL.frontPage}
              word={t('sponsorTable.frontPage')}
              name={t('sponsorTable.frontPageNamed', { name: sponsor.name })}
              onClick={() => onOpen({ act: 'frontPage' })}
            />
            <IconAction
              symbol={SYMBOL.cross}
              word={t('admin.form.delete')}
              name={t('admin.form.deleteNamed', { name: sponsor.name })}
              danger
              onClick={() => onOpen({ act: 'delete', sponsor })}
            />
          </span>
        }
      />
    </TwoLinesRow>
  )
}

/**
 * AN ACTION DRAWN AS A SYMBOL: on a computer the drawing alone, with its words in the box the pointer and the focus open
 * and in the name a reader hears; in a card, the words beside it (owner, 20.12.2026: „Na računaru je akcija samo
 * ikonica, a tekst je u oblačiću i u imenu za čitač ekrana; na telefonu, u kartici, akcija nosi tekst”). The shape of
 * `IconAction` on the screen „Timovi” (`TeamTable.tsx`), copied rather than shared, so the screens can move apart.
 */
function IconAction({
  symbol,
  word,
  name,
  danger = false,
  id,
  held,
  onClick,
}: {
  symbol: ActionSymbol
  word: string
  name: string
  danger?: boolean
  id?: string
  /** Where it is given, the action may be told off (`aria-disabled`), and says so whether it is or not. */
  held?: boolean
  onClick: () => void
}) {
  const { held: tipped, tip } = useTip(word)

  return (
    <>
      <button
        type="button"
        id={id}
        className={danger ? 'sponsor-table__icon sponsor-table__icon--danger' : held === undefined ? 'sponsor-table__icon' : 'sponsor-table__arrow'}
        aria-label={name}
        aria-disabled={held}
        onClick={onClick}
        {...tipped}
      >
        <ActionSymbolIcon of={symbol} className="sponsor-table__symbol" />
        <span className="sponsor-table__icon-word" aria-hidden="true">
          {word}
        </span>
      </button>
      {tip}
    </>
  )
}

/**
 * ONE ARROW OF THE MANUAL ORDER. The first one up and the last one down are held rather than left out (`aria-disabled`,
 * and the press refused in the handler): „strelica koja nema kuda (prvo i poslednje mesto) ostaje na svom mestu,
 * providna, da se ništa u redu ne pomera” (the plan).
 */
function Arrow({ sponsor, way, held, onMove }: { sponsor: SponsorEntered; way: 'up' | 'down'; held: boolean; onMove: () => void }) {
  const { t } = useI18n()

  return (
    <IconAction
      id={arrowOf(sponsor.id, way)}
      symbol={way === 'up' ? SYMBOL.up : SYMBOL.down}
      word={t(way === 'up' ? 'admin.sponsorUp' : 'admin.sponsorDown')}
      name={t(way === 'up' ? 'admin.sponsorUpNamed' : 'admin.sponsorDownNamed', { name: sponsor.name })}
      held={held}
      onClick={() => {
        if (!held) {
          onMove()
        }
      }}
    />
  )
}
