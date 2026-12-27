package com.btl.portal.domain.mail;

import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.words.SerbianNoun;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.MessageFormat;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Objects;
import java.util.ResourceBundle;

/**
 * THE THREE MESSAGES A MEMBER GETS ABOUT HIS OWN RESULT, AND THEY ARE THE LEAGUE'S
 * ONLY RECORD OF WHAT THE NUMBERS USED TO BE.
 *
 * <p><b>This is not a letter, it is a ledger, and the owner said so.</b> PDL P22:
 * „Mejl je dnevnik. Posto se istorija izmena ne cuva (odluka gore) ni dnevnik
 * administrativnih akcija (P21), obavestenje MORA da sadrzi staru vrednost, jer ona
 * nigde drugde ne prezivljava. Kopija ostaje kod clana, van sistema, i administrator je
 * ne moze ni izmeniti ni obrisati." Everything about the shape of these three texts
 * follows from that one sentence: the old figures are written out in full, in words a
 * person reads, and they are written into the message itself rather than pointed at,
 * because a link into the portal points at a row that no longer exists.
 *
 * <p><b>Which is why deleting sends one too.</b> Same decision, in as many words: „Isto
 * obavestenje ide i kad se obrise verifikovan rezultat i kad masovni uvoz pregazi
 * postojeci. Bez ove dve stavke, brisanje i uvoz postaju nacin da se rezultat promeni bez
 * traga, pa cela mera ne vredi nista." A deletion with no message is the cheapest way
 * there is to change a result without leaving one.
 *
 * <p><b>SEPARATE FROM {@link WhatTheMessageSays}, AND THAT IS A DECISION WITH A REASON
 * THAT CAN BE MEASURED.</b> That class is about messages carrying a LINK: its
 * {@code Message} enum holds a path and a lifetime for each occasion, and two floors rest
 * on exactly that - {@code HowLongALinkLastsMatchesTheSchemaTest} ties every entry's
 * lifetime to the column default the owner chose, and
 * {@code WhatTheMessageSaysTest.everySecretTheTokenMakerWritesIsOneThisAccepts} requires
 * every real token to pass its check. An occasion with no link and no token would have to
 * carry a path and a lifetime that mean nothing, and both of those floors would stop
 * saying what they exist to say. So the two kinds of message are two classes, and what
 * they share is the {@link Said} pair of strings that {@code Postman} takes - which is a
 * hand-off, not machinery.
 *
 * <p><b>AND THE SAME {@link Said} GOES INTO THE INBOX.</b> „Skrivena kopija svakog takvog
 * obavestenja ide na administrativnu adresu lige, i ISTA PORUKA ide u portalski inboks."
 * One value, built once here, written into {@code message} and, wherever there is a letter at
 * all, handed to the relay - rather than a second wording for the inbox, which is exactly how
 * two copies of one record come to disagree. WHETHER there is a letter, and who is copied on
 * it, is the route's to decide and not this class's: by the owner's decisions of 09.10.2026
 * and 25.09.2026, a run sent in gets the line in the inbox and no letter, and what a member
 * does to his own result is not copied to the league. Both are carried out, and cited, in
 * {@code ResultWriteApi}.
 *
 * <p><b>The words live in {@code notices/results.properties}</b> and deliberately not beside the
 * other Serbian this server says out loud; {@link #WORDS} carries the measured reason.
 *
 * <p><b>AND IN ENGLISH IN {@code notices/results-en.properties}, FOR THE MEMBER WHO CHOSE IT.</b>
 * The owner's answer of 10.10.2026, Q3 (A): „Sanduče: kopija rezultatskih poruka prati jezik
 * mejla, ostalo srpsko". So each occasion here is written in the language of the account it is
 * about, and the line in his inbox is the same {@link Said} as the letter, in the same language,
 * because it is the same value. What is NOT here follows the other half of that answer: the line
 * about a race recounted ({@code RaceWriteApi}) and the line about a category that closed
 * ({@code VerificationWriteApi}) are not copies of a letter and stay Serbian, which is why
 * {@link #inWords(Run)} and {@link #asADay(LocalDate)} keep their Serbian shape for them.
 *
 * <p><b>THIS CLASS IS HALF A PLACEHOLDER, AND SAYING SO IS CHEAPER THAN LETTING IT BE
 * FOUND.</b> A parallel branch ({@code b87-moj-nalog}) writes {@code WhatANoticeSays}, the
 * general form of exactly this - a message that reports something and carries no link - with
 * a {@code Notice} enum, this same dictionary, and floors that sweep {@code Notice.values()}
 * and the dictionary's own key set so no list is typed out anywhere. When that lands, the
 * three methods below become three constants of that enum and what survives here is
 * {@link #inWords}, which is about a RUN and is this domain's rather than the mail
 * machinery's. Nothing here was invented in parallel with it: the three keys are written into
 * the dictionary that branch reads, so folding them in adds constants and deletes methods
 * rather than moving prose.
 *
 * <p><b>WHAT IS DELIBERATELY NOT IN ANY OF THE THREE: a position, a place in a table, or
 * anything about the standings.</b> PDL, owner, 18.09.2026: „prave bodove (i promenu
 * plasmana) dobija tek nakon verifikacije", and the decision names its own mutation -
 * „odgovor na prijavu koji nosi ijedno polje o poziciji ili o poretku". The points ARE
 * written, because the formula is public and the number is a sum rather than an award;
 * where the member stands is not, because that cannot be known before a moderator has
 * decided.
 */
