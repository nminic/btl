package com.btl.portal.web;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.slf4j.LoggerFactory;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE CLIENT OF MICROSOFT'S TRANSLATOR, against a server of its own on this machine ({@link ATranslatorOfItsOwn}),
 * so no case sends a text anywhere.
 */
class TranslatorTest {

	private static final ObjectMapper JSON = new ObjectMapper();

	private ATranslatorOfItsOwn service;

	@BeforeEach
	void aServiceOfItsOwn() throws IOException {
		service = new ATranslatorOfItsOwn();
	}

	@AfterEach
	void itGoes() {
		service.close();
	}

	private Translator translator(String key, String region, long waitMillis) {
		return new Translator(key, region, service.address(), waitMillis, JSON);
	}

	private Translator translator() {
		return translator(ATranslatorOfItsOwn.KEY, ATranslatorOfItsOwn.REGION, 2000);
	}

	private static Optional<List<Translator.Translated>> answered(Translator translator, List<String> texts)
			throws Exception {
		return translator.translate(texts).get(10, TimeUnit.SECONDS);
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Off                                                                                                         */
	/* ---------------------------------------------------------------------------------------------------------- */

	/** Without the key, or without the region, or without both, nothing leaves the server. */
	@ParameterizedTest
	@ValueSource(strings = {"neither", "no key", "no region"})
	void withoutTheKeyOrTheRegionNothingIsSent(String which) throws Exception {
		Translator off = switch (which) {
			case "no key" -> translator("", ATranslatorOfItsOwn.REGION, 2000);
			case "no region" -> translator(ATranslatorOfItsOwn.KEY, " ", 2000);
			default -> translator("", "", 2000);
		};

		assertThat(off.isOn()).isFalse();
		assertThat(answered(off, List.of("Kroz grad"))).isEmpty();
		assertThat(service.asked).isEmpty();
	}

	/** Half a pair is off, and it is said once, at start, without the half that is there. */
	@Test
	void halfAPairSaysSoAtStart() {
		List<ILoggingEvent> heard = heardWhile(() -> translator(ATranslatorOfItsOwn.KEY, "", 2000));

		assertThat(heard).extracting(ILoggingEvent::getLevel).containsExactly(Level.WARN);
		assertThat(heard.get(0).getFormattedMessage()).doesNotContain(ATranslatorOfItsOwn.KEY);
	}

	/** And the pair is a pair: on with both. */
	@Test
	void withBothItIsOn() {
		assertThat(translator().isOn()).isTrue();
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* What is sent                                                                                                */
	/* ---------------------------------------------------------------------------------------------------------- */

	/**
	 * ONE REQUEST, IN THE SHAPE THE SERVICE DOCUMENTS: the method, both languages, no {@code from}, so the service
	 * says what it read; the key and the region in headers and not in the address.
	 */
	@Test
	void theRequestIsTheOneTheServiceDocuments() throws Exception {
		answered(translator(), List.of("Kroz grad i nazad"));

		assertThat(service.asked).hasSize(1);
		ATranslatorOfItsOwn.Asked one = service.asked.get(0);

		assertThat(one.path()).isEqualTo("/translate");
		assertThat(one.query()).isEqualTo("api-version=3.0&to=en&to=sr-Latn");
		assertThat(one.headers()).containsEntry("ocp-apim-subscription-key", ATranslatorOfItsOwn.KEY)
				.containsEntry("ocp-apim-subscription-region", ATranslatorOfItsOwn.REGION)
				.containsEntry("content-type", "application/json; charset=UTF-8");
		assertThat(one.query()).doesNotContain(ATranslatorOfItsOwn.KEY);
	}

	/**
	 * THE TEXT AND NOTHING ELSE: each element of the body carries exactly one property, the text, so nothing in the
	 * request says whose it is. Read off the body as it arrived, not off what this server took out of it.
	 */
	@Test
	void theBodyCarriesTheTextsAndNothingElse() throws Exception {
		answered(translator(), List.of("Prvi tekst", "Drugi tekst"));

		assertThat(JSON.readTree(service.asked.get(0).body()).toString())
				.isEqualTo("[{\"Text\":\"Prvi tekst\"},{\"Text\":\"Drugi tekst\"}]");
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* What is answered                                                                                            */
	/* ---------------------------------------------------------------------------------------------------------- */

	/**
	 * ONE TRANSLATION PER TEXT, IN THE ORDER THEY WERE GIVEN, each with what the service read it as and one text
	 * in each of the portal's languages, by the portal's tag: {@code sr-Latn} is the portal's {@code sr}.
	 */
	@Test
	void eachTextComesBackWithItsOwnTranslationsInOrder() throws Exception {
		service.heardAs.put("Through the town", "en");

		List<Translator.Translated> back = answered(translator(), List.of("Kroz grad", "Through the town")).orElseThrow();

		assertThat(back).containsExactly(
				new Translator.Translated("sr-Latn", Map.of("en", "EN: Kroz grad", "sr", "SR: Kroz grad")),
				new Translator.Translated("en",
						Map.of("en", "EN: Through the town", "sr", "SR: Through the town")));
	}

	/** A service that refuses is nothing, and of what it said only the number is logged: its words may be the text's. */
	@ParameterizedTest
	@ValueSource(ints = {401, 403, 429, 500, 503})
	void aRefusalIsNothingAndTheKeyIsNotLogged(int status) throws Exception {
		service.status = status;
		service.refusal = service.refusal.replace("denied", "denied to 'Kroz grad'");

		List<ILoggingEvent> heard = heardWhileGetting(() -> answered(translator(), List.of("Kroz grad")));

		assertThat(heard).extracting(ILoggingEvent::getFormattedMessage)
				.singleElement()
				.satisfies(said -> assertThat(said).endsWith("refused 1 texts: " + status + " 401000"));
	}

	/** And of one without a number nothing is, whatever it says and however long. */
	@ParameterizedTest
	@ValueSource(strings = {"{\"error\":\"Kroz grad\"}", "{\"error\":{\"code\":\"Kroz grad\"}}", "Kroz grad, a page of a gateway", ""})
	void aRefusalWithoutANumberIsSaidWithoutOne(String refusal) throws Exception {
		service.status = 400;
		service.refusal = refusal;

		List<ILoggingEvent> heard = heardWhileGetting(() -> answered(translator(), List.of("Kroz grad")));

		assertThat(heard).extracting(ILoggingEvent::getFormattedMessage).singleElement().asString().endsWith("refused 1 texts: 400 ");
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* Into English alone                                                                                          */
	/* ---------------------------------------------------------------------------------------------------------- */

	private static Translator.InEnglish inEnglish(Translator translator, String... texts) throws Exception {
		return translator.intoEnglish(List.of(texts)).get(10, TimeUnit.SECONDS);
	}

	/** Nothing, and the month is as it was. */
	private static final Translator.InEnglish NOTHING = new Translator.InEnglish(List.of(), false, false);

	/** Nothing, and the service may have counted the text all the same. */
	private static final Translator.InEnglish NOTHING_FOR_WHAT_WAS_SENT = new Translator.InEnglish(List.of(), false, true);

	/** One language, so the text is counted once against the month, and the language it is written in is said. */
	@Test
	void aSerbianTextIsAskedForInEnglishAlone() throws Exception {
		assertThat(inEnglish(translator(), "Kroz grad", "Cena"))
				.isEqualTo(new Translator.InEnglish(List.of("EN: Kroz grad", "EN: Cena"), false, true));

		ATranslatorOfItsOwn.Asked one = service.asked.get(0);
		assertThat(one.path() + "?" + one.query()).isEqualTo("/translate?api-version=3.0&from=sr-Latn&to=en");
		assertThat(one.headers()).containsEntry("ocp-apim-subscription-key", ATranslatorOfItsOwn.KEY);
		assertThat(JSON.readTree(one.body()).toString()).isEqualTo("[{\"Text\":\"Kroz grad\"},{\"Text\":\"Cena\"}]");
	}

	@Test
	void theSpentQuotaOfTheMonthIsToldFromEveryOtherRefusal() throws Exception {
		service.status = 403;
		service.refusal = "{\"error\":{\"code\":403001,\"message\":\"exceeded its free quota\"}}";
		assertThat(inEnglish(translator(), "Kroz grad")).isEqualTo(new Translator.InEnglish(List.of(), true, false));

		service.refusal = "{\"error\":{\"code\":403000,\"message\":\"not allowed\"}}";
		assertThat(inEnglish(translator(), "Kroz grad")).isEqualTo(NOTHING);

		service.status = 429;
		service.refusal = "{\"error\":{\"code\":429001,\"message\":\"too fast\"}}";
		assertThat(inEnglish(translator(), "Kroz grad")).isEqualTo(NOTHING);
	}

	@Test
	void offOrSlowOrWithNothingToSendThereIsNoEnglish() throws Exception {
		assertThat(inEnglish(translator("", "", 2000), "Kroz grad")).isEqualTo(NOTHING);
		assertThat(inEnglish(translator())).isEqualTo(NOTHING);
		assertThat(service.asked).isEmpty();

		service.waitMillis = 1500;
		assertThat(inEnglish(translator(ATranslatorOfItsOwn.KEY, ATranslatorOfItsOwn.REGION, 300), "Kroz grad"))
				.isEqualTo(NOTHING_FOR_WHAT_WAS_SENT);
	}

	@Test
	void whereNobodyAnswersAtTheAddressNothingWasCounted() throws Exception {
		assertThat(inEnglish(nowhere(), "Kroz grad")).isEqualTo(NOTHING);
	}

	/* ---------------------------------------------------------------------------------------------------------- */
	/* A service that is not well (security review of PR 982, S2)                                                  */
	/* ---------------------------------------------------------------------------------------------------------- */

	/**
	 * THE TERM IS OVER THE BODY TOO, for both roads: a service that says at once that it answers, and then never comes to
	 * the end of it, is let go when the term is out, and the exchange with it, so nothing of it stays open.
	 */
	@Test
	void aServiceThatBeginsToAnswerAndNeverEndsIsLetGoWhenTheTermIsOut() throws Exception {
		service.endless = true;
		Translator translator = translator(ATranslatorOfItsOwn.KEY, ATranslatorOfItsOwn.REGION, 500);
		long from = System.nanoTime();

		assertThat(inEnglish(translator, "Kroz grad")).isEqualTo(NOTHING_FOR_WHAT_WAS_SENT);
		assertThat(Duration.ofNanos(System.nanoTime() - from)).isBetween(Duration.ofMillis(500), Duration.ofSeconds(4));
		assertThat(service.letGo.await(5, TimeUnit.SECONDS)).isTrue();

		service.letGo = new CountDownLatch(1);
		assertThat(answered(translator, List.of("Kroz grad"))).isEmpty();
		assertThat(service.letGo.await(5, TimeUnit.SECONDS)).isTrue();
	}

	/**
	 * AN ANSWER MANY TIMES LONGER THAN WHAT WAS SENT IS NOT READ TO ITS END. The blanks in front of it are JSON, so but
	 * for its length it is the answer; how long it may be grows with what was sent, and with the languages asked for.
	 */
	@Test
	void anAnswerManyTimesLongerThanWhatWasSentIsNothing() throws Exception {
		String thousand = "Kroz grad ".repeat(100);

		service.inFront = " ".repeat(119_000);
		assertThat(inEnglish(translator(), thousand).texts()).containsExactly("EN: " + thousand);

		service.inFront = " ".repeat(120_500);
		List<ILoggingEvent> heard = heardWhileGetting(() -> {
			assertThat(inEnglish(translator(), thousand)).isEqualTo(NOTHING_FOR_WHAT_WAS_SENT);
			return null;
		});
		assertThat(heard).extracting(ILoggingEvent::getFormattedMessage).singleElement().asString()
				.endsWith("the answer is longer than 121000 bytes");
		assertThat(inEnglish(translator(), thousand, "Cena").texts()).hasSize(2);
		assertThat(answered(translator(), List.of(thousand))).isPresent();

		service.inFront = " ".repeat(141_000);
		assertThat(answered(translator(), List.of(thousand))).isEmpty();
	}

	@Test
	void anAnswerThatIsCutIsNothing() throws Exception {
		service.cut = true;

		assertThat(inEnglish(translator(), "Kroz grad")).isEqualTo(NOTHING_FOR_WHAT_WAS_SENT);
		assertThat(answered(translator(), List.of("Kroz grad"))).isEmpty();
	}

	/** One text of two that did not come back is both of them: a page is put before a person whole. */
	@ParameterizedTest
	@ValueSource(strings = {"[]", "not an answer", "{\"a\":{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]},\"b\":{\"translations\":[{\"text\":\"B\",\"to\":\"en\"}]}}",
			"[{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]}]",
			"[{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]},{\"translations\":[]}]",
			"[{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]},{\"translations\":[{\"text\":7,\"to\":\"en\"}]}]",
			"[{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]},{\"translations\":[{\"text\":\"B\",\"to\":\"de\"}]}]",
			"[{\"translations\":[{\"text\":\"A\",\"to\":\"en\"}]},{\"translations\":[{\"text\":\"B\",\"to\":\"en\"}]},{\"translations\":[]}]"})
	void anEnglishThatIsNotAllOfItIsNone(String answer) throws Exception {
		service.answeredInstead = answer;

		List<ILoggingEvent> heard = heardWhileGetting(() -> {
			assertThat(inEnglish(translator(), "Kroz grad", "Cena")).isEqualTo(NOTHING_FOR_WHAT_WAS_SENT);
			return null;
		});

		assertThat(heard).extracting(ILoggingEvent::getFormattedMessage)
				.containsExactly("The translator answered 2 texts with something that is not their translations");
	}

	/** A service that takes longer than the term is nothing. */
	@Test
	void aServiceThatTakesTooLongIsNothing() throws Exception {
		service.waitMillis = 1500;

		assertThat(answered(translator(ATranslatorOfItsOwn.KEY, ATranslatorOfItsOwn.REGION, 300),
				List.of("Kroz grad"))).isEmpty();
	}

	/** A service nobody answers at is nothing. */
	@Test
	void aServiceNotReachedIsNothing() throws Exception {
		assertThat(answered(nowhere(), List.of("Kroz grad"))).isEmpty();
	}

	private static Translator nowhere() throws IOException {
		int nobody;

		try (ServerSocket free = new ServerSocket(0)) {
			nobody = free.getLocalPort();
		}

		return new Translator(ATranslatorOfItsOwn.KEY, ATranslatorOfItsOwn.REGION, "http://127.0.0.1:" + nobody, 9000, JSON);
	}

	/**
	 * AN ANSWER THAT IS NOT ONE TRANSLATION INTO EACH LANGUAGE PER TEXT IS NOTHING, never a part of it: a part would
	 * be the translations of one text written under another, the day the service drops an element.
	 */
	@ParameterizedTest
	@ValueSource(strings = {
			"[]",
			"not an answer",
			"{\"translations\":[]}",
			"[{\"detectedLanguage\":{\"language\":\"sr-Latn\"},\"translations\":[{\"text\":\"EN\",\"to\":\"en\"}]}]",
			"[{\"translations\":[{\"text\":\"EN\",\"to\":\"en\"},{\"text\":\"SR\",\"to\":\"sr-Latn\"}]}]",
			"[{\"detectedLanguage\":{\"language\":\"sr-Latn\"},\"translations\":[{\"text\":\"EN\",\"to\":\"en\"},"
					+ "{\"text\":\"SR\",\"to\":\"sr-Cyrl\"}]}]",
			"[{\"detectedLanguage\":{\"language\":\"sr-Latn\"},\"translations\":[{\"text\":\"EN\",\"to\":\"en\"},"
					+ "{\"text\":7,\"to\":\"sr-Latn\"}]}]",
			"[{\"detectedLanguage\":{\"language\":\"sr-Latn\"},\"translations\":[{\"text\":\"EN\",\"to\":\"en\"},"
					+ "{\"text\":\"SR\",\"to\":\"sr-Latn\"}]},{\"detectedLanguage\":{\"language\":\"en\"},"
					+ "\"translations\":[{\"text\":\"EN\",\"to\":\"en\"},{\"text\":\"SR\",\"to\":\"sr-Latn\"}]}]"})
	void anAnswerThatIsNotAllTheTranslationsIsNothing(String answer) throws Exception {
		service.answeredInstead = answer;

		assertThat(answered(translator(), List.of("Kroz grad"))).isEmpty();
	}

	/**
	 * AN ELEMENT THAT IS NOT ONE TRANSLATION INTO EACH LANGUAGE IS NOTHING FOR ITS TEXT AND FOR NO OTHER (PENDING,
	 * PR 835 S1, 27.11.2026): the answer keeps its positions, so the entry of the second text is empty and the
	 * entries either side of it are the translations of the texts they are the translations of. The answer that
	 * is wrong in every element is still nothing.
	 */
	@Test
	void anElementThatIsNotAllTheTranslationsIsNothingForItsTextAndTheOthersStay() throws Exception {
		service.answeredWithHalf.add("Sredina");

		List<Translator.Translated> back = answered(translator(), List.of("Kroz grad", "Sredina", "Through the town"))
				.orElseThrow();

		assertThat(back).hasSize(3);
		assertThat(back.get(0)).isEqualTo(
				new Translator.Translated("sr-Latn", Map.of("en", "EN: Kroz grad", "sr", "SR: Kroz grad")));
		assertThat(back.get(1)).isNull();
		assertThat(back.get(2)).isEqualTo(
				new Translator.Translated("sr-Latn", Map.of("en", "EN: Through the town", "sr", "SR: Through the town")));

		assertThat(answered(translator(), List.of("Sredina"))).isEmpty();
	}

	/** Nothing to send is no request. */
	@Test
	void noTextsAreNoRequest() throws Exception {
		assertThat(answered(translator(), List.of())).isEmpty();
		assertThat(service.asked).isEmpty();
	}

	private static List<ILoggingEvent> heardWhile(Runnable speaking) {
		return heardWhileGetting(() -> {
			speaking.run();
			return null;
		});
	}

	private static List<ILoggingEvent> heardWhileGetting(ThrowingSupplier<?> speaking) {
		Logger logger = (Logger) LoggerFactory.getLogger(Translator.class);
		ListAppender<ILoggingEvent> heard = new ListAppender<>();

		heard.start();
		logger.addAppender(heard);

		try {
			speaking.get();

			return List.copyOf(heard.list);
		} catch (Exception failed) {
			throw new AssertionError(failed);
		} finally {
			logger.detachAppender(heard);
			heard.stop();
		}
	}

	@FunctionalInterface
	private interface ThrowingSupplier<T> {
		T get() throws Exception;
	}
}
