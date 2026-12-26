#!/bin/sh
# THE WRITTEN PAGES (the rulebook, the terms, the privacy policy, the president's word) changed from the
# server on the owner's order, through the same checks the screen „Strane” goes through.
#
#   sh pages.sh prod standing                              how the pages stand
#   sh pages.sh prod versions <page>                       every version of one
#   sh pages.sh prod version <page> <number>               one version, whole
#   sh pages.sh prod open <page> > draft.json              the draft, or what one would begin as, to be filled in
#   sh pages.sh prod save <page> < draft.json              keeps it as the draft; publishes nothing
#   sh pages.sh prod translate <page> <revision> <box>     proposes the English of one box; keeps nothing
#   sh pages.sh prod review <page> <revision> <day>        what changes, old beside new, and the code of the review
#   sh pages.sh prod publish <page> <revision> <day> <code> < beside.json
#                                                          publishes what was reviewed; {"note": "...", "material": false}
#   sh pages.sh prod restore <page> <revision> <number>    begins the draft again from an earlier version
#   sh pages.sh prod throw-away <page> <revision>          deletes the draft
#   sh pages.sh prod withdraw <page> <number>              withdraws a version whose day has not come
#
# "qa" in the place of "prod" for QA, from the QA checkout. The answer is JSON on standard output; a refusal is
# JSON too, with its reason, and the exit code is not 0. The day is written 2027-01-01.
#
# It is ONE CONTAINER THAT LIVES AS LONG AS ONE COMMAND, beside the running backend and from its image: no port, no
# route and no key. What it may do it does with the settings the stack already has. See PagesOnOrder.java for what it
# is and README.md, "Changing a written page from the server", for how it is used.
set -eu

case "${1:-}" in
  prod | qa) ;;
  *)
    echo 'pages.sh: the first word is prod or qa' >&2
    exit 2
    ;;
esac

stack=$1
shift
cd "$(dirname "$0")"

exec docker compose -f "compose.$stack.yml" run --rm -T --no-deps --entrypoint java backend \
  -cp app.jar -Dloader.main=com.btl.portal.web.PagesOnOrder \
  org.springframework.boot.loader.launch.PropertiesLauncher "$@"
