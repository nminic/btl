import { useState, type ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router'
import type { AdminSymbol } from '../../app/adminSymbol'
import { ADMIN_SYMBOL } from '../../app/adminSymbol'
import { SYMBOL } from '../../app/actionSymbol'
import { ActionSymbolIcon, AdminSymbolIcon, AlarmIcon } from '../../app/icons'
import { useTip } from '../../components/ActionButton'
import { formatNumber } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { EVENT_TABLE_PATH } from './eventTableList'
import { MEMBERS } from './entityForms'
import { useMayOpen, usePermittedEntities } from './mayOpen'
import { useQueueCounts } from './useQueueCounts'
import { ROSTER_PATH } from './rosterList'
import { useRosterCount } from './useRosterCount'
import { useTeamTableCount } from './useTeamTableCount'
import { useEventTableCount } from './useEventTableCount'
import { TEAM_TABLE_PATH } from './teamTableList'
import './SectionNav.css'

/* Administration is worked through rather than visited: whoever works in it opens a
 * screen, settles what waits there, and goes to the next one. Until this, every one of
 * those steps went back through a list, and the list was the only place that said how
 * much was left anywhere else (owner, 30.07.2026).
 *
 * The section stands beside the work. From 51.25em up it is a strip of icons,
 * one per screen, with the name of each in a box beside it and the number
 * waiting on it in a tally (owner, 28.11.2026, PDL P21, O10: „traka
 * ikonica levo na desktopu (od 820 px): ne širi se; samo ikonice i oblačić sa
 * imenom”). That changes the shape of the decision of 30.07.2026 („Entiteti i
 * redovi verifikacije stoje u levoj navigaciji, uz svaki ekran svog odeljka”)
 * and not its place. Below 51.25em the section is a button, and it says which screen
 * is in view (O5).
 *
 * ONE SECTION SINCE PHASE 5D OF „TAKMIČARI”, „Podaci”. „Verifikacija”, the second of the
 * two, went with its last two rows (owner, Q1: „Sekcija „Verifikacija” nestaje iz trake kad
 * u njoj ne ostane nijedna stavka”), and what waited in it is counted beside the screens
 * „Takmičari”, „Događaji” and „Timovi”.
 *
 * It is applied by the route table and not by the screens (routeObjects.tsx),
 * for the same reason the guard is: the eighteenth administrative screen must
 * not be able to arrive without it. The guard stays outside it, so a refusal
 * never comes with a working navigation.
 */

export type SectionItem = {
  /** The address below the language. */
  path: string
  label: string
  /** Its drawing in the strip. */
  symbol: AdminSymbol
  /** How many things are waiting behind it, on the three screens that hold work, and only from one up. */
  count?: number
}

type Drawn = {
  id: string
  title: string
  items: SectionItem[]
  alarm?: string
}

/** Above 99 the tally says „99+” and the name says the whole number. */
const MOST_IN_A_TALLY = 99

/**
 * One entry: a link with its drawing, its name and, where work waits, its tally, and the
 * box with its name beside it in the strip.
 *
 * The name is said in words or not at all. An aria-label replaces everything inside
 * the element, so the digit is hidden and the name carries it: a bare "0" read out
 * after a name is a number with no unit. The box says the same words as the name.
 */
function Entry({ entry }: { entry: SectionItem }) {
  const { locale, t } = useI18n()
  const named =
    entry.count === undefined ? entry.label : `${entry.label}, ${t('shell.waiting', { count: entry.count })}`
  const { held, tip } = useTip(named, 'beside')

  return (
    <li>
      <NavLink
        /* `end` so an entry is marked only on its own screen. No entry is a prefix
           of another today, and this is what keeps that from mattering. */
        end
        to={`/${locale}/${entry.path}`}
        className="adminsection__link"
        aria-label={entry.count === undefined ? undefined : named}
        {...held}
      >
        <AdminSymbolIcon of={entry.symbol} className="adminsection__symbol" />
        <span className="adminsection__name">{entry.label}</span>
        {entry.count !== undefined && (
          <span aria-hidden="true" className="adminsection__count">
            {entry.count > MOST_IN_A_TALLY
              ? `${formatNumber(MOST_IN_A_TALLY, locale)}+`
              : formatNumber(entry.count, locale)}
          </span>
        )}
      </NavLink>
      {tip}
    </li>
  )
}

/**
 * The warning that the numbers cannot be trusted, above the numbers it is about.
 *
 * **Outside** the folded panel, because an alert that is `display: none` when it is
 * drawn is not announced, and unfolding the list later does not announce it either.
 *
 * **Above** the list, because the strip is one column that scrolls inside itself:
 * under the list it fell off the bottom of a short window (measured 673px of viewport, `alarmBottomAt=673` of a column of 641).
 *
 * In the strip the sentence has no room, so there it is a ring with a mark of
 * exclamation, and the sentence is in the same box the icons have, on the pointer
 * and on the keyboard. That shape is MY derivation and not the owner's: the drafts
 * of 28.11.2026 do not draw the warning at all. The sentence stays in the element,
 * so it is announced as it always was.
 */
function Alarm({ words }: { words: string }) {
  const { held, tip } = useTip(words, 'beside')

  return (
    <>
      {/* Reachable by the keyboard, because in the strip its words are only in the box. */}
      <p className="adminsection__alarm" role="alert" tabIndex={0} {...held}>
        <AlarmIcon className="adminsection__alarmsign" />
        <span className="adminsection__alarmwords">{words}</span>
      </p>
      {tip}
    </>
  )
}

/** The panel of one section: on a telephone behind its button, in the strip always shown. */
function Section({ section, open }: { section: Drawn; open: boolean }) {
  const { t } = useI18n()

  return (
    /* The landmark is named apart from the entry that leads to the section, so
       somebody moving landmark by landmark does not hear the same word three
       times over. */
    <nav aria-label={t('admin.sectionNav', { name: section.title })} className="adminsection__sector">
      {section.alarm !== undefined && <Alarm words={section.alarm} />}
      <div
        id={`section-${section.id}`}
        className={open ? 'adminsection__panel adminsection__panel--open' : 'adminsection__panel'}
      >
        <ul className="adminsection__list">
          {section.items.map((entry) => (
            <Entry key={entry.path} entry={entry} />
          ))}
        </ul>
      </div>
    </nav>
  )
}

/**
 * The button that opens the section on a telephone.
 *
 * It says the section, or, where the screen in view belongs to it, that screen
 * (owner, 28.11.2026, O5: „tekući ekran piše u svom dugmetu”), and its name says
 * both: „Podaci, sada Lige”. The words it shows are in its name, so
 * somebody who speaks to the page says what they see (WCAG 2.2 SC 2.5.3).
 */
function Toggle({
  section,
  here,
  open,
  flip,
}: {
  section: Drawn
  here: SectionItem | undefined
  open: boolean
  flip: () => void
}) {
  const { t } = useI18n()

  return (
    <button
      type="button"
      className="adminsection__toggle"
      aria-expanded={open}
      aria-controls={`section-${section.id}`}
      aria-label={here === undefined ? undefined : t('admin.sectionNow', { section: section.title, screen: here.label })}
      onClick={flip}
    >
      <span className="adminsection__togglewords">{here === undefined ? section.title : here.label}</span>
      <ActionSymbolIcon of={SYMBOL.down} className="adminsection__chevron" />
    </button>
  )
}

/**
 * The frame the whole of administration is drawn in: the navigation on the left, and
 * whatever screen is open beside it (owner, 06.08.2026).
 *
 * It draws nothing of its own, because the landing page has nothing of its own.
 */
export function AdminSections({ children }: { children: ReactNode }) {
  const { locale } = useI18n()
  const { pathname } = useLocation()
  const sections = useDrawnSections()
  /* Which address each folded list was opened on, rather than whether it is open.
     Going anywhere closes it, and without an effect that has to remember to:
     leaving the section by the header menu or by the browser's back button used to
     leave the panel standing over whatever came next. Each section for itself
     (owner, 06.08.2026: „Na telefonu su oba odeljka sklopljena i otvaraju se
     pritiskom, svaki za sebe"). */
  const [openAt, setOpenAt] = useState<Record<string, string>>({})
  const below = pathname.slice(`/${locale}/`.length)

  return (
    <div className="adminsection">
      <div className="adminsection__sectors">
        {/* The button before the panel, so the panel opens under it (O5). */}
        <div className="adminsection__toggles">
          {sections.map((section) => (
            <Toggle
              key={section.id}
              section={section}
              here={section.items.find((entry) => entry.path === below)}
              open={openAt[section.id] === pathname}
              flip={() => {
                setOpenAt((was) => ({ ...was, [section.id]: was[section.id] === pathname ? '' : pathname }))
              }}
            />
          ))}
        </div>
        {sections.map((section) => (
          <Section key={section.id} section={section} open={openAt[section.id] === pathname} />
        ))}
      </div>

      {/* Keyed by the address, so moving from one screen to the next builds it
          again instead of handing the next one whatever the last one was in the
          middle of. React Router does not key what it renders, and these screens
          are the same element type in the same place in the tree: without this,
          opening the box for a reason on one queue and leaving without cancelling
          reopened it on the queue arrived at next, and took the focus with it. */}
      <div className="adminsection__body" key={pathname}>
        {children}
      </div>
    </div>
  )
}

/**
 * The section, and nothing at all where it would hold no entry.
 *
 * A section with nothing in it is not drawn, and neither is its button. A
 * moderator is not to be aware that there are actions nobody gave him (owner,
 * 30.07.2026): naming a sector to somebody who holds nothing in it is telling him
 * about a room he may not enter.
 *
 * Every entry comes from the list the router's doors are built from
 * (`ENTITY_FORMS`, through `mayOpen.ts`) or asks the door itself, so the strip cannot name a
 * screen the router does not serve, and `adminStrip.test.tsx` holds the other
 * direction against the route table.
 */
function useDrawnSections(): Drawn[] {
  const { t } = useI18n()
  const entities = usePermittedEntities()
  const { failed } = useQueueCounts()
  const rosterCount = useRosterCount()
  const teamTableCount = useTeamTableCount()
  const eventTableCount = useEventTableCount()
  const mayOpen = useMayOpen()
  /* No numbers beside the records themselves. How many leagues there are is not a thing waiting to be dealt with, and a count
     beside every entity would mean loading all of their files to draw a navigation (owner, 30.07.2026). */
  const items: SectionItem[] = [
    /* „TAKMIČARI” FIRST, TO THE SUPERADMIN ALONE while its phases are built (owner, 19.12.2026), with the
       number of competitors its work list holds, and with no number at all while it holds none: „Stavka
       navigacije bez ičega na čekanju se vidi, ali bez broja; broj se pokazuje samo od 1 naviše” (owner,
       19.12.2026). The other items keep their nought until that decision is carried out for them. */
    ...(rosterCount === undefined
      ? []
      : [
          {
            path: ROSTER_PATH,
            label: t('rosterScreen.title'),
            symbol: ADMIN_SYMBOL.people,
            count: rosterCount > 0 ? rosterCount : undefined,
          },
        ]),
    /* AND THE SCREEN „DOGAĐAJI”, to the superadmin alone, with the number of tasks its view „Zahteva akciju” holds and
       with no number at all while it holds none or while it is not known (the plan of 20.12.2026: „Faza 2: radna
       lista. … broj uz „Događaji” bez nule”, and the owner, 19.12.2026: „broj se pokazuje samo od 1 naviše”). */
    ...(mayOpen(EVENT_TABLE_PATH)
      ? [
          {
            path: EVENT_TABLE_PATH,
            label: t('eventTable.navLabel'),
            symbol: ADMIN_SYMBOL.calendarRows,
            count: eventTableCount !== undefined && eventTableCount > 0 ? eventTableCount : undefined,
          },
        ]
      : []),
    /* AND THE SCREEN „TIMOVI”, to the superadmin alone, with the number of rows its view „Zahteva akciju” holds
       and with no number at all while it holds none (the plan of 20.12.2026: „Faza 2: navigacija i adrese. Broj
       uz „Timovi” bez nule”, and the owner, 19.12.2026: „broj se pokazuje samo od 1 naviše”). */
    ...(mayOpen(TEAM_TABLE_PATH)
      ? [
          {
            path: TEAM_TABLE_PATH,
            label: t('teamTable.navLabel'),
            symbol: ADMIN_SYMBOL.vests,
            count: teamTableCount !== undefined && teamTableCount > 0 ? teamTableCount : undefined,
          },
        ]
      : []),
    /* THE RECORDS „ČLANOVI”, „TIMOVI” AND „DOGAĐAJI” ARE NOT DRAWN A SECOND TIME: the screens above took over their addresses
       (Timovi in phase 3, Događaji in phase 4, Članovi in phase 5d of „Takmičari”), and the door of each is the superadmin's
       (`needs.ts`), so a record entry for it would be a second entry beside the first and a dead link for whoever holds only
       the old right. */
    ...entities
      .filter((entity) => entity.path !== MEMBERS.path && entity.path !== TEAM_TABLE_PATH && entity.path !== EVENT_TABLE_PATH)
      .map((entity) => ({ path: entity.path, label: t(entity.labelKey), symbol: entity.symbol })),
  ]

  return items.length === 0
    ? []
    : [
        {
          id: 'entiteti',
          title: t('entities.title'),
          items,
          /* It answers the list of what waits that failed, off which the numbers beside „Događaji” and „Timovi” are counted, and
             only that. While the list is still on its way no number is drawn and nothing is raised; that gap is known and
             written down rather than guessed at again. */
          alarm: failed ? t('verification.shortCount') : undefined,
        },
      ]
}
