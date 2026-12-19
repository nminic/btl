package com.btl.portal.web;

import com.btl.portal.domain.season.SeasonClock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

/**
 * THE MOST POINTS A MEMBER HAS TAKEN IN ANY ONE OFFICIAL SEASON.
 *
 * <p>It exists for one question - whether the beginners' category is still open to him
 * (PDL P7) - and it is the half of that rule the database has to answer. The other half is
 * {@link com.btl.portal.domain.category.Category#firstSeasonAllowed}, which owns the
 * threshold and knows nothing about rows.
 *
 * <p><b>THE BEST SINGLE SEASON, NEVER A SUM OF SEVERAL, and that distinction is the whole
 * rule.</b> Owner, 11.08.2026 (PDL P7): „ukoliko taj clan nema ni jednu raniju sezonu u
 * kojoj je imao 12 ili vise bodova pocev od 2027 (portal treba da proveri)". The portal got
 * this wrong once, on 15.08.2026: the check summed points across all time, which in this
 * portal is the imported history of 2010 to 2026, and it closed the category to thirty of
 * the thirty two members over races run before the league existed. So the grouping below is
 * not a flourish - a query without it is that same fault written again.
 *
 * <p><b>Nothing before {@link SeasonClock#FIRST_SEASON} counts at all</b>, which is the
 * other half of the same decision, clarified by the owner the same day: „gledaju se samo
 * zvanicne BTL sezone za pravilo od 12 poena u prethodnoj, tako da u prvoj sezoni u teoriji
 * svi mogu da odu u Prvu Sezonu." The year is read off {@link SeasonClock} rather than
 * written here, so the first season the league has is one number in one place.
 *
 * <p><b>AND ONLY A SEASON HE WAS A MEMBER IN.</b> PDL P9, the owner's choice of 18.10.2026 on the
 * recommendation put to him: „Rezultat za datum pre 2027 ili za godinu kad čovek nije bio član vidi
 * se na profilu člana (istorija, krugovi po tipu trke) i na strani događaja, a ne ulazi ni u jednu
 * sezonsku tabelu, Top listu ni nagradu." A year he ran in without being a member is therefore not
 * an official season of his, and the points of it do not close the category; that is my reading of
 * the decision for this rule, which names tables, lists and prizes and not the category. The season
 * a member is a member OF is {@code membership.season} (V22), never the year he paid in, so a member
 * who paid in October for the next season ran the rest of the running one as nobody's member. The
 * join is the same condition {@link ResultApi} serves as {@code inItsSeason}, which is what the
 * screens count a season by, so the two sides cannot disagree about which runs a season holds.
 * A season he holds WITHOUT the right to rank in it (activated after 31 March, PDL 28.10.2026) is a
 * season he was a member in, and it counts: PDL, 30.10.2026, „Sprovođenje „bez prava rangiranja",
 * odgovori pre izrade": „Njegovi bodovi se računaju u prag od 12 bodova koji zatvara početničku
 * kategoriju (izabrao uz moju preporuku)." So the join asks for a membership and never whether it ranks.
 *
 * <p><b>AND A SEASON HE LEFT, UNLESS IT WAS WRITTEN IN ERROR.</b> The owner, 19.12.2026, chosen between the
 * outcomes put to him, with the recommendation: „Početnička kategorija se vraća samo kad je članstvo upisano
 * greškom. Storno sa razlogom „Greška u evidenciji” znači da sezona nikad nije bila članova, pa se početnička
 * za narednu sezonu vraća, bez poruke. Za „Stornirana uplata”, „Odustajanje” i „Drugi razlog” zatvorena
 * početnička ostaje zatvorena.” So a season whose membership row is gone still counts while the LAST
 * cancellation of it on the trail ({@code membership_change}, V121) gave one of those three reasons, and
 * stops counting when it gave {@code recordingError}. A cancellation written before V121 carries no reason,
 * and counts as it always did, which is not at all: it opened the category when it was written, and reading
 * it now as closing would move the category of a season nobody touched. <b>The other road down is
 * untouched</b>, by the same evening's decision against the recommendation: „Pad bodova i dalje vraća
 * početničku”, so a correction of a race or a deleted run lowers the total here as before. This is the one
 * place the reason is read for the category; {@link ResultApi}'s {@code inItsSeason} and the tables still
 * ask for a membership alone, because the decision names the category and nothing else. <b>One boundary of
 * that, written down rather than found</b>: the freeze writes {@code season_points_at_freeze} off
 * {@link #live}, so a season left before its freeze is in the snapshot, which it has to be, or the category
 * would open at the freeze for exactly the member the decision keeps shut. The board „najbolji napredak” reads
 * the season before off the same snapshot ({@code TheTablesOfASeason}, {@code TopBoards.tsx}), so such a
 * member, a member of the next season, is measured against the season he left. My reasoning, open in the
 * report of the branch: no decision says either way.
 *
 * <p><b>A FROZEN SEASON IS COUNTED AT ITS FREEZE, AND NOTHING WRITTEN INTO IT AFTERWARDS MOVES THE
 * RIGHT.</b> PDL, owner, 30.10.2026, „Prag od 12 bodova koji zatvara početničku broji bodove sezone u
 * trenutku njenog zamrzavanja": „Dakle mora u trenutku zamrzavanja sezone da ima 12 bodova da bi presla u
 * starosnu trajno (odnosno izgubila izbor da bude Pocetnik)." A season that has been frozen
 * ({@code season_frozen}, V83, written by {@link ASeasonFreezes}) is read off
 * {@code season_points_at_freeze} and not off {@code result}, so a result the league enters, changes or
 * deletes in it afterwards, an approval after 16:00, a member deleting his own run of it, or a race or an
 * event deleted with its results, leaves the right exactly as the freeze found it. A member with no row
 * there had no points in it at the freeze. A season not frozen yet, or frozen and not snapshotted yet
 * (the job runs at 16:00 and again every hour until it has), is read live, which is the decision of
 * 26.09.2026 for every season before its freeze.
 *
 * <p><b>The season a result belongs to is the year its RACE was run in</b>, and that is
 * read off {@code result.race_date} rather than joined to the race. The column is on the
 * row by a composite reference to {@code (race.id, race.date)} with
 * {@code on update cascade} (V7), so the database itself refuses a day that is not that
 * race's and rewrites every result the moment a race is moved - which is what makes
 * reading it here a fact rather than a copy. {@code frontend/src/data/derive.ts} answers the
 * same question the same way ({@code seasonOf}: the year of the result's date, where the result
 * counts in a season at all), so the two sides cannot disagree about which season a run belongs to.
 *
 * <p><b>THE RUNNING SEASON COUNTS TOWARD THE SEASON AFTER IT, AND NEVER TOWARD ITSELF.</b>
 * A season's own category was already decided off the seasons before it (PDL P7: „cela
 * sezona je u kategoriji koja je dodeljena na njenom pocetku"), and a season is never
 * before itself - so the year {@link SeasonClock#seasonBeingPaidFor} names is the one
 * boundary this method must never cross. The portal got exactly this wrong once: a query
 * with no upper bound let {@code season}'s own still-growing total decide {@code season},
 * which meant every member's first season closed on him from the inside, months before it
 * ended, and PDL P7 says the opposite in as many words - „nijedna zvanicna BTL sezona nije
 * zavrsena sa 12 ili vise bodova" is what shuts the category, and a season that is still
 * being run has not finished.
 *
 * <p><b>Toward the NEXT season, points go down only by a hand that means them to</b> - a
 * member deleting his own run, which he may do even after it was approved (PDL P9,
 * 27.08.2026), or a race corrected downward, after which every run counted at it is
 * counted again ({@code RaceWriteApi}, PDL P4, the owner's decision of 20.09.2026) - so a
 * season already over the threshold almost always finishes over it, and waiting for the
 * year to end would leave that next season's category open to somebody who has plainly
 * left it. Where the points DO go down before the freeze the answer goes down with them,
 * because nothing of a season not frozen is stored: the right opens again exactly as it
 * closed. After the freeze it does not (see above). The member is told when an
 * approval closes it ({@code VerificationWriteApi}), and since the owner's answers of
 * 10.10.2026 (PDL P4) when a correction of a race closes it or opens it again
 * ({@code RaceWriteApi}); a deletion of his own run says nothing about the category. This
 * is also the shape
 * the owner's decision of 26.09.2026 needs: „ga superadmin / moderator verifikacijom necega
 * moze gurnuti u starosnu kategoriju ako odobri rezultat kojim prelaz 12 bodova", spelt out
 * the same day for which season moves - „ako odobrenje prevede clanov zbir tekuce sezone na
 * 12 ili vise, pocetnicka mu se za NAREDNU sezonu zatvara istog trenutka." Nothing here is
 * triggered BY a verification - the answer simply changes the moment the row it approved
 * exists, which is why the right is never stored, and what it changes is the season AFTER
 * the one the row belongs to, never that season itself.
 *
 * <p><b>Which is why this is a new home on this side and not a second one.</b> Measured
 * before it was written: {@code Category.firstSeasonAllowed} and {@code Category.codeFor}
 * were called from {@code CategoryTest} and from nowhere else in {@code src/main/java}, and
 * {@code grep -rn "group by\|sum(" backend/src/main/java} found no aggregation over results
 * at all. The rule was here and the question was only ever asked on the screen, off
 * {@code /api/results} - and PDL P7 says in as many words whose question it is: „Ko sme da
 * bude u pocetnickoj kategoriji proverava portal, ne clan."
 *
 * <p><b>A component of its own rather than a query inside a controller</b>, for
 * {@link MemberOfAccount}'s own reason: two routes need exactly this fact, and the same
 * {@code select} sitting in both is free to drift apart the day one of them is edited.
 */
