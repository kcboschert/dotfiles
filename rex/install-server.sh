#!/usr/bin/env bash

# Install the Rex personal server once per machine (docs quickstart).
#
# "rex server install" enables the user-level rex.socket unit and turns on
# lingering, so the server starts at boot and on the first connection. Skip
# when the socket is already enabled, and skip machines without systemd
# (containers, Alpine), where the command can't run.

set -euo pipefail

if [ ! -d /run/systemd/system ]; then
  echo "rex: no systemd, skipping personal server install"
  exit 0
fi

if systemctl --user is-enabled rex.socket >/dev/null 2>&1; then
  echo "rex: personal server already installed, skipping"
  exit 0
fi

rex server install