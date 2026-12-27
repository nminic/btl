package com.btl.portal.mail;

import com.btl.portal.domain.mail.MailLanguage;
import com.btl.portal.domain.mail.WhatItIsAbout;
import com.btl.portal.domain.mail.WhatTheMessageSays;
import com.btl.portal.domain.mail.WhatTheMessageSays.Message;
import com.btl.portal.domain.mail.WhatTheMessageSays.Portal;
import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.web.MailServerForACase;
import com.icegreen.greenmail.junit5.GreenMailExtension;
import com.icegreen.greenmail.util.ServerSetup;
import com.icegreen.greenmail.util.ServerSetupTest;
import jakarta.mail.internet.MimeMessage;
import org.yaml.snakeyaml.Yaml;

import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoMoreInteractions;

/**
 * THE PORTAL'S MAIL, MEASURED BY SPEAKING SMTP TO A REAL SERVER.
 *
 * <p>GreenMail is an SMTP server, not a mock: the message is handed to Spring,
 * Spring opens a socket, and what this reads back is what actually travelled.
 * A mock asked "were you called" answers about the test; this answers about the
 * message.
 *
 * <p><b>No database, so no Testcontainers here.</b> Nothing in this class
 * touches a row, and a test that started a database to send an email would be
 * paying half a minute to prove something about a socket.
 */
@SpringBootTest(classes = {Postman.class,
		org.springframework.boot.mail.autoconfigure.MailSenderAutoConfiguration.class})
@TestPropertySource(properties = {
		"spring.mail.host=127.0.0.1",
		"spring.mail.port=3330",
		"spring.mail.properties.mail.smtp.auth=false"})
class PostmanTest {

	/** What every letter is counted in. The table behind it is measured in {@code MailTallyTest}. */
	@MockitoBean
	private MailTally tally;

	/**
	 * A SERVER OF THIS CLASS'S OWN, ON ITS OWN PORT AND WITH TIME TO COME UP.
	 *
	 * <p>{@link MailServerForACase} carries the reason and the measurement. What stood here
	 * until 20.09.2026 was the raw {@code ServerSetupTest.SMTP}, which is two things at
	 * once: GreenMail's two seconds to bind, and GreenMail's own 3025.
	 *
	 * <p><b>3330 rather than 3025, and the difference is not tidiness.</b> 3025 is a
	 * constant of the library ({@code ServerSetupTest.SMTP.getPort()}), so every other
	 * GreenMail on this machine that never names a port is listening on exactly it, while
	 * 3325 to 3329 are numbers this repo invented and nothing else knows. Searched across
	 * the whole repo on 20.09.2026: 3025 appears only under {@code backend/src/test/java}
	 * and in no compose file, script or workflow, and 3330 appears nowhere at all - so this
	 * extends the run 3325..3329 without a gap and without taking the one number the library
	 * hands out for free.
	 *
	 * <p><b>The border, written down rather than left to be found:</b> all six are still
	 * FIXED numbers, so two full gates started on one machine in the same second still
	 * collide, on 3330 exactly as they did on 3025. What this changes is the wait and whose
	 * the number is, not that it is fixed.
	 */
	@RegisterExtension
	static final GreenMailExtension SMTP = new GreenMailExtension(MailServerForACase.on(3330));

	private static final Portal PORTAL = new Portal("https://balkanskatrkackaliga.net");

	@Autowired
	private Postman postman;

	/** The relay the context built, the same one the postman above was given. */
	@Autowired
	private JavaMailSender relay;

	/**
	 * The address the portal is configured with.
	 *
	 * <p><b>Deliberately NOT overridden in {@code @TestPropertySource} above</b>, and
	 * that is the point rather than an omission: overridden, this class would carry a
	 * copy of the address and stay green while the installation was configured to send
	 * from anywhere at all. Measured 13.09.2026 - the copy was there, the setting said
	 * {@code noreply@}, the relay rewrote the sender, and no case went red. So this
	 * resolves out of the real {@code application.properties}, which
	 * {@code itComesFromTheAddressThatRefusesReplies} then reads off the disk as well.
	 */
	@Value("${btl.mail.from}")
	private String from;

	/**
	 * The league's address, resolved out of the real {@code application.properties} for the
	 * reason {@link #from} is: overridden in {@code @TestPropertySource} this class would carry
	 * a copy and stay green while the installation was configured to ask for replies anywhere
	 * at all.
	 */
	@Value("${btl.mail.league}")
	private String league;

	/**
	 * The port SPRING was told to send to, which is the other home of one fact.
	 *
	 * <p>Read from the context rather than written here a third time: the extension above
	 * tells GreenMail where to listen and {@code @TestPropertySource} tells Spring where to
	 * send, and the case below is the only thing that notices the day those two stop
	 * agreeing.
	 */
	@Value("${spring.mail.port}")
	private int whereSpringSends;

