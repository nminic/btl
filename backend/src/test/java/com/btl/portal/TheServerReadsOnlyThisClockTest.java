package com.btl.portal;

import org.junit.jupiter.api.Test;
import org.springframework.asm.ClassReader;
import org.springframework.asm.ClassVisitor;
import org.springframework.asm.Handle;
import org.springframework.asm.MethodVisitor;
import org.springframework.asm.SpringAsmInfo;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.function.Supplier;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * NO CLASS OF THE PORTAL ASKS THE MACHINE WHAT TIME IT IS, BUT THE ONE THAT HANDS OUT THE CLOCK.
 *
 * <p>Owner, 05.12.2026, ADL „Faza 0: sva čitanja pravog sata na serveru prelaze na zajednički sat".
 * Five readings went round {@code WhatTimeItIs} until that day, and a pinned day reaches only what
 * reads the bean: one reading left on the machine is a server that is on two days at once, and the
 * disagreement reads as a bug in the portal rather than in the pin. This is the backend's twin of
 * {@code frontend/src/clock/oneClock.test.ts}, which holds the same rule over the screens.
 *
 * <p><b>It asks the COMPILED classes, not the source.</b> The frontend asks the source because a
 * pattern over the text of a call is the cheapest question there; here the compiler has already
 * answered it. Every way of writing a call - a static import, {@code Instant::now}, a fully named
 * {@code java.time.LocalDate.now()}, a lambda, a nested class - ends as one instruction naming the
 * owner, the method and its descriptor, and that is what is read, through the ASM that Spring ships.
 * So the rule is a question about the shape of the call, and the descriptor is what tells
 * {@code now(clock)} from {@code now()} and from {@code now(zone)}, which reads the machine too.
 *
 * <p><b>What counts as asking the machine:</b> every {@code now} of a {@code java.time} type that is
 * not handed a {@code Clock}; {@code Clock.system*} and {@code Clock.tick*} of a zone;
 * {@code InstantSource.system}; {@code System.currentTimeMillis} and {@code System.nanoTime};
 * {@code new Date()}, {@code new GregorianCalendar()} and {@code Calendar.getInstance}, with no
 * argument; and any of these taken as a method reference.
 *
 * <p><b>What it does not see, written down rather than left to be found:</b> a call made through
 * reflection; the clocks inside libraries (Spring's scheduler, the {@code Expires} of
 * {@code ResponseCookie}, the log's time stamps); {@code now()} in SQL; and the modification time of
 * a file. {@code WhatTimeItIs} names each of them and why it is left.
 */
class TheServerReadsOnlyThisClockTest {

	private static final Path THE_PORTAL = Path.of("target", "classes", "com", "btl", "portal");

	private static final Path THE_CASES = Path.of("target", "test-classes", "com", "btl", "portal");

	/** The types whose {@code now} reads the machine unless it is handed a clock. */
	private static final Set<String> WITH_A_NOW = Set.of("java/time/Instant", "java/time/LocalDate",
			"java/time/LocalDateTime", "java/time/LocalTime", "java/time/ZonedDateTime",
			"java/time/OffsetDateTime", "java/time/OffsetTime", "java/time/Year", "java/time/YearMonth",
			"java/time/MonthDay");

	private static final Set<String> THE_MACHINES_CLOCKS = Set.of("systemUTC", "systemDefaultZone", "system",
			"tickSeconds", "tickMinutes", "tickMillis");

	/** The one reading allowed, which is where the clock comes from. */
	private static final String THE_ONE = "com/btl/portal/WhatTimeItIs#clock: java/time/Clock.systemDefaultZone";

	/** Whether {@code owner.name desc} asks the machine what time it is. */
	static boolean asksTheMachine(String owner, String name, String descriptor) {
		if (WITH_A_NOW.contains(owner) && name.equals("now")) {
			return !descriptor.contains("Ljava/time/Clock;");
		}

		return switch (owner) {
			case "java/time/Clock" -> THE_MACHINES_CLOCKS.contains(name);
			case "java/time/InstantSource" -> name.equals("system");
			case "java/lang/System" -> name.equals("currentTimeMillis") || name.equals("nanoTime");
			case "java/util/Date", "java/util/GregorianCalendar" -> name.equals("<init>") && descriptor.equals("()V");
			case "java/util/Calendar" -> name.equals("getInstance") && descriptor.startsWith("()");
			default -> false;
		};
	}

	/** Every reading of the machine's clock in one compiled class, as {@code class#method: owner.name}. */
	static List<String> readingsIn(Path compiled) throws IOException {
		List<String> found = new ArrayList<>();
		ClassReader reader = new ClassReader(Files.readAllBytes(compiled));
		String type = reader.getClassName();

		reader.accept(new ClassVisitor(SpringAsmInfo.ASM_VERSION) {

			@Override
			public MethodVisitor visitMethod(int access, String method, String descriptor, String signature,
					String[] exceptions) {

				return new MethodVisitor(SpringAsmInfo.ASM_VERSION) {

					private void heard(String owner, String name, String desc) {
						if (asksTheMachine(owner, name, desc)) {
							found.add(type + "#" + method + ": " + owner + "." + name);
						}
					}

					@Override
					public void visitMethodInsn(int opcode, String owner, String name, String desc,
							boolean isInterface) {
						heard(owner, name, desc);
					}

					@Override
					public void visitInvokeDynamicInsn(String name, String desc, Handle bootstrap,
							Object... arguments) {
						for (Object argument : arguments) {
							if (argument instanceof Handle referred) {
								heard(referred.getOwner(), referred.getName(), referred.getDesc());
							}
						}
					}

					@Override
					public void visitLdcInsn(Object constant) {
						if (constant instanceof Handle referred) {
							heard(referred.getOwner(), referred.getName(), referred.getDesc());
						}
					}
				};
			}
		}, 0);

		return found;
	}

	private static List<Path> everyClassUnder(Path folder) throws IOException {
		try (Stream<Path> walked = Files.walk(folder)) {
			return walked.filter(one -> one.toString().endsWith(".class")).sorted().toList();
		}
	}

	@Test
	void noClassOfThePortalButTheOneThatHandsOutTheClockReadsTheMachine() throws IOException {
		List<Path> classes = everyClassUnder(THE_PORTAL);
		List<String> readings = new ArrayList<>();

		for (Path compiled : classes) {
			readings.addAll(readingsIn(compiled));
		}

		assertThat(classes)
				.as("fewer compiled classes than the portal has, so this read less than it says: is"
						+ " target/classes there?")
				.hasSizeGreaterThan(300);
		assertThat(readings)
				.as("these classes ask the machine what time it is instead of the server's one clock, so a"
						+ " pinned day does not reach them: take the Clock bean (WhatTimeItIs) and ask it")
				.containsExactly(THE_ONE);
	}

	/**
	 * The reader is shown every form it exists for, and the two that read a stored moment rather than
	 * the machine, so that a reader that stopped seeing any of them fails here rather than passing the
	 * case above over nothing.
	 */
	@Test
	void theReaderSeesEveryFormOfTheCallAndNothingElse() throws IOException {
		List<String> heard = new ArrayList<>(readingsIn(THE_CASES.resolve(
				TheServerReadsOnlyThisClockTest.class.getSimpleName() + "$Forms.class")));

		String forms = "com/btl/portal/TheServerReadsOnlyThisClockTest$Forms#";

		assertThat(heard).containsExactlyInAnyOrder(
				forms + "aStaticNow: java/time/Instant.now",
				forms + "aNowOfAZone: java/time/LocalDate.now",
				forms + "aReference: java/time/Instant.now",
				forms + "lambda$aLambda$0: java/time/Instant.now",
				forms + "theMillis: java/lang/System.currentTimeMillis",
				forms + "aDateOfNow: java/util/Date.<init>",
				forms + "theMachinesClock: java/time/Clock.systemUTC");
	}

	/** Every form, compiled with the cases so the reader has real instructions to read. */
	@SuppressWarnings("unused")
	static final class Forms {

		Instant aStaticNow() {
			return Instant.now();
		}

		LocalDate aNowOfAZone() {
			return LocalDate.now(ZoneOffset.UTC);
		}

		Supplier<Instant> aReference() {
			return Instant::now;
		}

		Supplier<Instant> aLambda() {
			return () -> Instant.now();
		}

		long theMillis() {
			return System.currentTimeMillis();
		}

		Date aDateOfNow() {
			return new Date();
		}

		Clock theMachinesClock() {
			return Clock.systemUTC();
		}

		LocalDate aNowOfTheBean(Clock clock) {
			return LocalDate.now(clock);
		}

		Date aStoredMoment(long at) {
			return new Date(at);
		}
	}
}
