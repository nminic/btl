package com.btl.portal.web;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.net.ConnectException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * MICROSOFT'S AZURE TRANSLATOR, AS THE PORTAL SPEAKS TO IT.
 *
 * <p>Owner, PDL P18, 25.11.2026: „1. Sme da ide": an approved text may be sent to Microsoft to be translated, on
 * the free tier, with a sentence of the privacy policy beside it in the owner's own words. Until that sentence
 * is on production the key is not either (the plan he accepted the same day: „ključ na produkciju tek posle
 * rečenice u Politici privatnosti"), and this class is the reason that order costs nothing: without the key it
 * is off and nothing leaves the server.
 *
 * <p><b>THE SHAPE OF {@link FacebookGraph}, the one other service this server speaks to on its own</b>, and for
 * its reasons. The key and the region come from the environment ({@code BTL_TRANSLATOR_KEY} and
 * {@code BTL_TRANSLATOR_REGION}, which the deploy stacks fill from {@code /opt/btl/deploy/.env}), and the key
 * goes in a header and never in the address. Without either of them it is off, half a pair is off too and says
 * so once at start, and what it logs of an answer it did not write is scrubbed of the key first. A request has
 * a term, is sent without waiting, and its future never fails, so nothing that waits on it can be thrown at.
 * The term is over all of it, the last byte of the answer included, and an answer may be only so many times longer
 * than what was sent ({@link #longestAnswerTo}), so a service that is not well holds neither a request nor memory.
 *
 * <p><b>WHAT IS SENT IS THE TEXT AND NOTHING ELSE.</b> The body is the array the service documents, one
 * {@code {"Text": ...}} per text, and the answer comes back in the same order, so nothing in the request
 * names whose text it is: no member number, no name, no id. The log names nothing of the text either.
 *
 * <p><b>IN EUROPE.</b> The address is the service's endpoint for Europe, {@code api-eur.cognitive.microsofttranslator.com},
 * whose requests Microsoft processes in „France Central or West Europe", where the global endpoint goes to the
 * „closest available datacenter" and, should one fail, may go „outside the originating geography" (Microsoft
 * Learn, „Region support for Azure Translator", text translation, standard NMT endpoints). The same page: „Translator
 * doesn't persist customer data submitted for text translation."
 *
 * <p><b>ONE REQUEST ASKS FOR BOTH LANGUAGES</b> ({@code to=en&to=sr-Latn}) and leaves the language of the original
 * to the service (no {@code from}), which answers it as {@code detectedLanguage}: the owner, „Servis sam prepoznaje
 * jezik originala i prevodi na drugi jezik". Both, rather than the other one only, because which is the other is
 * what the service says; asking for both is one request where asking for the other would be two.
 */
@Component
class Translator {

	private static final Logger LOG = LoggerFactory.getLogger(Translator.class);

	/** What the service says when the month's free characters are spent (Microsoft Learn, „Error codes", 403001). */
	private static final String THE_FREE_QUOTA_IS_SPENT = "403001";

	/**
	 * THE PORTAL'S LANGUAGES, AND WHAT THE SERVICE CALLS EACH. Serbian is asked for in the Latin script, because the
	 * portal is written in nothing else (PDL P18, „isključivo latinicom").
	 */
	static final Map<String, String> INTO = orderedOf("en", "en", "sr", "sr-Latn");

	/** The most one request may carry, across all the languages it asks for (Microsoft Learn, „Service limits"). */
	static final int AT_MOST_IN_ONE_REQUEST = 50_000;

	/** An answer to nothing, and the page a gateway may send instead of one. */
	private static final long AN_ANSWER_AT_LEAST = 100_000;

	/** What stands around one translation: its language, what the original was heard as, and the names of the fields. */
	private static final long AROUND_A_TEXT = 1_000;

	/** Three characters of translation to one of the original, each written as {@code \\uXXXX}, which is six bytes, and over. */
	private static final long BYTES_A_CHARACTER = 20;

	private final String key;
	private final String region;
	private final URI translate;
	private final URI intoEnglish;
	private final Duration term;
	private final HttpClient client;
	private final ObjectMapper json;

	/**
	 * @param address    where the service answers; Europe's endpoint everywhere but in a case, which hands in a
	 *                   server of its own on this machine
	 * @param waitMillis how long a request may take before it is given up on. Microsoft names fifteen seconds as
	 *                   the most a standard request takes
	 */
	Translator(@Value("${btl.translator.key:}") String key, @Value("${btl.translator.region:}") String region,
			@Value("${btl.translator.address:https://api-eur.cognitive.microsofttranslator.com}") String address,
			@Value("${btl.translator.wait-millis:20000}") long waitMillis, ObjectMapper json) {
		boolean hasKey = !key.isBlank();
		boolean hasRegion = !region.isBlank();

		if (hasKey != hasRegion) {
			LOG.warn("The translator is off: only one of its key and region is set");
		}

		boolean on = hasKey && hasRegion;
		this.key = on ? key.strip() : null;
		this.region = on ? region.strip() : null;
		String asked = URI.create(address).resolve("/translate") + "?api-version=3.0";
		this.translate = URI.create(asked + String.join("", INTO.values().stream().map(to -> "&to=" + to).toList()));
		this.intoEnglish = URI.create(asked + "&from=" + INTO.get("sr") + "&to=" + INTO.get("en"));
		this.term = Duration.ofMillis(waitMillis);
		this.client = HttpClient.newBuilder().connectTimeout(term).build();
		this.json = json;
	}

	/** The address a request goes to, which is what says that it goes to Europe. */
	URI address() {
		return translate;
	}

	/** Whether the server may speak to the service at all. */
	boolean isOn() {
		return key != null;
	}

	/**
	 * ONE TEXT, TRANSLATED.
	 *
	 * @param heardAs what the service recognised the original as, its own code ({@code sr-Latn}, {@code hr},
	 *                {@code en})
	 * @param into    the translation into each of the portal's languages ({@link #INTO}), by the portal's tag
	 */
	record Translated(String heardAs, Map<String, String> into) {
	}

	/**
	 * TRANSLATES THESE TEXTS, without waiting for the answer. Off, it sends nothing. The future completes when the
	 * service has answered or the term has run out, and never with a failure: it holds one entry per text, in the
	 * order they were given, or nothing at all when the service refused, was not reached, ran out of time, answered
	 * with something that is not an array of one element per text, answered with no usable element, or nothing was
	 * sent. An entry is {@code null} for a text whose element is not one translation into each language: that text
	 * is not translated and the others are, so one text the service answers badly cannot hold the good texts of its
	 * pack untranslated (PENDING, PR 835 S1, 27.11.2026).
	 *
	 * @param texts at most {@link #AT_MOST_IN_ONE_REQUEST} characters across the languages asked for; the caller
	 *              counts them, because it is the caller that decides what waits for the next pass
	 */
	CompletableFuture<Optional<List<Translated>>> translate(List<String> texts) {
		return sent(translate, texts).thenApply(answered -> {
			Optional<List<Translated>> read = answered.body().flatMap(body -> read(body, texts.size()));

			sayIfUnread(answered, read.isPresent(), texts.size());

			return read;
		});
	}

	/**
	 * @param texts        one per text that was sent, in their order; empty where there is no answer to use
	 * @param quotaIsSpent whether that is because the free characters of the month are, which asking again does not mend
	 * @param mayBeCounted whether the service may have counted the characters against the month: it translated, or nobody
	 *                     can say. Not where nothing was sent, nobody answered at the address, or the service refused
	 */
	record InEnglish(List<String> texts, boolean quotaIsSpent, boolean mayBeCounted) {
	}

	/**
	 * THE ENGLISH OF TEXTS KNOWN TO BE SERBIAN: the draft of a written page (owner, 23.12.2026, „Prihvatam sve"; PDL,
	 * „planovi Statične strane i Cenovnik"), which is the one text that is sent before it is published.
	 *
	 * <p>One language and not both, because each language asked for is counted against the same two million characters a
	 * month, and {@code from}, because a heading of one word is easily heard as another language. All of it or nothing:
	 * a section is put before a person whole.
	 *
	 * @param texts at most {@link #AT_MOST_IN_ONE_REQUEST} characters, and a thousand of them
	 */
	CompletableFuture<InEnglish> intoEnglish(List<String> texts) {
		return sent(intoEnglish, texts).thenApply(answered -> {
			List<String> read = answered.body().map(body -> englishIn(body, texts.size())).orElse(List.of());

			sayIfUnread(answered, !read.isEmpty(), texts.size());

			return new InEnglish(read, answered.code().equals(THE_FREE_QUOTA_IS_SPENT), answered.mayBeCounted());
		});
	}

	private static void sayIfUnread(Answered answered, boolean read, int texts) {
		if (answered.body().isPresent() && !read) {
			LOG.warn("The translator answered {} texts with something that is not their translations", texts);
		}
	}

	/**
	 * @param body what it answered, where it did translate
	 * @param code what it says is wrong, by its number, where it did not
	 */
	private record Answered(Optional<String> body, String code, boolean mayBeCounted) {
	}

	private static final Answered NOTHING = new Answered(Optional.empty(), "", false);

	/** In bytes, for these texts in one language after another. */
	private static long longestAnswerTo(URI address, List<String> texts) {
		long languages = address.getQuery().split("&to=", -1).length - 1L;
		long characters = texts.stream().mapToLong(String::length).sum();

		return AN_ANSWER_AT_LEAST + texts.size() * AROUND_A_TEXT + characters * languages * BYTES_A_CHARACTER;
	}

	/**
	 * Sends the texts, once, and never fails. Nothing of what the service says in words is logged: a refusal may quote
	 * what it was sent, and a draft is nobody's to read.
	 *
	 * <p>The term is kept here and not by {@code HttpRequest.timeout}, which is over once the headers have come, so a
	 * body that never ends was waited on for ever (security review of PR 982, S2). When it runs out, or the answer is too
	 * long, the exchange itself is broken off.
	 *
	 * <p>Microsoft names what it charges in a header of the answer that translates ({@code X-metered-usage}, „Translate"),
	 * and calls the other answers a request it rejected or could not fulfil, so a refusal is taken as not counted.
	 */
	private CompletableFuture<Answered> sent(URI address, List<String> texts) {
		if (!isOn() || texts.isEmpty()) {
			return CompletableFuture.completedFuture(NOTHING);
		}

		List<Map<String, String>> body = texts.stream().map(text -> Map.of("Text", text)).toList();
		HttpRequest request = HttpRequest.newBuilder(address)
				.header("Content-Type", "application/json; charset=UTF-8")
				.header("Ocp-Apim-Subscription-Key", key)
				.header("Ocp-Apim-Subscription-Region", region)
				.POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body), StandardCharsets.UTF_8))
				.build();

		long longest = longestAnswerTo(address, texts);
		CompletableFuture<HttpResponse<String>> exchange = client.sendAsync(request, about -> AnAnswerOfAtMost.asText(longest));

		return exchange.copy().orTimeout(term.toMillis(), TimeUnit.MILLISECONDS)
				.handle((answer, failed) -> {
					if (failed != null) {
						exchange.cancel(true);
						LOG.warn("The translator was not reached for {} texts: {}", texts.size(),
								failed.toString().replace(key, "[key]"));
						return new Answered(Optional.empty(), "", !(failed.getCause() instanceof ConnectException));
					}

					if (answer.statusCode() / 100 != 2) {
						String code = codeIn(answer.body());
						LOG.warn("The translator refused {} texts: {} {}", texts.size(), answer.statusCode(), code);
						return new Answered(Optional.empty(), code, false);
					}

					return new Answered(Optional.of(answer.body()), "", true);
				});
	}

	/** The number the service gives what is wrong (Microsoft Learn, „Error codes"), or nothing where it gave none. */
	private String codeIn(String refusal) {
		JsonNode code = treeOf(refusal).path("error").path("code");

		return code.isInt() ? code.asString() : "";
	}

	/** The answer as JSON, or an empty object where it is none, which every reader below finds nothing in. */
	private JsonNode treeOf(String answer) {
		try {
			return json.readTree(answer);
		} catch (RuntimeException notJson) {
			return json.createObjectNode();
		}
	}

	private List<String> englishIn(String answer, int texts) {
		JsonNode all = treeOf(answer);
		List<String> english = new ArrayList<>();

		for (JsonNode one : all) {
			JsonNode first = one.path("translations").path(0);

			if (INTO.get("en").equals(first.path("to").asString("")) && first.path("text").isString()) {
				english.add(first.path("text").asString());
			}
		}

		return all.isArray() && all.size() == texts && english.size() == texts ? english : List.of();
	}

	/**
	 * One translation into each language per text, in order. Nothing when the answer is not an array of exactly one
	 * element per text (a dropped element would put the translations of one text under another) and nothing when
	 * no element is usable; otherwise an entry per text, {@code null} where that text's element is not one
	 * translation into each language. The elements are the service's own positions, so an element that is wrong
	 * cannot move another.
	 */
	private Optional<List<Translated>> read(String answer, int texts) {
		JsonNode all = treeOf(answer);

		if (!all.isArray() || all.size() != texts) {
			return Optional.empty();
		}

		List<Translated> read = new ArrayList<>();

		for (JsonNode one : all) {
			String heardAs = one.path("detectedLanguage").path("language").asString("");
			Map<String, String> into = new LinkedHashMap<>();

			for (JsonNode translation : one.path("translations")) {
				String to = translation.path("to").asString("");

				INTO.forEach((portal, service) -> {
					if (service.equalsIgnoreCase(to) && translation.path("text").isString()) {
						into.put(portal, translation.path("text").asString());
					}
				});
			}

			read.add(heardAs.isBlank() || !into.keySet().equals(INTO.keySet()) ? null : new Translated(heardAs, into));
		}

		return read.stream().allMatch(Objects::isNull) ? Optional.empty() : Optional.of(read);
	}

	private static Map<String, String> orderedOf(String... pairs) {
		Map<String, String> ordered = new LinkedHashMap<>();

		for (int at = 0; at < pairs.length; at += 2) {
			ordered.put(pairs[at], pairs[at + 1]);
		}

		return Collections.unmodifiableMap(ordered);
	}
}