@Component
class BestOfficialSeason {

	/**
	 * EVERY SEASON THAT COUNTS AS HIS (see the note on this class): one he holds, and one whose last
	 * cancellation gave a reason other than „Greška u evidenciji”. A {@code union}, so a season he holds and
	 * also left once is one row, and the join stays one row per result.
	 */
	private static final String SEASONS_HE_WAS_A_MEMBER_IN = "select competitor_id, season from membership"
			+ " union select c.competitor_id, c.season from membership_change c"
			+ " where c.action = 'cancelled' and c.reason <> 'recordingError'"
			+ " and c.id = (select max(l.id) from membership_change l where l.competitor_id = c.competitor_id"
			+ " and l.season = c.season and l.action = 'cancelled')";

	private final JdbcClient db;

	BestOfficialSeason(JdbcClient db) {
		this.db = db;
	}

	/**
	 * @param competitor {@code competitor.id}, never a value the caller supplies
	 * @param season     the season the question is being asked FOR
	 *                   ({@link SeasonClock#seasonBeingPaidFor}), which is never one of the
	 *                   seasons counted: a season's category is decided off the seasons
	 *                   BEFORE it, and a season is never before itself. This is the bound
	 *                   that was missing when the portal asked this without it - the query
	 *                   summed a season against its own still-growing total and closed it
	 *                   on him from the inside.
	 * @return the highest single-season total among seasons from
	 *         {@link SeasonClock#FIRST_SEASON} up to but NOT including {@code season}, or
	 *         zero where there is no such season at all. Zero rather than nothing, because a
	 *         member who has taken no points in an official season before this one has taken
	 *         no points in one, and that is the ordinary state of every member through the
	 *         whole of 2027 - not a case for a caller to unwrap.
	 *
	 *         <p>{@code single()} is safe here and it is the {@code coalesce} that makes it
	 *         so: {@code max} over no rows is one row holding null, which is exactly what
	 *         {@code JdbcClient}'s {@code single()} refuses ({@link MemberOfAccount} carries
	 *         that measurement), so the null is turned into the answer in SQL rather than in
	 *         Java.
	 */
	BigDecimal pointsFor(long competitor, int season) {
		return bestBefore(totals(competitor).getOrDefault(competitor, Map.of()), season);
	}

