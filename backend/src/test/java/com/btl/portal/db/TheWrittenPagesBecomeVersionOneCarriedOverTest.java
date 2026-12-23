package com.btl.portal.db;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * WHAT V129 DOES TO THE PAGES THAT STAND ON THE DATABASE IT RUNS ON, run over texts no migration ever wrote.
 *
 * <p>The shape is {@link MembershipCarriedOverTest}'s: what V129 made is taken away, the pages are made to say what they
 * might on a real database, and the migration itself is run. What is compared is the ANSWER of {@code GET /api/pages},
 * byte for byte, with what the reader of the old tables answered over the same rows; that reader is kept here, in
 * {@link #asTheOldReaderAnswered}, because the one in the portal no longer reads them.
 *
 * <p>The texts are different from what the migrations wrote in every place a carry could go wrong: the Serbian and the
 * English of the same section are both changed and to different words, one section is deleted so a position is missing,
 * a third language is whole on one page and half written on another, and one body holds what a careless copy would tidy.
 */
@AutoConfigureMockMvc
class TheWrittenPagesBecomeVersionOneCarriedOverTest extends DatabaseTest {

	private static final String AS_IT_WAS_TYPED = "  \n| a |  b |\n|---|---|\n\t„Navodnici” \"ravni\" 'jedan' \\ $1 ?::x \r\n😀 kraj  \n";

	@Autowired
	JdbcTemplate jdbc;

	@Autowired
	MockMvc http;

	@BeforeEach
	void aDatabaseWhoseTextIsItsOwn() {
		jdbc.execute("drop table page_draft, page_version_section_translation, page_version_section,"
				+ " page_version_translation, page_version");
		jdbc.execute("drop function a_version_of_a_page_is_kept_as_it_was(), the_words_of_a_version_come_with_it()");

		db.sql("update static_page set title = 'Pravilnik kakav stoji ovde' where slug = 'pravilnik'").update();
		db.sql("update static_page_section s set body = ? from static_page p where p.id = s.page_id"
				+ " and p.slug = 'pravilnik' and s.position = 7").param(AS_IT_WAS_TYPED).update();
		db.sql("update static_page_section_translation t set body = 'Changed on this database only', heading = '7. Its own'"
				+ " from static_page_section s, static_page p where s.id = t.section_id and p.id = s.page_id"
				+ " and p.slug = 'pravilnik' and s.position = 7").update();
		db.sql("delete from static_page_section s using static_page p where p.id = s.page_id"
				+ " and p.slug = 'uslovi-koriscenja' and s.position = 4").update();

		db.sql("insert into static_page_translation (page_id, language, title) select id, 'cnr', 'Naslov ' || slug"
				+ " from static_page where slug in ('uslovi-koriscenja', 'politika-privatnosti')").update();
		db.sql("insert into static_page_section_translation (section_id, language, heading, body)"
				+ " select s.id, 'cnr', 'Crnogorski ' || s.position, 'Tekst ' || s.position || p.slug from static_page_section s"
				+ " join static_page p on p.id = s.page_id where p.slug = 'uslovi-koriscenja'"
				+ " or (p.slug = 'politika-privatnosti' and s.position > 1)").update();
	}

	/** The answer of the reader of the old tables, as it stood on {@code 6ac7bea0a}. */
	private List<Map<String, Object>> asTheOldReaderAnswered(String language) {
		List<Map<String, Object>> pages = new ArrayList<>();

		for (Map<String, Object> page : jdbc.queryForList("select p.id, p.slug, p.title, t.title as translated,"
				+ " (t.id is not null and not exists (select 1 from static_page_section s"
				+ "   left join static_page_section_translation st on st.section_id = s.id and st.language = ?"
				+ "   where s.page_id = p.id and st.id is null)) as whole"
				+ " from static_page p left join static_page_translation t on t.page_id = p.id and t.language = ?"
				+ " order by p.id", language, language)) {
			boolean whole = (Boolean) page.get("whole");
			List<Map<String, Object>> sections = new ArrayList<>();

			for (Map<String, Object> section : jdbc.queryForList("select s.heading, s.body, s.gallery,"
					+ " st.heading as their_heading, st.body as their_body from static_page_section s"
					+ " left join static_page_section_translation st on st.section_id = s.id and st.language = ?"
					+ " where s.page_id = ? order by s.position", language, page.get("id"))) {
				Map<String, Object> one = new LinkedHashMap<>();
				one.put("heading", section.get(whole ? "their_heading" : "heading"));
				one.put("body", section.get(whole ? "their_body" : "body"));
				one.put("gallery", section.get("gallery"));
				sections.add(one);
			}

			Map<String, Object> answered = new LinkedHashMap<>();
			answered.put("slug", page.get("slug"));
			answered.put("title", page.get(whole ? "translated" : "title"));
			answered.put("language", whole ? language : "sr");
			answered.put("sections", sections);
			answered.put("includes", List.of());
			pages.add(answered);
		}

		return pages;
	}

	private byte[] answerIn(String language) throws Exception {
		return http.perform(get("/api/pages").param("lang", language)).andReturn().getResponse().getContentAsByteArray();
	}

	@Test
	void theAnswerIsTheSameBytesInEveryLanguageOverTheTextOfThisDatabase() throws Exception {
		Map<String, byte[]> before = new LinkedHashMap<>();

		for (String language : List.of("sr", "en", "cnr", "de")) {
			before.put(language, new ObjectMapper().writeValueAsBytes(asTheOldReaderAnswered(language)));
		}

		jdbc.execute(migrationSql("129"));

		/* And from here on the old tables answer nothing: their words are taken away, and the answer stands. */
		db.sql("update static_page set title = 'x'").update();
		db.sql("update static_page_section set heading = 'x', body = 'x'").update();
		db.sql("delete from static_page_section_translation").update();
		db.sql("delete from static_page_translation").update();

		for (Map.Entry<String, byte[]> asked : before.entrySet()) {
			assertThat(new String(answerIn(asked.getKey()), StandardCharsets.UTF_8)).as(asked.getKey())
					.isEqualTo(new String(asked.getValue(), StandardCharsets.UTF_8));
		}

		String serbian = new String(before.get("sr"), StandardCharsets.UTF_8);

		assertThat(serbian).as("the postavka is the text of this database and not of the migrations")
				.contains("Pravilnik kakav stoji ovde").contains("😀 kraj  \\n");
		assertThat(new String(before.get("cnr"), StandardCharsets.UTF_8)).contains("Crnogorski 11")
				.doesNotContain("Naslov politika-privatnosti");
	}

	@Test
	void everyPageHasOneVersionWithNoDayAndNoNameAndEverySectionAKeyOfItsPlace() {
		jdbc.execute(migrationSql("129"));

		assertThat(db.sql("select p.slug || ' ' || v.number || ' ' || coalesce(v.valid_from::text, '-') || ' '"
						+ " || coalesce(v.published_by_name, '-') || ' ' || v.material || ' ' || (v.published_at = now())"
						+ " from page_version v join static_page p on p.id = v.page_id order by p.id")
				.query(String.class).list())
				.containsExactly("politika-privatnosti 1 - - false true", "uslovi-koriscenja 1 - - false true",
						"rec-predsednika 1 - - false true", "pravilnik 1 - - false true");
		assertThat(db.sql("select string_agg(s.key, ' ' order by s.position) from page_version_section s"
						+ " join page_version v on v.id = s.version_id join static_page p on p.id = v.page_id"
						+ " where p.slug = 'uslovi-koriscenja'").query(String.class).single())
				.isEqualTo("s1 s2 s3 s5 s6 s7 s8 s9 s10 s11");
		assertThat(db.sql("select count(*) from page_draft").query(Integer.class).single()).isZero();
	}
}
