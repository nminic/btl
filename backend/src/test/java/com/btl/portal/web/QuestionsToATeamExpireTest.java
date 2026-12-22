package com.btl.portal.web;

import com.btl.portal.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.scheduling.config.CronTask;
import org.springframework.scheduling.config.ScheduledTask;
import org.springframework.scheduling.config.ScheduledTaskHolder;
import org.springframework.scheduling.support.SimpleTriggerContext;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHEN THE QUESTIONS TO A TEAM EXPIRE: at midnight opening 1 April in the league's zone, and every hour besides,
 * never at start. What the pass does is measured in {@code TeamJoiningWriteApiTest}
 * ({@code aQuestionNobodyDecidedByTheThirtyFirstOfMarchExpires}); this is only the schedule, read off the scheduler
 * the context built, the shape {@code DucatsAreReconciledAtNightTest} reads its own with.
 */
@SpringBootTest
@Import(TestcontainersConfiguration.class)
class QuestionsToATeamExpireTest {

	@Autowired
	private ObjectProvider<ScheduledTaskHolder> schedulers;

	@Test
	void itRunsAtMidnightOpeningTheFirstOfAprilInBelgradeAndEveryHour() {
		List<ScheduledTask> tasks = schedulers.stream()
				.flatMap(each -> each.getScheduledTasks().stream())
				.distinct()
				.filter(task -> task.getTask().getRunnable().toString()
						.equals(QuestionsToATeamExpire.class.getName() + ".expire"))
				.toList();

		assertThat(tasks).as("the night of 1 April and the hourly pass, and nothing at start").hasSize(2);

		CronTask april = tasks.stream().map(ScheduledTask::getTask).filter(CronTask.class::isInstance)
				.map(CronTask.class::cast).findFirst().orElseThrow();

		/* Midnight opening 1 April in Belgrade is 22:00 UTC on 31 March (summer time), so a trigger read in UTC
		   would answer two hours later. */
		assertThat(april.getTrigger().nextExecution(new SimpleTriggerContext(null, null,
				Instant.parse("2028-03-31T21:30:00Z")))).isEqualTo(Instant.parse("2028-03-31T22:00:00Z"));
		assertThat(april.getTrigger().nextExecution(new SimpleTriggerContext(null, null,
				Instant.parse("2028-03-31T22:30:00Z")))).isEqualTo(Instant.parse("2029-03-31T22:00:00Z"));
	}
}
