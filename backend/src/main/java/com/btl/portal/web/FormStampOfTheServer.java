package com.btl.portal.web;

import com.btl.portal.domain.registration.FormStamp;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** The stamp of the registration form, keyed by the secret of the calendars ({@link FormStamp} says why). */
@Configuration
class FormStampOfTheServer {

	@Bean
	FormStamp formStamp(@Value("${btl.calendar.secret:}") String written) {
		return new FormStamp(written);
	}
}
