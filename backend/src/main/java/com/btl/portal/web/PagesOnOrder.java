package com.btl.portal.web;

import com.btl.portal.BackendApplication;
import com.btl.portal.WhatTimeItIs;
import com.btl.portal.domain.page.PageBoxesChecks.Renumbered;
import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.DateLine;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.rights.TheNamedSuperadmin;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.HttpServletResponse;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.migration.JavaMigration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.Banner;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.flyway.autoconfigure.FlywayAutoConfiguration;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceTransactionManagerAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.JdbcClientAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.JdbcTemplateAutoConfiguration;
import org.springframework.boot.transaction.autoconfigure.TransactionAutoConfiguration;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.time.DateTimeException;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * THE WRITTEN PAGES CHANGED BY THE COORDINATOR ON THE OWNER'S ORDER, WITHOUT THE SCREEN AND WITHOUT A NEW DOOR.
 *
 * <p><b>Whose decision.</b> Owner, 23.12.2026: „svakako planiram da ove tekstove i dalje odrzavam putem Claude-a”.
 *
 * <p><b>A command, run on the server from the image of the portal</b> ({@code deploy/pages.sh}), and not a route: it
 * listens on nothing, has no key of its own, and whoever can run it can already reach the database. It lives as long as
 * one command does, with only the parts of the portal that the pages need: no web server, no mail and nothing that runs
 * by itself. The schema is never changed by it, and one that is not exactly the one this code was written for stops it.
 *
 * <p><b>The same logic as the screen's.</b> Every command is a call of {@link PageWriteApi} or {@link PageTranslationApi},
 * always box by box, so what they refuse is refused here and what they write is what the screen would have written. An
 * English text is never marked as read unless what is sent says so of that very box.
 *
 * <p><b>Nothing is published that was not shown.</b> {@code review} puts what changes beside what stood, for the day it is
 * to come into force, and gives a code made of exactly that. {@code publish} works the same out again and asks for the
 * code, so another draft, another version under it or another day needs another review.
 *
 * <p><b>Who did it and on whose order</b> stands in the history beside every draft, version and withdrawal: the account is
 * the superadmin's, whom the installation names, and his name is followed by {@link #THROUGH_THE_COORDINATOR}.
 *
 * <p>This class is deliberately without a stereotype, so the portal itself never finds it.
 */
@ImportAutoConfiguration({ DataSourceAutoConfiguration.class, DataSourceTransactionManagerAutoConfiguration.class,
		JdbcTemplateAutoConfiguration.class, JdbcClientAutoConfiguration.class, TransactionAutoConfiguration.class,
		JacksonAutoConfiguration.class, FlywayAutoConfiguration.class })
@Import({ WhatTimeItIs.class, NoTextHoldsAZero.class, AWholeNumberIsWhole.class, PageWriteApi.class,
		PageTranslationApi.class, PageVersions.class, PageDrafts.class, PagesInBoxes.class, OneDraftAtATime.class, Translator.class,
		PageTranslationAllowance.class, AttemptsAtTheDoor.class })
/* The migrations that are written in Java are beans, and without them the schema of every server would read as ahead. */
@ComponentScan(basePackageClasses = BackendApplication.class, useDefaultFilters = false,
		includeFilters = @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = JavaMigration.class))
class PagesOnOrder {

	/** Written after the owner's name, and read by whoever may edit the pages: who entered it, beside whose order it was. */
	static final String THROUGH_THE_COORDINATOR = ", preko koordinatora";

	/** What is published was not reviewed as it stands now. */
	static final String IT_WAS_NOT_REVIEWED = "itWasNotReviewed";

	static final String THERE_IS_NO_SUCH_THING = "thereIsNoSuchThing";

	static final String THE_COMMAND_IS_NOT_KNOWN = "theCommandIsNotKnown";

	private static final String BOXES = "boxes";

