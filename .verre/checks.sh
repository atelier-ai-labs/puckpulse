#!/usr/bin/env bash
# The same checks as CI's backend, intelligence and frontend jobs. (Intelligence was missing until 2026-12-05: PP-009's
# agent saw "All checks passed" with an intelligence test failing.) The agent runs it while it works; the workflow runs the
# base branch's copy afterwards and puts the result in the pull request. Runs every check, then fails if any did.
set -uo pipefail
failed=()
(cd backend && python -m pytest -q) || failed+=("backend tests")
(cd intelligence && python -m pytest -q) || failed+=("intelligence tests")
npm --prefix frontend run lint || failed+=("frontend lint")
npm --prefix frontend test || failed+=("frontend tests")
if [ ${#failed[@]} -gt 0 ]; then echo "Failed: ${failed[*]}"; exit 1; fi
echo "All checks passed."
