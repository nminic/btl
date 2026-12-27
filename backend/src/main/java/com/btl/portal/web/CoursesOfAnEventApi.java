package com.btl.portal.web;

import com.btl.portal.domain.photo.WhatAPictureIs;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.math.BigDecimal;
import java.util.Optional;

/**
 * THE COURSES OF ONE EVENT, WITH THE MAP UNDER THEM, and the file of one of them for a watch.
 *
 * <p>Owner, 27.12.2026, of the drawing „Karta i profil": „Hocu ovaj tvoj predlog sa mapom, prebrutalan je." Anybody reads
 * them, as anybody reads the page of the event.
 *
 * <p><b>A race with no course is not in the answer</b>, and its page keeps the stairs and floors it has today. How long a
 * race is, what it climbs and what it is called stay with the race: the course says none of it again.
 *
 * <p><b>Asked for again every time and sent only when it has changed.</b> The owner takes a course down where somebody
 * minds („Ukoliko budem imao problem, skinucu gpx"), so neither the answer nor the file may be shown out of a browser's
 * memory after that: both are {@code no-cache} and carry a mark of their content, and a browser that has them asks.
 */
@RestController
class CoursesOfAnEventApi {

	static final String ASKED_AT = "/api/events/{slug}/courses";

	static final String FOR_A_WATCH_AT = "/api/events/{slug}/courses/{raceId}/gpx";

	static final String GPX = "application/gpx+xml";

	private final JdbcClient db;

	private final CoursesOfAnEvent courses;

	CoursesOfAnEventApi(JdbcClient db, CoursesOfAnEvent courses) {
		this.db = db;
		this.courses = courses;
	}

	/** @return 404 where no event answers at that address, as {@link EditionsOfAnEventApi} says it */
	@GetMapping(ASKED_AT)
	ResponseEntity<byte[]> courses(@PathVariable String slug) {
		return courses.at(slug)
				.map(answer -> checkedEveryTime(answer).contentType(MediaType.APPLICATION_JSON).body(answer))
				.orElseGet(() -> ResponseEntity.notFound().build());
	}

	private static ResponseEntity.BodyBuilder checkedEveryTime(byte[] body) {
		return ResponseEntity.ok().cacheControl(CacheControl.noCache()).eTag(WhatAPictureIs.digestOf(body));
	}

	private record File(byte[] bytes, String kind, BigDecimal km) {
	}

	/** @return 404 where that event has no such race, or the race no course */
	@GetMapping(FOR_A_WATCH_AT)
	ResponseEntity<byte[]> forAWatch(@PathVariable String slug, @PathVariable String raceId,
			HttpServletResponse response) throws IOException {
		/* THE TEXT, READ HERE AS A KEY, and the refusal sent through the container: the shape FrozenSeasonApi has, and
		   for its reason. The route is open, so a word and a number of no race are both the 404 an address that maps
		   nothing is given, to the byte. */
		long race = AKey.read(raceId).value();
		Optional<ResponseEntity<byte[]>> found = db.sql("select c.for_a_watch, r.kind, r.distance_km from course c join race r on r.id = c.race_id"
						+ " join btl_event e on e.id = r.event_id where e.slug = ? and r.id = ?")
				.params(slug, race)
				.query((row, one) -> new File(row.getBytes(1), row.getString(2), row.getBigDecimal(3))).optional()
				.map(file -> checkedEveryTime(file.bytes())
						.header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
								.filename(slug + "-" + itsLength(race, file) + ".gpx").build().toString())
						.contentType(MediaType.parseMediaType(GPX)).body(file.bytes()));

		if (found.isEmpty()) {
			response.sendError(HttpStatus.NOT_FOUND.value());
			return null;
		}

		return found.get();
	}

	/** „42-7-km", and the number of the race where it has no length of its own. */
	private static String itsLength(long race, File file) {
		return file.km().signum() == 0 ? String.valueOf(race)
				: file.km().stripTrailingZeros().toPlainString().replace('.', '-') + "-km";
	}
}
