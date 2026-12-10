#!/bin/sh
# What QA SERVES, asked of the running frontend the way a visitor asks it, and nothing else.
#
# Written 10.12.2026 as phase 4 of the end-to-end plan (`btl-produkt/predlozi/e2e/predlog.html`,
# „Faza 4”), beside proveri-qa.sh and for the same decision (ADL A39: quality is checked after a merge
# and not only before one). proveri-qa.sh asks the DATABASE what it carries; this asks the PAGE.
#
# Run it on the server, from /opt/btl-qa/deploy, after every deploy and after proveri-qa.sh:
#
#   sh proveri-qa.sh
#   sh dim-qa.sh
#
# WHAT IT CATCHES THAT NOTHING ELSE DID: a backend that did not come up underneath a static page that
# did. That is the shape of the deploy of 27.09.2026 (V35): Flyway failed, the backend restarted in a
# loop, /api/competitors answered 502, and the front page still answered 200, so the portal LOOKED
# alive while nothing on it worked.
#
# THREE ANSWERS, and the third is the one that keeps this honest:
#
#   0  SVE PROVERE PROSLE   every check below was asked and every answer was right
#   1  PALO                 an answer came and it was wrong; the line says which and where
#   2  NIJE MERENO          no verdict could be reached: nothing answered at the address, the request
#                           went through the edge and met its basic auth (the wrong target), curl is
#                           missing, or the checkout could not say what the answer should be.
#                           Never read as a pass and never as a failure of the portal.
#
# A run that stops anywhere else (a command this script did not expect to fail) is reported as
# NIJE MERENO too, by the trap below, so an accident can never pass for a verdict.
#
# IT ONLY READS. Every request is a GET, with no cookie, no password and no token, because QA holds
# the data production was opened from on 21.10.2026 and has been frozen since (ADL: „QA je od
# prelivanja zamrznut”), and it sends mail through the real relay (compose.qa.yml). Measured on the
# end-to-end stack before this was first run on QA: every line the run left in the nginx access log
# was a GET, and the sum of inserted, updated and deleted rows in `pg_stat_user_tables` was the same
# before and after it. Nothing from a body is printed, only statuses, header names and paths.
#
# WHY 127.0.0.1:8081 AND NOT THE PUBLIC ADDRESS. The public address is behind the edge proxy's basic
# auth (ADL A3), and asking through it would need the password, which this script must never carry.
# qa-frontend is also bound to the host's loopback (compose.qa.yml, the port kept for an SSH tunnel),
# and from the host that needs nothing. The price is written down rather than hidden: what the edge
# adds or takes away (its own headers, its cache rules, TLS) is NOT measured here.
#
# AND NOT THROUGH `docker exec qa-backend`, as proveri-qa.sh section 2 does, on purpose: in the V35
# kind of failure the backend container is the thing that is restarting, so an exec into it would be
# NIJE MERENO, where the visitor's road through nginx gives the 502 that is the finding.
#
# WHAT THE ANSWERS MUST BE is read off the CHECKOUT this runs inside, as proveri-qa.sh reads its
# migrations: the routes anybody may read off ApiSecurity.java, the content security policy off
# frontend/nginx.conf. The checkout is the one QA was built from, which is the deploy's own order
# (pull, then build). Two settings point elsewhere, for measuring this script itself:
#
#   DIM_ADRESA    the frontend to ask       (default http://127.0.0.1:8081)
#   DIM_CHECKOUT  the root of the checkout  (default .., this script lives in deploy/)

set -eu

