package com.btl.portal.deploy;

import com.btl.portal.domain.attempts.TheNetworkAsking;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.Network;
import org.testcontainers.containers.wait.strategy.Wait;
import org.testcontainers.images.builder.Transferable;
import org.testcontainers.utility.DockerImageName;

import java.io.IOException;
import java.net.Socket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * THE PORTAL'S OWN NGINX, RUN AS IT SHIPS, AND ASKED WHO IT THINKS IS CALLING.
 *
 * <p>{@code frontend/nginx.conf} and {@code frontend/nginx-to-backend.conf} are copied as they stand
 * into the image the frontend is built on ({@code frontend/Dockerfile}), beside a stand-in for the
 * backend that answers with the {@code X-Btl-Client-Address} it was handed. Each request plays the
 * edge proxy: it comes from a private Docker address, as the edge proxy does, and carries the
 * {@code X-Forwarded-For} the edge proxy writes, which is the address of ITS caller.
 *
 * <p><b>Why a running nginx and not the text of the file.</b> {@code serverConfig.test.ts} holds the
 * text to the character; what it cannot say is what nginx makes of it - which of two headers wins,
 * whether a range matches an address, whether a location that sets a header of its own drops the
 * server's. Those are questions only nginx answers.
 *
 * <p><b>Who is calling, both ways round</b> (owner, 21.11.2026: the address comes from Cloudflare's
 * header, because Cloudflare stands in front of the server; the coordinator: and only when the request
 * really came through Cloudflare):
 * <ul>
 *   <li>from one of Cloudflare's addresses, the visitor it names in {@code CF-Connecting-IP};</li>
 *   <li>from any other address, that address, whatever {@code CF-Connecting-IP} it claims;</li>
 *   <li>and whatever the caller wrote into {@code X-Btl-Client-Address} himself is replaced.</li>
 * </ul>
 */
class TheProxyInFrontOfThePortalTest {

	private static final Path FRONTEND = Path.of("..", "frontend");

	private static final String NGINX = "nginx:1.29-alpine";

	/** In {@code 104.16.0.0/13} and {@code 2606:4700::/32}, two of Cloudflare's published ranges. */
	private static final String CLOUDFLARE = "104.16.0.5";

	private static final String CLOUDFLARE_V6 = "2606:4700::6";

	/** Documentation ranges, nobody's: a visitor, and a caller that reached the server without Cloudflare. */
	private static final String VISITOR = "198.51.100.7";

	private static final String NOT_CLOUDFLARE = "203.0.113.9";

	private static final String THE_BACKEND_STAND_IN = """
			server {
			    listen 8080;
			    default_type text/plain;
			    location / {
			        return 200 "$http_x_btl_client_address";
			    }
			    location /api/previews/ {
			        return 404;
			    }
			    location ~ ^/api/my-calendar/unanswered- {
			        return 444;
			    }
			    location /api/unanswered/ {
			        return 444;
			    }
			    location /api/my-calendar/ {
			        default_type "text/calendar;charset=utf-8";
			        return 200 "BEGIN:VCALENDAR $http_x_btl_client_address %s";
			    }
			    location = /sitemap.xml {
			        types { }
			        default_type "text/xml;charset=UTF-8";
			        if ($http_x_btl_client_address = "198.51.100.66") {
			            return 444;
			        }
			        if ($http_x_btl_client_address = "198.51.100.67") {
			            return 500 "BROKEN";
			        }
			        return 200 "<urlset>THE-MAP</urlset>";
			    }
			    location ~ ^/api/previews/competitor/000001-(sr|en)$ {
			        return 200 "<title>PROFILE-PREVIEW $uri</title>";
			    }
			    location /api/previews/page/ {
			        if ($arg_address ~ "(asked|top-liste|registracija|^/(sr|en)/?$|dan/)") {
			            return 200 "<title>PAGE-PREVIEW $uri $args cookie[$http_cookie]</title>";
			        }
			        if ($arg_address ~ "not-there") {
			            return 200 "<title>PAGE-PREVIEW</title><meta name=\\"robots\\" content=\\"noindex\\" />";
			        }
			        if ($arg_address ~ "broken") {
			            return 500 "<meta name=\\"robots\\" content=\\"noindex\\" />";
			        }
			        if ($arg_address ~ "unanswered") {
			            return 444;
			        }
			        return 404;
			    }
			}
			""".formatted("one line of a calendar ".repeat(80));

	private static Network network;

	private static GenericContainer<?> backend;

	private static GenericContainer<?> portal;

