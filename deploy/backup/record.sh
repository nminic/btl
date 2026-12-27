# WHAT A RUN LEAVES BEHIND FOR THE PANEL OF THE ADMINISTRATION: when it began, whether it passed, and when the last one that
# passed began and how large its copy was (PDL P21, the panel accepted by the owner on 27.12.2026).
#
# SOURCED by deploy/backup.sh, BEFORE in-memory.sh, whose way out may need it before it is itself read to its end (a disk with no
# room for the encrypted copy ends the run there), and run on its own, in a real Linux, by BackupRecordTest.
#
# IT NEEDS, by the time `record` is called: MODE (`copy` or `prove`, which is also the name of the file), WORK, SPOOL and say.
#
# A FILE AND NOT A ROW OF THE DATABASE, because a run whose database is down is the run that has to be able to say so. The
# folder is the host's and the backend has it mounted READ ONLY (compose.prod.yml), so what the internet can reach can read
# four lines with no name in them and change nothing. The modes are written out because in-memory.sh sets `umask 077`, and
# the backend is not root.
#
# A RUN KILLED WITH SIGKILL, and a timer that stopped, write nothing. That is why the portal reads the AGE of what is here
# and never only the word (WhatTheBackupLeft).
#
# NOT BEING ABLE TO WRITE THIS IS SAID AND FAILS NOTHING: the copy is what matters, and a record that stayed behind goes old.

RECORDS=/var/lib/btl-backup
BEGAN=$(date -u +%s)

record() {
  {
    printf 'run %s\nresult %s\n' "$BEGAN" "$1"
    if [ "$1" = ok ]; then
      printf 'good %s\nbytes %s\n' "$BEGAN" "$(wc -c < "$SPOOL/copy.gpg" | tr -d ' ')"
    elif [ -f "$RECORDS/$MODE" ]; then
      sed -n '/^good /p;/^bytes /p' "$RECORDS/$MODE"
    fi
  } > "$WORK/record" \
    && install -d -m 755 "$RECORDS" \
    && install -m 644 "$WORK/record" "$RECORDS/$MODE.new" \
    && mv "$RECORDS/$MODE.new" "$RECORDS/$MODE" \
    || say "the record for the panel could not be written to $RECORDS"
}
