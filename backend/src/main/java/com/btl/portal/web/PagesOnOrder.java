package com.btl.portal.web;

import com.btl.portal.BackendApplication;
import com.btl.portal.WhatTimeItIs;
import com.btl.portal.domain.page.PageBoxesChecks.Renumbered;
import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.DateLine;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.rights.TheNamedSuperadmin;
import com.btl.portal.domain.token.SecretToken;
import jakarta.servlet.http.HttpServletResponse;
import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.exception.FlywayValidateException;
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
import tools.jackson.databind.json.JsonMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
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
 * to come into force, with the note and the mark that will be kept beside the version, and gives a code made of exactly
 * that. {@code publish} works the same out again and asks for the code, so another draft, another version under it, another
 * day or another note needs another review. The second half of the code is made of what a version keeps, so a
 * {@code publish} that is repeated after it was interrupted is told that it is published and as which number.
 *
 * <p><b>A draft that stands is not taken over unsaid.</b> {@code open} names whose it is and since when and goes no
 * further until it is told {@link #TAKE_OVER}. So do {@code save}, {@code restore} and {@code throw-away} over a draft
 * that was not entered through this command, whatever revision they name. Whose draft was written over stays beside the
 * new one and in its review; a draft that is thrown away leaves nothing behind.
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

	/** A draft stands that the command would take over or delete, and it was not told to. */
	static final String THERE_IS_A_DRAFT = "thereIsADraft";

	/** The last word of a command that says the draft that stands is to be taken over. */
	static final String TAKE_OVER = "take-over";

	static final String IT_IS_ALREADY_PUBLISHED = "itIsAlreadyPublished";

	/** No superadmin is named with a confirmed account, or more than one, so it is not known on whose order this is. */
	static final String THE_OWNER_IS_NOT_NAMED_ONCE = "theOwnerIsNotNamedOnce";

	static final String THE_SCHEMA_IS_NOT_OF_THIS_IMAGE = "theSchemaIsNotOfThisImage";

	static final String THE_DATABASE_DOES_NOT_ANSWER = "theDatabaseDoesNotAnswer";

	/** Anything else; what it was is in the errors beside the answer, and {@code versions} says what was written. */
	static final String THE_COMMAND_FAILED = "theCommandFailed";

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

	private static final class NoOwner extends RuntimeException {

		private NoOwner(String said) {
			super(said);
		}
	}

	private final PageWriteApi pages;

	private final PageDrafts drafts;

	private final PageTranslationApi translations;

	private final JdbcClient db;

	private final TheNamedSuperadmin named;

	private final ObjectMapper json;

	PagesOnOrder(PageWriteApi pages, PageTranslationApi translations, PageDrafts drafts, JdbcClient db,
			@Value("${btl.superadmin.email:}") String[] named, ObjectMapper json) {
		this.drafts = drafts;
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

		try {
			Printed printed;

			try {
				printed = run(args);
			}
			catch (Throwable failed) {
				/* The portal did not start or the command broke off: that is said in the same place as a refusal. */
				print(out, JsonMapper.builder().build(), new No(reasonOf(failed)));
				throw failed;
			}

			out.writeBytes(printed.answer());
			out.flush();

			if (printed.status() >= 400) {
				throw new IllegalStateException("refused, " + printed.status());
			}
		}
		finally {
			System.setOut(out);
		}
	}

	private record Printed(int status, byte[] answer) {
	}

	private static Printed run(String[] args) throws IOException {
		try (ConfigurableApplicationContext portal = new SpringApplicationBuilder(PagesOnOrder.class)
				.web(WebApplicationType.NONE).bannerMode(Banner.Mode.OFF).logStartupInfo(false)
				.properties("logging.level.root=warn", "spring.datasource.hikari.minimum-idle=0").run()) {
			PagesOnOrder onOrder = portal.getBean(PagesOnOrder.class);
			Answer answer = onOrder.answerTo(args, System.in);

			if (answer.said() != null) {
				System.err.println(answer.said());
			}

			return new Printed(answer.status(), bytesOf(onOrder.json, answer.body()));
		}
	}

	/* Bytes, because a container has no locale and would print a question mark for every letter with a mark. */
	private static byte[] bytesOf(ObjectMapper json, Object answer) {
		return (json.writerWithDefaultPrettyPrinter().writeValueAsString(answer) + "\n").getBytes(StandardCharsets.UTF_8);
	}

	private static void print(PrintStream out, ObjectMapper json, Object answer) {
		out.writeBytes(bytesOf(json, answer));
		out.flush();
	}

	/** Which of the reasons a failure is, by what stands anywhere under it. */
	static String reasonOf(Throwable failed) {
		for (Throwable one = failed; one != null; one = one.getCause()) {
			if (one instanceof FlywayValidateException) {
				return THE_SCHEMA_IS_NOT_OF_THIS_IMAGE;
			}

			/* A connection that was refused, a password, a database that is not there, a server that is going down. */
			if (one instanceof SQLException refused && String.valueOf(refused.getSQLState()).matches("(08|28|3D|57).*")) {
				return THE_DATABASE_DOES_NOT_ANSWER;
			}
		}

		return THE_COMMAND_FAILED;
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

	/** @param said what is printed with the errors, beside the answer and not in it; null where there is nothing */
	record Answer(int status, Object body, String said) {

		Answer(int status, Object body) {
			this(status, body, null);
		}
	}

	/** @param reason one of the reasons of the routes, or of those above */
	record No(String reason) {
	}

	record ThereIsADraft(String reason, long revision, String savedBy, Instant savedAt) {
	}

	/** @param standing how that version stands today: it may be a publication that another one has followed since */
	record AlreadyPublished(String reason, int number, String standing, LocalDate validFrom, Instant publishedAt,
			String publishedBy) {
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
	 * @param savedAt         when the draft was saved, by {@code savedBy}
	 * @param found           whose draft was written over from the server to make this one, or null
	 * @param validFrom       the day it was looked at for, which one of the warnings depends on
	 * @param note            what will be kept beside the version, as it was sent; null where this was not the review
	 * @param material        likewise
	 * @param code            what {@code publish} asks for; null where this was not the review
	 * @param englishToReview the boxes whose English nobody has said he read, which is what publishing is refused for
	 */
	record Reviewed(String slug, long revision, int basedOn, int latest, String savedBy, Instant savedAt,
			PageDrafts.Found found, LocalDate validFrom, String note, Boolean material, String code, Pair titleWas, Pair title,
			List<Difference> differences, Renumbered renumbered, List<DateLine> datesTakenOut, List<String> englishToReview,
			List<Finding> refusals, int refusalsInAll, List<Finding> warnings, int warningsInAll) {

		private Reviewed with(String code) {
			return new Reviewed(slug, revision, basedOn, latest, savedBy, savedAt, found, validFrom, note, material, code,
					titleWas, title, differences, renumbered, datesTakenOut, englishToReview, refusals, refusalsInAll, warnings,
					warningsInAll);
		}
	}

	/** @param material whether the change is one a reader is told is material; said each time, never assumed */
	record Beside(String note, Boolean material) {
	}

	/** @param sent what the command is handed, which only {@code save}, {@code review} and {@code publish} read */
	Answer answerTo(String[] args, InputStream sent) throws IOException {
		try {
			return switch (args.length == 0 ? "" : args[0] + " " + (args.length - 1)) {
				case "standing 0" -> new Answer(200, pages.standing());
				case "versions 1" -> of(pages.versionsOf(args[1], NOBODY));
				case "version 2" -> of(pages.version(args[1], Integer.parseInt(args[2]), BOXES, NOBODY));
				case "open 1" -> opened(args[1], false);
				case "open 2" -> told(args[2], () -> opened(args[1], true));
				case "save 1" -> saved(args[1], false, sent);
				case "save 2" -> told(args[2], () -> saved(args[1], true, sent));
				case "translate 3" -> of(translations.translate(owner(), args[1], BOXES, sent(new PageTranslationApi.ToTranslate(
						Long.valueOf(args[2]), args[3]), PageTranslationApi.ToTranslate.class), NOBODY));
				case "restore 3" -> restored(args[1], Long.parseLong(args[2]), Integer.parseInt(args[3]), false);
				case "restore 4" -> told(args[4], () -> restored(args[1], Long.parseLong(args[2]), Integer.parseInt(args[3]), true));
				case "throw-away 2" -> thrownAway(args[1], Long.parseLong(args[2]), false);
				case "throw-away 3" -> told(args[3], () -> thrownAway(args[1], Long.parseLong(args[2]), true));
				case "review 3" -> reviewed(args[1], Long.parseLong(args[2]), LocalDate.parse(args[3]), sent);
				case "publish 4" -> published(args[1], Long.parseLong(args[2]), LocalDate.parse(args[3]), args[4], sent);
				case "withdraw 2" -> of(pages.withdraw(owner(), args[1], Integer.parseInt(args[2]), NOBODY));
				default -> no(400, THE_COMMAND_IS_NOT_KNOWN);
			};
		}
		catch (NoSuchThing none) {
			return no(404, THERE_IS_NO_SUCH_THING);
		}
		catch (NoOwner unknown) {
			return new Answer(409, new No(THE_OWNER_IS_NOT_NAMED_ONCE), unknown.getMessage());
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
			throw new NoOwner("this installation names " + owners.size() + " superadmins with an account");
		}

		return owners.getFirst();
	}

	private Answer opened(String slug, boolean takeOver) throws IOException {
		PageWriteApi.DraftInBoxes draft = draft(slug, null);

		if (draft.revision() == 0) {
			return new Answer(200, toFillIn(draft));
		}

		if (!takeOver) {
			return thereIsADraft(draft.revision(), draft.savedBy(), draft.savedAt());
		}

		return new Answer(200, toFillIn(draft), takingOver(draft.revision(), draft.savedBy(), draft.savedAt()));
	}

	private interface Command {

		Answer answer() throws IOException;
	}

	/** A command with one word more than it needs, which may only be {@link #TAKE_OVER}. */
	private static Answer told(String word, Command command) throws IOException {
		return TAKE_OVER.equals(word) ? command.answer() : no(400, THE_COMMAND_IS_NOT_KNOWN);
	}

	private static Answer thereIsADraft(long revision, String savedBy, Instant savedAt) {
		return new Answer(409, new ThereIsADraft(THERE_IS_A_DRAFT, revision, savedBy, savedAt));
	}

	private static String takingOver(long revision, String savedBy, Instant savedAt) {
		return "taking over the draft " + revision + " that " + savedBy + " saved at " + savedAt;
	}

	/**
	 * A command that writes over the draft of this page or deletes it. Where somebody else's stands it is named and
	 * nothing is done until the command is told to take it over. The revision it names is still asked by the route, so
	 * what is taken over is the draft that was named and no later one.
	 */
	private Answer overAnothers(String slug, boolean takeOver, Command write) throws IOException {
		Optional<PageDrafts.Whose> another = pageAt(slug).flatMap(drafts::whose)
				.filter(one -> !one.savedBy().endsWith(THROUGH_THE_COORDINATOR));

		if (another.isPresent() && !takeOver) {
			return thereIsADraft(another.get().revision(), another.get().savedBy(), another.get().savedAt());
		}

		Answer answered = write.answer();

		return another.isPresent() && answered.status() < 300 ? new Answer(answered.status(), answered.body(),
				takingOver(another.get().revision(), another.get().savedBy(), another.get().savedAt())) : answered;
	}

	private Optional<Long> pageAt(String slug) {
		return db.sql("select id from static_page where slug = ?").param(slug).query(Long.class).optional();
	}

	/** A write of a new draft, with whose draft it was written over kept beside it. */
	private Answer keepingWhatWasFound(String slug, Write write) throws IOException {
		/* Read before the write, which writes it away; where the draft moves in between, the write is refused. */
		Optional<PageDrafts.Found> found = pageAt(slug)
				.flatMap(page -> drafts.aboutToBeWrittenOver(page, THROUGH_THE_COORDINATOR));
		ResponseEntity<?> answered = write.answer();

		if (answered.getBody() instanceof PageWriteApi.DraftInBoxes draft) {
			found.ifPresent(one -> drafts.keepFound(draft.revision(), one));
		}

		return changed(answered);
	}

	private interface Write {

		ResponseEntity<?> answer() throws IOException;
	}

	private Answer saved(String slug, boolean takeOver, InputStream sent) throws IOException {
		WhoIsAsking.Member by = owner();

		return overAnothers(slug, takeOver, () -> keepingWhatWasFound(slug, () -> pages.save(by, slug, BOXES,
				new WhatWasSent<>(() -> sent, json, PageWriteApi.TypedDraft.class), NOBODY)));
	}

	private Answer restored(String slug, long revision, int number, boolean takeOver) throws IOException {
		WhoIsAsking.Member by = owner();

		return overAnothers(slug, takeOver, () -> keepingWhatWasFound(slug, () -> pages.restore(by, slug, BOXES,
				sent(new PageWriteApi.Restored(revision, number), PageWriteApi.Restored.class), NOBODY)));
	}

	/** Nothing keeps a trace of a draft that is deleted, and still it is deleted on somebody's order. */
	private Answer thrownAway(String slug, long revision, boolean takeOver) throws IOException {
		owner();

		return overAnothers(slug, takeOver, () -> of(pages.throwAway(slug, revision, NOBODY)));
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
				? new Answer(200, besideWhatStood(draft, null, new Beside(null, null))) : of(answered);
	}

	private Answer reviewed(String slug, long revision, LocalDate validFrom, InputStream sent) throws IOException {
		Beside beside = beside(sent);

		return beside == null ? no(400, PageWriteApi.THE_FORM_IS_NOT_COMPLETE) : reviewed(slug, revision, validFrom, beside);
	}

	/** What is said beside a version, or null where it is not whole. */
	private Beside beside(InputStream sent) throws IOException {
		Beside beside = new WhatWasSent<>(() -> sent, json, Beside.class).read();

		return beside == null || beside.material() == null ? null : beside;
	}

	private Answer reviewed(String slug, long revision, LocalDate validFrom, Beside beside) throws IOException {
		PageWriteApi.DraftInBoxes draft = draft(slug, validFrom);

		if (draft.revision() == 0 || draft.revision() != revision) {
			return new Answer(409, new PageWriteApi.Refused(PageWriteApi.THE_DRAFT_HAS_MOVED_ON, draft.revision(),
					draft.latest(), null, null, null));
		}

		Reviewed reviewed = besideWhatStood(draft, validFrom, beside);

		return new Answer(200, reviewed.with(codeOf(json.writeValueAsString(reviewed)) + "-"
				+ codeOfWhatIsKept(slug, validFrom, beside.note(), beside.material(), draft.title(), draft.sections())));
	}

	/**
	 * Of what a version keeps and nothing else, so that it can be worked out of a draft before it is published and of the
	 * version afterwards: the page, the day, what is said beside it and the words as a reader gets them.
	 */
	private String codeOfWhatIsKept(String slug, LocalDate validFrom, String note, boolean material, Pair title,
			List<Section> sections) {
		List<Object> kept = new ArrayList<>(List.of(slug, String.valueOf(validFrom),
				String.valueOf(PageWriteApi.noteOf(note)), material, title));
		sections.forEach(section -> kept.add(
				List.of(section.key(), String.valueOf(section.gallery()), section.sr(), section.en())));

		return codeOf(json.writeValueAsString(kept));
	}

	/** The version that was published of what this code was made of, the last one first; a withdrawn one is none. */
	private Optional<Answer> alreadyPublished(String slug, String code) throws IOException {
		String kept = code.substring(code.indexOf('-') + 1);

		for (Object one : (List<?>) pages.versionsOf(slug, NOBODY).getBody()) {
			PageWriteApi.VersionInBrief brief = (PageWriteApi.VersionInBrief) one;
			PageWriteApi.WholeVersion whole = (PageWriteApi.WholeVersion) pages.version(slug, brief.number(), null, NOBODY)
					.getBody();

			if (brief.withdrawnAt() == null && kept.equals(codeOfWhatIsKept(slug, brief.validFrom(), brief.note(),
					brief.material(), whole.title(), whole.sections()))) {
				return Optional.of(new Answer(409, new AlreadyPublished(IT_IS_ALREADY_PUBLISHED, brief.number(),
						brief.standing(), brief.validFrom(), brief.publishedAt(), brief.publishedBy())));
			}
		}

		return Optional.empty();
	}

	/** Not a secret: it says which review this was, and is worked out again from what stands. */
	private static String codeOf(String shown) {
		return SecretToken.hashOf(shown).substring(0, 12);
	}

	private Reviewed besideWhatStood(PageWriteApi.DraftInBoxes draft, LocalDate validFrom, Beside beside) throws IOException {
		PageWriteApi.WholeVersionInBoxes from = (PageWriteApi.WholeVersionInBoxes) pages.version(draft.slug(), draft.basedOn(),
				BOXES, NOBODY).getBody();
		Map<String, PageWriteApi.Box> was = byKey(from.boxes());
		Map<String, PageWriteApi.Box> is = byKey(draft.boxes());

		return new Reviewed(draft.slug(), draft.revision(), draft.basedOn(), draft.latest(), draft.savedBy(), draft.savedAt(),
				drafts.foundBeside(draft.revision()).orElse(null), validFrom, beside.note(), beside.material(), null,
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
		Beside beside = beside(sent);

		if (beside == null) {
			return no(400, PageWriteApi.THE_FORM_IS_NOT_COMPLETE);
		}

		Answer now = reviewed(slug, revision, validFrom, beside);

		if (now.body() instanceof Reviewed reviewed) {
			if (!reviewed.code().equals(code)) {
				return no(409, IT_WAS_NOT_REVIEWED);
			}

			now = of(pages.publish(owner(), slug, BOXES, sent(new PageWriteApi.ToPublish(revision, validFrom, beside.note(),
					beside.material()), PageWriteApi.ToPublish.class), NOBODY));
		}

		/* The draft has moved on: it may be that this very publication is what moved it, before the answer got lost or while
		   it waited for the row. */
		return now.body() instanceof PageWriteApi.Refused refused && PageWriteApi.THE_DRAFT_HAS_MOVED_ON.equals(refused.reason())
				? alreadyPublished(slug, code).orElse(now) : now;
	}
}
