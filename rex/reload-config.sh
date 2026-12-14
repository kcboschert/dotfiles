#!/usr/bin/env bash
# Reload the rex config after bootstrap links or updates it.
#
# Rex reads init.lua only when its server starts and never watches the file,
# so a config linked while the server is running stays inert until reloaded.
# Best-effort: skip when rex is missing, and warn without failing bootstrap
# when the server is not running (the config loads at the next start).

set -euo pipefail

if ! command -v rex >/dev/null 2>&1; then
  echo "rex: not installed, skipping config reload"
  exit 0
fi

if ! rex config reload; then
  echo "rex: config reload failed; the config loads when the server next starts"
fi
