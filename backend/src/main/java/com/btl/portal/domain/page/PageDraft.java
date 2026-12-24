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

	/**
	 * What comes with a save.
	 *
	 * @param text the words; what their sections say of a review is not looked at
	 * @param read what the writer says of the English of each section, by its key
	 */
	public record Sent(PageText text, Map<String, EnglishRead> read) {
	}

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
	 * <p>And whether it is reviewed is worked out. It is where the writer says so over the two texts that are sent
	 * ({@link EnglishRead#SAID}); where neither of them changed and it was; and where they say exactly what the published
	 * ones say and those are. Beyond that a save raises the mark, or leaves it over another English, only where a person
	 * typed in the English after the Serbian ({@link EnglishRead#WRITTEN}): the mark stood and so does the Serbian, with
	 * nothing typed beside no Serbian at all, or every line of the English is known to have been written for its own. One line put right says nothing of another that
	 * is behind, and a proposal that was taken has not been read: the owner accepted one that is „pregledan pre objave”.
	 *
	 * @param published the version the draft is written from
	 */
	public PageDraft saved(Sent sent, PageText published) {
		Map<String, EnglishBeside> after = new LinkedHashMap<>();
		List<Section> sections = new ArrayList<>();

		for (Section now : sent.text().sections()) {
			Section version = published.sectionOf(now.key());
			Section was = text.sectionOf(now.key());
			Section before = was == null ? orEmpty(version) : was;
			EnglishRead taken = sent.read().get(now.key()).taken(before, now);
			EnglishBeside known = was == null ? EnglishBeside.begun(before) : beside.get(now.key());
			EnglishBeside knows = known.followed(before, now, orEmpty(version), taken);
			String whose = knows.hasAMachines() ? PageText.BY_A_MACHINE : now.englishOrigin();

			after.put(now.key(), knows);
			sections.add(new Section(now.key(), now.gallery(), now.sr(), now.en(),
					taken == EnglishRead.SAID || isReviewed(was, now, version, whose, taken, knows), whose));
		}

		return new PageDraft(new PageText(sent.text().title(), sections), after);
	}

	/** Whether a section is reviewed that the writer said nothing of, or something that was not taken. */
	private static boolean isReviewed(Section was, Section now, Section version, String whose, EnglishRead read, EnglishBeside knows) {
		boolean sameSerbian = was != null && was.sr().equals(now.sr());
		boolean sameEnglish = was != null && was.en().equals(now.en());
		boolean stood = sameSerbian && was.englishReviewed();

		if (stood && sameEnglish) {
			return true;
		}

		if (version != null && version.sr().equals(now.sr()) && version.en().equals(now.en())) {
			return version.englishReviewed();
		}

		return read == EnglishRead.WRITTEN && !sameEnglish && !PageText.BY_A_MACHINE.equals(whose)
				&& ((stood && knows.leavesNothingBehind()) || knows.saysWhatTheSerbianSays(now.sr()));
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
