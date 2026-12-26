package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.exc.MismatchedInputException;

import java.lang.reflect.ParameterizedType;
import java.lang.reflect.RecordComponent;
import java.lang.reflect.Type;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.SortedSet;
import java.util.TreeSet;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.catchThrowable;

/**
 * NO WHOLE NUMBER OF ANY BODY IS READ OUT OF A FRACTION, asked of every whole number of every body the dispatcher
 * knows ({@link AWholeNumberIsWhole}).
 *
 * <p><b>What is swept is derived and is not a list</b>, the shape of {@code NoTextHoldsAZeroTest}: the bodies are read
 * off the dispatcher ({@link TheBodyOf}), and the few that are read by hand off that file's own table, which is held
 * there to the controllers that own a mapper. A whole number added to a form tomorrow is swept without being named. A
 * numeric type this file has not met fails the walk rather than go unasked.
 *
 * <p><b>Both ways the portal reads a body</b>: from the bytes, and through a tree.
 *
 * <p><b>The control is half of it.</b> A reader that refused everything written with a point would pass the sweep, so
 * each number is also sent whole in every way JSON can write it, and has to arrive as that number.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class AWholeNumberIsWholeTest {

	private static final String OURS = "a whole number was sent with a fraction";

	@Autowired
	private ObjectMapper mapper;

	/** The dispatcher, asked which routes exist rather than told. */
	@Autowired
	@Qualifier("requestMappingHandlerMapping")
	private RequestMappingHandlerMapping mappings;

	/** One whole number of one body: the way down to it from the root, a name for an object and a 0 for a list. */
	private record Leaf(Class<?> body, List<Object> path, Class<?> type) {

		/** A document that holds this one number, written as given, and of the rest only what may not be left out. */
		String holding(String number) {
			return written(body, path, number);
		}

		private static String written(Type type, List<Object> path, String number) {
			if (path.isEmpty()) {
				return number;
			}

			if (path.getFirst() instanceof Integer) {
				return "[" + written(((ParameterizedType) type).getActualTypeArguments()[0], path.subList(1, path.size()),
						number) + "]";
			}

			List<String> fields = new ArrayList<>();

			for (RecordComponent one : ((Class<?>) type).getRecordComponents()) {
				if (one.getName().equals(path.getFirst())) {
					fields.add("\"" + one.getName() + "\":"
							+ written(one.getGenericType(), path.subList(1, path.size()), number));
				} else if (one.getType().isPrimitive()) {
					fields.add("\"" + one.getName() + "\":" + (one.getType() == boolean.class ? "false" : "7"));
				}
			}

			return "{" + String.join(",", fields) + "}";
		}

		/** What the record holds at the end of the way. */
		Object in(Object record) throws ReflectiveOperationException {
			Object at = record;

			for (Object step : path) {
				if (step instanceof Integer place) {
					at = ((List<?>) at).get(place);
				} else {
					var reader = at.getClass().getDeclaredMethod(step.toString());

					reader.setAccessible(true);
					at = reader.invoke(at);
				}
			}

			return at;
		}

		@Override
		public String toString() {
			StringBuilder way = new StringBuilder(body.getName().substring(body.getPackageName().length() + 1));

			path.forEach(step -> way.append(step instanceof Integer ? "[]" : "." + step));

			return way.toString();
		}
	}

	@SuppressWarnings("unchecked")
	private Collection<Class<?>> everyBody() throws ClassNotFoundException {
		SortedSet<Class<?>> found = new TreeSet<>(Comparator.comparing(Class::getName));

		for (HandlerMethod handler : mappings.getHandlerMethods().values()) {
			TheBodyOf.type(handler).ifPresent(found::add);
		}

		for (Map.Entry<String, String> byHand : ((Map<String, String>) ReflectionTestUtils.getField(
				NoTextHoldsAZeroTest.class, "READ_BY_HAND")).entrySet()) {
			found.add(Class.forName(getClass().getPackageName() + "." + (byHand.getValue().contains("$")
					? byHand.getValue() : byHand.getKey() + "$" + byHand.getValue())));
		}

		return found;
	}

	private static void wholeNumbersOf(Class<?> body, Type type, List<Object> path, List<Leaf> found) {
		Class<?> raw = (Class<?>) (type instanceof ParameterizedType many ? many.getRawType() : type);

		if (raw == Integer.class || raw == Long.class || raw == int.class || raw == long.class) {
			found.add(new Leaf(body, List.copyOf(path), raw));
		} else if (Collection.class.isAssignableFrom(raw)) {
			path.add(0);
			wholeNumbersOf(body, ((ParameterizedType) type).getActualTypeArguments()[0], path, found);
			path.removeLast();
		} else if (raw.isRecord()) {
			for (RecordComponent one : raw.getRecordComponents()) {
				path.add(one.getName());
				wholeNumbersOf(body, one.getGenericType(), path, found);
				path.removeLast();
			}
		} else if (Number.class.isAssignableFrom(raw) && raw != BigDecimal.class
				|| raw.isPrimitive() && raw != boolean.class) {
			throw new AssertionError(body + " holds a number of a type nobody here has asked about: " + type);
		}
	}

	private List<Leaf> everyWholeNumber() throws ClassNotFoundException {
		List<Leaf> found = new ArrayList<>();

		for (Class<?> body : everyBody()) {
			wholeNumbersOf(body, body, new ArrayList<>(), found);
		}

		return found;
	}

	/** The two ways a body is read, one after the other. */
	private List<Object> read(String document, Class<?> type) {
		return List.of(mapper.readValue(document, type), mapper.treeToValue(mapper.readTree(document), type));
	}

	@Test
	void aFractionIsRefusedInEveryWholeNumberOfEveryBody() throws Exception {
		List<Leaf> all = everyWholeNumber();
		List<String> taken = new ArrayList<>();

		for (Leaf leaf : all) {
			for (String fraction : List.of("1.9", "0.5", "-0.5", "1e-1", "1.0000001")) {
				String document = leaf.holding(fraction);
				List<Throwable> met = List.of(
						orNothing(catchThrowable(() -> mapper.readValue(document, leaf.body()))),
						orNothing(catchThrowable(() -> mapper.treeToValue(mapper.readTree(document), leaf.body()))));

				if (!met.stream().allMatch(one -> one instanceof JacksonException && one.getMessage().contains(OURS))) {
					taken.add(leaf + " at " + fraction + ": " + met);
				}
			}
		}

		/* The floor under the sweep: it found the number the finding was about, and one inside each other shape. */
		assertThat(all).extracting(Leaf::toString).contains("ResultsByTheLeagueApi$Rows.rows[].ascentM",
				"RaceWriteApi$Upsert.limitSeconds", "RaceWriteApi$Upsert.cutoffSeconds", "StatementApi$Confirming.lines[]",
				"VerificationWriteApi$Answered.raceId");
		/* AND OF EACH OF THE FOUR TYPES, so none of the four is refused by nobody having asked. */
		assertThat(all.stream().map(Leaf::type).distinct().toList())
				.containsExactlyInAnyOrder(Integer.class, Long.class, int.class, long.class);
		assertThat(taken).as("a fraction was read as a whole number").isEmpty();
	}

	private static Throwable orNothing(Throwable met) {
		return met == null ? new AssertionError("it was read") : met;
	}

	/** „1.0” is the whole number one to JSON, and the portal goes on reading it. */
	@Test
	void aWholeNumberIsReadHoweverItIsWritten() throws Exception {
		for (Leaf leaf : everyWholeNumber()) {
			for (String ten : List.of("10", "10.0", "1e1", "1.0E1", "\"10\"")) {
				for (Object read : read(leaf.holding(ten), leaf.body())) {
					assertThat(((Number) leaf.in(read)).longValue()).as(leaf + " written " + ten).isEqualTo(10);
				}
			}

			if (leaf.type().isPrimitive()) {
				/* Refused as it is read, and not by a record that could not be made out of nothing. */
				assertThatThrownBy(() -> read(leaf.holding("null"), leaf.body()))
						.isInstanceOf(MismatchedInputException.class).hasMessageContaining("null");
			} else {
				for (Object read : read(leaf.holding("null"), leaf.body())) {
					assertThat(leaf.in(read)).as(leaf + " left empty").isNull();
				}
			}
		}
	}

	/** What does not fit goes on being refused as it was, and never read as something else. */
	@ParameterizedTest
	@ValueSource(strings = {"1e400", "-1e400", "1e99999999999", "3000000000", "true", "\"1.9\"", "[]"})
	void whatIsNoWholeNumberOfThatSizeIsRefused(String written) {
		String document = "{\"rows\":[{\"ascentM\":" + written + "}]}";

		assertThatThrownBy(() -> mapper.readValue(document, ResultsByTheLeagueApi.Rows.class))
				.isInstanceOf(JacksonException.class);
		assertThatThrownBy(() -> mapper.treeToValue(mapper.readTree(document), ResultsByTheLeagueApi.Rows.class))
				.isInstanceOf(JacksonException.class);
	}
}
