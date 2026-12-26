import { memberNumberIn, redirectTo } from './profileAddress'
import { categoryLabel } from '../data/categories'
import { useMemo, useRef } from 'react'
import { Navigate, useLocation, useParams } from 'react-router'
import { PageMeta } from '../app/PageMeta'
import { DucatArt } from '../components/DucatArt'
import { Loader } from '../components/Loader'
import { Resource } from '../components/Resource'
import { useColumns, useGrowing } from '../components/growing'
import { LoadMore } from '../components/LoadMore'
import { heldDucats, useHeldDucats, type HeldDucat } from '../data/ducatHeld'
import { unitFor, type Ducat, type DucatFamily } from '../data/ducatRule'
import { pairsNow, resultsOf, seasonsWithResults } from '../data/derive'
import type { Competitor, RacingPair, Team } from '../data/types'
import { formatNumber, formatPoints, wholePeriod } from '../i18n/format'
import { useI18n } from '../i18n/useI18n'
import { isActiveMemberOrAdministration } from '../roles/activeMemberOrAdministration'
import { useRole } from '../roles/useRole'
import { useSession } from '../session/useSession'
import { MEMBERS, TEAMS, recordsOf } from './admin/entityForms'
import { useOverlay } from './admin/overlay'
import { HisOwnRecord } from './profile/HisOwnRecord'
import { InvitesToHim } from './profile/InvitesToHim'
import { profileFor } from './profile/visible'
import {
  combineFour,
  combinePair,
  useDucats,
  useCompetitors,
  usePairs,
  useResults,
  useTeams,
} from '../data/useResource'
import { awardsOf, frozenAwardsOf } from './profile/awards'
import type { FrozenTables } from '../data/frozen'
import { useEveryFrozenTable } from '../data/useFrozenTables'
import { ALL_SEASONS, offeredSeason, useSeason } from '../components/season'
import { Passport } from './profile/Passport'
import { ProfileTop } from './profile/ProfileHead'
import './Profile.css'

/**
 * The second part of a profile: what this competitor has won.
 *
 * Its own address rather than a section at the foot of the overview (the design
 * decision of 30.07.2026). It is the one kind of thing here that is not scoped
 * to a season: a trophy and a ducat are permanent by decision, "osvojeno se
 * nikad ne skida" (PDL P11), so it has no business inside a page governed by a
 * season filter.
 *
 * The owner calls the ducats "BTL novčići", after the coin they are drawn as.
 * The portal calls them ducats everywhere, including here: there is already a
 * public page that is the catalogue of all of them and how they are won, and one
 * thing must not have two names. This is the collection rather than the
 * catalogue.
 */
