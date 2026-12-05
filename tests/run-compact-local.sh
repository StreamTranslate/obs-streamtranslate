#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${ST_OBS_HEADERS:=$PWD/obs-headers/libobs}"
: "${ST_OBS_GENERATED:=$PWD/genhdr}"
: "${ST_OBS_FRAMEWORKS:=/Applications/OBS.app/Contents/Frameworks}"
mkdir -p build-local
for test in status-refresh setup-recovery separate-pair waiting-primary; do
 clang -std=c11 -O1 -Wall -Wextra -Werror -Wno-unused-parameter "tests/$test.test.c" -o "build-local/$test-test" \
  clipboard-macos.m -framework AppKit \
 -I "$ST_OBS_HEADERS" -I "$ST_OBS_GENERATED" -I /opt/homebrew/include \
 $(pkg-config --cflags --libs libwebsockets) -F "$ST_OBS_FRAMEWORKS" -framework libobs -Wl,-rpath,"$ST_OBS_FRAMEWORKS"
done
build-local/status-refresh-test > build-local/status-refresh.log 2>&1
node tests/setup-recovery-server.cjs > build-local/setup-server.log 2>&1 &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
build-local/setup-recovery-test > build-local/setup-recovery.log 2>&1
wait "$server_pid"
tail -1 build-local/status-refresh.log
tail -1 build-local/setup-server.log
tail -1 build-local/setup-recovery.log
node tests/separate-pair-server.cjs > build-local/separate-pair-server.log 2>&1 &
server_pid=$!
build-local/separate-pair-test > build-local/separate-pair.log 2>&1
wait "$server_pid"
tail -1 build-local/separate-pair-server.log
tail -1 build-local/separate-pair.log

node tests/waiting-primary-server.cjs > build-local/waiting-primary-server.log 2>&1 &
server_pid=$!
build-local/waiting-primary-test > build-local/waiting-primary.log 2>&1
wait "$server_pid"
tail -1 build-local/waiting-primary-server.log
tail -1 build-local/waiting-primary.log
