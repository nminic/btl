package com.btl.portal.domain.passport;

import com.btl.portal.domain.passport.PassportPage.Figure;
import com.btl.portal.domain.passport.PassportPage.Format;
import com.btl.portal.domain.passport.PassportPage.Member;
import com.btl.portal.domain.passport.PassportPage.Row;
import com.btl.portal.domain.passport.PassportPage.Stamp;
import com.btl.portal.domain.passport.WhichRacesAreStamped.Run;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT STANDS ON THE PASSPORT, WORD FOR WORD.
 *
 * <p>The runs come in no order: the first race is neither the first nor the longest of them, and the kilometres of
 * the longest are not those of the last.
 */
class PassportPageTest {

	private static final String PORTAL = "https://balkanskatrkackaliga.net";

	private static final Member NIKOLA = new Member("000001", "Nikola", "Minić", "M 40-54", "HTEC", "RS", "slika 1");

	private static final List<Run> THREE = List.of(
			run("AT", "Austrija", "Beč", "Vienna City Marathon", "2024-04-21", "marathon", "42.2"),
			run("RS", "Srbija", "Beograd", "Deset", "2010-05-08", "short", "10"),
			run("AT", "Austrija", "Beč", "Triatlon", "2025-06-01", "unscored", "5.53"));

	private static Run run(String code, String country, String town, String race, String day, String kind,
			String kilometres) {
		return new Run(code, country, town, town, race, LocalDate.parse(day), kind, new BigDecimal(kilometres));
	}

	private static PassportPage page(Member member, List<Run> runs, WhatAPassportSays says) {
		return PassportPage.of(member, runs, says, Format.FEED, PORTAL);
	}

	@Test
	void everythingOnItInSerbian() {
		PassportPage page = page(NIKOLA, THREE, WhatAPassportSays.SERBIAN);

		assertThat(page).isEqualTo(new PassportPage(Format.FEED, "BALKANSKA TRKAČKA LIGA", "TRKAČKI PASOŠ",
				"PEČATI SA TRKA", "2 države · 2 mesta", "Članski broj", "000001", "Nikola", "Minić", "NM",
				List.of(new Row("Kategorija", "M 40-54"), new Row("Prva trka", "8. 5. 2010."), new Row("Tim", "HTEC")),
				List.of(new Figure("3", "", "trke"), new Figure("57,7", "km", "ukupno"),
						new Figure("42,2", "km", "najduža trka")),
				List.of(new Stamp("AUSTRIJA", "Vienna City Marathon", "21. 4. 2024.", "marathon"),
						new Stamp("BEOGRAD", "Deset", "8. 5. 2010.", "short")),
				"Elektronska verzija", "https://balkanskatrkackaliga.net/sr/takmicar/000001",
				"balkanskatrkackaliga.net/sr/takmicar/000001", "RS", "slika 1"));
	}

	@Test
	void everythingOnItInEnglish() {
		PassportPage page = page(NIKOLA, THREE, WhatAPassportSays.ENGLISH);

		assertThat(page.title()).isEqualTo("RUNNING PASSPORT");
		assertThat(page.heading()).isEqualTo("RACE STAMPS");
		assertThat(page.visited()).isEqualTo("2 countries · 2 places");
		assertThat(page.rows()).containsExactly(new Row("Category", "M 40-54"), new Row("First race", "08/05/2010"),
				new Row("Team", "HTEC"));
		assertThat(page.figures()).containsExactly(new Figure("3", "", "races"), new Figure("57.7", "km", "in total"),
				new Figure("42.2", "km", "longest race"));
		assertThat(page.stamps().getFirst().day()).isEqualTo("21/04/2024");
		assertThat(page.link()).isEqualTo("https://balkanskatrkackaliga.net/en/takmicar/000001");
		assertThat(page.codeLabel()).isEqualTo("Digital version");
	}

	@Test
	void aMemberWithNoTeamAndNoCategoryHasNoLineForEither() {
		assertThat(page(new Member("000002", "Ana", "Anić", null, null, null, null), THREE, WhatAPassportSays.SERBIAN)
				.rows()).containsExactly(new Row("Prva trka", "8. 5. 2010."));
	}

	@Test
	void oneRaceIsGreetedAndCountedAsOne() {
		PassportPage page = page(NIKOLA, THREE.subList(1, 2), WhatAPassportSays.SERBIAN);

		assertThat(page.heading()).isEqualTo("PRVI PEČAT JE TU!");
		assertThat(page.visited()).isEqualTo("1 država · 1 mesto");
		assertThat(page.figures()).containsExactly(new Figure("1", "", "trka"), new Figure("10", "km", "ukupno"),
				new Figure("10", "km", "najduža trka"));
	}

