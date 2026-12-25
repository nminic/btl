#!/bin/sh
# POURS THE REAL DATA FROM QA INTO A PRODUCTION DATABASE THAT HAS NEVER BEEN USED. ONCE.
#
# The owner's words on 29.09.2026, given as a choice between offered outcomes:
#   - where the data comes from:  "Prenesi ih sa QA na produkciju"
#   - whether any of it is test:  "Nema, sve je pravo"
#   - what kind of tool:          "Jednokratan, uliva sve odjednom"
# and, earlier, that more real data is still being entered on QA, so this is written now and run
# only when he says he has finished.
#
# Run it ON THE HOST, from /opt/btl/deploy, AFTER the production stack has come up for the first
# time:
#
#   docker compose -f compose.prod.yml build backend
#   docker compose -f compose.prod.yml up -d --build frontend backend
#   sh pour-from-qa.sh --check      # proves everything and pours nothing
#   sh pour-from-qa.sh              # pours
#
# THE ORDER IS FORCED AND IS NOT A PREFERENCE. Flyway runs inside the backend at startup, out of
# classpath:db/migration, and compose.prod.yml says there is no separate step. So production has
# no schema at all until its backend has run once, and this tool REFUSES an unmigrated database
# rather than treating it as an empty one - an empty schema is a fault, not a resting state.
#
# IT CARRIES NO SECRETS AND READS NO .env, which is the same arrangement proveri-qa.sh next to it
# already relies on. Every connection is made with `docker exec` into the database's own
# container and travels over that container's unix socket, which the postgres image trusts for
# local connections, so no password is ever passed, read or stored. The role and database names
# come from the environment with the same defaults compose.prod.yml and compose.qa.yml declare,
# exactly as proveri-qa.sh does it; an operator who changed them in a .env exports the matching
# variable before running this, and the refusal below names it.
#
# WHAT IT REFUSES TO DO, each with the reason it exists:
#
#   - Pour into a database that is not migrated, or whose schema is not what /opt/btl's
#     migrations describe. Compared as pg_dump TEXT against a reference database built here and
#     now out of the migration files, which is the technique proveri-qa.sh section 4 already uses
#     and the rounds that shaped it are written in its header.
#   - Pour out of a QA whose schema is not that same thing. If the two checkouts sit on different
#     commits, QA has columns production does not, and a COPY would put them in the wrong place
#     or fail halfway. That is a finding rather than something to work around.
#   - Pour into a database in which any table holds more or fewer rows than its own migrations
#     left. See pour-from-qa/row-counts.sql for why that is what "empty" has to mean, what
#     counting rows does and does not prove, and why it is also what stops a second run from
#     deleting whatever was entered on production after the first.
#   - Skip a table it cannot carry. If the foreign keys form a cycle, no load order exists, and
#     this stops and names the tables rather than pouring the rest.
#
# WHAT IT MOVES, and the second half is the one that is easy to forget: the ROWS of every table,
# and the PHOTOGRAPHS, which are not in the database at all. `photo` holds only a media type, a
# size, a digest and a crop; the bytes live on a Docker volume, in a file named after the
# photo's id (MePhotoApi writes `folder.resolve(String.valueOf(photo))`). A pour of the database
# alone leaves production with rows pointing at files that are not there, which is a portal full
# of pictures that 404 - the phrase compose.prod.yml already uses about a missing volume. The
# ids are poured verbatim, so the files need no renaming and this is a plain copy.
#
# THE PHOTOGRAPHS GO FIRST, and the order is deliberate. Copying files is additive and doing it
# twice changes nothing, while the database side is one transaction that either lands whole or
# not at all. Photographs first means a failed pour leaves files nothing points at, which the
# next run overwrites; the other order would leave rows pointing at files that never arrived.
#
# AND THEY ARE COPIED WITHOUT THEIR TIMES: the one part of `cp -a` this must not do. The backend
# deletes, once an hour, every file in that folder that no `photo` row names and that is older
# than ten minutes by its own time of last modification (ThePicturesFolderIsSwept), and the files
# go first, so for as long as the pour takes each of them is a file no row names yet. Copied with
# `-a` they would arrive carrying QA's old times and look ready to be deleted. Copied with
# `--preserve=mode,ownership` they keep their mode and their owner, as `-a` kept them, and are
# exactly as young as the copy, so the ten minutes cover the time until the commit.
# PouringFromQaScriptTest holds the options of that one line. A pour whose copy and transaction
# together last longer than ten minutes could still lose its first files if a sweep fell in that
# time, and nothing here measures how long a pour takes.
#
# THE DATABASE SIDE IS ONE TRANSACTION, and that is the real way back rather than the backup.
# TRUNCATE is transactional in PostgreSQL, so a failure anywhere - a constraint, a disconnect, a
# full disk - rolls every ROW back and leaves the tables as they were. NOT EVERYTHING: a
# sequence is not transactional, so a failure after the first setval leaves the sequences where
# QA has them instead of where they were. The setvals are the LAST statements of the transaction,
# so a failure before them touches no sequence at all, and one after them leaves a sequence AHEAD
# of its table, which spends numbers and collides with nothing; the next pour sets every one of
# them again. A pg_dump taken beforehand is still worth having, but it covers a different case:
# this tool being WRONG, not this tool failing.
#
# ONE COPY PER TABLE IS A CONDITION OF CORRECTNESS, NOT A WAY OF GOING FASTER, and it is measured
# rather than argued. See the paragraph on self references in pour-from-qa/load-order.sql.
#
# FOREIGN KEYS STAY ENFORCED THROUGHOUT, with the one exception written out right below.
# `pg_dump --data-only` would need --disable-triggers to load in an order it does not control, and
# the header of proveri-qa.sh records what turning those off means: measured, "a row naming a role
# that does not exist went into account". So the order is computed instead, out of pg_constraint,
# and every key checks every row.
#
# THE EXCEPTION IS A CONSTRAINT THAT IS NOT VALID. Such a constraint is enforced on every insert
# and ignored for the rows that were already there, and QA holds a row that predates one: the
# owner's own membership has no trail of who freed it from the fee, and the two constraints that
# ask for one were added `not valid` for that reason. COPY is an insert, so the pour would stop on
# that row. The owner decided on 02.10.2026, between three outcomes offered, that the tool copies
# QA faithfully: each such constraint is lifted inside the same transaction before the first
# write and put back after the last, again as not valid. Production ends exactly as QA is, the row
# stays without its trail, and nothing is invented. WHICH constraints is asked of the catalogue
# (pour-from-qa/not-valid-constraints.sql) and written nowhere here, so one that arrives later is
# carried too, and the answer is asked again after the commit and compared. Every other
# constraint, foreign keys included, checks every row.