public final class WhatAResultChangeSays {

	/**
	 * ITS OWN DICTIONARY, AND {@code mail/sr} IS NOT IT, WHICH IS A FLOOR RATHER THAN A
	 * PREFERENCE.
	 *
	 * <p>{@code WhatTheMessageSaysTest.everyMessageHasItsWordsAndEveryWordHasItsMessage}
	 * requires the key set of {@code mail/sr} to EQUAL the keys of {@code Message}, in both
	 * directions, and requires every body there to hold {@code {0}} for a link and
	 * {@code {1}} for how long it lasts. A notice has neither, so three of them written into
	 * that file would fail that case - and that case is there because a message with no words
	 * behind it throws at the worst possible moment.
	 */
	private static final String WORDS = "notices/results";

	/**
	 * The English words, named by their own file. A hyphen and not an underscore, because
	 * {@code results_en} is the shape {@link ResourceBundle} reads as a variant of
	 * {@code results} for an English locale, and the language here is chosen by naming a file,
	 * never by asking for a locale ({@link WhatTheMessageSays} carries the reason).
	 */
	private static final String ENGLISH_WORDS = "notices/results-en";

	/**
	 * THE WORDS A WOMAN READS, only where they differ (owner, 21.11.2026: „po polu primaoca"). A
	 * dictionary of its own, with the keys of {@link #WORDS} it changes and none other, because the
	 * floor over {@link #WORDS} demands exactly the keys of {@link Told}.
	 */
	private static final String WORDS_FOR_A_WOMAN = "notices/results-female";

	/** {@code Locale.ROOT}: the language is chosen by naming its file, and
	 *  {@link WhatTheMessageSays} carries the reason at length and this does not repeat it. */
	private static final Locale ONE_SET_OF_WORDS = Locale.ROOT;

	/** „05.05.2027", which is how the portal writes a day everywhere a person reads one. */
	private static final DateTimeFormatter A_DAY = DateTimeFormatter.ofPattern("dd.MM.yyyy");

	/** „5 May 2027", the day in words for a reader outside the region, for whom „05.06." is the
	 *  sixth of May as often as it is the fifth of June. */
	private static final DateTimeFormatter AN_ENGLISH_DAY =
			DateTimeFormatter.ofPattern("d MMMM yyyy", Locale.ENGLISH);

	private WhatAResultChangeSays() {
	}

