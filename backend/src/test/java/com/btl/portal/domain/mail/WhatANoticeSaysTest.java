package com.btl.portal.domain.mail;

import com.btl.portal.domain.mail.WhatANoticeSays.Notice;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

import java.time.Instant;
import java.util.Arrays;
import java.util.Locale;
import java.util.ResourceBundle;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * THE FLOOR UNDER THE NOTICES, WRITTEN IN THE SAME COMMIT AS THE CLASS.
 *
 * <p><b>Every case here is asked of a derived set and never of a list typed out.</b>
 * {@code CLAUDE.md}, 05.09.2026: „Pod se veze za nesto sto jezik ili alat vec izgovara",
 * and the two things that speak here are {@link Notice#values()} and the bundle's own
 * {@code keySet}. Nothing below names a notice by hand, so a second notice arriving
 * tomorrow is measured by every one of these without anybody remembering to add it - which
 * matters more than usual, because PDL P22 has four notices in it and only the first is
 * written.
 *
 * <p><b>THE ONE THING THAT CANNOT BE DERIVED IS NAMED RATHER THAN FAKED:</b> whether the
 * WORDS of a notice are the right words for the occasion. That is prose a person reads, and
 * {@code CLAUDE.md} of 01.09.2026 says an expression over prose does not converge. So
 * nothing here judges the text; what is judged is its SHAPE - that it exists, that it has
 * somewhere to put every fact it is given, and that it carries no link.
 */
class WhatANoticeSaysTest {

	private static final Instant AN_AFTERNOON = Instant.parse("2026-09-24T14:35:00Z");

	/**
	 * EVERY NOTICE HAS ITS WORDS AND EVERY SET OF WORDS HAS ITS NOTICE.
	 *
	 * <p>{@code WhatTheMessageSaysTest}'s own arrangement, over the other bundle. Both
	 * directions, because they fail differently: a notice with no words throws at the worst
	 * possible moment, and words nothing sends are a text somebody will edit believing a
	 * member reads it.
	 */
	@Test
	void everyNoticeHasItsWordsAndEveryWordHasItsNotice() {
		Set<String> expected = Arrays.stream(Notice.values())
				.flatMap(one -> Stream.of(one.key() + ".subject", one.key() + ".body"))
				.collect(Collectors.toSet());

		/* EVERY LANGUAGE, EACH DICTIONARY EXACT OVER THE WHOLE SET: a notice follows its reader
		   (owner, PDL P18, 03.10.2026), so one with no English words would throw at the worst
		   moment, for the member who chose English. */
		for (MailLanguage in : MailLanguage.values()) {
			assertThat(WhatANoticeSays.words(in).keySet())
					.as("the words in %s and the notices no longer name the same things", in)
					.isEqualTo(expected);
		}
	}

	/**
	 * AND THE TWO BUNDLES ARE DISJOINT, WHICH IS WHY THE SPLIT IS SAFE.
	 *
	 * <p><b>The mutation this is written against:</b> pointing {@code WhatANoticeSays} at
	 * {@code mail/sr}. That file's texts are written with {@code {0}} = a LINK and
	 * {@code {1}} = how long it lasts, so a notice reading them would post a member a
	 * sentence about a link, with a moment where the address should be. It would also break
	 * {@code WhatTheMessageSaysTest}, which requires that bundle to be exactly the messages'
	 * keys - so the two floors together mean neither class can quietly read the other's
	 * words.
	 */
	@Test
	void theNoticesAndTheMessagesShareNoWordsAtAll() {
		for (MailLanguage in : MailLanguage.values()) {
			Set<String> messages = ResourceBundle.getBundle("mail/" + in.code(), Locale.ROOT).keySet();

			assertThat(WhatANoticeSays.words(in).keySet())
					.as("a notice and a message are filed under the same key in %s, so one of them"
							+ " is reading words written for the other", in)
					.doesNotContainAnyElementsOf(messages);
		}

		assertThat(Arrays.stream(Notice.values()).map(Notice::key).toList())
				.as("a notice is named after a message, which is how the two bundles start"
						+ " agreeing by accident")
				.doesNotContainAnyElementsOf(Arrays.stream(Message.values()).map(Message::key)
						.toList());
	}

	/**
	 * WHAT THE WORDS ASK FOR AND WHAT THE CODE PROMISES TO SUPPLY ARE THE SAME NUMBER.
	 *
	 * <p>The enum says how many facts it sends; the bundle says how many holes it has. Read
	 * off one of them alone there would be nothing to disagree with, and a text that grew a
	 * {@code {2}} would quietly start posting those four characters to a member.
	 *
	 * <p>The count is taken by the class's own reader rather than by a second regular
	 * expression here, so this compares the enum with the bundle and not with a copy of the
	 * parsing.
	 */
	@ParameterizedTest
	@EnumSource(Notice.class)
	void theWordsTakeExactlyAsManyFactsAsTheNoticeSends(Notice notice) {
		for (MailLanguage in : MailLanguage.values()) {
			String body = WhatANoticeSays.words(in).getString(notice.key() + ".body");

			assertThat(WhatANoticeSays.howManyFactsTheWordsTake(body))
					.as("%s says it sends %d facts and its words in %s use a different number of"
							+ " them, so a member is posted either a hole or nothing at all",
							notice, notice.facts(), in)
					.isEqualTo(notice.facts());
		}
	}

	/**
	 * AND NO NOTICE CARRIES A LINK, WHICH IS THE WHOLE OF WHY THIS CLASS IS NOT THE OTHER
	 * ONE.
	 *
	 * <p>A notice arrives at somebody who asked for nothing. A link in it is exactly what
	 * he would be phished with, and it is also the thing that would make the split pointless:
	 * the moment a notice needs an address it needs a screen and a lifetime, and it belongs
	 * in {@link Message} with the two floors that ask for both.
	 *
	 * <p>Measured over the SUBJECT and the BODY, and over the text as a member reads it -
	 * after the facts are in it - so a link arriving through a fact is caught too.
	 */
	@ParameterizedTest
	@EnumSource(Notice.class)
	void noNoticeCarriesALink(Notice notice) {
		for (MailLanguage in : MailLanguage.values()) {
			Said said = WhatANoticeSays.about(notice, in, someFactsFor(notice));

			assertThat(said.subject() + "\n" + said.body())
					.as("%s in %s carries an address, so it is a message rather than a notice and it"
							+ " belongs where the floors ask for a screen and a lifetime", notice, in)
					.doesNotContain("://");
		}
	}

	/** Every notice says something, and nothing it says is empty or still full of holes. */
	@ParameterizedTest
	@EnumSource(Notice.class)
	void everyNoticeSaysSomethingWithNoHolesLeftInIt(Notice notice) {
		for (MailLanguage in : MailLanguage.values()) {
			everyNoticeSaysSomethingWithNoHolesLeftInIt(notice, in);
		}
	}

	private static void everyNoticeSaysSomethingWithNoHolesLeftInIt(Notice notice, MailLanguage in) {
		Said said = WhatANoticeSays.about(notice, in, someFactsFor(notice));

		assertThat(said.subject()).isNotBlank();
		assertThat(said.body()).isNotBlank();

		assertThat(WhatANoticeSays.howManyFactsTheWordsTake(said.body()))
				.as("%s was posted with a hole still in its text", notice)
				.isZero();

		for (String fact : someFactsFor(notice)) {
			assertThat(said.body())
					.as("%s did not put one of its facts anywhere", notice)
					.contains(fact);
		}
	}

	/**
	 * A NOTICE SENT WITH THE WRONG NUMBER OF FACTS IS A FAULT IN THIS SERVER AND SAYS SO.
	 *
	 * <p>Both directions, because they are different mistakes and only one of them is loud
	 * on its own: too few leaves {@code MessageFormat} printing the hole to a member, and too
	 * many is a caller that thinks the text says more than it does.
	 */
	@ParameterizedTest
	@EnumSource(Notice.class)
	void aNoticeSentWithTheWrongNumberOfFactsIsRefused(Notice notice) {
		String[] tooFew = new String[notice.facts() - 1];
		String[] tooMany = new String[notice.facts() + 1];

		Arrays.fill(tooFew, "x");
		Arrays.fill(tooMany, "x");

		assertThatThrownBy(() -> WhatANoticeSays.about(notice, MailLanguage.SERBIAN, tooFew))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining(notice.name());

		assertThatThrownBy(() -> WhatANoticeSays.about(notice, MailLanguage.ENGLISH, tooMany))
				.isInstanceOf(IllegalArgumentException.class)
				.hasMessageContaining(notice.name());
	}

	@Test
	void nothingIsAcceptedWhereSomethingIsRequired() {
		assertThatThrownBy(() -> WhatANoticeSays.about(null, MailLanguage.SERBIAN, "a"))
				.isInstanceOf(NullPointerException.class);

		assertThatThrownBy(() -> WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, null, "a")).isInstanceOf(NullPointerException.class).hasMessage("in");

		assertThatThrownBy(() -> WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED,
				MailLanguage.SERBIAN, (String[]) null)).isInstanceOf(NullPointerException.class);

		assertThatThrownBy(() -> WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED,
				MailLanguage.SERBIAN, (String) null)).isInstanceOf(NullPointerException.class);

		assertThatThrownBy(() -> WhatANoticeSays.moment(null, MailLanguage.SERBIAN))
				.isInstanceOf(NullPointerException.class);

		assertThatThrownBy(() -> WhatANoticeSays.moment(AN_AFTERNOON, null))
				.isInstanceOf(NullPointerException.class);
	}

	/**
	 * A MOMENT IS WRITTEN IN THE LEAGUE'S ZONE AND NOT IN THE SERVER'S.
	 *
	 * <p><b>This is a REPLACEMENT OF THE SOURCE and not an assertion about a format.</b> The
	 * same instant has two plausible renderings - the league's and whatever zone the machine
	 * is set to - and a container running in UTC would make them agree, which is how a
	 * fixture this size measures nothing. So the case names the hour in Belgrade explicitly:
	 * 14:35 UTC on a September afternoon is 16:35 there, and a formatter reading the system
	 * zone comes back with something else on any machine that is not in central Europe.
	 *
	 * <p>Why it matters at all: the whole reason a member is told is so that he can say „that
	 * was not me", and an hour that is wrong by two is an hour he cannot check against his
	 * own memory.
	 */
	@Test
	void aMomentIsWrittenInTheLeaguesOwnZone() {
		assertThat(WhatANoticeSays.moment(AN_AFTERNOON, MailLanguage.SERBIAN))
				.as("the moment is not written in the zone the league lives in, so a member"
						+ " cannot check it against his own afternoon")
				.isEqualTo("24.09.2026. 16:35");
		assertThat(WhatANoticeSays.moment(AN_AFTERNOON, MailLanguage.ENGLISH))
				.as("an English reader is not told the moment in his own words, in the league's zone")
				.isEqualTo("24 September 2026 at 16:35");
	}

	/**
	 * AND AN ENGLISH NOTICE IS ENGLISH, NOT THE SERBIAN WORDS WITH AN ENGLISH MOMENT IN THEM.
	 *
	 * <p>The floors above would pass a dictionary that held the right keys with the Serbian text
	 * copied under them; the language is asked of the words themselves. And the prose calls the
	 * league BTL (owner, 10.10.2026, Q5).
	 */
	@Test
	void anEnglishNoticeIsWrittenInEnglish() {
		Said english = WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.ENGLISH,
				"24 September 2026 at 16:35");
		Said serbian = WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN,
				"24.09.2026. 16:35");

		assertThat(english.body()).contains("password").contains("BTL").doesNotContain("lozink");
		assertThat(serbian.body()).contains("lozink").doesNotContain("password");
		assertThat(english.subject()).isNotEqualTo(serbian.subject());
	}

	/**
	 * WHAT THE PASSWORD NOTICE SAYS, WORD FOR WORD, IN BOTH LANGUAGES (PDL P18, 18.10.2026).
	 *
	 * <p>The owner, on the line "Broj tako odjavljenih uređaja": "IZBRISATI". It is held as a
	 * snapshot of the whole text and not as a pattern over what must not be there, because a
	 * pattern has to be right about sentences nobody has written yet. The sessions are still
	 * ended by the route, and that has its own case in {@code MePasswordApiTest}; what is held
	 * here is only that the letter no longer says how many. The text ends with the line break
	 * the dictionary's last continuation leaves, which is how it has always been.
	 */
	@Test
	void thePasswordNoticeSaysExactlyWhatItWasDecidedToSayAndNoCountOfDevices() {
		assertThat(WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN,
				"24.09.2026. 16:35").body())
				.isEqualTo(String.join("\n",
						"Lozinka na tvom nalogu u Balkanskoj trkačkoj ligi promenjena je"
								+ " 24.09.2026. 16:35.",
						"",
						"Nalog je odjavljen sa svih ostalih uređaja.",
						"",
						"Ako ovo nije tvoja promena, neko drugi zna tvoju staru lozinku. Odmah zatraži novu lozinku sa"
								+ " strane za prijavu i javi nam se na info@balkanskatrkackaliga.net.",
						""));

		assertThat(WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.ENGLISH,
				"24 September 2026 at 16:35").body())
				.isEqualTo(String.join("\n",
						"The password of your BTL account was changed on 24 September 2026 at 16:35.",
						"",
						"You have been signed out of all other devices.",
						"",
						"If this was not you, somebody else knows your old password. Ask for a new password on"
								+ " the sign-in page at once and write to us at"
								+ " info@balkanskatrkackaliga.net.",
						""));
	}

	/**
	 * THE PASSWORD NOTICE FOR AN ACCOUNT THAT NAMES NO MEMBER. Owner, 21.11.2026: „Samo nalozi bez profila.
	 * Neka za članove ostane kako jeste", and the sentence about the other devices: „Nalog je odjavljen sa svih
	 * ostalih uređaja." A member is held word for word by the snapshot above, and since
	 * 25.12.2026 to the same words; this account is held to them here, on „ti" and with no verb that has a sex. English has no participle and is the same.
	 */
	@Test
	void theNoticeOfAnAccountThatNamesNoMemberIsOnTiWithNoSexAndAMemberIsWrittenTheSame() {
		assertThat(WhatANoticeSays.aboutToAnAccountThatNamesNoMember(Notice.THE_PASSWORD_HAS_CHANGED,
				MailLanguage.SERBIAN, "24.09.2026. 16:35"))
				.isEqualTo(new Said("Lozinka na tvom nalogu je promenjena", String.join("\n",
						"Lozinka na tvom nalogu u Balkanskoj trkačkoj ligi promenjena je 24.09.2026. 16:35.",
						"",
						"Nalog je odjavljen sa svih ostalih uređaja.",
						"",
						"Ako ovo nije tvoja promena, neko drugi zna tvoju staru lozinku. Odmah zatraži novu lozinku sa"
								+ " strane za prijavu i javi nam se na info@balkanskatrkackaliga.net.",
						""), WhatItIsAbout.ACCOUNT));
		assertThat(WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN,
				"24.09.2026. 16:35").subject()).isEqualTo("Lozinka na tvom nalogu je promenjena");
		assertThat(WhatANoticeSays.aboutToAnAccountThatNamesNoMember(Notice.THE_PASSWORD_HAS_CHANGED,
				MailLanguage.ENGLISH, "24 September 2026 at 16:35"))
				.isEqualTo(WhatANoticeSays.about(Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.ENGLISH,
						"24 September 2026 at 16:35"));

		assertThatThrownBy(() -> WhatANoticeSays.aboutToAnAccountThatNamesNoMember(
				Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN)).isInstanceOf(IllegalArgumentException.class);
		assertThatThrownBy(() -> WhatANoticeSays.aboutToAnAccountThatNamesNoMember(
				Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN, (String) null))
				.isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatANoticeSays.aboutToAnAccountThatNamesNoMember(null, MailLanguage.SERBIAN,
				"x")).isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatANoticeSays.aboutToAnAccountThatNamesNoMember(
				Notice.THE_PASSWORD_HAS_CHANGED, null, "x")).isInstanceOf(NullPointerException.class);
		assertThatThrownBy(() -> WhatANoticeSays.aboutToAnAccountThatNamesNoMember(
				Notice.THE_PASSWORD_HAS_CHANGED, MailLanguage.SERBIAN, (String[]) null))
				.isInstanceOf(NullPointerException.class);
	}

	/** To the old address (owner, 10.10.2026: „stara adresa dobija obaveštenje"), and the new one is not named. */
	@Test
	void theNoticeOfAMovedAddressSaysExactlyThis() {
		assertThat(WhatANoticeSays.about(Notice.THE_ADDRESS_HAS_CHANGED, MailLanguage.SERBIAN, "24.09.2026. 16:35"))
				.isEqualTo(new Said("Adresa na tvom nalogu je promenjena", String.join("\n",
						"Adresa elektronske pošte na tvom nalogu u Balkanskoj trkačkoj ligi promenjena je"
								+ " 24.09.2026. 16:35. Od sada se prijavljuješ novom adresom, a na ovu više ne"
								+ " šaljemo poruke.",
						"",
						"Nalog je odjavljen sa svih ostalih uređaja.",
						"",
						"Ako ovo nije tvoja promena, neko drugi zna tvoju lozinku. Odmah nam se javi na"
								+ " info@balkanskatrkackaliga.net.",
						""), WhatItIsAbout.ACCOUNT));
		assertThat(WhatANoticeSays.about(Notice.THE_ADDRESS_HAS_CHANGED, MailLanguage.ENGLISH,
				"24 September 2026 at 16:35"))
				.isEqualTo(new Said("The address of your account has changed", String.join("\n",
						"The e-mail address of your BTL account was changed on 24 September 2026 at 16:35. From now on"
								+ " you sign in with the new address, and we no longer send messages to this one.",
						"",
						"You have been signed out of all other devices.",
						"",
						"If this was not you, somebody else knows your password. Write to us at once at"
								+ " info@balkanskatrkackaliga.net.",
						""), WhatItIsAbout.ACCOUNT));
	}

	/** The floor over that dictionary: the notice's keys and the notice's holes, nothing else. */
	@Test
	void theWordsOfAnAccountThatNamesNoMemberAreTheNoticesKeysWithTheSameHoles() {
		ResourceBundle none = ResourceBundle.getBundle("notices/sr-no-member", java.util.Locale.ROOT);

		assertThat(none.keySet()).containsExactlyInAnyOrder("thePasswordHasChanged.subject",
				"thePasswordHasChanged.body");
		assertThat(WhatANoticeSays.howManyFactsTheWordsTake(none.getString("thePasswordHasChanged.body")))
				.isEqualTo(Notice.THE_PASSWORD_HAS_CHANGED.facts());
	}

	/** Facts of the right count, each one visibly itself so a case can find it in the text. */
	private static String[] someFactsFor(Notice notice) {
		String[] facts = new String[notice.facts()];

		for (int i = 0; i < facts.length; i++) {
			facts[i] = "cinjenica-" + i;
		}

		return facts;
	}
}