	/**
	 * THE SAME PROXY WITH THE CALENDAR OF THE TELEPHONE BROUGHT BACK. Since 26.12.2026 the portal has it off (owner;
	 * {@code frontend/src/app/phoneCalendarSwitch.ts}), and the shipped file answers its addresses with a
	 * {@code return 404;} of its own. The cases about its limits, its logs and its compression are asked of this one,
	 * which is the shipped file without those lines, so what stands under them is still measured and is what a member is
	 * behind the day they are taken out. While the switch is on the two files are the same.
	 */
	private static GenericContainer<?> broughtBack;

	private static final Pattern THE_SWITCH = Pattern.compile("(?m)^export const PHONE_CALENDAR_ON: boolean = (true|false)$");

	private static final Pattern A_SHUT_LINE = Pattern.compile(
			"(location (?:/api/my-calendar/|/api/me/calendar) \\{[^}]*?)\n[ \t]*return 404;");

	private static boolean theCalendarIsOn() throws IOException {
		Matcher declared = THE_SWITCH.matcher(text(FRONTEND.resolve("src/app/phoneCalendarSwitch.ts")));

		assertThat(declared.find()).as("phoneCalendarSwitch.ts declares no switch").isTrue();

		return Boolean.parseBoolean(declared.group(1));
	}

	/** The shipped file with the two lines that shut the calendar taken out, and nothing else touched. */
	private static byte[] withTheCalendarBack() throws IOException {
		String shipped = text(FRONTEND.resolve("nginx.conf"));

		assertThat(A_SHUT_LINE.matcher(shipped).results().count()).as("lines of nginx.conf that shut the calendar")
				.isEqualTo(theCalendarIsOn() ? 0 : 2);

		return A_SHUT_LINE.matcher(shipped).replaceAll("$1").getBytes(StandardCharsets.UTF_8);
	}

	private static final HttpClient HTTP = HttpClient.newHttpClient();

	private static int nextVisitor;

	@BeforeAll
	@SuppressWarnings("resource")
	static void theProxyAsItShipsAndABackendThatSaysWhatItWasTold() throws IOException {
		network = Network.newNetwork();

		backend = new GenericContainer<>(DockerImageName.parse(NGINX))
				.withNetwork(network)
				.withNetworkAliases("backend")
				.withCopyToContainer(Transferable.of(THE_BACKEND_STAND_IN), "/etc/nginx/conf.d/default.conf")
				.withExposedPorts(8080)
				.waitingFor(Wait.forListeningPort());
		backend.start();

		portal = theProxy(lf(FRONTEND.resolve("nginx.conf")));
		broughtBack = theProxy(withTheCalendarBack());
	}

	@SuppressWarnings("resource")
	private static GenericContainer<?> theProxy(byte[] conf) throws IOException {
		GenericContainer<?> proxy = new GenericContainer<>(DockerImageName.parse(NGINX))
				.withNetwork(network)
				.withCopyToContainer(Transferable.of(conf), "/etc/nginx/conf.d/default.conf")
				.withCopyToContainer(Transferable.of(lf(FRONTEND.resolve("nginx-to-backend.conf"))),
						"/etc/nginx/nginx-to-backend.conf")
				.withCopyToContainer(Transferable.of(lf(FRONTEND.resolve("index.html"))), "/usr/share/nginx/html/index.html")
				.withCopyToContainer(Transferable.of("console.log(1)"), "/usr/share/nginx/html/assets/index-abc.js")
				.withCopyToContainer(Transferable.of("%PDF-1.4"), "/usr/share/nginx/html/BTL Statut.pdf")
				.withExposedPorts(80)
				.waitingFor(Wait.forHttp("/").forStatusCode(200));
		proxy.start();

		return proxy;
	}

	@AfterAll
	static void stopThem() {
		for (GenericContainer<?> one : new GenericContainer<?>[] {portal, broughtBack, backend}) {
			if (one != null) {
				one.stop();
			}
		}

		if (network != null) {
			network.close();
		}
	}

	private static String text(Path file) throws IOException {
		return Files.readString(file, StandardCharsets.UTF_8).replace("\r\n", "\n");
	}

	private static byte[] lf(Path file) throws IOException {
		return text(file).getBytes(StandardCharsets.UTF_8);
	}

	private static HttpResponse<String> ask(String method, String path, Map<String, String> headers) {
		return ask(portal, method, path, headers);
	}

	private static HttpResponse<String> ask(GenericContainer<?> proxy, String method, String path,
			Map<String, String> headers) {
		HttpRequest.Builder request = HttpRequest.newBuilder(
						URI.create("http://" + proxy.getHost() + ":" + proxy.getMappedPort(80) + path))
				.method(method, HttpRequest.BodyPublishers.noBody());

		headers.forEach(request::header);

		try {
			return HTTP.send(request.build(), HttpResponse.BodyHandlers.ofString());
		} catch (IOException | InterruptedException failed) {
			throw new IllegalStateException(failed);
		}
	}

