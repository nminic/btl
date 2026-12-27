package com.btl.portal.mail;

import com.btl.portal.domain.mail.WhatItIsAbout;
import org.junit.jupiter.api.Test;
import org.springframework.asm.ClassReader;
import org.springframework.asm.ClassVisitor;
import org.springframework.asm.Handle;
import org.springframework.asm.MethodVisitor;
import org.springframework.asm.Opcodes;
import org.springframework.asm.SpringAsmInfo;
import org.springframework.asm.Type;
import org.springframework.mail.MailSender;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * NO LETTER LEAVES THE PORTAL WITHOUT BEING COUNTED, AND NONE UNDER A WORD SOMEBODY CHOSE BY MISTAKE.
 *
 * <p>Asked of the COMPILED classes, the way {@code TheServerReadsOnlyThisClockTest} asks after the clock: a static import, a method
 * reference and a subclass are one instruction here, and none of them has to be recognised as it is written.
 *
 * <p><b>Where this stops.</b> It knows Spring's senders and {@code jakarta.mail.Transport}, which is every way to speak SMTP on
 * the class path of this server. A letter given to a relay over its own web address, by an HTTP client, would not be seen.
 */
class NoLetterGoesUncountedTest {

	private static final Path THE_PORTAL = Path.of("target", "classes", "com", "btl", "portal");

	private static final String SAID = "com/btl/portal/domain/mail/WhatTheMessageSays$Said";

	private static final String ABOUT = Type.getInternalName(WhatItIsAbout.class);

	/** One use of a method or of a constant in one compiled class. */
	private record Use(String in, String owner, String name, boolean constant) {

		String inClass() {
			return in.substring(in.lastIndexOf('/') + 1, in.indexOf('#'));
		}
	}

	private static List<Use> usesIn(Path compiled) throws IOException {
		List<Use> found = new ArrayList<>();
		ClassReader reader = new ClassReader(Files.readAllBytes(compiled));
		String type = reader.getClassName();

		reader.accept(new ClassVisitor(SpringAsmInfo.ASM_VERSION) {

			@Override
			public MethodVisitor visitMethod(int access, String method, String descriptor, String signature,
					String[] exceptions) {
				String in = type + "#" + method;

				return new MethodVisitor(SpringAsmInfo.ASM_VERSION) {

					@Override
					public void visitMethodInsn(int opcode, String owner, String name, String desc, boolean isInterface) {
						found.add(new Use(in, owner, name, false));
					}

					@Override
					public void visitFieldInsn(int opcode, String owner, String name, String desc) {
						if (opcode == Opcodes.GETSTATIC) {
							found.add(new Use(in, owner, name, true));
						}
					}

					@Override
					public void visitInvokeDynamicInsn(String name, String desc, Handle bootstrap, Object... arguments) {
						for (Object argument : arguments) {
							if (argument instanceof Handle referred) {
								found.add(new Use(in, referred.getOwner(), referred.getName(), false));
							}
						}
					}
				};
			}
		}, 0);

		return found;
	}

	private static List<Use> usesInThePortal() throws IOException {
		List<Use> found = new ArrayList<>();

		try (Stream<Path> walked = Files.walk(THE_PORTAL)) {
			List<Path> classes = walked.filter(one -> one.toString().endsWith(".class")).sorted().toList();

			assertThat(classes).as("fewer compiled classes than the portal has: is target/classes there?").hasSizeGreaterThan(300);

			for (Path compiled : classes) {
				found.addAll(usesIn(compiled));
			}
		}

		return found;
	}

	/** Whether calling this gives somebody a letter: any sender of Spring's, by any of its types, and the library under it. */
	private static boolean sends(Use one) {
		if (one.constant() || !one.name().startsWith("send") || !one.owner().contains("/mail/")
				|| one.owner().startsWith("com/btl/portal/")) {
			return false;
		}

		try {
			Class<?> type = Class.forName(one.owner().replace('/', '.'), false, NoLetterGoesUncountedTest.class.getClassLoader());

			return MailSender.class.isAssignableFrom(type) || jakarta.mail.Transport.class.isAssignableFrom(type);
		} catch (ClassNotFoundException notHere) {
			throw new AssertionError(one + " calls a class that is not there", notHere);
		}
	}

	@Test
	void oneLineOfThePortalGivesTheRelayALetterAndItIsTheOneThatCounts() throws IOException {
		assertThat(usesInThePortal().stream().filter(NoLetterGoesUncountedTest::sends).map(Use::in).toList())
				.as("a letter goes by a road that does not count it: hand it to the Postman")
				.containsExactly("com/btl/portal/mail/Postman#handOver");
	}

	/**
	 * WHAT EACH CLASS THAT MAKES THE WORDS SAYS THEY ARE ABOUT. The compiler asks every one of them for it ({@code Said} is not made
	 * without), so what is left to hold is that the answer is the right one. The classes are read off the compiled portal and not
	 * remembered: a new one fails here until somebody says which of the three it is.
	 */
	@Test
	void everyClassThatMakesTheWordsSaysWhatTheyAreAbout() throws IOException {
		Map<String, Set<String>> about = new TreeMap<>();
		List<Use> uses = usesInThePortal();

		uses.stream().filter(one -> one.owner().equals(SAID) && one.name().equals("<init>"))
				.forEach(one -> about.put(one.inClass(), new TreeSet<>()));
		uses.stream().filter(one -> one.constant() && one.owner().equals(ABOUT) && about.containsKey(one.inClass()))
				.forEach(one -> about.get(one.inClass()).add(one.name()));

		assertThat(about).isEqualTo(Map.of(
				"WhatTheMessageSays", Set.of("ACCOUNT"),
				"WhatANoticeSays", Set.of("ACCOUNT"),
				"WhatAResultChangeSays", Set.of("RESULT"),
				"WhatTheWelcomeSays", Set.of("PAYMENT"),
				"WhatAMembershipChangeSays", Set.of("PAYMENT"),
				"WhatADataCorrectionSays", Set.of("ACCOUNT"),
				"WhatAProfileChangeSays", Set.of("ACCOUNT")));
	}
}
