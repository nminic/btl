import { useId, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { SYMBOL } from '../../app/actionSymbol'
import { useToday } from '../../clock/useClock'
import { ActionButton } from '../../components/ActionButton'
import { Resource } from '../../components/Resource'
import { Toast } from '../../components/Toast'
import { useToast } from '../../components/useToast'
import type { RosterLetterKind, RosterRow } from '../../data/types'
import { dataOr, failed, useFrozenSeasons, useRoster } from '../../data/useResource'
import { formatMoment, formatNumericDate } from '../../i18n/format'
import { useI18n } from '../../i18n/useI18n'
import { useMayOpen } from './mayOpen'
import { useMay } from './rights'
import { goneState } from './rosterGone'
import { valuesOf } from './rosterFilters'
import { columnsFor, dueOf, letterIsDue, ROSTER_PATH } from './rosterList'
import {
  afterARosterAction,
  deletionOf,
  letterOf,
  RosterAllSeasons,
  RosterBalance,
  RosterMembership,
  RosterReferrals,
  RosterWindow,
  type Gone,
  type Opened,
  type RosterRights,
} from './RosterRowParts'
import './Roster.css'

/** Whom the page is about: a member by his number, or somebody without one by his key. */
export type OnThePage = { memberNumber: string } | { competitorId: number }

/**
 * THE PAGE OF A COMPETITOR, PHASE 5c OF THE SCREEN „TAKMIČARI” (owner, 21.12.2026, PDL „Takmičari faza 5”, N5: „na
 * stranici takmičara novi blokovi „Članstvo i preporuke” i „Pisma i nalog” stoje odmah ispod zaglavlja, a „Obriši
 * profil” samo na dnu strane”; N6: „posle brisanja sa stranice ekran vodi nazad na spisak, uz oblačić”).
 *
 * <p>What the page draws is the row of the list (`GET /api/roster`), through the same parts and the same windows as the
 * table (`RosterRowParts.tsx`; Master specification 5.4, „Isti modal / servis koji koristi red …, ne drugi nezavisni
 * editor”). The page's own data (`children`) stand between the blocks and the deletion, as they stood before.
 *
 * <p><b>Drawn to whoever may open the screen „Takmičari”</b> (`needs.ts`, the superadmin until every phase is checked),
 * [IZVEDENO, moje] because these are that screen's windows on another page: a reader the screen is closed to is given the
 * page as it was.
 */
export function RosterOnThePage({ on, children }: { on: OnThePage; children: ReactNode }) {
  const mayOpen = useMayOpen()(ROSTER_PATH)

  return mayOpen ? <TheRowOnThePage on={on}>{children}</TheRowOnThePage> : <>{children}</>
}

function TheRowOnThePage({ on, children }: { on: OnThePage; children: ReactNode }) {
  const { locale, t } = useI18n()
  const may = useMay()
  const today = useToday()
  const navigate = useNavigate()
  const [revision, setRevision] = useState(0)
  const state = useRoster(revision)
  const frozenRead = useFrozenSeasons()
  const frozen = failed(frozenRead) ? null : dataOr(frozenRead, []).map((one) => one.season)
  const [opened, setOpened] = useState<Opened | null>(null)
  const [said, setSaid] = useToast()
  const rights: RosterRights = {
    members: may('entity:members'),
    payments: may('queue:payments'),
    profiles: may('queue:profiles'),
  }
  const columns = columnsFor(rights)
  const roster = dataOr(state, null)
  const row = roster === null ? undefined : roster.competitors.find((one) => isOnThePage(one, on))
  const deletion = row === undefined || !columns.includes('actions') ? null : deletionOf(row)

  /** After an action has gone through: the page reads the row again, and so will the list on the way back. */
  function settled(words: ReactNode) {
    setOpened(null)
    afterARosterAction()
    setRevision((was) => was + 1)
    setSaid(words)
  }

  /** After a deletion: back to the list, which says who went (owner, 21.12.2026, N6). The choice of the list is the one
   *  the reader left it with, since the address names none of it (`Roster.tsx`, „Pamti se”). */
  function gone(who: Gone | null) {
    setOpened(null)
    afterARosterAction()
    void navigate(`/${locale}/${ROSTER_PATH}`, who === null ? undefined : { state: goneState(who) })
  }

  return (
    <>
      <Resource state={state} inline>
        {(served) => {
          const his = served.competitors.find((one) => isOnThePage(one, on))

          return his === undefined ? null : (
            <TheBlocks row={his} seasonOnSale={served.seasonOnSale} rights={rights} frozen={frozen} onOpen={setOpened} />
          )
        }}
      </Resource>
      {children}
      {deletion !== null && row !== undefined && (
        <div className="member__leave roster-page__delete">
          <button
            type="button"
            className={`button button--secondary roster-page__delete-button roster-page__delete-button--${deletion.look}`}
            aria-label={deletion.look === 'held' ? t('rosterScreen.deleteHeldOf', { name: `${row.firstName} ${row.lastName}` }) : undefined}
            onClick={() => setOpened(deletion.opened)}
          >
            {t(deletion.word)}
          </button>
        </div>
      )}
      {opened !== null && roster !== null && (
        <RosterWindow
          opened={opened}
          roster={roster}
          frozen={frozen}
          today={today}
          onOpen={setOpened}
          onClose={() => setOpened(null)}
          onSettled={settled}
          onGone={gone}
        />
      )}
      <Toast said={said} />
    </>
  )
}

function isOnThePage(row: RosterRow, on: OnThePage): boolean {
  return 'memberNumber' in on ? row.memberNumber === on.memberNumber : row.memberNumber === undefined && row.competitorId === on.competitorId
}

/** „Članstvo i preporuke” and „Pisma i nalog”, each drawn where the reader's rights draw its columns in the table. */
function TheBlocks({
  row,
  seasonOnSale,
  rights,
  frozen,
  onOpen,
}: {
  row: RosterRow
  seasonOnSale: number
  rights: RosterRights
  frozen: readonly number[] | null
  onOpen: (opened: Opened) => void
}) {
  const { t } = useI18n()
  const membershipTitle = useId()
  const lettersTitle = useId()
  const columns = columnsFor(rights)
  const address = valuesOf('address', row, seasonOnSale)[0]
  const letter = letterOf(row)
  /* THE LETTERS OF THE COLUMN AKCIJE, in its order: the letter the server offers him, then the reset. */
  const letters: RosterLetterKind[] = [...(letter === null ? [] : [letter]), ...(row.mayReset === true ? (['newPassword'] as const) : [])]

  return (
    <>
      {columns.includes('membership') && (
        <section className="member__panel roster-page" aria-labelledby={membershipTitle}>
          <h2 id={membershipTitle}>{t('rosterScreen.page.membershipTitle')}</h2>
          <dl className="roster-letter roster-page__list">
            <dt>{t('rosterScreen.page.registration')}</dt>
            <dd>
              {row.registeredOn === undefined ? <span aria-hidden="true">–</span> : formatNumericDate(row.registeredOn)}
              {address !== undefined && ` · ${t(`rosterScreen.page.address.${address}`)}`}
            </dd>
            {/* THE SEASON ON SALE, the one a membership is bought for, as „Preporuke” opened from here reads it (the
                draft of phase 5, accepted 21.12.2026: „a sa stranice u sezoni u prodaji”). */}
            <dt>{t('rosterScreen.columns.membership')}</dt>
            <dd className="roster-page__membership">
              <RosterMembership
                row={row}
                season={seasonOnSale}
                seasonOnSale={seasonOnSale}
                rights={rights}
                frozen={frozen}
                onOpen={onOpen}
              />
              <RosterAllSeasons row={row} season={seasonOnSale} rights={rights} onOpen={onOpen} />
            </dd>
            {row.referrals !== undefined && (
              <>
                <dt>{t('rosterScreen.columns.referrals')}</dt>
                <dd>
                  <RosterReferrals row={row} season={seasonOnSale} onOpen={onOpen} />
                </dd>
              </>
            )}
            {dueOf(row) !== null && (
              <>
                <dt>{t('rosterScreen.page.balance')}</dt>
                <dd>
                  <RosterBalance row={row} onOpen={onOpen} />
                </dd>
              </>
            )}
          </dl>
        </section>
      )}
      {columns.includes('actions') && (
        <section className="member__panel roster-page" aria-labelledby={lettersTitle}>
          <h2 id={lettersTitle}>{t('rosterScreen.page.lettersTitle')}</h2>
          {letters.length === 0 ? (
            <p>{t('rosterScreen.page.noLetter')}</p>
          ) : (
            <ul className="roster-page__letters">
              {letters.map((kind) => (
                <TheLetter key={kind} row={row} kind={kind} onOpen={onOpen} />
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  )
}

/** One letter: its name, when it last went („nikad” where it never did), and „Pošalji…”, which opens the window first. */
function TheLetter({ row, kind, onOpen }: { row: RosterRow; kind: RosterLetterKind; onOpen: (opened: Opened) => void }) {
  const { t } = useI18n()
  const named = useId()
  const last = row.lastSent?.[kind]
  /* ORANGE ONLY FOR A LETTER THAT IS DUE, as the envelope of the row is (`letterIsDue`); the reset never is. */
  const due = kind !== 'newPassword' && letterIsDue(row)

  return (
    <li className="roster-page__letter">
      {/* DUE IS SAID AS WELL AS COLOURED (WCAG 2.2, 1.4.1; review of PR 959, S2): orange alone told it to nobody who
          does not see the colour. */}
      <span id={named} className={due ? 'roster__attention' : undefined}>
        {t(`rosterScreen.letter.${kind}`)}
        {due && ` · ${t('rosterScreen.page.due')}`}
      </span>
      <span className="roster-page__last">
        {last === undefined ? `${t('rosterScreen.lastSent')}: ${t('rosterScreen.never')}` : t('rosterScreen.lastSentAt', { moment: formatMoment(last.at) })}
      </span>
      {/* THE ENVELOPE OF THE COLUMN AKCIJE, with its box „Pošalji pismo” (owner, 21.12.2026, N9: „Dugme „Pošalji…” na
          stranici takmičara je simbol ✉, kao u koloni Akcije, uz oblačić „Pošalji pismo””); the word stays its name. */}
      <ActionButton
        symbol={SYMBOL.envelope}
        word={t('rosterScreen.page.send')}
        tipped={t('rosterScreen.page.sendTip')}
        aria-describedby={named}
        onClick={() => onOpen({ act: 'letter', row, kind })}
      />
    </li>
  )
}