	/**
	 * ONE RUN, IN THE FIGURES THE FORMULA IS FED AND THE ONE IT GIVES BACK.
	 *
	 * <p>Every field of it is in the message, and that is the point: this record IS the
	 * old value the decision says must survive outside the portal. A field left out here
	 * is a field that, once the row is gone, nobody can ever recover.
	 *
	 * @param raceName   what the race is called. The race's own name and not the event's,
	 *                   which is the owner's rule of 29.08.2026 for every place the portal
	 *                   names a race: „Nikad dogadjaj, uvek trka."
	 * @param day        the day it was run, which is the result's own and never the day
	 *                   anybody typed it in (ADL A12, 2c)
	 * @param distanceKm as measured, which since V25 may carry four decimals
	 * @param points     what {@code BtlScoreCalculator} makes of the four numbers, and
	 *                   never a number that arrived with a request. <b>Empty for a run of an
	 *                   unscored race</b>, which has no points to tell: PDL, 15.11.2026, „Poruka
	 *                   članu posle prijave ili izmene rezultata nebodovane trke ne nosi bodove”, and
	 *                   the plan's step 3, „poruka o odobrenom rezultatu ne pominje bodove za
	 *                   nebodovanu trku". The column keeps nought (V7 is NOT NULL); a message that
	 *                   said „0,00 bodova" would tell the member the league scored his run at
	 *                   nothing, which is not what happened: it did not score it at all
	 */
	public record Run(String raceName, LocalDate day, BigDecimal distanceKm, int ascentM,
			int descentM, int seconds, BigDecimal points) {

		public Run {
			Objects.requireNonNull(raceName, "raceName");
			Objects.requireNonNull(day, "day");
			Objects.requireNonNull(distanceKm, "distanceKm");
		}

		/** Whether the league scores this run, which is whether it has points to tell. */
		public boolean scored() {
			return points != null;
		}
	}

	/**
	 * THE OCCASIONS, AND EACH SAYS HOW MANY FACTS ITS WORDS TAKE.
	 *
	 * <p><b>An enum rather than keys typed at the call sites, and the count is what
	 * makes it one.</b> {@code MessageFormat} does not complain about a hole nobody fills: a
	 * body written with {@code {1}} in it and handed one value renders the literal
	 * „{1}" into a member's letter, and a body written with one hole and handed two drops the
	 * second silently. So the number is declared here and
	 * {@code WhatAResultChangeSaysTest.everyOccasionTakesAsManyFactsAsItsWordsHaveHolesFor}
	 * compares it with the holes the dictionary really uses.
	 *
	 * <p><b>This is deliberately the shape {@code WhatANoticeSays} has on the branch that will
	 * absorb it</b> - an occasion, a key, a count, and floors that sweep {@code values()} and
	 * the dictionary's own {@code keySet()} so that no list is typed anywhere. Folding the two
	 * together is then the constants moving across and {@link #inWords} staying behind,
	 * rather than two classes being reconciled.
	 */
	public enum Told {

		/** A run sent in, told in his inbox and, since 09.10.2026, nowhere else: the mandatory
		 *  mail „unet rezultat" is {@link #A_RESULT_WAS_APPROVED} (see
		 *  {@link WhatAResultChangeSays#entered}). */
		A_RESULT_WAS_ENTERED("resultEntered", 1),

		/**
		 * THE SAME RUN SENT IN, AT AN UNSCORED RACE. PDL, 15.11.2026, the owner on the questions of the
		 * author of steps 2b and 3: „rečenica „Bodovi su konačni kad rezultat bude potvrđen.” se
		 * izostavlja", because there are no points for it to be final about.
		 */
		A_RESULT_WAS_ENTERED_UNSCORED("resultEnteredUnscored", 1),

		/** „promenjen rezultat", one of the mandatory mails, and the one that carries both
		 *  values. */
		A_RESULT_WAS_CHANGED("resultChanged", 2),

		/**
		 * THE SAME REQUEST FOR A CHANGE, AT AN UNSCORED RACE, which stands in no standing. PDL, 15.11.2026:
		 * „„Izmena se vidi u poretku kad bude potvrđena.” postaje „Izmena se vidi na vašem profilu kad bude
		 * potvrđena.”" (the words were proposed to him and he chose them).
		 */
		A_RESULT_WAS_CHANGED_UNSCORED("resultChangedUnscored", 2),

		/** Not on the list of mandatory mails by that name, and required by the same decision
		 *  all the same: „Isto obavestenje ide i kad se obrise verifikovan rezultat." */
		A_RESULT_WAS_DELETED("resultDeleted", 1),

		/**
		 * PDL P22, owner: „Član dobija mejl kad mu je rezultat odobren." It is the one
		 * occasion of the four the member did not set off himself, which is why it exists
		 * separately from {@link #A_RESULT_WAS_ENTERED} rather than being the same words
		 * sent twice: what he is being told is not that the portal received something, but
		 * that it now COUNTS. The record reads it as the mandatory „unet rezultat" (a derivation
		 * of 03.10.2026, not a sentence of the owner's), and since 09.10.2026 it is the only
		 * letter a run sent in ever produces.
		 *
		 * <p>One fact, and it is the run as it was approved. A refusal is not here and has
		 * no occasion of its own: PDL P22 puts that in the inbox with the moderator's reason
		 * („razlog stize u sanduce onome ko je stavku poslao"), and no decision asks for it
		 * by post.
		 */
		A_RESULT_WAS_APPROVED("resultApproved", 1),

