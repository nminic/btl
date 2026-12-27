package com.btl.portal.deploy;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.Container.ExecResult;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.images.builder.Transferable;
import org.testcontainers.utility.DockerImageName;
import org.yaml.snakeyaml.Yaml;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * WHAT A RUN OF THE BACKUP LEAVES FOR THE PANEL ({@code deploy/backup/record.sh}), IN A REAL LINUX, and that
 * {@code backup.sh} leaves it on the ways out it has. What the portal makes of it is {@code PanelHealthApiTest}'s.
 */
class BackupRecordTest {

	private static final Path DEPLOY = Path.of("..", "deploy");

	/** As in-memory.sh leaves the shell: nothing of its making readable by anybody else. */
	private static final String DRIVER = """
			set -eu
			umask 077
			say() { printf 'SAID %s\\n' "$*"; }
			MODE=$1
			WORK=$(mktemp -d)
			SPOOL=$(mktemp -d)
			head -c "$3" /dev/zero > "$SPOOL/copy.gpg"
			. /tmp/record.sh
			BEGAN=$4
			record "$2"
			echo WENT ON
			""";

	private static GenericContainer<?> linux;

	@BeforeAll
	@SuppressWarnings("resource")
	static void aRealLinux() {
		linux = new GenericContainer<>(DockerImageName.parse(BackupScriptTest.transferImage()))
				.withNetworkMode("none")
				.withCreateContainerCmdModifier(create -> create.withEntrypoint("sleep"))
				.withCommand("infinity");
		linux.start();
		linux.copyFileToContainer(Transferable.of(BackupTransferTest.lf(DEPLOY.resolve("backup").resolve("record.sh"))),
				"/tmp/record.sh");
		linux.copyFileToContainer(Transferable.of(DRIVER), "/tmp/driver.sh");
	}

	@AfterAll
	static void stopIt() {
		if (linux != null) {
			linux.stop();
		}
	}

	private static String sh(String command) {
		try {
			ExecResult result = linux.execInContainer("sh", "-c", command);
			assertThat(result.getExitCode()).as("%s: %s", command, result.getStderr()).isZero();
			return result.getStdout();
		} catch (IOException | InterruptedException cannot) {
			throw new IllegalStateException(cannot);
		}
	}

	private static String run(String mode, String result, int bytes, long began) {
		return sh("sh /tmp/driver.sh %s %s %d %d".formatted(mode, result, bytes, began));
	}

	@Test
	void oneThatPassedAndOneThatFailedAfterIt() {
		sh("rm -rf /var/lib/btl-backup");
		run("copy", "failed", 5, 90);
		assertThat(sh("cat /var/lib/btl-backup/copy")).as("the first one ever, and nothing good before it")
				.isEqualTo("run 90\nresult failed\n");

		run("copy", "ok", 1234, 100);
		run("prove", "ok", 77, 150);
		assertThat(sh("cat /var/lib/btl-backup/copy")).isEqualTo("run 100\nresult ok\ngood 100\nbytes 1234\n");

		run("copy", "failed", 5, 200);
		run("copy", "failed", 5, 300);
		assertThat(sh("cat /var/lib/btl-backup/copy")).as("when the last good one was outlives what failed after it")
				.isEqualTo("run 300\nresult failed\ngood 100\nbytes 1234\n");
		assertThat(sh("cat /var/lib/btl-backup/prove")).isEqualTo("run 150\nresult ok\ngood 150\nbytes 77\n");
		assertThat(sh("ls /var/lib/btl-backup")).isEqualTo("copy\nprove\n");
	}

	/** The backend is not root, and the shell that writes has a umask that hides everything it makes. */
	@Test
	void whoeverIsNotRootMayReadItAndMayNotWriteIt() {
		sh("rm -rf /var/lib/btl-backup");
		run("copy", "ok", 9, 100);

		assertThat(sh("stat -c '%a %U' /var/lib/btl-backup /var/lib/btl-backup/copy")).isEqualTo("755 root\n644 root\n");
	}

	@Test
	void notBeingAbleToWriteItIsSaidAndStopsNothing() {
		sh("rm -rf /var/lib/btl-backup && touch /var/lib/btl-backup");

		assertThat(run("copy", "ok", 9, 100)).contains("SAID the record for the panel could not be written")
				.contains("WENT ON");
		sh("rm -f /var/lib/btl-backup");
	}

	/** A run that ends with anything but 0 ends in the alert, so it is written there and before the relay is looked at. */
	@Test
	void theBackupLeavesItOnEveryWayOut() {
		List<String> code = BackupScriptTest.code(DEPLOY.resolve("backup.sh")).stream().map(String::strip).toList();

		assertThat(code.get(code.indexOf("alert() {") + 1)).isEqualTo("record failed");
		assertThat(code).filteredOn("record ok"::equals).hasSize(2);
		assertThat(code.get(code.indexOf("say \"DONE: $KEY\"") + 1)).isEqualTo("record ok");
		assertThat(code.getLast()).as("the proof, after everything of it is in R2").isEqualTo("record ok");
		assertThat(code.indexOf(". \"$BACKUP/record.sh\"")).as("known before the file that sets the way out")
				.isBetween(0, code.indexOf(". \"$BACKUP/in-memory.sh\"") - 1);
	}

	/** Two ends of one folder, in two files, and the backend's end cannot be written through. */
	@Test
	@SuppressWarnings("unchecked")
	void theBackendReadsTheFolderTheHostWritesAndCannotWriteIt() throws IOException {
		Map<String, Object> compose = new Yaml().load(Files.readString(DEPLOY.resolve("compose.prod.yml")));
		Map<String, Object> backend = (Map<String, Object>) ((Map<String, Object>) compose.get("services")).get("backend");
		String here = String.valueOf(((Map<String, Object>) backend.get("environment")).get("BTL_BACKUP_RECORDS_FOLDER"));
		String record = Files.readString(DEPLOY.resolve("backup").resolve("record.sh"));
		String there = record.lines().filter(line -> line.startsWith("RECORDS=")).findFirst().orElseThrow()
				.substring("RECORDS=".length());

		assertThat((List<Object>) backend.get("volumes")).contains(there + ":" + here + ":ro");
	}
}
