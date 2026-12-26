package com.btl.portal.web;

import com.btl.portal.domain.page.PageBoxes;
import com.btl.portal.domain.page.PageBoxesChecks;
import com.btl.portal.domain.page.PageBoxesChecks.Renumbered;
import com.btl.portal.domain.page.PageDraft;
import com.btl.portal.domain.page.PageDraftChecks;
import com.btl.portal.domain.page.PageDraftChecks.Finding;
import com.btl.portal.domain.page.PageDraftChecks.Findings;
import com.btl.portal.domain.page.PageOutline;
import com.btl.portal.domain.page.PageText;
import com.btl.portal.domain.page.PageText.Change;
import com.btl.portal.domain.page.PageText.DateLine;
import com.btl.portal.domain.page.PageText.Pair;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Undated;
import com.btl.portal.domain.page.PageText.Words;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * THE WRITTEN PAGES AS THEY ARE EDITED: ONE DRAFT A PAGE, AND EVERY PUBLISHED VERSION KEPT.
 *
 * <p><b>Whose decision.</b> Owner, 23.12.2026: „Zelim da i staticne strane mogu da se uređuju i online.” For all of the
 * pages, the rulebook and the two legal texts among them, he chose between the outcomes offered that he edits them
 * himself, with a draft nobody else sees, the differences from the text in force read before publishing, and every
 * published version kept with its day and possible to bring back. Nobody checks a text before it is published, and he
 * accepted that; {@link PageDraftChecks} is what stands in that place.
 *
 * <p><b>What this server says and what it leaves to the screen.</b> It answers with facts (what changed, whether the
 * English was read again, whether a day is typed in the text, that the rulebook would change during its season) and
 * refuses only what cannot be published. What is said to a reader about any of them is the screen's.
 *
 * <p><b>Two people, or one with two devices.</b> Every save, restoring and publication names the {@code revision} it was
 * made from, a number no other draft ever had (V129), and is refused with 409 when the draft has moved on; the answer
 * says where it is now, nothing is written, and what the writer holds in his hands is still his. The row of the page is
 * locked first in every write, so of two at one instant the second one is asked after the first is done. What a text is
 * asked takes as long as the text is, so it is asked while the row is free: the text of a revision never changes, and that
 * the draft still stands at that revision is asked again under the lock.
 *
 * <p><b>One instant a request.</b> A publication and a withdrawal read the clock once and take both the day and the
 * moment that is written down from it. Read twice, the two could stand on the two sides of midnight, and V129 refuses a
 * version that comes into force on a day before the one it was published on.
 *
 * <p><b>Box by box, since 25.12.2026.</b> With {@code ?as=boxes} a draft and a version are read, saved and published as
 * {@link PageBoxes}: an article of the rulebook is a box, and the portal writes the numbers and the signature. Without it
 * everything is as it was, and the two forms open each other's drafts ({@link PagesInBoxes}).
 *
 * <p><b>The words of a draft are in no log.</b> Everything PostgreSQL would refuse is refused before it is sent there,
 * because its message quotes the row it refused. The routes are behind the right over the pages: 401 for a visitor and
 * 404 for a member without it (ADL A8).
 */
@RestController
class PageWriteApi {

	static final String THE_FORM_IS_NOT_COMPLETE = "theFormIsNotComplete";

	static final String THE_HEADING_IS_TOO_LONG = "theHeadingIsTooLong";

	static final String THE_SECTION_IS_TOO_LONG = "theSectionIsTooLong";

	static final String THERE_ARE_TOO_MANY_SECTIONS = "thereAreTooManySections";

	static final String THE_PAGE_IS_TOO_LONG = "thePageIsTooLong";

	static final String THE_NOTE_IS_TOO_LONG = "theNoteIsTooLong";

	/** The draft is not the one the writer has in front of him: saved from elsewhere, published, or thrown away. */
	static final String THE_DRAFT_HAS_MOVED_ON = "theDraftHasMovedOn";

	/** A version was published, or withdrawn, after the one the draft was written from. */
	static final String THERE_IS_ANOTHER_LATEST_VERSION = "thereIsAnotherLatestVersion";

	static final String THE_DRAFT_CANNOT_BE_PUBLISHED = "theDraftCannotBePublished";

	static final String NOTHING_IS_DIFFERENT = "nothingIsDifferent";

	/**
	 * The rulebook changes while its season lasts, and nothing says why. Owner, 23.12.2026, who accepted the plan: „Portal
	 * upozori i traži belešku sa razlogom, ali pušta.”
	 */
	static final String THE_RULEBOOK_NEEDS_A_REASON = "theRulebookNeedsAReason";

	static final String THE_DAY_HAS_PASSED = "theDayHasPassed";

	static final String THE_DAY_IS_TOO_FAR = "theDayIsTooFar";

	/** A version is scheduled for a later day; it is withdrawn first, or this one comes into force with it or after. */
	static final String A_LATER_VERSION_IS_SCHEDULED = "aLaterVersionIsScheduled";

	static final String THE_VERSION_IS_IN_FORCE = "theVersionIsInForce";

