package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.web.servlet.MockMvc;

import java.security.MessageDigest;
import java.util.HexFormat;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

/**
 * {@code GET /api/pages} ANSWERS, BYTE FOR BYTE, WHAT IT ANSWERED ON THE LAST COMMIT THAT READ THE OLD TABLES.
 *
 * <p>The four digests were taken by this very class on {@code 6ac7bea0a}, before a version of a page existed, over the
 * database every case starts from. That database carries Version 1 of the four pages and nothing published on the
 * portal, and Version 1 never changes and no later migration may write the text of a page (V129), so the digests stand
 * for as long as the answer has this shape. A page already loaded in somebody's browser therefore goes on reading the
 * answer it was written for. What the same answer is over a database whose text is NOT the text of the migrations is
 * measured in {@code TheWrittenPagesBecomeVersionOneCarriedOverTest}.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class ThePagesAnswerAsTheyDidBeforeVersionsTest {

	@Autowired
	private MockMvc http;

	@ParameterizedTest
	@CsvSource({"'',e0045c9a1d5d48a95ac83f71b1363edc5788502a05847d16ab71adba404b670c,48623",
			"?lang=sr,e0045c9a1d5d48a95ac83f71b1363edc5788502a05847d16ab71adba404b670c,48623",
			"?lang=en,77a2ef3579fa7928d4a842b8af7a89138385f55220266520aff9341e3ef5930e,54716",
			"?lang=cnr,e0045c9a1d5d48a95ac83f71b1363edc5788502a05847d16ab71adba404b670c,48623"})
	void theAnswerIsTheSameBytes(String asked, String digest, int length) throws Exception {
		byte[] body = http.perform(get("/api/pages" + asked)).andReturn().getResponse().getContentAsByteArray();

		assertThat(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(body)) + " " + body.length)
				.isEqualTo(digest + " " + length);
	}
}
