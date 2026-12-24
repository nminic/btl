package com.btl.portal.domain.page;

import com.btl.portal.domain.page.EnglishBeside.Work;
import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A DRAFT OF A WRITTEN PAGE: its words, and what is known of its English that cannot be read off them.
 *
 * @param text   the words, as they were last saved
 * @param beside by the key of a section, which Serbian line each English one was written for, and by whom
 */
public record PageDraft(PageText text, Map<String, EnglishBeside> beside) {

	/**
	 * What comes with a save.
	 *
	 * @param text the words; what their sections say of a review is not looked at
	 * @param said the keys of the sections of which the writer says that he read the English against the Serbian, both as
	 *             they are sent here
	 */
	public record Sent(PageText text, Set<String> said) {
	}

	/** A draft that begins with the words of a version. */
	public static PageDraft begun(PageText version) {
		Map<String, EnglishBeside> beside = new LinkedHashMap<>();
		Work work = new Work();
		version.sections().forEach(section -> beside.put(section.key(), EnglishBeside.begun(section, work)));

		return new PageDraft(version, beside);
	}

	/**
	 * The draft after a save.
	 *
	 * <p><b>A section is reviewed where somebody read exactly these two texts against one another</b>, and nowhere else: he
	 * says so of them with this save, or said it before and neither of them is another since, or they are published as
	 * reviewed. Owner, 23.12.2026, who chose this outcome: „Mora neko da pročita i pritisne »Pregledano«”. So a change of
	 * either text takes the mark away, whoever typed it and in whatever order. What was read was worked out from the lines
	 * before that, and in four rounds of review (PR 982 and PR 985) each such rule let an English through that nobody read.
	 *
	 * <p>Whose the English is, is shown and decides nothing. A person who corrects one line of a proposal he took has not
	 * written the other lines by that, so it is a machine's until they are all somebody's or somebody read them.
	 *
	 * @param published the version the draft is written from
	 */
	public PageDraft saved(Sent sent, PageText published) {
		Map<String, EnglishBeside> after = new LinkedHashMap<>();
		Work work = new Work();
		List<Section> sections = new ArrayList<>();

		for (Section now : sent.text().sections()) {
			Section version = published.sectionOf(now.key());
			Section was = text.sectionOf(now.key());
			Section before = was == null ? orEmpty(version) : was;
			boolean said = sent.said().contains(now.key());
			EnglishBeside known = was == null ? EnglishBeside.begun(before, work) : beside.get(now.key());
			EnglishBeside knows = known.followed(before, now, orEmpty(version), said, work);

			after.put(now.key(), knows);
			sections.add(new Section(now.key(), now.gallery(), now.sr(), now.en(),
					said || isTheSameAndReviewed(was, now) || isTheSameAndReviewed(version, now),
					knows.hasAMachines() ? PageText.BY_A_MACHINE : now.englishOrigin()));
		}

		return new PageDraft(new PageText(sent.text().title(), sections), after);
	}

	private static boolean isTheSameAndReviewed(Section one, Section now) {
		return one != null && one.englishReviewed() && one.sr().equals(now.sr()) && one.en().equals(now.en());
	}

	/** What a translator is asked about this section, which is one of the draft's. */
	public EnglishOfASection englishOf(String key, PageText published) {
		Section version = orEmpty(published.sectionOf(key));

		return EnglishOfASection.of(text.sectionOf(key), beside.get(key), version, EnglishBeside.begun(version, new Work()));
	}

	private static Section orEmpty(Section version) {
		return version == null ? NOTHING : version;
	}

	private static final Section NOTHING = new Section("", null, new Words("", ""), new Words("", ""), true, PageText.BY_A_PERSON);
}
