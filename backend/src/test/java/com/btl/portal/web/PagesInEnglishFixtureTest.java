package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * THE ENGLISH WORDS OF THE WRITTEN PAGES THAT THE EDITOR IS MEASURED OVER ARE THE ONES THE
 * MIGRATIONS WRITE.
 *
 * <p>The editor of the pages has to hand every section back character for character, and the
 * frontend proves it over every section in both languages. The Serbian half is
 * {@code pages.json}, which {@link PageApiTest} already holds to the migrations. The English
 * half lives in no served file, so the editor's tests carry a copy of it, and a copy that
 * nothing compares is a copy that goes stale: this is what compares it. When a migration
 * changes an English page, this fails and the copy is written again from the answer.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class PagesInEnglishFixtureTest {

	private static final Path COPY = Path.of("..", "frontend", "src", "components",
			"markdownEditor", "pagesInEnglish.json");

	@Autowired
	private MockMvc http;

	private static List<String> bodiesOf(JsonNode pages) {
		List<String> bodies = new ArrayList<>();

		for (JsonNode page : pages) {
			assertThat(page.path("language").asString()).isEqualTo("en");

			for (JsonNode section : page.path("sections")) {
				bodies.add(page.path("slug").asString() + "\n" + section.path("body").asString());
			}
		}

		return bodies;
	}

	@Test
	void theCopyTheEditorIsMeasuredOverIsWhatThePortalAnswersInEnglish() throws Exception {
		ObjectMapper json = new ObjectMapper();
		JsonNode answered = json.readTree(http.perform(get("/api/pages")
						.param(PageApi.THE_LANGUAGE_ASKED_FOR, "en"))
				.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8));
		JsonNode copied = json.readTree(Files.readString(COPY, StandardCharsets.UTF_8));

		assertThat(bodiesOf(copied)).hasSize(38).isEqualTo(bodiesOf(answered));
	}
}
