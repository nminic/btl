package com.btl.portal.web;

import com.btl.portal.domain.course.Box;
import com.btl.portal.domain.course.Frame;
import com.btl.portal.domain.course.Ground;
import com.btl.portal.domain.course.Heights;
import com.btl.portal.domain.course.MapPicture;
import com.btl.portal.domain.course.PlaceByTheWay;
import com.btl.portal.domain.photo.WhatAPictureIs;
import jakarta.annotation.PreDestroy;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.SynchronousQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * EVERY MINUTE, THE MAP OF EACH EVENT IS COMPARED WITH THE COURSES OF THAT EVENT, AND ONE THAT IS NOT OF THEM IS DRAWN.
 *
 * <p><b>A COMPARISON ON A CLOCK AND NOT A CALL FROM THE ROUTE THAT TAKES A FILE</b> (V150 says what is compared), for the
 * reason {@link GoogleCalendarsAreKept} gives: a course is put on, replaced and taken down, and a race is moved and deleted,
 * by many roads. So the administration waits neither for OpenStreetMap nor for the drawing.
 *
 * <p><b>ONE MAP AT A TIME, ON A THREAD OF ITS OWN.</b> The portal has one thread for everything it does on a clock, and a
 * map takes seconds of drawing after a question that may take a minute; and two drawn at once would be twice the memory.
 *
 * <p><b>THE NETWORK IS NEVER WAITED FOR INSIDE A TRANSACTION.</b> What is to be drawn is read, then the ground is asked for
 * and drawn with nothing held, and only what is finished is written, in one transaction that first looks whether the courses
 * are still the ones it was drawn of.
 *
 * <p><b>A GROUND THAT CANNOT BE HAD LEAVES THE COURSE WITHOUT ONE</b>: the line, its heights and its points are there all the
 * same. It is asked for again after two minutes, four, eight, and at most a day, and at once when the courses change.
 */
@Component
class CourseMapsAreDrawn {

	private static final Logger LOG = LoggerFactory.getLogger(CourseMapsAreDrawn.class);

	/** The files of one event come one after another, and one map is drawn of all of them. */
	static final Duration A_QUIET_WHILE = Duration.ofSeconds(40);

	/** Longer than drawing takes: a server stopped in the middle of it begins again after this. */
	private static final Duration A_TRY = Duration.ofMinutes(10);

	private static final int LONGEST_WAIT_IN_MINUTES = 24 * 60;

	private static final String THE_COURSES = EventMaps.THE_COURSES;

	private final JdbcClient db;

	private final MapSources sources;

	private final TransactionTemplate inOneTransaction;

	private final ObjectMapper json;

	private final Path photos;

	private final Clock clock;

	/** One run at a time; one more that is due while it goes is let go. */
	private final ExecutorService byTheClock = new ThreadPoolExecutor(0, 1, 1, TimeUnit.MINUTES, new SynchronousQueue<>(),
			new ThreadPoolExecutor.DiscardPolicy());

	CourseMapsAreDrawn(JdbcClient db, MapSources sources, TransactionTemplate inOneTransaction, ObjectMapper json,
			@Value("${btl.photos.folder}") Path photos, Clock clock) {
		this.db = db;
		this.sources = sources;
		this.inOneTransaction = inOneTransaction;
		this.json = json;
		this.photos = photos;
		this.clock = clock;
	}

	@PreDestroy
	void stop() {
		byTheClock.shutdownNow();
	}

	/** The first of them is set apart only so that a case may keep its server from being asked by another's. */
	@Scheduled(fixedDelay = 1, initialDelayString = "${btl.maps.first-run-in-minutes:1}", timeUnit = TimeUnit.MINUTES)
	void pass() {
		if (sources.areOn()) {
			byTheClock.execute(this::everything);
		}
	}

	void everything() {
		/* the pictures of a course went with it; the one of all of them together goes here, and their names with it */
		db.sql("delete from event_map m using btl_event e where e.id = m.event_id and cardinality(" + THE_COURSES + ") = 0")
				.update();

		for (long event : due()) {
			draw(event);
		}

		sources.forgetTheOld();
	}

	private List<Long> due() {
		Instant now = clock.instant();

		return db.sql("select e.id from btl_event e left join event_map m on m.event_id = e.id"
						+ " where (select max(c.added_at) from course c join race r on r.id = c.race_id"
						+ " where r.event_id = e.id) <= :quiet"
						+ " and m.drawn_of is distinct from " + THE_COURSES
						+ " and (m.retry_at is null or m.retry_at <= :now or m.tried_of <> " + THE_COURSES + ")"
						+ " order by e.id")
				.param("quiet", Timestamp.from(now.minus(A_QUIET_WHILE))).param("now", Timestamp.from(now))
				.query(Long.class).list();
	}

	/** @param line latitude and longitude one after the other, in hundred thousandths of a degree */
	private record Course(long id, int[] line, Box around) {
	}

	/** @param course null for the one of all of them */
	private record Drawn(Long course, Frame frame, byte[] picture) {
	}

