package com.btl.portal.web;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * WHAT A RUN OF THE BACKUP WROTE ABOUT ITSELF ({@code deploy/backup/record.sh}), and what may be said of it now.
 *
 * <p><b>A record says what happened the last time and not that anything happened since.</b> So a good one past its age is
 * {@code old} and never {@code good}: a timer that stopped, a script that is killed and a server that was off all leave the
 * last good record standing. A record that is not there, does not read or is of a moment still to come is {@code unknown}.
 *
 * @param state {@code good}, {@code failed}, {@code old} or {@code unknown}
 * @param run   when the last run began
 * @param good  when the last one that succeeded began, null where none did
 * @param bytes how large the copy of that one is
 */
record WhatTheBackupLeft(String state, Instant run, Instant good, Long bytes) {

	/** The owner's 26 hours of the proof and of the Worker (ADL O19). */
	static final Duration A_COPY_IS_GOOD_FOR = Duration.ofHours(26);

	/** From the 2nd of a month to the 2nd of the next, and a day over it. The assistant's number. */
	static final Duration A_PROOF_IS_GOOD_FOR = Duration.ofDays(32);

	private static final WhatTheBackupLeft UNKNOWN = new WhatTheBackupLeft("unknown", null, null, null);

	static WhatTheBackupLeft of(String folder, String which, Duration goodFor, Instant now) {
		if (folder.isBlank()) {
			return UNKNOWN;
		}

		try {
			Map<String, String> said = Files.readAllLines(Path.of(folder, which)).stream()
					.map(line -> line.split(" ", 2))
					.collect(Collectors.toMap(line -> line[0], line -> line[1]));
			Instant run = Instant.ofEpochSecond(Long.parseLong(said.get("run")));

			if (run.isAfter(now)) {
				return UNKNOWN;
			}

			boolean ok = said.get("result").equals("ok");

			if (!ok && !said.containsKey("good")) {
				return new WhatTheBackupLeft("failed", run, null, null);
			}

			Instant good = Instant.ofEpochSecond(Long.parseLong(said.get("good")));
			String state = !ok ? "failed" : good.isBefore(now.minus(goodFor)) ? "old" : "good";

			return new WhatTheBackupLeft(state, run, good, Long.valueOf(said.get("bytes")));
		} catch (IOException | RuntimeException unreadable) {
			return UNKNOWN;
		}
	}
}
