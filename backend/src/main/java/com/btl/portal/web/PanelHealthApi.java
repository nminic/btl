package com.btl.portal.web;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.info.BuildProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.nio.file.FileStore;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

/**
 * HOW THE SYSTEM IS, for the panel of the administration, read by the administrator alone (PDL P21, „Panel ima ... pregled
 * zdravlja sistema i grešaka”; the panel accepted by the owner on 27.12.2026).
 *
 * <p><b>Whatever cannot be found out is said to be unknown and never to be good</b>, each of the five on its own: a folder
 * that is not there takes the line about the disk and nothing else.
 *
 * <p><b>What it cannot say is that the portal is down.</b> Then it does not answer either.
 */
@RestController
class PanelHealthApi {

	/** Below this a version can no longer be built on the server without clearing room first. The assistant's number. */
	static final long ENOUGH_FREE = 5_000_000_000L;

	private final JdbcClient db;

	private final Clock clock;

	private final GoogleSettings google;

	private final Instant builtAt;

	private final Path onTheDisk;

	private final String backupRecords;

	PanelHealthApi(JdbcClient db, Clock clock, GoogleSettings google, ObjectProvider<BuildProperties> build,
			@Value("${btl.photos.folder}") Path onTheDisk, @Value("${btl.backup.records-folder}") String backupRecords) {
		this.db = db;
		this.clock = clock;
		this.google = google;
		this.builtAt = Optional.ofNullable(build.getIfAvailable()).map(BuildProperties::getTime).orElse(null);
		this.onTheDisk = onTheDisk;
		this.backupRecords = backupRecords;
	}

	/**
	 * @param builtAt when the server that answers was built, which a restart does not move; null where it was not built by
	 *                the build
	 * @param copy    the nightly copy of the database and the pictures
	 * @param proof   the monthly restoring of the newest copy
	 */
	record Health(Errors errors, Instant builtAt, WhatTheBackupLeft copy, WhatTheBackupLeft proof, Disk disk,
			Calendars calendars) {
	}

	/**
	 * @param lastDay how many in the last 24 hours
	 * @param last    the last one there is, of any day; null where none is kept
	 * @param kinds   those of the last 24 hours by place and kind, the latest first
	 */
	record Errors(long lastDay, Instant last, List<OneKind> kinds) {
	}

	/** @param at the last time it happened, to the minute */
	record OneKind(Instant at, String place, String kind, long times) {
	}

	/** @param state {@code good}, {@code low} or {@code unknown} */
	record Disk(String state, Long free, Long total) {

		static Disk with(long free, long total) {
			return new Disk(free < ENOUGH_FREE ? "low" : "good", free, total);
		}
	}

	/**
	 * @param offered whether this server has what it takes to write into anybody's calendar
	 * @param linked  the accounts it writes into
	 * @param failing those of them whose last writing failed and is being tried again
	 * @param broken  the accounts it no longer writes into, until the member links his again
	 */
	record Calendars(boolean offered, long linked, long failing, long broken, Instant lastWritten) {
	}

	@GetMapping("/api/panel/health")
	@OnlyTheSuperadmin
	Health health() {
		Instant now = clock.instant();

		return new Health(errors(now), builtAt,
				WhatTheBackupLeft.of(backupRecords, "copy", WhatTheBackupLeft.A_COPY_IS_GOOD_FOR, now),
				WhatTheBackupLeft.of(backupRecords, "prove", WhatTheBackupLeft.A_PROOF_IS_GOOD_FOR, now),
				disk(), calendars());
	}

	private Errors errors(Instant now) {
		List<OneKind> kinds = db.sql("select max(minute), place, kind, sum(times) from server_error where minute > ?"
						+ " group by place, kind order by 1 desc, place, kind")
				.param(Timestamp.from(now.minus(Duration.ofHours(24))))
				.query((row, one) -> new OneKind(row.getTimestamp(1).toInstant(), row.getString(2), row.getString(3),
						row.getLong(4)))
				.list();
		Instant last = db.sql("select minute from server_error order by minute desc limit 1")
				.query((row, one) -> row.getTimestamp(1).toInstant()).optional().orElse(null);

		return new Errors(kinds.stream().mapToLong(OneKind::times).sum(), last, kinds);
	}

	/** The disk the pictures are on, which on both servers is the one everything else is on (measured 27.12.2026). */
	private Disk disk() {
		try {
			FileStore disk = Files.getFileStore(onTheDisk);

			return Disk.with(disk.getUsableSpace(), disk.getTotalSpace());
		} catch (IOException unread) {
			return new Disk("unknown", null, null);
		}
	}

	private Calendars calendars() {
		return db.sql("select count(*) filter (where state <> 'broken'),"
						+ " count(*) filter (where state <> 'broken' and failures > 0),"
						+ " count(*) filter (where state = 'broken'), max(last_written_at) from google_calendar")
				.query((row, one) -> new Calendars(google.areSet(), row.getLong(1), row.getLong(2), row.getLong(3),
						Optional.ofNullable(row.getTimestamp(4)).map(Timestamp::toInstant).orElse(null)))
				.single();
	}
}