	/* The ceilings. The longest page today is the rulebook: 19 sections, the longest heading 49 characters, the longest
	   section 4445, the page 44 000 in both languages together. Each of these is several times that. */
	static final int A_HEADING_AT_MOST = 150;

	static final int A_SECTION_AT_MOST = 20_000;

	static final int SECTIONS_AT_MOST = 60;

	/** The rulebook has 87, the sections among them, of which there are no more than above. */
	static final int BOXES_AT_MOST = 300;

	/** Of both languages together, so that a whole page fits under {@link NoBodyIsLargerThan} in any letters. */
	static final int A_PAGE_AT_MOST = 200_000;

	static final int A_NOTE_AT_MOST = 300;

	/** The writer pressed „Pregledano”, or left the English as it is, over exactly the words he sends. */
	static final String SAID = "said";

	/** He did not. The mark stays where neither text is another, and where the two are published as reviewed. */
	static final String NOT_SAID = "no";

	/** The shape V129 holds the key of a section to. The screen makes one for a section it adds. */
	private static final Pattern A_KEY = Pattern.compile("[a-z0-9-]{1,40}");

	private final JdbcClient db;

	private final PageVersions versions;

	private final MemberOfAccount memberOfAccount;

	private final PageDrafts drafts;

	private final OneDraftAtATime drafting;

	private final Clock clock;

	private final TransactionTemplate transaction;

	private final PagesInBoxes inBoxes;

	PageWriteApi(JdbcClient db, PageVersions versions, PageDrafts drafts, MemberOfAccount memberOfAccount,
			Clock clock, TransactionTemplate transaction, OneDraftAtATime drafting, PagesInBoxes inBoxes) {
		this.inBoxes = inBoxes;
		this.drafting = drafting;
		this.transaction = transaction;
		this.db = db;
		this.versions = versions;
		this.memberOfAccount = memberOfAccount;
		this.drafts = drafts;
		this.clock = clock;
	}

	/**
	 * A refusal, with what the writer has to know to go on.
	 *
	 * @param revision  where the draft stands now, 0 where there is none; null where the refusal is not about it
	 * @param latest    the number of the last version, or of the one that is in the way
	 * @param validFrom the day that version comes into force, or null
	 * @param refusals  what stops the draft from being published, only for {@link #THE_DRAFT_CANNOT_BE_PUBLISHED}
	 */
	record Refused(String reason, Long revision, Integer latest, LocalDate validFrom, List<Finding> refusals,
			Integer refusalsInAll) {
	}

	/**
	 * A section as the screen sends it. Whatever is left out is empty, except what the writer says of the English: a screen
	 * that does not say it is refused, because every answer that could be given in its place would be a guess.
	 *
	 * @param englishRead {@link #SAID} or {@link #NOT_SAID}, of the four texts that stand beside it here and of no others
	 */
	record TypedSection(String key, String gallery, Words sr, Words en, String englishRead, String englishOrigin) {
	}

	/** What a box is. An article belongs to the last section before it. */
	enum Level {

		@JsonProperty("section")
		SECTION,

		@JsonProperty("article")
		ARTICLE
	}

	/** A box as the screen sends it: a section or an article without its number, and in the text a reference as a key. */
	record TypedBox(String key, Level level, String gallery, Words sr, Words en, String englishRead, String englishOrigin) {

		private TypedSection words() {
			return new TypedSection(key, gallery, sr, en, englishRead, englishOrigin);
		}
	}

	/**
	 * @param revision the draft this was written from, 0 where there was none
	 * @param basedOn  the number of the version it was written from. Any version of the page may be named: a text written
	 *                 from an older one is kept, and only publishing it asks for the last
	 * @param sections section by section, with every number typed
	 * @param boxes    box by box, where the draft is sent so
	 */
	record TypedDraft(Long revision, Integer basedOn, Pair title, List<TypedSection> sections, List<TypedBox> boxes) {

		/** The draft as it is asked for; of one that is sent section by section the boxes are not looked at. */
		private TypedDraft in(boolean asBoxes) {
			return asBoxes ? withBoxesAsSections() : new TypedDraft(revision, basedOn, title, sections, null);
		}

		/** The same draft with a box in the place of a section, or null where it has something that is neither. */
		private TypedDraft withBoxesAsSections() {
			boolean whole = boxes != null && boxes.stream().allMatch(box -> box != null && box.level() != null)
					&& (boxes.isEmpty() || boxes.getFirst().level() == Level.SECTION);

			return whole ? new TypedDraft(revision, basedOn, title, boxes.stream().map(TypedBox::words).toList(), boxes) : null;
		}

		private Set<String> articles() {
			return boxes.stream().filter(box -> box.level() == Level.ARTICLE).map(TypedBox::key).collect(Collectors.toSet());
		}
	}

	record Restored(Long revision, Integer number) {
	}

	/** @param validFrom the day it comes into force, today where nothing is sent */
	record ToPublish(Long revision, LocalDate validFrom, String note, Boolean material) {
	}

	record Brief(int number, Instant publishedAt, String publishedBy, LocalDate validFrom) {
	}

