package com.btl.portal.domain.registration;

import com.btl.portal.domain.calendar.CalendarSecret;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * WHEN THE REGISTRATION FORM WAS OPENED, WRITTEN SO THAT ONLY THIS SERVER CAN HAVE WRITTEN IT.
 *
 * <p>Owner, 27.12.2026 (ADL, „zaštita registracije od robota"): „Uradi korak 1", a hidden field and a
 * shortest time of filling the form in. The time is measured by the server, so it cannot be a number the
 * browser makes up: the server hands out its own moment, signed, when the form is opened, and reads it
 * back with the registration. Nothing is stored, so a form open for hours, two tabs and a second press
 * all carry a stamp that still reads.
 *
 * <p><b>The key is the secret of the calendars where the server has one</b> ({@link CalendarSecret}),
 * with a purpose of its own in front of what is signed, so that a form left open survives a restart.
 * Where there is none the key is drawn when the server starts, and a stamp from before the restart is
 * then one that cannot be read, which the route answers by asking for the form to be opened again.
 *
 * <p><b>A stamp is good for a day</b> ({@link #LONGEST}), so one fetched once does not open the door for
 * ever. A person whose form stood open longer sees nothing of it: the route asks for the form to be opened
 * again and the screen does that and sends by itself ({@code Registration.tsx}). A machine that waits three
 * seconds passes either way, which is the boundary of the first step.
 */
public final class FormStamp {

	/** The shortest a person is taken to need to fill the form in. */
	public static final Duration SHORTEST = Duration.ofSeconds(3);

	/** The oldest a stamp may be; one older is asked for again. */
	public static final Duration LONGEST = Duration.ofHours(24);

	/** What is signed is said to be what it is, so this key never signs a calendar address and the other way round. */
	private static final String WHAT_FOR = "registration-form:";

	private static final String HMAC = "HmacSHA256";

	/** Milliseconds, a dot, the signature. Eighteen digits always fit a long. */
	private static final Pattern SHAPE = Pattern.compile("(\\d{1,18})\\.[A-Za-z0-9_-]+");

	private final byte[] key;

	/** @param secretOfTheServer the setting as it arrived, blank when nobody set it */
	public FormStamp(String secretOfTheServer) {
		String stripped = secretOfTheServer.strip();

		if (stripped.length() < CalendarSecret.AT_LEAST) {
			this.key = new byte[32];
			new SecureRandom().nextBytes(this.key);
		}
		else {
			this.key = stripped.getBytes(StandardCharsets.UTF_8);
		}
	}

	/** The stamp of a form opened at this moment. */
	public String openedAt(Instant when) {
		return signed(when.toEpochMilli(), HMAC);
	}

	/** The moment a stamp says, or nothing where this server did not write it. */
	public Optional<Instant> read(String stamp) {
		if (stamp == null) {
			return Optional.empty();
		}

		Matcher shaped = SHAPE.matcher(stamp);

		if (!shaped.matches()) {
			return Optional.empty();
		}

		Instant said = Instant.ofEpochMilli(Long.parseLong(shaped.group(1)));

		return MessageDigest.isEqual(openedAt(said).getBytes(StandardCharsets.UTF_8),
				stamp.getBytes(StandardCharsets.UTF_8)) ? Optional.of(said) : Optional.empty();
	}

	/** With the algorithm named, so the branch no machine can reach is reached by a case. */
	String signed(long millis, String algorithm) {
		try {
			Mac mac = Mac.getInstance(algorithm);
			mac.init(new SecretKeySpec(key, algorithm));

			return millis + "." + Base64.getUrlEncoder().withoutPadding()
					.encodeToString(mac.doFinal((WHAT_FOR + millis).getBytes(StandardCharsets.UTF_8)));
		}
		catch (GeneralSecurityException impossible) {
			throw new IllegalStateException(algorithm + " is not on this machine", impossible);
		}
	}
}
