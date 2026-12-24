package com.btl.portal.web;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.JacksonModule;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.deser.jdk.NumberDeserializers;
import tools.jackson.databind.deser.std.StdScalarDeserializer;
import tools.jackson.databind.exc.MismatchedInputException;
import tools.jackson.databind.module.SimpleModule;

/**
 * A WHOLE NUMBER IS NOT READ OUT OF A FRACTION, ASKED ONCE, WHERE A NUMBER IS READ, FOR EVERY ROUTE.
 *
 * <p><b>What it closes.</b> Jackson reads {@code 1.9} into an {@code Integer} as 1 and says nothing, so a climb of 1.9
 * metres was answered 201 and written as 1 (measured on 22.12.2026 at the league's entry of results, {@link
 * ResultsByTheLeagueApi}). Every whole number of every body was read that way: climbs, seconds, limits, seasons, marks and
 * keys, where 5.9 named the row 5.
 *
 * <p><b>Why here and not in each route</b>: the reason {@link NoTextHoldsAZero} gives for a text, word for word. A route
 * written tomorrow is covered without having been named, and {@code AWholeNumberIsWholeTest} derives what it sweeps from
 * the dispatcher.
 *
 * <p><b>It is the value that is asked and not the way it is written</b>: {@code 1.0} and {@code 1e3} are whole numbers and
 * are read as before, which is why this is not Jackson's own {@code ACCEPT_FLOAT_AS_INT} switched off, that refuses
 * {@code 1.0} as well. The portal's own forms refuse a number written with a separator before they send it („Unesi ceo
 * broj.”) and send digits alone, so nothing that goes through them is refused here.
 *
 * <p><b>What the caller is told is what he is told about a body that cannot be read, and nothing new</b>: a route that
 * reads the body through {@link WhatWasSent} or by hand answers its own {@code theFormIsNotComplete}, the league's two
 * writes of results do too ({@link ResultsByTheLeagueApi#whatCannotBeRead}), and any other route that binds it with
 * {@code @RequestBody} gives the container's 400.
 */
@Configuration(proxyBeanMethods = false)
class AWholeNumberIsWhole {

	/** Registered on the application's own mapper by Boot, as {@link NoTextHoldsAZero#noZeroInAnyText} is. */
	@Bean
	JacksonModule noFractionInAWholeNumber() {
		return new SimpleModule("noFractionInAWholeNumber")
				.addDeserializer(Integer.class, new Reading<>(Integer.class))
				.addDeserializer(int.class, new Reading<>(int.class))
				.addDeserializer(Long.class, new Reading<>(Long.class))
				.addDeserializer(long.class, new Reading<>(long.class));
	}

	/**
	 * Jackson's own reader of the type, asked one question first. Held and not subclassed, because those readers are
	 * final; what it makes of a text, of a number too large and of nothing at all is its own answer still.
	 */
	static final class Reading<T> extends StdScalarDeserializer<T> {

		private final ValueDeserializer<T> jacksons;

		@SuppressWarnings("unchecked")
		Reading(Class<T> type) {
			super(type);
			this.jacksons = (ValueDeserializer<T>) NumberDeserializers.find(type);
		}

		@Override
		public T deserialize(JsonParser parser, DeserializationContext context) {
			if (parser.currentToken() == JsonToken.VALUE_NUMBER_FLOAT
					&& parser.getDecimalValue().stripTrailingZeros().scale() > 0) {
				/* THROWN HERE AND NOT HANDED TO `reportInputMismatch`, for the reason `NoTextHoldsAZero` gives. */
				throw MismatchedInputException.from(parser, handledType(), "a whole number was sent with a fraction");
			}

			return jacksons.deserialize(parser, context);
		}

		/** Nothing at all is nothing for a wrapper and a refusal for a primitive, as Jackson's own reader has it. */
		@Override
		public Object getNullValue(DeserializationContext context) {
			return jacksons.getNullValue(context);
		}
	}
}
