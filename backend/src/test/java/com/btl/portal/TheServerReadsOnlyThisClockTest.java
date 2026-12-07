package com.btl.portal;

import org.junit.jupiter.api.Test;
import org.springframework.asm.ClassReader;
import org.springframework.asm.ClassVisitor;
import org.springframework.asm.Handle;
import org.springframework.asm.MethodVisitor;
import org.springframework.asm.Opcodes;
import org.springframework.asm.SpringAsmInfo;
import org.springframework.asm.Type;

import java.io.IOException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.net.URI;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.chrono.IsoChronology;
import java.time.chrono.JapaneseDate;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.GregorianCalendar;
import java.util.List;
import java.util.TimeZone;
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

	/** The one reading allowed, which is where the clock comes from. */
	private static final String THE_ONE = "com/btl/portal/WhatTimeItIs#clock: java/time/Clock.systemDefaultZone";

	/**
	 * Whether {@code owner.name desc} asks the machine what time it is. It is a question about the SHAPE
	 * of the call and no list of types or of names stands in it (review of PR 880, NIZAK 1):
	 * <ul>
	 *   <li>every {@code now} and {@code dateNow} of anything under {@code java.time} that is not handed a
	 *       {@code Clock}: so {@code JapaneseDate.now()} and {@code IsoChronology.INSTANCE.dateNow()} are
	 *       found with {@code LocalDate.now()}, and a type {@code java.time} gains tomorrow with them;</li>
	 *   <li>every STATIC of {@code java.time.Clock} (an instance's {@code withZone} makes a clock of one it was handed) that makes a clock without being handed a {@code Clock}
	 *       or an {@code Instant} to start from;</li>
	 *   <li>every {@code Calendar.getInstance}, and every constructor of {@code Date} and
	 *       {@code GregorianCalendar} that is handed no field to build from (no {@code int}, no
	 *       {@code long}, no text): none, a zone, a locale, or both.</li>
	 * </ul>
	 * {@code TheServerReadsOnlyThisClockTest.theShapeIsRightForEveryOverloadTheJdkHas} asks the JDK itself
	 * that this holds for every overload it has.
	 */
	static boolean asksTheMachine(String owner, String name, String descriptor, boolean isStatic) {
		if (owner.startsWith("java/time/") && (name.equals("now") || name.equals("dateNow"))) {
			return !descriptor.contains("Ljava/time/Clock;");
		}

		return switch (owner) {
			case "java/time/Clock" -> isStatic && descriptor.endsWith(")Ljava/time/Clock;")
					&& !descriptor.substring(0, descriptor.indexOf(')')).contains("Ljava/time/Clock;")
					&& !descriptor.substring(0, descriptor.indexOf(')')).contains("Ljava/time/Instant;");
			case "java/time/InstantSource" -> name.equals("system");
			case "java/lang/System" -> name.equals("currentTimeMillis") || name.equals("nanoTime");
			case "java/util/Date", "java/util/GregorianCalendar" -> name.equals("<init>") && handedNoField(descriptor);
			case "java/util/Calendar" -> name.equals("getInstance");
			default -> false;
		};
	}

	/** Whether none of the parameters is a number or a text, which is what a constructor builds a moment from. */
	private static boolean handedNoField(String descriptor) {
		for (Type parameter : Type.getArgumentTypes(descriptor)) {
			if (parameter.getSort() != Type.OBJECT || parameter.getClassName().equals("java.lang.String")) {
				return false;
			}
		}

		return true;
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

					private void heard(String owner, String name, String desc, boolean isStatic) {
						if (asksTheMachine(owner, name, desc, isStatic)) {
							found.add(type + "#" + method + ": " + owner + "." + name);
						}
					}

					@Override
					public void visitMethodInsn(int opcode, String owner, String name, String desc,
							boolean isInterface) {
						heard(owner, name, desc, opcode == Opcodes.INVOKESTATIC);
					}

					@Override
					public void visitInvokeDynamicInsn(String name, String desc, Handle bootstrap,
							Object... arguments) {
						for (Object argument : arguments) {
							if (argument instanceof Handle referred) {
								heard(referred.getOwner(), referred.getName(), referred.getDesc(), referred.getTag() == Opcodes.H_INVOKESTATIC);
							}
						}
					}

					@Override
					public void visitLdcInsn(Object constant) {
						if (constant instanceof Handle referred) {
							heard(referred.getOwner(), referred.getName(), referred.getDesc(), referred.getTag() == Opcodes.H_INVOKESTATIC);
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
				forms + "theMachinesClock: java/time/Clock.systemUTC",
				forms + "theMachinesClockOfAZone: java/time/Clock.system",
				forms + "aCalendarOfAZone: java/util/Calendar.getInstance",
				forms + "aGregorianOfAZone: java/util/GregorianCalendar.<init>",
				forms + "aChronologyNow: java/time/chrono/IsoChronology.dateNow",
				forms + "aJapaneseNow: java/time/chrono/JapaneseDate.now");
	}

	/**
	 * The shape is asked of the JDK, overload by overload, and nothing here lists a name: every public
	 * {@code now} and {@code dateNow} of every class under {@code java.time} (found by walking the runtime
	 * image), every {@code Calendar.getInstance}, and every constructor of {@code Date} and
	 * {@code GregorianCalendar}. The floor is that the walk found the forms this class was written for.
	 */
	@Test
	void theShapeIsRightForEveryOverloadTheJdkHas() throws Exception {
		List<String> nows = new ArrayList<>();
		Path runtime = FileSystems.getFileSystem(URI.create("jrt:/")).getPath("/modules/java.base/java/time");

		try (Stream<Path> walked = Files.walk(runtime)) {
			for (Path file : walked.filter(one -> one.toString().endsWith(".class")).sorted().toList()) {
				String name = file.toString().substring("/modules/java.base/".length(),
						file.toString().length() - ".class".length());
				Class<?> type = Class.forName(name.replace('/', '.'), false, ClassLoader.getPlatformClassLoader());

				for (Method method : type.getMethods()) {
					if (method.getDeclaringClass() == type && (method.getName().equals("now") || method.getName().equals("dateNow"))) {
						String descriptor = Type.getMethodDescriptor(method);

						nows.add(name + "." + method.getName() + descriptor);
						assertThat(asksTheMachine(name, method.getName(), descriptor, Modifier.isStatic(method.getModifiers())))
								.as("%s.%s%s", name, method.getName(), descriptor)
								.isEqualTo(!descriptor.contains("Ljava/time/Clock;"));
					}
				}
			}
		}

		assertThat(nows).as("the walk of java.time found fewer forms than there are")
				.contains("java/time/LocalDate.now()Ljava/time/LocalDate;",
						"java/time/chrono/JapaneseDate.now()Ljava/time/chrono/JapaneseDate;",
						"java/time/chrono/IsoChronology.dateNow()Ljava/time/LocalDate;")
				.hasSizeGreaterThan(30);

		int getInstances = 0;

		for (Method method : Calendar.class.getMethods()) {
			if (method.getName().equals("getInstance")) {
				getInstances++;
				assertThat(asksTheMachine("java/util/Calendar", "getInstance", Type.getMethodDescriptor(method), true))
						.as("%s", method).isTrue();
			}
		}

		assertThat(getInstances).as("Calendar.getInstance has an overload for a zone, a locale and both").isGreaterThanOrEqualTo(4);

		int constructors = 0;

		for (Class<?> type : List.of(GregorianCalendar.class, Date.class)) {
			for (var constructor : type.getConstructors()) {
				constructors++;
				boolean handedAField = false;

				for (Class<?> parameter : constructor.getParameterTypes()) {
					handedAField |= parameter.isPrimitive() || parameter == String.class;
				}

				assertThat(asksTheMachine(Type.getInternalName(type), "<init>", Type.getConstructorDescriptor(constructor), false))
						.as("%s", constructor).isEqualTo(!handedAField);
			}
		}

		assertThat(constructors).isGreaterThanOrEqualTo(6);

		/* EVERY STATIC OF Clock THAT MAKES A CLOCK, asked of the JDK like the rest (review of PR 883, NIZAK 1): the one that
		   makes the machine's clock is handed a zone and no clock and no instant, so a reader narrowed to the statics
		   handed nothing at all lost Clock.system(zone) and Clock.tickMillis(zone) with every other case green. */
		List<String> made = new ArrayList<>();

		for (Method method : Clock.class.getMethods()) {
			if (Modifier.isStatic(method.getModifiers()) && method.getReturnType() == Clock.class) {
				String descriptor = Type.getMethodDescriptor(method);
				boolean startsFromOne = false;

				for (Class<?> parameter : method.getParameterTypes()) {
					startsFromOne |= parameter == Clock.class || parameter == Instant.class;
				}

				made.add(method.getName() + descriptor);
				assertThat(asksTheMachine("java/time/Clock", method.getName(), descriptor, true))
						.as("Clock.%s%s", method.getName(), descriptor).isEqualTo(!startsFromOne);
			}
		}

		assertThat(made).as("the walk of Clock found fewer forms than there are")
				.contains("system(Ljava/time/ZoneId;)Ljava/time/Clock;", "systemUTC()Ljava/time/Clock;",
						"fixed(Ljava/time/Instant;Ljava/time/ZoneId;)Ljava/time/Clock;",
						"offset(Ljava/time/Clock;Ljava/time/Duration;)Ljava/time/Clock;")
				.hasSizeGreaterThanOrEqualTo(8);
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

		Clock theMachinesClockOfAZone() {
			return Clock.system(ZoneOffset.UTC);
		}

		Calendar aCalendarOfAZone() {
			return Calendar.getInstance(TimeZone.getTimeZone(ZoneOffset.UTC));
		}

		GregorianCalendar aGregorianOfAZone() {
			return new GregorianCalendar(TimeZone.getTimeZone(ZoneOffset.UTC));
		}

		LocalDate aChronologyNow() {
			return IsoChronology.INSTANCE.dateNow();
		}

		JapaneseDate aJapaneseNow() {
			return JapaneseDate.now();
		}

		GregorianCalendar aGregorianOfAFixedDay() {
			return new GregorianCalendar(2027, 0, 1);
		}

		LocalDate aNowOfTheBean(Clock clock) {
			return LocalDate.now(clock);
		}

		Date aStoredMoment(long at) {
			return new Date(at);
		}
	}
}