set -eu

say() { printf '%s\n' "$*"; }
fail() { printf 'REFUSED: %s\n' "$*" >&2; exit 1; }

CHECK_ONLY=no
case "${1:-}" in
  --check) CHECK_ONLY=yes ;;
  '') ;;
  *) fail "unknown argument '$1'; this takes --check or nothing at all" ;;
esac

PROD_COMPOSE=compose.prod.yml
MIGRATIONS=../backend/src/main/resources/db/migration
JAVA_SOURCES=../backend/src/main/java
SQL=pour-from-qa
REFERENCE=btl-pour-reference
QA_POSTGRES=qa-postgres
QA_BACKEND=qa-backend

# The same names and the same defaults the two compose files declare, and the same way
# proveri-qa.sh reads them. No password is among them and none is needed: see the header.
PROD_ROLE=${PROD_POSTGRES_USER:-btl}
PROD_NAME=${PROD_POSTGRES_DB:-btl}
QA_ROLE=${QA_POSTGRES_USER:-btl_qa}
QA_NAME=${QA_POSTGRES_DB:-btl_qa}

# Each of the files below is named ONCE, here, and used through these names. Naming a file twice -
# once to check it is there and again to run it - is a second home for the same fact, and the
# half that PouringFromQaTest holds is exactly that the script and the folder agree about which
# files exist. With one mention each, renaming one here and leaving the file alone fails that
# case; with two, it would take two edits to be caught and one edit to slip through.
ORDER_SQL="$SQL/load-order.sql"
COUNTS_SQL="$SQL/row-counts.sql"
SEQUENCES_SQL="$SQL/sequences.sql"
LETS_IN_SQL="$SQL/lets-somebody-in.sql"
NOT_VALID_SQL="$SQL/not-valid-constraints.sql"
LEAVES_NOTHING_SH="$SQL/leaves-nothing-behind.sh"

[ -f "$PROD_COMPOSE" ] || fail "no $PROD_COMPOSE here; this is run from /opt/btl/deploy"
[ -d "$MIGRATIONS" ] || fail "no $MIGRATIONS; the checkout beside this deploy is not complete"
for f in "$ORDER_SQL" "$COUNTS_SQL" "$SEQUENCES_SQL" "$LETS_IN_SQL" "$NOT_VALID_SQL" "$LEAVES_NOTHING_SH"; do
  [ -f "$f" ] || fail "no $f; this tool is a shell script AND the files beside it, and part is missing"
done

# WHERE THE WORK FILES LIVE, WHO CAN READ THEM, AND WHAT REMOVES THEM, decided in one place that is
# measured under signals: see the header of that file. It sets WORK and the traps, and gives the
# two functions this script reports a failed pour with.
# shellcheck source=pour-from-qa/leaves-nothing-behind.sh
. "$LEAVES_NOTHING_SH"
say "work files, in memory: $WORK. Removed on exit; a SIGKILL leaves them, and then they are yours to remove."

say '--- 1. both stacks are up ---'

PROD_DB=$(docker compose -f "$PROD_COMPOSE" ps -q postgres)
[ -n "$PROD_DB" ] || fail "the production postgres is not running. Bring the stack up first:
  docker compose -f $PROD_COMPOSE build backend
  docker compose -f $PROD_COMPOSE up -d --build frontend backend
Its backend runs the migrations on startup, and there is nothing to pour into until it has."
PROD_BACKEND=$(docker compose -f "$PROD_COMPOSE" ps -q backend)
[ -n "$PROD_BACKEND" ] || fail "the production backend is not running, so the migrations have
not been applied and the photographs have nowhere to go."

docker inspect -f '{{.State.Status}}' "$QA_POSTGRES" >/dev/null 2>&1 \
  || fail "the QA database container '$QA_POSTGRES' is not there; QA is where the data comes from"
