package com.btl.portal.mail;

import java.nio.charset.StandardCharsets;
import java.net.Socket;
import java.net.ServerSocket;
import java.io.PrintStream;
import java.io.InputStreamReader;
import java.io.BufferedReader;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.MailAuthenticationException;
import org.springframework.mail.MailException;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.api.Test;
import jakarta.mail.MessagingException;
import org.springframework.mail.MailSendException;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.assertj.core.api.Assertions.assertThat;

/**
 * NO ADDRESS GOES INTO A LOG WITH A LETTER THAT DID NOT GO OUT (finding Z2 of the review of PR 1022). The words of the
 * mail library's exceptions quote it, so what a route does with the exception it caught is hand it to
 * {@link WhatFailed#kindOf} and nothing else. Asked of every {@code catch (MailException ...)} the portal has, so a
 * route written tomorrow is asked too.
 */
class WhatFailedTest {

	private static final Pattern CATCHES_THE_POST = Pattern.compile("catch \\(MailException (\\w+)\\)\\s*\\{");

	@Test
	void theKindIsNamedAndNothingTheFailureSays() {
		assertThat(WhatFailed.kindOf(new MailSendException("Illegal address petar@primer.rs",
				new IllegalStateException("cannot send to petar@primer.rs"))))
				.isEqualTo("MailSendException after IllegalStateException");
	}

	/**
	 * A letter can fail before any message is tried, and then nothing is listed per message and the reason is the cause:
	 * the relay does not take the password of the portal, which no other failure may be mistaken for.
	 */
	@Test
	void aRelayThatDoesNotLetThePortalInIsToldByTheKindOfThatFailure() {
		assertThat(WhatFailed.kindOf(new MailAuthenticationException("535 petar@primer.rs",
				new IllegalStateException("the password of petar@primer.rs"))))
				.isEqualTo("MailAuthenticationException after IllegalStateException");
	}

	/**
	 * THE SIX WAYS A RELAY WAS SEEN TO FAIL ALIKE (finding S2 of the review of PR 1032), each against a relay that
	 * answers so, through the sender the portal sends with. Every reply carries an address, and none of it is told.
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"RCPT|550 5.1.1 petar@primer.rs: no such mailbox|SendFailedException after SMTPAddressFailedException, the relay answered 550",
			"RCPT|450 4.2.1 petar@primer.rs: try later|SendFailedException after SMTPAddressFailedException, the relay answered 450",
			"MAIL|553 5.7.1 liga@primer.rs: sender not allowed|SMTPSendFailedException after SMTPSenderFailedException, the relay answered 553",
			"MAIL|452 4.5.3 petar@primer.rs: quota spent|SMTPSendFailedException, the relay answered 452",
			"END|554 5.7.1 petar@primer.rs: refused as spam|SMTPSendFailedException, the relay answered 554",
			"END||MessagingException after SocketTimeoutException"})
	void aRefusalOfTheRelayIsToldByItsKindAndNumberAndNeverItsWords(String at, String answer, String said) throws Exception {
		try (ARelayThatRefuses relay = new ARelayThatRefuses(at, answer)) {
			JavaMailSenderImpl sender = new JavaMailSenderImpl();
			sender.setHost("localhost");
			sender.setPort(relay.port());
			sender.getJavaMailProperties().put("mail.smtp.timeout", "1000");
			SimpleMailMessage letter = new SimpleMailMessage();
			letter.setFrom("liga@primer.rs");
			letter.setTo("petar@primer.rs");
			letter.setText("zdravo");

			MailException failed = catchThrowableOfType(MailException.class, () -> sender.send(letter));

			assertThat(WhatFailed.kindOf(failed)).isEqualTo("MailSendException after " + said);
		}
	}

	/**
	 * AND WHERE IT TURNS THE PORTAL AWAY BEFORE ANY LETTER (finding N2 of the review of PR 1037): at the greeting and at
	 * the login the number stands only in the words of the mail library, and „try later" must not read as „wrong key".
	 */
	@ParameterizedTest
	@CsvSource(delimiter = '|', value = {
			"HELLO|421 4.7.0 petar@primer.rs: busy|MailSendException after MessagingException, the relay answered 421",
			"HELLO|554 5.7.1 petar@primer.rs: not you|MailSendException after MessagingException, the relay answered 554",
			"AUTH|535 5.7.8 petar@primer.rs: wrong key|MailAuthenticationException after AuthenticationFailedException, the relay answered 535",
			"AUTH|454 4.7.0 petar@primer.rs: try later|MailAuthenticationException after AuthenticationFailedException, the relay answered 454"})
	void aRelayThatTurnsThePortalAwayIsToldByItsNumber(String at, String answer, String said) throws Exception {
		try (ARelayThatRefuses relay = new ARelayThatRefuses(at, answer)) {
			JavaMailSenderImpl sender = new JavaMailSenderImpl();
			sender.setHost("localhost");
			sender.setPort(relay.port());
			sender.getJavaMailProperties().put("mail.smtp.timeout", "1000");

			if (at.equals("AUTH")) {
				sender.setUsername("portal");
				sender.setPassword("tajna");
				sender.getJavaMailProperties().put("mail.smtp.auth", "true");
			}

			SimpleMailMessage letter = new SimpleMailMessage();
			letter.setFrom("liga@primer.rs");
			letter.setTo("petar@primer.rs");

			MailException failed = catchThrowableOfType(MailException.class, () -> sender.send(letter));

			assertThat(WhatFailed.kindOf(failed)).isEqualTo(said);
		}
	}