	/** What the backend was told about who is asking, for a request the edge proxy passed on. */
	private static String theBackendWasTold(Map<String, String> headers) {
		HttpResponse<String> answer = ask("GET", "/api/places", headers);

		assertThat(answer.statusCode()).isEqualTo(200);

		return answer.body();
	}

	private static Map<String, String> fromTheEdge(String caller, String cloudflareSays) {
		Map<String, String> headers = new LinkedHashMap<>();

		headers.put("X-Forwarded-For", caller);

		if (cloudflareSays != null) {
			headers.put("CF-Connecting-IP", cloudflareSays);
		}

		return headers;
	}

	private static String aFreshVisitor() {
		nextVisitor++;

		return "198.51.100." + (100 + nextVisitor);
	}

	// ---------------------------------------------------------------------------- who is asking

	@Test
	void throughCloudflareItIsTheVisitorCloudflareNames() {
		assertThat(theBackendWasTold(fromTheEdge(CLOUDFLARE, VISITOR))).isEqualTo(VISITOR);
		assertThat(theBackendWasTold(fromTheEdge(CLOUDFLARE_V6, "2001:db8::5"))).isEqualTo("2001:db8::5");
	}

	@Test
	void fromAnywhereElseItIsThatAddressWhateverItClaims() {
		assertThat(theBackendWasTold(fromTheEdge(NOT_CLOUDFLARE, VISITOR))).isEqualTo(NOT_CLOUDFLARE);
		assertThat(theBackendWasTold(fromTheEdge(NOT_CLOUDFLARE, null))).isEqualTo(NOT_CLOUDFLARE);
	}

	@Test
	void aChainIsReadFromTheRightSoAForgedCloudflareInFrontOfItIsNotBelieved() {
		/* A caller who reaches the server directly can write a Cloudflare address into the chain
		   himself; what he cannot do is make the last untrusted address in it, the one the edge proxy
		   saw, anything but his own. */
		assertThat(theBackendWasTold(fromTheEdge(CLOUDFLARE + ", " + NOT_CLOUDFLARE, VISITOR)))
				.isEqualTo(NOT_CLOUDFLARE);
		assertThat(theBackendWasTold(fromTheEdge("192.0.2.1, " + CLOUDFLARE, VISITOR))).isEqualTo(VISITOR);
	}

	@Test
	void cloudflareThatNamesNobodyIsCountedAsItself() {
		assertThat(theBackendWasTold(fromTheEdge(CLOUDFLARE, null))).isEqualTo(CLOUDFLARE);
	}

	@Test
	void whatTheCallerWritesUnderTheBackendsOwnNameIsReplaced() {
		Map<String, String> headers = fromTheEdge(NOT_CLOUDFLARE, null);

		headers.put("X-Btl-Client-Address", VISITOR);

		assertThat(theBackendWasTold(headers)).isEqualTo(NOT_CLOUDFLARE);
	}

	@Test
	void theLimitsCountVisitorsAndNotTheCloudflareMachineThatCarriesThem() {
		/* `registration`: five a minute with a burst of three, so the first four are let through at
		   once and the fifth is refused. Keyed on the address the edge proxy saw, which is Cloudflare's
		   for everybody, the second visitor below would have been refused with the first. */
		String first = aFreshVisitor();

		for (int one = 1; one <= 4; one++) {
			assertThat(ask("POST", "/api/registration", fromTheEdge(CLOUDFLARE, first)).statusCode())
					.as("attempt %d", one).isEqualTo(200);
		}

		assertThat(ask("POST", "/api/registration", fromTheEdge(CLOUDFLARE, first)).statusCode()).isEqualTo(429);
		assertThat(ask("POST", "/api/registration", fromTheEdge(CLOUDFLARE, aFreshVisitor())).statusCode())
				.as("another visitor through the same Cloudflare machine").isEqualTo(200);
	}

	// --------------------------------------------------------- what one caller is, on IPv6 and IPv4

