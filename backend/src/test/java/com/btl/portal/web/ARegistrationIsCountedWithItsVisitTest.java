package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import com.btl.portal.domain.season.SeasonClock;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** The registration itself, on a server that counts visits: what it said of the visit it came from, and what it did not say. */
@SpringBootTest(properties = {"btl.visits.counting=true", "btl.attempts.registrations-per-hour=100"})
@Import(TestcontainersConfiguration.class)
@AutoConfigureMockMvc
@Transactional
class ARegistrationIsCountedWithItsVisitTest {

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	private final ObjectMapper json = new ObjectMapper();

	/** One moment of opening for every form of the case, old enough once and for all (`FormStamp`). */
	private String opened;

	@BeforeEach
	void theFormWasOpenedLongEnoughAgo() throws Exception {
		opened = json.readTree(http.perform(get(RegistrationFormApi.ASKED_AT)).andReturn().getResponse()
				.getContentAsString()).path("formOpened").asString();
		Thread.sleep(3_100);
	}

	private int registered(String email, Map<String, Object> visit) throws Exception {
		Map<String, Object> form = new LinkedHashMap<>(Map.of("firstName", "Petar", "lastName", "Petrovic",
				"fatherName", "Milorad", "gender", "M", "beginner", true, "email", email,
				"password", "trcim.kroz.sumu.2027", "passwordRepeat", "trcim.kroz.sumu.2027",
				"address", "Ulica slobode 15/4"));

		form.put("birthDate", LocalDate.now(SeasonClock.ZONE).minusYears(30).toString());
		form.put("placeId", db.sql("select geonames_id from place order by rank limit 1").query(Long.class).single());
		form.put("idNumber", "AB1234567");
		form.put("shirtSize", "L");
		form.put("healthStatement", true);
		form.put("formOpened", opened);
		form.putAll(visit);

		return http.perform(post("/api/registration").with(csrf()).contentType(MediaType.APPLICATION_JSON)
				.content(json.writeValueAsString(form))).andReturn().getResponse().getStatus();
	}

	private List<String> registrations() {
		return db.sql("select source || ' ' || registrations from visit_registration_day order by source")
				.query(String.class).list();
	}

	@Test
	void aRegistrationIsAddedOnceItIsWrittenAndNotWhenItIsRefused() throws Exception {
		LocalDate today = LocalDate.now(SeasonClock.ZONE);
		String mark = today.format(DateTimeFormatter.ofPattern("yyMMdd"));
		db.sql("insert into visit_post_day (day, post, visits) values (?, ?, 5)").params(today, mark).update();

		assertThat(registered("prvi.posetilac@primer.rs", Map.of("visitSource", "facebook", "visitPost", mark)))
				.isEqualTo(204);
		assertThat(registrations()).containsExactly("facebook 1");
		assertThat(db.sql("select post || ' ' || visits || ' ' || registrations from visit_post_day").query(String.class)
				.list()).containsExactly(mark + " 5 1");

		assertThat(registered("prvi.posetilac@primer.rs", Map.of("visitSource", "facebook"))).as("the address is taken")
				.isEqualTo(409);
		assertThat(registrations()).containsExactly("facebook 1");

		assertThat(registered("drugi.posetilac@primer.rs", Map.of())).isEqualTo(204);
		assertThat(registrations()).containsExactly("facebook 1", "unknown 1");
	}
}