	/** A command comes over no session, and no row of one ever has this number. Nothing of the pages reads it. */
	private static final long NO_SESSION = 0;

	/** What the routes answer 404 through. Nothing else is ever asked of it. */
	private static final HttpServletResponse NOBODY = (HttpServletResponse) Proxy.newProxyInstance(
			PagesOnOrder.class.getClassLoader(), new Class<?>[] { HttpServletResponse.class }, (proxy, method, sent) -> {
				throw new NoSuchThing();
			});

	private static final class NoSuchThing extends IOException {
	}

	private final PageWriteApi pages;

	private final PageTranslationApi translations;

	private final JdbcClient db;

	private final TheNamedSuperadmin named;

	private final ObjectMapper json;

	PagesOnOrder(PageWriteApi pages, PageTranslationApi translations, JdbcClient db,
			@Value("${btl.superadmin.email:}") String[] named, ObjectMapper json) {
		this.pages = pages;
		this.translations = translations;
		this.db = db;
		this.named = new TheNamedSuperadmin(named);
		/* A field that is misspelled is one that was left out, and here nobody sees a form with a hole in it. */
		this.json = json.rebuild().enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES).build();
	}

	/** Prints the answer as JSON, and ends with an error where the command was refused. */
	public static void main(String[] args) throws IOException {
		PrintStream out = System.out;
		System.setOut(System.err);

		try (ConfigurableApplicationContext portal = new SpringApplicationBuilder(PagesOnOrder.class)
				.web(WebApplicationType.NONE).bannerMode(Banner.Mode.OFF).logStartupInfo(false)
				.properties("logging.level.root=warn", "spring.datasource.hikari.minimum-idle=0").run()) {
			PagesOnOrder onOrder = portal.getBean(PagesOnOrder.class);
			Answer answer = onOrder.answerTo(args, System.in);

			/* Bytes, because a container has no locale and would print a question mark for every letter with a mark. */
			out.writeBytes((onOrder.json.writerWithDefaultPrettyPrinter().writeValueAsString(answer.body()) + "\n")
					.getBytes(StandardCharsets.UTF_8));
			out.flush();

			if (answer.status() >= 400) {
				throw new IllegalStateException("refused, " + answer.status());
			}
		}
		finally {
			System.setOut(out);
		}
	}

	@Bean
	static MemberOfAccount memberOfAccount(JdbcClient db) {
		return new MemberOfAccount(db) {

			@Override
			String nameOf(long account) {
				return super.nameOf(account) + THROUGH_THE_COORDINATOR;
			}
		};
	}

	/** The portal migrates when it is deployed. Here a schema that is behind or ahead of this code is an error. */
	@Bean
	static FlywayMigrationStrategy asItStands() {
		return flyway -> Flyway.configure().configuration(flyway.getConfiguration()).ignoreMigrationPatterns(new String[0])
				.load().validate();
	}

	record Answer(int status, Object body) {
	}

	/** @param reason one of the reasons of the routes, or of the three above */
	record No(String reason) {
	}

	/**
	 * @param was what stood, or null where there was nothing
	 * @param is  what stands now, or null where it was deleted
	 */
	record Difference(String section, String heading, String what, List<String> languages, PageWriteApi.Box was,
			PageWriteApi.Box is) {
	}

	/**
	 * Everything that changes, with the words on both sides.
	 *
	 * @param validFrom       the day it was looked at for, which one of the warnings depends on
	 * @param code            what {@code publish} asks for; null where this was not the review
	 * @param englishToReview the boxes whose English nobody has said he read, which is what publishing is refused for
	 */
	record Reviewed(String slug, long revision, int basedOn, int latest, String savedBy, LocalDate validFrom, String code,
			Pair titleWas, Pair title, List<Difference> differences, Renumbered renumbered, List<DateLine> datesTakenOut,
			List<String> englishToReview, List<Finding> refusals, int refusalsInAll, List<Finding> warnings,
			int warningsInAll) {

		private Reviewed with(String code) {
			return new Reviewed(slug, revision, basedOn, latest, savedBy, validFrom, code, titleWas, title, differences,
					renumbered, datesTakenOut, englishToReview, refusals, refusalsInAll, warnings, warningsInAll);
		}
	}

	/** @param material whether the change is one a reader is told is material; said each time, never assumed */
	record Beside(String note, Boolean material) {
	}

	/** @param sent what the command is handed, which only {@code save} and {@code publish} read */
	Answer answerTo(String[] args, InputStream sent) throws IOException {
		try {
			return switch (args.length == 0 ? "" : args[0] + " " + (args.length - 1)) {
				case "standing 0" -> new Answer(200, pages.standing());
				case "versions 1" -> of(pages.versionsOf(args[1], NOBODY));
				case "version 2" -> of(pages.version(args[1], Integer.parseInt(args[2]), BOXES, NOBODY));
				case "open 1" -> new Answer(200, toFillIn(draft(args[1], null)));
				case "save 1" -> changed(pages.save(owner(), args[1], BOXES, new WhatWasSent<>(() -> sent, json,
						PageWriteApi.TypedDraft.class), NOBODY));
				case "translate 3" -> of(translations.translate(owner(), args[1], BOXES, sent(new PageTranslationApi.ToTranslate(
						Long.valueOf(args[2]), args[3]), PageTranslationApi.ToTranslate.class), NOBODY));
				case "restore 3" -> changed(pages.restore(owner(), args[1], BOXES, sent(new PageWriteApi.Restored(
						Long.valueOf(args[2]), Integer.valueOf(args[3])), PageWriteApi.Restored.class), NOBODY));
				case "throw-away 2" -> of(pages.throwAway(args[1], Long.parseLong(args[2]), NOBODY));
				case "review 3" -> reviewed(args[1], Long.parseLong(args[2]), LocalDate.parse(args[3]));
				case "publish 4" -> published(args[1], Long.parseLong(args[2]), LocalDate.parse(args[3]), args[4], sent);
				case "withdraw 2" -> of(pages.withdraw(owner(), args[1], Integer.parseInt(args[2]), NOBODY));
				default -> no(400, THE_COMMAND_IS_NOT_KNOWN);
			};
		}
		catch (NoSuchThing none) {
			return no(404, THERE_IS_NO_SUCH_THING);
		}
		catch (NumberFormatException | DateTimeException misspelled) {
			return no(400, THE_COMMAND_IS_NOT_KNOWN);
		}
	}

	private static Answer no(int status, String reason) {
		return new Answer(status, new No(reason));
	}

	private static Answer of(ResponseEntity<?> answered) {
		return new Answer(answered.getStatusCode().value(), answered.getBody());
	}

	/**
	 * The one superadmin this installation names, by an address that is confirmed: the owner, on whose order everything
	 * here is done. With none or with more than one it is not known whose order it is, and nothing is written.
	 */
	private WhoIsAsking.Member owner() {
		List<WhoIsAsking.Member> owners = db.sql("select a.id, r.code, a.email from account a join role r on r.id = a.role_id"
						+ " where a.email_confirmed_at is not null")
				.query((row, at) -> named.covers(row.getString(3), true)
						? new WhoIsAsking.Member(row.getLong(1), row.getString(2), NO_SESSION) : null)
				.list().stream().filter(one -> one != null).toList();

		if (owners.size() != 1) {
			throw new IllegalStateException("this installation names " + owners.size() + " superadmins with an account");
		}

		return owners.getFirst();
	}

	/** What a command says in its arguments, handed over as the body the route reads. */
	private <T> WhatWasSent<T> sent(T body, Class<T> type) {
		return new WhatWasSent<>(() -> new ByteArrayInputStream(json.writeValueAsBytes(body)), json, type);
	}

	private PageWriteApi.DraftInBoxes draft(String slug, LocalDate validFrom) throws IOException {
		return (PageWriteApi.DraftInBoxes) pages.draft(slug, validFrom, BOXES, NOBODY).getBody();
	}

	/** The draft as {@code save} takes it back, with nothing said of any English text. */
	private static PageWriteApi.TypedDraft toFillIn(PageWriteApi.DraftInBoxes draft) {
		return new PageWriteApi.TypedDraft(draft.revision(), draft.basedOn(), draft.title(), null, draft.boxes().stream()
				.map(box -> new PageWriteApi.TypedBox(box.key(), box.level(), box.gallery(), box.sr(), box.en(),
						PageWriteApi.NOT_SAID, box.englishOrigin())).toList());
	}

	/** A draft that was kept now, shown as a review shows it but without the code of one. */
	private Answer changed(ResponseEntity<?> answered) throws IOException {
		return answered.getBody() instanceof PageWriteApi.DraftInBoxes draft
				? new Answer(200, besideWhatStood(draft, null)) : of(answered);
	}

	private Answer reviewed(String slug, long revision, LocalDate validFrom) throws IOException {
		PageWriteApi.DraftInBoxes draft = draft(slug, validFrom);

		if (draft.revision() == 0 || draft.revision() != revision) {
			return new Answer(409, new PageWriteApi.Refused(PageWriteApi.THE_DRAFT_HAS_MOVED_ON, draft.revision(),
					draft.latest(), null, null, null));
		}

		Reviewed reviewed = besideWhatStood(draft, validFrom);

		return new Answer(200, reviewed.with(codeOf(json.writeValueAsString(reviewed))));
	}

	/** Not a secret: it says which review this was, and is worked out again from what stands. */
	private static String codeOf(String shown) {
		return SecretToken.hashOf(shown).substring(0, 12);
	}

	private Reviewed besideWhatStood(PageWriteApi.DraftInBoxes draft, LocalDate validFrom) throws IOException {
		PageWriteApi.WholeVersionInBoxes from = (PageWriteApi.WholeVersionInBoxes) pages.version(draft.slug(), draft.basedOn(),
				BOXES, NOBODY).getBody();
		Map<String, PageWriteApi.Box> was = byKey(from.boxes());
		Map<String, PageWriteApi.Box> is = byKey(draft.boxes());

		return new Reviewed(draft.slug(), draft.revision(), draft.basedOn(), draft.latest(), draft.savedBy(), validFrom, null,
				from.title(), draft.title(), draft.changes().stream()
						.map(one -> new Difference(one.section(), one.heading(), one.what(), one.languages(),
								was.get(one.section()), is.get(one.section()))).toList(),
				draft.renumbered(), draft.datesTakenOut(), draft.boxes().stream().filter(box -> !box.englishReviewed())
						.map(PageWriteApi.Box::key).toList(),
				draft.refusals(), draft.refusalsInAll(), draft.warnings(), draft.warningsInAll());
	}

	private static Map<String, PageWriteApi.Box> byKey(List<PageWriteApi.Box> boxes) {
		return boxes.stream().collect(Collectors.toMap(PageWriteApi.Box::key, Function.identity()));
	}

	private Answer published(String slug, long revision, LocalDate validFrom, String code, InputStream sent) throws IOException {
		Answer now = reviewed(slug, revision, validFrom);

		if (!(now.body() instanceof Reviewed reviewed)) {
			return now;
		}

		if (!reviewed.code().equals(code)) {
			return no(409, IT_WAS_NOT_REVIEWED);
		}

		Beside beside = new WhatWasSent<>(() -> sent, json, Beside.class).read();

		if (beside == null || beside.material() == null) {
			return no(400, PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		}

		return of(pages.publish(owner(), slug, BOXES, sent(new PageWriteApi.ToPublish(revision, validFrom, beside.note(),
				beside.material()), PageWriteApi.ToPublish.class), NOBODY));
	}
}