	/**
	 * FOUR REGISTRATIONS FROM ONE WAY OF WRITING AN ADDRESS, which is all the limit lets through at once, and one from
	 * another: refused where the two are one caller and let through where they are two. The backend's own rule is asked
	 * the same, so the two cannot come to count differently.
	 */
	@ParameterizedTest
	@CsvSource({
			"2001:db8:a1:1::1, 2001:db8:a1:1:ffff:ffff:ffff:ffff, true",
			"2001:db8:a2:1::1, 2001:0db8:00a2:0001:0000:0000:0000:0002, true",
			"2001:db8:a3:1::1, 2001:db8:a3:2::1, false",
			"2001:db8:a4:0:1:2:3:4, 2001:db8:a4::1, true",
			"2001:db8:a5::1, 2001:db8:a5:1::1, false",
			"2a00:a6::1, 2a00:a6:0:0:5:6:7:8, true",
			"2a00:a7::5:1:2:3:4, 2a00:a7:0:5::9, true",
			"2a00:a8::6:1:2:3:4, 2a00:a8::1, false",
			"2a01::1, 2a01:0:0:0:1:2:3:4, true",
			"2a02::7:1:2:3:4, 2a02:0:0:7::1, true",
			"2a03::7:1:2:3:4:5, 2a03:0:7:1::9, true",
			"2a04::1, 2a04:0:0:1::1, false",
			"::ffff:203.0.113.50, 203.0.113.50, true",
			"0:0:0:0:0:ffff:203.0.113.51, ::FFFF:203.0.113.51, true",
			"::ffff:203.0.113.52, ::ffff:203.0.113.53, false",
			"203.0.113.54, 203.0.113.55, false"
	})
	void anIpv6AddressIsCountedByItsNetworkAndAnIpv4ByItself(String first, String second, boolean oneCaller) {
		for (int one = 1; one <= 4; one++) {
			assertThat(ask("POST", "/api/registration", fromTheEdge(CLOUDFLARE, first)).statusCode())
					.as("attempt %d", one).isEqualTo(200);
		}

		assertThat(ask("POST", "/api/registration", fromTheEdge(CLOUDFLARE, second)).statusCode())
				.isEqualTo(oneCaller ? 429 : 200);
		assertThat(TheNetworkAsking.of(first).equals(TheNetworkAsking.of(second))).isEqualTo(oneCaller);
	}

	/** Every limit counted by the caller, each asked by a new address of one network every time. */
	@ParameterizedTest
	@CsvSource({"/sitemap.xml, b0", "/api/sign-in, b1", "/api/registration, b2", "/api/me/password, b3", "/api/cards/x, b4",
			"/api/my-calendar/x, b5", "/api/me/passport/x, b6",
			"/api/me/google-calendar, b7", "/api/me/google-calendar/start, b8",
			"/api/google-calendar/return, b9", "/api/visits, ba"})
	void aNewAddressOfTheSameNetworkDoesNotStartAnew(String path, String network) {
		GenericContainer<?> proxy = path.startsWith("/api/my-") ? broughtBack : portal;
		int refused = 0;

		for (int one = 1; one <= 130; one++) {
			/* A calendar is counted by its own address as well, so each is another one. */
			refused += ask(proxy, "GET", path + (path.startsWith("/api/my-") ? one : ""),
					fromTheEdge(CLOUDFLARE, "2001:db8:" + network + ":1::" + Integer.toHexString(one))).statusCode() == 429
					? 1 : 0;
		}

		assertThat(refused).isPositive();
		assertThat(ask(proxy, "GET", path, fromTheEdge(CLOUDFLARE, "2001:db8:" + network + ":2::1")).statusCode())
				.as("the next network").isEqualTo(200);
	}

	/** And where the address is the one nginx saw itself, without Cloudflare. */
	@Test
	void anIpv6CallerWithoutCloudflareIsCountedByItsNetworkToo() {
		for (int one = 1; one <= 4; one++) {
			assertThat(ask("POST", "/api/registration", fromTheEdge("2001:db8:c1:1::" + one, null)).statusCode())
					.isEqualTo(200);
		}

		assertThat(ask("POST", "/api/registration", fromTheEdge("2001:db8:c1:1:9:9:9:9", null)).statusCode())
				.isEqualTo(429);
	}

	/** The floor under the cases above: no limit of the file is keyed on the whole address. */
	@Test
	void everyLimitIsKeyedOnWhatOneCallerIsOrOnTheAddressAsked() throws IOException {
		assertThat(Pattern.compile("(?m)^limit_req_zone\\s+(\\S+)")
				.matcher(Files.readString(FRONTEND.resolve("nginx.conf"), StandardCharsets.UTF_8))
				.results().map(one -> one.group(1)).distinct())
				.containsExactlyInAnyOrder("$btl_counted_as", "$uri");
	}

	// ------------------------------------------------------------------ what a search engine asks for

