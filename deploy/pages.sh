#!/bin/sh
# THE WRITTEN PAGES (the rulebook, the terms, the privacy policy, the president's word) changed from the
# server on the owner's order, through the same checks the screen „Strane” goes through.
#
#   sh pages.sh prod standing                              how the pages stand
#   sh pages.sh prod versions <page>                       every version of one
#   sh pages.sh prod version <page> <number>               one version, whole
#   sh pages.sh prod open <page> [take-over] > draft.json  what a draft would begin as, to be filled in. Where a draft
#                                                          stands, it is named (whose, since when) and nothing more
#                                                          is done without "take-over"
#   sh pages.sh prod save <page> [take-over] < draft.json  keeps it as the draft; publishes nothing
#   sh pages.sh prod translate <page> <revision> <box>     proposes the English of one box; keeps nothing
#   sh pages.sh prod review <page> <revision> <day> < beside.json
#                                                          what changes, old beside new, with what will be kept beside
#                                                          it, {"note": "...", "material": false}, and the code
#   sh pages.sh prod publish <page> <revision> <day> <code> < beside.json
#                                                          publishes what was reviewed. AFTER AN INTERRUPTION ask
#                                                          "versions" first
#   sh pages.sh prod restore <page> <revision> <number> [take-over]
#                                                          begins the draft again from an earlier version
#   sh pages.sh prod throw-away <page> <revision> [take-over]
#                                                          deletes the draft, and nothing of it is left
#                                                          "save", "restore" and "throw-away" over a draft that was
#                                                          not entered here name it, as "open" does, and do nothing
#                                                          without "take-over"
#   sh pages.sh prod withdraw <page> <number>              withdraws a version whose day has not come
#
# "qa" in the place of "prod" for QA, from the QA checkout. The answer is JSON on standard output; a refusal is
# JSON too, with its reason, and the exit code is not 0; what the portal says beside it is on standard error. The day is written 2027-01-01.
#
# It is ONE CONTAINER THAT LIVES AS LONG AS ONE COMMAND, beside the running backend and from its image: no port, no
# route and no key. What it may do it does with the settings the stack already has. See PagesOnOrder.java for what it
# is and README.md, "Changing a written page from the server", for how it is used.
set -eu

case "${1:-}" in
  prod | qa) ;;
  *)
    echo '{"reason": "theFirstWordIsNotAStack"}'
    echo 'pages.sh: the first word is prod or qa' >&2
    exit 2
    ;;
esac

stack=$1
shift
cd "$(dirname "$0")"

# The answer is held until the container is gone: where it could not be started at all (a setting that is missing,
# Docker that is not running) nothing was printed by the portal, and this says so in its place.
answered=$(mktemp)
trap 'rm -f "$answered"' EXIT
# A lost connection, Ctrl-C or a kill ends the script through the line above too: the answer may hold a text nobody published.
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
code=0
docker compose -f "compose.$stack.yml" run --rm -T --no-deps --entrypoint java backend \
  -cp app.jar -Dloader.main=com.btl.portal.web.PagesOnOrder \
  org.springframework.boot.loader.launch.PropertiesLauncher "$@" > "$answered" || code=$?

if [ "$code" -ne 0 ] && [ ! -s "$answered" ]; then
  echo '{"reason": "theCommandDidNotRun"}'
else
  cat "$answered"
fi

exit "$code"
