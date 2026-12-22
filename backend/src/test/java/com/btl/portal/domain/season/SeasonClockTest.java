package com.btl.portal.domain.season;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.MonthDay;
import java.time.ZonedDateTime;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The three moments a season turns on, and the window a team is founded in.
 *
 * <p>Most of this file is about the zone. The three moments are trivial arithmetic
 * and the zone is the thing that is wrong on somebody else's machine and right on
 * yours - so every case names an instant in a zone that is NOT the league's, and
 * asks whether the answer is still the league's.
 */
class SeasonClockTest {

	private static final ZoneId UTC = ZoneId.of("UTC");
	private static final ZoneId TOKYO = ZoneId.of("Asia/Tokyo");

	/**
	 * THE RIGHT TO RANK ENDS WITH 31 MARCH OF THE SEASON, THE DAY INCLUDED, IN BELGRADE.
	 *
	 * <p>Both sides of the boundary are one hour apart and on the same UTC date, so a rule read in
	 * UTC gives the second the right as well, and a rule that excluded the day itself ({@code
	 * isBefore} for {@code !isAfter}) takes it from the first. Belgrade is on summer time from the
	 * last Sunday of March, so in 2027 (28 March) midnight there is 22:00 UTC.
	 */
	@Test
	void anActivationRanksUntilTheEndOf31MarchInBelgrade() {
		assertThat(SeasonClock.lastDayAnActivationRanks(2027)).isEqualTo(LocalDate.of(2027, 3, 31));

		assertThat(SeasonClock.anActivationRanks(2027, Instant.parse("2027-03-31T21:30:00Z")))
				.as("an activation at 23:30 on 31 March in Belgrade lost the right to rank")
				.isTrue();
		assertThat(SeasonClock.anActivationRanks(2027, Instant.parse("2027-03-31T22:10:00Z")))
				.as("an activation ten minutes into 1 April in Belgrade kept the right to rank")
				.isFalse();
	}

	/**
	 * THE SEASON IS THE ONE THE MEMBERSHIP IS OF, NEVER THE YEAR OF THE ACTIVATION.
	 *
	 * <p>One instant, two seasons: November 2027 is after 31 March 2027 and before 31 March 2028, so
	 * a membership of 2028 bought then ranks and one of 2027 does not. A rule reading the year of the
	 * activation instead of the season gives both the same answer.
	 */
	@Test
	void theDeadlineIsTheSeasonsOwnAndNotTheYearOfTheActivation() {
		Instant november = Instant.parse("2027-11-15T10:00:00Z");

		assertThat(SeasonClock.anActivationRanks(2028, november)).isTrue();
		assertThat(SeasonClock.anActivationRanks(2027, november)).isFalse();
	}

	/** The three moments of closing 2027, in order and six hours apart at the end. */
	@Test
	void theThreeMomentsOfClosingASeasonAreWhereTheyShouldBe() {
		assertThat(SeasonClock.racesEnd(2027))
				.isEqualTo(ZonedDateTime.of(2028, 1, 1, 0, 0, 0, 0, SeasonClock.ZONE));
		assertThat(SeasonClock.reportingEnds(2027))
				.isEqualTo(ZonedDateTime.of(2028, 1, 1, 10, 0, 0, 0, SeasonClock.ZONE));
		assertThat(SeasonClock.tablesFreeze(2027))
				.isEqualTo(ZonedDateTime.of(2028, 1, 1, 16, 0, 0, 0, SeasonClock.ZONE));

		assertThat(java.time.Duration.between(SeasonClock.reportingEnds(2027), SeasonClock.tablesFreeze(2027)))
				.as("the six hours a moderator has to get through the last reports are gone")
				.isEqualTo(java.time.Duration.ofHours(6));
	}

	/**
	 * The last second of the year belongs to the season.
	 *
	 * <p>Written as the start of 1 January rather than as 23:59:59 on 31 December,
	 * because "24:00" is not a time a clock has and the second form quietly loses a
	 * second - on the one night of the year when somebody is running a race that ends
	 * at midnight.
	 */
	@Test
	void theLastSecondOfTheYearStillBelongsToTheSeason() {
		ZonedDateTime aSecondBeforeMidnight =
				ZonedDateTime.of(2027, 12, 31, 23, 59, 59, 0, SeasonClock.ZONE);

		assertThat(aSecondBeforeMidnight.isBefore(SeasonClock.racesEnd(2027)))
				.as("a race finishing in the last second of the year fell outside the season")
				.isTrue();
	}

	/**
	 * THE ZONE IS THE LEAGUE'S, WHATEVER THE SERVER'S IS.
	 *
	 * <p>This is what the whole class exists for. Sixteen o'clock in Belgrade is
	 * fifteen in UTC in winter, so a season that froze "at 16:00" on a UTC server
	 * would freeze an hour early - and an hour early, on the one day of the year when
	 * everything is being reported at once, is not a rounding error.
	 */
	@Test
	void theZoneIsTheLeaguesWhateverTheServersIs() {
		ZonedDateTime freeze = SeasonClock.tablesFreeze(2027);

		assertThat(freeze.withZoneSameInstant(UTC).getHour())
				.as("sixteen in Belgrade is no longer fifteen in UTC, so the case measures nothing")
				.isEqualTo(15);

		/* A moment that is 16:00 by the clock in UTC is 17:00 in Belgrade, so the season
		   is already frozen - and a version that read the hour off the server would say
		   it was exactly then. */
		ZonedDateTime sixteenInUtc = ZonedDateTime.of(2028, 1, 1, 16, 0, 0, 0, UTC);

		assertThat(SeasonClock.isFrozen(2027, sixteenInUtc)).isTrue();
		assertThat(SeasonClock.isFrozen(2027, ZonedDateTime.of(2028, 1, 1, 14, 59, 0, 0, UTC)))
				.as("the season froze an hour early, which is what a server in UTC would do")
				.isFalse();
	}

	/** Frozen from the moment itself, and not a second before. */
	@Test
	void theSeasonIsFrozenFromThatMomentAndNotASecondBefore() {
		assertThat(SeasonClock.isFrozen(2027, SeasonClock.tablesFreeze(2027))).isTrue();
		assertThat(SeasonClock.isFrozen(2027, SeasonClock.tablesFreeze(2027).minusSeconds(1))).isFalse();
		assertThat(SeasonClock.isFrozen(2027, SeasonClock.tablesFreeze(2027).plusYears(5))).isTrue();
	}