		/**
		 * THE LEAGUE ENTERED A RESULT FROM THE EVENT PAGE FOR A RACE RUN BEFORE 2027, and it counts
		 * in no season. PDL P9, 18.10.2026: „Rezultat za datum pre 2027 ili za godinu kad čovek nije
		 * bio član vidi se na profilu člana ... a ne ulazi ni u jednu sezonsku tabelu, Top listu ni
		 * nagradu." The words of {@link #A_RESULT_WAS_APPROVED} say the opposite („ulazi u ... rang
		 * liste i sezonsku tabelu"), so this run gets its own. The words are proposed and open:
		 * „[OTVORENO 18.10.2026] Reči poruka za rezultat pre 2027, za godinu bez članstva i za izmenu:
		 * predlog ide vlasniku sa PR-om."
		 */
		A_RESULT_WAS_ENTERED_BEFORE_THE_LEAGUE("resultEnteredBeforeTheLeague", 1),
		/* There is no occasion for „a year of the league in which he holds no membership". The owner
		   approved its words on 18.10.2026 („Može ovako") and his later answers of the same day made
		   it unreachable: a season is current until its freeze and the league enters a non-member
		   there nowhere, a non-member of a frozen season is told the frozen sentence below, and a
		   run before 2027 has the occasion above. */

		/**
		 * „promenjen rezultat" when the LEAGUE changed it, from the event page, and the change
		 * counts at once. PDL P9, 18.10.2026: „izmena i brisanje rade po P22 (mejl sa starom
		 * vrednošću i skrivenom kopijom ligi)". {@link #A_RESULT_WAS_CHANGED} is the member's own
		 * request and says the old result stays „dok izmena čeka", which is not true here. Same open
		 * question about the words.
		 */
		A_RESULT_WAS_CHANGED_BY_THE_LEAGUE("resultChangedByTheLeague", 2),

		/**
		 * THE LEAGUE ENTERED A RESULT IN A FROZEN SEASON, and the season is the second fact (a
		 * finished string, never a number: as a number {@link MessageFormat} would write it „2.027").
		 * PDL P9, 18.10.2026: „Rezultat u ZAMRZNUTOJ sezoni dobija posebnu rečenicu, i kad ga liga
		 * unese i kad ga moderator odobri posle zamrzavanja: „Liga vam je unela rezultat: {rezultat}.
		 * Sezona {sezona} je zamrznuta, pa rezultat ostaje u vašoj istoriji, a tabela, plasmani i
		 * nagrade te sezone se ne menjaju.”" The words of {@link #A_RESULT_WAS_APPROVED} say the
		 * result counts in the season table, which is not true of a table that no longer changes.
		 */
		A_RESULT_WAS_ENTERED_IN_A_FROZEN_SEASON("resultEnteredInAFrozenSeason", 2),

		/**
		 * THE SAME SENTENCE FOR A RESULT A MODERATOR APPROVES AFTER THE FREEZE, „za odobrenje uz
		 * odgovarajući glagol" (the same entry of the same decision). A run is reported until the
		 * 1 January at 10:00 and approved until 16:00, but a moderator may decide a late report any
		 * day after that, and the result then stays out of a table that is a constant.
		 */
		A_RESULT_WAS_APPROVED_IN_A_FROZEN_SEASON("resultApprovedInAFrozenSeason", 2);

		private final String key;

		private final int facts;

		Told(String key, int facts) {
			this.key = key;
			this.facts = facts;
		}

		/** What the words are filed under, and the floor over the bundle reads this. */
		public String key() {
			return key;
		}

		/** How many values its words take, which is what the same floor measures. */
		public int facts() {
			return facts;
		}
	}

