package com.btl.portal.web;

import com.btl.portal.domain.course.Box;
import com.btl.portal.domain.course.Ground;
import com.btl.portal.domain.course.Heights;
import com.btl.portal.domain.photo.WhatAPictureIs;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * WHERE THE GROUND UNDER A COURSE COMES FROM: OpenStreetMap through the Overpass API, and the heights of „Terrain Tiles”.
 * Both are given away for nothing and asked for no name or key; what they ask for is to be named beside the map, which the
 * page does, and not to be asked more than is needed (the report of 27.12.2026 names their terms).
 *
 * <p><b>TWO ADDRESSES, AND BOTH FROM THE SETTINGS.</b> What a file says of a course decides which numbers stand in the
 * question and never where it goes, and an answer that sends the server elsewhere is not followed.
 *
 * <p><b>ONE QUESTION AT A TIME, AND EACH ANSWER KEPT A WEEK.</b> The five files of one event come one after another and
 * each of them draws the map of that event anew, out of the same ground. Only the ground is told: nothing of the portal, of
 * its event or of whoever is at the keyboard goes with the question.
 *
 * <p>An answer goes to a file as it comes and never waits in the memory of the server.
 */
@Component
class MapSources {

	private static final Logger LOG = LoggerFactory.getLogger(MapSources.class);

	/**
	 * Of a town with every road and vineyard round it, 15 by 10 kilometres, it is 4 MB; of the hills over Vipava, 40 by 40
	 * and every wood of them drawn from the air, 81 MB, which is the most of the ninety courses of 2027.
	 */
	private static final long GROUND_AT_MOST = 96L * 1024 * 1024;

	/** The fullest there may be is 256 by 256 dots of three bytes, and a little. */
	private static final long TILE_AT_MOST = 256L * 1024;

	private static final Duration KEPT_FOR = Duration.ofDays(7);

	private final URI overpass;

	private final String tiles;

	private final Path folder;

	private final Duration term;

	private final HttpClient client;

	private final ObjectMapper json;

	private final Clock clock;

	/**
	 * @param overpass   empty where this installation draws no maps, which is a developer's machine and every test
	 * @param tiles      with {@code {z}}, {@code {x}} and {@code {y}} where the tile is named
	 * @param waitMillis how long the ground may take; the question itself gives the service sixty seconds
	 */
	MapSources(@Value("${btl.maps.overpass:}") String overpass, @Value("${btl.maps.tiles}") String tiles,
			@Value("${btl.maps.folder}") Path folder, @Value("${btl.maps.wait-millis:90000}") long waitMillis,
			ObjectMapper json, Clock clock) {
		this.overpass = overpass.isBlank() ? null : URI.create(overpass.strip());
		this.tiles = tiles;
		this.folder = folder;
		this.term = Duration.ofMillis(waitMillis);
		this.client = HttpClient.newBuilder().connectTimeout(term).followRedirects(HttpClient.Redirect.NEVER).build();
		this.json = json;
		this.clock = clock;
	}

	boolean areOn() {
		return overpass != null;
	}

	/** Everything there is on it; or less, where everything is more than one answer may carry. */
	Ground ground(Box around) throws IOException, InterruptedException {
		List<Ground.Detail> details = Ground.Detail.of(around);

		for (Ground.Detail detail : details) {
			String question = Ground.asked(around, detail);
			HttpRequest.Builder asking = HttpRequest.newBuilder(overpass)
					.header("Content-Type", "application/x-www-form-urlencoded")
					.POST(HttpRequest.BodyPublishers.ofString("data=" + URLEncoder.encode(question, StandardCharsets.UTF_8)));

			try {
				Path answer = kept("ground-" + WhatAPictureIs.digestOf(question.getBytes(StandardCharsets.UTF_8)), asking,
						GROUND_AT_MOST);

				return read(answer);
			}
			catch (AnAnswerOfAtMost.TooLong more) {
				LOG.info("The ground of a course is more than one answer may carry, and is asked for with less on it");
			}
		}

		throw new IOException("no answer may carry the ground of these courses");
	}

	/** An answer that cannot be read is not kept, or it would be read again every time for a week. */
	private Ground read(Path answer) throws IOException {
		try (InputStream in = Files.newInputStream(answer)) {
			return Ground.of(in, json);
		}
		catch (IOException broken) {
			Files.delete(answer);
			throw broken;
		}
	}

	Heights heights(Box around) throws IOException, InterruptedException {
		return Heights.of(around, tile -> {
			String of = tile.zoom() + "/" + tile.x() + "/" + tile.y();
			URI address = URI.create(tiles.replace("{z}", String.valueOf(tile.zoom())).replace("{x}", String.valueOf(tile.x()))
					.replace("{y}", String.valueOf(tile.y())));
			Path file = kept("tile-" + of.replace('/', '-'), HttpRequest.newBuilder(address), TILE_AT_MOST);
			BufferedImage picture = ImageIO.read(file.toFile());

			if (picture == null) {
				Files.delete(file);
				throw new IOException("a tile that is no picture");
			}

			return picture;
		});
	}

	/** What was answered to this, from the folder where it is there. */
	private Path kept(String name, HttpRequest.Builder asking, long atMost) throws IOException, InterruptedException {
		Path file = folder.resolve(name);

		if (Files.exists(file)) {
			return file;
		}

		Files.createDirectories(folder);

		Path coming = folder.resolve(name + ".coming");
		HttpRequest request = asking.header("User-Agent", "course-map/1.0").build();
		CompletableFuture<HttpResponse<Path>> exchange = client.sendAsync(request,
				about -> new AnAnswerOfAtMost<>(atMost, HttpResponse.BodySubscribers.ofFile(coming,
						StandardOpenOption.CREATE, StandardOpenOption.TRUNCATE_EXISTING, StandardOpenOption.WRITE)));

		try {
			HttpResponse<Path> answer = exchange.get(term.toMillis(), TimeUnit.MILLISECONDS);

			if (answer.statusCode() != 200) {
				throw new IOException(request.uri().getHost() + " answered " + answer.statusCode());
			}

			return Files.move(coming, file, StandardCopyOption.REPLACE_EXISTING);
		}
		catch (TimeoutException late) {
			throw new IOException(request.uri().getHost() + " did not answer in time", late);
		}
		catch (ExecutionException failed) {
			if (failed.getCause() instanceof AnAnswerOfAtMost.TooLong more) {
				throw more;
			}

			throw new IOException(request.uri().getHost() + " was not reached", failed.getCause());
		}
		finally {
			exchange.cancel(true);
			/* one still being written on the way out may stay; the next question writes over it */
			coming.toFile().delete();
		}
	}

	/** What was asked more than a week ago is asked anew: a road is built, and the folder is not for ever. */
	void forgetTheOld() {
		long old = clock.instant().minus(KEPT_FOR).toEpochMilli();
		File[] kept = folder.toFile().listFiles(file -> file.lastModified() < old);

		if (kept != null) {
			Arrays.stream(kept).forEach(File::delete);
		}
	}
}
