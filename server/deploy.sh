#!/bin/sh
# Copies the sync server and the lattice it joins cards with to the box, and
# restarts it. The box needs, once:
#   Node 24+ (types are stripped, not compiled), from the nodejs.org tarball:
#     curl -fsSL https://nodejs.org/dist/v24.13.0/node-v24.13.0-linux-x64.tar.xz | tar -xJ -C /opt
#     ln -sf /opt/node-v24.13.0-linux-x64/bin/node /usr/local/bin/node
#   Caddy 2.10+ (for the short-lived IP certificate), from Caddy's apt repo:
#     https://caddyserver.com/docs/install#debian-ubuntu-raspbian
set -eu
host=${HOST:-root@68.183.218.97}
cd "$(dirname "$0")/.."

rsync -R server/main.js src/programs/CardLattice.ts src/programs/Lattice.ts src/programs/Clock.ts "$host:/opt/perflab/"
ssh "$host" 'echo "{\"type\":\"module\"}" > /opt/perflab/package.json'
rsync server/perflab-sync.service "$host:/etc/systemd/system/"
rsync server/Caddyfile "$host:/etc/caddy/Caddyfile"
ssh "$host" 'systemctl daemon-reload && systemctl enable --now perflab-sync && systemctl restart perflab-sync && systemctl reload caddy'
