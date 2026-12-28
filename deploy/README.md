# Production deployment

The production host (`btl-prod`) serves several unrelated sites, so TLS and
public routing are owned by a **shared edge proxy that lives outside this
repository**, at `/opt/edge` on the host. This repository ships the application
containers; none of them must ever bind ports 80 or 443.

Production runs three services, the same three as QA: `frontend`, `backend` and
`postgres`.

```
internet ──▶ edge-caddy (host: /opt/edge, owns :80 and :443)
                 │  reverse_proxy frontend:80
                 ▼
           deploy-frontend-1  (nginx, this repo)
                 │  /api/ ──▶ backend:8080
                 ▼
           deploy-backend-1   (Spring Boot, Flyway on startup,
                               volume deploy_photos)
                 │  jdbc ──▶ postgres:5432
                 ▼
           deploy-postgres-1  (postgres:18, volume deploy_postgres-data)
```

**Nothing but the frontend is reachable from outside the Compose network.**
Neither the backend nor the database publishes a host port, which is also how
the frontend reaches them, so the edge proxy needs no change for either.

## Deploying a new version

**The first time, `/opt/btl/deploy/.env` has to exist before any of this runs.**
Without `PROD_POSTGRES_PASSWORD` in it, every `docker compose` command against
this file refuses and names the variable. See "What the owner must put in `.env`"
below.

```bash
ssh root@btl-prod
cd /opt/btl && git checkout main && git pull
cd deploy
docker compose -f compose.prod.yml build backend
docker compose -f compose.prod.yml up -d --build frontend backend
```

The build is split in two on purpose, exactly as on QA. `up --build` builds
services in parallel, and the Maven build and the npm build together peak at
more memory than this 3.7 GB host has to spare next to the running site. Building
the backend first makes the two peaks consecutive; the second command then finds
the backend image already built and only builds the frontend.

`postgres` is not named in either command because `backend` depends on it and
Compose starts it first, waiting for its healthcheck before the backend is even
created.

Naming the services explicitly keeps the command honest. Recreating the frontend
container causes a brief 502 at the edge (there is no healthcheck gate yet).

Deploying only the frontend, the way it worked before there was a backend, still
works and still touches nothing else:

```bash
docker compose -f compose.prod.yml up -d --build frontend
```

### The first raise is not like the ones after it

**The database starts empty, and the migrations then fill more of it than the
word "empty" suggests.** Flyway builds the schema at backend startup, and the
seed migrations put rows into **eleven tables** (fifteen since V129, which carries
the written pages into version 1 of each, in `page_version`, `page_version_section`
and the two tables of their translations), counted over every migration on
29.09.2026: `country` 246, `place` 47016, `price_row` 7, `role` 4,
`admin_right`, `ducat_kind` 11, `ducat` 15, `static_page` 4,
`static_page_section` 39, and both translation tables. So a freshly migrated
production already serves the whole rulebook, the terms of use, the privacy
policy and the president's word, in both languages, beside the price list and
the ducat catalogue. It is not an empty portal; it is a portal with no league in
it.

**What no migration seeds is the league**: there is not one
`insert into btl_event`, `race`, `result` or `competitor` in any migration.
Measured on the QA database on 29.09.2026, which is where the rows
actually are: `btl_event` 321 rows (49 of them in 2027), `race` 467, `result`
274, `competitor` 1, `league` 1, `league_race` 4, and `team`,
`season_competitor`, `result_submission` and `event_comment` empty. A production
database that has had all of the migrations and nothing else carries **none of
that**.

