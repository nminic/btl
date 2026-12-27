package com.btl.portal.mail;

import com.btl.portal.domain.mail.WhatTheMessageSays.Said;
import com.btl.portal.domain.mail.WhatTheWelcomeSays;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.mail.javamail.MimeMessagePreparator;
import org.springframework.stereotype.Component;

import jakarta.mail.internet.InternetAddress;
import jakarta.mail.util.ByteArrayDataSource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * THE ONE THING ON THIS SERVER THAT SPEAKS TO THE OUTSIDE WORLD.
 *
 * <p>Everything about how a message is worded is decided before it gets here
 * ({@code WhatTheMessageSays}); this puts an address on it and hands it to the
 * relay. The two are apart on purpose: what a member reads is a product
 * decision that changes, and how it travels is a piece of infrastructure that
 * must not.
 *
 * <p><b>It sends from {@code no-reply@}, and that address refuses everything
 * that comes back.</b> ADL A48, 12.09.2026: {@code info@} is read by a person
 * and {@code no-reply@} is what the portal writes from, rejecting incoming mail
 * at the SMTP level rather than swallowing it, because silence is worse than a
 * refusal - somebody who replies has to learn that nobody is reading.
 *
 * <p><b>And every message asks that a reply go to {@code info@}.</b> Refusing what comes
 * back is the last line of defence and not the first: ADL A4c, 29.07.2026, puts a
 * {@code Reply-To} naming the league on every message the portal sends, so that a member
 * who answers writes to a mailbox a person reads. The address is the one configured as
 * {@code btl.mail.league}, the same one a blind copy goes to.
 *
 * <p><b>And the hyphen is the whole address.</b> The relay lets through only a
 * sender it has verified and rewrites every other one, so a portal configured
 * with {@code noreply@} does not send late mail, it sends mail that arrives from
 * a stranger. Which address it is belongs in {@code application.properties} and
 * not in this class, and {@code PostmanTest} reads that file, so what is
 * configured and what leaves cannot drift apart.
 *
 * <p><b>Nothing here holds a credential.</b> The relay, its port and its key
 * come out of the environment, through Spring's own {@code spring.mail.*}, and
 * the key lives in {@code deploy/.env} which is not in the repository and never
 * passes through anybody's hands but the owner's.
 *
 * <p><b>A failure to send is thrown, not swallowed.</b> Whoever asked for the
 * message to go is the one who can decide what a member should see, and that is
 * a different answer for a confirmation link than for a reminder. Caught here
 * and logged, every one of them would be a member waiting for a link that was
 * never coming, with a line in a file nobody reads.
 */
@Component
public class Postman {

	/**
	 * WHO THE PORTAL IS WHEN IT WRITES TO A MEMBER ITSELF.
	 *
	 * <p>PDL P13, 19.09.2026: the sender is the name of the league. It lives here, in the layer that
	 * puts a sender on a message, and {@code PairWriteApi.THE_LEAGUE} (the inbox's sender, the same
	 * decision on the other channel) is this constant, so the two cannot name the league differently.
	 */
	public static final String THE_LEAGUE = "Balkanska trkačka liga";

	private final JavaMailSender relay;

	private final String from;

	private final String league;

	private final MailTally tally;

