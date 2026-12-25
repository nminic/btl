#!/usr/bin/env bash
# PROBE ONLY, never merged. Runs a command as if it were another day and proves the day in every layer.
#   clock.sh <system|preload> "<YYYY-MM-DD HH:MM, Europe/Belgrade>" <command...>
# system : the clock of the machine is moved, so the kernel, every process and every container agree.
#          The runner itself talks to GitHub over TLS, and those certificates end on 2027-01-25 and
#          2027-02-04, so a day after that would lose the job. Used for the days before it.
# preload: libfaketime in the command and in the image of the database. Used for the later days.
set -u
how="$1"; at="$2"; shift 2
target=$(TZ=Europe/Belgrade date -d "$at" +%s)
real_start=$(date +%s)
up() { cut -d. -f1 /proc/uptime; }
up_start=$(up)
mkdir -p "$GITHUB_WORKSPACE/probe-out"
out="$GITHUB_WORKSPACE/probe-out"

back() {
  if [ "$how" = system ]; then
    sudo date -s "@$((real_start + $(up) - up_start))" > /dev/null
  fi
}
trap back EXIT

if [ "$how" = system ]; then
  sudo timedatectl set-ntp false || true
  for s in chrony chronyd systemd-timesyncd; do sudo systemctl stop "$s" 2>/dev/null || true; done
  sudo date -s "@$target" > /dev/null
  run=(env)
else
  lib=/usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1
  shift_by="+$((target - real_start))s"
  run=(env "LD_PRELOAD=$lib" "FAKETIME=$shift_by" FAKETIME_DONT_FAKE_MONOTONIC=1 DONT_FAKE_MONOTONIC=1)
  if docker image inspect postgres:18 > /dev/null 2>&1; then
    ctx=$(mktemp -d); cp "$lib" "$ctx/libfaketime.so"
    printf 'FROM postgres:18\nCOPY libfaketime.so /opt/libfaketime.so\nENV LD_PRELOAD=/opt/libfaketime.so FAKETIME=%s FAKETIME_DONT_FAKE_MONOTONIC=1 DONT_FAKE_MONOTONIC=1\n' "$shift_by" > "$ctx/Dockerfile"
    DOCKER_BUILDKIT=0 docker build -q -t postgres:18 "$ctx"
  fi
fi

{
  echo "asked    $at Europe/Belgrade ($how)"
  echo "date     $("${run[@]}" date -Is)"
  if command -v java > /dev/null; then
    printf 'public class Now { public static void main(String[] a) { System.out.println(java.time.ZonedDateTime.now(java.time.ZoneId.of("Europe/Belgrade")) + " today=" + java.time.LocalDate.now()); } }' > /tmp/Now.java
    echo "java     $("${run[@]}" java /tmp/Now.java)"
  fi
  echo "node     $("${run[@]}" node -e 'console.log(new Date().toISOString())')"
  if docker image inspect postgres:18 > /dev/null 2>&1; then
    docker run -d --name probe-pg -e POSTGRES_PASSWORD=probe postgres:18 > /dev/null
    for _ in $(seq 40); do docker exec probe-pg psql -U postgres -h 127.0.0.1 -tAc 'select 1' > /dev/null 2>&1 && break; sleep 1; done
    echo "postgres $(docker exec -e PGPASSWORD=probe probe-pg psql -U postgres -h 127.0.0.1 -tAc 'select now()')"
    docker rm -f probe-pg > /dev/null
  fi
} 2>&1 | tee "$out/proof.txt"

# The same question once a minute WHILE the suite runs, asked of the very container the suite started.
(
  while sleep 60; do
    line="date=$("${run[@]}" date -Is)"
    for c in $(docker ps -q --filter ancestor=postgres:18 2>/dev/null | head -1); do
      line="$line testcontainer=$(docker exec "$c" sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "select now()"' 2>&1 | head -1)"
    done
    echo "$line"
  done
) > "$out/samples.txt" 2>&1 &
sampler=$!

"${run[@]}" "$@" > "$out/run.log" 2>&1
code=$?
kill "$sampler" 2>/dev/null
echo "exit $code" | tee "$out/exit.txt"
back; trap - EXIT
echo "clock back: $(date -Is)"
head -2 "$out/samples.txt"; tail -1 "$out/samples.txt"
grep -aE "Tests run:.*(Fail|Err)|<<< (FAIL|ERR)|BUILD|Coverage checks|^ *(Test Files|Tests) |FAIL |Statements|Branches|ERROR: Coverage" "$out/run.log" | tail -80
exit "$code"
