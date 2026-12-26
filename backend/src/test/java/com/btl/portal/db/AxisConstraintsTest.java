package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataIntegrityViolationException;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Every constraint the six tables of V7 carry, with the row that breaks it.
 *
 * The same shape as ConstraintsTest and AccountConstraintsTest, and for the same
 * reason: a constraint nobody has broken on purpose is an intention rather than
 * a constraint, and a CHECK with a typo in the regular expression sits there
 * looking like protection and lets the row through. So each one gets a row that
 * it, and only it, must reject, and the failure has to name it.
 *
 * The floor under the hand written list is
 * {@link #everyConstraintOnTheSixTablesHasARowThatBreaksIt()}, which reads the
 * constraints back out of {@code pg_constraint} and the unique indexes out of
 * {@code pg_index}. Neither side can drift: a constraint added to the migration
 * without a row here fails the build, and a row here naming one that has been
 * dropped fails it too. PostgreSQL 18 records NOT NULL in {@code pg_constraint}
 * like any other constraint, so the floor covers those as well.
 *
 * The other direction is {@link #aLegitimateRowIsAccepted(String)}: without it,
 * a constraint that rejects everything would pass every case above.
 *
 * SOME CONSTRAINTS HAVE NO ROW THAT BREAKS THEM, and they are named rather than
 * left out of the floor. {@code race_season_unique} (V19, the target of the key that
 * ties a league of one year to a race of that year) is the same shape as the one
 * described next. {@code race_day_unique} is over (id, date) and id is already the
 * primary key, so no row can violate the pair without violating the key first;
 * it is not there to refuse anything but to be the target the result's composite
 * reference needs. Its proof is behavioural and lives in
 * CompetitorEventRaceAndResultTest, which drops it and shows the reference
 * cannot be made without it.
 */
class AxisConstraintsTest extends DatabaseTest {

	/**
	 * One row that must be rejected, and the constraint that has to be the reason.
	 *
	 * {@code evidence} is what the database says when that constraint is the one
	 * that fired: its own name for a check, a unique, a key or a foreign key, and
	 * the column for a NOT NULL, which PostgreSQL words by column and relation.
	 */
	record Violation(String constraint, String evidence, String sql) {

		static Violation of(String constraint, String sql) {
			return new Violation(constraint, constraint, sql);
		}

		static Violation notNull(String constraint, String column, String sql) {
			return new Violation(constraint, "column \"" + column + "\"", sql);
		}

		@Override
		public String toString() {
			return constraint + ": " + sql;
		}
	}

	/**
	 * The six tables V7 adds. The others answer to their own files, scoped the
	 * same way.
	 *
	 * Package visible because
	 * {@link ConstraintsTest#everyTableInTheSchemaIsClaimedByAConstraintTest()}
	 * adds this list to the same list in every sibling and compares them against
	 * {@code pg_tables}: that is the floor that lets each of these files name its
	 * tables by hand, and it reads the field rather than a name, so dropping it
	 * stops the compiler.
	 */
	static final List<String> TABLES =
			List.of("competitor", "btl_event", "race", "result", "attending", "event_comment");

	/** Carried by the floor and not by a row, for the reason in the class comment. */
	private static final Set<String> KEYS_THAT_ONLY_EXIST_AS_A_TARGET =
			Set.of("race_day_unique", "competitor_id_gender_unique", "race_season_unique",
					"result_competitor_unique");

	/* A town and a country out of the codebooks, looked up rather than numbered:
	   V2 and V3 hand the ids out of a sequence and nothing here may depend on
	   which. */
	private static final String A_TOWN = "(select id from place where rank = 1)";
	private static final String A_COUNTRY = "(select id from country where code = 'RS')";

	private static final String PROBE_MEMBER = "000900";
	private static final String PROBE_COMPETITOR = "(select id from competitor where member_number = '000900')";
	private static final String OTHER_COMPETITOR = "(select id from competitor where member_number = '000901')";

	private static final String PROBE_SLUG = "probni-dogadjaj-2027";
	private static final String PROBE_EVENT = "(select id from btl_event where slug = '" + PROBE_SLUG + "')";

	private static final String PROBE_RACE = "(select id from race where name = 'Probna trka')";
	private static final String PROBE_RACE_DAY = "date '2027-04-03'";

	private static final String AN_INSTANT = "timestamptz '2027-04-04 09:00:00+00'";

	private static final String COMPETITOR_COLUMNS = "member_number, first_name, last_name, gender, birth_date,"
			+ " place_id, city, country_id, first_season, "
			+ " referral_code, referred_by, bio, profile_hidden, birthday_shown,"
			+ " father_name, address, shirt_size, health_statement_at";
	private static final String EVENT_COLUMNS =
			"slug, name, date, place_id, city, country_id, kind, featured, description, link, copied_from";
	private static final String RACE_COLUMNS =
			"event_id, name, renamed, date, kind, limit_seconds, distance_km, ascent_m, descent_m";
	private static final String RESULT_COLUMNS =
			"competitor_id, race_id, race_date, distance_km, ascent_m, descent_m, seconds, points";
	private static final String COMMENT_COLUMNS = "event_id, competitor_id, who, published_at,"
			+ " rating_organisation, rating_value, rating_ambience, body";

	/* A row of each table that breaks nothing: every violation below is one of
	   these with a single field spoiled, so what fails is the field and not the
	   fixture. Written out rather than built by the helpers, because the
	   annotation that uses them takes a constant and a method call is not one. */
	private static final String GOOD_COMPETITOR = "insert into competitor (" + COMPETITOR_COLUMNS + ") values ("
			+ "'000902', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN + ", null, null, 2027,"
			+ " '00112233445566aa', null, '', false, 'none', 'Otac', 'Ulica 1', 'M',"
			+ " timestamptz '2026-09-01 10:00:00+00')";
	private static final String GOOD_EVENT = "insert into btl_event (" + EVENT_COLUMNS + ") values ("
			+ "'druga-proba-2027', 'Druga proba', date '2027-05-05', " + A_TOWN
			+ ", null, null, 'race', false, '', '', null)";
	private static final String GOOD_RACE = "insert into race (" + RACE_COLUMNS + ") values ("
			+ PROBE_EVENT + ", 'Druga probna trka', false, " + PROBE_RACE_DAY + ", 'length', 0, 21.10, 0, 0)";
	private static final String GOOD_RESULT = "insert into result (" + RESULT_COLUMNS + ") values ("
			+ OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 120, 120, 3600, 12.34)";
	/* A result that scores nothing, and it is a legitimate row rather than a
	   curiosity: five kilometres run out over a full twenty four hours come to
	   four ten thousandths of a point, and the formula rounds that to zero. This
	   is the row that fails the day "not negative" is tightened to "more than
	   zero", which no row above would notice. */
	private static final String GOOD_RESULT_THAT_SCORES_NOTHING = "insert into result (" + RESULT_COLUMNS
			+ ") values (" + OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
			+ ", 5.00, 0, 0, 86400, 0.00)";
	/* V97: a result brought in by each of the two ways, with its moment, goes in as the history's empty pair does. */
	private static final String GOOD_RESULT_APPROVED = "insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by)"
			+ " values (" + OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 120, 120, 3600, 12.34,"
			+ " timestamptz '2027-05-06 10:00:00+00', 'approval')";
	private static final String GOOD_RESULT_ENTERED = "insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by)"
			+ " values (" + OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 120, 120, 3600, 12.34,"
			+ " timestamptz '2027-05-06 10:00:00+00', 'league')";
	/* V105: a result the import tool wrote, with the moment it wrote it (PDL, owner, 16.11.2026). */
	private static final String GOOD_RESULT_IMPORTED = "insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by)"
			+ " values (" + OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 120, 120, 3600, 12.34,"
			+ " timestamptz '2027-05-06 10:00:00+00', 'import')";
	private static final String GOOD_ATTENDING = "insert into attending (race_id, competitor_id) values ("
			+ PROBE_RACE + ", " + OTHER_COMPETITOR + ")";
	private static final String GOOD_COMMENT = "insert into event_comment (" + COMMENT_COLUMNS + ") values ("
			+ PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT + ", 0, 5, 3, '')";

	/**
	 * Two members, one event, one race, one result, one intention and one comment,
	 * so the rows below have something to collide with.
	 *
	 * The class is transactional and rolled back, so this is written afresh for
	 * every case and leaves nothing behind. The second member exists so that every
	 * legitimate row above can be written without colliding with the probe.
	 */
	@BeforeEach
	void probe() {
		db.sql(competitor("'" + PROBE_MEMBER + "', 'Probni', 'Takmicar', 'M', date '1985-03-03', " + A_TOWN
				+ ", null, null, 2027, 'aaaabbbbccccdddd', null, '', false, 'none',"
						+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")).update();
		db.sql(competitor("'000901', 'Druga', 'Proba', 'F', date '1992-07-07', null, 'Zaselak', " + A_COUNTRY
				+ ", 2027, 'ffffeeeeddddcccc', null, '', true, 'full',"
				+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")).update();

		db.sql("insert into btl_event (" + EVENT_COLUMNS + ") values ('" + PROBE_SLUG + "', 'Probni dogadjaj', "
				+ PROBE_RACE_DAY + ", " + A_TOWN + ", null, null, 'race', false, '', '', null)").update();

		db.sql("insert into race (" + RACE_COLUMNS + ") values (" + PROBE_EVENT + ", 'Probna trka', false, "
				+ PROBE_RACE_DAY + ", 'length', 0, 10.00, 100, 100)").update();

		db.sql(result(PROBE_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
				+ ", 10.00, 100, 100, 3600, 12.34")).update();

		db.sql("insert into attending (race_id, competitor_id) values (" + PROBE_RACE + ", " + PROBE_COMPETITOR + ")")
				.update();

		db.sql("insert into event_comment (" + COMMENT_COLUMNS + ") values (" + PROBE_EVENT + ", " + PROBE_COMPETITOR
				+ ", 'Probni Takmicar', " + AN_INSTANT + ", 5, 4, 5, 'Odlicna organizacija.')").update();
	}

	static List<Violation> violations() {
		return List.of(
				// ------------------------------------------------------------- competitor
				Violation.of("competitor_pk",
						"insert into competitor (id, " + COMPETITOR_COLUMNS + ") select id, '000903', 'Probni',"
								+ " 'Clan', 'M', date '1990-05-05', place_id, null, null, 2027,"
								+ " '00112233445566aa', null, '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00' from competitor"
								+ " where member_number = '" + PROBE_MEMBER + "'"),
				/* One member number is one member: it is the address of a profile and
				   it is never handed out twice (PDL P8). */
				Violation.of("competitor_member_number_unique",
						competitorRow("'" + PROBE_MEMBER + "'", "'00112233445566aa'")),
				/* And one referral code is one member, for the sharper reason: two
				   members sharing a code would be two people one link credits. */
				Violation.of("competitor_referral_code_unique",
						competitorRow("'000903'", "'aaaabbbbccccdddd'")),
				Violation.of("competitor_place_fk", "insert into competitor (" + COMPETITOR_COLUMNS + ") values ("
						+ "'000903', 'Probni', 'Clan', 'M', date '1990-05-05', (select max(id) + 1 from place), null, null,"
						+ " 2027, '00112233445566aa', null, '', false, 'none',"
						+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"),
				Violation.of("competitor_country_fk", "insert into competitor (" + COMPETITOR_COLUMNS + ") values ("
						+ "'000903', 'Probni', 'Clan', 'M', date '1990-05-05', null, 'Zaselak',"
						+ " (select max(id) + 1 from country), 2027, '00112233445566aa',"
						+ " null, '', false, 'none',"
						+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"),
				/* A member brought by a member who is not there. Minus one rather
				   than one past the highest id, because one past the highest is the
				   id this very row is about to be given and the failure would then
				   name the check that refuses a member who brought himself. */
				Violation.of("competitor_referred_by_fk", competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', "
						+ A_TOWN + ", null, null, 2027, '00112233445566aa',"
						+ " -1, '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),

				/* Six digits, because the address of a profile is built out of the
				   number and a number of another length is an address that does not
				   sort beside the others. */
				Violation.of("competitor_member_number_shape",
						competitorRow("'12345'", "'00112233445566aa'")),
				Violation.of("competitor_member_number_shape",
						competitorRow("'00090A'", "'00112233445566aa'")),
				Violation.of("competitor_first_name_not_blank", competitor("'000903', '   ', 'Clan', 'M', date '1990-05-05', "
						+ A_TOWN + ", null, null, 2027, '00112233445566aa', null,"
						+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_last_name_not_blank", competitor("'000903', 'Probni', '   ', 'M', date '1990-05-05', "
						+ A_TOWN + ", null, null, 2027, '00112233445566aa', null,"
						+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				/* Two letters and nothing else. Not a third word: the portal reads M
				   and F everywhere, and a lowercase m is the same member written twice
				   as far as any tally by gender is concerned. */
				Violation.of("competitor_gender_known", competitor("'000903', 'Probni', 'Clan', 'X', date '1990-05-05', "
						+ A_TOWN + ", null, null, 2027, '00112233445566aa', null,"
						+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_gender_known", competitor("'000903', 'Probni', 'Clan', 'm', date '1990-05-05', "
						+ A_TOWN + ", null, null, 2027, '00112233445566aa', null,"
						+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				/* `honorary` WAS REFUSED HERE ON THE PER-PERSON COLUMN, which V62 dropped together
				   with `competitor_membership_basis_known`. The word is still refused, on the one
				   home the basis has left: `MembershipConstraintsTest` writes `honorary` into
				   `membership.basis` and requires `membership_basis_known` to name itself. */
				/* Three values and no fourth. A fourth would be a promise the profile
				   cannot keep, and the empty string is the shape a form sends when
				   nobody chose. */
				Violation.of("competitor_birthday_shown_known",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'day', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_birthday_shown_known",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, '', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				/* Sixteen lowercase hexadecimal characters. The member number is what
				   the link used to carry and is exactly what it must not be again. */
				Violation.of("competitor_referral_code_shape",
						competitorRow("'000903'", "'000903'")),
				Violation.of("competitor_referral_code_shape",
						competitorRow("'000903'", "'AABBCCDDEEFF0011'")),

				/* Both halves of "a town is from the codebook or it is typed": neither
				   is a member from nowhere, and both is a member in two towns. */
				Violation.of("competitor_town_is_from_the_codebook_or_typed",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', null, null, null,"
								+ " 2027, '00112233445566aa', null, '', false, 'none',"
										+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_town_is_from_the_codebook_or_typed",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN + ", 'Zaselak', " + A_COUNTRY
								+ ", 2027, '00112233445566aa', null, '', false, 'none',"
										+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				/* And both halves of "a typed town brings its own country": a typed
				   town with no country is a member whose country nothing can answer
				   for, and a codebook town with one is the second home this split was
				   made to avoid. */
				Violation.of("competitor_typed_town_names_its_country",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', null, 'Zaselak', null,"
								+ " 2027, '00112233445566aa', null, '', false, 'none',"
										+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_typed_town_names_its_country",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN + ", null, " + A_COUNTRY
								+ ", 2027, '00112233445566aa', null, '', false, 'none',"
										+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_city_not_blank",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', null, '   ', " + A_COUNTRY
								+ ", 2027, '00112233445566aa', null, '', false, 'none',"
										+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				/* Nobody brought himself. Not a joke: an empty value read as
				   "everybody" has already once let every member of this portal read
				   somebody else's news as his own. */
				Violation.of("competitor_not_referred_by_itself",
						"insert into competitor (id, " + COMPETITOR_COLUMNS + ") select 900001, '000903', 'Probni',"
								+ " 'Clan', 'M', date '1990-05-05', place_id, null, null, 2027,"
								+ " '00112233445566aa', 900001, '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00' from competitor"
								+ " where member_number = '" + PROBE_MEMBER + "'"),

				Violation.notNull("competitor_id_not_null", "id",
						"insert into competitor (id, " + COMPETITOR_COLUMNS + ") values (null, '000903', 'Probni',"
								+ " 'Clan', 'M', date '1990-05-05', " + A_TOWN + ", null, null, 2027,"
								+ " '00112233445566aa', null, '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00')"),
				/* `competitor_member_number_not_null` je ovde stajao do V16, kad je clanski broj
				   postao neobavezan. To je prvi put da migracija nesto ODUZIMA ovoj semi, i red je
				   otisao sa njim: ogranicenja kog nema ne moze da obori nijedan red, a pod ispod
				   ovog spiska cita katalog pa bi ime bez ogranicenja palo.

				   Sto broj i dalje mora da bude sest cifara KAD GA IMA stoji nize, kao
				   `competitor_member_number_shape`, i to se nije promenilo. */
				Violation.notNull("competitor_first_name_not_null", "first_name",
						competitor("'000903', null, 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_last_name_not_null", "last_name",
						competitor("'000903', 'Probni', null, 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_gender_not_null", "gender",
						competitor("'000903', 'Probni', 'Clan', null, date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_birth_date_not_null", "birth_date",
						competitor("'000903', 'Probni', 'Clan', 'M', null, " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_first_season_not_null", "first_season",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, null, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_referral_code_not_null", "referral_code",
						competitorRow("'000903'", "null")),
				Violation.notNull("competitor_bio_not_null", "bio",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " null, false, 'none', 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_profile_hidden_not_null", "profile_hidden",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', null, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_birthday_shown_not_null", "birthday_shown",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, null,"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),

				/* What V8 added, and the four of them that are NOT NULL are the four the register of
				   members needs: a member without a father's name or an address is a member who
				   cannot be written into it, and a member without a shirt size is one nothing can
				   be sent to. */
				Violation.notNull("competitor_birth_date_not_null", "birth_date",
						competitor("'000903', 'Probni', 'Clan', 'M', null, " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_father_name_not_null", "father_name",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " null, 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_father_name_not_blank",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " '   ', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_address_not_null", "address",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', null, 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.of("competitor_address_not_blank",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', '   ', 'M', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_shirt_size_not_null", "shirt_size",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', 'Ulica 1', null, timestamptz '2026-09-01 10:00:00+00'")),
				/* An eighth size, which the form cannot offer and the league cannot order. */
				Violation.of("competitor_shirt_size_known",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'XXXXL', timestamptz '2026-09-01 10:00:00+00'")),
				Violation.notNull("competitor_health_statement_at_not_null", "health_statement_at",
						competitor("'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none',"
								+ " 'Otac', 'Ulica 1', 'M', null")),

				/* The last two need a column the shared list does not carry, so they are written
				   out in full. A phone is the only optional field of the thirteen, which is why it
				   is the only one whose emptiness has two possible spellings and why one of them
				   is refused: absence is NULL and nothing else. */
				Violation.of("competitor_phone_not_blank",
						"insert into competitor (" + COMPETITOR_COLUMNS + ", phone) values ("
								+ "'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M',"
								+ " timestamptz '2026-09-01 10:00:00+00', '   ')"),
				/* A wish to join the community on Viber with no telephone to be added by (V106; owner, PDL P36,
				   „Kad je kvadratić štikliran, telefon je obavezan"). */
				Violation.of("competitor_viber_community_needs_a_phone",
						"insert into competitor (" + COMPETITOR_COLUMNS + ", viber_community_at) values ("
								+ "'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M',"
								+ " timestamptz '2026-09-01 10:00:00+00', timestamptz '2026-11-20 10:00:00+00')"),
				/* A photograph that is not there: the row would name a file the disk never got. */
				Violation.of("competitor_photo_fk",
						"insert into competitor (" + COMPETITOR_COLUMNS + ", photo_id) values ("
								+ "'000903', 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
								+ ", null, null, 2027, '00112233445566aa', null,"
								+ " '', false, 'none', 'Otac', 'Ulica 1', 'M',"
								+ " timestamptz '2026-09-01 10:00:00+00', 999999)"),

				// -------------------------------------------------------------- btl_event
				Violation.of("btl_event_pk",
						"insert into btl_event (id, " + EVENT_COLUMNS + ") select id, 'treca-proba-2027',"
								+ " 'Treca proba', date '2027-05-05', place_id, null, null, 'race', false, '', '',"
								+ " null from btl_event where slug = '" + PROBE_SLUG + "'"),
				/* One address is one event, which is O7 and which is what makes
				   Result's link to an event a link at all. */
				Violation.of("btl_event_slug_unique", event("'" + PROBE_SLUG + "'")),
				Violation.of("btl_event_place_fk", "insert into btl_event (" + EVENT_COLUMNS + ") values ("
						+ "'treca-proba-2027', 'Treca proba', date '2027-05-05', (select max(id) + 1 from place),"
						+ " null, null, 'race', false, '', '', null)"),
				Violation.of("btl_event_country_fk", "insert into btl_event (" + EVENT_COLUMNS + ") values ("
						+ "'treca-proba-2027', 'Treca proba', date '2027-05-05', null, 'Zaselak',"
						+ " (select max(id) + 1 from country), 'race', false, '', '', null)"),
				/* Copied from an event that is not there, and minus one for the same
				   reason the member above carries it. */
				Violation.of("btl_event_copied_from_fk", "insert into btl_event (" + EVENT_COLUMNS + ") values ("
						+ "'treca-proba-2027', 'Treca proba', date '2027-05-05', " + A_TOWN + ", null, null,"
						+ " 'race', false, '', '', -1)"),

				/* Four ways to write an address that would be a second address for the
				   same event: capitals, a mark above a letter, a space, and a hyphen
				   with nothing on one side of it. */
				Violation.of("btl_event_slug_shape", event("'Treca-Proba-2027'")),
				Violation.of("btl_event_slug_shape", event("'trecá-proba-2027'")),
				Violation.of("btl_event_slug_shape", event("'treca proba 2027'")),
				Violation.of("btl_event_slug_shape", event("'treca-proba-'")),
				Violation.of("btl_event_name_not_blank", "insert into btl_event (" + EVENT_COLUMNS + ") values ("
						+ "'treca-proba-2027', '   ', date '2027-05-05', " + A_TOWN
						+ ", null, null, 'race', false, '', '', null)"),
				Violation.of("btl_event_kind_known", "insert into btl_event (" + EVENT_COLUMNS + ") values ("
						+ "'treca-proba-2027', 'Treca proba', date '2027-05-05', " + A_TOWN
						+ ", null, null, 'party', false, '', '', null)"),
				/* The shape the form asks for, and the two ways round it: no scheme at
				   all, and a space inside. */
				Violation.of("btl_event_link_shape", eventWithLink("'primer.rs/trka'")),
				Violation.of("btl_event_link_shape", eventWithLink("'https://primer.rs/dve reci'")),
				Violation.of("btl_event_start_is_a_whole_minute", eventStartingAt("'10:00:30'")),
				Violation.of("btl_event_start_is_a_whole_minute", eventStartingAt("'24:00'")),
				Violation.of("btl_event_town_is_from_the_codebook_or_typed",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', null, null, null, 'race', false, '', '', null)"),
				Violation.of("btl_event_town_is_from_the_codebook_or_typed",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', " + A_TOWN + ", 'Zaselak', " + A_COUNTRY
								+ ", 'race', false, '', '', null)"),
				Violation.of("btl_event_typed_town_names_its_country",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', null, 'Zaselak', null, 'race', false, '', '', null)"),
				Violation.of("btl_event_typed_town_names_its_country",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', " + A_TOWN + ", null, " + A_COUNTRY
								+ ", 'race', false, '', '', null)"),
				Violation.of("btl_event_city_not_blank",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', null, '   ', " + A_COUNTRY + ", 'race', false, '', '', null)"),
				/* An event copied from itself is a chain of editions that never ends,
				   and reading it backwards is what the link is for. */
				Violation.of("btl_event_not_copied_from_itself",
						"insert into btl_event (id, " + EVENT_COLUMNS + ") values (900001, 'treca-proba-2027',"
								+ " 'Treca proba', date '2027-05-05', " + A_TOWN
								+ ", null, null, 'race', false, '', '', 900001)"),

				Violation.notNull("btl_event_id_not_null", "id",
						"insert into btl_event (id, " + EVENT_COLUMNS + ") values (null, 'treca-proba-2027',"
								+ " 'Treca proba', date '2027-05-05', " + A_TOWN
								+ ", null, null, 'race', false, '', '', null)"),
				Violation.notNull("btl_event_slug_not_null", "slug", event("null")),
				Violation.notNull("btl_event_name_not_null", "name",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', null,"
								+ " date '2027-05-05', " + A_TOWN + ", null, null, 'race', false, '', '', null)"),
				Violation.notNull("btl_event_date_not_null", "date",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " null, " + A_TOWN + ", null, null, 'race', false, '', '', null)"),
				Violation.notNull("btl_event_changed_at_not_null", "changed_at",
						"insert into btl_event (" + EVENT_COLUMNS + ", changed_at) values ('treca-proba-2027',"
								+ " 'Treca proba', date '2027-05-05', " + A_TOWN + ", null, null, 'race', false, '', '',"
								+ " null, null)"),
				Violation.notNull("btl_event_kind_not_null", "kind",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', " + A_TOWN + ", null, null, null, false, '', '', null)"),
				Violation.notNull("btl_event_featured_not_null", "featured",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', " + A_TOWN + ", null, null, 'race', null, '', '', null)"),
				Violation.notNull("btl_event_description_not_null", "description",
						"insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
								+ " date '2027-05-05', " + A_TOWN + ", null, null, 'race', false, null, '', null)"),
				Violation.notNull("btl_event_link_not_null", "link", eventWithLink("null")),
				/* V29, PDL P35: the day an event begins on is the first of the days of
				   its races, and this is the half of it that catches the event being
				   moved away from races that stay where they are. Written as an UPDATE
				   and not an INSERT, because an event written has no races yet and there
				   is nothing for it to disagree with. */
				Violation.of("btl_event_begins_with_its_first_race",
						"update btl_event set date = date '2027-05-05' where slug = '" + PROBE_SLUG + "'"),

				// ------------------------------------------------------------------- race
				/* The same id on another day, so the key is the only reason: the same
				   id on the same day would break race_day_unique as well and the
				   failure could name either. */
				Violation.of("race_pk",
						"insert into race (id, " + RACE_COLUMNS + ") select id, event_id, 'Treca probna trka',"
								+ " false, date '2027-04-04', 'length', 0, 5.00, 0, 0 from race"
								+ " where name = 'Probna trka'"),
				Violation.of("race_event_fk",
						race("(select max(id) + 1 from btl_event), 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, 0, 0")),
				Violation.of("race_name_not_blank",
						race(PROBE_EVENT + ", '   ', false, " + PROBE_RACE_DAY + ", 'length', 0, 5.00, 0, 0")),
				Violation.of("race_kind_known",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'relay', 0, 5.00, 0, 0")),
				/* Negative on a free race, where neither biconditional has anything to
				   say about it: a length of minus one is not more than zero either
				   way, so only this constraint can be the reason. */
				Violation.of("race_limit_seconds_not_negative",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', -1, 5.00, 0, 0")),
				/* Both directions: a race of a length that carries a limit, and a
				   timed race that carries none. Half of one is a different fault from
				   the other half. */
				Violation.of("race_only_a_timed_race_has_a_limit",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 86400, 5.00, 0, 0")),
				Violation.of("race_only_a_timed_race_has_a_limit",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'time', 0, 0.00, 0, 0")),
				/* V137: a second that no clock of a race carries, and the midnight at the end of a day, which
				   `time` holds beside the one at its start. */
				Violation.of("race_start_is_a_whole_minute", raceCarrying("start_time", "'09:00:30'")),
				Violation.of("race_start_is_a_whole_minute", raceCarrying("start_time", "'24:00'")),
				Violation.of("race_cutoff_not_negative", raceCarrying("cutoff_seconds", "-1")),
				Violation.notNull("race_cutoff_seconds_not_null", "cutoff_seconds", raceCarrying("cutoff_seconds", "null")),
				Violation.of("race_distance_not_negative",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'free', 0, -1.00, 0, 0")),
				Violation.of("race_only_a_length_race_fixes_a_distance",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'free', 0, 5.00, 0, 0")),
				Violation.of("race_only_a_length_race_fixes_a_distance",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 0.00, 0, 0")),
				Violation.of("race_ascent_not_negative",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, -1, 0")),
				Violation.of("race_descent_not_negative",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, 0, -1")),

				Violation.notNull("race_id_not_null", "id",
						"insert into race (id, " + RACE_COLUMNS + ") values (null, " + PROBE_EVENT
								+ ", 'Treca probna trka', false, " + PROBE_RACE_DAY + ", 'length', 0, 5.00, 0, 0)"),
				Violation.notNull("race_event_id_not_null", "event_id",
						race("null, 'Treca probna trka', false, " + PROBE_RACE_DAY + ", 'length', 0, 5.00, 0, 0")),
				Violation.notNull("race_name_not_null", "name",
						race(PROBE_EVENT + ", null, false, " + PROBE_RACE_DAY + ", 'length', 0, 5.00, 0, 0")),
				Violation.notNull("race_renamed_not_null", "renamed",
						race(PROBE_EVENT + ", 'Treca probna trka', null, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, 0, 0")),
				Violation.notNull("race_date_not_null", "date",
						race(PROBE_EVENT + ", 'Treca probna trka', false, null, 'length', 0, 5.00, 0, 0")),
				Violation.notNull("race_kind_not_null", "kind",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", null, 0, 5.00, 0, 0")),
				Violation.notNull("race_limit_seconds_not_null", "limit_seconds",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', null, 5.00, 0, 0")),
				Violation.notNull("race_distance_km_not_null", "distance_km",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, null, 0, 0")),
				Violation.notNull("race_ascent_m_not_null", "ascent_m",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, null, 0")),
				Violation.notNull("race_descent_m_not_null", "descent_m",
						race(PROBE_EVENT + ", 'Treca probna trka', false, " + PROBE_RACE_DAY
								+ ", 'length', 0, 5.00, 0, null")),
				/* And the other half of V29, from the race's side: the probe's only race
				   moved off the morning its event begins on. The event is untouched, so
				   what is refused is the race leaving the day behind rather than any
				   disagreement the statement also wrote. */
				Violation.of("race_leaves_its_event_beginning_on_its_first_race",
						"update race set date = date '2027-05-05' where name = 'Probna trka'"),

				// ----------------------------------------------------------------- result
				Violation.of("result_pk",
						"insert into result (id, " + RESULT_COLUMNS + ") select id, competitor_id, race_id,"
								+ " race_date, distance_km, ascent_m, descent_m, seconds, points from result"),
				/* V65: the probe's member a second time on the probe's race, with other figures, so
				   what is refused is the second result and not a copy of the first. The other
				   direction is GOOD_RESULT, the second member on the same race, which the key must
				   let through (PDL P6, 09.09.2026: one result of one member on one race). */
				Violation.of("result_one_per_member_on_a_race",
						result(PROBE_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 4000, 9.87")),
				Violation.of("result_competitor_fk",
						result("(select max(id) + 1 from competitor), " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, 12.34")),
				/* A result of no race, and a result whose day is not its race's day.
				   The second is the whole reason the reference is composite: without
				   it the day would be the hundred and sixty first copy that drifted. */
				Violation.of("result_race_fk",
						result(OTHER_COMPETITOR + ", (select max(id) + 1 from race), " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, 12.34")),
				Violation.of("result_race_fk",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", date '2027-04-04',"
								+ " 10.00, 100, 100, 3600, 12.34")),
				Violation.of("result_distance_positive",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 0.00, 100, 100, 3600, 12.34")),
				Violation.of("result_ascent_not_negative",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, -1, 100, 3600, 12.34")),
				Violation.of("result_descent_not_negative",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, -1, 3600, 12.34")),
				Violation.of("result_seconds_positive",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 0, 12.34")),
				/* Not negative and not "more than zero": five kilometres run out over
				   a full twenty four hours score four ten thousandths of a point,
				   which rounds to zero, and that result really happened. */
				Violation.of("result_points_not_negative",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, -0.01")),
				/* V97 and V105: the way a result came in is one of the three words, and its moment and its
				   way are there together or not at all. Each row breaks only its own rule: the first names a
				   word nobody gave with its moment, the second the right word without one. */
				Violation.of("result_brought_by_known",
						"insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by) values ("
								+ OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, 12.34, timestamptz '2027-05-06 10:00:00+00', 'guess')"),
				Violation.of("result_brought_at_and_by_together",
						"insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by) values ("
								+ OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, 12.34, null, 'approval')"),
				Violation.of("result_brought_at_and_by_together",
						"insert into result (" + RESULT_COLUMNS + ", brought_at, brought_by) values ("
								+ OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, 12.34, timestamptz '2027-05-06 10:00:00+00', null)"),

				Violation.notNull("result_id_not_null", "id",
						"insert into result (id, " + RESULT_COLUMNS + ") values (null, " + OTHER_COMPETITOR + ", "
								+ PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 100, 100, 3600, 12.34)"),
				Violation.notNull("result_competitor_id_not_null", "competitor_id",
						result("null, " + PROBE_RACE + ", " + PROBE_RACE_DAY + ", 10.00, 100, 100, 3600, 12.34")),
				Violation.notNull("result_race_id_not_null", "race_id",
						result(OTHER_COMPETITOR + ", null, " + PROBE_RACE_DAY + ", 10.00, 100, 100, 3600, 12.34")),
				Violation.notNull("result_race_date_not_null", "race_date",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", null, 10.00, 100, 100, 3600, 12.34")),
				Violation.notNull("result_distance_km_not_null", "distance_km",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", null, 100, 100, 3600, 12.34")),
				Violation.notNull("result_ascent_m_not_null", "ascent_m",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, null, 100, 3600, 12.34")),
				Violation.notNull("result_descent_m_not_null", "descent_m",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, null, 3600, 12.34")),
				Violation.notNull("result_seconds_not_null", "seconds",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, null, 12.34")),
				Violation.notNull("result_points_not_null", "points",
						result(OTHER_COMPETITOR + ", " + PROBE_RACE + ", " + PROBE_RACE_DAY
								+ ", 10.00, 100, 100, 3600, null")),

				// -------------------------------------------------------------- attending
				/* V119: the race, and no longer the event (owner, 28.11.2026). */
				Violation.of("attending_pk",
						"insert into attending (id, race_id, competitor_id) select id, race_id, competitor_id"
								+ " from attending"),
				Violation.of("attending_race_fk", attending("(select max(id) + 1 from race), "
						+ OTHER_COMPETITOR)),
				Violation.of("attending_competitor_fk", attending(PROBE_RACE
						+ ", (select max(id) + 1 from competitor)")),
				/* Saying it twice is the same intention. */
				Violation.of("attending_said_once", attending(PROBE_RACE + ", " + PROBE_COMPETITOR)),
				Violation.notNull("attending_id_not_null", "id",
						"insert into attending (id, race_id, competitor_id) values (null, " + PROBE_RACE + ", "
								+ OTHER_COMPETITOR + ")"),
				Violation.notNull("attending_race_id_not_null", "race_id", attending("null, " + OTHER_COMPETITOR)),
				Violation.notNull("attending_competitor_id_not_null", "competitor_id",
						attending(PROBE_RACE + ", null")),

				// ---------------------------------------------------------- event_comment
				Violation.of("event_comment_pk",
						"insert into event_comment (id, " + COMMENT_COLUMNS + ") select id, event_id, competitor_id,"
								+ " who, published_at, rating_organisation, rating_value, rating_ambience, body"
								+ " from event_comment"),
				Violation.of("event_comment_event_fk", comment("(select max(id) + 1 from btl_event), "
						+ OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT + ", 5, 4, 5, ''")),
				Violation.of("event_comment_competitor_fk", comment(PROBE_EVENT
						+ ", (select max(id) + 1 from competitor), 'Druga Proba', " + AN_INSTANT + ", 5, 4, 5, ''")),
				/* The tombstone may not be blank: it is the whole of what is left of
				   an author who has no profile to read a name off. */
				Violation.of("event_comment_who_not_blank", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", '   ', " + AN_INSTANT + ", 5, 4, 5, ''")),
				/* Both ends of each of the three marks. Zero is a mark nobody gave and
				   is legitimate; minus one and six are not marks at all. */
				Violation.of("event_comment_organisation_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", -1, 4, 5, ''")),
				Violation.of("event_comment_organisation_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 6, 4, 5, ''")),
				Violation.of("event_comment_value_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 5, -1, 5, ''")),
				Violation.of("event_comment_value_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 5, 6, 5, ''")),
				Violation.of("event_comment_ambience_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 5, 4, -1, ''")),
				Violation.of("event_comment_ambience_in_scale", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 5, 4, 6, ''")),

				Violation.notNull("event_comment_id_not_null", "id",
						"insert into event_comment (id, " + COMMENT_COLUMNS + ") values (null, " + PROBE_EVENT + ", "
								+ OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT + ", 5, 4, 5, '')"),
				Violation.notNull("event_comment_event_id_not_null", "event_id", comment("null, " + OTHER_COMPETITOR
						+ ", 'Druga Proba', " + AN_INSTANT + ", 5, 4, 5, ''")),
				Violation.notNull("event_comment_who_not_null", "who", comment(PROBE_EVENT + ", " + OTHER_COMPETITOR
						+ ", null, " + AN_INSTANT + ", 5, 4, 5, ''")),
				Violation.notNull("event_comment_published_at_not_null", "published_at",
						comment(PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', null, 5, 4, 5, ''")),
				Violation.notNull("event_comment_rating_organisation_not_null", "rating_organisation",
						comment(PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT
								+ ", null, 4, 5, ''")),
				Violation.notNull("event_comment_rating_value_not_null", "rating_value",
						comment(PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT
								+ ", 5, null, 5, ''")),
				Violation.notNull("event_comment_rating_ambience_not_null", "rating_ambience",
						comment(PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT
								+ ", 5, 4, null, ''")),
				Violation.notNull("event_comment_body_not_null", "body",
						comment(PROBE_EVENT + ", " + OTHER_COMPETITOR + ", 'Druga Proba', " + AN_INSTANT
								+ ", 5, 4, 5, null")));
	}

	/** A member who differs from the good one in nothing but the two fields the
	 *  case is about. */
	private static String competitorRow(String memberNumber, String referralCode) {
		return competitor(memberNumber + ", 'Probni', 'Clan', 'M', date '1990-05-05', " + A_TOWN
				+ ", null, null, 2027, " + referralCode + ", null, '', false, 'none',"
				+ " 'Otac', 'Ulica 1', 'M', timestamptz '2026-09-01 10:00:00+00'");
	}

	private static String competitor(String values) {
		return "insert into competitor (" + COMPETITOR_COLUMNS + ") values (" + values + ")";
	}

	/** An event that differs from the good one in nothing but its address. */
	private static String event(String slug) {
		return "insert into btl_event (" + EVENT_COLUMNS + ") values (" + slug + ", 'Treca proba',"
				+ " date '2027-05-05', " + A_TOWN + ", null, null, 'race', false, '', '', null)";
	}

	/** And one that differs in nothing but its link. */
	private static String eventWithLink(String link) {
		return "insert into btl_event (" + EVENT_COLUMNS + ") values ('treca-proba-2027', 'Treca proba',"
				+ " date '2027-05-05', " + A_TOWN + ", null, null, 'race', false, '', " + link + ", null)";
	}

	/** A gathering that differs from a good event in its hour alone (V137). */
	private static String eventStartingAt(String hour) {
		return "insert into btl_event (" + EVENT_COLUMNS + ", start_time) values ('treca-proba-2027', 'Treca proba',"
				+ " date '2027-05-05', " + A_TOWN + ", null, null, 'gathering', false, '', '', null, " + hour + ")";
	}

	/** And a good race with one of the columns V137 brought. */
	private static String raceCarrying(String column, String value) {
		return "insert into race (" + RACE_COLUMNS + ", " + column + ") values (" + PROBE_EVENT
				+ ", 'Treca probna trka', false, " + PROBE_RACE_DAY + ", 'length', 0, 5.00, 0, 0, " + value + ")";
	}

	private static String race(String values) {
		return "insert into race (" + RACE_COLUMNS + ") values (" + values + ")";
	}

	private static String result(String values) {
		return "insert into result (" + RESULT_COLUMNS + ") values (" + values + ")";
	}

	private static String attending(String values) {
		return "insert into attending (race_id, competitor_id) values (" + values + ")";
	}

	private static String comment(String values) {
		return "insert into event_comment (" + COMMENT_COLUMNS + ") values (" + values + ")";
	}

	/**
	 * <b>The question is asked NOW, and that is what two of the rows above need.</b> Every
	 * constraint V7 writes is checked as its statement ends, so this said nothing for any of
	 * them and says nothing for them still. The two V29 adds are DEFERRABLE INITIALLY
	 * DEFERRED, because the routes that write this column write it in two statements and
	 * disagree in between; asked at a commit, they would never speak in a class that is
	 * rolled back, and both of their rows would pass against a database with V29 deleted.
	 *
	 * <p>Issued before the row rather than after it, so what throws is still the statement
	 * the row names and the shape of this case is unchanged. The probe is consistent when it
	 * arrives here, so nothing else fires on the way.
	 */
	@ParameterizedTest
	@MethodSource("violations")
	void theConstraintRejectsTheRowThatBreaksIt(Violation violation) {
		db.sql("set constraints all immediate").update();

		assertThatThrownBy(() -> db.sql(violation.sql()).update())
				.isInstanceOf(DataIntegrityViolationException.class)
				.hasMessageContaining(violation.evidence());
	}

	/**
	 * The floor under the list above, read out of the database rather than
	 * remembered.
	 *
	 * A hand written list is not the fault; a hand written list with nothing
	 * underneath it is. This asks PostgreSQL what the six tables actually carry,
	 * so neither side can drift: a constraint added to the migration without a
	 * row above fails here, and a row above naming one that has been dropped
	 * fails here too.
	 *
	 * Both catalogues, for the reason AccountConstraintsTest reads both: a rule
	 * written as a unique INDEX rather than as a constraint would otherwise be
	 * droppable without a word. V7 writes none, and this is what says so, since
	 * an index that appeared would land in {@code declared} with nothing covering
	 * it. Unique indexes that back a constraint are left out and not listed
	 * twice, because they answer under the constraint's name.
	 *
	 * {@code regclass} rather than a name compared against {@code pg_class}: the
	 * cast resolves the tables the same way a query in this session resolves
	 * them, so the answer cannot come from a table of the same name in another
	 * schema.
	 */
	@Test
	void everyConstraintOnTheSixTablesHasARowThatBreaksIt() {
		String tables = TABLES.stream().map(name -> "'" + name + "'").collect(Collectors.joining(", "));
		String relations = " = any (array[" + tables + "]::regclass[])";

		List<String> declared = db
				.sql("select con.conname from pg_constraint con where con.conrelid" + relations
						+ " union all "
						+ "select index.relname from pg_index idx join pg_class index on index.oid = idx.indexrelid"
						+ " where idx.indrelid" + relations + " and idx.indisunique"
						+ " and not exists (select 1 from pg_constraint own where own.conindid = idx.indexrelid)")
				.query(String.class)
				.list();

		/* V54's trigger on `competitor` deletes a photo row that nobody holds and never refuses,
		   so there is no row that breaks it, unlike V29's two, which refuse and have theirs. It is
		   taken away by the function it runs, and the exemption has its own floor in
		   APhotoNobodyHoldsGoesTest. */
		declared = withoutTheConstraintTriggersThatAct(declared);

		Set<String> covered = violations().stream().map(Violation::constraint).collect(Collectors.toSet());
		Set<String> answeredFor = new HashSet<>(covered);
		answeredFor.addAll(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);

		assertThat(declared).isNotEmpty();
		assertThat(answeredFor).containsExactlyInAnyOrderElementsOf(declared);

		/* And the exemption is one key rather than a place to put anything that
		   turns out to be awkward: a constraint named here and also given a row
		   would make the set above pass while saying nothing. */
		assertThat(covered).doesNotContainAnyElementsOf(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);

		/* AND THE EXEMPTION ITSELF HAS A FLOOR, derived rather than trusted. A name belongs
		   here only if no row can break it: that is true exactly when its columns strictly
		   contain the columns of some OTHER unique key on the same table, because the
		   narrower one is checked first and always fires instead. Both names here are that
		   shape - (id, date) and (id, gender) over a primary key on id - and a third name
		   added for convenience rather than for that reason fails here.

		   Written after V12 added the second one. Until then the list was one name with a
		   paragraph beside it, which is a list with nothing under it. */
		List<String> reallyUnbreakable = db
				.sql("select wide.conname from pg_constraint wide join pg_constraint narrow"
						+ "   on narrow.conrelid = wide.conrelid and narrow.oid <> wide.oid"
						+ " where wide.conrelid" + relations
						+ "   and wide.contype in ('u', 'p') and narrow.contype in ('u', 'p')"
						+ "   and narrow.conkey <@ wide.conkey and narrow.conkey <> wide.conkey")
				.query(String.class)
				.list();

		assertThat(reallyUnbreakable)
				.as("a key is exempted that some row could actually break, or one that could not is missing")
				.containsExactlyInAnyOrderElementsOf(KEYS_THAT_ONLY_EXIST_AS_A_TARGET);
	}

	/**
	 * And a row that breaks nothing goes in.
	 *
	 * Without this every constraint above could be replaced by one that rejects
	 * everything and the whole file would still pass. It is the mutation that
	 * would otherwise be answered by turning a check off.
	 */
	@ParameterizedTest
	@ValueSource(strings = { GOOD_COMPETITOR, GOOD_EVENT, GOOD_RACE, GOOD_RESULT, GOOD_RESULT_THAT_SCORES_NOTHING,
			GOOD_RESULT_APPROVED, GOOD_RESULT_ENTERED, GOOD_RESULT_IMPORTED,
			GOOD_ATTENDING, GOOD_COMMENT })
	void aLegitimateRowIsAccepted(String insert) {
		assertThat(db.sql(insert).update()).isEqualTo(1);
	}
}