	/**
	 * @param from        the address the portal writes from. Configured rather than
	 *                    written here, because QA and production are two
	 *                    installations of one portal and the day they must differ
	 *                    is not this class's business
	 * @param league      the address a reply is asked to go to, which is the league's own
	 *                    ({@code btl.mail.league}) and never {@code from}: that one refuses
	 *                    everything that comes back to it
	 * @param name        the name the relay is given, empty when there is none
	 * @param key         the key that goes with it
	 * @param insistsOnTls whether STARTTLS is required rather than merely offered
	 * @param tally       what every letter is counted in, gone or refused
	 */
	Postman(JavaMailSender relay, @Value("${btl.mail.from}") String from,
			@Value("${btl.mail.league}") String league,
			@Value("${spring.mail.username:}") String name,
			@Value("${spring.mail.password:}") String key,
			@Value("${spring.mail.properties.mail.smtp.starttls.required:false}") boolean insistsOnTls,
			MailTally tally) {

		/* A KEY IS NEVER SENT DOWN A CONNECTION THAT MIGHT NOT BE ENCRYPTED, and
		   this refuses to start rather than trusting anybody to remember.

		   A security round on 12.09.2026 found the two switches apart: `starttls.enable`
		   means "use it if the server offers it", so somebody on the wire who strips
		   STARTTLS out of the greeting gets a connection in the clear, and with
		   authentication on the relay's key follows it in Base64. `starttls.required`
		   is the switch that refuses instead.

		   Written as a line of configuration the fix would be one deployment away from
		   being lost. Written here it is a server that does not come up, which is the
		   loudest a mistake can be and the cheapest to find. Development authenticates
		   against nothing and is untouched.

		   AND WHAT IT ASKS IS WHETHER THERE ARE CREDENTIALS, not whether
		   `mail.smtp.auth` is on, which is where the first draft of this guard was
		   wrong and a second round caught it. Those two are not the same question:
		   Jakarta Mail sends AUTH LOGIN whenever a name and a key are present and the
		   server offers AUTH, whatever `mail.smtp.auth` says - that switch only decides
		   whether MISSING credentials abort the connection. So a deployment carrying a
		   real Brevo key and no `auth` property walked straight through the old check
		   and sent the key anyway. Measured, over a socket, against a server that
		   offered no encryption: the key arrived in Base64.

		   The name is enough to ask about: a key with no name authenticates nothing,
		   and either of them being set is somebody intending to sign in.

		   AND IT ASKS `isEmpty` AND NOT `isBlank`, which a third round caught and which
		   is the same class of mistake one more time: the question has to be the one the
		   library asks. `JavaMailSenderImpl` treats a value as absent on `"".equals(...)`
		   and on nothing else, so a single space IS a credential to it - it opens the
		   connection, sends AUTH LOGIN, and the space travels in Base64. To `isBlank` a
		   space is nothing, so the guard would have waved it through. Measured: a
		   postman built with a space for both, against a server offering no encryption,
		   authenticated and the server read the space back. */
		boolean signsIn = !name.isEmpty() || !key.isEmpty();

		if (signsIn && !insistsOnTls) {
			throw new IllegalStateException("the portal is set to sign in to the mail relay without"
					+ " requiring TLS, so its key would travel in the clear to anybody who strips"
					+ " STARTTLS off the greeting: set spring.mail.properties.mail.smtp.starttls.required");
		}

		this.relay = relay;
		this.from = from;
		this.league = league;
		this.tally = tally;
	}

	/** Sends what was said to one address, with nobody copied in. */
	public void send(Said said, String to) {
		send(said, to, null);
	}

	/**
	 * SENDS WHAT WAS SAID TO ONE ADDRESS, WITH A SECOND ONE COPIED IN BLIND.
	 *
	 * <p><b>The blind copy is a product decision and not a convenience.</b> PDL P22,
	 * the owner: „Skrivena kopija svakog takvog obavestenja ide na administrativnu
	 * adresu lige, i ista poruka ide u portalski inboks." The messages it is about are
	 * the ones the same decision calls the league's record - „Posto se istorija izmena
	 * ne cuva ni dnevnik administrativnih akcija, obavestenje mora da sadrzi staru
	 * vrednost, jer ona nigde drugde ne prezivljava." A copy the league does not hold is
	 * a record that lives in one member's mailbox alone.
	 *
	 * <p><b>Blind and not an ordinary copy, and the difference is the member's.</b>
	 * Written into {@code Cc}, every such message would tell the member that the league
	 * reads his post, and would put the league's address in the headers of a letter he
	 * may forward to anybody. What the decision asks for is a copy the league keeps, not
	 * a sentence in the member's letter.
	 *
	 * <p><b>It is one method with a nullable second address rather than two methods</b>,
	 * because there is one thing being done here - putting an address on a message and
	 * handing it to the relay - and a second method would be the same five lines with one
	 * of them missing. {@link #send(Said, String)} is that case, said once.
	 *
	 * @param to        whose message it is
	 * @param blindCopy the address that gets a copy nobody else can see, or {@code null}
	 *                  where the message is nobody's business but the addressee's
	 */
	public void send(Said said, String to, String blindCopy) {
		Objects.requireNonNull(said, "said");
		Objects.requireNonNull(to, "to");

		handOver(said, blindCopy != null, message -> {
			MimeMessageHelper letter = new MimeMessageHelper(message, StandardCharsets.UTF_8.name());

			letter.setFrom(theLeagueWritingFrom());
			letter.setTo(to);

			/* EVERY MESSAGE ASKS THAT A REPLY GO TO THE LEAGUE, with a blind copy or without
			   one. ADL A4c, 29.07.2026: the address this writes from refuses everything that
			   comes back, and „Prva odbrana je `Reply-To: info@` na svakoj poruci koju portal
			   šalje". It is set before the branch below and not inside it: the blind copy goes
			   to the same address for the messages that are the league's record, and a
			   `Reply-To` set only there would leave every other message - the confirmation
			   link, the new password - with a sender that rejects the answer. */
			letter.setReplyTo(league);

			/* An address that is not there is said by not setting the field. */
			if (blindCopy != null) {
				letter.setBcc(blindCopy);
			}

			letter.setSubject(said.subject());
			letter.setText(said.body());
		});
	}