docker inspect -f '{{.State.Status}}' "$QA_BACKEND" >/dev/null 2>&1 \
  || fail "the QA backend container '$QA_BACKEND' is not there, and it is what names the photo folder"

prod_sql() { step docker exec -i "$PROD_DB" psql -v ON_ERROR_STOP=1 -U "$PROD_ROLE" -d "$PROD_NAME" -tA "$@"; }
qa_sql() { step docker exec -i "$QA_POSTGRES" psql -v ON_ERROR_STOP=1 -U "$QA_ROLE" -d "$QA_NAME" -tA "$@"; }
ref_sql() { step docker exec -i "$REFERENCE" psql -v ON_ERROR_STOP=1 -U postgres -d ref -tA "$@"; }

prod_sql -c 'select 1' > /dev/null 2>"$WORK/reach.err" \
  || fail "cannot read production as role '$PROD_ROLE' in database '$PROD_NAME'.
If deploy/.env names others, export PROD_POSTGRES_USER and PROD_POSTGRES_DB and run again.
$(cat "$WORK/reach.err")"
qa_sql -c 'select 1' > /dev/null 2>"$WORK/reach.err" \
  || fail "cannot read QA as role '$QA_ROLE' in database '$QA_NAME'.
If the QA .env names others, export QA_POSTGRES_USER and QA_POSTGRES_DB and run again.
$(cat "$WORK/reach.err")"
say "production: $PROD_NAME as $PROD_ROLE      QA: $QA_NAME as $QA_ROLE"

say ''
say '--- 2. a reference database, built here and now out of the migration files ---'

# The IMAGE and not its tag, for the reason proveri-qa.sh gives beside the same line: a tag
# moves, and what is compared below is pg_dump TEXT, whose format does change between releases.
IMAGE=$(docker inspect -f '{{.Image}}' "$PROD_DB")

want=$(ls "$MIGRATIONS" | sed -n 's/^V\([0-9][0-9]*\)__.*\.sql$/\1/p' | sort -n | tr '\n' ' ' | sed 's/ *$//')
[ -n "$want" ] || fail "$MIGRATIONS holds no V<number>__*.sql at all, so the checkout is not complete"

# `$want` IS THE SQL VERSIONS ONLY, and stays that: the reference database below is built by applying
# a FILE per version, and a Java migration has no file to apply. What each database's history is
# compared with in section 3 is `$all_versions`, which adds the Java ones. Left as `$want` that
# comparison was short by every one of them and failed on every run from V116 on, the fault
# proveri-qa.sh section 3 had until 11.12.2026 and is written beside the same lines there.
#
# THE JAVA MIGRATIONS, read off the file system and never named here. Flyway keeps a Java migration
# in the same history under the same number, so the version is read out of the file name. `find`
# writes into a file of its own BEFORE `sort` reads it, because `sh` has no pipefail: through a pipe
# the exit code of `find` is invisible and the `|| fail` after it belongs to `sort`, so a `find`
# that failed halfway left a short list and the comparison went on.
[ -d "$JAVA_SOURCES" ] || fail "no $JAVA_SOURCES; the checkout beside this deploy is not complete"
find "$JAVA_SOURCES" -type f -name 'V[0-9]*__*.java' > "$WORK/java.found.raw" \
  || fail "$JAVA_SOURCES cannot be read, so the Java migrations are not counted"
sort "$WORK/java.found.raw" > "$WORK/java.found" || fail 'the list of Java migrations cannot be sorted'
# THE FLOOR: every class that extends BaseJavaMigration has to be one that was found. A migration
# named in a way the pattern above does not see is one the history carries, and the comparison
# would call it extra and blame the database instead of the pattern.
grep -rl 'extends BaseJavaMigration' "$JAVA_SOURCES" > "$WORK/java.declared.raw" || [ "$?" = 1 ] \
  || fail "$JAVA_SOURCES cannot be searched, so the Java migrations are not counted"
sort "$WORK/java.declared.raw" > "$WORK/java.declared" || fail 'the list of Java migration classes cannot be sorted'
if ! diff "$WORK/java.found" "$WORK/java.declared" > /dev/null; then
  diff "$WORK/java.found" "$WORK/java.declared" | grep -E '^[<>]' || true
  fail 'the classes that extend BaseJavaMigration are not the same as the V<number>__*.java files (- by name, + by inheritance)'
fi
sed -n 's|.*/V\([0-9][0-9]*\)__[^/]*\.java$|\1|p' "$WORK/java.found" > "$WORK/java.versions"
for version in $want; do printf '%s\n' "$version"; done > "$WORK/sql.versions"
cat "$WORK/sql.versions" "$WORK/java.versions" > "$WORK/all.versions.raw"
sort -n "$WORK/all.versions.raw" > "$WORK/all.versions" || fail 'the versions cannot be sorted'
all_versions=$(tr '\n' ' ' < "$WORK/all.versions" | sed 's/ *$//')