	/**
	 * {@code robots.txt} BY THE SITE IT IS ASKED OF. Production lets everything be read, {@code /api} among it, because the
	 * pages are drawn from it, and names the map; QA is never indexed (ADL, 28.07.2026), and neither is any other site this
	 * same image stands behind. Both are the same build, so the site asked is all that tells them apart.
	 */
	@ParameterizedTest
	@ValueSource(strings = {"balkanskatrkackaliga.net", "BALKANSKATRKACKALIGA.NET"})
	void onProductionASearchEngineMayReadEverythingAndIsToldWhereTheMapIs(String site) throws IOException {
		String[] answer = asked(site, "/robots.txt");

		assertThat(answer[0]).startsWith("HTTP/1.1 200").contains("Content-Type: text/plain")
				.contains("Content-Security-Policy: ");
		assertThat(answer[1]).isEqualTo(
				"User-agent: *\nAllow: /\n\nSitemap: https://balkanskatrkackaliga.net/sitemap.xml\n");
	}

	@ParameterizedTest
	@ValueSource(strings = {"qa.balkanskatrkackaliga.net", "localhost", "balkanskatrkackaliga.net.example.org"})
	void anywhereElseItMayReadNothing(String site) throws IOException {
		String[] answer = asked(site, "/robots.txt");

		assertThat(answer[0]).startsWith("HTTP/1.1 200").contains("Content-Type: text/plain")
				.contains("Content-Security-Policy: ");
		assertThat(answer[1]).isEqualTo("User-agent: *\nDisallow: /\n");
	}

	/** The map is the backend's own answer, with its own type, or its own error: never the page of the portal with a 200. */
	@Test
	void theMapOfTheSiteIsTheBackendsAnswerOrAnErrorAndNeverThePage() {
		HttpResponse<String> answered = ask("GET", "/sitemap.xml", fromTheEdge(CLOUDFLARE, aFreshVisitor()));

		assertThat(answered.statusCode()).isEqualTo(200);
		assertThat(answered.headers().firstValue("Content-Type")).hasValue("text/xml;charset=UTF-8");
		assertThat(answered.headers().firstValue("Content-Security-Policy")).isPresent();
		assertThat(answered.body()).isEqualTo("<urlset>THE-MAP</urlset>");

		/* The two callers the stand-in refuses: one it does not answer at all, and one it answers with a 500. */
		HttpResponse<String> gone = ask("GET", "/sitemap.xml", fromTheEdge(CLOUDFLARE, "198.51.100.66"));
		HttpResponse<String> broken = ask("GET", "/sitemap.xml", fromTheEdge(CLOUDFLARE, "198.51.100.67"));

		assertThat(gone.statusCode()).isEqualTo(502);
		assertThat(gone.body()).contains("502 Bad Gateway").doesNotContain("<div id=\"root\">");
		assertThat(broken.statusCode()).isEqualTo(500);
		assertThat(broken.body()).isEqualTo("BROKEN");
		/* The control: that text is what the page is told by. */
		assertThat(ask("GET", "/sr", Map.of()).body()).contains("<div id=\"root\">");
	}