	/** Under a hundred kilometres the tenth is written; from a hundred on it is rounded, half up. */
	@Test
	void theTogetherIsWrittenToTheTenthOnlyWhileItSaysSomething() {
		List<Run> runs = new ArrayList<>(THREE);

		runs.add(run("RS", "Srbija", "Niš", "Druga", "2026-01-01", "long", "42.2"));
		assertThat(page(NIKOLA, runs, WhatAPassportSays.SERBIAN).figures().get(1).number()).isEqualTo("99,9");

		runs.add(run("RS", "Srbija", "Niš", "Treća", "2026-01-01", "long", "0.57"));
		assertThat(page(NIKOLA, runs, WhatAPassportSays.SERBIAN).figures().get(1).number()).isEqualTo("101");
	}

	/** What somebody typed is drawn without what no letter is for; the name of a town in capitals of its own. */
	@Test
	void onlyWhatCanBeDrawnIsOnIt() {
		PassportPage page = page(new Member("000003", "Ana 🏃", "Anić", null, "Tim\u0007 🏅", "RS", null),
				List.of(run("RS", "Srbija", "Čačak", "Трка 🏆 мира", "2026-01-01", "short", "5")),
				WhatAPassportSays.SERBIAN);

		assertThat(page.firstName()).isEqualTo("Ana");
		assertThat(page.rows().getLast()).isEqualTo(new Row("Tim", "Tim"));
		assertThat(page.stamps()).containsExactly(new Stamp("ČAČAK", "Трка мира", "1. 1. 2026.", "short"));
	}

	/**
	 * THE DIGEST MOVES WITH EVERYTHING DRAWN. Each of these pages differs from the first in one thing, and none of them
	 * has the digest of another.
	 */
	@Test
	void theDigestIsOfEverythingThatIsDrawn() {
		PassportPage page = page(NIKOLA, THREE, WhatAPassportSays.SERBIAN);
		List<Run> another = new ArrayList<>(THREE);
		another.set(1, run("RS", "Srbija", "Beograd", "Jedanaest", "2010-05-08", "short", "10"));

		List<String> digests = List.of(page.digest(),
				PassportPage.of(NIKOLA, THREE, WhatAPassportSays.SERBIAN, Format.STORY, PORTAL).digest(),
				page(NIKOLA, THREE, WhatAPassportSays.ENGLISH).digest(),
				page(NIKOLA, another, WhatAPassportSays.SERBIAN).digest(),
				page(NIKOLA, THREE.subList(0, 2), WhatAPassportSays.SERBIAN).digest(),
				page(new Member("000001", "Nikola", "Minić", "M 40-54", "HTEC", "RS", "slika 2"), THREE,
						WhatAPassportSays.SERBIAN).digest(),
				page(new Member("000001", "Nikola", "Minić", "M 40-54", "HTEC", "RS", null), THREE,
						WhatAPassportSays.SERBIAN).digest(),
				page(new Member("000001", "Nikola", "Minić", "M 40-54", "HTEC", "ME", "slika 1"), THREE,
						WhatAPassportSays.SERBIAN).digest(),
				page(new Member("000001", "Nikola", "Minić", "M 40-54", null, "RS", "slika 1"), THREE,
						WhatAPassportSays.SERBIAN).digest(),
				page(new Member("000001", "NikolaM", "inić", "M 40-54", "HTEC", "RS", "slika 1"), THREE,
						WhatAPassportSays.SERBIAN).digest());

		assertThat(digests).doesNotHaveDuplicates().allMatch(one -> one.matches("[0-9a-f]+"));
		assertThat(page(NIKOLA, THREE, WhatAPassportSays.SERBIAN).digest()).isEqualTo(page.digest());
	}

	/** Two texts one after the other are not the same two texts broken elsewhere. */
	@Test
	void theDigestTellsWhereOneTextEndsAndTheNextBegins() {
		assertThat(page(new Member("000001", "AnaM", "M", null, null, null, null), THREE, WhatAPassportSays.SERBIAN)
				.digest()).isNotEqualTo(page(new Member("000001", "Ana", "MM", null, null, null, null), THREE,
						WhatAPassportSays.SERBIAN).digest());
		assertThat(page(new Member("000001", "Ana\nM", "M", null, null, null, null), THREE, WhatAPassportSays.SERBIAN)
				.firstName()).as("no text holds the end of a line").isEqualTo("Ana M");
	}
}