docker rm -f -v "$REFERENCE" >/dev/null 2>&1 || true
# Reachable only from inside its own container - it has NO NETWORK, so not even another container
# on this host can reach it, and the trap in leaves-nothing-behind.sh removes it on every way out
# a shell can catch - so it is told to trust the local socket rather than being given a password
# to hold. Nothing signs in to it but the `docker exec` calls below, and the `pg_isready -h
# 127.0.0.1` below runs inside it, over a loopback that `none` leaves in place. A SIGKILL leaves
# it standing, and then it holds nothing but what the migrations seed and nothing can reach it;
# the `docker rm -f` above takes it away by name on the next run.
docker run -d --name "$REFERENCE" --network none -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=ref \
  "$IMAGE" >/dev/null

waited=0
# Over TCP and not the unix socket: the socket exists during the image's own bootstrap phase,
# while the temporary server is still refusing real connections. proveri-qa.sh measured two runs
# in twelve getting through that window.
until step docker exec "$REFERENCE" pg_isready -q -h 127.0.0.1 -U postgres -d ref 2>/dev/null; do
  waited=$((waited + 1))
  [ "$waited" -lt 90 ] || fail 'the reference database did not come up within 90 seconds'
  sleep 1
done

# In the order of the VERSIONS and not of the file names: a glob sorts V10 before V2.
for version in $want; do
  file=$(ls "$MIGRATIONS"/V"$version"__*.sql)
  [ "$(printf '%s\n' "$file" | wc -l)" = 1 ] \
    || fail "more than one file carries version $version, which Flyway would not take either: $file"
  step docker exec -i "$REFERENCE" psql -q -v ON_ERROR_STOP=1 -U postgres -d ref -1 -f - < "$file" \
    || fail "$file does not apply even to an empty database, so the checkout is not what was merged"
done
say "reference built from $(printf '%s' "$want" | wc -w) migrations"

say ''
say '--- 3. both databases carry exactly the migrations this checkout does ---'

# The answer goes to a file and not to standard output, so that nobody has to call this inside $(...),
# which is a foreground command to the shell that runs it, and a signal would wait for it.
applied_by() {
  step docker exec -i "$1" psql -v ON_ERROR_STOP=1 -U "$2" -d "$3" -tAc \
    "select version from flyway_schema_history where success order by version::integer" \
    > "$WORK/applied" 2>"$WORK/applied.err" \
    || fail "$4 has no readable flyway_schema_history, so Flyway has not run there at all.
$(cat "$WORK/applied.err")"
  tr '\n' ' ' < "$WORK/applied" | sed 's/ *$//' > "$WORK/applied.list"
}

applied_by "$PROD_DB" "$PROD_ROLE" "$PROD_NAME" production
have=$(cat "$WORK/applied.list")
[ "$have" = "$all_versions" ] || fail "production carries migrations [$have] and this checkout carries [$all_versions].
Its backend applies them on startup, so bring the stack up and let it finish before pouring."

applied_by "$QA_POSTGRES" "$QA_ROLE" "$QA_NAME" QA
qa_have=$(cat "$WORK/applied.list")
[ "$qa_have" = "$all_versions" ] || fail "QA carries migrations [$qa_have] and /opt/btl carries [$all_versions].
The two checkouts are on different commits. Pull and redeploy both so they agree, then run again."

prod_sql -c "select count(*) from flyway_schema_history where not success" > "$WORK/failed.count"
failed=$(cat "$WORK/failed.count")
[ "$failed" = 0 ] || fail "$failed migrations are recorded on production as having failed"
say "both carry all $(printf '%s' "$all_versions" | wc -w)"

say ''
say '--- 4. and both schemas are what those migrations describe, line for line ---'

# Only the two tokens go: pg_dump 18 fills them with a fresh random string on every run.
clean() { grep -vE '^(\\restrict |\\unrestrict )' "$1"; }

dump_into() {
  step docker exec "$1" pg_dump -U "$2" -d "$3" --schema-only --no-owner --no-acl \
    --exclude-table=flyway_schema_history > "$4" || fail "pg_dump against $5 did not pass"
  [ -s "$4" ] || fail "the schema dump of $5 is empty, so the comparison below would claim nothing"
}