	/**
	 * A RESULT HAS BEEN SENT IN, and there is no old value because there was nothing
	 * there before.
	 *
	 * <p>This is the one of the three whose shape differs, and it differs for a reason
	 * rather than for tidiness: the other two exist to carry what is being overwritten or
	 * taken away, and a first report overwrites nothing. What it tells the member is that the
	 * portal really did receive what he sent.
	 *
	 * <p><b>These words go into his inbox and nowhere else.</b> The owner chose among the
	 * outcomes offered on 09.10.2026, and the record words his choice as PDL P9, 09.10.2026,
	 * „Pri slanju rezultata clan dobija samo red u sanducetu; mejl stize tek kad je rezultat
	 * odobren". So the mandatory mail „unet rezultat" is no longer these words but
	 * {@link #approved}, sent when the run counts.
	 */
	public static Said entered(Run sent, MailLanguage in, Gender reader) {
		Objects.requireNonNull(sent, "sent");
		Objects.requireNonNull(reader, "reader");

		return saidTo(sent.scored() ? Told.A_RESULT_WAS_ENTERED : Told.A_RESULT_WAS_ENTERED_UNSCORED, in,
				reader, inWords(sent, in));
	}

	/**
	 * A RESULT HAS BEEN CHANGED, and both halves are in the message.
	 *
	 * <p>The old one first and the new one after it, which is the order the decision is
	 * about: what the member has to be able to prove years later is what the figures WERE.
	 */
	public static Said changed(Run before, Run after, MailLanguage in, Gender reader) {
		Objects.requireNonNull(before, "before");
		Objects.requireNonNull(after, "after");
		Objects.requireNonNull(reader, "reader");

		/* By the run as it will stand, which is at the same race as before: a correction does not move a
		   run to another race („Menja se sve osim trke"), so the two are scored alike. */
		return saidTo(after.scored() ? Told.A_RESULT_WAS_CHANGED : Told.A_RESULT_WAS_CHANGED_UNSCORED, in,
				reader, inWords(before, in), inWords(after, in));
	}

	/** A RESULT HAS BEEN DELETED, and what it said is the whole of the message. */
	public static Said deleted(Run before, MailLanguage in) {
		Objects.requireNonNull(before, "before");

		return said(Told.A_RESULT_WAS_DELETED, in, inWords(before, in));
	}

	/**
	 * A MODERATOR HAS APPROVED A RESULT, and from this moment it counts.
	 *
	 * <p>The run is given as it was APPROVED and not as it was sent, and on a correction
	 * those are two different things: what now stands in the standings is the new figures,
	 * and the old ones are not in this message because they are nowhere at all. Owner,
	 * 04.09.2026, correcting his own decision of 01.09.2026: „Nakon odobrene ispravke, nigde
	 * ne stoji stara vrednost, niti se prikazuje." So this carries one value where
	 * {@link #changed} carries two, and that difference is a decision rather than a
	 * shortcut.
	 */
	public static Said approved(Run counted, MailLanguage in) {
		Objects.requireNonNull(counted, "counted");

		return said(Told.A_RESULT_WAS_APPROVED, in, inWords(counted, in));
	}

	/** THE LEAGUE ENTERED A RUN THAT WAS RUN BEFORE THE FIRST SEASON ({@link
	 *  Told#A_RESULT_WAS_ENTERED_BEFORE_THE_LEAGUE}). */
	public static Said enteredBeforeTheLeague(Run entered, MailLanguage in) {
		Objects.requireNonNull(entered, "entered");

		return said(Told.A_RESULT_WAS_ENTERED_BEFORE_THE_LEAGUE, in, inWords(entered, in));
	}

	/** THE LEAGUE CHANGED A RESULT, the old run first and the new one after it, exactly as
	 *  {@link #changed} writes them ({@link Told#A_RESULT_WAS_CHANGED_BY_THE_LEAGUE}). */
	public static Said changedByTheLeague(Run before, Run after, MailLanguage in) {
		Objects.requireNonNull(before, "before");
		Objects.requireNonNull(after, "after");

		return said(Told.A_RESULT_WAS_CHANGED_BY_THE_LEAGUE, in, inWords(before, in),
				inWords(after, in));
	}

	/**
	 * THE LEAGUE ENTERED A RUN OF A SEASON THAT HAS FROZEN ({@link
	 * Told#A_RESULT_WAS_ENTERED_IN_A_FROZEN_SEASON}). The season is the run's own, handed to the
	 * words as a finished string: as a number {@link MessageFormat} would write it „2.027".
	 */
	public static Said enteredInAFrozenSeason(Run entered, MailLanguage in) {
		Objects.requireNonNull(entered, "entered");

		return said(Told.A_RESULT_WAS_ENTERED_IN_A_FROZEN_SEASON, in, inWords(entered, in),
				String.valueOf(entered.day().getYear()));
	}