	/** The head and the body of an answer asked of a named site; the JDK's client writes no {@code Host} of ours. */
	private static String[] asked(String site, String path) throws IOException {
		try (Socket socket = new Socket(portal.getHost(), portal.getMappedPort(80))) {
			socket.getOutputStream().write(("GET " + path + " HTTP/1.1\r\nHost: " + site
					+ "\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));

			return new String(socket.getInputStream().readAllBytes(), StandardCharsets.UTF_8).split("\r\n\r\n", 2);
		}
	}

	// ---------------------------------------------------- the calendar, whose address is its secret

	/** On the file as it ships: shut while the portal has the calendar off, and passed on while it has it on. */
	@Test
	void theCalendarIsShutOnThePortalAsItShipsExactlyWhileItIsOff() throws IOException {
		int expected = theCalendarIsOn() ? 200 : 404;
		Map<String, String> caller = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		assertThat(ask("GET", "/api/my-calendar/shipped-HIDDEN.ics", caller).statusCode()).isEqualTo(expected);
		assertThat(ask("GET", "/api/me/calendar", caller).statusCode()).isEqualTo(expected);
		assertThat(ask("PUT", "/api/me/calendar", caller).statusCode()).isEqualTo(expected);
		assertThat(ask("POST", "/api/me/calendar/address", caller).statusCode()).isEqualTo(expected);
		/* The connecting of a member's Google calendar is another thing under a like name, and it stays open. */
		assertThat(ask("GET", "/api/me/google-calendar", caller).statusCode()).isEqualTo(200);
		assertThat(ask("GET", "/api/google-calendar/return", caller).statusCode()).isEqualTo(200);
		assertThat(ask("GET", "/api/places?LOGGED-shipped", caller).statusCode()).isEqualTo(200);

		assertThat(portal.getLogs())
				.contains("LOGGED-shipped")
				.doesNotContain("HIDDEN")
				.doesNotContain("my-calendar");
	}

	/**
	 * THE ADDRESS OF A CALENDAR IS IN NO LOG OF THE PROXY, whatever becomes of the request: answered, refused by the
	 * limit (which nginx writes to the error log with the whole request in it), and not answered by the backend
	 * (likewise). Beside each stands an address of another route through the same three, which IS there, so the case
	 * cannot pass because the logs were read wrongly.
	 */
	@Test
	void theAddressOfACalendarIsInNoLogWhateverBecomesOfTheRequest() {
		Map<String, String> caller = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		assertThat(ask(broughtBack, "GET", "/api/my-calendar/answered-SECRET.ics", caller).statusCode()).isEqualTo(200);
		assertThat(ask(broughtBack, "GET", "/api/my-calendar/unanswered-SECRET.ics", caller).statusCode()).isEqualTo(502);

		int refused = 0;

		for (int one = 0; one < 10; one++) {
			refused += ask(broughtBack, "GET", "/api/my-calendar/refused-SECRET.ics?from=SECRET", caller).statusCode() == 429 ? 1 : 0;
		}

		assertThat(refused).as("the limit of one address").isPositive();

		assertThat(ask(broughtBack, "GET", "/api/places?LOGGED-answered", caller).statusCode()).isEqualTo(200);
		assertThat(ask(broughtBack, "GET", "/api/unanswered/LOGGED-unanswered", caller).statusCode()).isEqualTo(502);

		for (int one = 0; one < 25; one++) {
			ask(broughtBack, "GET", "/api/cards/LOGGED-refused", caller);
		}

		assertThat(broughtBack.getLogs())
				.contains("LOGGED-answered")
				.containsPattern("upstream prematurely closed.*LOGGED-unanswered")
				.containsPattern("limiting requests.*LOGGED-refused")
				.doesNotContain("SECRET")
				.doesNotContain("my-calendar");
	}

	/**
	 * THE WAY BACK FROM GOOGLE CARRIES ITS ONE-TIME CODE, so a refusal by the limit writes nothing either; and a member who
	 * looks at his page while it is being written, and changes his mind a few times, is not refused.
	 */
	@Test
	void theLimitOnTheWayBackFromGoogleWritesNothingDownAndLetsAMemberWork() {
		Map<String, String> caller = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		for (int one = 1; one <= 30; one++) {
			assertThat(ask("PUT", "/api/me/google-calendar", caller).statusCode()).as("request %d", one).isEqualTo(200);
		}

		int refused = 0;

		for (int one = 0; one < 30; one++) {
			refused += ask("GET", "/api/google-calendar/return?code=THE-CODE", caller).statusCode() == 429 ? 1 : 0;
		}

		assertThat(refused).isPositive();
		assertThat(portal.getLogs()).doesNotContain("THE-CODE").doesNotContain("google-calendar/return");
	}

	/**
	 * THE COUNT OF VISITS IS KEPT WITH NOBODY'S ADDRESS BESIDE IT, so the proxy writes down nothing of it: not where it is
	 * answered, not where the limit refuses it, which is the line nginx writes with the address in it. A reader who opens
	 * a page a second for a minute is not refused, and the limit is no other route's.
	 */
	@Test
	void whoOpensAPageIsInNoLogAndOpeningSixtyOfThemIsNotRefused() {
		Map<String, String> caller = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		for (int one = 1; one <= 60; one++) {
			assertThat(ask("POST", "/api/visits", caller).statusCode()).as("page %d", one).isEqualTo(200);
		}

		int refused = 0;

		for (int one = 0; one < 30; one++) {
			refused += ask("POST", "/api/visits", caller).statusCode() == 429 ? 1 : 0;
		}

		assertThat(refused).isPositive();
		assertThat(ask("GET", "/api/places?LOGGED-beside-visits", caller).statusCode()).isEqualTo(200);
		assertThat(portal.getLogs()).contains("LOGGED-beside-visits").doesNotContain("/api/visits");
	}

	@Test
	void oneAddressIsCountedByItselfWhoeverAsks() {
		/* Twelve a minute with a burst of five: six at once, and the seventh is refused, each time from another
		   caller. The other address, asked by the last of them, is let through. */
		for (int one = 1; one <= 6; one++) {
			assertThat(ask(broughtBack, "GET", "/api/my-calendar/counted.ics", fromTheEdge(CLOUDFLARE, aFreshVisitor())).statusCode())
					.as("attempt %d", one).isEqualTo(200);
		}

		Map<String, String> last = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		assertThat(ask(broughtBack, "GET", "/api/my-calendar/counted.ics", last).statusCode()).isEqualTo(429);
		assertThat(ask(broughtBack, "GET", "/api/my-calendar/another.ics", last).statusCode()).isEqualTo(200);
	}

	@Test
	void oneCallerReadsManyCalendarsButNotWithoutEnd() {
		/* Google reads the calendars of many members from one address of its own, so sixty at once go through; a loop
		   over invented addresses is stopped. */
		Map<String, String> google = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		for (int one = 1; one <= 60; one++) {
			assertThat(ask(broughtBack, "GET", "/api/my-calendar/member-" + one + ".ics", google).statusCode())
					.as("calendar %d", one).isEqualTo(200);
		}

		int refused = 0;

		for (int one = 1; one <= 60; one++) {
			refused += ask(broughtBack, "GET", "/api/my-calendar/invented-" + one + ".ics", google).statusCode() == 429 ? 1 : 0;
		}

		assertThat(refused).isPositive();
	}

	@Test
	void aCalendarTravelsCompressed() {
		Map<String, String> caller = fromTheEdge(CLOUDFLARE, aFreshVisitor());

		caller.put("Accept-Encoding", "gzip");

		assertThat(ask(broughtBack, "GET", "/api/my-calendar/compressed.ics", caller).headers().allValues("Content-Encoding"))
				.containsExactly("gzip");
	}

	// ------------------------------------------------------- what a shared link shows, in which language

	private static final String SERBIAN_TITLE = "<title>Balkanska trkačka liga - svaka trka se broji!</title>";

	private static final String ENGLISH_TITLE = "<title>Balkanska trkačka liga - every race counts!</title>";

	/** The head of the page nginx sends for an address, which is all a network that runs no script reads. */
	private static String theHeadOf(String path) {
		HttpResponse<String> answer = ask("GET", path, fromTheEdge(NOT_CLOUDFLARE, null));

		assertThat(answer.statusCode()).as(path).isEqualTo(200);

		return answer.body().substring(0, answer.body().indexOf("</head>"));
	}

	private static void isTheEnglishFrontPage(String path) {
		String head = theHeadOf(path);

		assertThat(head).as(path).contains(ENGLISH_TITLE)
				.contains("<meta property=\"og:locale\" content=\"en_GB\" />")
				.contains("<meta property=\"og:locale:alternate\" content=\"sr_RS\" />")
				.contains("every race counts!\" />")
				.contains("content=\"Every race counts. The race calendar,")
				.contains("<meta property=\"og:image:alt\" content=\"Logo of the Balkan Running League\" />")
				.contains("<meta name=\"twitter:title\" content=\"Balkanska trkačka liga - every race counts!\" />")
				.doesNotContain("svaka trka se broji")
				.doesNotContain("PROFILE-PREVIEW");
	}

	private static void isTheSerbianFrontPage(String path) {
		String head = theHeadOf(path);

		assertThat(head).as(path).contains(SERBIAN_TITLE)
				.contains("<meta property=\"og:locale\" content=\"sr_RS\" />")
				.contains("<meta property=\"og:locale:alternate\" content=\"en_GB\" />")
				.contains("<meta property=\"og:image:alt\" content=\"Logo Balkanske trkačke lige\" />")
				.doesNotContain("every race counts")
				.doesNotContain("PROFILE-PREVIEW");
	}

	/** The stand in answers 404 for these, which is what the backend says of an address it does not know. */
	@Test
	void everyEnglishAddressIsSentWithTheEnglishTagsAMessengerReads() {
		for (String path : new String[] {"/en/prijava", "/en/administracija/cenovnik", "/en/kalendar", "/en/kalendar/some-race"}) {
			isTheEnglishFrontPage(path);
		}
	}

	@Test
	void theSerbianAddressesAndTheFrontPageStaySerbian() {
		for (String path : new String[] {"/", "/sr/prijava", "/sr/kalendar", "/sr/tim/a/izmena/b", "/enx", "/entry"}) {
			isTheSerbianFrontPage(path);
		}
	}

	@Test
	void aProfileIsStillAskedForItsOwnPreviewInItsOwnLanguage() {
		assertThat(theHeadOf("/en/takmicar/000001-some-name")).contains("PROFILE-PREVIEW /api/previews/competitor/000001-en")
				.doesNotContain("every race counts").doesNotContain("svaka trka se broji");
		assertThat(theHeadOf("/sr/takmicar/000001-some-name")).contains("PROFILE-PREVIEW /api/previews/competitor/000001-sr")
				.doesNotContain("every race counts").doesNotContain("svaka trka se broji");
		assertThat(theHeadOf("/en/takmicar/000001")).contains("PROFILE-PREVIEW /api/previews/competitor/000001-en");
	}

	@Test
	void aProfileTheBackendHasNothingToSayOfIsTheFrontPageOfItsOwnLanguage() {
		isTheEnglishFrontPage("/en/takmicar/000999-nobody");
		isTheSerbianFrontPage("/sr/takmicar/000999-nikoga");
	}

	/**
	 * EVERY PUBLIC PAGE IS ASKED FOR ITS OWN BLOCK, by its language and its address, and with nothing of the reader's: neither
	 * his cookie nor what stands after the question mark (PagePreviewApi; owner, 27.12.2026, step 2 of the SEO package).
	 */
	@Test
	void aPublicPageIsAskedForItsOwnBlockAndNothingOfTheReaderGoesAlong() {
		for (String path : new String[] {"/sr", "/en/", "/sr/top-liste", "/en/kalendar/asked-2027", "/sr/tim/asked", "/sr/liga/asked/",
				"/sr/registracija/ABC123", "/en/kalendar/dan/2027-04-17", "/sr/KALENDAR/asked"}) {
			String language = path.substring(1, 3);
			Map<String, String> asking = fromTheEdge(NOT_CLOUDFLARE, null);
			asking.put("Cookie", "btl_session=secret");
			String page = ask("GET", path + "?sezona=2027&address=/sr/tim/another", asking).body();

			assertThat(page).as(path)
					.contains("<title>PAGE-PREVIEW /api/previews/page/" + language + " address=" + path + " cookie[]</title>")
					.doesNotContain("svaka trka se broji").doesNotContain("every race counts");
		}
	}

	/** What does not exist is not to be indexed; a server that fails, or says nothing at all, never takes a page out of a search. */
	@Test
	void aRecordThatDoesNotExistIsNotIndexedAndAServerThatFailsIsTheFrontPage() {
		assertThat(theHeadOf("/sr/kalendar/not-there")).contains("PAGE-PREVIEW").contains("content=\"noindex\"")
				.doesNotContain("svaka trka se broji");

		for (String failing : new String[] {"broken", "unanswered"}) {
			for (String page : new String[] {"/kalendar/", "/tim/", "/liga/"}) {
				isTheSerbianFrontPage("/sr" + page + failing);
				isTheEnglishFrontPage("/en" + page + failing);
				assertThat(theHeadOf("/sr" + page + failing)).doesNotContain("\"noindex\"");
			}
		}
	}

	/** An address cannot say anything to the backend beside itself: a sign that ends a value never gets as far. */
	@Test
	void anAddressWithASignInItIsTheFrontPage() {
		for (String path : new String[] {"/sr/kalendar/asked%26x=1", "/sr/kalendar/asked%3Fx", "/sr/kalendar/asked%22%3E", "/sr/kalendar/asked%0a",
				"/sr/kalendar/asked/x/y"}) {
			isTheSerbianFrontPage(path);
		}
	}

	// ------------------------------------------------------------------- what a page may load

	private static String thePolicyTheFileDeclares() throws IOException {
		Matcher declared = Pattern.compile("map \\$host \\$btl_content_security_policy \\{\\s*default \"([^\"]+)\";")
				.matcher(Files.readString(FRONTEND.resolve("nginx.conf"), StandardCharsets.UTF_8));

		assertThat(declared.find()).as("nginx.conf declares no $btl_content_security_policy").isTrue();

		return declared.group(1);
	}

	@Test
	void everyAnswerCarriesThePolicyTheLocationsThatSetHeadersOfTheirOwnIncluded() throws IOException {
		String policy = thePolicyTheFileDeclares();

		Map<String, Integer> answers = new LinkedHashMap<>();
		answers.put("/", 200);
		answers.put("/sr/kalendar", 200);
		answers.put("/en/kalendar", 200);
		answers.put("/sr/takmicar/000127-petar-petrovic", 200);
		answers.put("/assets/index-abc.js", 200);
		answers.put("/assets/nothing-here.js", 404);
		answers.put("/BTL%20Statut.pdf", 200);
		answers.put("/api/places", 200);

		answers.forEach((path, status) -> {
			HttpResponse<String> answer = ask("GET", path, fromTheEdge(NOT_CLOUDFLARE, null));

			assertThat(answer.statusCode()).as(path).isEqualTo(status);
			assertThat(answer.headers().allValues("Content-Security-Policy")).as(path).containsExactly(policy);
		});
	}

	@Test
	void andTheOneLocationThatSetsAHeaderOfItsOwnStillSetsIt() {
		/* Two `Cache-Control` lines go out there, `expires` writing one and `add_header` the other, and
		   it is the second that this location exists for. */
		assertThat(ask("GET", "/assets/index-abc.js", Map.of()).headers().allValues("Cache-Control"))
				.contains("public, immutable");
	}

}