	/** A number is read out of words only where they are the mail library's and stand as a reply stands. */
	@Test
	void wordsThatOnlyHoldANumberAreNotAReply() {
		for (Exception failure : new Exception[] {new IllegalStateException("550 petar@primer.rs"),
				new MessagingException("the letter 550 of petar@primer.rs"), new MessagingException("5501 bytes"),
				new MessagingException("response: 550 petar@primer.rs"), new MessagingException()}) {
			assertThat(WhatFailed.kindOf(new MailSendException(Map.of("letter", failure))))
					.doesNotContain("answered");
		}
	}

	/** A chain may carry more than one number, and the first is the one the letter was refused with. */
	@Test
	void theFirstNumberOfTheChainIsTheOneTold() {
		assertThat(WhatFailed.kindOf(new MailSendException(Map.of("letter", new Answered(450, new Answered(550, null))))))
				.endsWith(", the relay answered 450");
	}

	/** The mail library's own exceptions say their number by this name. */
	public static final class Answered extends IllegalStateException {

		private final int code;

		Answered(int code, Throwable under) {
			super(under);
			this.code = code;
		}

		public int getReturnCode() {
			return code;
		}
	}

	/** A relay for one letter: it agrees to everything except at one step, where it says what it was given to say. */
	private static final class ARelayThatRefuses implements AutoCloseable {

		private final ServerSocket listening = new ServerSocket(0);

		private final Thread serving;

		ARelayThatRefuses(String at, String answer) throws IOException {
			serving = new Thread(() -> {
				try (Socket sender = listening.accept();
						BufferedReader heard = new BufferedReader(new InputStreamReader(sender.getInputStream(),
								StandardCharsets.US_ASCII))) {
					PrintStream say = new PrintStream(sender.getOutputStream(), true, StandardCharsets.US_ASCII);
					say.print((at.equals("HELLO") ? answer : "220 relay") + "\r\n");

					for (String line = heard.readLine(); line != null; line = heard.readLine()) {
						if (line.startsWith("MAIL") && at.equals("MAIL") || line.startsWith("RCPT") && at.equals("RCPT")) {
							say.print(answer + "\r\n");
						} else if (line.startsWith("DATA")) {
							say.print("354 go on\r\n");

							while (!".".equals(heard.readLine())) {
								/* the letter itself */
							}

							/* Nothing to say is a relay that has gone quiet: the sender's own wait ends it. */
							if (answer != null) {
								say.print(at.equals("END") ? answer + "\r\n" : "250 ok\r\n");
							}
						} else if (line.startsWith("EHLO") && at.equals("AUTH")) {
							say.print("250-relay\r\n250 AUTH PLAIN LOGIN\r\n");
						} else if (line.startsWith("AUTH")) {
							say.print(answer + "\r\n");
						} else if (line.startsWith("QUIT")) {
							say.print("221 bye\r\n");
						} else {
							say.print("250 ok\r\n");
						}
					}
				} catch (IOException gone) {
					/* The sender hung up, which ends the letter and the relay alike. */
				}
			});
			serving.start();
		}

		int port() {
			return listening.getLocalPort();
		}

		@Override
		public void close() throws IOException, InterruptedException {
			listening.close();
			serving.join(5000);
		}
	}

	/** What a line of the log may be handed beside its sentence in a class that sends letters. */
	private static final Pattern MAY_BE_LOGGED = Pattern.compile(
			/* the kind of a failure of the post, and of the column of a letter */
			"WhatFailed\\.kindOf\\(\\w+\\)|kind\\.get\\(\\)\\.column\\(\\)"
			/* a key or a number of an account or a member */
			+ "|(\\w+\\.)?(account|member)(\\(\\))?|memberNumber"
			/* a picture, the moment and the fault that is not the post's */
			+ "|key|clock\\.instant\\(\\)|photo|notRemoved|theLetterFailed");

	/** A way of writing a line whose arguments are not read here. */
	private static final Pattern UNREAD_BY_THIS_FLOOR = Pattern.compile(
			"\\b(?i:log|logger)\\s*\\.\\s*at(Trace|Debug|Info|Warn|Error|Level)\\s*\\(|System\\s*\\.\\s*(out|err)\\b|printStackTrace");