# EVERY DUMP IS PASSED THROUGH ONE ROUND TRIP FIRST: loaded into a scratch database inside the reference
# container, and dumped again. The same fault as the one proveri-qa.sh measured on 11.12.2026 and
# explains at length beside its own `izravnaj` (read that one, this is the same function in this
# script's own words; the two live in two files on purpose, see below): `season_award_position_rewarded`
# (V84) is written `position between 1 and 3 and (...)`, and a database BUILT by applying the migration
# files holds `((A AND B) AND C)` while a database LOADED from a `pg_dump` holds `(A AND B AND C)`. The
# condition is the same and the text is not. This step compares the reference, which is built from the
# files, with production and QA, either of which may have been loaded from a dump (a restore does
# exactly that), so the first line-for-line comparison here would fail on a database that is right,
# on the very day the pour is run, naming a difference that is not one (PENDING, 11.12.2026). The
# round trip puts all three into the one shape the server prints when it reads its own text, and it
# softens nothing else: a number, an operator, a column or a connective that differs stays a difference.
#
# WHY A COPY AND NOT ONE FUNCTION BOTH SCRIPTS SOURCE. They run from two different folders of two
# different checkouts (`/opt/btl/deploy` and `/opt/btl-qa/deploy`, one per stack), and from this script
# the work files must be under `$WORK` and every docker command through `step`, which proveri-qa.sh
# has neither of; a shared file would have to know both worlds. The price is two copies, so each says
# where the other is, and the numbers in both are measured, not argued.
#
# THE FLOOR OF THE ROUND TRIP, because both sides go through this one function and a fault in it is on
# both alike, which a comparison of the two cannot see. Two questions, each answered by the thing it is
# about. WAS ANYTHING LOADED, AND WAS IT THE SCRATCH DATABASE THAT WAS DUMPED: the text that is loaded
# ends with a statement of this function's own, `create table public.round_trip_mark ()`, which is in no
# migration and no dump, so if it is in what comes out the text was loaded to its last statement and
# the dump was taken of the database it was loaded into. WAS ALL OF IT LOADED: what comes out is not
# shorter than what went in (6469 lines in and 6469 out on the reference, measured 11.12.2026), which
# is the guard of a text cut off on the way in that still ended in valid SQL. NOT SHORTER THAN WHAT
# WENT IN PLUS WHAT THE MARK ADDS, and not merely "not shorter": the mark makes the dump of the scratch
# database longer by `mark_lines` lines of its own (its comment block, its statement and the blank lines
# around them; the count is the measured one, not a sum of those), so a bare "not shorter" was already satisfied by a text
# that lost up to `mark_lines` lines on the way in, which is every statement of the end of a schema dump
# (a last foreign key is one line). Measured 12.12.2026 by the review of PR 925: 6469 lines in and 6477 out
# on the reference, so +8, and on every set-up it measured; an input cut off after its second-last
# statement (`head -n 6455` of it) came out at 6469 and passed. The number is the length of the mark's
# own block and nothing else, so a `pg_dump` that wrote it in other terms fails loudly here instead of
# silently weakening the floor: look at the round trip's output before changing it.
#
# THE SCRATCH DATABASE IS DROPPED WITH `client_min_messages` AT WARNING, because `drop database if exists`
# on a database that is not there answers with a NOTICE (`database "round_reference" does not exist,
# skipping`), which is the normal case here and was printed three times on every pass that went through
# (review of PR 925, N1). A real failure of the drop is an error and is not a notice.
round_trip() {
  mark_lines=8
  ref_sql -c "set client_min_messages = warning" \
    -c "drop database if exists \"$2\"" -c "create database \"$2\"" > /dev/null \
    || fail "cannot make the scratch database $2 for $3"
  # `cat` is the last command of the pipe, so its status is the pipe's: the status of `printf` cannot be lost.
  printf 'create table public.round_trip_mark ();\n' | cat "$1" - > "$WORK/$2.marked" \
    || fail "cannot make the text to load back for $3"
  step docker exec -i "$REFERENCE" psql -q -v ON_ERROR_STOP=1 -U postgres -d "$2" -f - < "$WORK/$2.marked" > /dev/null \
    || fail "the schema dump of $3 cannot be loaded back, so the comparison below would claim nothing"
  step docker exec "$REFERENCE" pg_dump -U postgres -d "$2" --schema-only --no-owner --no-acl > "$WORK/$2.round" \
    || fail "pg_dump against the scratch database $2 ($3) did not pass"
  [ -s "$WORK/$2.round" ] || fail "the schema dump of $3 after loading it back is empty"
  grep -q '^CREATE TABLE public\.round_trip_mark ' "$WORK/$2.round" \
    || fail "the schema dump of $3 after loading it back lacks the mark the scratch database got after the load, so nothing was loaded or another database was dumped"
  lines_in=$(wc -l < "$1" | tr -d ' ')
  lines_out=$(wc -l < "$WORK/$2.round" | tr -d ' ')
  [ "$lines_out" -ge $((lines_in + mark_lines)) ] \
    || fail "the schema dump of $3 has $lines_in lines and $lines_out after loading it back, and the mark alone adds $mark_lines, so it was not loaded whole"
  ref_sql -c "drop database \"$2\"" > /dev/null || fail "the scratch database $2 ($3) cannot be dropped"
}

# THE DUMP OF QA IS WRITTEN BY ITS OWN pg_dump, and the round trip above measures what it loaded against a text
# that the REFERENCE's pg_dump writes (PENDING, PR 927, boundary): `lines_in` is the length of the dump QA's
# container made and `lines_out` the length of the one the reference container makes after loading it back, so
# the "+8" is only the mark's own block if both write the same header. The reference is the image of PRODUCTION
# (`IMAGE` above), and both compose files say `postgres:18`, a tag that moves, so QA can stand on another minor
# release than production the day only one of the two stacks was pulled. A QA dump with a shorter header would
# make `lines_in + mark_lines` smaller than the truth and silently weaken the floor; a longer one would refuse a
# pour that is right. Neither is measured by the floor, so the two are asked to be the same pg_dump before any
# dump is taken, and a pour between two releases is refused by name. Production needs no such question: its image
# is the reference's by construction.
pg_dump_of() { step docker exec "$1" pg_dump --version; }

