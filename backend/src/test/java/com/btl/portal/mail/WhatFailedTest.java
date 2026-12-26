package com.btl.portal.mail;

import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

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