	private void draw(long event) {
		if (!isTaken(event)) {
			return;
		}

		List<Course> courses = coursesOf(event);

		try {
			Instant began = clock.instant();
			List<Drawn> pictures = framed(courses);
			Box shown = pictures.stream().map(one -> one.frame().ground()).reduce(Box::and).orElseThrow();
			Ground ground = sources.ground(shown);
			Heights heights = sources.heights(shown);
			List<Drawn> drawn = new ArrayList<>();

			for (Drawn one : pictures) {
				drawn.add(new Drawn(one.course(), one.frame(),
						MapPicture.written(MapPicture.of(one.frame(), ground, heights))));
			}

			String places = json.writeValueAsString(
					PlaceByTheWay.of(ground, shown, courses.stream().map(Course::line).toList()));

			inOneTransaction.executeWithoutResult(writing -> write(event, courses, drawn, places));
			LOG.info("The map of event {} is drawn of {} courses in {} s", event, courses.size(),
					Duration.between(began, clock.instant()).toSeconds());
		}
		catch (InterruptedException stopping) {
			Thread.currentThread().interrupt();
		}
		catch (IOException | RuntimeException failed) {
			LOG.warn("The map of event {} was not drawn: {}", event, failed.toString());
			db.sql("update event_map set failures = failures + 1, retry_at = cast(:now as timestamptz)"
							+ " + least(power(2, failures + 1), :longest) * interval '1 minute' where event_id = :event")
					.param("now", Timestamp.from(clock.instant())).param("longest", LONGEST_WAIT_IN_MINUTES)
					.param("event", event).update();
		}
	}

	/** Written down that these courses are being tried, before anything is asked of anybody. */
	private boolean isTaken(long event) {
		return db.sql("insert into event_map as m (event_id, tried_of, retry_at)"
						+ " select e.id, " + THE_COURSES + ", :until from btl_event e where e.id = :event"
						+ " on conflict (event_id) do update set tried_of = excluded.tried_of, retry_at = excluded.retry_at,"
						+ " failures = case when m.tried_of = excluded.tried_of then m.failures else 0 end")
				.param("until", Timestamp.from(clock.instant().plus(A_TRY))).param("event", event).update() == 1;
	}

	private List<Course> coursesOf(long event) {
		return db.sql("select c.id, c.line_lat, c.line_lon,"
						+ " array(select lat from course_point p where p.course_id = c.id order by p.id),"
						+ " array(select lon from course_point p where p.course_id = c.id order by p.id)"
						+ " from course c join race r on r.id = c.race_id where r.event_id = ? order by c.id")
				.param(event)
				.query((row, one) -> {
					Integer[] lat = (Integer[]) row.getArray(2).getArray();
					Integer[] lon = (Integer[]) row.getArray(3).getArray();
					Double[] pointLat = (Double[]) row.getArray(4).getArray();
					Double[] pointLon = (Double[]) row.getArray(5).getArray();
					int[] line = new int[2 * lat.length];
					Box around = Box.at(lat[0] / 1e5, lon[0] / 1e5);

					for (int at = 0; at < lat.length; at++) {
						line[2 * at] = lat[at];
						line[2 * at + 1] = lon[at];
						around = around.and(Box.at(lat[at] / 1e5, lon[at] / 1e5));
					}

					for (int at = 0; at < pointLat.length; at++) {
						around = around.and(Box.at(pointLat[at], pointLon[at]));
					}

					return new Course(row.getLong(1), line, around);
				}).list();
	}

	/** The pictures there are to be, two of each course and two of all of them where there is more than one, not drawn yet. */
	private static List<Drawn> framed(List<Course> courses) {
		List<Drawn> pictures = new ArrayList<>();

		for (Frame.Size size : Frame.Size.values()) {
			courses.forEach(one -> pictures.add(new Drawn(one.id(), Frame.around(one.around(), size), null)));

			if (courses.size() > 1) {
				Box all = courses.stream().map(Course::around).reduce(Box::and).orElseThrow();
				pictures.add(new Drawn(null, Frame.around(all, size), null));
			}
		}

		return pictures;
	}

	private void write(long event, List<Course> courses, List<Drawn> drawn, String places) {
		List<Long> standing = db.sql("select c.id from course c join race r on r.id = c.race_id where r.event_id = ?"
				+ " order by c.id for share of c").param(event).query(Long.class).list();

		/* changed while it was drawn: what was drawn is nobody's, and the next minute draws what stands */
		if (!standing.equals(courses.stream().map(Course::id).toList())) {
			return;
		}

		db.sql("delete from event_map_picture where event_id = ?").param(event).update();

		for (Drawn one : drawn) {
			Box ground = one.frame().ground();

			db.sql("insert into event_map_picture (event_id, course_id, size, width, height, west, north, east, south,"
							+ " meters_per_pixel, photo_id) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
					.params(event, one.course(), one.frame().size().code(), one.frame().size().width,
							one.frame().size().height, ground.west(), ground.north(), ground.east(), ground.south(),
							one.frame().metresPerPixel(), kept(one.picture()))
					.update();
		}

		db.sql("update event_map set drawn_of = tried_of, failures = 0, retry_at = null, places = ?::jsonb where event_id = ?")
				.params(places, event).update();
	}

	/** A {@code photo} row and its file, as {@link SponsorLogoApi} keeps the logo of a sponsor. */
	private long kept(byte[] picture) {
		long photo = db.sql("insert into photo (media_type, byte_size, digest, crop_x, crop_y, crop_diameter)"
						+ " values (?, ?, ?, 0.5, 0.5, 1) returning id")
				.params(MediaType.IMAGE_JPEG_VALUE, picture.length, WhatAPictureIs.digestOf(picture))
				.query(Long.class).single();

		try {
			Files.createDirectories(photos);
			Files.write(photos.resolve(String.valueOf(photo)), picture, StandardOpenOption.CREATE_NEW);
		}
		catch (IOException full) {
			throw new UncheckedIOException(full);
		}

		return photo;
	}
}
