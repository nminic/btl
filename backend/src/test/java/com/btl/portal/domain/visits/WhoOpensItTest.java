package com.btl.portal.domain.visits;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;

class WhoOpensItTest {

	static final String AN_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15"
			+ " (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

	static final String A_COMPUTER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"
			+ " Chrome/141.0.0.0 Safari/537.36";

	private static final String FACEBOOK_ON_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A; wv)"
			+ " AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36"
			+ " [FB_IAB/FB4A;FBAV/480.0.0.0.0;]";

	@ParameterizedTest
	@ValueSource(strings = {AN_IPHONE, FACEBOOK_ON_ANDROID,
			"Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"})
	void aPhoneIsAPhoneAndAPerson(String browser) {
		assertThat(WhoOpensIt.isAPhone(browser)).isTrue();
		assertThat(WhoOpensIt.isAMachine(browser)).isFalse();
	}

	@ParameterizedTest
	@ValueSource(strings = {A_COMPUTER,
			"Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
			"Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1 Mobile/15E148 Safari/604.1",
			"Mozilla/5.0 (Android 14; Tablet; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"})
	void aComputerAndATabletAreNot(String browser) {
		assertThat(WhoOpensIt.isAPhone(browser)).isFalse();
		assertThat(WhoOpensIt.isAMachine(browser)).isFalse();
	}

	@ParameterizedTest
	@NullSource
	@ValueSource(strings = {"", " ",
			"Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
			"Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 (compatible; Googlebot/2.1)",
			"facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
			"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/141.0.0.0 Safari/537.36",
			"curl/8.10.1", "python-requests/2.32", "Mozilla/5.0 (compatible; Baiduspider/2.0)"})
	void aMachineThatSaysSoIsOne(String browser) {
		assertThat(WhoOpensIt.isAMachine(browser)).isTrue();
	}

	@Test
	void theCaseOfTheLettersDecidesNothing() {
		assertThat(WhoOpensIt.isAMachine("SomeBOT/1.0")).isTrue();
	}
}
