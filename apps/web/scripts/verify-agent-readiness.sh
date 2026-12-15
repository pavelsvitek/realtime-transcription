#!/usr/bin/env bash
# Check the agent-facing responses of a running site.
# Usage: scripts/verify-agent-readiness.sh [base-url]
set -uo pipefail

BASE="${1:-https://getamie.app}"
BASE="${BASE%/}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
FAILED=0
CHECKS=0

# check <path> <accept> <status> <content-type prefix> [body text] [required header]
check() {
  local path="$1" accept="$2" status="$3" type="$4" text="${5:-}" header="${6:-}"
  local got problems=""
  CHECKS=$((CHECKS + 1))
  got="$(curl -sS -m 20 -H "Accept: $accept" -D "$TMP/h" -o "$TMP/b" -w '%{http_code}' "$BASE$path")"
  tr -d '\r' < "$TMP/h" > "$TMP/headers"
  [ "$got" = "$status" ] || problems+=" status=$got(want $status)"
  grep -qi "^content-type: *$type" "$TMP/headers" || problems+=" content-type"
  [ -z "$text" ] || grep -qF -- "$text" "$TMP/b" || problems+=" body-missing:'$text'"
  [ -z "$header" ] || grep -qiE -- "^$header" "$TMP/headers" || problems+=" header-missing:'$header'"
  if [ -n "$problems" ]; then
    FAILED=$((FAILED + 1))
    echo "FAIL $path [$accept]$problems"
  else
    echo "ok   $path [$accept] $got"
  fi
}

VARY='vary:.*accept(,| |$)'

for page in / /mcp /articles /articles/amie-vs-jamie /support /privacy /terms; do
  md="${page}.md"
  [ "$page" = / ] && md=/index.md
  check "$page" "text/markdown" 200 "text/markdown" "# " "$VARY"
  check "$page" "text/html" 200 "text/html" "<html" "$VARY"
  check "$page" "text/markdown, text/html, */*" 200 "text/markdown" "# " "$VARY"
  check "$md" "*/*" 200 "text/markdown" "# " "link:.*canonical"
done

# Alternate the two types to catch a cache that ignores Vary.
for _ in 1 2 3; do
  check / "text/markdown" 200 "text/markdown" "# " "$VARY"
  check / "text/html" 200 "text/html" "<html" "$VARY"
done

check / "application/pdf" 406 "text/plain" "text/markdown" "$VARY"
check /__agent-404-probe "text/markdown" 404 "text/markdown" "/llms.txt" "$VARY"
check /__agent-404-probe "text/html" 404 "text/html" "" "$VARY"
check /articles/__agent-404-probe "text/html" 404 "text/html" "" "$VARY"
check /llms.txt "*/*" 200 "text/plain" "### When to use Amie"
check /sitemap.xml "*/*" 200 "application/xml" "/mcp</loc>"
check /robots.txt "*/*" 200 "text/plain" "Sitemap:"
check / "text/html" 200 "text/html" 'name="is-agentic-site-type" content="app"'

echo
echo "$((CHECKS - FAILED))/$CHECKS checks passed against $BASE"
[ "$FAILED" -eq 0 ]