	/**
	 * AND THE SERVER THESE CASES SPEAK TO IS THE SHARED ONE, WITH TIME TO COME UP.
	 *
	 * <p><b>Read off the RUNNING server, not off the constant that configured it.</b>
	 * {@code getSmtp()} is the thread that bound the socket, so what it answers is what the
	 * socket was bound with. A case that read {@code MailServerForACase.on(3330)} back
	 * instead would be comparing one expression with itself and would stay green with
	 * nothing listening at all.
	 *
	 * <p><b>Measured 19.09.2026, and this class was the last one outside.</b> Ten full
	 * builds of a clean main, back to back: the sixth exited 1 with ten errors, every one of
	 * them {@code Could not start mail server smtp:127.0.0.1:3025, try to set server startup
	 * timeout > 2000}, and not one case of this class had run. The other nine reported
	 * {@code Tests run: 2286, Failures: 0, Errors: 0}. An unrun class and a red one are the
	 * same non-zero exit, so nothing else in this file could have said which had happened.
	 *
	 * <p><b>The wait is held twice because one number can arrive from two places.</b> Ten
	 * seconds is what was measured to be enough; it is also what the library's own default
	 * would become the day it is raised, and then the first line alone would go on passing
	 * on the raw setup. The second line holds what the first cannot, that this wait is ours.
	 *
	 * <p><b>The port is held as a property and not as the number 3330</b>, which is already
	 * written twice above. Asserting it a third time would compare a constant with itself;
	 * what is worth holding is that the two homes still name one port, and that it is not
	 * the one the library hands to everybody.
	 *
	 * <p><b>The border, so that nobody reads more out of this than it holds.</b> This does
	 * NOT show that two seconds would actually fail to bind on any given machine: that
	 * failure is probabilistic by construction and took six clean builds to appear once. It
	 * shows the two things that ARE deterministic, that the wait the running server was
	 * bound with is ours rather than the library's and that it is the ten seconds that were
	 * measured. Put the wait back to two and this goes red on the first run rather than on
	 * the sixth, which is the whole trade.
	 */
	@Test
	void theServerTheseCasesSpeakToIsTheSharedOneWithTimeToComeUp() {
		assertThat(SMTP.getSmtp().isRunning())
				.as("the server was not up when this was read, so what follows describes a"
						+ " settings object rather than a bound socket")
				.isTrue();

		ServerSetup running = SMTP.getSmtp().getServerSetup();

		assertThat(running.getServerStartupTimeout())
				.as("back on a wait short enough to report an unrun class as a tested one,"
						+ " measured 19.09.2026 at six builds in and ten errors")
				.isGreaterThanOrEqualTo(10_000);
		assertThat(running.getServerStartupTimeout())
				.as("the wait is the library's own rather than the one this repo measured")
				.isGreaterThan(ServerSetupTest.SMTP.getServerStartupTimeout());
		assertThat(running.getPort())
				.as("back on GreenMail's default port, which every other tool on this machine"
						+ " that never names one is listening on as well")
				.isNotEqualTo(ServerSetupTest.SMTP.getPort());
		assertThat(running.getPort())
				.as("Spring sends to %d while the server listens on %d, so nothing arrives and"
						+ " every case above fails five seconds at a time without saying why",
						whereSpringSends, running.getPort())
				.isEqualTo(whereSpringSends);
	}

	private MimeMessage waitForOne() throws Exception {
		assertThat(SMTP.waitForIncomingEmail(5000, 1))
				.as("nothing arrived at the server in five seconds")
				.isTrue();

		MimeMessage[] arrived = SMTP.getReceivedMessages();

		assertThat(arrived).as("more than one message arrived for one send").hasSize(1);

		return arrived[0];
	}

	/**
	 * WHAT WAS SAID IS WHAT ARRIVES, down to the address it came from.
	 *
	 * <p>The subject and the body are read off the message the server received
	 * rather than off the object that was handed in, because everything between
	 * the two is what this class exists to be right about.
	 */
	@Test
	void theMessageArrivesAndItIsTheOneThatWasWritten() throws Exception {
		Said said = WhatTheMessageSays.about(Message.CONFIRM_THE_ADDRESS, MailLanguage.SERBIAN, PORTAL,
				"AbCd-EfGh_1234", java.time.Instant.parse("2026-12-17T12:00:00Z"), com.btl.portal.domain.mail.Gender.MAN);

		postman.send(said, "clan@primer.rs");

		MimeMessage arrived = waitForOne();

		assertThat(arrived.getSubject()).isEqualTo(said.subject());
		assertThat(arrived.getContent().toString())
				.as("the link the whole message exists to carry did not travel")
				.contains(PORTAL.address() + Message.CONFIRM_THE_ADDRESS.path() + "?token=AbCd-EfGh_1234");
		assertThat(arrived.getAllRecipients()[0].toString()).isEqualTo("clan@primer.rs");
	}

	/**
	 * AND IT COMES FROM THE ADDRESS THAT REFUSES REPLIES, HYPHEN AND ALL.
	 *
	 * <p>{@code info@} is read by a person and {@code no-reply@} is what the portal
	 * writes from (ADL A48, 12.09.2026). Sent from the wrong one, every member
	 * pressing reply would write to a mailbox somebody has to answer.
	 *
	 * <p><b>And a wrong address does not merely annoy, it stops the mail.</b> The
	 * relay lets through only a sender verified in its panel and rewrites every other
	 * one, so a message from an address it does not know arrives from a stranger
	 * nobody recognises. Measured 13.09.2026, with the unhyphenated form configured:
	 * what arrived came from the relay's own domain. One character is the difference.
	 *
	 * <p><b>It reads the setting file rather than a string copied into this class</b>,
	 * the same way {@code theInstallationThatSignsInAlsoRequiresTls} reads the file QA
	 * is deployed from, and parsed rather than searched for the same reason. Three
	 * things are held and no two of them are the same question: the file carries the
	 * decided address, Spring hands the portal what the file carries, and the message
	 * leaves with what the portal was handed.
	 *
	 * <p><b>And it compares the WHOLE address.</b> What stood here was
	 * {@code startsWith("noreply@")}, which was worse than toothless: measured, that
	 * prefix is false for the hyphenated address, so the assertion held the overturned
	 * form in place and would have gone red on the fix rather than on the fault.
	 */
	@Test
	void itComesFromTheAddressThatRefusesReplies() throws Exception {
		String configured = theAddressTheSettingCarries();

		assertThat(configured)
				.as("the setting no longer carries the address that is verified with the relay"
						+ " (ADL A48, 12.09.2026), so the sender is rewritten and every message"
						+ " the portal sends arrives from a stranger")
				.isEqualTo("no-reply@balkanskatrkackaliga.net");
		assertThat(from)
				.as("the portal was handed an address other than the one the setting file"
						+ " carries, so something between the two is overriding it and this"
						+ " class is measuring a value of its own")
				.isEqualTo(configured);

		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		assertThat(theAddressOfTheSender(waitForOne()))
				.as("the message left with an address other than the configured one")
				.isEqualTo(from);
	}

