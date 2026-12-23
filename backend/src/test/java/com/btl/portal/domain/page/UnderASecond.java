package com.btl.portal.domain.page;

import java.lang.management.ManagementFactory;
import java.lang.management.ThreadMXBean;
import java.time.Duration;
import java.util.function.Supplier;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

/**
 * What a writer waits for takes under a second of work. The time the thread was working is what is counted and not the
 * clock on the wall: measured on 23.12.2026, a machine that runs other tests beside this one takes a second for what is a
 * quarter of it. What would not end is stopped by the clock.
 */
final class UnderASecond {

	private static final ThreadMXBean THREADS = ManagementFactory.getThreadMXBean();

	private UnderASecond() {
	}

	static void is(Runnable work, Supplier<String> what) {
		long worked = assertTimeoutPreemptively(Duration.ofSeconds(20), () -> {
			long from = THREADS.getCurrentThreadCpuTime();
			work.run();

			return THREADS.getCurrentThreadCpuTime() - from;
		}, what);

		assertThat(Duration.ofNanos(worked)).as(what.get()).isLessThan(Duration.ofSeconds(1));
	}
}