	record DraftInBrief(long revision, Instant savedAt, String savedBy, int basedOn, boolean behind, int changed,
			int englishToReview) {
	}

	/**
	 * One page in the list of the screen „Strane”.
	 *
	 * @param scheduled the last version where it has not come into force yet, or null
	 * @param draft     null where there is none
	 */
	record PageInBrief(String slug, String title, int sections, int articles, Brief inForce, Brief scheduled,
			DraftInBrief draft) {
	}

	/**
	 * The draft as it stands, or as it would begin.
	 *
	 * @param revision     0 where nothing has been saved and this is only where a draft would begin
	 * @param basedOn      the version it was written from
	 * @param latest       the last version; a draft written from any other has to be brought up to it before it is
	 *                     published, by reading what changed and saving it with this number
	 * @param datesTakenOut the lines „Poslednja izmena: …” that stood at the end of the version and were taken out when
	 *                      the draft began, because the day of a version is a fact the portal keeps
	 * @param suggestedFrom the day the screen offers for it to come into force ({@link PageDraftChecks#suggestedFrom})
	 * @param changes      the title and then section by section, from the version the draft is based on
	 */
	record Draft(String slug, long revision, int basedOn, int latest, Instant savedAt, String savedBy, Pair title,
			List<Section> sections, List<DateLine> datesTakenOut, List<Change> changes, List<Finding> refusals,
			int refusalsInAll, List<Finding> warnings, int warningsInAll, LocalDate suggestedFrom) {
	}

	/** @param number the one the portal writes for it, or null on a page without numbers */
	record Box(String key, Level level, Integer number, String gallery, Words sr, Words en, boolean englishReviewed,
			String englishOrigin) {

		private static List<Box> of(PageBoxes page) {
			Map<String, Integer> numbers = page.numbers();

			return page.text().sections().stream().map(box -> new Box(box.key(),
					page.isAnArticle(box.key()) ? Level.ARTICLE : Level.SECTION, numbers.get(box.key()), box.gallery(), box.sr(),
					box.en(), box.englishReviewed(), box.englishOrigin())).toList();
		}
	}

	/**
	 * The same draft box by box. What is found and what is changed is said of a box by its key.
	 *
	 * @param sections   the page as a reader would get it, put together: the numbers, the references and the signature in it
	 * @param renumbered what has another number than in the version, by itself
	 */
	record DraftInBoxes(String slug, long revision, int basedOn, int latest, Instant savedAt, String savedBy, Pair title,
			List<Box> boxes, List<Section> sections, List<DateLine> datesTakenOut, List<Change> changes, Renumbered renumbered,
			List<Finding> refusals, int refusalsInAll, List<Finding> warnings, int warningsInAll, LocalDate suggestedFrom) {
	}

	record PublishedVersion(int number, LocalDate validFrom, List<Finding> warnings, int warningsInAll) {
	}

	/** @param standing one of {@code inForce}, {@code scheduled}, {@code past}, {@code withdrawn} */
	record VersionInBrief(int number, String standing, Instant publishedAt, String publishedBy, LocalDate validFrom,
			String note, boolean material, Instant withdrawnAt, String withdrawnBy) {
	}

	record WholeVersion(VersionInBrief version, Pair title, List<Section> sections) {
	}

	record WholeVersionInBoxes(VersionInBrief version, Pair title, List<Box> boxes) {
	}

	/** The four pages and how each of them stands. */
	@GetMapping("/api/pages/standing")
	@RightIsNeeded("entity:pages")
	List<PageInBrief> standing() {
		return drafting.inTurn(turn -> db.sql("select id, slug from static_page order by id")
				.query((row, at) -> standingOf(row.getLong(1), row.getString(2), turn)).list());
	}

	private PageInBrief standingOf(long page, String slug, OneDraftAtATime.Turn turn) {
		PageVersions.Version latest = versions.latest(page);
		PageVersions.Version inForce = versions.inForce(page);
		PageText text = versions.textOf(inForce.id());
		DraftInBrief draft = drafts.of(page, turn).map(one -> {
			int changed = one.articles() == null ? one.text().changesFrom(versions.textOf(one.basedOn().id())).size()
					: PageBoxesChecks.changesFrom(inBoxes.of(slug, one.basedOn()).boxes(), PagesInBoxes.boxesOf(slug, one)).size();

			return new DraftInBrief(one.revision(), one.savedAt(), one.savedBy(), one.basedOn().number(),
					one.basedOn().number() != latest.number(), changed,
					(int) one.text().sections().stream().filter(section -> !section.englishReviewed()).count());
		}).orElse(null);

		return new PageInBrief(slug, text.title().sr(), text.sections().size(), PageDraftChecks.articlesIn(text),
				brief(inForce), latest.number() == inForce.number() ? null : brief(latest), draft);
	}

	private static Brief brief(PageVersions.Version version) {
		return new Brief(version.number(), version.publishedAt(), version.publishedBy(), version.validFrom());
	}