function AwardsBody({
  memberNumber,
  part,
}: {
  memberNumber: string | undefined
  /** The whole of what the address carried, so the screen can tell whether it
   *  is the one address these trophies live at (PDL P11). */
  part: string | undefined
}) {
  const { locale } = useI18n()
  const { memberNumber: readerNumber, signedIn, theServerHasAnswered, pairsMade, pairsBroken } =
    useSession()
  const { role } = useRole()
  const overlay = useOverlay()
  /* THE PAIRS AS WELL SINCE 18.10.2026, because the head of this page is the head of the profile and
     its line now ends with the racing pair (PDL P11, owner, 18.10.2026, „Trkački par stoji u liniji
     ispod imena, posle tima"). One head on both parts (`profile/ProfileHead.tsx`): a line that said
     the pair on „Rezultati" and dropped it on „Priznanja" would be two answers about one person. */
  /* AND THE DUCATS HE HOLDS, since 13.11.2026, as the server awarded them (`data/ducatHeld.ts`), read by
     the number on the address before anything is known of the reader: the route answers every reader
     alike (`DucatAwardApi`), and the page decides below who reaches it. */
  const state = combinePair(
    combineFour(useCompetitors(), useResults(), useTeams(), usePairs()),
    combinePair(combinePair(useDucats(), useHeldDucats(memberNumber)), useEveryFrozenTable()),
  )

  return (
    <Resource state={state}>
      {([[everybody, results, allTeams, fromFile], [[ducats, held], frozenTables]]) => {
        /* The same three answers as the profile itself, from the same place, and through the
           same overlay: this page draws the same head from the same record, and a check written
           on one of the two is a check on neither. */
        const competitors = recordsOf(MEMBERS, everybody, overlay)
        /* And the teams through the same overlay as on the profile, since „Pozovi u tim" stands on this
           part too (owner, 06.11.2026): the button asks which team the reader leads, and two parts that
           read two lists of teams could offer it on one and not on the other. */
        const teams = recordsOf(TEAMS, allTeams, overlay)
        const readsHiddenProfiles = isActiveMemberOrAdministration(role, signedIn)
        const readable = profileFor(
          competitors,
          memberNumber,
          readsHiddenProfiles,
          theServerHasAnswered,
          readerNumber,
        )

        if (readable.kind === 'waiting') {
          /* The same wait as the profile's, from the same place and for the same reason
             (`pages/CompetitorProfile.tsx`, `profile/visible.ts`): this address is public and
             bookmarked, and a cold load of it threw a signed in reader onto the front page before
             the server had said who he was. Written on this screen as well and not only on the
             profile, because the fault is one expression on each of them and mending one leaves
             the other as it was. */
          return <Loader inline={false} />
        }

        if (readable.kind === 'none') {
          /* **The home page, and the same for a profile that does not exist.** The owner's rule,
             06.09.2026: „javni posetilac se preusmerava na naslovnu stranu portala." Written as
             one answer for both, because a „nije pronađen" for one and a redirect for the other
             would let a visitor read off the difference which numbers belong to members who are
             hiding, which is the thing being hidden. */
          return <Navigate to={`/${locale}`} replace />
        }

        /* THE PAGE, DRAWN FROM A RECORD, whichever way the record came (see the same function on
           `pages/CompetitorProfile.tsx`): `among` is the competitors the trophies are ranked
           against, which is the one thing that differs between the two ways. */
        const drawn = (competitor: Competitor, among: Competitor[]) => (
          <AwardsFor
            competitor={competitor}
            part={part}
            competitors={among}
            results={results}
            ducats={ducats}
            held={held}
            frozenTables={frozenTables}
            team={teams.find((one) => one.id === competitor.teamId)}
            teams={teams}
            pairs={pairsNow(fromFile, pairsMade, pairsBroken)}
          />
        )

        if (readable.kind === 'his') {
          /* **HIS OWN PAGE OF AWARDS, AND THE LIST DOES NOT CARRY HIM** (`profile/visible.ts`).
             The profile is two addresses, the overview and this, and PDL gives him both: it says
             the profile of a member who is not active is not shown, „ni Pregled ni Priznanja", and
             in the same passage that he opens his own, „dok ga administracija ne obriše" (P11).
             A member who could open the one and was turned away from the other would be turned
             away from a tab of his own page.

             **AND HE IS PUT INTO THE LIST THE TROPHIES ARE RANKED AGAINST**, because they are read
             back out of the standings (`profile/awards.ts`) and he is not on any of them: without
             him in it there is no row of his in any board, and a trophy won in 2019 reads as none.
             What he won stays written on his profile for good (P11: an achievement of an earlier
             season is never taken off, whatever the member does in the season that follows),
             whatever his fee does since. It is HIS shelf only: the boards other members read are
             not drawn from this list. */
          return (
            <HisOwnRecord memberNumber={readable.memberNumber}>
              {(own) => drawn(own, [...competitors, own])}
            </HisOwnRecord>
          )
        }

        return drawn(readable.competitor, competitors)
      }}
    </Resource>
  )
}

/** How many rows of ducats stand on the page before the first refill (owner,
 *  11.08.2026). */
const ROWS_AT_FIRST = 5

