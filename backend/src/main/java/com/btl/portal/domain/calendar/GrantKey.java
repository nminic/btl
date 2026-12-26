package com.btl.portal.domain.calendar;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;

/**
 * THE KEY OF THE SERVER THE PERMISSIONS OF THE MEMBERS ARE SEALED UNDER.
 *
 * <p>What Google gives for a member writes into his calendar for as long as he lets it, so unlike an address or a
 * password it cannot be kept as a hash: it has to be sent again. It is sealed with AES-256-GCM instead, under a key that
 * is in the settings and never in the database, so a copy of the database opens nobody's calendar.
 *
 * <p><b>SEALED TO THE MEMBER.</b> His number goes in as what the seal vouches for, so a permission copied into another
 * member's row does not open there.
 *
 * <p><b>A KEY OF ANOTHER LENGTH COUNTS AS NONE.</b> {@code openssl rand -base64 32} writes one of the right length; a word
 * typed by hand must not quietly become the lock on every permission.
 */
public final class GrantKey {

	/** Of the key, which makes it AES-256. */
	public static final int BYTES = 32;

	private static final int NONCE_BYTES = 12;

	private static final int TAG_BITS = 128;

	/** Which way it was sealed, so another way can one day be told from this one. */
	private static final String THIS_WAY = "v1.";

	private static final String HOW = "AES/GCM/NoPadding";

	private static final SecureRandom RANDOM = new SecureRandom();

	private final byte[] key;

	/** @param written the setting as it arrived, blank when nobody set it */
	public GrantKey(String written) {
		byte[] read = inBytes(written.strip());
		this.key = read.length == BYTES ? read : null;
	}

	/** Whether a permission can be sealed and opened. */
	public boolean isSet() {
		return key != null;
	}

	/** The permission as the database may keep it, another text every time. */
	public String seal(String grant, long member) {
		return seal(grant, member, HOW);
	}

	/** With the way named, so the branch no machine can reach is reached by a case ({@link CalendarSecret#signed}). */
	String seal(String grant, long member, String how) {
		byte[] nonce = new byte[NONCE_BYTES];
		RANDOM.nextBytes(nonce);

		try {
			byte[] sealed = turned(Cipher.ENCRYPT_MODE, how, nonce, grant.getBytes(StandardCharsets.UTF_8), member);

			return THIS_WAY + Base64.getUrlEncoder().withoutPadding()
					.encodeToString(ByteBuffer.allocate(nonce.length + sealed.length).put(nonce).put(sealed).array());
		}
		catch (GeneralSecurityException impossible) {
			throw new IllegalStateException(how + " is not on this machine", impossible);
		}
	}

	/** The permission, or nothing where it was sealed under another key, to another member, or was changed since. */
	public Optional<String> open(String sealed, long member) {
		byte[] all = Base64.getUrlDecoder().decode(sealed.substring(THIS_WAY.length()));
		byte[] nonce = Arrays.copyOf(all, NONCE_BYTES);
		byte[] rest = Arrays.copyOfRange(all, Math.min(NONCE_BYTES, all.length), all.length);

		try {
			return Optional.of(new String(turned(Cipher.DECRYPT_MODE, HOW, nonce, rest, member), StandardCharsets.UTF_8));
		}
		catch (GeneralSecurityException notOurs) {
			return Optional.empty();
		}
	}

	private byte[] turned(int mode, String how, byte[] nonce, byte[] text, long member) throws GeneralSecurityException {
		Cipher cipher = Cipher.getInstance(how);
		cipher.init(mode, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, nonce));
		cipher.updateAAD(("google-calendar:" + member).getBytes(StandardCharsets.UTF_8));

		return cipher.doFinal(text);
	}

	private static byte[] inBytes(String written) {
		try {
			return Base64.getDecoder().decode(written);
		}
		catch (IllegalArgumentException notBase64) {
			return new byte[0];
		}
	}

	/** Never the key, whatever is printed. */
	@Override
	public String toString() {
		return "GrantKey[set=" + isSet() + "]";
	}
}