	/**
	 * THE TOTAL OF EVERY OFFICIAL SEASON, PER MEMBER: the one text the rule is read from, for one
	 * member or for everybody at once.
	 *
	 * <p><b>Since 30.10.2026 the lists ask it too</b> ({@link CategoryOfASeason}): the category of
	 * every season a member stands in is worked out on {@code /api/competitors}, {@code /api/me},
	 * {@code /api/members} and on every runner of {@code /api/results}, and a second {@code select}
	 * there would be a second home for which runs a season holds. So the totals are read here, by
	 * one text, and „the best season BEFORE the one asked" is {@link #bestBefore}, one Java line.
	 *
	 * <p>ONLY A SEASON HE WAS A MEMBER IN IS A SEASON OF HIS AT ALL, and the join says so (see the
	 * note on this class). The seasons are a {@code union}, one row a member and a season, so the join
	 * is one row per result or none, and never two. Nothing before {@link SeasonClock#FIRST_SEASON}.
	 *
	 * <p><b>A SEASON THAT HAS BEEN FROZEN IS ITS POINTS AT THE FREEZE</b> (see the note on this class): its
	 * live totals are taken out for every member and what {@code season_points_at_freeze} holds is put in
	 * their place, so a member with no row there has nothing in that season.
	 *
	 * @param onlyOf {@code competitor.id} of the one member asked about, or null for everybody
	 * @return per member, the total of each official season he holds a membership of and has run in, at
	 *         its freeze for a season that has been frozen
	 */
	Map<Long, Map<Integer, BigDecimal>> totals(Long onlyOf) {
		Map<Long, Map<Integer, BigDecimal>> totals = live(onlyOf);

		Set<Integer> frozen = new HashSet<>(db.sql("select season from season_frozen").query(Integer.class).list());

		totals.values().forEach(seasons -> seasons.keySet().removeAll(frozen));

		db.sql("select competitor_id, season, points from season_points_at_freeze"
						+ " where cast(:onlyOf as bigint) is null or competitor_id = cast(:onlyOf as bigint)")
				.param("onlyOf", onlyOf)
				.query((row, one) -> totals.computeIfAbsent(row.getLong(1), any -> new HashMap<>())
						.put(row.getInt(2), row.getBigDecimal(3)))
				.list();

		return totals;
	}

