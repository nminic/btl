package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.token.SecretToken;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.config.ScheduledTaskHolder;
import org.springframework.transaction.annotation.Transactional;

import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „NEPOTVRĐENA PRIJAVA SE NE BRIŠE SAMA. STOJI DOK JE ADMINISTRATOR NE OBRIŠE” (owner, 19.12.2026), and „Ni upis preko
 * pozivnice … se više ne briše sam” (the same day), carried out with phase 4 of the screen Takmičari (owner,
 * 21.12.2026, „Brisanje nepotvrđene prijave se gasi u fazi 4”).
 *
 * <p>Until 21.12.2026 an hourly job deleted them. What holds the decision now is a question about BEHAVIOUR, put to
 * what the server really schedules: every job there is, read off the scheduler the context built and not off a list of
 * classes, is named below with what it does to an account, and the one job that deletes accounts by itself is run over
 * an unconfirmed registration and an unspent invitation whose links ran out long ago. A job added tomorrow arrives in
 * the scheduler, fails the first case, and has to be named here with an answer to the same question.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Transactional
class AnUnconfirmedRegistrationStaysTest {

	@Autowired
	private JdbcClient db;

	@Autowired
	private ObjectProvider<ScheduledTaskHolder> schedulers;

	@Autowired
	private ProfilesPastTheirKeepingAreDeleted pastTheirKeeping;

	/**
	 * Every job the server runs without being asked, by its class, and none of them deletes an account whose address
	 * is not confirmed: the freeze of a season, the ducats at night, Facebook's reading of a card, the old pictures,
	 * the pictures folder, the maps of the courses ({@code CourseMapsAreDrawn}), the translations and the expiry of questions to a team on 1 April
	 * ({@link QuestionsToATeamExpire}, which deletes applications and invitations and never an account) and what the
	 * calendars were told of deleted events ({@link OldCancellationsAreForgotten}) touch no
	 * account, {@link GoogleCalendarsAreKept} deletes who set off for Google and did not come back and no account, {@link ErrorsOfTheServerAreCounted} deletes the errors it counted a month ago and no account, {@link PageTranslationAllowance} deletes what it counted thirty days ago and no account, and {@link ProfilesPastTheirKeepingAreDeleted} asks only of a confirmed one (measured below).
	 */
	@Test
	void everyJobTheServerRunsByItselfIsNamedAndNoneIsASweepOfUnconfirmedRegistrations() {
		Set<String> jobs = schedulers.stream()
				.flatMap(each -> each.getScheduledTasks().stream())
				.map(task -> task.getTask().getRunnable().toString())
				.map(name -> name.substring(0, name.lastIndexOf('.')))
				.map(name -> name.substring(name.lastIndexOf('.') + 1))
				.collect(Collectors.toSet());

		assertThat(jobs).containsExactlyInAnyOrder("ASeasonFreezes", "CourseMapsAreDrawn", "DucatsAreReconciledAtNight",
				"EmailChangeRequestsExpire", "ErrorsOfTheServerAreCounted", "FacebookIsAskedToReadAChangedCard", "GoogleCalendarsAreKept",
				"OldCancellationsAreForgotten",
				"OldPicturesAreCleaned", "PageTranslationAllowance", "ProfilesPastTheirKeepingAreDeleted",
				"QuestionsToATeamExpire", "TextsAreTranslated", "ThePicturesFolderIsSwept");
	}

	/**
	 * THE ONE JOB THAT DELETES ACCOUNTS LEAVES BOTH STANDING: a registration of two years ago that never confirmed,
	 * its link run out, with no number and no payment, and a member the administration entered whose invitation ran
	 * out. A confirmed never-member of the same age beside them is what the job does delete, so a job that deleted
	 * nothing at all is not what passes here.
	 */
	@Test
	void theJobThatDeletesAccountsLeavesAnUnconfirmedRegistrationAndAnUnspentInvitationStanding() {
		long registration = registered("nikad-potvrdio@primer.rs", null, false, true);
		long invited = registered("nikad-preuzeo@primer.rs", "009871", false, false);
		long confirmed = registered("potvrdio-pa-nestao@primer.rs", null, true, true);

		db.sql("insert into email_verification_token (account_id, token_hash, expires_at)"
						+ " values ((select id from account where competitor_id = ?), ?, now() - interval '700 days')")
				.params(registration, SecretToken.fresh().hash()).update();
		db.sql("insert into password_reset_token (account_id, token_hash, created_at, expires_at)"
						+ " values ((select id from account where competitor_id = ?), ?, now() - interval '710 days',"
						+ " now() - interval '700 days')")
				.params(invited, SecretToken.fresh().hash()).update();

		pastTheirKeeping.sweep();

		assertThat(stands(registration)).as("the registration that never confirmed").isTrue();
		assertThat(stands(invited)).as("the member whose invitation ran out").isTrue();
		assertThat(stands(confirmed)).as("a confirmed never-member past twelve months, which the job does delete")
				.isFalse();
	}

	private long registered(String email, String number, boolean confirmed, boolean password) {
		long competitor = db.sql("insert into competitor (member_number, first_name, last_name, gender, birth_date,"
						+ " place_id, first_season, referral_code, bio, profile_hidden, birthday_shown, father_name,"
						+ " address, shirt_size, health_statement_at)"
						+ " values (?, 'Stara', 'Prijava', 'F', date '1990-05-05', (select id from place where rank = 1),"
						+ " 2027, substr(md5(random()::text), 1, 16), '', false, 'none', 'Otac', 'Ulica 1', 'M',"
						+ " now() - interval '2 years') returning id")
				.param(number).query(Long.class).single();

		db.sql("insert into account (first_name, last_name, email, role_id, competitor_id, created_at,"
						+ " email_confirmed_at, password_hash)"
						+ " values ('Stara', 'Prijava', ?, (select id from role where code = 'competitor'), ?,"
						+ " now() - interval '2 years', case when ? then now() - interval '2 years' end,"
						+ " case when ? then '{bcrypt}probni' end)")
				.params(email, competitor, confirmed, password).update();

		return competitor;
	}

	private boolean stands(long competitor) {
		return db.sql("select count(*) from account where competitor_id = ?").param(competitor)
				.query(Long.class).single() == 1;
	}
}