	/**
	 * The draft of a page, or, where there is none, what one would begin with.
	 *
	 * @param validFrom the day the writer is thinking of, which one of the warnings depends on; today where none is asked
	 * @param as        {@code boxes} for the draft box by box
	 */
	@GetMapping("/api/pages/{slug}/draft")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> draft(@PathVariable String slug,
			@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate validFrom,
			@RequestParam(required = false) String as, HttpServletResponse response) throws IOException {
		Long page = pageAt(slug, "");
		boolean boxes = PagesInBoxes.isAskedAs(as);

		return page == null ? away(response)
				: ResponseEntity.ok(drafting.inTurn(turn -> draftOf(slug, standsAs(slug, page, boxes, turn), null, validFrom, versions.today())));
	}

	/**
	 * Where a draft stands, before anything is asked of its text.
	 *
	 * @param from    the version it is written from
	 * @param inBoxes the same version taken apart, where the draft is in boxes, and otherwise null
	 */
	private record Stands(PageVersions.Version latest, PageDrafts.Saved saved, PageText from, PageBoxes.Published inBoxes) {
	}

	private Stands standsAs(String slug, long page, boolean boxes, OneDraftAtATime.Turn turn) {
		PageVersions.Version latest = versions.latest(page);
		PageDrafts.Saved saved = drafts.of(page, turn).map(draft -> inBoxes.as(boxes, slug, draft)).orElseGet(() -> {
			Begins begins = beginsWith(slug, latest, boxes);

			return new PageDrafts.Saved(0, latest, PageDraft.begun(begins.text()), begins.articles(), null, null);
		});

		return standsAs(slug, latest, saved);
	}

	private Stands standsAs(String slug, PageVersions.Version latest, PageDrafts.Saved saved) {
		return new Stands(latest, saved, versions.textOf(saved.basedOn().id()),
				saved.articles() == null ? null : inBoxes.of(slug, saved.basedOn()));
	}

	/** What a draft of this version begins as, without the line of its last change, and in boxes without what the portal
	 *  writes: with any of it, the last section of the draft would never say what the published one does, and its English
	 *  would pass for one that somebody has just written. */
	private record Begins(PageText text, Set<String> articles) {
	}

	private Begins beginsWith(String slug, PageVersions.Version version, boolean boxes) {
		if (!boxes) {
			return new Begins(versions.textOf(version.id()).undated().text(), null);
		}

		PageBoxes apart = inBoxes.of(slug, version).boxes();

		return new Begins(apart.text(), apart.articles());
	}

	private static Object draftOf(String slug, Stands stands, List<DateLine> datesTakenOut, LocalDate validFrom, LocalDate today) {
		if (stands.inBoxes() != null) {
			return inBoxes(slug, stands, datesTakenOut, validFrom, today);
		}

		PageDrafts.Saved saved = stands.saved();
		PageText text = saved.text();
		Findings refusals = PageDraftChecks.refusals(slug, text);
		Findings warnings = PageDraftChecks.warnings(slug, stands.from(), text, validFrom == null ? today : validFrom);

		return new Draft(slug, saved.revision(), saved.basedOn().number(), stands.latest().number(), saved.savedAt(),
				saved.savedBy(), text.title(), text.sections(),
				datesTakenOut == null ? stands.from().datesMissingFrom(text) : datesTakenOut, text.changesFrom(stands.from()),
				refusals.first(), refusals.inAll(), warnings.first(), warnings.inAll(),
				PageDraftChecks.suggestedFrom(slug, stands.from(), text, today, stands.latest().validFrom()));
	}

	private static DraftInBoxes inBoxes(String slug, Stands stands, List<DateLine> datesTakenOut, LocalDate validFrom, LocalDate today) {
		PageDrafts.Saved saved = stands.saved();
		PageBoxes boxes = PagesInBoxes.boxesOf(slug, saved);
		PageBoxes from = stands.inBoxes().boxes();
		PageText composed = boxes.composed().text();
		Findings refusals = PageBoxesChecks.refusals(boxes);
		Findings warnings = PageBoxesChecks.warnings(from, boxes, validFrom == null ? today : validFrom);

		return new DraftInBoxes(slug, saved.revision(), saved.basedOn().number(), stands.latest().number(), saved.savedAt(),
				saved.savedBy(), saved.text().title(), Box.of(boxes), composed.sections(),
				datesTakenOut == null ? stands.from().datesMissingFrom(composed) : datesTakenOut,
				PageBoxesChecks.changesFrom(from, boxes), PageBoxesChecks.renumbered(stands.inBoxes(), boxes),
				refusals.first(), refusals.inAll(), warnings.first(), warnings.inAll(),
				PageBoxesChecks.suggestedFrom(from, boxes, today, stands.latest().validFrom()));
	}

