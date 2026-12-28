package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/** THE SERVER AS IT SHIPS COUNTS NOTHING, and a total that cannot be written is nobody else's trouble. */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
@AutoConfigureMockMvc
@ExtendWith(OutputCaptureExtension.class)
@Transactional
class VisitsAreCountedOnlyWhenTheServerIsToldToTest {

	private static final String TOTALS = "select (select count(*) from visit_day) + (select count(*) from visit_page_day)"
			+ " + (select count(*) from visit_hour) + (select count(*) from visit_post_day)"
			+ " + (select count(*) from visit_registration_day)";

	@Autowired
	private MockMvc http;

	@Autowired
	private JdbcClient db;

	@Autowired
	private VisitCounter shipped;

	@Autowired
	private Clock clock;

	@Test
	void theServerAsItShipsCountsNothing() throws Exception {
		assertThat(http.perform(post("/api/visits").with(csrf()).contentType(MediaType.APPLICATION_JSON)
						.header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0.0.0 Safari/537.36")
						.content("{\"source\":\"direct\",\"page\":\"home\"}")).andReturn().getResponse().getStatus())
				.isEqualTo(204);
		shipped.aRegistration("direct", null);

		assertThat(db.sql(TOTALS).query(Long.class).single()).isZero();
	}

	/** A total that cannot be written is said in the log and to nobody else. */
	@Test
	void aTotalThatCannotBeWrittenIsNoRefusalOfARegistration(CapturedOutput log) {
		db.sql("alter table visit_registration_day rename to visit_registration_day_gone").update();

		new VisitCounter(db, clock, "true").aRegistration("direct", null);

		assertThat(log.getOut()).contains("a registration was written and not added to the totals of the day");
	}
}
