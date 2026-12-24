#!/bin/bash
# Checks a freshly installed katxi: it opens, obeys the terminal and quits. With made-up songs.
#   packaging/smoke-test.sh [arguments for katxi]
set -euo pipefail

# A fake screen and desktop, if there is none.
if [ -z "${DBUS_SESSION_BUS_ADDRESS-}" ]; then exec dbus-run-session bash "$0" "$@"; fi
if [ -z "${DISPLAY-}" ]; then
  export DISPLAY=:97
  Xvfb "$DISPLAY" -screen 0 1280x800x24 > /dev/null 2>&1 &
  sleep 2
fi

katxi --version
katxi --demo "$@" > /tmp/katxi-output.txt 2>&1 &
process=$!

wait_for() {
  for _ in $(seq 60); do
    if katxi status --json 2> /dev/null | grep -q "$1"; then return 0; fi
    kill -0 "$process" 2> /dev/null || break
    sleep 0.5
  done
  echo "FAILED: $1 never came" >&2
  tail -20 /tmp/katxi-output.txt >&2
  exit 1
}

wait_for '"source": *"simulada"'
katxi play
wait_for '"status": *"playing"'
katxi status
katxi quit
wait "$process"
echo 'ok: it opens, plays and quits'