	/** Keeps the draft, whatever state it is in: unfinished is what a draft is. Only its size and its shape are asked. */
	@PutMapping("/api/pages/{slug}/draft")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> save(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String slug,
			@RequestParam(required = false) String as, WhatWasSent<TypedDraft> sent, HttpServletResponse response)
			throws IOException {
		Long page = pageAt(slug, "");
		boolean boxes = PagesInBoxes.isAskedAs(as);

		if (page == null) {
			return away(response);
		}

		TypedDraft read = sent.read();
		TypedDraft typed = read == null ? null : read.in(boxes);
		String wrong = whatIsWrongWith(typed);

		if (wrong != null) {
			return no(wrong);
		}

		Optional<PageVersions.Version> from = versions.numbered(page, typed.basedOn());

		if (from.isEmpty()) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		Begins begins = beginsWith(slug, from.get(), boxes);

		if (boxes && !areBoxesOf(slug, page, begins, typed)) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		PageText published = begins.text();

		return kept(slug, page, typed.revision(), asking.account(), from.get(),
				before -> before.map(draft -> inBoxes.as(boxes, slug, draft).draft()).orElseGet(() -> PageDraft.begun(published))
						.saved(new PageDraft.Sent(textOf(typed), saidOf(typed)), published),
				boxes ? typed.articles() : null, null);
	}

	/**
	 * Whether these are boxes this page may have. Only the rulebook has articles, and a box that is in the version is what it
	 * is there. A key like {@code clan-58} says that this is the 58th article of the days before an article had a key, and
	 * two rules are held by such keys ({@link PageBoxesChecks}); so it is taken from a version that has it and never given
	 * to a new one.
	 */
	private boolean areBoxesOf(String slug, long page, Begins version, TypedDraft typed) {
		Set<String> articles = typed.articles();
		Set<String> unknown = new HashSet<>();

		if (!articles.isEmpty() && !PageBoxes.mayHaveArticles(slug)) {
			return false;
		}

		for (TypedBox box : typed.boxes()) {
			boolean stood = version.text().sectionOf(box.key()) != null;

			if (stood && version.articles().contains(box.key()) != articles.contains(box.key())) {
				return false;
			}

			if (!stood && PageBoxesChecks.isOfAnOldArticle(box.key())) {
				unknown.add(box.key());
			}
		}

		for (PageVersions.Version one : unknown.isEmpty() ? List.<PageVersions.Version>of() : versions.all(page)) {
			unknown.removeAll(inBoxes.of(slug, one).boxes().articles());
		}

		return unknown.isEmpty();
	}

	/**
	 * Keeps a draft over the one the writer has in front of him, with the row of the page held for no longer than that:
	 * what is kept is worked out before it, from the revision he names, and written only where that one still stands.
	 *
	 * @param from          the version it is written from, or null for the last one there is
	 * @param articles      which of its boxes are articles, or null where it is kept section by section
	 * @param datesTakenOut the lines of a last change that were taken off now, or null for those the draft is without
	 */
	private ResponseEntity<?> kept(String slug, long page, long revision, long by, PageVersions.Version from,
			Function<Optional<PageDrafts.Saved>, PageDraft> draft, Set<String> articles, List<DateLine> datesTakenOut) {
		Optional<PageDraft> worked = worked(page, revision, draft);

		if (worked.isEmpty()) {
			return movedOn(page);
		}

		return answered(() -> {
			hold(page);

			if (drafts.revisionOf(page) != revision) {
				return told(movedOn(page));
			}

			PageVersions.Version latest = versions.latest(page);
			PageDrafts.Saved kept = drafts.keep(page, from == null ? latest : from, worked.get(), articles, by);
			Stands stands = standsAs(slug, latest, kept);

			return () -> ResponseEntity.ok(draftOf(slug, stands, datesTakenOut, null, versions.today()));
		});
	}

	/** What is made of the draft of that revision, or nothing where it stands at another: a late one is not even read. */
	private <T> Optional<T> worked(long page, long revision, Function<Optional<PageDrafts.Saved>, T> work) {
		return drafting.inTurn(turn -> drafts.revisionOf(page) == revision ? Optional.of(work.apply(drafts.of(page, turn))) : Optional.empty());
	}

	/** Runs a write in its transaction and works out what is answered when it is over and the row is free again. */
	private ResponseEntity<?> answered(Supplier<Supplier<ResponseEntity<?>>> write) {
		return transaction.execute(one -> write.get()).get();
	}

	private static Supplier<ResponseEntity<?>> told(ResponseEntity<?> answer) {
		return () -> answer;
	}

	/**
	 * Begins the draft again from an earlier version, in both languages, without the line of its last change. The version
	 * itself is not touched and nothing is published: what comes of it is read, compared and published like any draft.
	 */
	@PostMapping("/api/pages/{slug}/draft/restored")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> restore(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String slug,
			@RequestParam(required = false) String as, WhatWasSent<Restored> sent, HttpServletResponse response)
			throws IOException {
		Long page = pageAt(slug, "");
		boolean boxes = PagesInBoxes.isAskedAs(as);

		if (page == null) {
			return away(response);
		}

		Restored typed = sent.read();

		if (typed == null || typed.revision() == null || typed.number() == null) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		Optional<PageVersions.Version> earlier = versions.numbered(page, typed.number());

		if (earlier.isEmpty()) {
			return away(response);
		}

		Undated text = versions.textOf(earlier.get().id()).undated();
		Begins begins = beginsWith(slug, earlier.get(), boxes);

		return kept(slug, page, typed.revision(), asking.account(), null, before -> PageDraft.begun(begins.text()),
				begins.articles(), text.takenOut());
	}