**Where the rows come from is an owner decision of 29.09.2026** (PDL, "Podaci sa
QA se prenose na produkciju"): the data is taken from QA. There are no test rows
there to leave behind - the owner's words were "Nema, sve je pravo" - so the
whole dump goes, with no exclusions.

**The shape of it, from that same decision:** a dump of the **data only**,
**without `flyway_schema_history`**, poured into the production database
**after** its own migrations have run. Production keeps its own migration
history; QA's rows in that table would hand production checksums for files it
never applied itself.

**And the moment is half the decision** (PDL, 29.09.2026, "Otisak podataka se
uzima NA KRAJU, ne unapred"). The owner's words: "Ne zaboravi da cu dodati jos
pravih podataka u QA bazu koji ce trebati da se prebace i u produkciju." So this
is **not** a step prepared in advance and executed when its turn comes. The dump
is taken at the **last moment**, after the owner's testing and after everything
he adds during it.

**And it is one-off.** The owner decided that on 29.09.2026 (PDL, "Prenos
podataka je JEDNOKRATAN"), choosing between three offered outcomes and taking
the simpler one over a tool that could be run again. Three things follow, and
the price of each was put to him before he chose:

- **The tool may only ever run over an empty production database, and it has to
  refuse by itself when the database is not empty.** That refusal is the only
  defence a one-off shape can have.
- **Everything that belongs on production has to be in the QA database before
  the first raise.**
- **Everything added after that is typed in by hand, through the screens**,
  because the pour cannot be repeated.

The transfer runs **database to database**. It is not a migration and it never
passes through this repository: those rows carry personal data, and the repo is
public.

**The tool is `pour-from-qa.sh`**, with the SQL it runs in `pour-from-qa/`; its
header says what it refuses to do and why. It is run on the host, from this
directory, after the production stack has come up for the first time, because the
migrations run inside the backend and there is no schema to pour into before
that:

```bash
sh pour-from-qa.sh --check   # proves everything and pours nothing
sh pour-from-qa.sh           # pours
```

A signal ends it the same way the backup's way out does (`pour-from-qa/leaves-nothing-behind.sh`,
measured under signals in `PouringFromQaLeavesNothingBehindTest`): every docker command that can run
long is run in the background and waited for (`step`, `container`), so a `kill` or a stop is acted on
at once and not when a `psql` returns, the work directory in memory is removed, a second signal during
the removal is ignored, and one line says which signal it was. The pour is one transaction, so a stop
during it leaves production with all of the pour or none of it, and `--check` says which.

**The order is: first the pour, then the superadmin's registration described
below.** The tool refuses a production database in which any table holds a
different number of rows than its migrations left, and a registration through
the portal writes rows, so registering first makes the pour impossible and not
merely redundant. The same person administers both stacks (`compose.qa.yml`), so
if the superadmin's address already has an account on QA, that account arrives
with the pour, carrying its QA password. Whether a poured account counts as
"registered and confirmed" for the rule below is the owner's to say (PDL P21);
the order here does not decide it.

**What arrives with the pour is not only data.** Sessions, reset links, passwords
and the rights each account holds all come over, and the tool lists them when it
finishes. Read that list before the portal is opened to anybody.

**The photographs go first, and without their times.** Step 8 copies the pictures before the
transaction that writes their rows, so for as long as the pour takes every copied file is a file
no `photo` row names yet, and the backend deletes such files once an hour when they are older
than ten minutes by their own time of last modification. The copy therefore keeps the mode and
the owner and not the times (`--preserve=mode,ownership`, not `-a`), so a poured file is as young
as the copy. A pour whose copy and transaction together last longer than ten minutes could still
lose its first files if a sweep fell in that time; nothing here measures how long a pour takes.

**A row that predates a `not valid` constraint is carried as it is.** The owner's own
membership has no record of who freed it from the fee, and the constraints that ask for one
were added `not valid` for that reason (V35). The pour lifts each such constraint inside its
own transaction and puts it back, still not valid, so production ends exactly as QA is and
nothing is written into that row. Which constraints is asked of the catalogue; the tool lists
them in step 6 and checks them again at the end.

### Never run `docker compose down` on this project

It was already the rule before there was a database. The database adds a second
way for it to go wrong, and that one is not an outage but a loss.

**It takes the network with it.** The Compose network of this project,
`deploy_default`, is the network the edge proxy attaches to as an external
network. `down` takes the site offline and tries to delete that network; if the
edge proxy is ever stopped first, the network really is removed and the edge then
refuses to start with `network deploy_default declared as external, but could not
be found`.

**And `down -v` takes the production database with it, and the pictures too.** The
rows live in the named volume `deploy_postgres-data` and the uploaded files in
`deploy_photos`, and `-v` deletes exactly those two. What is left after it is the
newest nightly copy in R2 (see "The nightly copy and the monthly proof" below), so at
best a day of the portal is lost and the rest comes back through "Restoring production
from a copy". A plain
`down` leaves both volumes alone; the flag is the difference between an outage and a
loss.

Everything an operator needs is reachable without it:

| to do this | run |
|---|---|
| restart one service | `docker compose -f compose.prod.yml restart backend` |
| restart all three | `docker compose -f compose.prod.yml restart` |
| pick up new code | `up -d --build <service>`, as above |
| stop one service | `docker compose -f compose.prod.yml stop backend` |
| start it again | `docker compose -f compose.prod.yml start backend` |

`restart` and `up -d --build` both leave the network and the volume in place.
`up -d --build` replaces the container, which is the point, and the rows survive
because they are in a named volume rather than in the container's own layer.

### What the owner must put in `.env`

`/opt/btl/deploy/.env` is gitignored and never committed. Compose reads the
`.env` of the directory the deploy command runs from, and that is `deploy/`.
It is **not** the same file as the QA one, which lives in `/opt/btl-qa/deploy/`.

```bash
cd /opt/btl/deploy
# umask first, so the file is never world readable, not even for a moment
(umask 077; cp ../.env.example .env)   # then edit: keep the PROD_* lines, set real values; leave BTL_SUPERADMIN_EMAIL empty for now, see below
```

**BEFORE that address goes into `.env`, REGISTER IT AND CONFIRM IT.** Owner decision,
20.09.2026 (PDL P21). Raise the stack with `BTL_SUPERADMIN_EMAIL` still empty, register
through the portal like any member, click the link in the mail, and only then put the
address into `.env` and run `docker compose -f compose.prod.yml up -d backend` to apply
it. **`restart` does not reread `.env`:** it restarts the container's existing process,
which still carries whatever environment it was created with, so a plain restart here
would leave the stack believing the address is still empty. Only recreating the
container, which `up -d` does, picks up the new value. The role is derived, so it
attaches to that account the moment the setting names it.

The order is the whole protection, and it was measured rather than assumed: with the
setting already in place, anyone who knows the address can register it FIRST with his own
password. The portal then mails the confirmation to the owner, who clicks it because he is
expecting exactly that mail - and the attacker signs in as superadmin with the password he
chose. Confirming proves somebody READS that mailbox, not that whoever holds the password
owns it.


Twenty-two names, and no value of any of them belongs in this repository or in any
message:

| name | what it is | required |
|---|---|---|
| `PROD_POSTGRES_DB` | production database name | no, defaults to `btl` |
| `PROD_POSTGRES_USER` | production role | no, defaults to `btl` |
| `PROD_POSTGRES_PASSWORD` | that role's password | **yes** |
| `PROD_MAIL_HOST` | relay host | no, defaults to `smtp-relay.brevo.com` |
| `PROD_MAIL_PORT` | relay port | no, defaults to `587` |
| `PROD_MAIL_USERNAME` | Brevo SMTP login | not to START, but see below |
| `PROD_MAIL_PASSWORD` | Brevo SMTP key | not to START, but see below |
| `BTL_SUPERADMIN_EMAIL` | address that carries the superadmin role (PDL P21), and the one a failed backup is mailed to | not to START, but the portal has no superadmin without it |
| `PROD_BACKUP_R2_ACCOUNT_ID` | the Cloudflare account the backup bucket is in | not to START; the backup refuses without it |
| `PROD_BACKUP_R2_BUCKET` | the backup bucket, made in R2's EU jurisdiction | not to START; the backup refuses without it |
| `PROD_BACKUP_R2_ACCESS_KEY_ID` | R2 key for that bucket only | not to START; the backup refuses without it |
| `PROD_BACKUP_R2_SECRET_ACCESS_KEY` | its secret, shown once | not to START; the backup refuses without it |
| `PROD_BACKUP_PASSPHRASE` | what every copy is encrypted with; ALSO in the owner's password manager | not to START; the backup refuses without it |
| `PROD_FACEBOOK_APP_ID` | id of the Facebook application "BTL page", which the server uses to ask Facebook to read a changed profile again (PDL P11) | not to START; without it nothing is sent to Facebook |
| `PROD_FACEBOOK_APP_SECRET` | that application's secret; written by the owner's `facebook/upisi-facebook-aplikaciju.cmd` | not to START; without it nothing is sent to Facebook |
| `PROD_TRANSLATOR_KEY` | key of the Azure Translator resource, which translates the text a visitor reads (PDL P18, 25.11.2026); **written only once the privacy policy that names Microsoft is on production** | not to START; without it nothing is sent to Microsoft and every text is shown as written |
| `PROD_TRANSLATOR_REGION` | the region that resource was made in, a European one | not to START; without it the translator is off |
| `PROD_CALENDAR_SECRET` | what the addresses of the members' calendars are made of (PDL, 25.12.2026), at least 32 characters, made on the host with `openssl rand -base64 32`; once set it stays, see below | not to START; without it no calendar address can be made or shown |
| `PROD_GOOGLE_CLIENT_ID` | the OAuth client Google knows the portal as (PDL, 26.12.2026), from the Google Cloud console | not to START; without it the calendar on a Google account is not offered |
| `PROD_GOOGLE_CLIENT_SECRET` | that client's secret | not to START; the same |
| `PROD_GOOGLE_TOKEN_KEY` | the key the members' permissions are sealed under, exactly 32 bytes, made on the host with `openssl rand -base64 32`; once set it stays, see below | not to START; the same |
| `PROD_VISITS_COUNTING` | `true` to count visits, as totals only (PDL, 27.12.2026), `false` or left out not to, and any other word stops the backend; **written only on the day the sentence of the privacy policy that says so is on production** | not to START; without it nothing is counted |

**The secret of the calendars is written once and not changed.** Each member's address is worked out
of it and of his own row, and only a hash of the address is kept. With another value, or with none,
every calendar already in a phone goes on being read, but no member can be shown the address he has
and is offered a new one, which he then has to add to his phone again. Change it only if it leaked,
and then the old addresses have to be ended as well, because they do not end by themselves:
`delete from calendar_address`. The address is a secret worth as much as a password to what it opens,
so it is in no log of this portal: `frontend/nginx.conf` writes nothing at all for
`/api/my-calendar/`. The edge proxy in front of it is outside this repository and **neither its access
log nor its error log may carry that path**. Leaving the path out of the access log (`log_skip`) is not
enough: while `frontend` is being recreated by a deploy, Caddy answers 502 and writes the whole address
into its error log, with or without an access log. What closes both is a filter on the default log,
among the global options at the top of its Caddyfile (measured on Caddy 2.11.9 on 26.12.2026):

```
{
	log default {
		format filter {
			request>uri regexp (?i)(/api/my-calendar/|/api/google-calendar/return).* $1-
		}
	}
}
```

The way back from Google (`/api/google-calendar/return`) stands in it for the same reason: its address
carries the one-time code of Google and the state of the attempt.

It covers a site that says a bare `log`, whose lines go through the default log. A site whose `log`
names an output of its own needs the same `format filter` there.

**The two mail variables are the pair that fails quietly.** They are empty by default ON PURPOSE:
a missing relay key must never keep the public site down, so the stack starts without them. What it
does not do is send. No address is ever confirmed and no password is ever reset.

**THE PORTAL SENDS, so an empty key is not harmless.** This paragraph used to say `Postman` had
no caller in `backend/src/main`, and later that it had four; both were true when written and
neither is now. The number is not written here, for the reason the migrations count is not:
`grep -rl 'postman\.' backend/src/main` lists the classes that send today, registration,
confirmation and password reset among them. And the nightly backup mails its failures through
the same two settings.

What that changes for you: `RegistrationApi.send` catches `MailException` and writes
`LOG.warn` rather than failing the request, so with the key blank a member registers,
gets 204, and waits for a message that never arrives. His address stays unconfirmed - and
since the superadmin role hangs on a CONFIRMED address (PDL P21), raising production with
these two blank leaves the portal with **no superadmin** and no screen saying why. **Both or
neither** still holds, but now it has to be done BEFORE the owner registers, not after. **Both or neither:** the key is shown by Brevo exactly once, so the moment to paste
it is also the moment to paste the login beside it.

`PROD_POSTGRES_PASSWORD` has no default: with it unset, Compose refuses to do
anything and names the variable, rather than starting the production database
without one. Measured with the file as committed:

```
error while interpolating services.postgres.environment.POSTGRES_PASSWORD:
required variable PROD_POSTGRES_PASSWORD is missing a value:
set PROD_POSTGRES_PASSWORD in deploy/.env, copied from .env.example
```

The two mail credentials are deliberately **not** required. Making them required
would keep the public site from coming up until somebody had pasted a key in, and
a portal that serves every page but cannot send a confirmation mail is a smaller
failure than a portal that is down. With them unset the relay refuses the login
and the send throws, loudly, to whoever asked for the message.

The Brevo key is generated in that panel under SMTP & API, is shown **exactly
once**, and belongs in the owner's password manager. It is a different key from
the QA one: one key shared between the two stacks would mean a key leaked from QA
sends mail as the real portal.

### Checking that production really came up

```bash
cd /opt/btl/deploy
docker compose -f compose.prod.yml ps
```

All three must read `Up`. `deploy-postgres-1` and `deploy-backend-1` carry a
healthcheck and must read `Up (healthy)`; `deploy-frontend-1` has none and reads
a plain `Up`. That is the same question the backend's own healthcheck asks rather
than a second opinion: it curls `/actuator/health`, whose aggregate status
includes Spring's DataSource indicator, so it goes red when the database is
unreachable and not only when the process has died.

**`healthy` is not enough by itself, and this is where production differs from
QA.** A backend that came up against an *empty* schema also answers `UP`, because
the database is reachable and that is all that indicator asks. On QA the `db`
component can be read out of the endpoint, because `compose.qa.yml` sets
`MANAGEMENT_ENDPOINT_HEALTH_SHOW_DETAILS=always`; `compose.prod.yml` must not
copy that line, so the question is put to the database instead, which is the
better floor anyway:

```bash
docker compose -f compose.prod.yml exec -T postgres sh -c \
  'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc \
   "select count(*) from flyway_schema_history where success"'
ls ../backend/src/main/resources/db/migration/V*__*.sql | wc -l
```

**The two numbers must be equal.** They are the count of migrations Flyway has
applied and the count of migration files this checkout carries; a number written
on this page instead would be wrong the first time somebody merged a migration.
The role and the database are read out of the container's own environment for the
same reason, rather than written here: whatever `PROD_POSTGRES_USER` and
`PROD_POSTGRES_DB` were set to on this host is what the container was started
with, and that is the only copy that cannot be stale. If
the first command errors because `flyway_schema_history` does not exist, Flyway
never ran, and the backend log says why:

```bash
docker compose -f compose.prod.yml logs backend | head -50
```

**An empty schema is a fault, not a resting state.** It means Flyway found
nothing on the classpath and the migrations were not packaged into the jar.

Flyway runs at backend startup, so a migration merged to `main` is applied by the
next `up -d --build backend`, with no separate step.

Finally, that the site itself answers, which is the only check that goes through
the edge proxy:

```bash
curl -sI https://balkanskatrkackaliga.net | head -1
curl -sS -o /dev/null -w '%{http_code}\n' https://balkanskatrkackaliga.net/api/
# 401 means healthy: the backend answered, and nothing under /api/ is open by name.
# 502 means nginx reached nobody, so the backend is down or was never started.
# 200 would mean this path had been opened to anybody, which it is not.
```

### When a member says they cannot sign in

Before looking at the backend at all, rule out the rate limit. Since 13.09.2026
`frontend/nginx.conf` answers **429** to the seventh sign-in attempt in quick succession
from one visitor, and it does so **without ever reaching the backend**.

That makes the state look worse than it is: `docker compose ps` shows the backend and the
database `Up (healthy)` and the frontend a plain `Up` (it carries no healthcheck, see above),
and `docker compose logs backend` shows nothing at all, because the request never got there.
Healthy containers and a silent log is the picture that looks most like a deep fault and is
not one.

```bash
docker compose -f compose.prod.yml logs frontend --since 30m | grep 'limiting requests'
```

Nothing in that output means the limit is not what stopped them. A line there names the
address that was limited.

**One member refused is the limit doing its job. Every member refused at once is not.** The
limit is keyed on the address the edge proxy forwards, so visitors are counted apart from
each other - as long as they really arrive apart. Two ways they do not, and both point at
`frontend/nginx.conf` rather than at the backend: the forwarded address stopped arriving at
all, so everybody fell into one bucket; or many visitors share one rightmost forwarded
address, which is what a CDN in proxy mode or a large NAT looks like from here. **The second
has not been measured against this deployment** and is written down so that whoever meets it
does not spend the night in the database.

### What production costs in memory

The host has 3.7 GB in total and carries the edge proxy, the whole QA stack and
this one. The two services added here therefore carry an explicit `mem_limit`,
the same numbers QA measured at rest, so a runaway JVM cannot take the public
site down with it. The JVM reads that limit, not the host's total, and sizes its
heap from it.

| | limit |
|---|---|
| `deploy-postgres-1` | 512 MB |
| `deploy-backend-1` | 640 MB (352 MB max heap) |
| `btl-backup-proof`, the monthly proof's throwaway database (`--memory 1g`, its data in its own tmpfs), a few minutes on the 2nd at 05:00 | 1024 MB |
| the nightly copy's work folder in `/dev/shm` (no container, no limit of its own) | twice the dump, see below |

That is 1152 MB of ceiling here and another 1152 MB on QA, against roughly
450 MB for the OS and Docker and some 55 MB for the edge proxy and the nginx
containers: about 2.8 GB of 3.7 GB if every limit were reached at once, which they
are not, since QA measured 350 MB at rest for the same pair. The limits are
ceilings, not reservations.

**The proof is the one ceiling that does not fit under the rest.** Its 1024 MB on top of the 2.8 GB
is 3.8 GB, over the host's 3.7 GB, so the sum of the ceilings no longer proves that it cannot
exhaust the host, and this paragraph says what does. *Measured 21.10.2026* (`postgres:18`, the
proof's own flags, every migration applied, 47016 places, no member): the throwaway at rest peaks at
96 MB and after a restore of the whole dump at 130 MB (the database itself is 21 MB; the rest is
PostgreSQL's shared memory and the data folder, which is tmpfs, 106 MB of `shmem` in all). The members, the photograph rows and the sessions are not in that number and
will grow it. *What bounds it is the container's own limit, measured:* a container with
`--memory 64m` and a `--tmpfs` that is written past 64 MB has the writing process killed
(`Killed`, 64.78 MB written) and the container, and the host, go on. So a restore that outgrows
1 GB fails the proof loudly and mails, and does not take the site down; what it can still do is
share a host with a QA stack and a build that are already near their own ceilings, which is why
`free -h` during the first proof, with QA running, is the measurement this table still lacks.

**If the host ever gets tight, QA is the one that shrinks.** Production is the
site; QA is a rehearsal of it.

The tight moment is not the running stack but the build, which is why the deploy
above builds the backend on its own. Whether the host has any swap has not been
checked; `free -h` on `btl-prod` answers it.

### The nightly copy and the monthly proof

**The decisions are the owner's** (ADL O19, and on 20.10.2026 its shape, each chosen between
offered outcomes with my recommendation): a daily copy of the database AND of the photograph
volume to a second place, which is Cloudflare R2 in its EU jurisdiction, encrypted with a random
passphrase kept in `.env` and in the owner's password manager; 7 daily and 12 monthly copies,
expired by lifecycle rules the owner sets in the R2 panel, so **the script deletes nothing**; a
failure mailed to `BTL_SUPERADMIN_EMAIL` through the relay, and a Worker that mails when no new copy
has arrived for 26 hours; the copy at 04:00 Belgrade time and a proven restore on the 2nd of every
month at 05:00.

**What runs, and in what order.** `backup.sh` takes the database with `pg_dump` FIRST, whole and
with `flyway_schema_history`, THEN the photographs, and puts both with a manifest into one object
encrypted with gpg (AES256, with an integrity check). It opens that object again the same night and
checks every `photo` row read out of the dump against the file in the copy, by the row's size and
the row's digest, and only then sends it to R2 under `daily/` and asks R2 what arrived.
`backup.sh --prove` brings the newest copy back, restores it into a throwaway database with no
network and its data in memory, and proves it: it decrypts, it restores in one transaction, every
table holds what the DUMP says it holds, it is not the copy of an empty database, every photo row
matches its file, and it is no older than 26 hours. It then writes a proof under `proofs/` (counts,
no member) and keeps the proven copy under `monthly/`. The files in `backup/` say why each step is
the way it is.

**Every run leaves how it went for the panel of the administration**: `/var/lib/btl-backup/copy` and
`/var/lib/btl-backup/prove` on the host, four lines each (when the run began, whether it passed, when the last good one
began and how large its copy was; `backup/record.sh`). The backend has that folder mounted read only and shows a copy
older than 26 hours, or a proof older than 32 days, as a problem whatever the file says. Until the first run after the
folder exists, the panel says that it does not know.

**Nothing of it is in plain text outside memory.** The dump, the passphrase and the keys live in a
folder under `/dev/shm`, which the script refuses to use unless the filesystem says tmpfs, and which
it removes on every way out a shell can catch, a second signal during the way out included (below).
**The encrypted copy is the one thing that is on a
disk**: a folder `/var/tmp/btl-backup-copy.*` (mode 700, mounted into the containers at `/copy`,
removed with the work folder). It is ciphertext, so memory is not what protects it, and held in
memory it was a whole second production in the host's RAM outside every limit above.
**What is left open, named:** tmpfs can be swapped out on a host with unencrypted swap, and a run
killed with SIGKILL leaves its two folders (the first holds plain text and is gone at the next
reboot; both are yours to remove).

**What the work folder costs, measured 21.10.2026** with the real `pack.sh` and `check.sh` on a
109.5 MB dump and 30 MB of photographs: `/dev/shm` held 220.0 MB at the end, which is **twice the
dump** (the one `pg_dump` wrote and the one the check opens) and a few kilobytes; the photographs
are never in it, they go from the volume through `tar` into `gpg` and out to the disk; the copy on
the disk was 139.5 MB. With the copy in `/dev/shm` as well the same run held 359.6 MB, 3.3 times the
dump. So the nightly needs **twice the dump free in `/dev/shm`**, which is half the host's memory
by default (about 1.85 GB here): a dump of up to about 900 MB fits, and a bigger one fails the run
with a full tmpfs and a mail. Today's dump is far from that, but how far is not a thing to
write down before it is measured: the schema with its reference data and no member is 1.3 MB, the
members are on top, and the first run prints the real size (`dumped: N bytes`).

**A stop is a way out too, and it is acted on at once.** `systemctl stop`, the hour of
`TimeoutStartSec` running out and a reboot all arrive as a SIGTERM while a container is working, and a
shell runs its trap only after the command it is waiting for. So every docker command of the scripts
is run in the background and waited for (`step`, `container` in `backup/in-memory.sh`, which says
what was measured), the containers carry `--init` and a label of the run, and the way out removes by
label whatever is left, mails the superadmin, and removes both folders. **The way out ignores a second
signal** (`trap '' HUP INT TERM` first thing in it): a second Ctrl-C, or a stop that follows a stop,
used to end it from inside, after the mail and before the folders, and the work folder with the dump
and the passphrase stayed (measured 21.10.2026, `BackupLeavesNothingBehindTest`). What ends it
instead is that every step in it is bounded, and behind that `TimeoutStopSec` and SIGKILL, which
nothing can ignore. **The proof's throwaway database has `--log-driver none`**: a restore that fails
on a constraint makes the server write the member's row into its log, and the default driver keeps
that log in a file on a disk for as long as the container stands (measured 21.10.2026: `docker logs`
showed the row by default and nothing with `none`; what the script prints of a failed restore comes
from the client and is the same). Every `curl` has a connect
timeout and a total time or a speed floor, so a connection that stops answering ends the step. The
units say how long the way out may take (`TimeoutStopSec=2min`, longer than the mail's 60
seconds) and send the SIGTERM to the script alone (`KillMode=mixed`).

**What the owner does, once, and in this order:**

1. **The bucket.** Cloudflare panel, R2, Create bucket, **jurisdiction EU**. Then R2, Manage API
   tokens, a token with **Object Read & Write on that bucket only**. Its secret is shown once.
2. **The passphrase.** `openssl rand -base64 48` on the host, pasted into the password manager
   FIRST and into `.env` second. A copy is readable only with the passphrase it was made with.
3. **`.env`.** The five `PROD_BACKUP_*` lines from the table above. The relay's two lines and
   `BTL_SUPERADMIN_EMAIL` are the same ones the portal uses; without them a failure is mailed to
   nobody, and only the Worker below notices.
4. **The lifecycle rules**, in the bucket's settings: objects under `daily/` deleted after **7
   days**, under `monthly/` after **365 days** (12 copies), and under `proofs/` whenever the owner
   likes; they hold counts and no member.
5. **The Worker** `cloudflare/backup-watch.js`, pasted into the panel the way
   `cloudflare/no-reply-reject.js` was; its header lists the bindings and the hourly trigger.
6. **The first real run, by hand, and watched** - see below - before the timers.
7. **The privacy policy row**, published now and not before: see "And the privacy policy" below.
8. **The timers**, which are persistent configuration on the host and so the owner's step:

   ```bash
   cd /opt/btl/deploy
   cp backup/btl-backup.service backup/btl-backup.timer \
      backup/btl-backup-proof.service backup/btl-backup-proof.timer /etc/systemd/system/
   systemctl daemon-reload
   systemctl enable --now btl-backup.timer btl-backup-proof.timer
   systemctl list-timers 'btl-backup*'
   ```

**And the privacy policy.** The owner decided (4) that its row about Cloudflare is amended and
published with the first copy, not before, the way V60 named Zoho, and on 20.10.2026 he approved the
words (PDL, the entry beginning "Red o Cloudflare-u u politici privatnosti postaje"). The row is
changed by a migration, and a migration publishes on the next deploy, so it is NOT merged ahead of
time: as with V60, which says it "does not publish a processor ahead of its use", the order of
merging is the whole mechanism. It is merged and deployed in step 7, once step 6 has put the first
copy under `daily/`.

**The first real run, and what it measures that nothing here can.** Run from `/opt/btl/deploy`:

```bash
sh backup.sh           # must end with DONE: daily/btl-<time>.gpg
sh backup.sh --prove   # must end with PROVEN, and a proofs/ object appears in the bucket
```

These were measured locally, against a stand-in of R2 on a loopback and real gpg, tar and
PostgreSQL 18 (`BackupCopyTest`, `BackupTransferTest`), and three things could not be:

- **that R2 accepts the signature** curl makes (`--aws-sigv4 "aws:amz:auto:s3"`, with the body's
  sha256 signed). A refusal reads `the bucket refused` and R2's own error after it;
- **that R2's ETag for one PUT is the MD5 of the body**, which the script compares after every
  send and every fetch. If R2 answers anything else, every run fails at that line, loudly;
- **how big and how long a real copy is.** The run prints the dump's size and the copy's; the
  proof restores the whole database into memory, so it is the run to watch with `free -h`.

### Restoring production from a copy

**Run by hand, in this order, and the order is the protection.** The backend deletes every hour
each photograph no `photo` row names that is older than ten minutes, so the photographs go back
AFTER the database and with the backend stopped, and `restore.sh` gives each one the time of the
restore (`tar -m`), so that even a restore done out of order hands the sweep nothing that looks
old.

```bash
cd /opt/btl/deploy
docker compose -f compose.prod.yml stop backend
# empty the production database: the copy brings its own schema and migration history
docker compose -f compose.prod.yml exec -T postgres sh -c \
  'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
sh restore.sh                           # the newest copy under daily/
# or: sh restore.sh monthly/btl-2026-11.gpg
docker compose -f compose.prod.yml up -d backend
```

`restore.sh` refuses while the backend runs, refuses a database that holds anything, opens and
checks the copy before it writes anything, restores the database in one transaction, then the
photographs, and says when to start the backend. It reads the same settings the backup does, so
after a lost host it needs the stack raised (see "Deploying a new version") and `.env` refilled
first - the passphrase from the password manager. On start the backend applies whatever migrations
are newer than the copy.

### Bringing a deleted event back by hand from a copy

The event goes back under the key it had, with its races and announcements, in one transaction. Two things
to do with it (review of PR 1046):

- **If the transaction fails, run it again.** A member who was going to the event may be being deleted at
  that moment, and the two can then stand each behind the other; one of them is undone whole.
- **Before the commit, move the number of a change to now:**
  `update btl_event set changed_at = clock_timestamp() where id = <key>;`. Without it an event with no race,
  a training or a gathering, carries a lower number than its cancellation did, and a phone may leave it
  crossed out.

## The contract with the edge proxy

Three things must stay true. Two of them break loudly, with a 502. **The first
one can break silently and cost data**, so read it as the expensive one:

1. **The Compose network must be named `deploy_default`.** Compose derives it
   from the project name, which defaults to the directory holding the compose
   file (`deploy`). It changes if anyone renames that directory, adds a
   top-level `name:` to the compose file, or deploys with `-p` /
   `--project-name` / `--project-directory` / `COMPOSE_PROJECT_NAME`.
   `compose.qa.yml` pins its project name with a top-level `name: qa` for exactly
   the opposite reason; **`compose.prod.yml` must never grow one.**

   **What actually happens when it changes is worse than a 502.** The project
   name also names the VOLUME. `docker compose -f compose.prod.yml -p btl up -d`
   is a natural thing to type while chasing a 502, and it starts a stack on
   `btl_postgres-data`: a brand new, empty database. Flyway builds the schema,
   the portal looks healthy, members register into it, and the real data sits in
   an orphaned volume that `docker volume prune` will eventually take. Measured:
   `-p prod` gives `prod_postgres-data` and `prod_default`; the default gives
   `deploy_postgres-data` and `deploy_default`. **If the site is 502, fix the
   routing; never reach for `-p`.**
2. **The service must stay reachable as `frontend` on port 80**, because that
   is the upstream the edge proxy dials.
3. **The backend service must stay named `backend` and stay on port 8080**,
   because `frontend/nginx.conf` proxies `/api/` to `http://backend:8080` and
   resolves that name through Docker DNS at request time. Renaming the service is
   a 502 that nothing in this file reports. That contract is with nginx rather
   than with the edge, but it breaks the same way.

**And the edge must never dial `backend` or `postgres` by bare name.** The edge
container sits on `deploy_default` *and* on `qa_default`, and both projects now
carry services under those two names, so Docker DNS would answer with whichever
it likes.

**`frontend` is not distinct either, and that is measured rather than assumed.**
Both projects name the service `frontend`; QA additionally answers to
`qa-frontend`, but a declared alias does not replace the service name. A
container attached to both networks resolves `frontend` to exactly one address
and gives no hint which, and which one wins is decided by the NETWORK NAME
rather than by anything in this repository: `deploy_default` sorts before
`qa_default`, so production wins today by the letter `d`. Add a third project
whose network sorts earlier and it takes the name.

So the edge dials `qa-frontend` for QA, and for production it relies on that
sort order. Point 1 above is therefore not only about a 502: rename the
production project and the edge may quietly serve the QA bundle, which is built
with `VITE_DEV_TOOLS: "1"` and carries the role switch and the date switch.

Verify after a deploy:

```bash
docker inspect -f '{{json .NetworkSettings.Networks}}' deploy-frontend-1
curl -sI https://balkanskatrkackaliga.net | head -1
```

## What the edge proxy holds (copy for disaster recovery)

`/opt/edge` is not in this repository. If the host is ever rebuilt, recreate it
before this stack is publicly reachable. As of July 2026 its BTL parts are:

`/opt/edge/compose.yml` (project name `edge`) runs `caddy:2-alpine` as
`edge-caddy`, publishes `80:80` and `443:443`, mounts `./Caddyfile`, `./sites`
and `/srv` read-only plus its own `caddy-data` / `caddy-config` volumes, and
joins two networks: its own default and `deploy_default` (declared external).

`/opt/edge/Caddyfile` is a one-liner that imports every site file:
`import /etc/caddy/sites/*.caddy`.

`/opt/edge/sites/btl.caddy` holds the BTL vhost, the www redirect and the
security headers:

```caddy
www.balkanskatrkackaliga.net {
	redir https://balkanskatrkackaliga.net{uri} permanent
}

balkanskatrkackaliga.net {
	reverse_proxy frontend:80
	header {
		Strict-Transport-Security "max-age=31536000; includeSubDomains"
		X-Content-Type-Options "nosniff"
		X-Frame-Options "DENY"
		Referrer-Policy "strict-origin-when-cross-origin"
	}
}
```

Certificates are issued and renewed automatically by the edge proxy, so
nothing here needs a certificate mount.

## QA environment

`qa.balkanskatrkackaliga.net` runs everything being prepared before it goes to
production. It is a **second working copy**, `/opt/btl-qa`, with its own Compose
project, so pulling on QA never moves production.

QA runs the same three services as production, `frontend`, `backend` and
`postgres`. It had them first: production was deliberately left on `frontend`
alone until QA had run this arrangement, and it grew the other two once QA had.

```
internet ──▶ edge-caddy ──▶ qa-frontend  (nginx, this repo)
                                 │  /api/ ──▶ backend:8080
                                 ▼
                            qa-backend   (Spring Boot, Flyway on startup,
                                          volume qa_photos)
                                 │  jdbc ──▶ postgres:5432
                                 ▼
                            qa-postgres  (postgres:18, volume qa_postgres-data)
```

Only `frontend` publishes a host port, and only on loopback. The backend and
the database are reachable **inside the `qa_default` network and nowhere else**,
which is also how the frontend reaches them, so the edge proxy needs no change
for either of them.

### The calendar on a member's Google account

A member permits it once, and the backend makes one calendar on his account and writes into it. It asks
for `https://www.googleapis.com/auth/calendar.app.created` and nothing else, which reaches only the
calendar the portal made. The client in the Google Cloud console has to list the address each stack is
returned to, letter for letter: the address of the stack (`BTL_PORTAL_ADDRESS`) followed by
`/api/google-calendar/return`. The backend itself speaks to `oauth2.googleapis.com` and
`www.googleapis.com`, so those two have to be reachable from it.

**The key is written once and not changed**, and it is kept where the other secrets of the stack are.
With another key, or with none, no permission given before opens: each of those calendars stops being
written and its member is asked to connect again. If the key and a copy of the database leak together,
write a new client secret in the console first, which is what makes every permission worthless to
whoever holds it.

What waits to be done stands in the database, so a restart loses nothing: every two minutes the backend
compares what is to stand in each calendar with what it sent, and sends the difference.

### A copy of the production database on QA

The addresses of members' mail are replaced in such a copy, and **in the same step the calendars are
taken out of it**:

```sql
delete from calendar_address;
truncate google_calendar_start, google_calendar, google_calendar_entry, google_calendar_leaving;
```

A calendar is looked up by the hash of its address alone, so another `QA_CALENDAR_SECRET` does not
keep a production address from opening on QA. A member who replaced an address that leaked would
still have it open there, on the races of the day of the copy.

The second line keeps QA from writing into the calendars on members' own Google accounts. It is a
`truncate` and not a `delete` on purpose: a deleted row is written down as a calendar that has to be
deleted from Google.

### Secrets

The database name, role and password come from `/opt/btl-qa/deploy/.env`, which
is gitignored and never committed. Compose reads the `.env` of the directory the
deploy command runs from, and that is `deploy/`. Copy the fourteen `QA_*` lines (three `QA_POSTGRES_*` and four `QA_MAIL_*`) out
of `.env.example` in the repository root and set a real password; the other seven are
`QA_TRANSLATOR_KEY` and `QA_TRANSLATOR_REGION`, the Azure Translator pair, which may stay
empty (QA then shows every text as it was written), `QA_CALENDAR_SECRET`, a value of QA's own
as long as production's (without it no calendar address can be made on QA), and
`QA_GOOGLE_CLIENT_ID`, `QA_GOOGLE_CLIENT_SECRET` and `QA_GOOGLE_TOKEN_KEY`, the last again a value of
QA's own (without any one of them the calendar on a Google account is not offered), and
`QA_VISITS_COUNTING`, where `true` counts visits, `false` or leaving it out does not and any other word stops the backend:

```bash
cd /opt/btl-qa/deploy
# umask first, so the file is never world readable, not even for a moment
(umask 077; cp ../.env.example .env)   # then edit: keep the QA_* lines, set the password; leave BTL_SUPERADMIN_EMAIL empty for now, see below
```

**ON QA THIS ORDER DOES NOT PROTECT YOU, and the decision says so.** PDL P21 records the
cost the owner accepted: the measure "leans on discipline at every new stack and does NOT
protect QA, where the database is wiped". Refreshing QA drops `qa_postgres-data` and replays
Flyway (see below) WITHOUT touching `.env`, so the moment the database is empty the setting
already names an address that no account holds - which is the open window itself. Doing the
order here also means pasting `QA_MAIL_USERNAME` and `QA_MAIL_PASSWORD` before anybody
registers - **Both or neither**, the same as production, and before rather than after:
`RegistrationApi.send` swallows a relay failure into a 204 and a log line, so a blank key
leaves the confirmation mail unsent, the address unconfirmed, and the stored token holding
only a hash nothing can recover a link from. So: raise QA with the setting blank AND the
mail key already pasted, register, confirm, and only then put the address back; the refresh
procedure below does not do any of that on its own.


The names are `QA_POSTGRES_DB`, `QA_POSTGRES_USER` and `QA_POSTGRES_PASSWORD`,
deliberately different from the `POSTGRES_*` names the root `docker-compose.yml`
uses, so that QA and production cannot end up on the same database, role or
password by someone copying one env file over the other on this shared host.
`QA_POSTGRES_PASSWORD` has no default: with it unset, Compose refuses to do
anything and names the variable, rather than starting a database without one.

**Four more names this stack reads, and they were missing from this paragraph until
20.09.2026:** `QA_MAIL_HOST`, `QA_MAIL_PORT`, `QA_MAIL_USERNAME` and `QA_MAIL_PASSWORD`.
They behave like their `PROD_MAIL_*` counterparts - empty by default on purpose, so a
stack raised without them comes up and simply sends nothing. They were not listed here
while Compose asked for them, which is the same quiet gap `BTL_SUPERADMIN_EMAIL` fell
into; the case `everySettingEveryStackAsksForIsNamedInTheRunbookThatTellsTheOwnerWhatToKeep`
now fails the build for any name a stack reads and this file does not mention.

### Deploying

```bash
cd /opt/btl-qa && git checkout main && git pull
cd deploy
docker compose -f compose.qa.yml build backend
docker compose -f compose.qa.yml up -d --build frontend backend
```

The build is split in two on purpose. `up --build` builds services in parallel,
and the Maven build and the npm build together peak at more memory than this
3.7 GB host has to spare next to the running site. Building the backend first
makes the two peaks consecutive; the second command then finds the backend image
already built and only builds the frontend.

`postgres` is not named in either command because `backend` depends on it and
Compose starts it first, waiting for its healthcheck before the backend is even
created.

Deploying only the frontend, the way it worked before there was a backend, still
works and still touches nothing else:

```bash
docker compose -f compose.qa.yml up -d --build frontend
```

### After every deploy: two checks, in this order

```bash
sh proveri-qa.sh
sh dim-qa.sh
```

Both run on the host from `/opt/btl-qa/deploy`, read the checkout they run in
for what the answer should be, and carry no password (ADL A39).

- **`proveri-qa.sh` asks the database**: every migration `main` carries is
  applied, the schema is what the migrations describe line for line, and the
  backend's health names PostgreSQL.
- **`dim-qa.sh` asks the page, the way a visitor does**: `/`, `/en` and a
  profile answer with the portal's page; `/api/competitors` is not a 502 (a
  backend that did not come up under a static page that did, which is how the
  V35 deploy of 27.09.2026 looked); every route anybody may read
  (`READ_BY_ANYBODY` in `ApiSecurity.java`) answers 200 JSON; the pieces under
  `/assets/` carry a digest, a year of cache and `immutable` while the page
  carries none; and the content security policy is the one in
  `frontend/nginx.conf`, on the page, on the pieces and on a missing piece.
  Only GET, about twenty requests, nothing from a body printed. It asks
  `127.0.0.1:8081`, the loopback port of `qa-frontend`, so it never meets the
  edge's basic auth; what the edge adds is therefore not measured here.

Exit 0 is a pass and 1 is a failure that names what and where. `dim-qa.sh`
also exits **2, NIJE MERENO**, when it could reach no verdict: nothing answered,
the answer was the edge's `401 Basic` (the wrong target), `curl` is missing, or
the checkout could not say what the answer should be. That is never a pass.

### Checking that the backend really sees the database

```bash
docker compose -f compose.qa.yml ps
docker exec qa-backend curl -fsS http://127.0.0.1:8080/actuator/health
```

`ps` must show `qa-backend` as `Up (healthy)`, which is the same question asked
by the container healthcheck rather than a second opinion: it curls
`/actuator/health`, whose aggregate status includes Spring's DataSource
indicator, so it goes red when the database is unreachable and not only when the
process has died. Reaching for the health endpoint by hand adds the detail, and
the part that answers this heading is the `db` component:

```json
{"components":{"db":{"details":{"database":"PostgreSQL",
 "validationQuery":"isValid()"},"status":"UP"}, ...},"status":"UP"}
```

Details are shown because `compose.qa.yml` sets
`MANAGEMENT_ENDPOINT_HEALTH_SHOW_DETAILS=always`. That is a QA-only line: the
endpoint is not routed from the edge and the whole site is behind basic auth,
but `compose.prod.yml` must not copy it. `/actuator/health` is the only thing on
the backend that answers without credentials; every other path under `/actuator`
returns 401, because Spring Security is on the classpath and only the health
endpoint is exempt by default.

When the database is genuinely gone, the failure reads as
`Health check exceeded timeout (5s)` rather than as a body saying `db: DOWN`.
That is the connection pool waiting out its own 30 second timeout, which is
longer than the healthcheck's patience. The container still goes `unhealthy`,
which is the point, and it returns to `healthy` on its own once the database is
back, with no restart. Measured both ways.

To see the same thing from the database side, which also shows that Flyway ran:

```bash
docker exec qa-postgres psql -U btl_qa -d btl_qa -c '\dt'
```

It must list **every table the migrations create**, plus Flyway's own
`flyway_schema_history`. The number is not written here on purpose: `main` carried four migrations
when this was first written and has carried many more since, and a number in a runbook is wrong
the first time somebody adds one. What the backend log says is `Migrating schema "public" to version
"1"` and so on up to the highest `V` file in
`backend/src/main/resources/db/migration`, which is where to look for the number rather than here.

**An empty schema is a fault, not a resting state.** It means Flyway found
nothing on the classpath, and the migrations that `main` carries were not
packaged into the jar. Read the log before anything else; a backend that came
up against an empty schema will still answer `/actuator/health` with `UP`,
because the database is reachable and that is all that indicator asks.

Flyway runs at backend startup, so a migration merged to `main` is applied by
the next `up -d --build backend`, with no separate step.

### What QA costs in memory

The host has 3.7 GB in total and already carries the edge proxy, the production
frontend and the QA frontend. Both new services therefore carry an explicit
`mem_limit`, so a runaway JVM cannot take the public site down with it. The JVM
reads that limit, not the host's total, and sizes its heap from it.

Whether the host has any swap has not been checked; `free -h` on `btl-prod`
answers it. Hetzner cloud images generally ship without, and if that holds here
then the build peak below is a hard ceiling rather than a slow patch.

| | limit | measured at rest |
|---|---|---|
| `qa-postgres` | 512 MB | 88 MB |
| `qa-backend` | 640 MB (352 MB max heap) | 264 MB |

Measured on an idle stack with an empty schema, so the database figure will grow
with the data; the limit is what it may not pass. Together the two sit around
350 MB at rest and cannot exceed 1152 MB, against roughly 450 MB for the OS and
Docker and some 55 MB for the edge proxy and the two nginx containers. The
running stack is comfortable; the tight moment is the build, which is why the
deploy above builds the backend on its own.

Four things hold it together, and all four are easy to break:

1. The edge proxy dials `qa-frontend:80`. That name is both the container name
   and a network alias in `compose.qa.yml`; production answers to `frontend` on
   its own network, and the two must not collide.
2. The edge container is attached to the `qa_default` network as well as
   `deploy_default`. It is declared in `/opt/edge/compose.yml`; attaching a
   running container with `docker network connect` avoids restarting the edge
   and taking production down for a few seconds.
3. QA is behind basic auth, is never cached and is never indexed. Those live in
   `/opt/edge/sites/qa.caddy`.
4. The backend service must stay named `backend` and stay on port 8080, because
   `frontend/nginx.conf` proxies `/api/` to `http://backend:8080` and resolves
   that name through Docker DNS at request time. Renaming the service is a 502
   that nothing in this file reports. Note that because the edge container sits
   on `qa_default` as well as on `deploy_default`, and **both** projects now
   carry a `backend` and a `postgres`, neither may be dialled by bare name from
   the edge, or Docker DNS will answer with whichever it likes.

### Reviewing QA when TLS is broken on the reviewer's machine

Antivirus software and corporate proxies that inspect HTTPS replace the
certificate with one signed by their own authority. When that authority is not
trusted, every site fails with `ERR_CERT_AUTHORITY_INVALID`, including this
one, and no server-side change can repair it. HSTS with `includeSubDomains`
from the apex also means the browser will not offer a way through.

The way around it is a tunnel, which carries no TLS at all:

```bash
ssh -N -L 8080:127.0.0.1:8081 btl-prod
```

Then open `http://localhost:8080`. The QA container binds `127.0.0.1:8081` on
the host for exactly this; loopback only, so nothing outside the host can reach
it. There is no basic auth on this path, because the authentication is the SSH
key.

The same hard rules apply as in production: never bind ports 80 or 443, and
never run `docker compose down`, because it deletes the network the edge proxy
is attached to.

## Changing a written page from the server

The rulebook, the terms, the privacy policy and the president's word are edited on the screen „Strane”, and the
owner keeps changing them through the coordinator as well (owner, 23.12.2026). `pages.sh` is that road: one
container that lives as long as one command, from the image of the backend, with no port, no route and no key of its
own. It calls the same code the screen calls, so the draft, the checks, the refusals and the history are the same.

```bash
sh pages.sh prod open pravilnik > form.json                          # what a draft would begin as
sh pages.sh prod save pravilnik < form.json                          # keeps it; publishes nothing
sh pages.sh prod review pravilnik <revision> 2027-01-01 < beside.json   # old beside new, and the code of this review
sh pages.sh prod publish pravilnik <revision> 2027-01-01 <code> < beside.json
```

- **The owner sees the review before anything is published.** The code is made of what the review showed: another
  draft, another version under it, another day, another note or another mark needs another review. It is not a secret.
- `beside.json` is `{"note": "...", "material": false}`, the same file for `review` and `publish`. The rulebook during
  its season asks for the reason in `note`.
- **A draft that stands is not taken over unsaid.** `open` then answers `thereIsADraft` with whose it is and since when
  (in `form.json`, where the output was sent), and `open <page> take-over` is what takes it. Whose draft was written
  over stays in the review as `found`.
- **The same holds for `save`, `restore` and `throw-away` over a draft that was not entered through this command.** They
  answer `thereIsADraft` and do nothing until `take-over` is their last word (`save <page> take-over`), so a form taken
  with `open <page> take-over` is saved that way. A draft that is thrown away is gone, with whose it was.
- **After an interruption (a lost `ssh`, a closed window) ask `versions` first.** The command goes on by itself in its
  container and may have published. A `publish` that is repeated answers `itIsAlreadyPublished` with the number
  and with how that version stands: `past` says that another one has been published since.
- In the draft `englishRead` is `"no"` for every box. It becomes `"said"` only for a box whose English somebody read
  beside its Serbian; a page with an unread box is not published.
- The history says the name of the superadmin `BTL_SUPERADMIN_EMAIL` names, followed by „, preko koordinatora”.
- The files are read and written where the command is typed. From another machine they go through `ssh` as they are
  (`ssh ... 'sh .../pages.sh ...' < draft.json`), from a shell that passes bytes: Windows PowerShell 5.1 turns every
  letter with a mark into a question mark on the way.
- It takes about eight seconds and up to 640 MB for as long as it runs (measured 26.12.2026 over the rulebook: 183 MB),
  so not during a build. It never migrates: with a schema that is behind or ahead of the image it stops.
- `docker compose run` takes the image as it was last built. After a build that was not raised yet, raise it first.

## Known gaps

- **The production backup is running.**
  `backup.sh` and its timers are installed on the host (see "The nightly copy and the
  monthly proof"). Measured on the host on 06.11.2026, by reading only: the nightly timer
  last ran at 03:00 UTC that day and runs again at 03:00 UTC, its last pass ended with the
  copy decrypting, the dump being the one its manifest names, the copy arriving whole and
  `DONE`, and the monthly proof timer last ran on 02.11.2026 and next runs on 02.12.2026 at
  04:00 UTC, its last pass ending with the day's copy restoring and being kept as the
  month's. The times in the unit files are Belgrade time (04:00 and 05:00 on the 2nd), so
  in summer they fall an hour earlier in UTC.
  QA is different and stays different: it holds nothing that needs restoring, so
  `qa_postgres-data` and `qa_photos` are backed up by nothing on purpose and are rebuilt by
  dropping them and letting Flyway run again. Pictures left in `qa_photos` then name no row,
  and the backend deletes such files once an hour when they are older than ten minutes.
- **The R2 key on the host can delete the copies it wrote.** An R2 token with object write
  can also delete, so someone who takes the host can take the copies with it, and the
  script deleting nothing does not change that. R2 can lock a bucket's objects against
  deletion for a time (bucket lock rules, in the same panel as the lifecycle rules); whether to
  do that, and for how long, is the owner's to decide, and nothing here assumes it.
- **`compose.prod.yml` is measured, and it took a hole to get there.** `PostmanTest`
  read `compose.qa.yml` BY NAME, so when this directory grew a second stack the new
  one was covered by nothing: measured, deleting
  `SPRING_MAIL_PROPERTIES_MAIL_SMTP_STARTTLS_REQUIRED` from `compose.prod.yml` left
  the whole backend suite green. It now reads every `deploy/compose*.yml` off the
  directory, with a floor that there are at least two of them, so the next stack is
  covered the day it is added rather than the day somebody remembers. Measured after
  the change: deleting that line from either stack turns the suite red and the message
  names the file.
- **`proveri-qa.sh` has no production counterpart.** It asks the running QA stack
  what it is really serving, and compares the live schema against a reference
  database it builds from the migrations. Production is where a schema that has
  drifted actually costs data, so it needs the same check more than QA does, not
  less. It is not a copy of that script: a second copy would drift from the first,
  and the honest form is one script that takes the stack as a parameter, measured
  on the host rather than here. The reference database it builds is a throwaway
  `postgres:18` container, which on this 3.7 GB host next to the live site is a
  decision of its own.
- ~~Security headers are set only at the edge.~~ Since 21.11.2026 one of them is
  not: `Content-Security-Policy` is set by `frontend/nginx.conf`, on every answer,
  because there it is in the repository, under a test
  (`TheProxyInFrontOfThePortalTest` runs the file in a real nginx and
  `contentSecurityPolicy.test.ts` holds the digest of the inline theme script to
  `index.html`) and moves in the same commit as the script it names. The edge was
  not touched for it. The other four (HSTS, `X-Content-Type-Options`,
  `X-Frame-Options`, `Referrer-Policy`) are still set only at the edge; setting the
  non-TLS ones in `frontend/nginx.conf` as well would keep them if the edge config
  is ever rewritten.
- **Who is asking is worked out in `frontend/nginx.conf`, not at the edge.** The
  edge proxy has no `trusted_proxies` (read 21.11.2026), so the address it hands on
  is the Cloudflare machine that called it. nginx believes `CF-Connecting-IP` only
  when that address is one of Cloudflare's published ranges, listed in the file
  by hand: when Cloudflare adds a range, its visitors are counted as Cloudflare
  until the list is brought up to date. Every rate limit in nginx is keyed on the
  result, and the backend is handed it as `X-Btl-Client-Address`.