	/**
	 * THE TOTAL OF EVERY OFFICIAL SEASON AS THE ROWS OF {@code result} HOLD IT NOW, frozen or not: what a
	 * season not frozen is read from, and what {@link ASeasonFreezes} writes down at the freeze. One text
	 * for both, so the snapshot and the live answer cannot disagree about which runs a season holds.
	 *
	 * @param onlyOf {@code competitor.id} of the one member asked about, or null for everybody
	 */
	Map<Long, Map<Integer, BigDecimal>> live(Long onlyOf) {
		Map<Long, Map<Integer, BigDecimal>> totals = new HashMap<>();

		/* ONLY A SCORED RUN, joined to `scored_race` (V99), the one place every count on this server asks:
		   PDL, 14.11.2026, a run of an unscored race „ne ulazi ni u šta što liga računa", the categories
		   included. */
		db.sql("select r.competitor_id, cast(extract(year from r.race_date) as integer), sum(r.points)"
						+ " from result r join scored_race s on s.id = r.race_id"
						+ " join (" + SEASONS_HE_WAS_A_MEMBER_IN + ") m on m.competitor_id = r.competitor_id"
						+ " and m.season = extract(year from r.race_date)"
						+ " where extract(year from r.race_date) >= :first"
						+ " and (cast(:onlyOf as bigint) is null or r.competitor_id = cast(:onlyOf as bigint))"
						+ " group by r.competitor_id, extract(year from r.race_date)")
				.param("first", SeasonClock.FIRST_SEASON)
				.param("onlyOf", onlyOf)
				.query((row, one) -> totals.computeIfAbsent(row.getLong(1), any -> new HashMap<>())
						.put(row.getInt(2), row.getBigDecimal(3)))
				.list();

		return totals;
	}

	/**
	 * THE BEST SINGLE SEASON STRICTLY BEFORE THE ONE ASKED, or zero where there is none.
	 *
	 * <p><b>Strictly before, and that is the bound this class is about</b> (see its note): a season
	 * is never decided off itself, so a member who takes twenty points in 2028 is still a beginner
	 * in 2028 if 2028 was open to him, and closed from 2029.
	 *
	 * @param totals what {@link #totals} answered for one member
	 * @param season the season the question is being asked FOR
	 */
	static BigDecimal bestBefore(Map<Integer, BigDecimal> totals, int season) {
		return totals.entrySet().stream()
				.filter(each -> each.getKey() < season)
				.map(Map.Entry::getValue)
				.max(BigDecimal::compareTo)
				.orElse(BigDecimal.ZERO);
	}
}