	@DeleteMapping("/api/pages/{slug}/draft/{revision}")
	@RightIsNeeded("entity:pages")
	@Transactional
	ResponseEntity<?> throwAway(@PathVariable String slug, @PathVariable long revision, HttpServletResponse response)
			throws IOException {
		Long page = pageAt(slug, " for update");

		if (page == null) {
			return away(response);
		}

		long stands = drafts.revisionOf(page);

		if (stands == 0) {
			return away(response);
		}

		if (stands != revision) {
			return movedOn(page);
		}

		drafts.delete(page);

		return ResponseEntity.noContent().build();
	}

	/** Publishes the draft that was read, as the next version, and the page has no draft after it. */
	@PostMapping("/api/pages/{slug}/versions")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> publish(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String slug,
			@RequestParam(required = false) String as, WhatWasSent<ToPublish> sent, HttpServletResponse response)
			throws IOException {
		Long page = pageAt(slug, "");
		boolean boxes = PagesInBoxes.isAskedAs(as);

		if (page == null) {
			return away(response);
		}

		ToPublish typed = sent.read();

		if (typed == null || typed.revision() == null || !isWellFormed(typed.note())) {
			return no(THE_FORM_IS_NOT_COMPLETE);
		}

		if (typed.note() != null && length(typed.note().strip()) > A_NOTE_AT_MOST) {
			return no(THE_NOTE_IS_TOO_LONG);
		}

		if (PageDraftChecks.turns(typed.note())) {
			return no(PageDraftChecks.THE_DIRECTION_OF_THE_TEXT_IS_TURNED);
		}

		Optional<Optional<PageDrafts.Saved>> read = worked(page, typed.revision(), draft -> draft);

		if (read.isEmpty() || read.get().isEmpty()) {
			return movedOn(page);
		}

		PageDrafts.Saved kept = read.get().get();
		/* What is kept in boxes is published from them, whoever asks: section by section it would lose which article is which. */
		PageDrafts.Saved draft = boxes ? inBoxes.as(true, slug, kept) : kept;
		ToRead toRead = toReadOf(slug, draft);

		return answered(() -> publishedAs(page, slug, typed, asking.account(), draft, toRead));
	}

	/**
	 * A draft as a reader would get it.
	 *
	 * @param boxes    the boxes it was put together from, or null where it is kept section by section
	 * @param outlines what is remembered of each section
	 */
	private record ToRead(PageText text, PageBoxes boxes, List<PageOutline> outlines, Findings refusals) {
	}

	private ToRead toReadOf(String slug, PageDrafts.Saved draft) {
		if (draft.articles() == null) {
			return new ToRead(draft.text(), null, PageOutline.of(slug, draft.text(), inBoxes.of(slug, draft.basedOn())),
					PageDraftChecks.refusals(slug, draft.text()));
		}

		PageBoxes boxes = PagesInBoxes.boxesOf(slug, draft);
		PageBoxes.Composed composed = boxes.composed();

		return new ToRead(composed.text(), boxes, composed.outlines(), PageBoxesChecks.refusals(boxes));
	}

	/**
	 * @param draft    the one the writer names, read before the row was held: no other ever has its revision
	 * @param toRead   what a reader would get of it, and what of that was refused
	 */
	private Supplier<ResponseEntity<?>> publishedAs(long page, String slug, ToPublish typed, long by,
			PageDrafts.Saved draft, ToRead toRead) {
		Findings refusals = toRead.refusals();
		hold(page);

		if (drafts.revisionOf(page) != typed.revision()) {
			return told(movedOn(page));
		}

		PageVersions.Version latest = versions.latest(page);

		if (draft.basedOn().number() != latest.number()) {
			return told(conflict(THERE_IS_ANOTHER_LATEST_VERSION, draft.revision(), latest));
		}

		Instant now = clock.instant();
		LocalDate today = PageVersions.dayOf(now);
		LocalDate validFrom = typed.validFrom() == null ? today : typed.validFrom();

		if (validFrom.isBefore(today)) {
			return told(no(THE_DAY_HAS_PASSED));
		}

		if (validFrom.isAfter(today.plusYears(1))) {
			return told(no(THE_DAY_IS_TOO_FAR));
		}

		if (latest.validFrom() != null && validFrom.isBefore(latest.validFrom())) {
			return told(conflict(A_LATER_VERSION_IS_SCHEDULED, draft.revision(), latest));
		}

		PageText from = versions.textOf(latest.id());

		if (refusals.inAll() > 0) {
			return told(ResponseEntity.badRequest()
					.body(new Refused(THE_DRAFT_CANNOT_BE_PUBLISHED, draft.revision(), latest.number(), null,
							refusals.first(), refusals.inAll())));
		}

		/* The line of the last change is not a difference: a draft that only lost it is what every draft begins as. */
		if (toRead.text().undated().text().saysTheSameAs(from.undated().text())) {
			return told(no(NOTHING_IS_DIFFERENT));
		}

		PageBoxes before = toRead.boxes() == null ? null : inBoxes.of(slug, latest).boxes();

		if (noteOf(typed) == null && (before == null ? PageDraftChecks.changesDuringItsSeason(slug, from, draft.text(), validFrom)
				: PageBoxesChecks.changesDuringItsSeason(before, toRead.boxes(), validFrom))) {
			return told(no(THE_RULEBOOK_NEEDS_A_REASON));
		}

		int number = versions.write(page, toRead.text(), toRead.outlines(), new PageVersions.Published(now, by,
				memberOfAccount.nameOf(by), validFrom, noteOf(typed), Boolean.TRUE.equals(typed.material())));

		drafts.delete(page);

		return () -> {
			Findings warnings = before == null ? PageDraftChecks.warnings(slug, from, draft.text(), validFrom)
					: PageBoxesChecks.warnings(before, toRead.boxes(), validFrom);

			return ResponseEntity.ok(new PublishedVersion(number, validFrom, warnings.first(), warnings.inAll()));
		};
	}

