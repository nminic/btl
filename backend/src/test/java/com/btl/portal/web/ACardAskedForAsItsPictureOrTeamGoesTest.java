package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.card.CompetitorCard;
import com.btl.portal.domain.card.WhatACardSays;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

import javax.sql.DataSource;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A CARD WHOSE MEMBER CHANGES WHILE IT IS PUT TOGETHER IS STILL A CARD. The card takes the member from the public answer
 * first and then counts his runs and looks up his picture and his team, each a statement of its own. The case holds the
 * view of the unscored races, which the count reads and the public answer does not, so the card stops between the two,
 * and what the public answer named goes in that instant. What is gone is left out of this one card, and the next one
 * names what stands.
 *
 * <p>Committed rows and a second transaction, so not {@code @Transactional}; everything the fixture writes is taken away
 * after each case.
 */
@SpringBootTest
@Import({TestcontainersConfiguration.class, CompetitorCardApiTest.TheClockTheseCasesUse.class})
class ACardAskedForAsItsPictureOrTeamGoesTest {

	private static final String HIS = "000761";

	private static final String TEAM = "Tim U Trenutku";

	@Autowired
	private CompetitorCards cards;

	@Autowired
	private JdbcClient db;

	@Autowired
	private DataSource pool;

	@BeforeEach
	void aMemberWithAPictureAndATeam() {
		db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date, place_id, first_season,"
						+ " referral_code, bio, profile_hidden, birthday_shown, father_name, address, shirt_size,"
						+ " health_statement_at, photo_id) values (?, 'Karta', 'Trenutka', 'M', date '1990-01-01',"
						+ " (select id from place where rank = 1), 2027, '0d1a00000000e1c1', '', false, 'none', 'Otac',"
						+ " 'Ulica 1', 'M', now(), ?)")
				.params(HIS, photo("a")).update();
		db.sql("insert into membership (competitor_id, season, basis, decided_by_name, decided_at) values ((select id from"
				+ " competitor where member_number = ?), 2028, 'feeExempt', 'Probni', now())").param(HIS).update();
		db.sql("insert into team (slug, name, bio, link, place_id, first_season) values ('tim-u-trenutku', ?, '', '',"
				+ " (select id from place where rank = 1), 2027)").param(TEAM).update();
		db.sql("insert into team_membership (competitor_id, team_id, season_from) values ((select id from competitor where"
				+ " member_number = ?), (select id from team where name = ?), 2027)").params(HIS, TEAM).update();
	}

	@AfterEach
	void andNothingOfItIsLeftBehind() {
		theTeamGoes(db);
		db.sql("delete from membership where competitor_id = (select id from competitor where member_number = ?)")
				.param(HIS).update();
		db.sql("delete from competitor where member_number = ?").param(HIS).update();
		db.sql("delete from photo where digest in (?, ?)").params("a".repeat(64), "b".repeat(64)).update();
	}

	private long photo(String digest) {
		return db.sql("insert into photo (digest, media_type, byte_size, crop_x, crop_y, crop_diameter) values (?,"
				+ " 'image/jpeg', 10, 0.25, 0.5, 0.8) returning id").param(digest.repeat(64)).query(Long.class).single();
	}

	private static void theTeamGoes(JdbcClient by) {
		by.sql("delete from team_membership where team_id = (select id from team where name = ?)").param(TEAM).update();
		by.sql("delete from team where name = ?").param(TEAM).update();
	}

	private CompetitorCard.Face hisCard() {
		return cards.faceShown(HIS, WhatACardSays.SERBIAN).orElseThrow();
	}

	/** The card put together while this change of him is confirmed, after the public answer named him as he was. */
	private CompetitorCard.Face asHeChanges(Consumer<JdbcClient> change) throws Exception {
		ExecutorService asking = Executors.newSingleThreadExecutor();

		try {
			Future<CompetitorCard.Face> asked;

			try (AHeldTransaction changing = new AHeldTransaction(pool)) {
				/* THE VIEW ALONE: `lock table` over a view takes the tables under it too, and those the public answer reads. */
				changing.db().sql("alter view unscored_race reset (security_barrier)").update();
				change.accept(changing.db());
				asked = asking.submit(this::hisCard);
				changing.untilBehind(1, List.of(asked));
				changing.commit();
			}

			assertThat(asked).as("the card, which was a 500").succeedsWithin(30, TimeUnit.SECONDS);

			return asked.get();
		} finally {
			asking.shutdownNow();
		}
	}

	@Test
	void aPictureReplacedInThatInstantLeavesTheInitialsAndTheNextCardCarriesTheNewOne() throws Exception {
		assertThat(hisCard().portrait()).contains("a".repeat(64));
		long next = photo("b");

		CompetitorCard.Face met = asHeChanges(by -> by.sql("update competitor set photo_id = ? where member_number = ?")
				.params(next, HIS).update());

		assertThat(met.portrait()).isNull();
		assertThat(met.initials()).isEqualTo("KT");
		assertThat(met.underName()).as("and nothing else of it is left out").endsWith(" · " + TEAM);
		assertThat(hisCard().portrait()).contains("b".repeat(64));
	}

	@Test
	void aTeamGoneInThatInstantIsNotNamedAndHisPictureStays() throws Exception {
		assertThat(hisCard().underName()).endsWith(" · " + TEAM);

		CompetitorCard.Face met = asHeChanges(ACardAskedForAsItsPictureOrTeamGoesTest::theTeamGoes);

		assertThat(met.underName()).isNotBlank().doesNotContain("·");
		assertThat(met.portrait()).contains("a".repeat(64));
	}
}
