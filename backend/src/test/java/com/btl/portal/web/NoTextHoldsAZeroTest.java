package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.MethodParameter;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.util.ClassUtils;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ArrayNode;
import tools.jackson.databind.node.ObjectNode;

import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.SortedMap;
import java.util.SortedSet;
import java.util.TreeMap;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * NO TEXT HOLDS A ZERO CHARACTER, ASKED OF EVERY TEXT OF EVERY BODY THE DISPATCHER KNOWS AND
 * OF EVERY OTHER TEXT IT BINDS.
 *
 * <p>The reader this is about is {@link NoTextHoldsAZero}, and the HTTP answers it ends in are
 * {@code ATextWithAZeroIsRefusedOnEveryKindOfRouteTest}'s. This class is the floor under the
 * word „every": the sweep is DERIVED from the dispatcher, so a route written tomorrow is asked
 * without having been named, and nothing in it is a list that has to be remembered.
 *
 * <p><b>What the sweep is made of.</b> For every body type a handler takes ({@link TheBodyOf}
 * reads both spellings, the argument and {@link WhatWasSent}) the type is walked reflectively -
 * through nested records, through the rows of a list, through a list of texts - and every
 * {@code String} it finds is a leaf. A leaf is then given a zero at its start, in its middle,
 * at its end and as its whole value, in a document that is otherwise one the type would accept,
 * and the document is read the two ways this portal reads one: straight from the bytes, which
 * is what an argument, {@link WhatWasSent} and three of the five hand-read routes do, and
 * through a tree, which is what {@code PUT /api/me} and the administration's correction of a
 * member's data do. A type this walk does not know how to
 * walk FAILS the walk; it does not get a guess.
 *
 * <p><b>The control is half of it.</b> A reader that refused every text would pass the sweep
 * above, and so would one that refused every control character, so each leaf is also given
 * what a person could really type - a box left empty, ordinary words, a tab, a line feed, Cyrillic,
 * an emoji, the low control characters, the no-break space, a zero width space - and every one of
 * those has to be read. Each of them was chosen to be a character a plausible wrong rule would turn away.
 *
 * <p><b>The refusal must be this reader's, and not some other error that looks the same.</b> A
 * raw zero inside a JSON string is a syntax error, and a number field holding a zero is a
 * coercion error; both are a {@code JacksonException} and neither is what is being measured. So
 * the zero is always written as the escape the portal's own forms would produce, and the
 * exception must carry the sentence the reader gives it.
 *
 * <p><b>The five routes that read their own body are not visible to the dispatcher</b>, because
 * they take the request and not a type (the reason {@link WhatWasSent} exists for the rest). They
 * are named in a table here, and the table has its own floor: the controllers that hold an
 * {@link ObjectMapper} are asked of the dispatcher, and the table must be exactly those. A fifth
 * route that reads by hand is a controller holding a mapper, so it fails until it is in the table
 * - and while it is in the table it is swept like any other.
 *
 * <p><b>And the texts that are not a body.</b> A path variable, a request parameter and a cookie
 * can each carry text, and the reader above does not see them. Each one the dispatcher binds is
 * listed with what becomes of a zero in it, so a new one fails until somebody has said. The one
 * parameter that reached a statement as it was typed, {@code search} on the list of who owes, asked the
 * same {@link NoTextHoldsAZero#holdsAZero} question itself until that route went in phase 5d (PDL P7);
 * a parameter that does so again is a new entry below, and says so there.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class NoTextHoldsAZeroTest {

	/** The character itself, never written as an escape in this source. */
	private static final String ZERO = String.valueOf((char) 0);

	/**
	 * The seven routes that read the request by hand, by controller, with the record each one
	 * reads. The fifth, since 22.10.2026, is the administration's correction of a member's data, the
	 * sixth, since 06.11.2026, its change of a member's words about himself, and the seventh, since
	 * 24.11.2026, its choice of his category, which reads the member's own {@code Wish}. {@code MeCategoryWriteApi.Wish} holds no text at all, and it is here because a text
	 * added to it tomorrow is swept the day it is added.
	 */
	private static final Map<String, String> READ_BY_HAND = Map.of(
			"InboxWriteApi", "Written",
			"MeCategoryWriteApi", "Wish",
			/* The member's own record, read by the administration's route: one shape of the body, one home. */
			"MemberCategoryApi", "MeCategoryWriteApi$Wish",
			"MeWriteApi", "Change",
			"MemberDataWriteApi", "Correction",
			"MemberPictureAndWordsApi", "Words",
			"VerificationWriteApi", "Answered");

	/**
	 * EVERY TEXT THE DISPATCHER BINDS THAT IS NOT A BODY, and what becomes of a zero in it. The
	 * key is the controller, the handler and the parameter; the value is why a zero there does no
	 * harm, or what refuses it.
	 */
	/**
	 * THE TYPES A HANDLER PARAMETER MAY HAVE OTHER THAN {@code String}, AND WHY A ZERO CANNOT
	 * SURVIVE IN EACH. A parameter of any other type that is not a body, the principal or the
	 * servlet's own request and response makes
	 * {@link #everyTextTheDispatcherBindsOutsideABodyIsAccountedFor} fail, because an
	 * {@code Optional<String>}, a {@code List<String>} or a record bound from the query string is
	 * text the sweep did not look at. The question is asked of the parameter's TYPE, which the
	 * dispatcher answers, and never of how its value travels through the code.
	 */
	private static final Map<Class<?>, String> THE_TYPES_THAT_CANNOT_HOLD_A_ZERO = Map.of(
			long.class, "a number: a text that is not digits is a 400 before any handler is reached",
			int.class, "a number, as above",
			LocalDate.class, "a day: a text that is not one is a 400 before any handler is reached",
			AKey.class, "read from digits only; anything else, a zero included, is the key no row has",
			MultipartFile.class, "a file, whose bytes are not text and whose name the reader of the"
					+ " upload takes apart on its own");

	private static final Map<String, String> THE_OTHER_TEXTS = Map.ofEntries(
			Map.entry("CoursesOfAnEventApi#forAWatch:raceId (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("VisitsApi#visits:from (parameter)",
					"read as a day before anything is asked, and a text that is not one is the route's own 400"),
			Map.entry("VisitsApi#visits:to (parameter)", "read as a day, as the one above"),
			Map.entry("VisitsApi#name:post (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MePassportApi#passport:format (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MePassportApi#passport:language (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("GoogleCalendarApi#back:__Secure-btl-google (cookie)", "hashed, and only the hash is compared"),
			Map.entry("GoogleCalendarApi#back:state (parameter)", "hashed, and only the hash is asked for"),
			Map.entry("GoogleCalendarApi#back:code (parameter)", "handed to Google and to nobody else, written %00"),
			Map.entry("GoogleCalendarApi#back:error (parameter)", "compared with one word and kept nowhere"),
			Map.entry("MyCalendarApi#calendar:address (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageTranslationApi#translate:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageWriteApi#draft:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageWriteApi#save:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageWriteApi#restore:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageWriteApi#publish:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageWriteApi#version:as (parameter)",
					"left out or one whole word; anything else is a 400 before anything is asked"),
			Map.entry("PageHistoryApi#versionsOf:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageHistoryApi#version:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageHistoryApi#version:number (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageHistoryApi#version:lang (parameter)",
					"matched whole against two or three small letters before anything is asked"),
			Map.entry("PageTranslationApi#translate:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#draft:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#save:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#restore:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#throwAway:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#publish:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#versionsOf:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#version:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PageWriteApi#withdraw:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CompetitorWriteApi#remove:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("TeamAdministrationWriteApi#remove:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberMembershipApi#cancel:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberMembershipApi#change:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberMembershipApi#grant:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberMembershipApi#payment:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberMembershipApi#payment:season (parameter)",
					"matched whole against four digits before it is parsed as a number, so a zero is the 400 of a"
							+ " form that is not complete"),
			Map.entry("MemberDataApi#read:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberDataWriteApi#correct:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberCategoryApi#read:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberCategoryApi#choose:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberDataApi#readUnnumbered:competitorId (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberDataWriteApi#correctUnnumbered:competitorId (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("ARegistrationIsDeletedApi#delete:competitorId (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberInvitationApi#send:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberPictureAndWordsApi#setThePicture:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberPictureAndWordsApi#takeThePictureDown:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("MemberPictureAndWordsApi#setTheWords:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("DucatAwardApi#heldBy:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CoursesOfAnEventApi#courses:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CoursesOfAnEventApi#forAWatch:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("EditionsOfAnEventApi#editions:slug (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("ResultApi#resultsOf:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CompetitorStandingApi#standingOf:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CompetitorMapApi#mapOf:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("ResultApi#unscoredResultsOf:memberNumber (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("FrozenSeasonApi#tables:season (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PhotoApi#photo:name (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PhotoApi#mineThatWaits:digest (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PhotoApi#teamLogoThatWaits:digest (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PhotoApi#small:digest (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PhotoApi#small:circle (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("EventCardApi#card:card (path)",
					"a zero in a path is a 400 before any route is chosen, and the name is strictly shaped (the"
							+ " number of the event, the language, the version of the drawing and sixteen hexadecimal"
							+ " digits) and matched whole before anything is read off it"),
			Map.entry("TeamAndLeagueCardApi#team:card (path)",
					"a zero in a path is a 400 before any route is chosen, and the name is held to the shape of the one of an"
							+ " event before anything is read off it"),
			Map.entry("TeamAndLeagueCardApi#league:card (path)",
					"a zero in a path is a 400 before any route is chosen, and the name is held to the shape of the one of an"
							+ " event before anything is read off it"),
			Map.entry("PagePreviewApi#preview:language (path)",
					"a zero in a path is a 400 before any route is chosen, and the language is compared whole with"
							+ " the two the portal has"),
			Map.entry("PagePreviewApi#preview:address (parameter)",
					"an address that holds one is no page, so the 404 of an address that is none of ours, before"
							+ " anything is asked of the database"),
			Map.entry("CompetitorCardApi#card:card (path)",
					"a zero in a path is a 400 before any route is chosen, and the name is strictly shaped (six"
							+ " digits, the language, the version of the drawing and sixteen hexadecimal digits) and"
							+ " matched whole before anything is read off it, so a name of the wrong shape is the"
							+ " same 404 as a card nobody holds"),
			Map.entry("CompetitorPreviewApi#preview:page (path)",
					"a zero in a path is a 400 before any route is chosen, and the page is strictly shaped (six"
							+ " digits, a dash and the language) and matched whole before anything is read off it,"
							+ " so a page of the wrong shape is the same 404 as a profile a visitor may not see"),
			Map.entry("CompetitorCardMarkApi#mark:page (path)",
					"a zero in a path is a 400 before any route is chosen, and the page is strictly shaped (six"
							+ " digits, a dash and the language) and matched whole before anything is read off it,"
							+ " so a page of the wrong shape is the same 404 as a card a visitor may not see"),
			Map.entry("PriceEffectApi#changesOf:key (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("PricingWriteApi#change:key (path)",
					"a zero in a path is a 400 before any handler is reached"),
			Map.entry("CompetitorWriteApi#remove:account (parameter)",
					"compared with the two words it may be, and never put into a statement"),
			Map.entry("MePhotoApi#send:cropX (parameter)", "parsed as a number"),
			Map.entry("MePhotoApi#send:cropY (parameter)", "parsed as a number"),
			Map.entry("MePhotoApi#send:cropSize (parameter)", "parsed as a number"),
			Map.entry("MePhotoApi#send:over (parameter)",
					"compared whole with the address of the picture that waits and never put into a statement;"
							+ " a request that names none is a 400, and a zero or an empty text names no picture that"
							+ " waits, so it is the 409 of a picture that has changed"),
			Map.entry("MemberPictureAndWordsApi#setThePicture:cropX (parameter)", "parsed as a number"),
			Map.entry("MemberPictureAndWordsApi#setThePicture:cropY (parameter)", "parsed as a number"),
			Map.entry("MemberPictureAndWordsApi#setThePicture:cropSize (parameter)", "parsed as a number"),
			Map.entry("MemberPictureAndWordsApi#setThePicture:over (parameter)",
					"compared whole with the address of the picture that stands and never put into a statement;"
							+ " a request that names none is a 400, and a zero or an empty text names no picture that"
							+ " stands, so it is the 409 of a picture that has changed"),
			Map.entry("TeamLogoApi#send:cropX (parameter)", "parsed as a number"),
			Map.entry("TeamLogoApi#send:cropY (parameter)", "parsed as a number"),
			Map.entry("TeamLogoApi#send:cropSize (parameter)", "parsed as a number"),
			Map.entry("TeamLogoApi#send:over (parameter)",
					"compared whole with the address of the team's logo that waits and never put into a statement;"
							+ " a request that names none is a 400, and a zero or an empty text names no logo that"
							+ " waits, so it is the 409 of a picture that has changed"),
			Map.entry("TeamLogoApi#setTheLogo:cropX (parameter)", "parsed as a number"),
			Map.entry("TeamLogoApi#setTheLogo:cropY (parameter)", "parsed as a number"),
			Map.entry("TeamLogoApi#setTheLogo:cropSize (parameter)", "parsed as a number"),
			Map.entry("LeagueMarkApi#setTheMark:cropX (parameter)", "parsed as a number"),
			Map.entry("LeagueMarkApi#setTheMark:cropY (parameter)", "parsed as a number"),
			Map.entry("LeagueMarkApi#setTheMark:cropSize (parameter)", "parsed as a number"),
			Map.entry("PageApi#pages:lang (parameter)",
					"matched against the shape of a language tag, which has no room for a zero"),
			Map.entry("SponsorApi#sponsors:lang (parameter)",
					"matched against the shape of a language tag, which has no room for a zero, as PageApi's is"),
			Map.entry("CalendarApi#events:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.A_LANGUAGE_TAG), which has no room"
							+ " for a zero, as PageApi's is"),
			Map.entry("LeagueApi#leagues:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("PricingApi#pricing:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("CompetitorApi#competitors:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("TeamApi#teams:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("CommentApi#comments:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("DucatApi#ducats:lang (parameter)",
					"matched against the shape of a language tag (TranslatedText.isMalformed), which has no room for a"
							+ " zero, as CalendarApi's is"),
			Map.entry("EmailChangeApi#ask:" + SessionCookie.NAME + " (cookie)",
					"hashed before it is written as the session that asked"),
			Map.entry("EmailChangeApi#open:" + SessionCookie.NAME + " (cookie)",
					"hashed before it is compared with the sessions the change deletes"),
			Map.entry("MePasswordApi#change:" + SessionCookie.NAME + " (cookie)",
					"hashed before it is used"),
			Map.entry("PasswordResetApi#reset:" + SessionCookie.NAME + " (cookie)",
					"hashed before it is compared with the sessions the reset deletes"),
			Map.entry("SignOutApi#signOut:" + SessionCookie.NAME + " (cookie)",
					"hashed before it is used"),
			Map.entry("CompetitorPreviewApi#preview:User-Agent (header)",
					"only asked whether it carries the name of Facebook's crawler, and never written anywhere"),
			Map.entry("VisitCountApi#count:User-Agent (header)",
					"a zero in it is a 400 before any handler is reached; and it is only asked two questions and never written"));

	@Autowired
	private ObjectMapper mapper;

	/** The dispatcher, asked which routes exist rather than told. */
	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	/* ------------------------------------------------------------------------------------------
	   WHAT IS SWEPT
	   ------------------------------------------------------------------------------------------ */

	/** One text of one body: the way down to it from the root, a name for an object and a 0 for a list. */
	private record Leaf(String type, List<Object> path) {

		@Override
		public String toString() {
			StringBuilder way = new StringBuilder(type);

			for (Object step : path) {
				way.append(step instanceof Integer ? "[]" : "." + step);
			}

			return way.toString();
		}
	}

	private static String nameOf(Class<?> type) {
		return type.getName().substring(type.getPackageName().length() + 1).replace('$', '.');
	}

	/** Every body type a handler takes, as the dispatcher says, with the handlers that take it. */
	private SortedMap<Class<?>, SortedSet<String>> bodiesTheDispatcherSees() {
		SortedMap<Class<?>, SortedSet<String>> found = new TreeMap<>(
				Comparator.comparing(NoTextHoldsAZeroTest::nameOf));

		for (HandlerMethod handler : mappings.getHandlerMethods().values()) {
			Optional<Class<?>> body = TheBodyOf.type(handler);

			body.ifPresent(type -> found.computeIfAbsent(type, one -> new TreeSet<>())
					.add(ClassUtils.getUserClass(handler.getBeanType()).getSimpleName() + "#"
							+ handler.getMethod().getName()));
		}

		return found;
	}

	/** The record each hand-read route reads, by the table above. */
	private SortedMap<Class<?>, SortedSet<String>> bodiesTheTableNames() throws ClassNotFoundException {
		SortedMap<Class<?>, SortedSet<String>> found = new TreeMap<>(
				Comparator.comparing(NoTextHoldsAZeroTest::nameOf));

		for (Map.Entry<String, String> one : READ_BY_HAND.entrySet()) {
			/* A record of another controller is named with its owner, `Owner$Record`. */
			Class<?> type = Class.forName(NoTextHoldsAZeroTest.class.getPackageName() + "."
					+ (one.getValue().contains("$") ? one.getValue() : one.getKey() + "$" + one.getValue()));

			found.computeIfAbsent(type, t -> new TreeSet<>()).add(one.getKey() + " (by hand)");
		}

		return found;
	}

	private SortedMap<Class<?>, SortedSet<String>> everyBody() throws ClassNotFoundException {
		SortedMap<Class<?>, SortedSet<String>> all = bodiesTheDispatcherSees();

		bodiesTheTableNames().forEach((type, who) ->
				all.computeIfAbsent(type, one -> new TreeSet<>()).addAll(who));

		return all;
	}

	private static Class<?> rawOf(Type type) {
		return type instanceof ParameterizedType parameterized
				? (Class<?>) parameterized.getRawType()
				: (Class<?>) type;
	}

	/** A moment is one of them, as a day is: what is read out of the text is a point in time, and the text itself is not kept. */
	private static boolean aNumberOrAnythingElseNoTextCanBeIn(Class<?> raw) {
		return raw.isPrimitive() || Number.class.isAssignableFrom(raw) || raw == Boolean.class
				|| raw == LocalDate.class || raw == Instant.class || raw.isEnum();
	}

	private static Type elementOf(Type list) {
		return ((ParameterizedType) list).getActualTypeArguments()[0];
	}

	/** Every {@code String} of a type, in the order it is declared. */
	private static void leavesOf(Type type, List<Object> path, List<List<Object>> found) {
		Class<?> raw = rawOf(type);

		if (raw == String.class) {
			found.add(List.copyOf(path));
		}
		else if (aNumberOrAnythingElseNoTextCanBeIn(raw)) {
			return;
		}
		else if (Collection.class.isAssignableFrom(raw)) {
			path.add(0);
			leavesOf(elementOf(type), path, found);
			path.remove(path.size() - 1);
		}
		else if (raw.isRecord()) {
			for (RecordComponent component : raw.getRecordComponents()) {
				path.add(component.getName());
				leavesOf(component.getGenericType(), path, found);
				path.remove(path.size() - 1);
			}
		}
		else {
			throw new AssertionError("a body holds " + type.getTypeName() + ", which this walk does not"
					+ " know how to look inside. Teach it here, in the open, rather than let a text that"
					+ " type could hold go unasked.");
		}
	}

	private List<Leaf> leavesOfEvery(Collection<Class<?>> types) {
		List<Leaf> found = new ArrayList<>();

		for (Class<?> type : types) {
			List<List<Object>> paths = new ArrayList<>();

			leavesOf(type, new ArrayList<>(), paths);
			paths.forEach(path -> found.add(new Leaf(nameOf(type), path)));
		}

		return found;
	}

	/** A document the type would accept, with one of everything. */
	private JsonNode documentOf(Type type) {
		Class<?> raw = rawOf(type);

		if (raw == String.class) {
			return mapper.valueToTree("x");
		}
		if (raw == Boolean.class || raw == boolean.class) {
			return mapper.valueToTree(true);
		}
		if (raw == BigDecimal.class) {
			return mapper.valueToTree(new BigDecimal("1"));
		}
		if (raw == LocalDate.class) {
			return mapper.valueToTree("2026-01-01");
		}
		if (raw == Instant.class) {
			return mapper.valueToTree("2026-01-01T08:00:00.000001Z");
		}
		if (raw.isEnum()) {
			return mapper.valueToTree(raw.getEnumConstants()[0]);
		}
		if (raw.isPrimitive() || Number.class.isAssignableFrom(raw)) {
			return mapper.valueToTree(1);
		}
		if (Collection.class.isAssignableFrom(raw)) {
			ArrayNode list = mapper.createArrayNode();

			list.add(documentOf(elementOf(type)));

			return list;
		}
		if (raw.isRecord()) {
			ObjectNode object = mapper.createObjectNode();

			for (RecordComponent component : raw.getRecordComponents()) {
				object.set(component.getName(), documentOf(component.getGenericType()));
			}

			return object;
		}

		throw new AssertionError("no document can be made of " + type.getTypeName());
	}

	/** The same document with this text where the leaf stands, and nothing else changed. */
	private String documentWith(Class<?> type, List<Object> path, String text) {
		JsonNode copy = documentOf(type).deepCopy();
		JsonNode at = copy;

		for (Object step : path.subList(0, path.size() - 1)) {
			at = step instanceof Integer index ? at.get(index) : at.get((String) step);
		}

		Object last = path.get(path.size() - 1);

		if (last instanceof Integer index) {
			((ArrayNode) at).set(index, mapper.valueToTree(text));
		}
		else {
			((ObjectNode) at).put((String) last, text);
		}

		return mapper.writeValueAsString(copy);
	}

	private Class<?> typeNamed(Leaf leaf, Collection<Class<?>> types) {
		return types.stream().filter(one -> nameOf(one).equals(leaf.type())).findFirst().orElseThrow();
	}

	private static boolean refusedAsAZero(Throwable thrown) {
		return thrown instanceof JacksonException && thrown.getMessage() != null
				&& thrown.getMessage().contains("zero character");
	}

	/* ------------------------------------------------------------------------------------------
	   THE SWEEP IS NOT EMPTY
	   ------------------------------------------------------------------------------------------ */

	/**
	 * THE DERIVATION FINDS A PORTAL, NOT A HANDFUL.
	 *
	 * <p>Asserted before anything is compared, because a walk that found nothing would make every
	 * comparison below true while asking about no text at all. The numbers are floors and not
	 * counts: measured on 09.10.2026 as 111 texts on 29 routes that take one, and a count written
	 * here would be a number with a date on it.
	 */
	@Test
	void theWalkFindsTheBodiesAndTheTextsOfAPortalAndNotAHandful() throws Exception {
		SortedMap<Class<?>, SortedSet<String>> bodies = everyBody();
		List<Leaf> leaves = leavesOfEvery(bodies.keySet());

		assertThat(bodiesTheDispatcherSees())
				.as("the dispatcher gave up no body type, so the sweep is made of the four hand-read"
						+ " routes alone")
				.hasSizeGreaterThan(20);
		assertThat(leaves)
				.as("the walk found no texts to ask about, so every comparison below is empty")
				.hasSizeGreaterThan(90);
		assertThat(leaves.stream().anyMatch(leaf -> leaf.path().contains(0)))
				.as("no text stands inside a list, so the element of a list and the row of a group are"
						+ " never asked about")
				.isTrue();
		assertThat(leaves.stream().anyMatch(leaf -> leaf.path().size() > 2
				&& leaf.path().get(0) instanceof String && leaf.path().contains(0)
				&& leaf.path().indexOf(0) < leaf.path().size() - 1))
				.as("no text stands in a record inside a list, which is the row of a group")
				.isTrue();
		assertThat(bodies.values().stream().anyMatch(who -> who.stream().anyMatch(one -> one.endsWith(" (by hand)"))))
				.as("the routes that read their body by hand are not part of the sweep")
				.isTrue();
	}

	/* ------------------------------------------------------------------------------------------
	   THE SWEEP
	   ------------------------------------------------------------------------------------------ */

	/**
	 * A ZERO ANYWHERE IN ANY TEXT OF ANY BODY IS REFUSED, WHEREVER IN THE TEXT IT STANDS AND
	 * HOWEVER THE BODY IS READ.
	 *
	 * <p>Four places in the text, and each is a different way for a reader to be wrong: one that
	 * looks only at the start (or the end) of a text misses the middle, and one that compares the
	 * whole text with a zero misses all three. Two ways of reading, because {@code readTree} makes
	 * its own text nodes before any deserializer is asked and the portal reads one route that way.
	 * Every text that is not refused is named, with the way it was read, so that one run names every
	 * place that is wrong.
	 */
	@Test
	void aZeroAnywhereInAnyTextOfAnyBodyIsRefused() throws Exception {
		SortedMap<Class<?>, SortedSet<String>> bodies = everyBody();
		List<String> notRefused = new ArrayList<>();

		for (Leaf leaf : leavesOfEvery(bodies.keySet())) {
			Class<?> type = typeNamed(leaf, bodies.keySet());

			for (Map.Entry<String, String> place : Map.of(
					"on its own", ZERO,
					"at the start", ZERO + "ab",
					"in the middle", "ab" + ZERO + "cd",
					"at the end", "ab" + ZERO).entrySet()) {

				String document = documentWith(type, leaf.path(), place.getValue());

				Throwable fromBytes = catchThrowable(
						() -> mapper.readValue(document.getBytes(StandardCharsets.UTF_8), type));
				Throwable fromTree = catchThrowable(
						() -> mapper.treeToValue(mapper.readTree(document), type));

				if (!refusedAsAZero(fromBytes)) {
					notRefused.add(leaf + " " + place.getKey() + ", read from the bytes: " + fromBytes);
				}
				if (!refusedAsAZero(fromTree)) {
					notRefused.add(leaf + " " + place.getKey() + ", read through a tree: " + fromTree);
				}
			}
		}

		assertThat(notRefused)
				.as("a text holding a zero character was read, or was refused for some other reason"
						+ " than the zero")
				.isEmpty();
	}

	/**
	 * EVERYTHING ELSE A PERSON COULD TYPE IS LEFT ALONE.
	 *
	 * <p>The control for the sweep above, and the half that catches a rule that is too wide: every
	 * control character (a reader asking {@code isISOControl} instead of „is it zero"), a tab and a
	 * line feed, which a text box of this portal really sends, a letter outside the Latin alphabet,
	 * a character outside the first plane (two UTF-16 units), and the spaces that are not a space.
	 * The document without any of them is read as well, because it is what tells a type that cannot
	 * be read for its own reasons from a text that was turned away.
	 */
	@Test
	void everythingElseInAnyTextOfAnyBodyIsRead() throws Exception {
		SortedMap<Class<?>, SortedSet<String>> bodies = everyBody();
		List<String> turnedAway = new ArrayList<>();

		for (Class<?> type : bodies.keySet()) {
			String plain = mapper.writeValueAsString(documentOf(type));

			if (!readsFromBytes(plain, type)) {
				turnedAway.add(nameOf(type) + ": the document of ordinary words was not read");
			}
		}

		for (Leaf leaf : leavesOfEvery(bodies.keySet())) {
			Class<?> type = typeNamed(leaf, bodies.keySet());

			for (String text : List.of("", "Ordinary words.", "tab\there", "line\nfeed", "\u0001\u001f\u007f\u0085",
					"\u0110or\u0111e \u040f\u0458", "run \uD83C\uDFC3 run", "\u00a0\u2007\u202f\u200b\u2028\ufeff")) {

				String document = documentWith(type, leaf.path(), text);

				if (!readsFromBytes(document, type)) {
					turnedAway.add(leaf + " was turned away for [" + escaped(text) + "] read from the bytes");
				}
				if (!readsThroughATree(document, type)) {
					turnedAway.add(leaf + " was turned away for [" + escaped(text) + "] read through a tree");
				}
			}
		}

		assertThat(turnedAway)
				.as("a text without a zero in it was refused, so the rule is wider than the one"
						+ " character it is about")
				.isEmpty();
	}

	private boolean readsFromBytes(String document, Class<?> type) {
		return catchThrowable(() -> mapper.readValue(document.getBytes(StandardCharsets.UTF_8), type)) == null;
	}

	private boolean readsThroughATree(String document, Class<?> type) {
		return catchThrowable(() -> mapper.treeToValue(mapper.readTree(document), type)) == null;
	}

	private static String escaped(String text) {
		StringBuilder shown = new StringBuilder();

		for (char one : text.toCharArray()) {
			shown.append(one < 0x20 || one > 0x7e ? String.format("U+%04X ", (int) one) : String.valueOf(one));
		}

		return shown.toString().strip();
	}

	/**
	 * A RAW ZERO INSIDE A JSON STRING IS A SYNTAX ERROR OF ITS OWN, AND NOT THIS READER'S REFUSAL.
	 *
	 * <p>The reason the sweep above always writes the escape the portal's own forms would produce: a
	 * document that carries the byte itself is turned away by the parser before any deserializer is
	 * asked, as a {@code JacksonException} like the refusal, and a sweep written that way would pass
	 * with the module removed. So the two are told apart by the sentence, and this holds that the
	 * parser's refusal does not carry it.
	 */
	@Test
	void aRawZeroInsideAJsonStringIsASyntaxErrorAndNotThisReadersRefusal() {
		String document = "{\"email\":\"a" + ZERO + "b\"}";

		Throwable thrown = catchThrowable(() -> mapper.readTree(document));

		assertThat(thrown)
				.as("the parser took a raw zero inside a string, so the escape is not the only way a zero"
						+ " arrives")
				.isInstanceOf(JacksonException.class);
		assertThat(refusedAsAZero(thrown))
				.as("the parser's own refusal of a raw zero carries this reader's sentence, so the two can"
						+ " no longer be told apart: %s", thrown)
				.isFalse();
	}

	/**
	 * THE QUESTION ITSELF, WITHOUT A READER: absent is no text, and a zero anywhere is a zero.
	 */
	@Test
	void absentIsNoTextAndAZeroAnywhereIsAZero() {
		assertThat(NoTextHoldsAZero.holdsAZero(null)).as("no text at all").isFalse();
		assertThat(NoTextHoldsAZero.holdsAZero("")).as("an empty text").isFalse();
		assertThat(NoTextHoldsAZero.holdsAZero("ab")).as("ordinary words").isFalse();
		assertThat(NoTextHoldsAZero.holdsAZero("0")).as("the digit, which is not the character").isFalse();
		assertThat(NoTextHoldsAZero.holdsAZero(ZERO)).as("the character alone").isTrue();
		assertThat(NoTextHoldsAZero.holdsAZero(ZERO + "ab")).as("at the start").isTrue();
		assertThat(NoTextHoldsAZero.holdsAZero("ab" + ZERO + "cd")).as("in the middle").isTrue();
		assertThat(NoTextHoldsAZero.holdsAZero("ab" + ZERO)).as("at the end").isTrue();
	}

	/* ------------------------------------------------------------------------------------------
	   THE FLOORS UNDER THE SWEEP
	   ------------------------------------------------------------------------------------------ */

	/**
	 * THE ROUTES THAT READ THEIR BODY BY HAND ARE THE ONES THE TABLE NAMES, IN BOTH DIRECTIONS.
	 *
	 * <p>The dispatcher cannot say which type such a route reads, because it takes the request, but
	 * the type system can say that a controller reads one at all: it holds the application's
	 * {@link ObjectMapper}, which is the only way a controller can turn bytes into a record. The
	 * controllers that do are asked of the dispatcher and compared with the table, so a fifth route
	 * written the same way fails here until it is named, and a route that stops reading by hand
	 * fails until it is taken out.
	 */
	@Test
	void theRoutesThatReadTheirBodyByHandAreTheOnesTheTableNames() {
		SortedSet<String> controllersHoldingAMapper = new TreeSet<>();

		for (HandlerMethod handler : mappings.getHandlerMethods().values()) {
			Class<?> controller = ClassUtils.getUserClass(handler.getBeanType());

			for (var field : controller.getDeclaredFields()) {
				if (field.getType() == ObjectMapper.class) {
					controllersHoldingAMapper.add(controller.getSimpleName());
				}
			}
		}

		assertThat(controllersHoldingAMapper)
				.as("the controllers that hold the application's mapper are not the controllers that"
						+ " read their body by hand according to the table of this class")
				.containsExactlyInAnyOrderElementsOf(READ_BY_HAND.keySet());
	}

	/**
	 * EVERY TEXT THE DISPATCHER BINDS OUTSIDE A BODY IS ACCOUNTED FOR, AND A NEW ONE IS NOT UNTIL
	 * SOMEBODY SAYS WHAT BECOMES OF A ZERO IN IT.
	 *
	 * <p>A path variable, a request parameter and a cookie are each a text, and none of them goes
	 * through the reader this class is about. Derived from the handlers' parameters: a
	 * {@code String} that is not the body, the principal or a request object is one of the three,
	 * and a parameter of ANY OTHER type is refused until {@link #THE_TYPES_THAT_CANNOT_HOLD_A_ZERO}
	 * names it (an {@code Optional<String>} or a {@code @RequestHeader String} used to be skipped
	 * without a word).
	 * The table above is the other side, and it is compared in both directions.
	 */
	@Test
	void everyTextTheDispatcherBindsOutsideABodyIsAccountedFor() {
		SortedSet<String> found = new TreeSet<>();
		SortedSet<String> ofATypeNobodyNamed = new TreeSet<>();
		SortedSet<Class<?>> typesMet = new TreeSet<>(Comparator.comparing(Class::getName));

		for (HandlerMethod handler : mappings.getHandlerMethods().values()) {
			for (MethodParameter parameter : handler.getMethodParameters()) {
				Class<?> type = parameter.getParameterType();
				String where = ClassUtils.getUserClass(handler.getBeanType()).getSimpleName() + "#"
						+ handler.getMethod().getName() + ":";

				if (parameter.hasParameterAnnotation(RequestBody.class)
						|| type == WhatWasSent.class
						|| parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
						|| jakarta.servlet.ServletRequest.class.isAssignableFrom(type)
						|| jakarta.servlet.ServletResponse.class.isAssignableFrom(type)) {
					continue;
				}

				if (type != String.class) {
					typesMet.add(type);
					if (!THE_TYPES_THAT_CANNOT_HOLD_A_ZERO.containsKey(type)) {
						ofATypeNobodyNamed.add(where + nameOfTheParameter(parameter) + " is a "
								+ parameter.getGenericParameterType().getTypeName());
					}
					continue;
				}

				String how;
				String name;

				if (parameter.hasParameterAnnotation(PathVariable.class)) {
					how = "path";
					name = parameter.getParameterAnnotation(PathVariable.class).name();
				}
				else if (parameter.hasParameterAnnotation(CookieValue.class)) {
					how = "cookie";
					name = parameter.getParameterAnnotation(CookieValue.class).name();
				}
				else if (parameter.hasParameterAnnotation(RequestHeader.class)) {
					how = "header";
					name = parameter.getParameterAnnotation(RequestHeader.class).name();
				}
				else if (parameter.hasParameterAnnotation(RequestParam.class)) {
					how = "parameter";
					name = parameter.getParameterAnnotation(RequestParam.class).name();
				}
				else {
					how = "parameter";
					name = "(unnamed)";
				}

				found.add(where + (name.isEmpty() ? nameOfTheParameter(parameter) : name) + " (" + how + ")");
			}
		}

		assertThat(ofATypeNobodyNamed)
				.as("a handler binds a parameter that is not a body, not the principal, not a String"
						+ " and not a type THE_TYPES_THAT_CANNOT_HOLD_A_ZERO names: it may carry text"
						+ " (an Optional<String>, a List<String>, a record out of the query string)"
						+ " that the sweep never looked at")
				.isEmpty();
		assertThat(typesMet)
				.as("THE_TYPES_THAT_CANNOT_HOLD_A_ZERO names a type no handler binds any more")
				.containsExactlyInAnyOrderElementsOf(THE_TYPES_THAT_CANNOT_HOLD_A_ZERO.keySet());
		assertThat(found)
				.as("the texts the dispatcher binds outside a body are not the ones this class says"
						+ " what becomes of a zero in. Say it in THE_OTHER_TEXTS, or take the entry out")
				.containsExactlyInAnyOrderElementsOf(THE_OTHER_TEXTS.keySet());
		assertThat(found.stream().map(one -> one.substring(one.lastIndexOf('(')))
				.distinct().toList())
				.as("all four ways a text arrives are among the texts this class accounts for")
				.containsExactlyInAnyOrder("(path)", "(parameter)", "(cookie)", "(header)");
	}

	private static String nameOfTheParameter(MethodParameter parameter) {
		String name = parameter.getParameterName();

		return name == null ? "(unnamed)" : name;
	}
}