ADRESA=${DIM_ADRESA:-http://127.0.0.1:8081}
CHECKOUT=${DIM_CHECKOUT:-..}
API_SECURITY=$CHECKOUT/backend/src/main/java/com/btl/portal/web/ApiSecurity.java
NGINX_CONF=$CHECKOUT/frontend/nginx.conf

# The verdict is written by the three ways out below and by nothing else; the trap reads it.
presuda=

say() { printf '%s\n' "$*"; }
fail() { presuda=1; printf 'PALO: %s\n' "$*" >&2; exit 1; }
nije() { presuda=2; printf 'NIJE MERENO: %s\n' "$*" >&2; exit 2; }

# THE TRAP COMES FIRST, before anything that can fail (review of PR 912, low). Set after `mktemp`, a folder
# that could not be made stopped the run with mktemp's own 1, which reads as PALO. So the folder is made
# after the trap, and the trap removes it only if it was made.
rad=
kraj() {
  izlaz=$?
  rm -rf "${rad:-}"
  if [ -z "$presuda" ]; then
    printf 'NIJE MERENO: skripta je stala bez presude, izlaz %s\n' "$izlaz" >&2
    exit 2
  fi
}
trap kraj EXIT
rad=$(mktemp -d)

command -v curl > /dev/null 2>&1 || nije 'na ovoj masini nema curl-a'

# ONE GET. The status goes into $status, the headers into $rad/zag with their carriage returns taken
# out, the body into $rad/telo. The first request decides whether anything answers at all: if it does
# not, nothing was measured. A later request that gets no answer is a failure, because the same
# frontend did answer a moment ago and the visitor would be left waiting just the same.
odgovorio=
dohvati() {
  if ! status=$(curl -sS --compressed --max-time 20 -o "$rad/telo" -D "$rad/zag-sirovo" \
    -w '%{http_code}' "$ADRESA$1" 2> "$rad/greska"); then
    [ -n "$odgovorio" ] || nije "na $ADRESA niko ne odgovara ($(head -n 1 "$rad/greska"))"
    fail "$1 nije odgovorio za 20 sekundi, a ista adresa je malopre odgovarala ($(head -n 1 "$rad/greska"))"
  fi
  odgovorio=1
  tr -d '\r' < "$rad/zag-sirovo" > "$rad/zag"
  if [ "$status" = 401 ] && zaglavlje www-authenticate | grep -qi '^basic'; then
    nije "$1 je trazio lozinku ivice (401 Basic), dakle pitana je ivica a ne qa-frontend"
  fi
}

# Every value of one header, one per line, the name matched in any case: of the last answer, or of the
# answer whose headers were kept in the file named second.
zaglavlje() {
  awk -v ime="$1" 'index(tolower($0), ime ":") == 1 { sub(/^[^:]*:[ \t]*/, ""); print }' "${2:-$rad/zag}"
}

# The policy the checkout declares, and exactly one of it.
[ -f "$NGINX_CONF" ] || nije "nema $NGINX_CONF, pa se ne zna koja politika sadrzaja treba da stoji"
# Carriage returns out first, so a checkout made on Windows reads the same as the one on the server.
tr -d '\r' < "$NGINX_CONF" | sed -n '/map \$host \$btl_content_security_policy {/,/}/p' \
  | sed -n 's/^[ \t]*default "\(.*\)";[ \t]*$/\1/p' > "$rad/politika"
[ "$(wc -l < "$rad/politika")" -eq 1 ] \
  || nije "iz $NGINX_CONF se ne izvlaci tacno jedna politika sadrzaja nego $(wc -l < "$rad/politika")"
politika=$(cat "$rad/politika")

# The routes anybody may read, off the list the backend itself opens, and only that list: the second
# list beside it (READ_BY_ANYBODY_UNDER_A_NAME) names paths with a variable in them, which are not
# addresses anybody can ask as written.
[ -f "$API_SECURITY" ] || nije "nema $API_SECURITY, pa se ne zna koje rute su javne"
# THE WHOLE LIST OR NOTHING: comments go first (one of them may carry a ");"), then every member
# between "List.of(" and ");" must be a string written in place. A member written any other way (a
# constant, a call) is a route this script cannot name, so the list is NOT MEASURED rather than read
# short, which would let a route that answers 502 pass unasked.
tr -d '\r' < "$API_SECURITY" | awk '
  { line = $0; out = ""
    while (length(line) > 0) {
      if (inside) { i = index(line, "*/"); if (i == 0) line = ""; else { line = substr(line, i + 2); inside = 0 } }
      else {
        i = index(line, "/*"); j = index(line, "//")
        if (i > 0 && (j == 0 || i < j)) { out = out substr(line, 1, i - 1); line = substr(line, i + 2); inside = 1 }
        else if (j > 0) { out = out substr(line, 1, j - 1); line = "" }
        else { out = out line; line = "" }
      }
    }
    gsub(/\t/, " ", out); printf "%s ", out }' \
  | sed -n 's/.*List<String> READ_BY_ANYBODY *= *List\.of(\([^;]*\));.*/\1/p' | tr ',' '\n' \
  | sed 's/^[ \t]*//; s/[ \t]*$//' | awk 'NF' > "$rad/clanovi" || true
[ -s "$rad/clanovi" ] || nije "iz $API_SECURITY se ne izvlaci lista READ_BY_ANYBODY"
if grep -qvx '"/api/[^"]*"' "$rad/clanovi"; then
  nije "lista READ_BY_ANYBODY u $API_SECURITY nosi clan koji nije ruta napisana na licu mesta: $(grep -vx '"/api/[^"]*"' "$rad/clanovi" | head -1)"
fi
tr -d '"' < "$rad/clanovi" > "$rad/rute"
[ -s "$rad/rute" ] || nije "iz $API_SECURITY se ne izvlaci nijedna javna ruta"
grep -qx '/api/competitors' "$rad/rute" \
  || nije "medju javnim rutama iz $API_SECURITY nema /api/competitors, dakle izvlacenje ne cita pravu listu"

# The policy an answer carries must be the declared one, as the one and only such header.
ista_politika() {
  zaglavlje content-security-policy "$2" > "$rad/csp"
  [ "$(wc -l < "$rad/csp")" -eq 1 ] \
    || fail "$1 nosi $(wc -l < "$rad/csp") zaglavlja Content-Security-Policy umesto jednog"
  [ "$(cat "$rad/csp")" = "$politika" ] \
    || fail "$1 nosi politiku sadrzaja koja nije ona iz frontend/nginx.conf: $(cat "$rad/csp")"
}

# Every value of max-age an answer carries, one per line, from its Cache-Control headers.
starost() {
  zaglavlje cache-control "$1" | grep -oiE 'max-age=[0-9]+' | cut -d= -f2 || true
}

say "--- 1. javne adrese odgovaraju stranom portala ($ADRESA) ---"
# The three roads nginx.conf has to the page: the fallback (/ through /index.html), every address
# under /en, and the profile of a member, which asks the backend for its preview while the page goes
# out. A number nobody holds, so the backend's answer is the 404 that nginx turns into the front
# page's own block. The headers of each are kept for checks 6 and 7.
: > "$rad/strane"
modul=
n=0
for put in / /en /sr/takmicar/999999; do
  dohvati "$put"
  [ "$status" = 200 ] || fail "$put vraca $status umesto 200"
  zaglavlje content-type | grep -qi '^text/html' || fail "$put nije text/html nego $(zaglavlje content-type)"
  grep -q 'id="root"' "$rad/telo" || fail "$put ne nosi id=\"root\", dakle nije strana portala"
  ovaj=$(grep -o '<script[^>]*type="module"[^>]*>' "$rad/telo" | sed -n 's/.*src="\([^"]*\)".*/\1/p' \
    | tr '\n' ' ' | sed 's/ *$//')
  [ -n "$ovaj" ] || fail "$put ne imenuje ulazni modul"
  [ -z "$modul" ] || [ "$ovaj" = "$modul" ] || fail "$put imenuje modul $ovaj, a naslovna $modul"
  modul=$ovaj
  n=$((n + 1))
  cp "$rad/zag" "$rad/strana-$n"
  printf '%s %s\n' "$rad/strana-$n" "$put" >> "$rad/strane"
  [ "$put" != / ] || cp "$rad/telo" "$rad/naslovna"
  say "$put: 200 text/html, modul $modul"
done

say ''
say '--- 2. bekend se digao ispod staticke strane ---'
dohvati /api/competitors
case $status in
  200) ;;
  502|503|504) fail "/api/competitors vraca $status: server se nije digao ispod staticke strane" ;;
  *) fail "/api/competitors vraca $status umesto 200" ;;