pg_dump_of "$REFERENCE" > "$WORK/pg_dump.reference" || fail "cannot ask the reference which pg_dump it has"
pg_dump_of "$QA_POSTGRES" > "$WORK/pg_dump.qa" || fail "cannot ask QA which pg_dump it has"
[ -s "$WORK/pg_dump.reference" ] && [ -s "$WORK/pg_dump.qa" ] || fail "a pg_dump answered its version with nothing"
cmp -s "$WORK/pg_dump.reference" "$WORK/pg_dump.qa" \
  || fail "QA has $(cat "$WORK/pg_dump.qa") and production, which the reference is built from, has $(cat "$WORK/pg_dump.reference"). The round trip compares the length of a dump that one of them wrote with the length of one the other writes, so the floor on it would not mean what it says. Pull the same image on both stacks (docker compose pull postgres, then up -d postgres) and run this again."
say "the same $(cat "$WORK/pg_dump.reference") on QA and on the reference"

dump_into "$REFERENCE" postgres ref "$WORK/ref.raw" 'the reference'
round_trip "$WORK/ref.raw" round_reference 'the reference'
clean "$WORK/round_reference.round" > "$WORK/ref.sql"

dump_into "$PROD_DB" "$PROD_ROLE" "$PROD_NAME" "$WORK/production.raw" production
dump_into "$QA_POSTGRES" "$QA_ROLE" "$QA_NAME" "$WORK/qa.raw" QA

for side in production qa; do
  round_trip "$WORK/$side.raw" "round_$side" "$side"
  clean "$WORK/round_$side.round" > "$WORK/$side.sql"
  if ! diff -u "$WORK/ref.sql" "$WORK/$side.sql" > "$WORK/$side.diff"; then
    say "difference (- what the migrations describe, + what $side carries):"
    sed -n '3,$p' "$WORK/$side.diff" | grep -E '^[-+]' || true
    fail "the schema on $side is not what the migrations describe"
  fi
done
say "both match the reference, $(wc -l < "$WORK/ref.sql") lines each"

say ''
say '--- 5. production holds as many rows as its own migrations left, table by table ---'

prod_sql -F'|' -f - < "$COUNTS_SQL" > "$WORK/prod.counts"
ref_sql -F'|' -f - < "$COUNTS_SQL" > "$WORK/ref.counts"

if ! diff -u "$WORK/ref.counts" "$WORK/prod.counts" > "$WORK/counts.diff"; then
  say 'difference (- what a fresh migration leaves, + what production holds):'
  sed -n '3,$p' "$WORK/counts.diff" | grep -E '^[-+]' || true
  fail "production is NOT empty: some table holds a different number of rows than its migrations left.
If this pour has already been run, it is finished and must not be run twice: a second run empties
every table and fills it from QA again, so it would DELETE whatever was entered on production
since the first. If somebody has been using the portal, stop and decide what to keep; this tool
will not merge."
fi
say "the same row count as a fresh migration leaves, in all $(wc -l < "$WORK/ref.counts") tables"

say ''
say '--- 6. what the catalogue says: the order the tables may be filled in, and the constraints that are not valid ---'

qa_sql -F'|' -f - < "$ORDER_SQL" > "$WORK/order"
[ -s "$WORK/order" ] || fail 'the load order came back empty'

# One line per table, `name|level|quoted`. THE NAME IS FOR READING and the third field is the only
# form in which a table reaches SQL text below: the catalogue's own quote_ident, so a name that
# needs quotes arrives with them. And the file is read a LINE at a time, never by expanding it
# unquoted, so a name with a space in it stays one name.
#
# A table in a cycle comes back with no level, which is an empty second field. Named rather than
# skipped.
if grep -q '^[^|]*||' "$WORK/order"; then
  say 'these tables are in a foreign key cycle, so no order exists for them:'
  grep '^[^|]*||' "$WORK/order" | cut -d'|' -f1 | sed 's/^/  /'
  fail 'the foreign keys form a cycle; nothing was poured and nothing was skipped'
fi

say "$(wc -l < "$WORK/order") tables, deepest level $(cut -d'|' -f2 "$WORK/order" | sort -n | tail -1)"

# THE CONSTRAINTS THAT ARE NOT VALID, asked of production here and not at the pour, so that --check
# proves the file runs and shows what will be lifted. Why they have to be lifted, why production
# can be asked, and what a row of each kind is, is in not-valid-constraints.sql.
prod_sql -F'|' -f - < "$NOT_VALID_SQL" > "$WORK/not-valid"
lifted=$(grep -c '^drop|' "$WORK/not-valid" || true)
say "$lifted constraints are not valid, on production as on QA. They are lifted for the pour and put back, still not valid:"
sed -n 's/^drop|/  /p' "$WORK/not-valid"

say ''
say '--- 7. where the photographs are, and where they will go ---'

# Resolved BEFORE the --check exit below, deliberately. A --check that stopped at step 6 would
# answer "ready" for a stack whose photograph volume is missing or shared, and the real run
# would then copy the rows and fail here - which is the one moment the two halves must not be
# allowed to disagree, since the files move before the transaction does.
#
# Asked of each backend rather than written out: the container says where it keeps pictures,
# and Docker says which volume is mounted there. WhatEachStackRequiresTest holds the other end
# of that, comparing the setting against the mount for every deployed stack.
photos_of() {
  folder=$(docker exec "$1" printenv BTL_PHOTOS_FOLDER)
  [ -n "$folder" ] || fail "$2 does not say where it keeps photographs"
  docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$folder\"}}{{.Name}}{{end}}{{end}}" "$1"
}