	/** A note in which nothing is seen is none: neither a space of any width nor a mark that is not drawn is a reason. */
	private static String noteOf(ToPublish typed) {
		return noteOf(typed.note());
	}

	/** A note as it is kept beside a version. */
	static String noteOf(String note) {
		return note == null || note.codePoints().allMatch(one -> Character.isWhitespace(one)
				|| Character.isSpaceChar(one) || Character.getType(one) == Character.FORMAT) ? null : note.strip();
	}

	/** Every version of a page, the last one first, the withdrawn ones among them. */
	@GetMapping("/api/pages/{slug}/versions")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> versionsOf(@PathVariable String slug, HttpServletResponse response) throws IOException {
		Long page = pageAt(slug, "");

		if (page == null) {
			return away(response);
		}

		return ResponseEntity.ok(versions.all(page).stream().map(version -> brief(page, version)).toList());
	}

	/** One version, whole, in both languages: what a draft is compared with and what is read before it is restored. */
	@GetMapping("/api/pages/{slug}/versions/{number}")
	@RightIsNeeded("entity:pages")
	ResponseEntity<?> version(@PathVariable String slug, @PathVariable int number, @RequestParam(required = false) String as,
			HttpServletResponse response) throws IOException {
		Long page = pageAt(slug, "");
		boolean boxes = PagesInBoxes.isAskedAs(as);
		Optional<PageVersions.Version> version = page == null ? Optional.empty() : versions.numbered(page, number);

		if (version.isEmpty()) {
			return away(response);
		}

		if (boxes) {
			PageBoxes apart = inBoxes.of(slug, version.get()).boxes();

			return ResponseEntity.ok(new WholeVersionInBoxes(brief(page, version.get()), apart.text().title(), Box.of(apart)));
		}

		PageText text = versions.textOf(version.get().id());

		return ResponseEntity.ok(new WholeVersion(brief(page, version.get()), text.title(), text.sections()));
	}

	private VersionInBrief brief(long page, PageVersions.Version version) {
		String standing;

		if (version.withdrawnAt() != null) {
			standing = "withdrawn";
		}
		else if (!version.isInForceOrWas(versions.today())) {
			standing = "scheduled";
		}
		else {
			standing = versions.inForce(page).number() == version.number() ? "inForce" : "past";
		}

		return new VersionInBrief(version.number(), standing, version.publishedAt(), version.publishedBy(),
				version.validFrom(), version.note(), version.material(), version.withdrawnAt(), version.withdrawnBy());
	}

	/**
	 * Withdraws a version whose day has not come. It stays written down as withdrawn and its number is not used again.
	 * Only the last one: a version published after it was written from it and carries its words.
	 */
	@DeleteMapping("/api/pages/{slug}/versions/{number}")
	@RightIsNeeded("entity:pages")
	@Transactional
	ResponseEntity<?> withdraw(@AuthenticationPrincipal WhoIsAsking.Member asking, @PathVariable String slug,
			@PathVariable int number, HttpServletResponse response) throws IOException {
		Long page = pageAt(slug, " for update");
		Optional<PageVersions.Version> version = page == null ? Optional.empty() : versions.numbered(page, number);

		if (version.isEmpty() || version.get().withdrawnAt() != null) {
			return away(response);
		}

		Instant now = clock.instant();

		if (version.get().isInForceOrWas(PageVersions.dayOf(now))) {
			return conflict(THE_VERSION_IS_IN_FORCE, null, version.get());
		}

		PageVersions.Version latest = versions.latest(page);

		if (latest.number() != number) {
			return conflict(A_LATER_VERSION_IS_SCHEDULED, null, latest);
		}

		versions.withdraw(version.get().id(), now, asking.account(), memberOfAccount.nameOf(asking.account()));

		return ResponseEntity.noContent().build();
	}

	/** The page at this address, or null; with {@code for update} behind it in every write, before anything is read. */
	private Long pageAt(String slug, String lock) {
		return db.sql("select id from static_page where slug = ?" + lock).param(slug).query(Long.class).optional()
				.orElse(null);
	}