esac
zaglavlje content-type | grep -qi '^application/json' \
  || fail "/api/competitors nije application/json nego $(zaglavlje content-type)"
[ -s "$rad/telo" ] || fail '/api/competitors je odgovorio praznim telom'
say '/api/competitors: 200 application/json'

say ''
say "--- 3. svaka javna ruta iz ApiSecurity.java odgovara ($(wc -l < "$rad/rute") ruta) ---"
while read -r ruta; do
  # Asked above already, and the biggest answer there is.
  [ "$ruta" != /api/competitors ] || continue
  dohvati "$ruta"
  [ "$status" = 200 ] || fail "$ruta vraca $status umesto 200"
  zaglavlje content-type | grep -qi '^application/json' \
    || fail "$ruta nije application/json nego $(zaglavlje content-type)"
  say "$ruta: 200"
done < "$rad/rute"

say ''
say '--- 4. delovi koje naslovna imenuje nose hes i odgovaraju ---'
grep -oE '(src|href)="/assets/[^"]*"' "$rad/naslovna" | sed 's/^[a-z]*="\(.*\)"$/\1/' | sort -u \
  > "$rad/delovi" || true
[ -s "$rad/delovi" ] || fail 'naslovna ne imenuje nijedan deo pod /assets/'
grep -q '\.js$' "$rad/delovi" || fail 'naslovna ne imenuje nijedan .js deo pod /assets/'

