package com.btl.portal.web;

import com.btl.portal.domain.calendar.GrantKey;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * WHAT THE PORTAL IS TO GOOGLE, AND THE KEY THE PERMISSIONS ARE SEALED UNDER: three settings, all of them or none.
 *
 * <p>{@code btl.google.*}, which the deploy stacks fill from their own {@code .env}. Without any of them the portal runs and
 * the calendar is not offered ({@code available} is false), which is the relay's and the translator's rule. Some of them
 * and not all, or a key of another length, is off as well and says so once at start, without a piece of any of them.
 */
@Component
final class GoogleSettings {

	private static final Logger LOG = LoggerFactory.getLogger(GoogleSettings.class);

	private final String clientId;

	private final String clientSecret;

	private final GrantKey key;

	private final boolean on;

	GoogleSettings(@Value("${btl.google.client-id:}") String clientId,
			@Value("${btl.google.client-secret:}") String clientSecret,
			@Value("${btl.google.token-key:}") String tokenKey) {
		this.clientId = clientId.strip();
		this.clientSecret = clientSecret.strip();
		this.key = new GrantKey(tokenKey);
		this.on = !this.clientId.isEmpty() && !this.clientSecret.isEmpty() && key.isSet();

		if (!on && !List.of(clientId, clientSecret, tokenKey).stream().allMatch(String::isBlank)) {
			LOG.warn("The calendar on a Google account is off: btl.google.client-id, client-secret and token-key are not"
					+ " all set, or the key is not {} bytes in base64", GrantKey.BYTES);
		}
	}

	boolean areSet() {
		return on;
	}

	String clientId() {
		return clientId;
	}

	String clientSecret() {
		return clientSecret;
	}

	GrantKey key() {
		return key;
	}
}