	/**
	 * A MODERATOR APPROVED A RUN OF A SEASON THAT HAS FROZEN ({@link
	 * Told#A_RESULT_WAS_APPROVED_IN_A_FROZEN_SEASON}), the verb of the approval where
	 * {@link #enteredInAFrozenSeason} has the verb of the entry.
	 */
	public static Said approvedInAFrozenSeason(Run counted, MailLanguage in) {
		Objects.requireNonNull(counted, "counted");

		return said(Told.A_RESULT_WAS_APPROVED_IN_A_FROZEN_SEASON, in, inWords(counted, in),
				String.valueOf(counted.day().getYear()));
	}

	/** The words of one occasion, filled in. Package visible so the floor over the
	 *  dictionary can ask for every occasion rather than for the three somebody remembers. */
	static Said said(Told told, MailLanguage in, Object... values) {
		return saidTo(told, in, null, values);
	}

	/**
	 * The words of one occasion for one reader. A null reader is asked for only by the occasions
	 * that have no feminine words, and an occasion that has them refuses it.
	 */
	static Said saidTo(Told told, MailLanguage in, Gender reader, Object... values) {
		Objects.requireNonNull(in, "in");

		ResourceBundle words = words(in);
		ResourceBundle woman = wordsForAWoman(in);
		String subjectKey = told.key() + ".subject";
		String bodyKey = told.key() + ".body";

		String subject = reader == null ? Gender.wordsOfNoOne(words, woman, subjectKey)
				: reader.words(words, woman, subjectKey);
		String body = reader == null ? Gender.wordsOfNoOne(words, woman, bodyKey)
				: reader.words(words, woman, bodyKey);

		return new Said(subject, new MessageFormat(body, ONE_SET_OF_WORDS).format(values), WhatItIsAbout.RESULT);
	}

	/** The words a woman reads where they differ; none for English, which has no participle to agree. */
	static ResourceBundle wordsForAWoman(MailLanguage in) {
		return in == MailLanguage.ENGLISH ? null : ResourceBundle.getBundle(WORDS_FOR_A_WOMAN, ONE_SET_OF_WORDS);
	}

	/** The dictionary of one language, which the floor over the dictionaries reads too. */
	static ResourceBundle words(MailLanguage in) {
		return ResourceBundle.getBundle(in == MailLanguage.ENGLISH ? ENGLISH_WORDS : WORDS,
				ONE_SET_OF_WORDS);
	}

	/**
	 * ONE RUN AS A PERSON READS IT, built here and never in the words file.
	 *
	 * <p><b>The figures are formatted here rather than handed to {@link MessageFormat} as
	 * numbers, and that is not a preference.</b> Asked to format a number itself,
	 * {@code MessageFormat} would use the locale it was built with, which is
	 * {@code Locale.ROOT} for the reason {@link WhatTheMessageSays} gives - so a length
	 * would come out as {@code 42.2} in a Serbian sentence, and a big number would come out
	 * with a comma where the decimal mark belongs. Everything below reaches the words file
	 * as a finished string.
	 *
	 * <p><b>The length is shown rounded and stored exact, which is the owner's own split of
	 * 19.09.2026:</b> „Hocu da mogu da unosim tacnu duzinu, ali se prikazuje zaokruzeno na
	 * dve ili manje decimala. Dakle 42.203 treba da zaokruzi na 42.2, ali da vodi kao
	 * ultramaraton." This is a place where it is SHOWN, so two decimals; what decides the
	 * category is the stored value and is not this class's business at all.
	 *
	 * <p><b>Public since 10.10.2026, for the one line about a run that is not a mail.</b> A
	 * correction of a race tells every member whose run it counted again, in his inbox and never
	 * by post (PDL P4, the owner's answers of 10.10.2026 on the recount, PR 504), with the run as
	 * it was and as it is ({@code RaceWriteApi}). Those words are not an entry in this class's
	 * dictionary, because every occasion that has words here is a mail
	 * ({@code EveryMailIsAMandatoryOneTest}); the run in them is written by this method all the
	 * same, so a run reads one way in a letter and in that line.
	 */
	public static String inWords(Run run) {
		return inWords(run, MailLanguage.SERBIAN);
	}

