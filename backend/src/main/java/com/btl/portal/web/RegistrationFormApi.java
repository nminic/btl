package com.btl.portal.web;

import com.btl.portal.domain.registration.FormStamp;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Clock;

/**
 * THE MOMENT THE REGISTRATION FORM WAS OPENED, which the screen asks for when it draws the form and
 * sends back with what was typed ({@link RegistrationApi} reads it). Open to anybody, as registering is,
 * and it writes nothing down ({@link FormStamp}).
 *
 * <p>A route of its own and not a {@code GET} on {@code /api/registration}: nginx limits that exact
 * address, and reading the moment would spend what a registration has.
 */
@RestController
class RegistrationFormApi {

	static final String ASKED_AT = "/api/registration/form";

	private final FormStamp stamp;

	private final Clock clock;

	RegistrationFormApi(FormStamp stamp, Clock clock) {
		this.stamp = stamp;
		this.clock = clock;
	}

	record Opened(String formOpened) {
	}

	@GetMapping(ASKED_AT)
	Opened open() {
		return new Opened(stamp.openedAt(clock.instant()));
	}
}