	/**
	 * NO ADDRESS STANDS BESIDE THE SENTENCE EITHER (finding N1 of the review of PR 1032): every line of the log in every
	 * class that knows the postman or a sender of mail is a written sentence and, beside it, only what
	 * {@link #MAY_BE_LOGGED} names. A new argument fails here until it is named. Such a class writes no line this floor
	 * cannot read: no fluent call of the logger and no print of its own. <b>The bottom of it:</b> it reads the name and not the value, so an address
	 * kept under one of those names would pass.
	 */
	@Test
	void everyLineOfTheLogInAClassThatSendsNamesNoAddress() throws IOException {
		List<String> handed = new ArrayList<>();
		int sending = 0;

		try (Stream<Path> sources = Files.walk(Path.of("src", "main", "java"))) {
			for (Path source : sources.filter(Files::isRegularFile).toList()) {
				String written = Files.readString(source);

				if (!written.contains("Postman") && !written.contains("MailSender")) {
					continue;
				}

				sending += written.contains("postman.send") ? 1 : 0;
				Matcher unread = UNREAD_BY_THIS_FLOOR.matcher(written);

				while (unread.find()) {
					handed.add(source.getFileName() + " writes by " + unread.group());
				}

				Matcher line = Pattern.compile("\\b(?i:log|logger)\\s*\\.\\s*(trace|debug|info|warn|error)\\s*\\(")
						.matcher(written);

				while (line.find()) {
					List<String> arguments = argumentsFrom(written, line.end());

					if (!arguments.getFirst().matches("(\\s*\"([^\"\\\\]|\\\\.)*\"\\s*\\+?)+")) {
						handed.add(source.getFileName() + " builds its sentence: " + arguments.getFirst());
					}

					arguments.stream().skip(1).map(String::strip).filter(one -> !MAY_BE_LOGGED.matcher(one).matches())
							.forEach(one -> handed.add(source.getFileName() + " logs " + one));
				}
			}
		}

		assertThat(sending).as("classes that send letters").isGreaterThanOrEqualTo(14);
		assertThat(handed).isEmpty();
	}

	/** The arguments of the call that opens just before {@code from}, split at its own commas. */
	private static List<String> argumentsFrom(String written, int from) {
		List<String> arguments = new ArrayList<>();
		int start = from;
		boolean inAString = false;

		for (int at = from, open = 1; open > 0; at++) {
			char one = written.charAt(at);

			if (inAString) {
				at += one == '\\' ? 1 : 0;
				inAString = one != '"';
				continue;
			}

			inAString = one == '"';
			open += one == '(' ? 1 : one == ')' ? -1 : 0;

			if (one == ',' && open == 1 || open == 0) {
				arguments.add(written.substring(start, at).strip());
				start = at + 1;
			}
		}

		return arguments;
	}

	/** Every catch of the post in the portal, as the file it is in and what it does with what it caught. */
	private static List<String> usesOfWhatWasCaught() {
		List<String> uses = new ArrayList<>();

		try (Stream<Path> sources = Files.walk(Path.of("src", "main", "java"))) {
			for (Path source : sources.filter(Files::isRegularFile).toList()) {
				String written = Files.readString(source);
				Matcher caught = CATCHES_THE_POST.matcher(written);

				while (caught.find()) {
					int end = caught.end();

					for (int open = 1; open > 0; end++) {
						open += written.charAt(end) == '{' ? 1 : written.charAt(end) == '}' ? -1 : 0;
					}

					/* A brace inside a string comes in a pair in a log line, so the count still ends where the block does. */
					String block = written.substring(caught.end(), end);
					String name = caught.group(1);
					String beside = block.replace("WhatFailed.kindOf(" + name + ")", "");

					/* AND IT SAYS WHOM, so that a line about a letter that did not go out can be acted on. */
					if (!Pattern.compile("(account|member)\\w*(\\(\\))?\\s*,", Pattern.CASE_INSENSITIVE).matcher(block).find()) {
						uses.add(source.getFileName() + " does not say which account or member");
					}

					uses.add(source.getFileName() + (Pattern.compile("\\b" + name + "\\b").matcher(beside).find()
							? " uses the exception itself" : " names its kind or nothing"));
				}
			}
		} catch (IOException gone) {
			throw new UncheckedIOException(gone);
		}

		return uses;
	}

	@Test
	void everyRouteThatMeetsARefusalOfThePostLogsItsKindAndNeverTheExceptionItself() {
		assertThat(usesOfWhatWasCaught()).as("catches of MailException under src/main/java").hasSizeGreaterThanOrEqualTo(14)
				.allSatisfy(one -> assertThat(one).endsWith("names its kind or nothing"));
	}
}