	/**
	 * THE SAME RUN IN THE WORDS OF THE LANGUAGE ITS LETTER IS WRITTEN IN, and the figures are the
	 * same figures: only the words around them and the decimal mark move. English writes the
	 * decimal with a point, the way the English page writes it ({@code Intl.NumberFormat} for
	 * {@code en}), so a length reads 42.20 there and 42,20 here.
	 */
	public static String inWords(Run run, MailLanguage in) {
		Objects.requireNonNull(in, "in");

		/* AND NO POINTS AT ALL FOR A RUN THE LEAGUE DOES NOT SCORE (see Run#points): the line ends with
		   the time, and nothing else in it changes. */
		if (in == MailLanguage.ENGLISH) {
			return run.raceName() + ", " + run.day().format(AN_ENGLISH_DAY) + ", "
					+ twoDecimals(run.distanceKm(), '.') + " km, ascent " + run.ascentM()
					+ " m, descent " + run.descentM() + " m, time " + asAClock(run.seconds())
					+ (run.scored() ? ", " + twoDecimals(run.points(), '.') + " points" : "");
		}

		return run.raceName() + ", " + asADay(run.day()) + ", "
				+ twoDecimals(run.distanceKm(), ',') + " km, uspon " + run.ascentM()
				+ " m, spust " + run.descentM() + " m, vreme " + asAClock(run.seconds())
				+ (run.scored() ? ", " + withItsNoun(twoDecimals(run.points(), ',')) : "");
	}

	/** „2,23 boda": „bod", „boda" or „bodova", by the two decimals the figure is written with. */
	private static String withItsNoun(String points) {
		return points + " " + switch (SerbianNoun.beside(points)) {
			case ONE -> "bod";
			case FEW -> "boda";
			case OTHER -> "bodova";
		};
	}

	/**
	 * „05.05.2027", THE ONE WAY THE PORTAL WRITES A DAY THAT A PERSON READS, and public because the
	 * notice that tells a member his beginners' category has closed names the day of the run that
	 * closed it, and a second formatter in the web layer would be a second home for this pattern.
	 * The letter about the approval and the line in the inbox about its consequence are written
	 * in the same moment about the same run, and they cannot spell its day two ways if both go
	 * through this.
	 */
	public static String asADay(LocalDate day) {
		return day.format(A_DAY);
	}

	/**
	 * „98,45", THE POINTS OF A RUN THE WAY A SERBIAN MESSAGE WRITES THEM: two decimals and the
	 * comma, the same figure {@link #inWords(Run)} writes for the run's own points. A whole
	 * number keeps its two noughts, „100,00".
	 *
	 * <p>Public because the line that tells a member his beginners' category has closed names
	 * the points of the run that closed it (PDL P18, 18.10.2026, "Bodovi u poruci Početnička
	 * kategorija vam je zatvorena"), and a second formatter in the web layer would be a second
	 * home for a figure that must read the same in that line and in the letter about the same
	 * approval.
	 */
	public static String pointsInWords(BigDecimal points) {
		return twoDecimals(points, ',');
	}

	/**
	 * „42,20", with the comma Serbian writes a decimal with, or „42.20" with the point English
	 * writes it with.
	 *
	 * <p>The separator is SET rather than asked of a locale: the answer would then depend on
	 * which locale data the machine running the server happens to carry, and the one thing
	 * this file is about is a record that reads the same in ten years as it does today.
	 */
	private static String twoDecimals(BigDecimal value, char decimalMark) {
		DecimalFormatSymbols symbols = new DecimalFormatSymbols(Locale.ROOT);

		symbols.setDecimalSeparator(decimalMark);

		return new DecimalFormat("0.00", symbols).format(value.setScale(2, RoundingMode.HALF_UP));
	}

	/**
	 * „3:20:00", and the hours are NOT padded while the minutes and seconds are.
	 *
	 * <p>A run of a hundred and twelve hours is a real thing in this league - PDL P5 has
	 * timed races and „24 h" is one of them - so the hours are however many there are, and
	 * what is padded is what reads wrong unpadded: {@code 3:2:5} is not a time anybody
	 * writes.
	 */
	static String asAClock(int seconds) {
		return seconds / 3600 + String.format(Locale.ROOT, ":%02d:%02d",
				seconds / 60 % 60, seconds % 60);
	}
}