# Vite writes the name, a dash, eight characters of digest and the extension. A name without the
# digest cannot be kept for a year, because the next deploy would serve different content under it.
: > "$rad/delovi-zag"
n=0
while read -r deo; do
  printf '%s\n' "$deo" | grep -qE '^/assets/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$' \
    || fail "$deo ne nosi hes u imenu"
  dohvati "$deo"
  [ "$status" = 200 ] || fail "$deo vraca $status umesto 200"
  tip=$(zaglavlje content-type)
  case $deo in
    *.js) printf '%s' "$tip" | grep -qiE '^(application|text)/javascript' || fail "$deo nije javascript nego $tip" ;;
    *.css) printf '%s' "$tip" | grep -qi '^text/css' || fail "$deo nije text/css nego $tip" ;;
  esac
  n=$((n + 1))
  cp "$rad/zag" "$rad/deo-$n"
  printf '%s %s\n' "$rad/deo-$n" "$deo" >> "$rad/delovi-zag"
  say "$deo: 200 $tip"
done < "$rad/delovi"

say ''
say '--- 5. svaki deo se pamti najmanje godinu dana i nikad se ne pita ponovo ---'
while read -r fajl deo; do
  najvise=0
  for broj in $(starost "$fajl"); do
    [ "$broj" -le "$najvise" ] || najvise=$broj
  done
  kes=$(zaglavlje cache-control "$fajl" | tr '\n' ' ' | sed 's/ *$//')
  [ "$najvise" -ge 31536000 ] || fail "$deo se pamti $najvise sekundi ($kes), a treba najmanje 31536000"
  printf '%s' "$kes" | grep -qi 'immutable' || fail "$deo ne nosi immutable ($kes)"
  say "$deo: $kes"
done < "$rad/delovi-zag"

say ''
say '--- 6. strana se ne pamti, ili bi deploy ostavio posetioce na prethodnoj verziji ---'
while read -r fajl put; do
  kes=$(zaglavlje cache-control "$fajl" | tr '\n' ' ' | sed 's/ *$//')
  if printf '%s' "$kes" | grep -qi 'immutable'; then
    fail "$put nosi immutable ($kes), a strana se ne sme pamtiti"
  fi
  for broj in $(starost "$fajl"); do
    [ "$broj" -eq 0 ] || fail "$put se sme pamtiti $broj sekundi ($kes), a strana se ne sme pamtiti"
  done
  [ -z "$(zaglavlje expires "$fajl")" ] \
    || fail "$put nosi Expires: $(zaglavlje expires "$fajl"), a strana se ne sme pamtiti"
  say "$put: bez dugog kesa"
done < "$rad/strane"

say ''
say '--- 7. politika sadrzaja na strani je ona iz frontend/nginx.conf ---'
while read -r fajl put; do
  ista_politika "$put" "$fajl"
  say "$put: politika sadrzaja na mestu"
done < "$rad/strane"

say ''
say '--- 8. ista politika na delovima pod /assets/ i na delu koji ne postoji ---'
# /assets/ sets a header of its own, so it inherits none of the server's and writes the policy again
# by name; this is where losing it shows. And the address a page left open from before a deploy asks
# for, with eight characters of digest that no build writes.
while read -r fajl deo; do
  ista_politika "$deo" "$fajl"
  say "$deo: politika sadrzaja na mestu"
done < "$rad/delovi-zag"
nepostojeci=/assets/dim-qa-zzzzzzzz.js
dohvati "$nepostojeci"
[ "$status" = 404 ] || fail "$nepostojeci vraca $status umesto 404"
ista_politika "$nepostojeci" "$rad/zag"
say "$nepostojeci: 404, politika sadrzaja na mestu"

say ''
presuda=0
say 'SVE PROVERE PROSLE'
