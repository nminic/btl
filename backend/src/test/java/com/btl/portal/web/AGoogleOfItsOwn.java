package com.btl.portal.web;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.springframework.test.context.DynamicPropertyRegistry;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * GOOGLE, AS FAR AS A CASE NEEDS IT, on this machine, so no case ever speaks to the real one. In the shapes its
 * documentation gives (OAuth 2.0 for web server applications; Calendar API v3, calendars and events, „Handle API errors").
 *
 * <p><b>EVERY PERMISSION IS OF AN ACCOUNT, AND EVERY CALENDAR IS ON ONE.</b> A calendar is there only for the account it is on,
 * so a permission of another member, taken by mistake, writes where a case can see it.
 */
final class AGoogleOfItsOwn implements AutoCloseable {

	record Asked(String verb, String path, Map<String, String> form, String body, String bearer) {

		String line() {
			return verb + " " + path;
		}
	}

	record Reply(int status, String body) {

		static Reply refusing(int status, String reason) {
			return new Reply(status, "{\"error\":{\"code\":" + status + ",\"message\":\"a sentence that quotes "
					+ "what-was-sent\",\"errors\":[{\"reason\":\"" + reason + "\"}]}}");
		}
	}

	/** @param challenge of the page the code was given on */
	record Code(String account, String challenge, String scope) {
	}

	private static final ObjectMapper JSON = new ObjectMapper();

	private final HttpServer server;

	private final ExecutorService answering = Executors.newCachedThreadPool();

	final List<Asked> asked = new CopyOnWriteArrayList<>();

	/** The code Google sent somebody back with; good once. */
	final Map<String, Code> codes = new ConcurrentHashMap<>();

	/** The permissions that stand, and the account each is of. */
	final Map<String, String> permissions = new ConcurrentHashMap<>();

	/** The account each calendar is on, by the id of the calendar. */
	final Map<String, String> on = new ConcurrentHashMap<>();

	/** What stands in each calendar, by the id of the entry; one taken out is there still, cancelled. */
	final Map<String, Map<String, Map<String, Object>>> entries = new ConcurrentHashMap<>();

	/** What is answered instead, or null to be answered as Google would. */
	volatile Function<Asked, Reply> instead = one -> null;

	/** What happens while a request is held, before it is answered. */
	volatile Consumer<Asked> meanwhile = one -> { };

	private int made;

	/** Where nobody listens, for a class that needs the settings and never asks Google anything. */
	static final String NOBODY = "http://127.0.0.1:9";

	/** The settings of a server that speaks to this address and to no other. */
	static void isSpokenTo(DynamicPropertyRegistry registry, Supplier<Object> address) {
		/* the servers of two classes stand in one process and ask one database, so the clock of neither runs */
		registry.add("btl.google.first-run-in-minutes", () -> "100000");
		registry.add("btl.google.client-id", () -> "the-client");
		registry.add("btl.google.client-secret", () -> "the-secret-of-the-client");
		registry.add("btl.google.token-key", () -> GoogleCalendarsTest.A_KEY);
		registry.add("btl.google.permissions-at", address);
		registry.add("btl.google.calendars-at", address);
	}

	AGoogleOfItsOwn() {
		try {
			server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
		}
		catch (IOException none) {
			throw new UncheckedIOException(none);
		}

		server.setExecutor(answering);
		server.createContext("/", this::answer);
		server.start();
	}

	String address() {
		return "http://127.0.0.1:" + server.getAddress().getPort();
	}

	/** As if nothing had happened yet; the server stands for every case of a class. */
	void forget() {
		asked.clear();
		codes.clear();
		permissions.clear();
		on.clear();
		entries.clear();
		instead = one -> null;
		meanwhile = one -> { };
	}

	List<String> lines() {
		return asked.stream().map(Asked::line).toList();
	}

	/** The calendars on an account. */
	List<String> calendarsOf(String account) {
		return on.entrySet().stream().filter(one -> one.getValue().equals(account)).map(Map.Entry::getKey).toList();
	}

	/** The entries of a calendar that are not cancelled, by their ids. */
	Map<String, Map<String, Object>> standingIn(String calendar) {
		return entries.get(calendar).entrySet().stream().filter(one -> !"cancelled".equals(one.getValue().get("status")))
				.collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue, (a, b) -> a, TreeMap::new));
	}

	private void answer(HttpExchange exchange) throws IOException {
		String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
		String type = String.valueOf(exchange.getRequestHeaders().getFirst("Content-Type"));
		String bearer = String.valueOf(exchange.getRequestHeaders().getFirst("Authorization")).replace("Bearer ", "");
		Asked one = new Asked(exchange.getRequestMethod(), exchange.getRequestURI().getPath(),
				type.contains("form") ? fieldsOf(body) : Map.of(), body, bearer);

		asked.add(one);
		meanwhile.accept(one);

		Reply instead = this.instead.apply(one);
		Reply reply = instead == null ? asGoogleWould(one) : instead;
		byte[] bytes = reply.body().getBytes(StandardCharsets.UTF_8);

		if (reply.status() == 302) {
			exchange.getResponseHeaders().add("Location", address() + "/elsewhere");
		}

		try {
			exchange.sendResponseHeaders(reply.status(), bytes.length == 0 ? -1 : bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		}
		catch (IOException gone) {
			/* whoever asked gave up first, which is what a case about the term asks for */
		}
	}

	static Map<String, String> fieldsOf(String form) {
		return Arrays.stream(form.split("&")).map(one -> one.split("=", 2)).collect(Collectors.toMap(one -> said(one[0]),
				one -> said(one[1])));
	}

	private static String said(String encoded) {
		return URLDecoder.decode(encoded, StandardCharsets.UTF_8);
	}

	/** Also for a case that needs something to have been done at Google before it goes on. */
	synchronized Reply asGoogleWould(Asked one) {
		if (one.path().equals("/token")) {
			return one.form().get("grant_type").equals("refresh_token") ? renewed(one.form()) : exchanged(one.form());
		}

		if (one.path().equals("/revoke")) {
			String of = permissions.get(one.form().get("token"));

			/* everything this portal was permitted on that account, at once */
			return of == null || !permissions.values().removeIf(of::equals)
					? new Reply(400, "{\"error\":\"invalid_token\"}") : new Reply(200, "{}");
		}

		String account = one.bearer().replace("access-of-", "");
		String[] parts = one.path().replaceFirst("^/calendar/v3/calendars/?", "").split("/");

		if (!permissions.containsValue(account)) {
			return Reply.refusing(401, "authError");
		}

		if (parts[0].isEmpty()) {
			String id = "kalendar-" + ++made + "@group.calendar.google.com";
			on.put(id, account);
			entries.put(id, new ConcurrentHashMap<>());

			return new Reply(200, "{\"id\":\"" + id + "\"}");
		}

		if (!account.equals(on.get(parts[0]))) {
			return Reply.refusing(404, "notFound");
		}

		return parts.length == 1 ? theCalendar(one, parts[0]) : anEntry(one, entries.get(parts[0]), parts);
	}

	private Reply theCalendar(Asked one, String id) {
		if (one.verb().equals("DELETE")) {
			on.remove(id);
			return new Reply(204, "");
		}

		return new Reply(200, "{\"id\":\"" + id + "\"}");
	}

	@SuppressWarnings("unchecked")
	private static Reply anEntry(Asked one, Map<String, Map<String, Object>> entries, String[] parts) {
		if (one.verb().equals("DELETE")) {
			Map<String, Object> there = entries.get(parts[2]);

			if (there == null || "cancelled".equals(there.get("status"))) {
				return Reply.refusing(410, "deleted");
			}

			there.put("status", "cancelled");
			return new Reply(204, "");
		}

		Map<String, Object> sent = new LinkedHashMap<>(JSON.readValue(one.body(), Map.class));
		String id = (String) sent.get("id");

		if (one.verb().equals("POST") && entries.containsKey(id)) {
			return Reply.refusing(409, "duplicate");
		}

		if (one.verb().equals("PUT") && !entries.containsKey(parts[2])) {
			return Reply.refusing(404, "notFound");
		}

		entries.put(id, sent);
		return new Reply(200, "{\"id\":\"" + id + "\"}");
	}

	private Reply renewed(Map<String, String> form) {
		String account = permissions.get(form.get("refresh_token"));

		return account == null ? new Reply(400, "{\"error\":\"invalid_grant\",\"error_description\":\"Token has been revoked\"}")
				: new Reply(200, "{\"access_token\":\"access-of-" + account + "\",\"expires_in\":3599}");
	}

	private Reply exchanged(Map<String, String> form) {
		Code code = codes.remove(form.get("code"));

		if (code == null || !code.challenge().equals(GoogleCalendars.challengeOf(form.get("code_verifier")))) {
			return new Reply(400, "{\"error\":\"invalid_grant\"}");
		}

		permissions.put("permission-of-" + code.account(), code.account());

		return new Reply(200, "{\"access_token\":\"access-of-" + code.account() + "\",\"refresh_token\":\"permission-of-"
				+ code.account() + "\",\"scope\":\"" + code.scope() + "\"}");
	}

	@Override
	public void close() {
		server.stop(0);
		answering.shutdownNow();
	}
}
