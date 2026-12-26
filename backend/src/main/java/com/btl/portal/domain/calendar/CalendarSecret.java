package com.btl.portal.domain.calendar;

import com.btl.portal.domain.token.SecretToken;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.Base64;
import java.util.Optional;

/**
 * THE SECRET OF THE SERVER THE ADDRESSES OF THE CALENDARS ARE MADE OF.
 *
 * <p><b>Why an address is worked out and not kept.</b> It is a secret worth as much as a password to what it opens
 * (ADL: „URL feeda je tajna koja vredi kao pristup"), and a member has to be able to read it again on the day he adds
 * it to a second device. Kept as it is, a copy of the database would open every calendar; kept only as a hash, it
 * could be shown once and never again. So the row keeps a salt and the hash of the address, and the address is
 * HMAC-SHA256 of the salt under this secret: a copy of the database without the server gives nobody's address, and
 * the server without the row gives none either.
 *
 * <p><b>WITHOUT THE SECRET THE PORTAL RUNS AND THE CALENDAR IS OFF</b> ({@link #isSet}), which is the relay's and the
 * translator's rule: a portal that cannot hand out a new address is a smaller failure than one that will not come up.
 * What is off is making an address and showing one. An address already handed out goes on answering, because it is
 * looked up by its hash, which needs no secret; the phones of the members do not go quiet because a setting was lost.
 *
 * <p><b>A secret too short counts as none</b> ({@link #AT_LEAST}): what an address is worth is what this is worth, so
 * a word typed by hand must not quietly become the lock on every member's calendar.
 */
public final class CalendarSecret {

	/** {@code openssl rand -base64 32}, which the runbook names, writes 44. */
	public static final int AT_LEAST = 32;

	/** What is signed is said to be what it is, so the same secret could never be made to sign something else. */
	private static final String WHAT_FOR = "my-calendar:";

	/** What an application looks at to know a calendar by, and a part of what is hashed: without it the address is
	 *  another address, and there is no second way in. */
	private static final String ENDING = ".ics";

	private static final String HMAC = "HmacSHA256";

	private final byte[] secret;

	/** @param written the setting as it arrived, blank when nobody set it */
	public CalendarSecret(String written) {
		String stripped = written.strip();
		this.secret = stripped.length() < AT_LEAST ? null : stripped.getBytes(StandardCharsets.UTF_8);
	}

	/** Whether an address can be made and shown. */
	public boolean isSet() {
		return secret != null;
	}

	/** The last part of the address this salt gives, ending included, or nothing where there is no secret of the server. */
	public Optional<String> addressOf(String salt) {
		return isSet() ? Optional.of(signed(salt, HMAC)) : Optional.empty();
	}

	/**
	 * The address this salt gives, if it is the one the row was made with.
	 *
	 * <p>Not when the secret of the server has been changed since: the old address still answers, and what this would
	 * print is one nobody ever had. The member is then offered a new one and is not shown a wrong one.
	 */
	public Optional<String> addressOf(String salt, String hash) {
		return addressOf(salt).filter(address -> SecretToken.matches(address, hash));
	}

	/** With the algorithm named, so the branch no machine can reach is reached by a case ({@link SecretToken#hashOf}). */
	String signed(String salt, String algorithm) {
		try {
			Mac mac = Mac.getInstance(algorithm);
			mac.init(new SecretKeySpec(secret, algorithm));

			return Base64.getUrlEncoder().withoutPadding()
					.encodeToString(mac.doFinal((WHAT_FOR + salt).getBytes(StandardCharsets.UTF_8))) + ENDING;
		}
		catch (GeneralSecurityException impossible) {
			throw new IllegalStateException(algorithm + " is not on this machine", impossible);
		}
	}

	/** Never the secret, whatever is printed. */
	@Override
	public String toString() {
		return "CalendarSecret[set=" + isSet() + "]";
	}
}