function AwardsFor({
  competitor,
  part,
  competitors,
  results,
  ducats,
  held,
  frozenTables,
  team,
  teams,
  pairs,
}: {
  competitor: Parameters<typeof awardsOf>[0]
  part: string | undefined
  competitors: Parameters<typeof awardsOf>[1]
  results: Parameters<typeof awardsOf>[2]
  /** Every family of ducats (`/api/ducats`), which the ones he holds are drawn from. */
  ducats: DucatFamily[]
  /** The ducats he holds, newest first (`/api/ducat-awards/{memberNumber}`). */
  held: HeldDucat[]
  /** Every frozen season's snapshot (`/api/frozen-tables/{season}`): its trophies are read, not worked out. */
  frozenTables: FrozenTables[]
  team: Parameters<typeof ProfileTop>[0]['team']
  /** Every team, for „Pozovi u tim" in the row of the parts (`profile/InvitesToHim.tsx`). */
  teams: Team[]
  /** The pairs that hold now, for the line under the name (`profile/ProfileHead.tsx`). */
  pairs: RacingPair[]
}) {
  const { locale, t } = useI18n()
  const { search } = useLocation()
  const asked = useSeason()

  /* A FROZEN SEASON'S TROPHIES ARE ITS SNAPSHOT'S (PDL, owner, 05.11.2026), and a season the record does not
     say is frozen is read live as it always was. Which is which is the record's and never the clock's (PDL,
     derived 10.10.2026). Newest season first, the better place first inside one, as `awardsOf` hands them. */
  const all = useMemo(() => {
    const frozen = new Set(frozenTables.map((one) => one.season))

    return [
      ...awardsOf(competitor, competitors, results).filter((one) => !frozen.has(one.season)),
      ...frozenAwardsOf(frozenTables, competitor.memberNumber),
    ].sort((left, right) => right.season - left.season || left.position - right.position)
  }, [competitor, competitors, results, frozenTables])
  /* Narrowed by the same season the overview is read in (owner, 31.07.2026). The
     control stands at the top of the page and governs both parts, so a season
     chosen among the results is still chosen among the trophies.

     The ducats below are not narrowed and cannot be: a ducat is won over a
     career and carries no season, which is the same reason the note above the
     two sections says what it says. */
  /* The same years the overview offers, and from the same answer: the years this person has
     results in (owner, 02.11.2026: a year without any „ne treba da se pojavi kao opcija"). One list
     for both parts is what keeps a year chosen on one part chosen on the other (owner, 31.07.2026:
     „ono što se odabere ostaje dok se prelazi između dva taba"); a list of its own here offered the
     running year, which the overview no longer does, and lost the choice on the way across. */
  const seasons = useMemo(
    () => seasonsWithResults(resultsOf(results, competitor.memberNumber)),
    [results, competitor.memberNumber],
  )
  /* Held against the list before anything is read in it, so the control and the
     trophies below it cannot show two different years. */
  const season = offeredSeason(asked, seasons, undefined)
  const awards = useMemo(
    () => all.filter((one) => season === ALL_SEASONS || String(one.season) === season),
    [all, season],
  )
  /* WHAT THE SERVER HAS AWARDED HIM, drawn from the families (`data/ducatHeld.ts`). Worked out here
     from his results until 13.11.2026; the server writes it now, when a result is verified, corrected or
     deleted, and at night (PDL, 08.11.2026, plan „Dukate dodeljuje verifikacija rezultata"). */
  const earned = useMemo(
    () => heldDucats(held, ducats, competitor.gender, t),
    [held, ducats, competitor.gender, t],
  )

  /* One held ducat, in a sentence, for a reader who cannot see the coin. The
     coin is an image with a name rather than a decoration since the hint went
     (11.08.2026), and the name has to tell the hundredth race from the three
     hundredth, which on the coin is the only difference there is.
     
     The period and the value are not in it, because both stand beside the coin
     as words of the page and a screen reader reads the whole card. */
  const labelFor = (ducat: Ducat) => {
    const unit = unitFor(ducat.kind, t)
    const what = `${formatNumber(ducat.value, locale, 0)}${unit === '' ? '' : ` ${unit}`}`

    /* And what it is worth, which used to stand under the coin as a line of its
       own and was taken off the page (owner, 11.08.2026): a wall of coins with
       a grey sentence under each is a wall of sentences. It stays in the name
       the coin carries, because on the page the only thing left saying a
       bronze from a gold is the colour, and colour is never the only thing that
       says anything (PDL P16, WCAG 2.2 SC 1.4.1). */
    return `${ducat.name}, ${what}. ${t(`ducats.tier.${ducat.tier}`)}`
  }

  /* Five rows of them before the first refill (owner, 11.08.2026), and a row is
     however many stand across the wall at this width: six on a desktop, two on
     a telephone. Newest first is the order the server hands them back in, by the
     day of the race that won each (`DucatAwardApi`). */
  const wall = useRef<HTMLUListElement>(null)
  const across = useColumns(wall)
  const {
    shown,
    whole,
    asked: askedForMore,
    more,
  } = useGrowing(earned.length, across * ROWS_AT_FIRST)

  const name = `${competitor.firstName} ${competitor.lastName}`

  /* One address and no alias, the same as on the profile itself: a reader who
     arrived by the number alone is moved to the one these trophies live at
     rather than being left on a second address (PDL P11). */
  const elsewhere = redirectTo(competitor, part, locale, '/priznanja')

  if (elsewhere !== null) {
    return <Navigate to={`${elsewhere}${search}`} replace />
  }

  return (
    <div className="profile profile--competitor">
      <PageMeta
        title={t('seo.competitor.awardsTitle', { name })}
        description={t('seo.competitor.awardsDescription', { name })}
      />

      <ProfileTop
        competitor={competitor}
        team={team}
        competitors={competitors}
        pairs={pairs}
        seasons={seasons}
        season={season}
        /* The same acts as on „Rezultati", in the same row (owner, 06.11.2026: on „Rezultati" and
           „Priznanja", not on „Podaci"). */
        acts={
          <InvitesToHim competitor={competitor} competitors={competitors} teams={teams} pairs={pairs} />
        }
        passport={<Passport competitor={competitor} />}
      />

      <section aria-labelledby="awards-trophies">
        <h2 className="profile__section" id="awards-trophies">
          {t('awards.trophies')} <span className="profile__count">{awards.length}</span>
        </h2>

        {awards.length === 0 ? (
          <p className="profile__empty">
            {all.length === 0 ? t('awards.empty') : t('awards.noneInSeason')}
          </p>
        ) : (
          <div className="table-scroll">
            <table className="table">
              <caption className="visually-hidden">{t('awards.trophies')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('rankings.season')}</th>
                  <th scope="col">{t('awards.board')}</th>
                  <th scope="col">{t('awards.place')}</th>
                  <th scope="col">{t('profile.columns.points')}</th>
                </tr>
              </thead>
              <tbody>
                {awards.map((award) => (
                  <tr key={`${award.season}-${award.kind}`}>
                    <td>{award.season}</td>
                    {/* The label of a category board carries the category, written `M 55+`, and is held
                        on one line like every other cell that draws one (`styles/table.css`,
                        `.table__category`): measured at 360px on 18.10.2026, the new label broke
                        in two ("Kategorija M" over "55+") on all five rows (PENDING 29125). The
                        board of everybody has no category in it, so it is the cell of the other
                        kind that wears the class and not the column. */}
                    <td className={award.kind === 'category' ? 'table__category' : undefined}>
                      {award.kind === 'overall'
                        ? t('awards.overall')
                        : award.kind === 'team'
                          ? t('awards.team', { team: String(award.team) })
                          : award.kind === 'pair'
                            ? t('awards.pair')
                            : t('awards.category', { category: categoryLabel(award.category, t) })}
                    </td>
                    <td>{t('awards.position', { position: formatNumber(award.position, locale) })}</td>
                    <td className="table__points">{formatPoints(award.points, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="awards-ducats">
        <h2 className="profile__section" id="awards-ducats">
          {t('awards.ducats')} <span className="profile__count">{earned.length}</span>
        </h2>

        {earned.length === 0 ? (
          <p className="profile__empty">{t('awards.noDucats')}</p>
        ) : (
          <ul className="awards__ducats" ref={wall}>
            {earned.slice(0, shown).map((ducat) => (
              <li key={ducat.id} className="awards__ducat">
                <DucatArt ducat={ducat} label={labelFor(ducat)} />
                {/* The name alone. What the coin is worth stood here as „3/5"
                    from 11.08.2026 until 23.08.2026, and it was there because
                    tiers one to three differ by the colour of the metal and by
                    nothing else, which leaves colour saying it on its own (PDL
                    P16, WCAG 2.2 SC 1.4.1). The owner asked for it off the
                    screen knowing that, and chose it over the metal written out
                    in a word. It is still in the name a screen reader is given
                    for the coin beside it, „Vrednost 3 od 5, zlatni dukat"
                    (`labelFor` above), so what is lost is the seeing of it. */}
                <strong>{ducat.name}</strong>
                {/* The name the coin carries leaves the period out on purpose,
                    so the month stands here as words of the page: without
                    it a profile holding July and August reads as one ducat
                    written down twice. Through the same reader of ranges the
                    rest of the portal uses, so "1. do 31. jul" is never what a
                    member is shown. */}
                {ducat.from !== '' && (
                  <span className="profile__scope">
                    {wholePeriod(ducat.from, ducat.to, locale)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        {earned.length > 0 && (
          <LoadMore
            whole={whole}
            asked={askedForMore}
            onMore={more}
            words={{
              more: t('profile.moreDucats'),
              showing: t('profile.showingDucats', { shown, total: earned.length }),
              whole: t('profile.allDucats', { count: earned.length }),
            }}
            endShown={false}
          />
        )}
      </section>
    </div>
  )
}

export function CompetitorAwards() {
  const params = useParams()

  return <AwardsBody memberNumber={memberNumberIn(params.memberNumber)} part={params.memberNumber} />
}
