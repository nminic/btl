package com.btl.portal.domain.calendar;

import com.btl.portal.domain.token.SecretToken;
import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class CalendarSecretTest {

	private static final String OF_THE_SERVER = "a-secret-of-a-case-and-of-no-server";

	private static final String SALT = "so-jednog-reda";

	@Test
	void theAddressIsTheSaltSignedByTheSecretOfTheServer() throws Exception {
		Mac mac = Mac.getInstance("HmacSHA256");
		mac.init(new SecretKeySpec(OF_THE_SERVER.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
		String signed = Base64.getUrlEncoder().withoutPadding()
				.encodeToString(mac.doFinal(("my-calendar:" + SALT).getBytes(StandardCharsets.UTF_8)));

		assertThat(new CalendarSecret(OF_THE_SERVER).addressOf(SALT)).contains(signed + ".ics");
		assertThat(signed).hasSize(43);
	}

	@Test
	void anotherSaltAndAnotherSecretEachGiveAnotherAddress() {
		CalendarSecret secret = new CalendarSecret(OF_THE_SERVER);

		assertThat(secret.addressOf("so-drugog-reda")).isPresent().isNotEqualTo(secret.addressOf(SALT));
		assertThat(new CalendarSecret(OF_THE_SERVER + "x").addressOf(SALT)).isPresent()
				.isNotEqualTo(secret.addressOf(SALT));
	}

	@Test
	void theAddressIsShownOnlyWhereItIsTheOneTheRowWasMadeWith() {
		CalendarSecret secret = new CalendarSecret(OF_THE_SERVER);
		String address = secret.addressOf(SALT).orElseThrow();
		String hash = SecretToken.hashOf(address);

		assertThat(secret.addressOf(SALT, hash)).contains(address);
		assertThat(new CalendarSecret(OF_THE_SERVER + "x").addressOf(SALT, hash)).isEmpty();
		assertThat(new CalendarSecret("").addressOf(SALT, hash)).isEmpty();
	}

	@Test
	void aSecretShorterThanThirtyTwoIsNoSecret() {
		assertThat(new CalendarSecret("x".repeat(32)).isSet()).isTrue();
		assertThat(new CalendarSecret("x".repeat(31)).isSet()).isFalse();
		assertThat(new CalendarSecret("  " + "x".repeat(31) + "\n").isSet()).as("what surrounds it is not of it").isFalse();
		assertThat(new CalendarSecret("").isSet()).isFalse();
		assertThat(new CalendarSecret("").addressOf(SALT)).isEmpty();
	}

	@Test
	void itIsNeverPrinted() {
		assertThat(new CalendarSecret(OF_THE_SERVER).toString()).isEqualTo("CalendarSecret[set=true]");
	}

	@Test
	void anAlgorithmTheMachineDoesNotHaveIsSaidAndNotSwallowed() {
		assertThatThrownBy(() -> new CalendarSecret(OF_THE_SERVER).signed(SALT, "NoSuchHmac"))
				.isInstanceOf(IllegalStateException.class).hasMessage("NoSuchHmac is not on this machine");
	}
}