QA_VOLUME=$(photos_of "$QA_BACKEND" 'the QA backend')
PROD_VOLUME=$(photos_of "$PROD_BACKEND" 'the production backend')
[ -n "$QA_VOLUME" ] || fail 'the QA backend mounts no volume where it says it keeps photographs'
[ -n "$PROD_VOLUME" ] || fail 'the production backend mounts no volume where it says it keeps
photographs, so anything copied would go into a container layer and vanish on the next build'
[ "$QA_VOLUME" != "$PROD_VOLUME" ] || fail "both stacks name the same volume '$QA_VOLUME',
which would mean production and QA share their members' photographs"
say "from $QA_VOLUME to $PROD_VOLUME"

if [ "$CHECK_ONLY" = yes ]; then
  say ''
  say 'CHECK ONLY: everything above passed and nothing was poured.'
  exit 0
fi

say ''
say '--- 8. copying the photographs, which are not in the database ---'

# NOT `-a`, which keeps the files' times: see "AND THEY ARE COPIED WITHOUT THEIR TIMES" in the header.
container --entrypoint sh -v "$QA_VOLUME":/from:ro -v "$PROD_VOLUME":/to "$IMAGE" \
  -c 'cp -R --preserve=mode,ownership /from/. /to/' || fail 'copying the photographs did not pass'

# Into files and not into $(...), for the reason given at applied_by.
container --entrypoint sh -v "$QA_VOLUME":/from:ro "$IMAGE" -c 'ls -A /from | wc -l' > "$WORK/from.count"
container --entrypoint sh -v "$PROD_VOLUME":/to:ro "$IMAGE" -c 'ls -A /to | wc -l' > "$WORK/to.count"
from_count=$(cat "$WORK/from.count")
to_count=$(cat "$WORK/to.count")
[ "$from_count" = "$to_count" ] \
  || fail "QA holds $from_count photographs and production now holds $to_count; nothing was poured into the database"
say "$to_count photographs copied from $QA_VOLUME to $PROD_VOLUME"

say ''
say '--- 9. the pour, as one transaction ---'

STREAM="$WORK/pour.sql"
{
  printf 'begin;\n'
  # The constraints that are not valid step aside BEFORE anything is written, in this very
  # transaction, so that a failure anywhere puts them back with everything else. The rows are
  # `drop|<statement>`; the statement is kept whole, bars included.
  sed -n 's/^drop|//p' "$WORK/not-valid"
  # Every table in ONE truncate: a truncate must name every table a foreign key points from, and
  # naming all of them is how that is satisfied without CASCADE, which would widen silently.
  # No RESTART IDENTITY on purpose - the sequences take QA's positions below, not 1.
  printf 'truncate table %s;\n' "$(cut -d'|' -f3 "$WORK/order" | tr '\n' ',' | sed 's/,$//')"
} > "$STREAM"

# ALL OF QA IS READ IN ONE SESSION, INSIDE ONE REPEATABLE READ TRANSACTION. Forty-nine commands of
# their own would be forty-nine snapshots, and a row written to QA between two of them could land
# as a child whose parent was read a moment earlier. The session is a psql script written here:
# for each table, in the order above, the line production needs in front of that table's rows, the
# rows themselves, and the line that ends them; then the sequence positions, read inside the same
# transaction; then the end. `\qecho` writes to the same place COPY does, so the three interleave
# in the order they are written in.
#
# The lines are a here-document with nothing indented, on purpose: indentation would be part of
# every line. A `\\` in it is one `\` in the file, and the `\\` inside the quotes of \qecho is the
# one backslash of the `\.` that ends a COPY.
QA_SESSION="$WORK/qa-session.sql"
{
  printf 'begin isolation level repeatable read read only;\n'
  while IFS='|' read -r _ _ quoted; do
    cat <<EOF
\\qecho 'copy public.$quoted from stdin;'
copy public.$quoted to stdout;
\\qecho '\\\\.'
EOF
  done < "$WORK/order"
  cat "$SEQUENCES_SQL"
  printf 'commit;\n'
} > "$QA_SESSION"

# -q so that the transaction's own BEGIN and COMMIT are not printed into what is poured. What psql
# complains of goes to a file and is shown by report_failure, which leaves out the lines that can
# carry a member's row.
step docker exec -i "$QA_POSTGRES" psql -q -v ON_ERROR_STOP=1 -U "$QA_ROLE" -d "$QA_NAME" -tA -f - \
  < "$QA_SESSION" >> "$STREAM" 2> "$WORK/qa.err" \
  || { report_failure "$WORK/qa.err" 'QA'; fail 'reading QA did not pass; nothing has been written to production'; }

# ...and they come back, still not valid, after the last row and the last sequence and before the
# commit. A constraint that cannot come back rolls the whole pour back, which is the right answer.
sed -n 's/^restore|//p' "$WORK/not-valid" >> "$STREAM"

printf 'commit;\n' >> "$STREAM"