	/** Holds the row of the page until the transaction is over: the first thing every write does in one. */
	private void hold(long page) {
		db.sql("select id from static_page where id = ? for update").param(page).query(Long.class).single();
	}

	private ResponseEntity<?> movedOn(long page) {
		return conflict(THE_DRAFT_HAS_MOVED_ON, drafts.revisionOf(page), versions.latest(page));
	}

	/** What is wrong with the shape or the size of what was sent, or null where nothing is. */
	static String whatIsWrongWith(TypedDraft typed) {
		if (typed == null || typed.revision() == null || typed.basedOn() == null || typed.title() == null
				|| typed.sections() == null) {
			return THE_FORM_IS_NOT_COMPLETE;
		}

		if (typed.boxes() == null ? typed.sections().size() > SECTIONS_AT_MOST : typed.boxes().size() > BOXES_AT_MOST
				|| typed.boxes().size() - typed.articles().size() > SECTIONS_AT_MOST) {
			return THERE_ARE_TOO_MANY_SECTIONS;
		}

		Set<String> keys = new HashSet<>();
		List<String> headings = new ArrayList<>(List.of(orEmpty(typed.title().sr()), orEmpty(typed.title().en())));
		List<String> bodies = new ArrayList<>();

		for (TypedSection section : typed.sections()) {
			if (section == null || section.key() == null || !A_KEY.matcher(section.key()).matches()
					|| !keys.add(section.key()) || !(SAID.equals(section.englishRead()) || NOT_SAID.equals(section.englishRead()))
					|| (section.gallery() != null && PageDraftChecks.DRAWINGS.values().stream()
							.noneMatch(drawings -> drawings.contains(section.gallery())))) {
				return THE_FORM_IS_NOT_COMPLETE;
			}

			for (Words words : List.of(orEmpty(section.sr()), orEmpty(section.en()))) {
				headings.add(words.heading());
				bodies.add(words.body());
			}
		}

		if (!headings.stream().allMatch(PageWriteApi::isWellFormed) || !bodies.stream().allMatch(PageWriteApi::isWellFormed)) {
			return THE_FORM_IS_NOT_COMPLETE;
		}

		if (headings.stream().anyMatch(heading -> length(heading) > A_HEADING_AT_MOST)) {
			return THE_HEADING_IS_TOO_LONG;
		}

		if (bodies.stream().anyMatch(body -> length(body) > A_SECTION_AT_MOST)) {
			return THE_SECTION_IS_TOO_LONG;
		}

		return bodies.stream().mapToInt(PageWriteApi::length).sum() > A_PAGE_AT_MOST ? THE_PAGE_IS_TOO_LONG : null;
	}

	/** What was sent as the text it is: what was left out is empty, a heading is one line, and a line ends as it does in
	 *  every text the portal holds. */
	private static PageText textOf(TypedDraft typed) {
		return new PageText(new Pair(oneLine(orEmpty(typed.title().sr())), oneLine(orEmpty(typed.title().en()))),
				typed.sections().stream().map(section -> new Section(section.key(), section.gallery(),
						asWritten(section.sr()), asWritten(section.en()), false,
						PageText.BY_A_MACHINE.equals(section.englishOrigin()) ? PageText.BY_A_MACHINE : PageText.BY_A_PERSON))
						.toList());
	}

	private static Set<String> saidOf(TypedDraft typed) {
		return typed.sections().stream().filter(section -> SAID.equals(section.englishRead())).map(TypedSection::key)
				.collect(Collectors.toSet());
	}

	private static Words asWritten(Words sent) {
		Words words = orEmpty(sent);

		return new Words(oneLine(words.heading()), words.body().replace("\r\n", "\n").replace('\r', '\n'));
	}

	private static Words orEmpty(Words sent) {
		return sent == null ? new Words("", "") : new Words(orEmpty(sent.heading()), orEmpty(sent.body()));
	}

	private static String orEmpty(String sent) {
		return sent == null ? "" : sent;
	}

	private static String oneLine(String heading) {
		return heading.replaceAll("[\\r\\n]+", " ");
	}

	/** Half of a pair of surrogates is not a character, and PostgreSQL would refuse it in a message that quotes the text. */
	private static boolean isWellFormed(String text) {
		return text == null || StandardCharsets.UTF_8.newEncoder().canEncode(text);
	}

	private static int length(String text) {
		return text.codePointCount(0, text.length());
	}

	static ResponseEntity<?> away(HttpServletResponse response) throws IOException {
		response.sendError(HttpStatus.NOT_FOUND.value());
		return null;
	}

	private static ResponseEntity<?> no(String reason) {
		return ResponseEntity.badRequest().body(new Refused(reason, null, null, null, null, null));
	}

	private static ResponseEntity<?> conflict(String reason, Long revision, PageVersions.Version other) {
		return ResponseEntity.status(HttpStatus.CONFLICT)
				.body(new Refused(reason, revision, other.number(), other.validFrom(), null, null));
	}
}