	/**
	 * THE CHOICE OF CATEGORY SHUTS ON 1 JANUARY OF ITS OWN SEASON, TEN HOURS BEFORE THAT
	 * SEASON'S PREDECESSOR FREEZES.
	 *
	 * <p>Two seasons rather than one, and that is what makes the {@code - 1} measurable:
	 * asked about 2027 the answer is a moment in January 2027, and asked about 2028 it is a
	 * moment in January 2028. A version that dropped the derivation would answer a year late
	 * for both and this case would not be able to tell.
	 */
	@Test
	void theCategoryForASeasonIsChosenUntilTenOClockOnItsFirstMorning() {
		ZonedDateTime tenOnNewYear2027 = ZonedDateTime.of(2027, 1, 1, 10, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime tenOnNewYear2028 = ZonedDateTime.of(2028, 1, 1, 10, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.categoryMayBeChosenFor(2027, tenOnNewYear2027.minusSeconds(1)))
				.as("a member choosing in the last second before the deadline was refused")
				.isTrue();
		assertThat(SeasonClock.categoryMayBeChosenFor(2027, tenOnNewYear2027))
				.as("the deadline itself is still open, so the choice never shuts")
				.isFalse();

		assertThat(SeasonClock.categoryMayBeChosenFor(2028, tenOnNewYear2028.minusSeconds(1))).isTrue();
		assertThat(SeasonClock.categoryMayBeChosenFor(2028, tenOnNewYear2028)).isFalse();

		/* AND ONE INSTANT THAT TELLS THE TWO SEASONS APART, which is the ordinary state of
		   the portal for nine months of every year: the season being run can no longer be
		   chosen and the one after it can. A single season in this case would not be able to
		   say that, and it is the reason two are named. */
		ZonedDateTime midwayThrough2027 = ZonedDateTime.of(2027, 6, 1, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.categoryMayBeChosenFor(2027, midwayThrough2027))
				.as("a member was still changing the category of a season he is already running")
				.isFalse();
		assertThat(SeasonClock.categoryMayBeChosenFor(2028, midwayThrough2027))
				.as("the choice for next season was shut in the middle of this one")
				.isTrue();
	}

	/**
	 * THE SIX HOURS BETWEEN THE MEMBER'S DEADLINE AND THE FREEZE, WHICH IS THE CASE THE
	 * DECISION WAS WRITTEN FOR.
	 *
	 * <p>Owner, 26.09.2026: „Od 10 do 16 superadmin odobrava samo sta jos treba da se odobri
	 * i ima 6h za to." So in that stretch the member may no longer choose although the season
	 * has not frozen, and the two answers are opposite on the same instant. A version that
	 * asked {@link SeasonClock#tablesFreeze} instead would say the choice is still open
	 * through all six hours - which is exactly the reading the brief for this increment took,
	 * so it is measured rather than trusted.
	 */
	@Test
	void betweenTheMembersDeadlineAndTheFreezeTheChoiceIsShutAndTheSeasonIsNot() {
		ZonedDateTime noonOnNewYear = ZonedDateTime.of(2028, 1, 1, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.categoryMayBeChosenFor(2028, noonOnNewYear))
				.as("the member could still choose the category of the season that has just begun, "
						+ "two hours after his own deadline had passed")
				.isFalse();
		assertThat(SeasonClock.isFrozen(2027, noonOnNewYear))
				.as("the season that has just ended froze at the member's deadline instead of six "
						+ "hours later, so this case no longer stands between the two moments")
				.isFalse();
	}

	/**
	 * AND THE DEADLINE IS THE LEAGUE'S TEN O'CLOCK, WHEREVER THE MEMBER IS.
	 *
	 * <p>The Tokyo case is the one that matters, for the same reason the transfer window's
	 * does: ten in the morning in Belgrade is already the evening in Tokyo, so a member there
	 * reading his own clock would think he had until nightfall. Eight hours on the one morning
	 * of the year when every input arrives at once is not a rounding difference.
	 */
	@Test
	void theDeadlineForTheChoiceIsTheLeaguesHourWhereverTheMemberIs() {
		/* Ten in Belgrade is 09:00 UTC in winter. A caller who is at 09:30 by his own UTC
		   clock is half an hour past the deadline, and a version reading the hour off the
		   caller would let him in. */
		assertThat(SeasonClock.reportingEnds(2027).withZoneSameInstant(UTC).getHour())
				.as("ten in Belgrade is no longer nine in UTC, so this case measures nothing")
				.isEqualTo(9);

		assertThat(SeasonClock.categoryMayBeChosenFor(2028, ZonedDateTime.of(2028, 1, 1, 9, 30, 0, 0, UTC)))
				.as("a caller reading his own UTC clock was given half an hour he did not have")
				.isFalse();
		assertThat(SeasonClock.categoryMayBeChosenFor(2028, ZonedDateTime.of(2028, 1, 1, 8, 30, 0, 0, UTC)))
				.isTrue();

		/* And in Tokyo the same instant is 18:00, which is the direction that would let a
		   member in a day early rather than out an hour late. */
		assertThat(SeasonClock.categoryMayBeChosenFor(2028, ZonedDateTime.of(2028, 1, 1, 18, 30, 0, 0, TOKYO)))
				.as("a member in Tokyo was still choosing after the league's morning had gone")
				.isFalse();
	}

	/**
	 * The transfer window is 21 November to 31 December, read in the league's zone.
	 *
	 * <p><b>It moved from 15 October to 11 November on 27.10.2026</b> (PDL, „Novi godišnji ciklus od
	 * 11. novembra"): „Prijave ce pocinjati 11. novembra svake godine", and everything that opened on 15
	 * October moves with it. The year 2026 is the one exception and has its own case below. The day that
	 * changed sides, and the only one here a rule reading the old day cannot pass, is 15 October 2027.
	 *
	 * <p><b>It moved from 11 to 21 November on 10.11.2026</b> (PDL, „Ciklus od 21. novembra (10.11.2026)"),
	 * every year, with everything that opened on 11 November. The days that changed sides that time are 11 to
	 * 20 November 2027, and 11 November 2027 at midnight is asked on its own for that reason.
	 *
	 * <p><b>It opened on 1 October until 29.09.2026, and the owner moved it that day:</b>
	 * „Zelim da prvi period postane 15-31. oktobar, drugi 1-30. novembar a ostalo ostaje
	 * isto. S tim na umu zelim i da se prelazni rok i sve ostalo otvara 15.10. ubuduce, a ne
	 * 1.10." Asked whether only the opening day moves, he answered „Tacno": the window still
	 * shuts at the end of 31 December, so it is FOURTEEN DAYS SHORTER and not shifted.
	 *
	 * <p><b>THE ASSERTION THAT CARRIES THIS CASE IS THE ONE ABOUT 15 OCTOBER, and it is the
	 * only one that does.</b> This method read {@code month >= 10} for as long as the window
	 * began with the month, so a day in October was the whole of the question. Every other
	 * assertion here passes under that old shape as well: 15 October is in month 10, 31
	 * December is in month 12, 1 January is in month 1. Only a day that is IN October and
	 * OUTSIDE the window tells the two apart, and 1 October is the day the owner moved.
	 *
	 * <p>The Tokyo case is the one that matters for the zone: the last hours of 14 October in
	 * Belgrade are already 15 October in Tokyo, and a member there must not be able to found
	 * a team before the window opens for everybody else.
	 */
	@Test
	void theTransferWindowIsFromTheTwentyFirstOfNovemberToDecemberInTheLeaguesZone() {
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 20, 23, 59, 0, 0, SeasonClock.ZONE)))
				.as("the window opened before the twenty-first")
				.isFalse();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 21, 0, 0, 0, 0, SeasonClock.ZONE)))
				.isTrue();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 12, 31, 23, 59, 0, 0, SeasonClock.ZONE)))
				.isTrue();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2028, 1, 1, 0, 0, 0, 0, SeasonClock.ZONE)))
				.as("the window stayed open into January")
				.isFalse();

		/* THE DAY THAT CHANGED SIDES, and the one assertion here a rule reading the month
		   alone cannot pass. It is asked in the middle of the day rather than at midnight so
		   that it is nowhere near either boundary: the answer is about the DAY. */
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 10, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the window opened on the fifteenth of October, which is the rule the owner"
						+ " moved on 27.10.2026")
				.isFalse();

		/* AND THE DAYS THAT CHANGED SIDES ON 10.11.2026: the window opened on 11 November until
		   then, and from 11 to 20 November 2027 it is shut (owner, „Ciklus od 21. novembra"). */
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 11, 0, 0, 0, 0, SeasonClock.ZONE)))
				.as("the window opened on the eleventh of November, which is the rule the owner"
						+ " moved on 10.11.2026")
				.isFalse();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.isFalse();

		/* Eleven at night on 14 October in Belgrade is six in the morning of the fifteenth in
		   Tokyo. This is the shape that catches a version reading the day off the caller's
		   zone rather than the league's. */
		ZonedDateTime theEveOfTheWindowHere = ZonedDateTime.of(2027, 11, 20, 23, 0, 0, 0, SeasonClock.ZONE);

		assertThat(theEveOfTheWindowHere.withZoneSameInstant(TOKYO).getDayOfMonth())
				.as("it is no longer already the twenty-first in Tokyo, so the case measures nothing")
				.isEqualTo(21);
		assertThat(SeasonClock.transferWindowOpen(theEveOfTheWindowHere.withZoneSameInstant(TOKYO)))
				.as("somebody in Tokyo could found a team before the window opened for anybody else")
				.isFalse();
	}

	/**
	 * THE AMOUNT ONE REFERRAL BRINGS IS SET UNTIL 11 NOVEMBER AND SETTLED FROM IT.
	 *
	 * <p>Owner, 16.08.2026 (PDL P16): „administrator podesava <b>do 1.10. u 00 po CET</b> za
	 * predstojecu godinu", and „posle 1. oktobra u 00:00 CET iznos za tu godinu stoji".
	 * <b>That quotation is left exactly as he said it and the day in it is no longer the
	 * day</b>: on 29.09.2026 he moved the renewal window to 15 October, and the rule he
	 * stated was never about a date of its own - it is „until renewals open", which is why
	 * this delegates instead of spelling a day. The sentence moved with the window without
	 * anybody editing it, and that is the whole reason it delegates.
	 *
	 * <p><b>AND THE PERIOD GREW, WHICH IS THE OPPOSITE OF WHAT IT LOOKS LIKE.</b> This is the
	 * COMPLEMENT of the window, so a window that opens fourteen days later leaves fourteen
	 * days MORE in which the amount may still be set: 1 January to 30 September became 1
	 * January to 14 October. Written down because the axis is easy to state backwards, and
	 * stating it backwards would put the assertions the wrong way round while every one of
	 * them still passed.
	 *
	 * <p><b>Both sides of the boundary, and the boundary is the instant and not the day.</b>
	 * A rule written as „not in October" would pass the first two assertions and fail the
	 * third, and one written as „before the fourth quarter" would pass everything except the
	 * new year.
	 *
	 * <p><b>And it is asked in a zone that is not the league's, like every case in this
	 * file.</b> Midnight on 21 November in Tokyo is four in the afternoon of the twentieth in
	 * Belgrade, where the amount may still be set - so a version reading the day off the
	 * caller's clock would settle the amount for somebody in Tokyo seven hours early.
	 */
	@Test
	void theReferralAmountIsSetUntilTheTwentyFirstOfNovemberAndSettledFromIt() {
		assertThat(SeasonClock.referralMayBeSet(ZonedDateTime.of(2027, 11, 20, 23, 59, 0, 0, SeasonClock.ZONE)))
				.as("the amount was already settled before renewals opened")
				.isTrue();
		assertThat(SeasonClock.referralMayBeSet(ZonedDateTime.of(2027, 11, 21, 0, 0, 0, 0, SeasonClock.ZONE)))
				.as("the amount could still be set at the instant the renewal window opened")
				.isFalse();
		assertThat(SeasonClock.referralMayBeSet(ZonedDateTime.of(2027, 12, 31, 23, 59, 0, 0, SeasonClock.ZONE)))
				.isFalse();
		assertThat(SeasonClock.referralMayBeSet(ZonedDateTime.of(2028, 1, 1, 0, 0, 0, 0, SeasonClock.ZONE)))
				.as("the amount stayed settled into January, where the next season's is set")
				.isTrue();

		/* THE WEEKS THE PERIOD GAINED, and the one assertion here that a rule reading
		   the month alone cannot pass. */
		assertThat(SeasonClock.referralMayBeSet(ZonedDateTime.of(2027, 10, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the amount was settled on the fifteenth of October, almost a month before"
						+ " renewals open")
				.isTrue();

		ZonedDateTime theEveOfTheWindowHere = ZonedDateTime.of(2027, 11, 20, 17, 0, 0, 0, SeasonClock.ZONE);

		assertThat(theEveOfTheWindowHere.withZoneSameInstant(TOKYO).getDayOfMonth())
				.as("it is no longer already the twenty-first in Tokyo, so the case measures nothing")
				.isEqualTo(21);
		assertThat(SeasonClock.referralMayBeSet(theEveOfTheWindowHere.withZoneSameInstant(TOKYO)))
				.as("somebody in Tokyo was told the amount was settled while it was still"
						+ " the tenth for everybody else")
				.isTrue();
	}

	/**
	 * THE FIRST YEAR OPENS ON ITS OWN DAY, 15 OCTOBER 2026, AND NO LATER YEAR DOES (owner, 27.10.2026).
	 *
	 * <p>„hocu da ove godine ljudi i dalje mogu da se prijavljuju i pre 11.11. po uslovima koji ce
	 * vaziti 11.11." In 2026 the window is open from {@link SeasonClock#FIRST_SALE}, the season on sale
	 * is 2027, the referral amount is settled from the same day, and the price list is read as if it
	 * were the day the cycle opens. In 2027 the same fortnight is shut and the season on sale is the
	 * running one. Each is asked on both sides of both edges: the eve of the first sale, the day itself,
	 * the eve of 21 November, and 21 November, so a rule that stopped the exception a day early or let
	 * it run into 2027 is red on a named day.
	 *
	 * <p><b>The mutation that proves it is a replacement:</b> let the exception hold for every year from
	 * 2026 on and the cases for 2027 fail; drop it and the cases for 2026 fail.
	 */
	@Test
	void theFirstSaleOf2026OpensTheWindowEarlierAndIsNotRepeated() {
		ZonedDateTime theEve = ZonedDateTime.of(2026, 10, 14, 23, 59, 0, 0, SeasonClock.ZONE);
		ZonedDateTime theFirstDay = ZonedDateTime.of(2026, 10, 15, 0, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime theEveOfTheCycle = ZonedDateTime.of(2026, 11, 20, 12, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime theCycle = ZonedDateTime.of(2026, 11, 21, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.transferWindowOpen(theEve)).isFalse();
		assertThat(SeasonClock.transferWindowOpen(theFirstDay)).isTrue();
		assertThat(SeasonClock.transferWindowOpen(theEveOfTheCycle))
				.as("the window closed again before the cycle opened").isTrue();
		assertThat(SeasonClock.transferWindowOpen(theCycle)).isTrue();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2026, 12, 31, 23, 59, 0, 0, SeasonClock.ZONE)))
				.isTrue();

		assertThat(SeasonClock.referralMayBeSet(theEve)).isTrue();
		assertThat(SeasonClock.referralMayBeSet(theFirstDay)).isFalse();

		assertThat(SeasonClock.seasonBeingPaidFor(theEveOfTheCycle)).isEqualTo(2027);

		ZonedDateTime sameDayIn2027 = ZonedDateTime.of(2027, 10, 15, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.transferWindowOpen(sameDayIn2027))
				.as("the exception of the first year was repeated in 2027").isFalse();
		assertThat(SeasonClock.referralMayBeSet(sameDayIn2027)).isTrue();
		assertThat(SeasonClock.seasonBeingPaidFor(sameDayIn2027)).isEqualTo(2027);
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 20, 23, 59, 0, 0, SeasonClock.ZONE)))
				.isFalse();
		assertThat(SeasonClock.transferWindowOpen(ZonedDateTime.of(2027, 11, 21, 0, 0, 0, 0, SeasonClock.ZONE)))
				.isTrue();
	}

	/**
	 * THE PRICE LIST IS READ ON THE DAY THE CYCLE OPENS ON DURING THE FIRST SALE, and on its own day
	 * otherwise: the price of 1 November 2026 is the early one (35 EUR), the price of 1 November 2027 is the
	 * running season's.
	 */
	@Test
	void duringTheFirstSaleThePriceListIsReadOnTheDayTheCycleOpens() {
		MonthDay theCycleOpens = MonthDay.of(11, 21);

		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 10, 14))).isEqualTo(MonthDay.of(10, 14));
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 10, 15))).isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 1))).isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 10))).isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 11))).isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 20)))
				.as("the eve of 21 November 2026 was read as itself, so it paid the running season's price")
				.isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 21))).isEqualTo(theCycleOpens);
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2026, 11, 25))).isEqualTo(MonthDay.of(11, 25));
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2027, 11, 1)))
				.as("the first sale was repeated in 2027").isEqualTo(MonthDay.of(11, 1));
		assertThat(SeasonClock.dayThePriceListIsReadOn(LocalDate.of(2027, 10, 15))).isEqualTo(MonthDay.of(10, 15));
	}

	/**
	 * Which season somebody is paying for, which is next year inside the window and
	 * this year outside it.
	 *
	 * <p>Owner, 31.07.2026: "ko 25. oktobra plati narednu sezonu, istog dana je
	 * vidljiv u pregledu clanova". What he paid for is 2028 while everybody else is
	 * still running 2027. (The 25th is of the month the window opened in at the time; it
	 * opens on 21 November since 10.11.2026, so the case stands on 25 November.)
	 */
	@Test
	void insideTheWindowSomebodyPaysForNextYearAndOutsideItForThisOne() {
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 11, 25, 12, 0, 0, 0, SeasonClock.ZONE))).isEqualTo(2028);
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 9, 30, 12, 0, 0, 0, SeasonClock.ZONE))).isEqualTo(2027);
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE))).isEqualTo(2027);

		/* THE BOUNDARY THE OWNER MOVED ON 29.09.2026, on both sides and on the day that
		   changed sides with it. This is the largest consequence of that decision: until the
		   fourteenth a payment buys the season that is RUNNING, and from the fifteenth it
		   buys the NEXT one. No screen decides it; they all read this.

		   THE YEAR IS 2027 AND NOT 2026 ON PURPOSE, and a case written in 2026 would measure
		   nothing at all: `Math.max(calendar, FIRST_SEASON)` answers 2027 on BOTH sides of
		   the boundary through the whole of 2026, so the right answer and the wrong one are
		   the same number and the assertion is satisfied by the clamp rather than by the
		   window. */
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 11, 20, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("on the eve of the window a member was sold the season that has not begun")
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 11, 21, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("on the day the window opens a member was still sold the running season")
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 10, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the fifteenth of October still sold next season, which is the month-only rule"
						+ " the owner moved on 29.09.2026")
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 11, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the fifteenth of November sold next season, which is the rule the owner moved on 10.11.2026")
				.isEqualTo(2027);

		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2027, 11, 20, 23, 0, 0, 0, SeasonClock.ZONE).withZoneSameInstant(TOKYO)))
				.as("a member in Tokyo was sold next season while it was still the tenth here")
				.isEqualTo(2027);
	}

	/**
	 * And the YEAR is the league's too, not the caller's.
	 *
	 * <p>Its own case because the one above measures the zone only through the MONTH,
	 * and a round on 11.09.2026 measured what that misses: a version reading the month
	 * off the league but the year off the caller passed every case in this file. The
	 * two answers can only differ where the year differs between the zones, so the
	 * moment has to be New Year's Eve and nothing else.
	 *
	 * <p>Half past eleven on 31 December in Belgrade is already half past seven on 1
	 * January in Tokyo. The league is inside the window and in 2027, so the answer is
	 * 2028; read off Tokyo it would be 2028 plus one, and somebody would be sold a
	 * season that is two years out.
	 */
	@Test
	void andTheYearIsTheLeaguesTooWhereverTheCallerIs() {
		ZonedDateTime newYearsEveHere = ZonedDateTime.of(2027, 12, 31, 23, 30, 0, 0, SeasonClock.ZONE);

		assertThat(newYearsEveHere.withZoneSameInstant(TOKYO).getYear())
				.as("it is not already next year in Tokyo, so this case measures nothing")
				.isEqualTo(2028);

		assertThat(SeasonClock.seasonBeingPaidFor(newYearsEveHere.withZoneSameInstant(TOKYO)))
				.as("a member in Tokyo was sold a season two years out because the year came from his clock")
				.isEqualTo(2028);
	}

	/**
	 * NOTHING BEFORE THE FIRST SEASON IS EVER OFFERED, whatever the calendar says.
	 *
	 * <p>PDL P8 names this case in as many words: "Sezona u ponudi ne moze biti pre
	 * prve. Kalendarski odgovor kroz leto 2026. je 2026, a sezone 2026. nema (P2), pa
	 * je odgovor 2027." A round on 11.09.2026 measured it live rather than in theory:
	 * asked about that same day, the answer was 2026, a season nothing on the portal
	 * has - no table, no standing, no price row.
	 *
	 * <p>Both sides of the clamp are here. Below the first season the answer is the
	 * first season; at and above it the calendar decides, so a version that simply
	 * always answered {@link SeasonClock#FIRST_SEASON} fails on the second half.
	 */
	@Test
	void aSeasonBeforeTheFirstOneIsNeverOffered() {
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2026, 7, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("a member was sold season 2026, which the portal has no table for")
				.isEqualTo(SeasonClock.FIRST_SEASON);

		/* January 2026, which is outside the window: the calendar answer is 2026 by the
		   other branch as well, so both branches are held down. */
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2026, 1, 5, 12, 0, 0, 0, SeasonClock.ZONE)))
				.isEqualTo(SeasonClock.FIRST_SEASON);

		/* October 2026 IS inside the window, and there the calendar already answers 2027
		   on its own. The clamp must not be what makes this one right, or the case above
		   would be the only thing measuring it. */
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2026, 10, 25, 12, 0, 0, 0, SeasonClock.ZONE)))
				.isEqualTo(2027);

		/* And the clamp does not flatten everything that comes after it. */
		assertThat(SeasonClock.seasonBeingPaidFor(
				ZonedDateTime.of(2031, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("every season answered as the first one, which is the other way to be wrong")
				.isEqualTo(2031);
	}

	/**
	 * A CHANGE OF SIDE AGREED TODAY TAKES EFFECT NEXT YEAR, ON EVERY DAY OF THIS ONE.
	 *
	 * <p>PDL P13, 07.09.2026: „Poziv poslat 31.12.2026 i prihvacen 02.01.2027 pravi par za
	 * 2028, ne za 2027, jer 2027 tada vec tece." Both of the owner's own two days are here
	 * and they are a day apart across a New Year, which is the one place the two readings
	 * of „the deadline" part company.
	 *
	 * <p><b>And the month in the middle is what tells this apart from
	 * {@link SeasonClock#seasonBeingPaidFor}.</b> Inside the transfer window the two agree,
	 * so a fixture built only of October days cannot see the difference at all; in March
	 * they differ by a whole season, and that is the month the case below asks about.
	 */
	@Test
	void aChangeAgreedTodayTakesEffectInTheSeasonThatHasNotBegun() {
		assertThat(SeasonClock.transfersTakeEffect(
				ZonedDateTime.of(2026, 12, 31, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("a pair confirmed on 31 December did not hold for the season that follows")
				.isEqualTo(2027);

		assertThat(SeasonClock.transfersTakeEffect(
				ZonedDateTime.of(2027, 1, 2, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("a pair confirmed two days later was made for a season already being run")
				.isEqualTo(2028);

		ZonedDateTime march = ZonedDateTime.of(2027, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.transfersTakeEffect(march))
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonBeingPaidFor(march))
				.as("what is on sale in March and what a change agreed in March takes effect in"
						+ " are the same number, so either answer would do and this case measures"
						+ " neither")
				.isEqualTo(2027);
	}

	/**
	 * AND IT IS NEVER A SEASON THE LEAGUE DOES NOT HAVE, which is a measured fault rather
	 * than tidiness.
	 *
	 * <p>Without the clamp a clock set to 2025 wrote a membership starting in 2026 (review,
	 * 06.09.2026). On this side the answer would reach {@code racing_pair_season_not_before
	 * _the_league} and come back as a server fault.
	 *
	 * <p>Both sides of the clamp, so a version that always answered {@link
	 * SeasonClock#FIRST_SEASON} fails on the second half.
	 */
	@Test
	void aChangeIsNeverAgreedIntoASeasonBeforeTheFirst() {
		assertThat(SeasonClock.transfersTakeEffect(
				ZonedDateTime.of(2025, 7, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("a change was written into season 2026, which the league does not have")
				.isEqualTo(SeasonClock.FIRST_SEASON);

		assertThat(SeasonClock.transfersTakeEffect(
				ZonedDateTime.of(2031, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("every change answered as the first season, which is the other way to be wrong")
				.isEqualTo(2032);
	}

	/**
	 * AND THE YEAR IS THE LEAGUE'S, WHEREVER THE CALLER IS.
	 *
	 * <p>The same hole {@link #andTheYearIsTheLeaguesTooWhereverTheCallerIs} measures one
	 * method along, and it is worth its own case here because this answer is built out of
	 * the year and nothing else: read off the caller there is no month left to be right
	 * about. Half past eleven on 31 December in Belgrade is already half past seven on 1
	 * January in Tokyo, so a pair confirmed from Tokyo would be written for 2029.
	 */
	@Test
	void andTheYearAChangeIsAgreedInIsTheLeaguesToo() {
		ZonedDateTime newYearsEveHere = ZonedDateTime.of(2027, 12, 31, 23, 30, 0, 0, SeasonClock.ZONE);

		assertThat(newYearsEveHere.withZoneSameInstant(TOKYO).getYear())
				.as("it is not already next year in Tokyo, so this case measures nothing")
				.isEqualTo(2028);

		assertThat(SeasonClock.transfersTakeEffect(newYearsEveHere.withZoneSameInstant(TOKYO)))
				.as("a pair confirmed from Tokyo was written for a season two years out")
				.isEqualTo(2028);
	}

	/**
	 * THE SEASON BEING RUN IS THE ONE A CHANGE AGREED NOW IS THE END OF, WHICH IS ONE LESS.
	 *
	 * <p>It is the number {@code team_membership.season_to} takes when somebody leaves his
	 * team - V11 calls that column „the last season he is in it" - and it is the other end of
	 * {@link SeasonClock#transfersTakeEffect}, which is the first season he is out of. The
	 * owner's decision of 24.09.2026 is what needs both ends: leaving happens inside the
	 * transfer window and bites on 1 January, so one call says when he goes and the other
	 * says what he was still part of.
	 *
	 * <p><b>Inside the window and outside it, because that is where a version reading
	 * {@link SeasonClock#seasonBeingPaidFor} would be right by accident.</b> In October the
	 * two differ by a season - what is on sale is next year while the season being run is
	 * this one - and in March they are the same number, so a case that only asked in March
	 * would measure neither.
	 */
	@Test
	void theSeasonBeingRunIsTheOneAChangeAgreedNowIsTheEndOf() {
		/* The thirtieth of November and not the third: the window opens on 21 November since
		   10.11.2026, so a day earlier in the month is OUTSIDE it, and there the two answers below are
		   the same number - which is exactly the accident this case exists to rule out. */
		ZonedDateTime october = ZonedDateTime.of(2027, 11, 30, 11, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.seasonBeingRun(october))
				.as("a member leaving in October was written out of the season that is being run")
				.isEqualTo(2027);

		assertThat(SeasonClock.seasonBeingPaidFor(october))
				.as("what is on sale in October is the season being run, so either answer would"
						+ " do and this case would measure neither")
				.isEqualTo(2028);

		ZonedDateTime march = ZonedDateTime.of(2027, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.seasonBeingRun(march))
				.as("outside the window the season being run is still this year")
				.isEqualTo(2027);
	}

	/**
	 * AND IT READS THE LEAGUE'S ZONE, AND NAMES A YEAR THAT IS NOT A SEASON RATHER THAN
	 * CLAMPING IT AWAY.
	 *
	 * <p>The zone half is the same hole every other case here measures: the last hours of 31
	 * December in Belgrade are already next year in Tokyo, and a membership ended off the
	 * caller's clock would say he stayed a season longer than he did.
	 *
	 * <p>The other half is the boundary written into {@link SeasonClock#seasonBeingRun}
	 * itself. Through 2026 the answer is 2026, which is no season at all (PDL P2), and that
	 * is deliberate: clamped to {@link SeasonClock#FIRST_SEASON} it would say the season
	 * being run in October 2026 is 2027, and a membership ended with that number is a member
	 * who was in his team for a season that had not started. The callers guard it, and the
	 * case is here so that a clamp added later fails rather than passes quietly.
	 */
	@Test
	void theSeasonBeingRunIsTheLeaguesYearAndIsNotClampedToTheFirstSeason() {
		ZonedDateTime newYearsEveHere =
				ZonedDateTime.of(2027, 12, 31, 23, 30, 0, 0, SeasonClock.ZONE);

		assertThat(newYearsEveHere.withZoneSameInstant(TOKYO).getYear())
				.as("it is not already next year in Tokyo, so this case measures nothing")
				.isEqualTo(2028);

		assertThat(SeasonClock.seasonBeingRun(newYearsEveHere.withZoneSameInstant(TOKYO)))
				.as("a membership ended from Tokyo was written for a season the member never ran")
				.isEqualTo(2027);

		assertThat(SeasonClock.seasonBeingRun(
				ZonedDateTime.of(2026, 10, 3, 11, 0, 0, 0, SeasonClock.ZONE)))
				.as("the season being run through 2026 was clamped to the first season there is,"
						+ " which would end a membership in a season that has not started")
				.isEqualTo(2026);
	}

	/**
	 * A BAND IS NEVER WORKED OUT FOR A SEASON THE LEAGUE DOES NOT HAVE, whatever the calendar
	 * says.
	 *
	 * <p>The league begins in 2027 (PDL P2) and through 2026 the plain calendar year names a
	 * season that does not exist, so a band worked out for it is a band for nothing. This is the
	 * floor of {@link SeasonClock#seasonTheBandIsWorkedOutFor} at home, beside the case that asks
	 * the route ({@code CompetitorApiTest.theBandIsNeverWorkedOutForASeasonTheLeagueDoesNotHave}):
	 * a fact with one home is guarded where it lives (ADL A31, point 4), and the route's case
	 * would go on passing while this function was changed under a caller the route does not have.
	 *
	 * <p><b>Both sides of the floor.</b> Below it the answer is the first season, and from it on
	 * the calendar decides, so a version with no floor fails on the first half and a version that
	 * answered {@link SeasonClock#FIRST_SEASON} for every moment fails on the second. The moments
	 * stand in the middle of a year and in the league's own zone, so that neither the zone nor a
	 * New Year is what the answer turns on: the next case is about those.
	 */
	@Test
	void aBandIsNeverWorkedOutForASeasonBeforeTheFirstOne() {
		ZonedDateTime autumn2026 = ZonedDateTime.of(2026, 9, 21, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(autumn2026.getYear())
				.as("the league's first season moved, so this moment no longer stands before it and"
						+ " the case measures nothing")
				.isLessThan(SeasonClock.FIRST_SEASON);

		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(autumn2026))
				.as("the band was worked out for the calendar year 2026, a season the league does"
						+ " not have, instead of for its first")
				.isEqualTo(SeasonClock.FIRST_SEASON);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2026, 1, 5, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the first days of 2026 were answered as 2026")
				.isEqualTo(SeasonClock.FIRST_SEASON);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2025, 7, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("a clock set to 2025 was answered with a season before the league")
				.isEqualTo(SeasonClock.FIRST_SEASON);

		/* AND THE FLOOR DOES NOT FLATTEN WHAT COMES AFTER IT. Neither answer below is the
		   first season, so a version that always answered it satisfies neither, and there are
		   two seasons rather than one so that no single year is a lucky one. */
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2028, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("every moment was answered as the first season, which is the other way to be wrong")
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2031, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the answer stopped following the calendar once it was past the first season")
				.isEqualTo(2031);
	}

	/**
	 * THE SEASON OF A BAND TURNS AT MIDNIGHT IN THE LEAGUE'S ZONE, WHEREVER THE MOMENT IS READ
	 * FROM.
	 *
	 * <p>A band moves once, on 1 January (PDL P7), so the one thing the zone can do to this
	 * answer is move that turn to another hour or another day. It is measured on the night the
	 * turn happens, because on any other day of the year every zone reads the same year and the
	 * mistake is invisible.
	 *
	 * <p><b>Both directions, because they are two different mistakes.</b> A server kept in UTC,
	 * as containers are, is BEHIND Belgrade: half past eleven on 31 December there is already
	 * half past midnight on 1 January here, and a version reading the year in UTC is a season
	 * late. That is the clock bean's own shape, and the instant is the one
	 * {@code CompetitorApiTest} and {@code ResultApiTest} stand on. A caller in Tokyo is AHEAD
	 * of it: half past eleven on 31 December here is already half past seven on 1 January
	 * there, and a version reading the year off the moment it was handed is a season early.
	 *
	 * <p><b>Neither answer is the first season</b>, so the floor cannot be what satisfies them.
	 * The second pair is the turn itself, to the nanosecond, in the league's own zone: the last
	 * instant of a season and the first of the next.
	 */
	@Test
	void theSeasonOfABandTurnsAtMidnightInTheLeaguesZoneWhereverTheMomentIsReadFrom() {
		ZonedDateTime newYearsNightInUtc = ZonedDateTime.of(2027, 12, 31, 23, 30, 0, 0, UTC);

		assertThat(newYearsNightInUtc.getYear())
				.as("the moment already reads as 2028 in UTC, so a version reading UTC is not a"
						+ " season late here and the case measures nothing")
				.isEqualTo(2027);
		assertThat(newYearsNightInUtc.withZoneSameInstant(SeasonClock.ZONE).getYear())
				.as("the league is not yet in 2028 at this moment, so the case measures nothing")
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(newYearsNightInUtc))
				.as("a server kept in UTC worked the band out for the season that had already ended"
						+ " in Belgrade")
				.isEqualTo(2028);

		ZonedDateTime theEveInTokyo = ZonedDateTime.of(2028, 12, 31, 23, 30, 0, 0, SeasonClock.ZONE)
				.withZoneSameInstant(TOKYO);

		assertThat(theEveInTokyo.getYear())
				.as("it is not already the next year in Tokyo, so the case measures nothing")
				.isEqualTo(2029);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(theEveInTokyo))
				.as("a caller in Tokyo was given the next season for a night that is still the last"
						+ " one of this season in Belgrade")
				.isEqualTo(2028);

		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2028, 12, 31, 23, 59, 59, 999_999_999, SeasonClock.ZONE)))
				.as("the season turned before midnight in Belgrade")
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2029, 1, 1, 0, 0, 0, 0, SeasonClock.ZONE)))
				.as("the season had not turned at midnight in Belgrade")
				.isEqualTo(2029);
	}

	/**
	 * AND IT DOES NOT MOVE WHEN THE NEXT SEASON GOES ON SALE, which is {@link
	 * SeasonClock#seasonBeingPaidFor}'s answer and not this one's.
	 *
	 * <p>From 21 November the transfer window is open and a payment buys NEXT year; the band is
	 * not that question, it moves once, on 1 January (PDL P7). The two functions agree for nine
	 * months of the year and part company for the last two and a half, so a case standing on any
	 * other day would pass whichever of them the band used - exactly how that swap survived 1540
	 * cases of {@code ResultApiTest} until 13.09.2026. The floor asks {@link SeasonClock} itself
	 * rather than remembering when the window opens.
	 *
	 * <p><b>It is asked on 1 January as well, the day the band does move</b>, where the two
	 * functions agree again: a version that never moved the band at all would pass both days
	 * in the autumn and is told apart from this one only there.
	 */
	@Test
	void theSeasonTheBandIsWorkedOutForDoesNotMoveWhenTheNextOneGoesOnSale() {
		ZonedDateTime midOctober = ZonedDateTime.of(2027, 11, 25, 12, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime theLastNoonOfTheYear = ZonedDateTime.of(2027, 12, 31, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.seasonBeingPaidFor(midOctober))
				.as("the season being paid for is not the next one at this moment, so the band and"
						+ " the sale cannot be told apart and the case measures nothing")
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonBeingPaidFor(theLastNoonOfTheYear)).isEqualTo(2028);

		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(midOctober))
				.as("the band moved forward a season in the autumn, without a single birthday,"
						+ " because the NEXT season went on sale")
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(theLastNoonOfTheYear))
				.as("the band moved forward a season before the New Year")
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonTheBandIsWorkedOutFor(
				ZonedDateTime.of(2028, 1, 1, 12, 0, 0, 0, SeasonClock.ZONE)))
				.as("the band did not move on 1 January, the one day it does")
				.isEqualTo(2028);
	}

	/**
	 * THE BAND OF A RESULT IS WORKED OUT FOR THE SEASON ITS DAY IS IN, and never for one before the
	 * league's first.
	 *
	 * <p>Owner, 10.10.2026 (PDL P23), chosen between offered outcomes (against my recommendation,
	 * and kept with it once the cost was measured to be the exact year of birth): the band beside
	 * an old result is the one its member had in the season of that result. The season of a result
	 * is the calendar year of its day, so the answer turns between 31 December and 1 January, and
	 * on nothing else: a day has no zone, which is why this case, unlike the ones above, stands on
	 * days and not on moments.
	 *
	 * <p><b>Both sides of the floor and both sides of the turn</b>, because they are four
	 * different mistakes: a version with no floor answers the year of the history, a version that
	 * always answered the first season is told apart by the seasons after it, and a turn on the
	 * wrong day fails the pair of days that stand either side of it. The days before the league are
	 * years apart, so that no single year is a lucky one. The floor is the one {@link
	 * SeasonClock#seasonTheBandIsWorkedOutFor} stands on and this asks that method, so there is
	 * one floor and not two: dropping it fails the case above for the list and this one for the
	 * result.
	 */
	@Test
	void theBandOfAResultIsWorkedOutForTheSeasonItsDayIsInAndNeverForOneBeforeTheFirst() {
		assertThat(LocalDate.of(2026, 12, 31).getYear())
				.as("the league's first season moved, so 2026 is no longer before it and the case measures"
						+ " nothing")
				.isLessThan(SeasonClock.FIRST_SEASON);

		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2026, 12, 31)))
				.as("the last day before the league was answered with the season it is in, which the"
						+ " league does not have")
				.isEqualTo(SeasonClock.FIRST_SEASON);
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2025, 6, 1)))
				.as("a result of 2025 was answered with the year it was run in, a season the league does"
						+ " not have")
				.isEqualTo(SeasonClock.FIRST_SEASON);
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2014, 6, 1)))
				.as("a result of the oldest history was answered with the year it was run in")
				.isEqualTo(SeasonClock.FIRST_SEASON);

		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2027, 1, 1)))
				.as("the first day of the first season was not answered with that season")
				.isEqualTo(SeasonClock.FIRST_SEASON);
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2027, 12, 31)))
				.as("the last day of 2027 was answered with the next season")
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2028, 1, 1)))
				.as("the first day of 2028 was answered with the season that had just ended")
				.isEqualTo(2028);

		/* AND THE FLOOR DOES NOT FLATTEN WHAT COMES AFTER IT. Neither answer below is the first
		   season, so a version that always answered it satisfies neither. */
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2029, 7, 1)))
				.as("every day was answered as the first season, which is the other way to be wrong")
				.isEqualTo(2029);
		assertThat(SeasonClock.seasonTheBandOfAResultIsWorkedOutFor(LocalDate.of(2031, 3, 15)))
				.as("the answer stopped following the day once it was past the first season")
				.isEqualTo(2031);
	}

	/**
	 * A LEAGUE IS MADE FOR THE YEAR THAT IS RUNNING OR THE ONE AFTER IT, AND FOR NO OTHER
	 * (PDL P15a, owner 22.09.2026).
	 *
	 * <p>Both sides of the pair and both sides of the boundary, because a rule written as
	 * „not in the past" passes one half and a rule written as „this year only" passes the
	 * other.
	 */
	@Test
	void aLeagueIsMadeForThisSeasonOrTheNextAndForNoOther() {
		ZonedDateTime inSeason = ZonedDateTime.of(2028, 3, 15, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, inSeason)).isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2029, inSeason)).isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, inSeason))
				.as("a league was made for a season that has already run, which the owner put a"
						+ " price on rather than left open")
				.isFalse();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2030, inSeason))
				.as("a league was prepared two years ahead, which is the very thing the owner was"
						+ " shown as the cost and took")
				.isFalse();
	}

	/**
	 * AND NEVER BEFORE THE FIRST SEASON THERE IS, which is the same clamp
	 * {@link SeasonClock#seasonBeingPaidFor} carries and for the owner's same sentence of
	 * 31.07.2026, „Nigde na portalu nema sezone pre 2027".
	 *
	 * <p><b>The floor is on EACH of the two answers, so through 2026 the pair is 2027 alone</b>
	 * (owner, 23.11.2026, PDL „Tri brze izmene administracije": „Zato 23.11.2026 izbor nudi samo
	 * 2027, a od 1.1.2027. nudi 2027 i 2028"). ~~The clamp is on the RUNNING year and the next is
	 * counted off the result, so in 2026 the pair is 2027 and 2028.~~ Both halves are asserted, on
	 * both sides of the first New Year of the league: a clamp on the running year alone lets 2028 in
	 * on the evening of 31 December 2026, and a floor that never lets the pair widen keeps 2028 out
	 * on the morning of 1 January 2027.
	 */
	@Test
	void theSeasonsALeagueMayBeMadeForAreNeverBeforeTheFirstThereIs() {
		ZonedDateTime beforeTheLeague = ZonedDateTime.of(2026, 9, 24, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.aLeagueMayBeMadeFor(2026, beforeTheLeague))
				.as("a league was offered a season the schema refuses outright")
				.isFalse();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(SeasonClock.FIRST_SEASON, beforeTheLeague))
				.isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, beforeTheLeague))
				.as("the floor was put on the running year alone, so 2028 was offered in 2026, which the"
						+ " owner's choice of 23.11.2026 refuses")
				.isFalse();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2029, beforeTheLeague)).isFalse();

		ZonedDateTime theLastEveningOf2026 = ZonedDateTime.of(2026, 12, 31, 23, 30, 0, 0, SeasonClock.ZONE);
		ZonedDateTime theFirstMorningOf2027 = ZonedDateTime.of(2027, 1, 1, 0, 30, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, theLastEveningOf2026)).isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, theLastEveningOf2026))
				.as("2028 was offered before 1 January 2027").isFalse();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, theFirstMorningOf2027)).isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, theFirstMorningOf2027))
				.as("from 1 January 2027 the pair is 2027 and 2028, and 2028 was still refused").isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2029, theFirstMorningOf2027)).isFalse();
	}

	/**
	 * THE RUNNING YEAR OF A LEAGUE IS THE BAND'S YEAR, READ IN THE LEAGUE'S OWN ZONE WHATEVER ZONE THE
	 * MOMENT ARRIVES IN (PENDING, review of PR 509, finding 1 and the unguarded zone beside it).
	 *
	 * <p>{@link SeasonClock#aLeagueMayBeMadeFor} asks {@link SeasonClock#seasonTheBandIsWorkedOutFor}
	 * for the running year instead of working it out, and what holds it to asking is a pair of moments
	 * either side of the New Year IN BELGRADE, each named in three zones that are not Belgrade:
	 *
	 * <ul>
	 * <li>{@code 2027-12-31T23:30Z} is the first half hour of 2028 here, and still 2027 in UTC and in
	 * New York. A copy that read the zone the moment arrived in would let a league be made for 2027
	 * (already run) and refuse 2029 (the next one);
	 * <li>{@code 2027-12-31T20:00Z} is still the evening of 2027 here, and already 2028 in Tokyo. A copy
	 * that read Tokyo would let a league be made for 2029, two years ahead.
	 * </ul>
	 *
	 * <p>Before this case two such copies, one in UTC and one in Tokyo, passed every other case of this
	 * file, because every case of {@code aLeagueMayBeMadeFor} named a moment in the middle of a year.
	 */
	@Test
	void theRunningYearOfALeagueIsTheBandsYearInTheLeaguesOwnZone() {
		Instant firstHalfHourOfTwentyTwentyEight = Instant.parse("2027-12-31T23:30:00Z");
		Instant lastEveningOfTwentyTwentySeven = Instant.parse("2027-12-31T20:00:00Z");

		for (ZoneId arrivesIn : new ZoneId[] {UTC, TOKYO, ZoneId.of("America/New_York"), SeasonClock.ZONE}) {
			ZonedDateTime newYear = firstHalfHourOfTwentyTwentyEight.atZone(arrivesIn);

			assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, newYear))
					.as("2028 had begun in Belgrade and a league was made for 2027, read in " + arrivesIn)
					.isFalse();
			assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, newYear)).as("read in " + arrivesIn).isTrue();
			assertThat(SeasonClock.aLeagueMayBeMadeFor(2029, newYear))
					.as("2028 had begun in Belgrade and the next season was refused, read in " + arrivesIn)
					.isTrue();
			assertThat(SeasonClock.aLeagueMayBeMadeFor(2030, newYear)).as("read in " + arrivesIn).isFalse();

			ZonedDateTime theEvening = lastEveningOfTwentyTwentySeven.atZone(arrivesIn);

			assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, theEvening)).as("read in " + arrivesIn).isTrue();
			assertThat(SeasonClock.aLeagueMayBeMadeFor(2028, theEvening)).as("read in " + arrivesIn).isTrue();
			assertThat(SeasonClock.aLeagueMayBeMadeFor(2029, theEvening))
					.as("2028 had not begun in Belgrade and a league was prepared two years ahead, read in "
							+ arrivesIn)
					.isFalse();
		}
	}

	/**
	 * AND A FROZEN SEASON IS NEVER ONE A LEAGUE MAY BE MADE FOR, which is why nothing in
	 * {@code LeagueWriteApi#add} asks about freezing.
	 *
	 * <p>Measured rather than reasoned, at the one instant where it could fail: a season
	 * freezes at 16:00 on 1 January of the year after it, and the year that is running has
	 * moved on sixteen hours earlier. Asked a second before the freeze as well, because that
	 * is the moment a clamp written the other way round would still be offering it.
	 */
	@Test
	void aSeasonThatHasFrozenIsNeverOneALeagueMayBeMadeFor() {
		ZonedDateTime theMoment = SeasonClock.tablesFreeze(2027);

		assertThat(SeasonClock.isFrozen(2027, theMoment)).isTrue();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, theMoment)).isFalse();
		assertThat(SeasonClock.aLeagueMayBeMadeFor(2027, theMoment.minusSeconds(1)))
				.as("a league could still be made for 2027 a second after the New Year, which is"
						+ " sixteen hours before its tables freeze")
				.isFalse();
	}

	/**
	 * A SEASON IS „CURRENT" FOR ENTERING A RESULT FROM ITS 1 JANUARY UNTIL ITS TABLES FREEZE (PDL P9,
	 * 18.10.2026, the owner's decision of the same day: „Sezona je „tekuća" za unos rezultata do svog
	 * zamrzavanja, 1.1. sledeće godine u 16:00, ne do ponoći"), and 2026 is never one.
	 *
	 * <p>Four clocks for the year 2027 and the floor under all of them: 2026 is not current although
	 * {@code seasonBeingRun} names it in the autumn of 2026, because 2026 is not a season. The edge
	 * that parts „until midnight" from „until the freeze" is the New Year: at its first second 2027
	 * is still current, and so is 2028 from the same second, for sixteen hours, until 2027 freezes.
	 */
	@Test
	void aSeasonIsCurrentFromItsFirstDayUntilItsTablesFreezeAndNeverBeforeTheFirstSeason() {
		ZonedDateTime inJune2027 = ZonedDateTime.of(2027, 6, 15, 12, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime inTheAutumnOf2027 = ZonedDateTime.of(2027, 11, 1, 12, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime inTheAutumnOf2026 = ZonedDateTime.of(2026, 10, 18, 12, 0, 0, 0, SeasonClock.ZONE);

		assertThat(SeasonClock.isTheSeasonBeingRun(2027, inJune2027)).isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, inTheAutumnOf2027))
				.as("after 15 October the season on sale is the next one, but the one being run is not")
				.isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, inTheAutumnOf2027))
				.as("2028 has not begun in the autumn of 2027, though it is on sale").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2026, inTheAutumnOf2026))
				.as("2026 is not a season, so a race of it is a race before the league").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, inTheAutumnOf2026))
				.as("2027 has not begun in the autumn of 2026").isFalse();

		ZonedDateTime newYear2028 = ZonedDateTime.of(2028, 1, 1, 0, 0, 0, 0, SeasonClock.ZONE);
		ZonedDateTime freeze2027 = SeasonClock.tablesFreeze(2027);

		assertThat(SeasonClock.isTheSeasonBeingRun(2027, newYear2028.minusSeconds(1))).isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, newYear2028.minusSeconds(1)))
				.as("the last second of 2027 is not yet a second of 2028").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, newYear2028))
				.as("2027 is still current at the first second of 2028: it freezes at 16:00 and not at midnight")
				.isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, newYear2028))
				.as("and 2028 is current from that same second: for sixteen hours both are").isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, freeze2027.minusSeconds(1))).isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, freeze2027.minusSeconds(1))).isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, freeze2027))
				.as("the second 2027 freezes it stops being current").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, freeze2027)).isTrue();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, ZonedDateTime.of(2029, 3, 1, 12, 0, 0, 0,
				SeasonClock.ZONE))).as("a season long frozen").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2028, newYear2028.minusSeconds(1)
				.withZoneSameInstant(TOKYO)))
				.as("read in the league's zone and not in the one the moment arrives in: in Tokyo it is"
						+ " already 2028, in Belgrade it is not").isFalse();
		assertThat(SeasonClock.isTheSeasonBeingRun(2027, freeze2027.minusSeconds(1)
				.withZoneSameInstant(TOKYO))).isTrue();
	}

	/**
	 * A FROZEN SEASON OF THE LEAGUE: the arithmetic of {@code isFrozen} from the first season on and
	 * never for a year that is not one. {@code isFrozen(2026, ...)} is true from 1 January 2027 at
	 * 16:00, and that must not turn a race of 2026 into a frozen season of the league.
	 */
	@Test
	void aFrozenSeasonOfTheLeagueIsFrozenFromItsMomentAndNeverBeforeTheFirstSeason() {
		ZonedDateTime theMoment = SeasonClock.tablesFreeze(2027);

		assertThat(SeasonClock.isAFrozenSeasonOfTheLeague(2027, theMoment)).isTrue();
		assertThat(SeasonClock.isAFrozenSeasonOfTheLeague(2027, theMoment.minusSeconds(1)))
				.as("the freeze is at 16:00 and not at the New Year").isFalse();
		assertThat(SeasonClock.isAFrozenSeasonOfTheLeague(2028, theMoment)).isFalse();
		assertThat(SeasonClock.isFrozen(2026, SeasonClock.tablesFreeze(2026)))
				.as("the arithmetic alone would call 2026 frozen").isTrue();
		assertThat(SeasonClock.isAFrozenSeasonOfTheLeague(2026, SeasonClock.tablesFreeze(2026)))
				.as("there is no season 2026, so it cannot be a frozen one").isFalse();
	}

	/**
	 * THE SEASONS A MEMBER MAY SEND A RUN OF: THE YEAR HE IS IN, AND UNTIL TEN ON NEW YEAR'S MORNING THE
	 * YEAR JUST ENDED AS WELL, IN THE LEAGUE'S HOUR.
	 *
	 * <p>PDL P9, owner, 19.10.2026: „Tih 10 sati sluzi samo da onaj ko je recimo poceo trku minut pre
	 * ponoci ima vremena da unese rezultat pre zamrzavanja sezone." <b>The pair is written in UTC</b>, so
	 * the instant that is ten in Belgrade is nine on the clock the case reads, and an answer that read
	 * the hour off the instant's own zone moves the edge by one hour, measured in both directions.
	 */
	@Test
	void aRunOfTheYearJustEndedMayBeSentUntilTenOnNewYearsMorningInTheLeaguesHour() {
		ZonedDateTime oneSecondBeforeTen = ZonedDateTime.of(2028, 1, 1, 8, 59, 59, 0, UTC);
		ZonedDateTime ten = ZonedDateTime.of(2028, 1, 1, 9, 0, 0, 0, UTC);

		assertThat(SeasonClock.seasonsOpenForAReport(oneSecondBeforeTen))
				.as("at 09:59:59 in Belgrade the run of New Year's Eve could not be sent")
				.containsExactly(2027, 2028);
		assertThat(SeasonClock.seasonsOpenForAReport(ten))
				.as("at ten in Belgrade the year just ended was still open")
				.containsExactly(2028);
		assertThat(SeasonClock.aRunMayBeSentFor(2027, oneSecondBeforeTen)).isTrue();
		assertThat(SeasonClock.aRunMayBeSentFor(2027, ten)).isFalse();

		/* MIDNIGHT IN BELGRADE IS ELEVEN IN UTC, so the first second of the new year there is still the
		   old year on a clock in UTC: the year he is in is the league's year, and both are open. */
		ZonedDateTime midnightInBelgrade = ZonedDateTime.of(2027, 12, 31, 23, 0, 0, 0, UTC);

		assertThat(SeasonClock.seasonsOpenForAReport(midnightInBelgrade)).containsExactly(2027, 2028);
		assertThat(SeasonClock.seasonsOpenForAReport(midnightInBelgrade.minusSeconds(1)))
				.as("before midnight in Belgrade only the year he is in is open")
				.containsExactly(2027);

		/* And the middle of a year, which is the ordinary state for 364 days: one season, and the
		   following one is not open before it begins. */
		ZonedDateTime midsummer = ZonedDateTime.of(2028, 7, 1, 12, 0, 0, 0, TOKYO);

		assertThat(SeasonClock.seasonsOpenForAReport(midsummer)).containsExactly(2028);
		assertThat(SeasonClock.aRunMayBeSentFor(2029, midsummer)).isFalse();
		assertThat(SeasonClock.aRunMayBeSentFor(2027, midsummer)).isFalse();
	}

	/**
	 * AND NOTHING BEFORE THE FIRST SEASON, EVER: before 1 January 2027 no season is open at all, and on
	 * its first morning the year before it is not open either.
	 *
	 * <p>PDL P9, owner, 19.10.2026: „NIŠTA! NE POSTOJI LIGA PRE 2027 GODINE I REZULTATI SE ŠALJU PO
	 * DOGOVORENOM CSV TEMPLATE ZA IMPORT!”
	 */
	@Test
	void noSeasonBeforeTheFirstIsEverOpenForARun() {
		assertThat(SeasonClock.seasonsOpenForAReport(ZonedDateTime.of(2026, 10, 19, 12, 0, 0, 0, UTC)))
				.as("a run of 2026 could be sent, and there is no league before 2027")
				.isEmpty();
		assertThat(SeasonClock.seasonsOpenForAReport(ZonedDateTime.of(2027, 1, 1, 8, 0, 0, 0, UTC)))
				.as("on the first morning of the league the year before it was open as the year just ended")
				.containsExactly(2027);
	}

	/**
	 * A TESTER MAY SEND A RUN OF 2026, AND OF NO OTHER YEAR BEFORE THE LEAGUE, UNTIL MIDNIGHT OF NEW
	 * YEAR'S EVE IN THE LEAGUE'S HOUR; EVERYBODY ELSE IS ANSWERED EXACTLY AS BEFORE.
	 *
	 * <p>PDL P9, owner, 21.11.2026: „Izuzetak za testiranje: članovi sa spiska testera u podešavanjima
	 * servera (sada samo 000002, Marko Jovičić) smeju da prijavljuju rezultate trka iz 2026, do 1.1.2027,
	 * kada se izuzetak sam gasi; za sve ostale ova odluka stoji kako jeste." The edge is written in UTC,
	 * so midnight in Belgrade is eleven on the clock and an edge read in the instant's own zone moves by
	 * an hour.
	 */
	@Test
	void aTesterMaySendARunOf2026UntilMidnightOfNewYearsEveInTheLeaguesHour() {
		ZonedDateTime autumn = ZonedDateTime.of(2026, 11, 21, 17, 0, 0, 0, UTC);
		ZonedDateTime lastSecond = ZonedDateTime.of(2026, 12, 31, 22, 59, 59, 0, UTC);
		ZonedDateTime midnightInBelgrade = ZonedDateTime.of(2026, 12, 31, 23, 0, 0, 0, UTC);

		assertThat(SeasonClock.seasonsOpenForAReport(autumn, true)).containsExactly(2026);
		assertThat(SeasonClock.seasonsOpenForAReport(autumn, false))
				.as("somebody who is not a tester was offered a season before the league").isEmpty();
		assertThat(SeasonClock.seasonsOpenForAReport(lastSecond, true))
				.as("at 23:59:59 in Belgrade the tester could no longer send a run of 2026")
				.containsExactly(2026);
		/* And the member who is not a tester at the same second, which is the answer the screen hides the
		   form by until midnight (PDL P9, owner, 24.11.2026, „Sakrij i formu članovima"). */
		assertThat(SeasonClock.seasonsOpenForAReport(lastSecond, false))
				.as("at 23:59:59 in Belgrade a member who is not a tester was offered a season")
				.isEmpty();
		assertThat(SeasonClock.seasonsOpenForAReport(midnightInBelgrade, true))
				.as("at midnight in Belgrade the exception had not gone out by itself")
				.containsExactly(2027);
		assertThat(SeasonClock.seasonsOpenForAReport(midnightInBelgrade, false)).containsExactly(2027);
		assertThat(SeasonClock.aRunMayBeSentFor(2026, autumn, true)).isTrue();
		assertThat(SeasonClock.aRunMayBeSentFor(2026, autumn, false)).isFalse();
		assertThat(SeasonClock.aRunMayBeSentFor(2025, autumn, true))
				.as("the exception opened a year before 2026").isFalse();
		assertThat(SeasonClock.aRunMayBeSentFor(2026, midnightInBelgrade, true)).isFalse();
	}

	/** A moment in the league's own zone, read back in UTC so that a rule reading the zone it is handed is caught. */
	private static ZonedDateTime belgrade(int year, int month, int day, int hour, int minute, int second, int nano) {
		return ZonedDateTime.of(year, month, day, hour, minute, second, nano, SeasonClock.ZONE).withZoneSameInstant(UTC);
	}

	/**
	 * THE SEASONS A ROW MAKES A MEMBER ACTIVE IN, ACROSS A WHOLE YEAR: the running season alone outside the window,
	 * the next one with it from 21 November, the season just ended with the new one from midnight to 16:00 on
	 * 1 January, and the new one alone from 16:00:00.
	 *
	 * <p>Every boundary is asked on both of its sides, a nanosecond apart where the boundary is an instant, and the
	 * two moments that must NOT move the answer, midnight and 10:00 on 1 January, are asked on both of theirs too
	 * (PDL, 06.11.2026: „ostaje aktivan 1. januara do 16:00 [...] U 16:00:00 postaje neaktivan").
	 */
	@Test
	void theSeasonsThatMakeAMemberActiveMoveAt21NovemberAndAt16OnNewYearsDayAndNowhereElse() {
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2027, 6, 15, 12, 0, 0, 0)))
				.as("in June only the season being run makes him active")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2027));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2027, 11, 20, 23, 59, 59, 999_999_999)))
				.as("the last instant of 20 November, before the window opens")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2027));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2027, 11, 21, 0, 0, 0, 0)))
				.as("21 November, the window open: the next season makes him active as well")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2027, 12, 31, 23, 59, 59, 999_999_999)))
				.as("the last instant of the year")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2028, 1, 1, 0, 0, 0, 0)))
				.as("midnight on 1 January does not take the season just ended away")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2028, 1, 1, 9, 59, 59, 999_999_999)))
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2028, 1, 1, 10, 0, 0, 0)))
				.as("10:00 on 1 January ends the reports and not the membership")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2028, 1, 1, 15, 59, 59, 999_999_999)))
				.as("the last instant before the tables freeze")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2028));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2028, 1, 1, 16, 0, 0, 0)))
				.as("16:00:00 on 1 January: the season just ended no longer makes him active")
				.isEqualTo(new SeasonClock.ActiveSeasons(2028, 2028));
	}

	/**
	 * BEFORE THE LEAGUE HAS A SEASON, ONLY THE FIRST ONE COUNTS, from its first sale on 15 October 2026 and before it
	 * (PDL P2: there is no season 2026, so nothing makes anybody active for it).
	 */
	@Test
	void beforeTheFirstSeasonOnlyTheFirstSeasonMakesAMemberActive() {
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2026, 10, 14, 12, 0, 0, 0)))
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2027));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2026, 11, 6, 12, 0, 0, 0)))
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2027));
		assertThat(SeasonClock.seasonsAMemberIsActiveIn(belgrade(2027, 1, 1, 12, 0, 0, 0)))
				.as("1 January 2027 before 16:00: there is no season 2026 to stay active in")
				.isEqualTo(new SeasonClock.ActiveSeasons(2027, 2027));
	}

	/**
	 * THE LEAGUE OF THE NEXT SEASON IS PUBLIC FROM 21 NOVEMBER AT MIDNIGHT IN BELGRADE, and a season up to the one on
	 * sale always is (PDL, „Liga za narednu godinu se ne prikazuje javnosti pre 15. oktobra tekuće godine.", moved to
	 * 21.11 on 10.11.2026).
	 *
	 * <p>Each instant is named in UTC, so a rule that read the day in UTC instead of Belgrade answers the eve with the
	 * day (20.11 23:30 UTC is 21.11 00:30 in Belgrade) and the day with the eve. The league's own season and the
	 * clock's year are two different numbers in most lines, so a rule that asked the clock's year in place of the
	 * league's season answers some line wrong.
	 */
	@Test
	void theLeagueOfTheNextSeasonIsPublicFromTheTwentyFirstOfNovemberInBelgrade() {
		ZonedDateTime inMarch = ZonedDateTime.of(2027, 3, 15, 11, 0, 0, 0, UTC);
		ZonedDateTime theLastSecondOfTheEve = Instant.parse("2027-11-20T22:59:59Z").atZone(UTC);
		ZonedDateTime midnightInBelgrade = Instant.parse("2027-11-20T23:00:00Z").atZone(UTC);
		ZonedDateTime stillThe20thInUtc = Instant.parse("2027-11-20T23:30:00Z").atZone(UTC);

		assertThat(SeasonClock.aLeagueIsPublic(2027, inMarch)).as("the league of the running season").isTrue();
		assertThat(SeasonClock.aLeagueIsPublic(2028, inMarch)).as("the league of the next season, in March").isFalse();
		assertThat(SeasonClock.aLeagueIsPublic(2029, inMarch)).as("a league two seasons ahead").isFalse();

		assertThat(SeasonClock.aLeagueIsPublic(2028, theLastSecondOfTheEve))
				.as("23:59:59 on 20 November in Belgrade").isFalse();
		assertThat(SeasonClock.aLeagueIsPublic(2028, midnightInBelgrade))
				.as("00:00 on 21 November in Belgrade").isTrue();
		assertThat(SeasonClock.aLeagueIsPublic(2028, stillThe20thInUtc))
				.as("21 November in Belgrade while it is still the 20th in UTC").isTrue();
		assertThat(SeasonClock.aLeagueIsPublic(2029, midnightInBelgrade))
				.as("a league two seasons ahead on the day the next one opens").isFalse();
		assertThat(SeasonClock.aLeagueIsPublic(2027, midnightInBelgrade))
				.as("the league of the running season after the next one opened").isTrue();

		ZonedDateTime afterTheFreeze = ZonedDateTime.of(2028, 3, 15, 11, 0, 0, 0, UTC);

		assertThat(SeasonClock.aLeagueIsPublic(2027, afterTheFreeze)).as("a frozen season's league").isTrue();
		assertThat(SeasonClock.aLeagueIsPublic(2028, afterTheFreeze)).isTrue();
		assertThat(SeasonClock.aLeagueIsPublic(2029, afterTheFreeze)).isFalse();
	}

	/**
	 * THROUGH 2026 THE LEAGUE OF 2027 IS PUBLIC, before the first sale and after it: there is no season before 2027 for
	 * it to be „the next" of (PDL P2), which is the floor of {@code seasonBeingPaidFor} and the first sale, derived and
	 * said so on the method. The league of 2028 is not, on any day of 2026.
	 */
	@Test
	void throughTwentyTwentySixTheLeagueOfTheFirstSeasonIsPublic() {
		for (ZonedDateTime day : new ZonedDateTime[] {ZonedDateTime.of(2026, 9, 30, 12, 0, 0, 0, SeasonClock.ZONE),
				ZonedDateTime.of(2026, 10, 15, 0, 0, 0, 0, SeasonClock.ZONE),
				ZonedDateTime.of(2026, 11, 21, 0, 0, 0, 0, SeasonClock.ZONE),
				ZonedDateTime.of(2026, 12, 31, 23, 59, 59, 0, SeasonClock.ZONE)}) {
			assertThat(SeasonClock.aLeagueIsPublic(2027, day)).as("the league of 2027 on %s", day).isTrue();
			assertThat(SeasonClock.aLeagueIsPublic(2028, day)).as("the league of 2028 on %s", day).isFalse();
		}
	}

	// ----- PDL P13, 22.12.2026: from 1 January to 31 March a member with no team may enter a team -----

	/**
	 * THE STRETCH STARTS WHERE THE WINDOW ENDS AND ENDS ON 31 MARCH, IN BELGRADE.
	 *
	 * <p>The last minute of 31 December is the window, the first of 1 January is the stretch, so
	 * entering never shuts at the New Year. The last evening of 31 March is in, and half past midnight
	 * on 1 April in Belgrade, which is still 31 March in UTC, is out: read off the machine the answer
	 * would be the opposite.
	 */
	@Test
	void aTeamMayBeEnteredFromTheWindowToTheThirtyFirstOfMarchInTheLeaguesZone() {
		ZonedDateTime lastMinuteOfDecember = Instant.parse("2027-12-31T22:59:00Z").atZone(ZoneId.of("UTC"));
		ZonedDateTime firstMinuteOfJanuary = Instant.parse("2027-12-31T23:00:00Z").atZone(ZoneId.of("UTC"));
		ZonedDateTime lastEveningOfMarch = Instant.parse("2028-03-31T21:30:00Z").atZone(ZoneId.of("UTC"));
		ZonedDateTime firstNightOfApril = Instant.parse("2028-03-31T22:30:00Z").atZone(ZoneId.of("UTC"));

		assertThat(SeasonClock.aTeamMayBeEnteredAloneDuringTheSeason(lastMinuteOfDecember)).isFalse();
		assertThat(SeasonClock.aTeamMayBeEntered(lastMinuteOfDecember)).as("the window").isTrue();
		assertThat(SeasonClock.aTeamMayBeEnteredAloneDuringTheSeason(firstMinuteOfJanuary)).isTrue();
		assertThat(SeasonClock.aTeamMayBeEntered(firstMinuteOfJanuary)).isTrue();
		assertThat(SeasonClock.aTeamMayBeEntered(lastEveningOfMarch)).isTrue();
		assertThat(SeasonClock.aTeamMayBeEntered(firstNightOfApril)).isFalse();
		assertThat(SeasonClock.aTeamMayBeEntered(belgrade(2028, 6, 15, 12, 0, 0, 0))).as("June").isFalse();
		assertThat(SeasonClock.aTeamMayBeEntered(belgrade(2028, 11, 20, 23, 59, 0, 0)))
				.as("the eve of the window").isFalse();
	}

	/** The last day of the stretch is the last day an activation ranks, one day and not two. */
	@Test
	void theLastDayOfTheStretchIsTheLastDayAnActivationRanks() {
		LocalDate last = SeasonClock.lastDayAnActivationRanks(2029);

		assertThat(SeasonClock.aTeamMayBeEntered(last.atTime(23, 59).atZone(SeasonClock.ZONE))).isTrue();
		assertThat(SeasonClock.aTeamMayBeEntered(last.plusDays(1).atStartOfDay(SeasonClock.ZONE))).isFalse();
	}

	/** January to March of 2026 is no season's stretch: there is no season 2026 (PDL P2). */
	@Test
	void theStretchIsNeverOfAYearBeforeTheFirstSeason() {
		assertThat(SeasonClock.aTeamMayBeEntered(belgrade(2026, 2, 10, 12, 0, 0, 0))).isFalse();
		assertThat(SeasonClock.aTeamMayBeEntered(belgrade(2027, 2, 10, 12, 0, 0, 0))).isTrue();
	}

	/**
	 * THE SEASON ENTERED FOR: the next one in the window, the one being run from 1 January to 31 March
	 * („Ako uđe, upisuju se bodovi do tada novom timu u toj godini”), and on other days the number the
	 * portal always named. Half past midnight on 1 January in Belgrade is still 2027 in UTC.
	 */
	@Test
	void theSeasonEnteredForIsTheOneBeingRunOnlyFromJanuaryToMarch() {
		assertThat(SeasonClock.seasonATeamIsEnteredFor(belgrade(2027, 12, 10, 12, 0, 0, 0))).isEqualTo(2028);
		assertThat(SeasonClock.seasonATeamIsEnteredFor(Instant.parse("2027-12-31T23:30:00Z").atZone(ZoneId.of("UTC"))))
				.isEqualTo(2028);
		assertThat(SeasonClock.seasonATeamIsEnteredFor(belgrade(2028, 2, 10, 12, 0, 0, 0))).isEqualTo(2028);
		assertThat(SeasonClock.seasonATeamIsEnteredFor(belgrade(2028, 3, 31, 23, 0, 0, 0))).isEqualTo(2028);
		assertThat(SeasonClock.seasonATeamIsEnteredFor(belgrade(2028, 4, 1, 0, 30, 0, 0))).isEqualTo(2029);
	}

	/**
	 * A PROPOSED TEAM IS OF THE SEASON A TEAM WAS ENTERED FOR WHEN IT WAS SENT, whenever it is approved
	 * (owner, 22.12.2026, PDL P13, (e)), and never of a season whose tables have frozen. Half past eleven at
	 * night on 31 March in Belgrade and half past midnight on 1 April are the same day in UTC and one season
	 * apart here.
	 */
	@Test
	void aProposedTeamIsOfTheSeasonItWasSentForAndNeverOfAFrozenOne() {
		ZonedDateTime inMarch = belgrade(2027, 3, 30, 12, 0, 0, 0);
		ZonedDateTime inTheWindow = belgrade(2027, 12, 30, 12, 0, 0, 0);

		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, inMarch)).isEqualTo(2027);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, belgrade(2027, 4, 2, 12, 0, 0, 0))).isEqualTo(2027);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, belgrade(2027, 11, 30, 12, 0, 0, 0))).isEqualTo(2027);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(
				Instant.parse("2027-03-31T21:30:00Z").atZone(ZoneId.of("UTC")), belgrade(2027, 4, 2, 12, 0, 0, 0)))
				.isEqualTo(2027);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(
				Instant.parse("2027-03-31T22:30:00Z").atZone(ZoneId.of("UTC")), belgrade(2027, 4, 2, 12, 0, 0, 0)))
				.as("1 April in Belgrade, still 31 March in UTC")
				.isEqualTo(2028);

		assertThat(SeasonClock.seasonAProposedTeamIsOf(inTheWindow, belgrade(2027, 12, 31, 12, 0, 0, 0))).isEqualTo(2028);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inTheWindow, belgrade(2028, 1, 5, 12, 0, 0, 0))).isEqualTo(2028);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inTheWindow, belgrade(2028, 4, 2, 12, 0, 0, 0))).isEqualTo(2028);

		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, belgrade(2028, 1, 1, 15, 59, 0, 0)))
				.as("the tables of 2027 have not frozen yet").isEqualTo(2027);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, belgrade(2028, 1, 1, 16, 0, 0, 0)))
				.as("and at 16:00 they have").isEqualTo(2028);
		assertThat(SeasonClock.seasonAProposedTeamIsOf(inMarch, belgrade(2029, 6, 1, 12, 0, 0, 0)))
				.as("two seasons over").isEqualTo(2029);
	}
}