# Into a file and then read, never through a pipe: `sh` has no pipefail, and through one the exit
# code of psql is invisible.
if ! step docker exec -i "$PROD_DB" psql -v ON_ERROR_STOP=1 -U "$PROD_ROLE" -d "$PROD_NAME" \
     -f - < "$STREAM" > "$WORK/pour.log" 2>&1; then
  report_failure "$WORK/pour.log" 'production'
  fail 'the pour did not pass. It was one transaction, so no row on production changed (a sequence
is the one thing a transaction does not take back: see the header), and the photographs copied in
step 8 point at nothing until it is run again.'
fi
say 'poured'

say ''
say '--- 10. production now holds what QA holds ---'

prod_sql -F'|' -f - < "$COUNTS_SQL" > "$WORK/prod.after"
qa_sql -F'|' -f - < "$COUNTS_SQL" > "$WORK/qa.after"

if ! diff -u "$WORK/qa.after" "$WORK/prod.after" > "$WORK/after.diff"; then
  say 'difference (- QA, + production):'
  sed -n '3,$p' "$WORK/after.diff" | grep -E '^[-+]' || true
  fail 'production does not hold what QA holds, although the transaction committed'
fi

# And the constraints that were not valid are back, and not valid. The question of step 6, asked
# again: the same answer, or the pour is reported as wrong. A restore that brought one back as
# valid would not be in this list at all, and that is the difference this shows.
prod_sql -F'|' -f - < "$NOT_VALID_SQL" > "$WORK/not-valid.after"
if ! diff -u "$WORK/not-valid" "$WORK/not-valid.after" > "$WORK/not-valid.diff"; then
  say 'difference (- before the pour, + after it):'
  sed -n '3,$p' "$WORK/not-valid.diff" | grep -E '^[-+]' || true
  fail 'the constraints that were not valid are not what they were before the pour, although the transaction committed'
fi
say "the $lifted constraints that were not valid are back, and still not valid"

say ''
say 'WHAT CAME OVER'
awk -F'|' '$2 > 0 { printf "  %-40s %s\n", $1, $2 }' "$WORK/prod.after"
say "  $(awk -F'|' '$2 == 0' "$WORK/prod.after" | wc -l) further tables are empty on both sides"

# WHICH OF THOSE ROWS LET SOMEBODY IN, asked of the catalogue rather than listed here. The
# reasoning, and why it covers passwords as well as tokens, is in lets-somebody-in.sql.
#
# The digest on both sides is UNKEYED - measured 29.09.2026, SecretToken.hashOf is a plain
# MessageDigest over the secret with nothing from the environment in it - so a poured row
# answers on production exactly as it did on QA. Said out loud rather than quietly left behind,
# because leaving it out would be this tool deciding something nobody asked it to.
#
# THE SPLIT BETWEEN WHAT CAN BE EMPTIED AND WHAT CANNOT IS DERIVED TOO. lets-somebody-in.sql
# returns, with each table, the column that matched, and the prose below speaks of those COLUMNS and
# points at the list. It names no table, so a further table that carries a token_hash arrives in
# the list marked as such and the sentence about emptying stays true without anybody remembering
# to edit it. A further KIND of column is a different matter and is a decision, not a line in a
# report: PouringFromQaTest fails on the day one appears.
say ''
prod_sql -F'|' -f - < "$LETS_IN_SQL" > "$WORK/lets-in"
say 'AND WHAT OF IT LETS SOMEBODY IN. These tables hold what the portal checks a visitor'
say 'against, each with the column it is checked by, and their rows now answer on production'
say 'exactly as they did on QA:'
while IFS='|' read -r t checked_by; do
  say "  $t ($checked_by): $(awk -F'|' -v t="$t" '$1 == t { print $2 }' "$WORK/prod.after")"
done < "$WORK/lets-in"
say ''
say 'THEY END IN TWO DIFFERENT WAYS, and the difference decides what you have to do next.'
say ''
say '  THE ROWS CHECKED BY token_hash can be ended. A browser still holding a QA session is signed'
say '  in here, and a link mailed from QA works here. Emptying a table listed above with that'
say '  column ends every one of them, and costs the people holding one a fresh sign-in or a fresh'
say '  link.'
say ''
say '  THE ROWS CHECKED BY password_hash CANNOT. The column came over with every other column of'
say '  its table, it is what signing in is checked against, and emptying a token table touches'
say '  none of it. EVERY PASSWORD THAT WORKED ON QA WORKS HERE, from the first minute. Any that'
say '  was chosen as a throwaway for testing has to be CHANGED before this portal is open to'
say '  anybody.'
say ''
say '  AND THE SUPERADMIN IS THE ONE TO DO FIRST. compose.qa.yml says BTL_SUPERADMIN_EMAIL is'
say '  deliberately not separated between the two stacks, so the same address holds the role on'
say '  both, and its password here is whatever it was on QA.'
say ''
say '  AND WHAT A MEMBER MAY DO CAME OVER TOO. account_admin_right says which administrative'
say '  rights each account holds, and verification.right_code says which right opens each row of'
say '  the verification queues. EVERY RIGHT GRANTED ON QA APPLIES ON PRODUCTION FROM THE FIRST'
say '  MINUTE, including any that was granted only to try a moderator screen out. Look at who'
say '  holds what before this portal is open to anybody.'

say ''
say 'DONE. This tool must not be run again against this database, and it will refuse to be.'