	/**
	 * THE ONE LINE OF THIS SERVER THAT GIVES THE RELAY A LETTER, AND EVERY LETTER IS COUNTED AT IT (ADL, 11.08.2026, „Portal broji
	 * poslato po danu i to se vidi u administraciji”). {@code NoLetterGoesUncountedTest} holds that no other line of the portal
	 * sends one. A refusal is counted and thrown on, exactly as it came: whoever asked for the letter decides what to say of
	 * it, and {@link MailTally} never throws, so nothing about the count reaches him.
	 */
	private void handOver(Said said, boolean copied, MimeMessagePreparator letter) {
		try {
			relay.send(letter);
		} catch (RuntimeException refused) {
			tally.refused(said.about());

			throw refused;
		}

		tally.went(said.about(), copied);
	}

	/**
	 * THE NAME OF THE LEAGUE IN FRONT OF THE ADDRESS IT WRITES FROM.
	 *
	 * <p>A sender with a bare address and no name is what a mailbox provider sees from a
	 * stranger's script, and the name is what a member sees in the list of his inbox. PDL P13,
	 * 19.09.2026: when the portal writes to a member itself, the sender is the name of the
	 * league. The address is {@code btl.mail.from} untouched; only the name is added, and the
	 * library encodes it for the header (RFC 2047) because it is given as UTF-8 and not as a
	 * string already wrapped in angle brackets.
	 */
	private InternetAddress theLeagueWritingFrom() throws java.io.UnsupportedEncodingException {
		return new InternetAddress(from, THE_LEAGUE, StandardCharsets.UTF_8.name());
	}

	/**
	 * THE PICTURE A LETTER SHOWS IN ITS BODY, and the HTML version of the letter it is shown in.
	 *
	 * <p>The owner, 21.12.2026 (PDL „QR kod za plaćanje u pismu ide u telo pisma, ne kao prilog"): „Kad se QR šalje
	 * mailom, želim da bude u telu maila, da se lakse skenira, a ne kao attachment." So the letter is
	 * {@code multipart/related}: the plain text and its HTML as {@code multipart/alternative}, and the picture
	 * beside them with a Content-ID and {@code Content-Disposition: inline}, which the HTML shows with
	 * {@code <img src="cid:...">}. The shape of {@code fit-platform} commit {@code e75294b}, which does it for the payment code
	 * of another service over the same relay.
	 *
	 * @param html      the words of the HTML version, written as the plain ones are: paragraphs are told apart by an empty
	 *                  line, and the paragraph that is exactly {@link WhatTheWelcomeSays#THE_PICTURE} is where the
	 *                  picture goes. Escaped here, so nothing in it is ever read as markup
	 * @param language  the language the words are in, as the page names it ({@code sr}, {@code en}), written on the
	 *                  {@code html} element so that a reader that speaks the letter aloud speaks it in that language
	 * @param contentId the name the HTML refers to the picture by, lower-case ASCII in the shape {@code local@domain}
	 *                  (RFC 2392 names a Content-ID as an address), so it is written into the header and into
	 *                  the {@code cid:} link without any encoding; the {@code src} is built from this one value
	 * @param name      what the reader's mail client calls the picture
	 * @param alt       what a reader who cannot see the picture is told it is
	 * @param drawn     makes the bytes of the PNG; asked inside the message being prepared, so whatever it throws
	 *                  reaches whoever sent the letter as the relay's own kind of failure
	 *                  ({@code MailPreparationException}), and is answered where the relay's are
	 */
	public record Slip(String html, String language, String contentId, String name, String alt, Drawn drawn) {

