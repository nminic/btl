package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import com.btl.portal.domain.team.Membership;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.ZonedDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * A SEASON BEGINS: WHOEVER DID NOT RENEW BY 16:00 ON 1 JANUARY IS OUT OF HIS TEAM AND HIS PAIR.
 *
 * <p><b>The owner's decisions, PDL „Članovi koji ne produže članarinu"</b>, searched for by their text:
 * <ul>
 * <li>19.09.2026, „Ispadanje se upisuje, poslom koji se pokrene 1. januara u 16h po CET": „BE prodje u
 * 1.1.2028. u 16h kroz sve timove i sve parove i kad god naidje na clana koji nije azuran, raskine ga sa
 * tim timom. A ako ga nadje u paru, rasturi par (i njegov par ostaje bez para logicno)." Derived beside it
 * the same day: the freeze first, then the dropping out.</li>
 * <li>19.09.2026: „OK je da kad neko ostane bez para da mu se to javi porukom u sanduce. Dovoljno je tako.
 * Ukoliko naravno ni jedan clan iz para nije nastavio clanarinu u novoj sezoni, niko ne dobija nista."</li>
 * <li>05.11.2026, „Član koji nije platio do 1. januara u 16h ispada iz tima i para tog trenutka, i ne vraća
 * se iako plati do 31. marta."</li>
 * <li>05.11.2026, „Tim čiji administrator nije produžio članarinu dobija novog administratora: člana koji je
 * najduže u timu", named by the job and told in his inbox; handing the role on goes through the
 * administration only (05.11.2026, „Novi administrator tima ulogu predaje samo preko administracije
 * portala").</li>
 * <li>05.11.2026, „Storno sezone posle 1. januara u 16h izbacuje člana iz tima i para odmah, sa istim
 * porukama kao posao od 1. januara" - {@link #cancelled}.</li>
 * <li>25.09.2026, „Tim nestaje sam čim ostane bez poslednjeg člana", and „Prethodne sezone su zamrznute i
 * ne diraju se".</li>
 * </ul>
 *
 * <p><b>WHO IS NOT „AŽURAN" IS A MOMENT, NOT A STATE AT THE TIME THE JOB RUNS.</b> A member stays when he
 * holds a membership of the season that begins, activated no later than the moment the season before it
 * froze ({@link SeasonClock#tablesFreeze}), read through {@link WhenASeasonWasActivated#of}, the one place
 * that knows when a membership was activated. So a server that comes up at 18:00 drops the member whose fee
 * was booked at 17:00, which is the owner's „nije platio do 1. januara u 16h", and does not keep him merely
 * because the job was late. A membership with no moment at all (the one exemption written before V35) is in
 * time, for {@link WhenASeasonWasActivated}'s own reason. Booked is what counts, never the day the money was
 * sent: PDL 13.09.2026, „Uplata kupuje sezonu po danu knjiženja".
 *
 * <p><b>{@code competitor.active} IS NEITHER READ NOR WRITTEN HERE</b>, and that is ADL 05.11.2026, „Posao od
 * 1. januara: tri toka i jedan redosled". Reading it would answer „was he ever activated", which every
 * member in a team was; the membership of the season is the fact. The seats are read through
 * {@link TeamApi#whoStandsInATeam}, which since AF-1 asks {@link AMemberIsActive} at a moment, and that
 * moment is chosen here on purpose (see {@link #begin} and {@link #before}).
 *
 * <p><b>WHAT IS WRITTEN IS WHAT THE PORTAL ALREADY WRITES BY HAND, IN THE SAME SHAPES.</b> A membership that
 * covers the season that just ended is ended at it, with a reason, exactly as {@link TeamWriteApi} ends one
 * in the window ({@link Membership#ended}); one that had not begun before the new season is deleted, as that
 * route deletes one, because an end before its beginning is a row the schema refuses. A pair of the new
 * season goes, as „Raskini" deletes it. A team nobody is in for the new season goes through
 * {@link ATeamGoesWithItsLastMember#takeAway}, the only place that deletes a team. Pairs and teams of the
 * season that froze are never touched.
 *
 * <p><b>THE SEAT IS READ BEFORE AND AFTER, THROUGH THE PORTAL'S OWN RULE.</b> {@link TeamApi#WHO_ADMINISTERS_IT}
 * (the named member while he stands, else the longest in the team by season of joining and then the smaller
 * member number; since 20.12.2026 with the founder between the two, owner, PDL R2) is asked before anybody is
 * dropped and again after. Where the answer moved to somebody, he is NAMED in {@code team.admin_id}, marked as named
 * by the turn, and told: named, so a founder who comes back does not take the team back from him (owner, PDL 20.12.2026,
 * „Timovi faza 1, PR 938” (b)), and marked, so the table does not call him chosen by hand. A seat that names a member who drops is emptied first, as {@link TeamWriteApi} empties it when
 * he walks out.
 */
@Component
class ASeasonBegins implements WhatFollowsTheFreeze {

	private static final Logger LOG = LoggerFactory.getLogger(ASeasonBegins.class);

	/** The subject of the message to the member a team now has as its administrator, approved 05.11.2026. */
	static final String YOU_ADMINISTER = "Ti si administrator tima ";

	/**
	 * THE FIRST SEASON THAT BEGINS WITH THE DROPPING OUT: the first job runs on 1 January 2028 (PDL 05.11.2026,
	 * „Ispadanje iz timova i parova prvi put radi 1.1.2028"), and a season cancelled for 2027 moves nobody
	 * („Storno sezone 2027 ne izbacuje iz tima ni para; pravilo „storno izbacuje odmah" važi od sezone 2028").
	 */
	static final int FIRST_SEASON_THAT_DROPS_MEMBERS = 2028;

	private final JdbcClient db;

	private final ATeamGoesWithItsLastMember teams;

	ASeasonBegins(JdbcClient db, ATeamGoesWithItsLastMember teams) {
		this.db = db;
		this.teams = teams;
	}

	/**
	 * THE FREEZE OF A SEASON IS THE BEGINNING OF THE ONE AFTER IT, in the transaction the snapshot is written
	 * in and after it ({@link WhatFollowsTheFreeze}): 2027 freezes on 1.1.2028 at 16:00 and 2028 begins then.
	 * The season handed over is the frozen one, so the one that begins is {@code frozenSeason + 1}.
	 *
	 * <p><b>A freeze before the first dropping out moves nobody</b> (PDL 05.11.2026, „Ispadanje iz timova i
	 * parova prvi put radi 1.1.2028"): the freeze of 2026 would begin 2027, the first season of the league, and
	 * there is no such freeze, since {@link ASeasonFreezes} starts at {@link SeasonClock#FIRST_SEASON}. The
	 * guard is here all the same, so the decision does not rest on the loop of another class.
	 */
	@Override
	public void followTheFreezeOf(int frozenSeason) {
		if (frozenSeason + 1 < FIRST_SEASON_THAT_DROPS_MEMBERS) {
			return;
		}

		begin(frozenSeason + 1);
	}

	/**
	 * THE SEASON BEGINS: everybody in a team or in a pair of it who did not renew in time is dropped, and
	 * every team nobody is in for it goes - including a team every member of which walked out in the window,
	 * which {@link ATeamGoesWithItsLastMember#goIfEmpty} leaves standing until now on purpose.
	 *
	 * <p>Called once for a season, right after the season before it froze and in the same transaction, which
	 * is what makes it run once and after the freeze. A second call drops nobody, since everybody it would
	 * drop is already out, and writes nothing; a member who paid after the cut and is already out is not
	 * taken back („ne vraća se iako plati do 31. marta").
	 *
	 * @param season the season that begins
	 */
	void begin(int season) {
		Timestamp cut = Timestamp.from(SeasonClock.tablesFreeze(season - 1).toInstant());

		List<Long> lapsed = db.sql("select c.id from competitor c"
						+ " where (exists(select 1 from team_membership m"
						+ " where m.competitor_id = c.id and m.season_to is null)"
						+ " or exists(select 1 from racing_pair p"
						+ " where p.season = :season and (p.man_id = c.id or p.woman_id = c.id)))"
						+ " and not exists(select 1 from membership held"
						+ " where held.competitor_id = c.id and held.season = :season"
						+ " and coalesce(" + WhenASeasonWasActivated.of("held") + " <= :cut, true))"
						+ " order by c.id")
				.param("season", season)
				.param("cut", cut)
				.query(Long.class)
				.list();

		/* THE SEATS ARE READ AT THE LAST INSTANT BEFORE THE CUT, BOTH BEFORE AND AFTER. Whether a member
		   stands in his team is whether he is active (`AMemberIsActive`), and from 16:00:00 a member who
		   holds only the season just ended is not: read at the moment this job runs, the administrator
		   who did not renew would already be missing from „before", „before" and „after" would agree,
		   and the member who takes the seat would never be told. At the instant before the cut he still
		   stands, and everybody who stays holds the new season and stands at that instant as well. */
		ZonedDateTime beforeTheCut = SeasonClock.tablesFreeze(season - 1).minusNanos(1);
		Set<Long> touched = teamsOf(lapsed);

		/* THE QUEUE ROWS OF THE LOGOS OF THE TEAMS THIS TURN EMPTIES, before `out` writes `team.admin_id`, for the
		   reason `cancelled` gives: the delete below takes the queue row after the team's row, the other half of a
		   cycle with a send of the logo. Only the teams nobody who stays holds the season in, which are the ones the
		   delete reaches (`nobodyIsIn` below), so a team that stays is not waited for (review of PR 846,
		   28.11.2026). */
		teams.holdTheQueueOfTheTeamsNobodyElseHoldsTheSeasonIn(lapsed, touched, season);

		out(lapsed, season, false, touched, seats(touched, beforeTheCut), beforeTheCut);

		List<Long> nobodyIsIn = db.sql("select t.id from team t where not exists(select 1 from team_membership m"
						+ " where m.team_id = t.id and (m.season_to is null or m.season_to >= ?))"
						+ " order by t.id")
				.param(season)
				.query(Long.class)
				.list();

		nobodyIsIn.forEach(teams::takeAway);

		LOG.info("season {} begins: {} members out of their teams and pairs, {} teams gone", season,
				lapsed.size(), nobodyIsIn.size());
	}

	/**
	 * A SEASON CANCELLED AFTER IT BEGAN takes its member out of his team and his pair at once (PDL
	 * 05.11.2026), from the season 2028 on ({@link #FIRST_SEASON_THAT_DROPS_MEMBERS}); a season before it moves
	 * nobody. The new administrator of his team is told with „Od danas" ({@link #theSeatReadsFromToday}), not
	 * with the first of January. Until the season before it has a row in {@code season_frozen}, nothing happens
	 * here: until the job of 1 January has run the season being cancelled has not begun for teams, and
	 * {@link #begin} drops him when it does, since he holds nothing then. It is the row, not the hour, that
	 * says so ({@link #aCancellationTakesHimOut}).
	 *
	 * <p><b>The seats before are read by {@link #before}, which the cancellation asks BEFORE its rows go</b>,
	 * because whether he stands in his team is whether he holds the season ({@link AMemberIsActive}): read
	 * after the rows went, he would already be missing, „before" and „after" would agree, and the member
	 * who takes his seat would not be told. That is the shape {@link ABeginnersCategoryAMembershipMoves}
	 * keeps, a {@code before} taken first and handed back.
	 *
	 * @param member the member whose season was cancelled
	 * @param season the season cancelled
	 * @param now    the moment of the cancellation
	 * @param before what {@link #before} read for him at {@code now}, before the rows went
	 */
	void cancelled(long member, int season, ZonedDateTime now, Before before) {
		if (!aCancellationTakesHimOut(season)) {
			return;
		}

		/* THE QUEUE ROWS OF THE LOGOS OF THE TEAMS NOBODY ELSE HOLDS THE SEASON IN, before `out` writes
		   `team.admin_id`: the delete below takes the queue row after the team's row, the other half of a cycle with
		   a send of the logo (PENDING, review of PR 844, 28.11.2026). Only the teams the delete can reach, the
		   condition `nobodyIsIn` below asks, and not the ones that stay: a refusal of the logo holds the queue row
		   and then asks for this member's row, which his route holds (review of PR 846).
		   */
		teams.holdTheQueueOfTheTeamsNobodyElseHoldsTheSeasonIn(List.of(member), before.teams(), season);

		out(List.of(member), season, true, before.teams(), before.seats(), now);

		for (Long team : before.teams()) {
			boolean nobodyIsIn = Boolean.TRUE.equals(db.sql("select not exists(select 1 from team_membership m"
							+ " where m.team_id = ? and (m.season_to is null or m.season_to >= ?))")
					.params(team, season)
					.query(Boolean.class)
					.single());

			if (nobodyIsIn) {
				teams.takeAway(team);
			}
		}
	}

	/**
	 * THE FREEZE IS HELD STILL FOR AS LONG AS THE CANCELLATION RUNS: the job of 1 January cannot write its row
	 * of {@code season_frozen} until the cancellation commits, and a cancellation that arrives while the job
	 * runs waits for it. Both orders then give the owner's rule („bez članarine za sezonu nema tima ni para
	 * te sezone", PDL 05.11.2026): a cancellation first is read by the job, which takes its snapshot after
	 * it and drops the member itself; a cancellation after the job finds the row and drops him at once.
	 *
	 * <p>Without it neither did: the route could not see the uncommitted row of the freeze and moved nobody,
	 * and the job, which had taken its snapshot before the route committed, still found the membership and
	 * moved nobody either, so the member stood in his team for the whole season. It also makes
	 * {@link #before} and {@link #cancelled} ask {@code season_frozen} twice and get one answer, since the
	 * row cannot appear between the two questions.
	 *
	 * <p>Taken before the row of the member is, in the order the job takes them in (this lock, then
	 * whatever it writes), so the two cannot wait for each other. Called by the route that cancels, before it
	 * reads anything.
	 */
	void holdingTheFreezeStill() {
		holdTheFreezeStill(db);
	}

	/**
	 * HIM, THE OTHER HALF OF HIS PAIR OF THE SEASON, AND EVERYBODY WHO STANDS IN HIS TEAM, HELD BEFORE A CANCELLATION
	 * WRITES ANYTHING, in the order of their keys ({@link MembersHeldInTheOrderOfTheirKeys}, finding S3 of the review of
	 * PR 953 and finding N3 of the review of PR 975). A cancellation decides about him, so his row is held {@code for
	 * update}; the others are only told, so {@code for key share}. Held only where she is told, the other half would
	 * come after him and after the pair, and a deletion of her at that instant holds her and waits for one of the two.
	 *
	 * <p><b>His team, because one of them may lead it once he is out, and is told so</b> ({@link #out}). Named in that
	 * message without being held, a next leader who was being deleted was gone when the message was checked, and the
	 * cancellation answered 500 ({@code message_to_fk}); one who had also brought him in was a deadlock. All of them and
	 * not only the next: who is next is worked out after he goes, and whoever leaves the team between this and then must
	 * not leave the seat to somebody nobody held. The share stops only a deletion, or an act that decides about that
	 * member. Only where the cancellation takes him out of his team at all ({@link #aCancellationTakesHimOut}).
	 *
	 * @param number the number the request names him by; one nobody has holds nobody
	 * @param season the season the request names, null where it names none, and then only he is held
	 */
	void holdHimAndEverybodyWhoMayBeTold(String number, Integer season) {
		boolean outOfHisTeam = season != null && aCancellationTakesHimOut(season);

		MembersHeldInTheOrderOfTheirKeys.hold(db, () -> db.sql("select c.id, case when c.member_number = :number then 3"
						+ " else 1 end from competitor c where c.member_number = :number or exists(select 1"
						+ " from racing_pair p join competitor he on he.id in (p.man_id, p.woman_id)"
						+ " where he.member_number = :number and p.season = cast(:season as integer)"
						+ " and c.id in (p.man_id, p.woman_id))"
						+ " or (:outOfHisTeam and exists(select 1 from team_membership his join competitor he on he.id ="
						+ " his.competitor_id join team_membership beside on beside.team_id = his.team_id"
						+ " where he.member_number = :number and his.season_to is null and beside.season_to is null"
						+ " and beside.competitor_id = c.id)) order by c.id")
				.param("number", number)
				.param("outOfHisTeam", outOfHisTeam)
				.param("season", season)
				.query((row, i) -> new MembersHeldInTheOrderOfTheirKeys.Touched(row.getLong(1), row.getInt(2)))
				.list());
	}

	/**
	 * THE ONE STATEMENT, for the routes that have no {@link ASeasonBegins} of their own: every road that
	 * writes a membership holds it as the FIRST statement of its transaction (PENDING, review of PR 699,
	 * 07.11.2026), because the moment the membership is activated is read from the clock before the
	 * transaction commits ({@link WhenASeasonWasActivated}), and a job that took its snapshot between the
	 * two would drop a member whose fee was booked at 15:59:59 (PDL 05.11.2026, „Član koji nije platio do
	 * 1. januara u 16h ispada iz tima i para tog trenutka"; whoever paid before 16:00 did not fail to).
	 *
	 * <p>{@code SHARE} conflicts with the job's {@code SHARE ROW EXCLUSIVE} and not with itself, so any
	 * number of these run side by side and only the job waits for them (and they, for the seconds it runs).
	 * It is taken BEFORE the row of the member for the order the job takes things in: it holds this lock
	 * and then asks for {@code FOR KEY SHARE} on the members it writes about, so a request that held the
	 * member and then asked for this lock would be a deadlock (measured in
	 * {@code ACancellationAsTheSeasonBeginsTest} and in {@code AMembershipWrittenAsTheSeasonBeginsTest}).
	 */
	static void holdTheFreezeStill(JdbcClient db) {
		db.sql("lock table season_frozen in share mode").update();
	}

	/**
	 * THE TEAMS OF A MEMBER WHOSE SEASON IS BEING CANCELLED, AND WHO ADMINISTERS EACH OF THEM, read while
	 * he still holds the season. Nothing when the cancellation moves nobody ({@link #cancelled}).
	 *
	 * @param member the member whose season is being cancelled
	 * @param season the season being cancelled
	 * @param now    the moment of the cancellation, the one {@link #cancelled} is handed
	 */
	Before before(long member, int season, ZonedDateTime now) {
		if (!aCancellationTakesHimOut(season)) {
			return new Before(Set.of(), Map.of());
		}

		Set<Long> touched = teamsOf(List.of(member));

		return new Before(touched, seats(touched, now));
	}

	/**
	 * The teams a cancellation touches and who administered each of them before it.
	 *
	 * @param teams the teams he stood in
	 * @param seats who administered each of them, no entry where nobody did
	 */
	record Before(Set<Long> teams, Map<Long, Long> seats) {
	}

	/**
	 * WHETHER THE SEASON BEFORE THE ONE CANCELLED HAS FROZEN IS READ FROM THE RECORD OF THE FREEZE, NOT FROM
	 * THE CLOCK: the job of 1 January is what drops the lapsed at 16:00 and it writes {@code season_frozen}
	 * first, in its own transaction, so a server that was not running at 16:00 has frozen nothing and dropped
	 * nobody until it is up. A cancellation in that gap that read the clock would take him out of his team
	 * before the snapshot had written the team down, which is „zamrzavanje pa ispadanje" turned around
	 * (PDL, derived 19.09.2026) and „Prethodne sezone su zamrznute i ne diraju se" broken. Until the record
	 * is there the job drops him itself, since he holds nothing of the season then.
	 *
	 * <p>The first clause is the decision of 05.11.2026 written where it is applied („od sezone 2028"). The
	 * record already says as much for 2027, since {@code season_frozen_season_not_before_the_league} (V83)
	 * lets no row name 2026, so a mutation of that clause down to 2027 cannot be told apart by any case: the
	 * clause is kept because it is the decision and not because a case could fail without it.
	 */
	private boolean aCancellationTakesHimOut(int season) {
		return season >= FIRST_SEASON_THAT_DROPS_MEMBERS
				&& Boolean.TRUE.equals(db.sql("select exists(select 1 from season_frozen where season = ?)")
						.param(season - 1)
						.query(Boolean.class)
						.single());
	}

	private Set<Long> teamsOf(Collection<Long> members) {
		Set<Long> touched = new LinkedHashSet<>();

		for (Long member : members) {
			touched.addAll(db.sql("select team_id from team_membership where competitor_id = ? and season_to is null")
					.param(member)
					.query(Long.class)
					.list());
		}

		return touched;
	}

	/**
	 * These members out of every team and every pair of the season, with the seats and the messages.
	 *
	 * @param fromToday whether the seat is told with „Od danas" (a cancellation) and not with the first of
	 *                  January (the job)
	 * @param touched   the teams they stand in, read before anything was taken away
	 * @param before    who administered each of those teams, read while they still stood in them
	 * @param after     the moment the seats afterwards are read at
	 */
	private void out(Collection<Long> members, int season, boolean fromToday, Set<Long> touched,
			Map<Long, Long> before, ZonedDateTime after) {
		for (Long member : members) {
			outOfHisTeam(member, season);
		}

		Map<Long, Long> seated = seats(touched, after);

		for (Long team : touched) {
			Long now = seated.get(team);

			if (now != null && !now.equals(before.get(team))) {
				/* NAMED IN THE SEAT, AND MARKED AS NAMED BY THE TURN (owner, PDL 20.12.2026, „Timovi faza 1, PR 938” (b): „Osnivač
				   koji se vrati u tim posle 1. januara NE preuzima vođenje automatski: vodi onaj kome je posao od 1. januara
				   javio da vodi, dok se ručno ne promeni.”). In the seat he leads before the founder while he stands; the mark
				   is only so the table does not call him chosen by hand (`TeamApi.groundOf`). ~~Told and not written into the
				   seat~~ was this branch for one draft of the same day. */
				/* AND ONLY BY THE JOB OF 1 JANUARY (owner, PDL 20.12.2026, „Timovi faza 1, PR 938” (d): „Storno organizatorovog
				   članstva u toku godine ne upisuje i ne označava sedište: važi redosled iz R2 (osnivač ako je u timu, pa
				   najduži staž; osnivač koji se vrati ponovo vodi). Izuzetak (b) važi samo za posao od 1. januara.”). A
				   cancellation in the year tells the one who leads by the rule and writes nothing. */
				if (!fromToday) {
					db.sql("update team set admin_id = ?, admin_named_by_the_turn = true where id = ?").params(now, team).update();
				}

				String name = db.sql("select name from team where id = ?").param(team).query(String.class).single();

				tell(now, YOU_ADMINISTER + name, fromToday ? theSeatReadsFromToday(name) : theSeatReads(name, season));
			}
		}

		holdEveryOtherHalf(members, season);

		for (Long member : members) {
			outOfHisPair(member, members, season);
		}
	}

	/**
	 * His open membership ends at the season that froze, or goes if it had not begun before the new one;
	 * and a seat that names him is emptied.
	 */
	private void outOfHisTeam(long member, int season) {
		List<Membership> open = db.sql("select team_id, season_from from team_membership"
						+ " where competitor_id = ? and season_to is null")
				.param(member)
				.query((row, one) -> Membership.open(row.getLong(1), row.getInt(2)))
				.list();

		for (Membership his : open) {
			if (his.covers(season - 1)) {
				Membership left = his.ended(season - 1, Membership.THE_FEE_LAPSED);

				db.sql("update team_membership set season_to = ?, left_reason = ?"
								+ " where competitor_id = ? and team_id = ? and season_to is null")
						.params(left.seasonTo(), left.leftReason(), member, his.teamId())
						.update();
			}
			else {
				db.sql("delete from team_membership where competitor_id = ? and team_id = ? and season_to is null")
						.params(member, his.teamId())
						.update();
			}
		}

		db.sql("update team set admin_id = null where admin_id = ?").param(member).update();
	}

	/**
	 * EVERY OTHER HALF WHO IS ABOUT TO BE TOLD IS HELD BEFORE THE FIRST PAIR GOES, in the order of their keys
	 * ({@link MembersHeldInTheOrderOfTheirKeys}, „the members before their pair”). One statement and no second reading:
	 * the job of 1 January reads one snapshot from beginning to end ({@link ASeasonFreezes}), and a cancellation holds
	 * its member and his partner from its first lines ({@link #holdHimAndEverybodyWhoMayBeTold}), so for it this waits
	 * for nobody.
	 */
	private void holdEveryOtherHalf(Collection<Long> dropped, int season) {
		if (dropped.isEmpty()) {
			return;
		}

		db.sql("select c.id from competitor c where c.id not in (:dropped) and exists(select 1 from racing_pair p"
						+ " where p.season = :season and ((p.man_id = c.id and p.woman_id in (:dropped))"
						+ " or (p.woman_id = c.id and p.man_id in (:dropped)))) order by c.id for key share")
				.param("dropped", dropped)
				.param("season", season)
				.query(Long.class)
				.list();
	}

	/**
	 * His pair of the season goes, and the other half is told unless he is dropped as well.
	 */
	private void outOfHisPair(long member, Collection<Long> dropped, int season) {
		record Pair(long id, long other, String name, String gender) {
		}

		List<Pair> his = db.sql("select p.id, case when p.man_id = :me then p.woman_id else p.man_id end,"
						+ " me.first_name || ' ' || me.last_name, me.gender"
						+ " from racing_pair p join competitor me on me.id = :me"
						+ " where p.season = :season and (p.man_id = :me or p.woman_id = :me)")
				.param("me", member)
				.param("season", season)
				.query((row, one) -> new Pair(row.getLong(1), row.getLong(2), row.getString(3), row.getString(4)))
				.list();

		for (Pair pair : his) {
			db.sql("delete from racing_pair where id = ?").param(pair.id()).update();

			if (!dropped.contains(pair.other())) {
				tell(pair.other(), PairWriteApi.THE_PAIR_IS_BROKEN, thePairReads(pair.name(), pair.gender(), season));
			}
		}
	}

	/**
	 * Who administers each of these teams by the portal's rule at a moment, or no entry where nobody does.
	 * The rule answers NULL for a team with nobody standing in it, read here as 0, which no key ever is.
	 */
	private Map<Long, Long> seats(Collection<Long> touched, ZonedDateTime at) {
		Map<Long, Long> seats = new HashMap<>();

		for (Long team : touched) {
			long seat = db.sql("with standing as (" + TeamApi.whoStandsInATeam(at) + ")"
							+ " select coalesce(" + TeamApi.WHO_ADMINISTERS_IT + ", 0) from team t where t.id = ?")
					.param(team)
					.query(Long.class)
					.single();

			if (seat != 0) {
				seats.put(team, seat);
			}
		}

		return seats;
	}

	/**
	 * WHAT THE OTHER HALF OF A PAIR READS, approved by the owner on 05.11.2026 (PDL „Tekstovi poruka pri
	 * prelazu sezone"). The pair is mixed (V12), so the one who did not renew is always of the other sex
	 * than the reader, and the verb follows him.
	 */
	static String thePairReads(String who, String gender, int season) {
		return who + " nije " + (Objects.equals("M", gender) ? "produžio" : "produžila") + " članarinu za sezonu "
				+ season + ", pa je tvoj trkački par raskinut.";
	}

	/** WHAT THE NEW ADMINISTRATOR OF A TEAM READS, approved by the owner on 05.11.2026. */
	static String theSeatReads(String team, int season) {
		return "Od 1. januara " + season + " ti si administrator tima " + team + ", jer je dosadašnjem"
				+ " administratoru istekla članarina, a ti si član koji je najduže u timu. Ako ne želiš ovu"
				+ " ulogu, javi se ligi.";
	}

	/** WHAT THE NEW ADMINISTRATOR OF A TEAM READS AFTER A CANCELLATION IN THE YEAR, approved by the owner on 05.11.2026. */
	static String theSeatReadsFromToday(String team) {
		return "Od danas ti si administrator tima " + team + ", jer je dosadašnjem administratoru istekla"
				+ " članarina, a ti si član koji je najduže u timu. Ako ne želiš ovu ulogu, javi se ligi.";
	}

	/** The portal writing in the league's name, as {@link PairWriteApi} does. */
	private void tell(long member, String subject, String body) {
		db.sql("insert into message (to_id, from_id, from_name, subject, body) values (?, null, ?, ?, ?)")
				.params(member, PairWriteApi.THE_LEAGUE, subject, body)
				.update();
	}
}
