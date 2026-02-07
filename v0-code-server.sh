#!/bin/bash
# v0 VS Code server

exec code-server \
  --config /vercel/share/.config/code-server/config.yaml \
  --user-data-dir /vercel/share/.local/share/code-server \
  --disable-telemetry \
  --disable-update-check \
  --disable-getting-started-override \
  --disable-workspace-trust \
  --app-name v0 \
  --welcome-text 'v0 Editor' \
  /vercel/share/v0-project