		private static final Pattern CONTENT_ID = Pattern.compile("[a-z0-9][a-z0-9.-]*@[a-z0-9][a-z0-9.-]*");

		public Slip {
			Objects.requireNonNull(html, "html");
			Objects.requireNonNull(language, "language");
			Objects.requireNonNull(name, "name");
			Objects.requireNonNull(alt, "alt");
			Objects.requireNonNull(drawn, "drawn");

			if (contentId == null || !CONTENT_ID.matcher(contentId).matches()) {
				throw new IllegalArgumentException("A Content-ID is lower-case ASCII in the shape local@domain");
			}
		}
	}

	/** The bytes of a picture, drawn when the message is. */
	@FunctionalInterface
	public interface Drawn {

		byte[] bytes() throws IOException;
	}

	/**
	 * SENDS WHAT WAS SAID TO ONE ADDRESS, WITH THE PICTURE INSIDE THE BODY AND NOBODY COPIED IN.
	 *
	 * <p>The letter that is not only words: the payment slip a member is sent (owner, 23.10.2026, and since
	 * 21.12.2026 the IPS QR code is in the body and not an attachment, the picture being easier to scan
	 * there). A {@link SimpleMailMessage} cannot carry a picture, so this one is a MIME message, with
	 * the same three things every message here is given - who it is from, who it is to, and that a reply
	 * goes to the league (ADL A4c) - and its text in UTF-8. The plain text stays whole for a reader whose mail
	 * program shows no HTML, and no part of the message is an attachment.
	 */
	public void sendWith(Said said, String to, Slip slip) {
		Objects.requireNonNull(said, "said");
		Objects.requireNonNull(to, "to");
		Objects.requireNonNull(slip, "slip");

		handOver(said, false, message -> {
			MimeMessageHelper letter = new MimeMessageHelper(message, MimeMessageHelper.MULTIPART_MODE_MIXED_RELATED,
					StandardCharsets.UTF_8.name());

			letter.setFrom(theLeagueWritingFrom());
			letter.setTo(to);
			letter.setReplyTo(league);
			letter.setSubject(said.subject());
			letter.setText(said.body(), htmlOf(slip));

			letter.addInline(slip.contentId(), slip.name(),
					new ByteArrayDataSource(slip.drawn().bytes(), "image/png"));
		});
	}

	/** The most the picture is shown wide, in pixels: what the owner asked, 21.12.2026 („do oko 320 px širine"). */
	static final int PICTURE_WIDTH = 320;

	/**
	 * THE HTML OF THE LETTER, made out of the same words as the plain text: a paragraph for every empty line, a line
	 * break for every other, everything escaped, and the picture where the words say it goes. No logo and no colours
	 * (owner, 21.12.2026, a: „bez logoa i boja").
	 */
	static String htmlOf(Slip slip) {
		StringBuilder html = new StringBuilder("<!DOCTYPE html><html lang=\"").append(escaped(slip.language()))
				.append("\"><body>");

		for (String paragraph : slip.html().split("\n{2,}")) {
			if (paragraph.strip().equals(WhatTheWelcomeSays.THE_PICTURE)) {
				html.append("<p><img src=\"cid:").append(slip.contentId()).append("\" alt=\"").append(escaped(slip.alt()))
						.append("\" width=\"").append(PICTURE_WIDTH).append("\" style=\"max-width:100%;height:auto\"></p>");
			} else {
				html.append("<p>").append(escaped(paragraph.strip()).replace("\n", "<br>")).append("</p>");
			}
		}

		return html.append("</body></html>").toString();
	}

	private static String escaped(String text) {
		return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
	}
}
