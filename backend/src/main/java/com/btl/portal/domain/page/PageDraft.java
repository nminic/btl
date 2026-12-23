package com.btl.portal.domain.page;

import com.btl.portal.domain.page.PageText.Section;
import com.btl.portal.domain.page.PageText.Words;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A DRAFT OF A WRITTEN PAGE: its words, and what is known of its English that cannot be read off them.
 *
 * @param text   the words, as they were last saved
 * @param beside by the key of a section, which Serbian line each English one was written for, and by whom
 */
public record PageDraft(PageText text, Map<String, EnglishBeside> beside) {

	/** A draft that begins with the words of a version. */
	public static PageDraft begun(PageText version) {
		Map<String, EnglishBeside> beside = new LinkedHashMap<>();
		version.sections().forEach(section -> beside.put(section.key(), EnglishBeside.begun(section)));

		return new PageDraft(version, beside);
	}

	/**
	 * The draft after a save.
	 *
	 * <p>Whose the English of a section is, is not taken from what was sent alone. A person who corrects one line of a
	 * proposal he took has not read the other lines by that, so the section is a machine's until they are all somebody's
	 * or somebody says that he has read them.
	 *
	 * @param sent      the words as they were sent, with what the writer says of them
	 * @param published the version the draft is written from
	 */
	public PageDraft saved(PageText sent, PageText published) {
		Map<String, EnglishBeside> after = new LinkedHashMap<>();
		List<Section> sections = new ArrayList<>();

		for (Section now : sent.sections()) {
			Section version = published.sectionOf(now.key());
			Section was = text.sectionOf(now.key());
			EnglishBeside known = was == null ? EnglishBeside.begun(orEmpty(version)) : beside.get(now.key());
			EnglishBeside knows = known.followed(was == null ? orEmpty(version) : was, now, orEmpty(version),
					now.englishReviewed() && (was == null || !was.englishReviewed()));

			after.put(now.key(), knows);
			sections.add(knows.hasAMachines() ? now.by(PageText.BY_A_MACHINE) : now);
		}

		return new PageDraft(new PageText(sent.title(), sections).reviewed(text, published), after);
	}

	/** What a translator is asked about this section, which is one of the draft's. */
	public EnglishOfASection englishOf(String key, PageText published) {
		return EnglishOfASection.of(text.sectionOf(key), beside.get(key), orEmpty(published.sectionOf(key)));
	}

	private static Section orEmpty(Section version) {
		return version == null ? NOTHING : version;
	}

	private static final Section NOTHING = new Section("", null, new Words("", ""), new Words("", ""), true, PageText.BY_A_PERSON);
}
