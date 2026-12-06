#!/usr/bin/env bash
# Verre's agent workflow runs this before the agent starts, with no AI involved (atelier-hq,
# docs/mission-control/AGENTS.md, "Project checks"). The same installs as the backend, intelligence and frontend
# test workflows. Both Python services share one environment (checked: no conflicting pins, 2026-12-05).
set -euo pipefail
pip install -q -r backend/requirements-dev.txt
pip install -q -r intelligence/requirements-dev.txt
npm --prefix frontend ci --no-audit --no-fund
