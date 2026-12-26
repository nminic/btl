package com.btl.portal.web;

import com.btl.portal.domain.calendar.CalendarSecret;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * THE ONE PLACE THE SECRET OF THE CALENDARS ENTERS THE SERVER, and the one line it says about it.
 *
 * <p>{@code btl.calendar.secret}, which the deploy stacks fill from their own {@code .env}. Unset, the server comes up
 * and says so once, so that raising a stack before the secret is written there is not an outage
 * ({@link CalendarSecret} says what is off then). The line never carries the value, not even a piece of it.
 */
@Configuration(proxyBeanMethods = false)
class CalendarSecretOfTheServer {

	private static final Logger LOG = LoggerFactory.getLogger(CalendarSecretOfTheServer.class);

	@Bean
	CalendarSecret calendarSecret(@Value("${btl.calendar.secret:}") String written) {
		CalendarSecret secret = new CalendarSecret(written);

		if (!secret.isSet()) {
			LOG.warn("No calendar address can be made or shown: btl.calendar.secret is {}",
					written.isBlank() ? "not set" : "shorter than " + CalendarSecret.AT_LEAST + " characters");
		}

		return secret;
	}
}
