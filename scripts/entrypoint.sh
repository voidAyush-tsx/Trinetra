#!/bin/sh
set -eu
case "${1:-}" in
  web)
    node --conditions=react-server --import tsx scripts/staging.ts validate
    exec node scripts/web.mjs ;;
  worker|migrate)
    exec node --conditions=react-server --import tsx scripts/staging.ts "$1" ;;
  *) exit 64 ;;
esac
