#!/bin/sh
# Keep accounts between restarts: import the last export if there is one,
# and export again when the container stops.
set -e
IMPORT=""
if [ -f /data/firebase-export-metadata.json ]; then IMPORT="--import /data"; fi
exec firebase emulators:start --only auth --project "$PROJECT_ID" $IMPORT --export-on-exit /data
