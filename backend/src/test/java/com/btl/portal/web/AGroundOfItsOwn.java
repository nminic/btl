package com.btl.portal.web;

import com.btl.portal.domain.course.Grounds;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * OPENSTREETMAP AND THE HEIGHTS ON THIS MACHINE, so no case asks anybody. It answers with a piece of a real ground and with
 * a slope, until a case says otherwise, and remembers what it was asked.
 */
final class AGroundOfItsOwn implements AutoCloseable {

	/** Drawn once for all the cases, for they are the same tiles. */
	private static final Map<String, byte[]> SLOPE = new ConcurrentHashMap<>();

	final List<String> questions = new CopyOnWriteArrayList<>();

	final List<String> tiles = new CopyOnWriteArrayList<>();

	/** Everything that came along with the questions, as „name: value". */
	final List<String> headers = new CopyOnWriteArrayList<>();

	private final HttpServer server;

	private final ExecutorService threads = Executors.newCachedThreadPool();

	private volatile HttpHandler ground;

	private volatile HttpHandler heights;

	AGroundOfItsOwn() {
		try {
			server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		}
		catch (IOException taken) {
			throw new UncheckedIOException(taken);
		}

		asUsual();
		server.setExecutor(threads);
		server.createContext("/ground", exchange -> {
			remember(exchange);
			questions.add(URLDecoder.decode(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8),
					StandardCharsets.UTF_8));
			ground.handle(exchange);
		});
		server.createContext("/heights/", exchange -> {
			remember(exchange);
			tiles.add(exchange.getRequestURI().getPath());
			heights.handle(exchange);
		});
		server.start();
	}

	private void remember(HttpExchange exchange) {
		exchange.getRequestHeaders().forEach((name, values) -> headers.add(name + ": " + String.join(",", values)));
	}

	void asUsual() {
		ground = answering(200, Grounds.real());
		heights = exchange -> {
			answer(exchange, 200, SLOPE.computeIfAbsent(exchange.getRequestURI().getPath(), path -> {
				String[] of = path.replace(".png", "").split("/");

				return Grounds.png(Integer.parseInt(of[2]), Integer.parseInt(of[3]), Integer.parseInt(of[4]),
						(lat, lon) -> 100 + (lat - 45) * 200);
			}));
		};
	}

	void forget() {
		questions.clear();
		tiles.clear();
		headers.clear();
	}

	void groundIs(HttpHandler answer) {
		ground = answer;
	}

	void heightsAre(HttpHandler answer) {
		heights = answer;
	}

	static HttpHandler answering(int status, byte[] body) {
		return exchange -> answer(exchange, status, body);
	}

	static void answer(HttpExchange exchange, int status, byte[] body) throws IOException {
		try (exchange) {
			exchange.sendResponseHeaders(status, body.length == 0 ? -1 : body.length);
			exchange.getResponseBody().write(body);
		}
	}

	String overpass() {
		return "http://127.0.0.1:" + server.getAddress().getPort() + "/ground";
	}

	String terrain() {
		return "http://127.0.0.1:" + server.getAddress().getPort() + "/heights/{z}/{x}/{y}.png";
	}

	@Override
	public void close() {
		server.stop(0);
		threads.shutdownNow();
	}
}