	/** The bare address of the sender, the name in front of it taken off. */
	private static String theAddressOfTheSender(MimeMessage arrived) throws Exception {
		return ((jakarta.mail.internet.InternetAddress) arrived.getFrom()[0]).getAddress();
	}

	/**
	 * THE SENDER CARRIES THE NAME OF THE LEAGUE, ON BOTH WAYS A LETTER LEAVES, AND THE ADDRESS IS STILL
	 * THE CONFIGURED ONE.
	 *
	 * <p>PDL P13, 19.09.2026: when the portal writes to a member itself, the sender is the name of the
	 * league. Measured 12.11.2026 on a real delivered message: {@code From: <no-reply@...>} with no
	 * name, which is what a mailbox provider sees from a script. The name is a literal here and not
	 * {@code Postman.THE_LEAGUE}: a constant compared with itself would stay green when somebody
	 * changed the one string the owner decided.
	 *
	 * <p>The raw header is read as well, because the name has a {@code č} in it and a header written
	 * as raw UTF-8 is read as a row of question marks by the oldest clients: it must travel as an
	 * RFC 2047 encoded word.
	 */
	@Test
	void theSenderIsNamedAfterTheLeagueAndTheAddressIsStillTheConfiguredOne() throws Exception {
		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");
		MimeMessage plain = waitForOne();

		SMTP.purgeEmailFromAllMailboxes();

		postman.sendWith(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs", aSlip("Telo", () -> new byte[]{1}));
		MimeMessage withFile = waitForOne();

		for (MimeMessage arrived : List.of(plain, withFile)) {
			jakarta.mail.internet.InternetAddress sender =
					(jakarta.mail.internet.InternetAddress) arrived.getFrom()[0];

			assertThat(sender.getPersonal())
					.as("the sender does not carry the name of the league")
					.isEqualTo("Balkanska trkačka liga");
			assertThat(sender.getAddress())
					.as("adding a name changed the address, which is verified with the relay")
					.isEqualTo(from);
			assertThat(arrived.getHeader("From", null))
					.as("the name did not travel as an encoded word")
					.contains("=?UTF-8?")
					.doesNotContain("č");
		}
	}

	/**
	 * THE ADDRESS THE INSTALLATION IS CONFIGURED WITH, read out of the settings file
	 * itself.
	 *
	 * <p>PARSED rather than searched, for the reason the compose file further down is:
	 * a search for the text would be satisfied by a line somebody commented out, and
	 * blind to the same key written with a space around the equals sign or continued
	 * onto a second line. Read as properties, a commented line is not a key at all and
	 * the whitespace is gone before the value is.
	 */
	private static String theAddressTheSettingCarries() throws Exception {
		return theSettingTheFileCarries("btl.mail.from");
	}

	/** Any one setting out of the file, parsed, for the cases that compare it with a message. */
	private static String theSettingTheFileCarries(String key) throws Exception {
		Properties settings = new Properties();

		try (Reader file = Files.newBufferedReader(
				Path.of("src", "main", "resources", "application.properties"),
				StandardCharsets.UTF_8)) {
			settings.load(file);
		}

		String address = settings.getProperty(key);

		assertThat(address)
				.as("application.properties does not set %s, so the portal has no address for it"
						+ " and this case compares nothing", key)
				.isNotNull();

		return address;
	}

	/**
	 * AND THE ADDRESS TRAVELS FROM THE SETTING, NOT FROM THE CODE.
	 *
	 * <p>The case above compares values that are all equal when everything is right,
	 * so by itself it cannot tell an address read from the setting apart from one
	 * written into the class that sends. This hands the postman an address the setting
	 * does not carry and reads back what travelled: a constant anywhere on the way
	 * would answer with the configured one instead, and every assertion above would
	 * still be green.
	 *
	 * <p>It matters beyond tidiness. QA and production are two installations of one
	 * portal, and the day one of them has to write from somewhere else this is what
	 * stands between a change of one line and a change of the code.
	 */
	@Test
	void theAddressTravelsFromTheSettingAndNotFromTheCode() throws Exception {
		new Postman(relay, "drugacija@primer.rs", league, "", "", false, tally)
				.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		assertThat(theAddressOfTheSender(waitForOne()))
				.as("the portal wrote from an address of its own rather than from the one it"
						+ " was given")
				.isEqualTo("drugacija@primer.rs");
	}

	/**
	 * EVERY MESSAGE ASKS THAT A REPLY GO TO THE LEAGUE, AND NOT TO THE ADDRESS IT WAS WRITTEN FROM.
	 *
	 * <p>ADL A4c, 29.07.2026: „Prva odbrana je `Reply-To: info@` na svakoj poruci koju portal
	 * šalje." The address the portal writes from rejects what comes back, so without this
	 * header a member who answers a confirmation link gets a bounce and the league never
	 * hears of it. Measured 18.10.2026 on a real message from QA: no {@code Reply-To} at all.
	 *
	 * <p><b>It is read from the HEADER and not from {@code getReplyTo()}</b>, which is the
	 * library falling back to {@code From} when the header is absent: a message with no
	 * {@code Reply-To} would answer with the address that refuses replies, and a case that
	 * asked the fallback could not tell the two apart.
	 *
	 * <p><b>Three things are held and no two of them are the same question</b>, as with
	 * the sender above: the file carries the decided address, Spring hands the portal what the
	 * file carries, and the message leaves with what the portal was handed. And the league's
	 * address is not the sender's, here, so that {@code Reply-To} and {@code From} cannot
	 * produce the same string: a header copied from {@code From} would otherwise pass.
	 */
	@Test
	void aMessageAsksThatRepliesGoToTheLeagueAndNotToTheAddressItWritesFrom() throws Exception {
		String configured = theSettingTheFileCarries("btl.mail.league");

		assertThat(configured)
				.as("the setting no longer carries the league's address (ADL A4c, 29.07.2026)")
				.isEqualTo("info@balkanskatrkackaliga.net");
		assertThat(league)
				.as("the portal was handed an address other than the one the setting file"
						+ " carries, so something between the two is overriding it")
				.isEqualTo(configured);
		assertThat(league)
				.as("the league and the sender are the same address, so a Reply-To copied from the"
						+ " sender would pass every assertion below")
				.isNotEqualTo(from);

		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		MimeMessage arrived = waitForOne();

		assertThat(arrived.getHeader("Reply-To"))
				.as("the message left without asking that a reply go to the league, or asking"
						+ " for it more than once")
				.containsExactly(configured);
		assertThat(arrived.getHeader("Bcc"))
				.as("a message with nobody copied in arrived with a blind copy header")
				.isNull();
	}

	/**
	 * AND THE ASK IS THERE WHETHER OR NOT A BLIND COPY IS.
	 *
	 * <p>The league's address is also where the blind copy of a record goes (PDL P22), so
	 * a message with a copy and a message without one are the two shapes this has to hold
	 * for, and a {@code Reply-To} set only on the first would leave the confirmation link and
	 * the new password with a sender that rejects the answer. The copy here goes to a THIRD
	 * address, so that {@code Reply-To} set to the blind copy and {@code Reply-To} set to the
	 * league do not give the same string; the case after it is the real one, where the two
	 * are the same address.
	 *
	 * <p>GreenMail delivers one copy per envelope recipient, so two messages arrive here,
	 * and both of them are read.
	 */
	@Test
	void theAskIsOnBothCopiesOfAMessageWithABlindCopy() throws Exception {
		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs", "arhiva@primer.rs");

		assertThat(SMTP.waitForIncomingEmail(5000, 2))
				.as("the message and its blind copy did not both arrive")
				.isTrue();

		MimeMessage[] arrived = SMTP.getReceivedMessages();

		assertThat(arrived).as("one send with a blind copy is two deliveries").hasSize(2);

		for (MimeMessage one : arrived) {
			assertThat(one.getHeader("Reply-To"))
					.as("a copy of the message did not ask that a reply go to the league")
					.containsExactly(league);
		}
	}

	/** And where the blind copy goes to the league itself, which is how a record travels. */
	@Test
	void theAskIsThereWhereTheBlindCopyGoesToTheLeagueItself() throws Exception {
		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs", league);

		assertThat(SMTP.waitForIncomingEmail(5000, 2)).isTrue();

		MimeMessage[] arrived = SMTP.getReceivedMessages();

		assertThat(arrived).hasSize(2);

		for (MimeMessage one : arrived) {
			assertThat(one.getHeader("Reply-To")).containsExactly(league);
		}
	}

	/**
	 * AND THE ADDRESS TO ANSWER TO TRAVELS FROM THE SETTING, NOT FROM THE CODE.
	 *
	 * <p>The same trade as {@link #theAddressTravelsFromTheSettingAndNotFromTheCode}: the cases
	 * above are all equal when everything is right, and cannot tell an address read from the
	 * setting apart from {@code info@} written into the class. This hands the postman a league
	 * the setting does not carry, and a sender that is neither of the two.
	 */
	@Test
	void theAddressToAnswerToTravelsFromTheSettingAndNotFromTheCode() throws Exception {
		new Postman(relay, "drugacija@primer.rs", "druga-liga@primer.rs", "", "", false, tally)
				.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		assertThat(waitForOne().getHeader("Reply-To"))
				.as("the portal asked for replies to an address of its own rather than to the one"
						+ " it was given")
				.containsExactly("druga-liga@primer.rs");
	}

	/**
	 * AND SERBIAN SURVIVES THE JOURNEY.
	 *
	 * <p>Every word the portal sends is Serbian and a third of its letters are not
	 * ASCII. A subject encoded wrongly arrives as a row of question marks in the
	 * member's inbox, which is the sort of thing nobody writes a case for until it
	 * has already happened to everybody.
	 */
	@Test
	void ourLettersArriveAsOurLetters() throws Exception {
		postman.send(new Said("Potvrdite svoju adresu",
				"Dobrodošli u Balkansku trkačku ligu. Veza važi 24 sata.", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		MimeMessage arrived = waitForOne();

		assertThat(arrived.getSubject()).isEqualTo("Potvrdite svoju adresu");
		assertThat(arrived.getContent().toString())
				.contains("Dobrodošli")
				.contains("trkačku")
				.contains("važi");
	}

	/** The Content-ID the cases below give the picture, and the one the HTML must show it by. */
	private static final String CID = "ips-qr@btl.mail";

	private static Postman.Slip aSlip(String html, Postman.Drawn drawn) {
		return new Postman.Slip(html, "sr", CID, "uplatnica-2027.png", "IPS QR kod", drawn);
	}

	/** One leaf of what arrived, with the type of the multipart it sits in. */
	private record Leaf(jakarta.mail.Part part, String parent, String type) {
	}

	private static String dispositionOf(Leaf leaf) {
		try {
			return leaf.part().getDisposition();
		} catch (jakarta.mail.MessagingException unreadable) {
			throw new IllegalStateException(unreadable);
		}
	}

	private static List<Leaf> leaves(jakarta.mail.Part part, String parent) throws Exception {
		if (part.getContent() instanceof jakarta.mail.Multipart inner) {
			List<Leaf> all = new java.util.ArrayList<>();

			for (int one = 0; one < inner.getCount(); one++) {
				all.addAll(leaves(inner.getBodyPart(one), inner.getContentType()));
			}

			return all;
		}

		return List.of(new Leaf(part, parent, part.getContentType()));
	}

	/**
	 * THE PICTURE IS IN THE BODY OF THE LETTER AND NOT BESIDE IT, AND THE LETTER IS EVERYTHING A PLAIN ONE IS.
	 *
	 * <p>The owner, 21.12.2026 (PDL „QR kod za plaćanje u pismu ide u telo pisma, ne kao prilog"): „želim da bude u telu
	 * maila, da se lakse skenira, a ne kao attachment". So it is asked what that is made of, in the shape of
	 * {@code fit-platform} commit {@code e75294b}: the picture is {@code image/png} with a Content-ID and
	 * {@code Content-Disposition: inline}, it sits in {@code multipart/related} with the HTML, the HTML shows it with
	 * {@code <img src="cid:...">} and the {@code src} is the very Content-ID the picture HEADER carries (read off the
	 * received message, not off the constant of this file, so two homes of one name show), and no part of the letter
	 * is an attachment. The plain text beside the HTML stays whole, and the three things every plain letter is given
	 * are asked of it here: from {@code no-reply@}, a reply to the league, and its words in their own letters.
	 */
	@Test
	void thePictureIsInTheBodyUnderItsContentIdAndNoPartOfTheLetterIsAnAttachment() throws Exception {
		byte[] drawn = {(byte) 0x89, 'P', 'N', 'G', 0, 1, 2, 3};

		postman.sendWith(new Said("Uplatnica za članarinu", "Hvala što ste potvrdili svoju adresu.\n\nPrimalac: A & B <c>",
				WhatItIsAbout.PAYMENT), "clan@primer.rs", aSlip("Hvala što ste potvrdili svoju adresu.\n\nPrimalac: A & B <c>\n\n"
						+ com.btl.portal.domain.mail.WhatTheWelcomeSays.THE_PICTURE + "\n\nKraj", () -> drawn));

		MimeMessage arrived = waitForOne();

		assertThat(arrived.getSubject()).isEqualTo("Uplatnica za članarinu");
		assertThat(theAddressOfTheSender(arrived)).isEqualTo(from);
		assertThat(arrived.getReplyTo()[0].toString()).isEqualTo(league);
		assertThat(arrived.getAllRecipients()).extracting(Object::toString).containsExactly("clan@primer.rs");

		List<Leaf> leaves = leaves(arrived, "message");
		List<Leaf> pictures = leaves.stream().filter(leaf -> leaf.type().startsWith("image/png")).toList();

		assertThat(pictures).as("the letter arrived with exactly one picture").hasSize(1);

		Leaf picture = pictures.get(0);

		assertThat(picture.part().getDisposition()).isEqualTo(jakarta.mail.Part.INLINE);
		assertThat(picture.part().getHeader("Content-ID")).containsExactly("<" + CID + ">");
		assertThat(picture.part().getFileName()).isEqualTo("uplatnica-2027.png");
		assertThat(picture.parent()).as("the picture sits next to the HTML that names it").startsWith("multipart/related");
		assertThat(picture.part().getInputStream().readAllBytes()).isEqualTo(drawn);
		assertThat(leaves).as("no part of the letter is an attachment")
				.noneMatch(leaf -> jakarta.mail.Part.ATTACHMENT.equalsIgnoreCase(dispositionOf(leaf)));

		List<Leaf> html = leaves.stream().filter(leaf -> leaf.type().startsWith("text/html")).toList();

		assertThat(html).hasSize(1);
		assertThat(html.get(0).parent()).startsWith("multipart/alternative");

		String shown = html.get(0).part().getContent().toString();
		String headerId = picture.part().getHeader("Content-ID")[0].replaceAll("^<|>$", "");

		assertThat(shown).as("the HTML shows the picture by the Content-ID the picture carries")
				.contains("<img src=\"cid:" + headerId + "\"")
				.contains("alt=\"IPS QR kod\"").contains("width=\"320\"")
				.contains("<p>Hvala što ste potvrdili svoju adresu.</p>").contains("<p>Kraj</p>")
				.as("what is written is escaped, never read as markup")
				.contains("Primalac: A &amp; B &lt;c&gt;").doesNotContain("<c>")
				.as("the place of the picture is the picture and not a paragraph about it")
				.doesNotContain(com.btl.portal.domain.mail.WhatTheWelcomeSays.THE_PICTURE);

		List<Leaf> text = leaves.stream().filter(leaf -> leaf.type().startsWith("text/plain")).toList();

		assertThat(text).hasSize(1);
		assertThat(text.get(0).parent()).startsWith("multipart/alternative");
		assertThat(text.get(0).part().getContent().toString().strip().replace("\r\n", "\n"))
				.isEqualTo("Hvala što ste potvrdili svoju adresu.\n\nPrimalac: A & B <c>");
	}

	/**
	 * THE LINES OF A PARAGRAPH STAY LINES, AND WHAT IS WRITTEN IN AN ATTRIBUTE IS ESCAPED TOO (review of PR 955, S4 and
	 * N1). The block a member copies when he pays by hand (recipient, account, amount, purpose) is ONE paragraph of
	 * several lines, and in the HTML every line break inside it is a {@code <br>}; and the {@code alt} of the picture
	 * would break out of its quotes if a value that held a quote ever got there.
	 */
	@Test
	void theLinesOfAParagraphAreBrokenInTheHtmlAndTheAltOfThePictureIsEscaped() {
		String html = Postman.htmlOf(new Postman.Slip("Primalac: A\nRačun: B\nIznos: C\n\n"
				+ com.btl.portal.domain.mail.WhatTheWelcomeSays.THE_PICTURE, "sr", CID, "uplatnica-2027.png", "al\"t<x>&", () -> new byte[]{1}));

		assertThat(html).contains("<p>Primalac: A<br>Račun: B<br>Iznos: C</p>")
				.contains("alt=\"al&quot;t&lt;x&gt;&amp;\"").doesNotContain("alt=\"al\"t");
	}

	/** THE CONTENT-ID IS THE ONE NAME THE PICTURE AND THE HTML BOTH GO BY: a shape that is not an address is refused. */
	@Test
	void aContentIdThatIsNotLowerCaseAsciiInTheShapeOfAnAddressIsRefused() {
		for (String bad : new String[] {null, "", "ips-qr", "IPS-QR@btl.mail", "ips qr@btl.mail", "ips-qr@", "@btl.mail",
				"šifra@btl.mail"}) {
			assertThatThrownBy(() -> new Postman.Slip("x", "sr", bad, "a.png", "alt", () -> new byte[0]))
					.as("%s", bad).isInstanceOf(IllegalArgumentException.class);
		}
	}

	/**
	 * A PICTURE THAT CANNOT BE DRAWN IS THE RELAY'S KIND OF FAILURE, so whoever sent the letter answers
	 * it where he answers a relay that will not take one, and nothing leaves.
	 */
	@Test
	void aPictureThatCannotBeDrawnFailsTheLetterAsTheRelayWould() {
		assertThatThrownBy(() -> postman.sendWith(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs",
				aSlip("Telo", () -> {
					throw new java.io.IOException("could not be drawn");
				})))
				.isInstanceOf(org.springframework.mail.MailException.class);

		assertThat(SMTP.getReceivedMessages()).isEmpty();
	}

	/**
	 * A KEY IS NEVER SENT DOWN A CONNECTION THAT MIGHT NOT BE ENCRYPTED.
	 *
	 * <p>`starttls.enable` means "use it if the server offers it", so a stripping
	 * attacker on the wire gets a connection in the clear and, with authentication
	 * on, the relay's key follows it in Base64. `starttls.required` is the switch
	 * that refuses instead, and the two are separate.
	 *
	 * <p>The rule lives in the constructor rather than in a properties file because
	 * a line of configuration is one deployment away from being lost. All four
	 * combinations are here: only the dangerous one is refused, and it is refused
	 * before the server is up rather than at the first message.
	 */
	@Test
	void aPortalThatWouldSendItsKeyInTheClearDoesNotStart() {
		assertThatThrownBy(() -> new Postman(anywhere(), from, league, "brevo-korisnik", "kljuc", false, tally))
				.as("the portal carries a key and does not require TLS")
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining("starttls.required");

		/* A KEY WITH NO NAME, AND A NAME WITH NO KEY, ARE BOTH SOMEBODY SIGNING IN.
		   These two are here because the first draft of the guard asked whether
		   `mail.smtp.auth` was on, and a round on 12.09.2026 showed that is a different
		   question: Jakarta Mail sends AUTH LOGIN whenever credentials are present and
		   the server offers AUTH, whatever that switch says. Either half being set is
		   an installation that means to authenticate. */
		assertThatThrownBy(() -> new Postman(anywhere(), from, league, "brevo-korisnik", "", false, tally))
				.isInstanceOf(IllegalStateException.class);
		assertThatThrownBy(() -> new Postman(anywhere(), from, league, "", "kljuc", false, tally))
				.isInstanceOf(IllegalStateException.class);

		/* A SINGLE SPACE IS A CREDENTIAL, and a third round on 12.09.2026 found this
		   guard asking `isBlank` while the library asks `"".equals(...)`. To the
		   library a space is a value: it opens the connection, sends AUTH LOGIN, and
		   the space travels in Base64. Somebody typing a stray space into
		   `deploy/.env` is all it takes. */
		assertThatThrownBy(() -> new Postman(anywhere(), from, league, " ", " ", false, tally))
				.as("a space is nothing to us and a credential to the library")
				.isInstanceOf(IllegalStateException.class);

		assertThatCode(() -> new Postman(anywhere(), from, league, "brevo-korisnik", "kljuc", true, tally))
				.as("signing in over required TLS is the arrangement QA and production use")
				.doesNotThrowAnyException();
		assertThatCode(() -> new Postman(anywhere(), from, league, "", "", false, tally))
				.as("development signs in to nothing and must keep working")
				.doesNotThrowAnyException();
		assertThatCode(() -> new Postman(anywhere(), from, league, "", "", true, tally))
				.doesNotThrowAnyException();
	}

	/**
	 * AND THE SWITCH IS NOT DECORATION: WITH IT ON, NOTHING GOES OUT IN THE CLEAR.
	 *
	 * <p>GreenMail here offers no STARTTLS, which is exactly what a stripping
	 * attacker leaves behind. Sent with `enable` alone the message arrives anyway;
	 * with `required` the send fails and nothing reaches the server. The second
	 * half is the one that matters and the first is why it had to be measured.
	 */
	@Test
	void requiringTlsStopsTheMessageRatherThanSendingItInTheClear() throws Exception {
		JavaMailSenderImpl insisting = new JavaMailSenderImpl();

		insisting.setHost("127.0.0.1");
		insisting.setPort(SMTP.getSmtp().getPort());
		insisting.getJavaMailProperties().setProperty("mail.smtp.starttls.enable", "true");
		insisting.getJavaMailProperties().setProperty("mail.smtp.starttls.required", "true");

		assertThatThrownBy(() -> new Postman(insisting, from, league, "", "", true, tally)
				.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs"))
				.as("the message went to a server offering no STARTTLS")
				.isInstanceOf(org.springframework.mail.MailException.class);

		assertThat(SMTP.waitForIncomingEmail(200, 1))
				.as("something reached the server in the clear")
				.isFalse();
	}

	/**
	 * AND NOTHING TYPED INTO AN ADDRESS OR A SUBJECT BECOMES A HEADER.
	 *
	 * <p>A second recipient folded into the address, and a header folded into the
	 * subject, are the two shapes of the same old trick. Both are refused today by
	 * the library underneath, and that is precisely why this is here: nothing in
	 * the portal said so, and a change of how the message is assembled would take
	 * the protection away without a word.
	 */
	@Test
	void nothingFoldedIntoAnAddressOrASubjectBecomesAHeader() throws Exception {
		/* The fold is written as the two numbers rather than typed, for the same
		   reason a thin space is: a carriage return inside a string literal is
		   invisible, and a reader cannot tell it from a line somebody wrapped. */
		String fold = "" + (char) 13 + (char) 10;

		assertThatThrownBy(() -> postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT),
				"clan@primer.rs" + fold + "Bcc: haker@zlo.rs"))
				.as("a second recipient was folded into the address")
				.isInstanceOf(org.springframework.mail.MailException.class);
		assertThatThrownBy(() -> postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT),
				"clan@primer.rs,haker@zlo.rs"))
				.as("two addresses were accepted where one was asked for")
				.isInstanceOf(org.springframework.mail.MailException.class);

		postman.send(new Said("Naslov" + fold + "X-Ubaceno: da", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");

		MimeMessage arrived = waitForOne();

		assertThat(arrived.getHeader("X-Ubaceno"))
				.as("a header folded into the subject arrived as a header")
				.isNull();
		assertThat(arrived.getAllRecipients()).hasSize(1);
	}

	/**
	 * A KEY FOR THE RELAY NEVER TRAVELS WITHOUT TLS, on EVERY installation this repo
	 * deploys and not on the one somebody thought of.
	 *
	 * <p><b>The files are found, not named.</b> Until 13.09.2026 this read
	 * {@code compose.qa.yml} by its name, and on that day production got a stack of its
	 * own. Measured the same day: deleting {@code STARTTLS_REQUIRED} from the production
	 * file left the whole suite green, because nothing opened it. A list of one name is a
	 * list, and the file system already knows the answer.
	 */
	@ParameterizedTest
	@MethodSource("everyStackThisRepoDeploys")
	void everyInstallationThatSignsInAlsoRequiresTls(Path stack) throws Exception {
		Map<String, Object> forTheBackend = backendEnvironmentOf(stack);

		assertThat(forTheBackend)
				.as("%s no longer configures mail at all, so this compares nothing", stack)
				.containsKey("SPRING_MAIL_USERNAME");

		boolean signsIn = Stream.of("SPRING_MAIL_USERNAME", "SPRING_MAIL_PASSWORD")
				.anyMatch(forTheBackend::containsKey);

		if (signsIn) {
			assertThat(String.valueOf(
					forTheBackend.get("SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED")))
					.as("%s carries a key for the relay and does not require TLS, so the key can be"
							+ " stripped onto a clear connection", stack)
					.isEqualTo("true");
		}
	}

	/**
	 * Every compose file in `deploy`, asked of the folder rather than written here.
	 *
	 * <p>The floor under the floor: if the folder ever holds none, or holds only one when
	 * the repo deploys two, the case below says so instead of quietly measuring less.
	 */
	private static Stream<Path> everyStackThisRepoDeploys() throws Exception {
		try (Stream<Path> inside = Files.list(Path.of("..", "deploy"))) {
			List<Path> stacks = inside
					.filter(one -> one.getFileName().toString().startsWith("compose."))
					/* And `.yaml` too, which is Compose's own preferred spelling. Measured
					   on 13.09.2026 by a review of PR 275: a stack named that way was read
					   by nobody, while the count below went on passing on the two that
					   were - so the sentence this case holds, that a key for the relay
					   never travels without TLS, would simply not have covered it. */
					.filter(one -> one.getFileName().toString().endsWith(".yml")
							|| one.getFileName().toString().endsWith(".yaml"))
					.sorted().toList();

			assertThat(stacks)
					.as("deploy holds no compose file at all, so nothing was measured")
					.hasSizeGreaterThanOrEqualTo(2);

			return stacks.stream();
		}
	}

	/** What one stack actually hands the backend, read as values and not as text. */
	@SuppressWarnings("unchecked")
	private static Map<String, Object> backendEnvironmentOf(Path stack) throws Exception {
		Map<String, Object> compose = new Yaml()
				.load(Files.readString(stack, StandardCharsets.UTF_8));
		Map<String, Object> services = (Map<String, Object>) compose.get("services");
		Map<String, Object> backend = (Map<String, Object>) services.get("backend");

		assertThat(backend)
				.as("%s deploys no backend at all, so it hands it no settings; if that is on"
						+ " purpose this case has to say which stacks carry one", stack)
				.isNotNull();

		Object environment = backend.get("environment");

		/* Compose takes `environment` as a map or as a list of `KEY=value`, and this
		   reads the map. Written as a bare cast it would fail on the list form with a
		   ClassCastException naming neither TLS nor authentication, and the next
		   person would be tempted to make the failure go away rather than to keep what
		   it was guarding. So it says what it needs and why. */
		assertThat(environment)
				.as("%s writes its settings as a list rather than a map, and this case reads the"
						+ " map - rewrite it to read both rather than dropping it, because what it"
						+ " holds is that a key for the relay never travels without TLS", stack)
				.isInstanceOf(Map.class);

		return (Map<String, Object>) environment;
	}


	/** A sender that is never used, for the cases that only build a postman. */
	private static JavaMailSenderImpl anywhere() {
		return new JavaMailSenderImpl();
	}

	@Test
	void aMessageWithNowhereToGoIsNotSent() {
		Said said = new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT);

		assertThatThrownBy(() -> postman.send(null, "clan@primer.rs"))
				.isInstanceOf(NullPointerException.class).hasMessage("said");
		assertThatThrownBy(() -> postman.send(said, null))
				.isInstanceOf(NullPointerException.class).hasMessage("to");

		assertThat(SMTP.waitForIncomingEmail(200, 1))
				.as("something was sent anyway")
				.isFalse();
	}

	/**
	 * AND A RELAY THAT DOES NOT ANSWER IS A THROWN ERROR, NOT A SHRUG.
	 *
	 * <p>Whoever asked for the message is the one who can decide what the member
	 * should see, and that is a different answer for a confirmation link than for
	 * a reminder. Swallowed here, every failure would be a member waiting for a
	 * link that was never coming.
	 */
	@Test
	void aRelayThatDoesNotAnswerIsSaidOutLoud() {
		/* A postman pointed at a port nothing listens on, rather than the shared
		   server stopped and started again. Stopping it would be the obvious way and
		   it is not available: GreenMail's service is a Thread, and `Thread.stop` was
		   removed in Java 21. Pointing elsewhere is also the cleaner measurement,
		   because it leaves the case that follows this one untouched. */
		JavaMailSenderImpl nowhere = new JavaMailSenderImpl();

		nowhere.setHost("127.0.0.1");
		nowhere.setPort(1);
		nowhere.getJavaMailProperties().setProperty("mail.smtp.connectiontimeout", "2000");

		assertThatThrownBy(() -> new Postman(nowhere, from, league, "", "", false, tally).send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT),
				"clan@primer.rs"))
				.as("a message that could not be sent was reported as sent")
				.isInstanceOf(org.springframework.mail.MailException.class);
	}

	/**
	 * EVERY LETTER THE RELAY TOOK IS COUNTED ONCE, UNDER WHAT IT IS ABOUT, AND A BLIND COPY WITH THE ONE LETTER THAT CARRIED IT
	 * (ADL, 11.08.2026, „Portal broji poslato po danu i to se vidi u administraciji”). Three letters by the three ways there are,
	 * each about another thing, so none of the counts could have come from another.
	 */
	@Test
	void aLetterThatWentIsCountedUnderWhatItIsAboutAndSoIsItsBlindCopy() {
		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.ACCOUNT), "clan@primer.rs");
		postman.send(new Said("Naslov", "Telo", WhatItIsAbout.RESULT), "clan@primer.rs", league);
		postman.sendWith(new Said("Naslov", "Telo", WhatItIsAbout.PAYMENT), "clan@primer.rs", aSlip("Telo", () -> new byte[]{1}));

		verify(tally).went(WhatItIsAbout.ACCOUNT, false);
		verify(tally).went(WhatItIsAbout.RESULT, true);
		verify(tally).went(WhatItIsAbout.PAYMENT, false);
		verifyNoMoreInteractions(tally);
	}

	/**
	 * AND ONE THAT DID NOT GO IS COUNTED AS REFUSED AND NEVER AS GONE, whether nobody answered or there was nothing to give, and
	 * its blind copy did not go either.
	 */
	@Test
	void aLetterThatDidNotGoIsCountedAsRefusedAndStillThrown() {
		JavaMailSenderImpl nowhere = new JavaMailSenderImpl();

		nowhere.setHost("127.0.0.1");
		nowhere.setPort(1);
		nowhere.getJavaMailProperties().setProperty("mail.smtp.connectiontimeout", "2000");

		assertThatThrownBy(() -> new Postman(nowhere, from, league, "", "", false, tally)
				.send(new Said("Naslov", "Telo", WhatItIsAbout.RESULT), "clan@primer.rs", league))
				.isInstanceOf(org.springframework.mail.MailSendException.class);
		assertThatThrownBy(() -> postman.sendWith(new Said("Naslov", "Telo", WhatItIsAbout.PAYMENT), "clan@primer.rs",
				aSlip("Telo", () -> {
					throw new java.io.IOException("could not be drawn");
				})))
				.isInstanceOf(org.springframework.mail.MailPreparationException.class);

		verify(tally).refused(WhatItIsAbout.RESULT);
		verify(tally).refused(WhatItIsAbout.PAYMENT);
		verifyNoMoreInteractions(tally);
	}
}
