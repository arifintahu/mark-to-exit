#!/usr/bin/env bash
# Deploy Mark-to-Exit to the VPS. Run via `pnpm deploy` (builds dist/ first).
# Reads from .env: VPS_HOST, CG_API_KEY, and optionally WEB_DOMAIN and PORT.
# Secrets are piped over SSH into a mode-600 env file and never printed.
# The VPS is shared: this only touches the mark-to-exit-web unit, ~/mark-to-exit and
# /etc/caddy/conf.d/mark-to-exit.caddy.
set -euo pipefail
cd "$(dirname "$0")/.."

get() { sed -n "s/^$1=//p" .env | tr -d '\r\n'; }
for k in VPS_HOST CG_API_KEY; do
  [ -n "$(get "$k")" ] || { echo "$k missing in .env" >&2; exit 1; }
done
VPS_HOST=$(get VPS_HOST)
PORT=$(get PORT); PORT=${PORT:-8792}
DOMAIN=$(get WEB_DOMAIN); DOMAIN=${DOMAIN:-mark-to-exit.arifintahu.com}
USER_NAME=${VPS_HOST%@*}
DIR=/home/$USER_NAME/mark-to-exit

[ -f dist/server.mjs ] && [ -f dist/client/index.html ] || { echo "dist/ is missing; run pnpm build" >&2; exit 1; }

# Code: server bundle + built client. Hashed asset names mean old files are harmless.
tar -C dist -cf - server.mjs client | ssh "$VPS_HOST" "mkdir -p $DIR/data && tar -C $DIR -xf -"

{
  echo "CG_API_KEY=$(get CG_API_KEY)"
  echo "PORT=$PORT"
  echo "STATIC_DIR=$DIR/client"
  echo "DB_PATH=$DIR/data/mark-to-exit.db"
} | ssh "$VPS_HOST" "umask 077 && cat > $DIR/app.env"

ssh "$VPS_HOST" "sudo tee /etc/systemd/system/mark-to-exit-web.service >/dev/null" <<EOF
[Unit]
Description=Mark-to-Exit web app and API
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
WorkingDirectory=$DIR
EnvironmentFile=$DIR/app.env
ExecStart=/usr/bin/node $DIR/server.mjs
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF

# Caddy site (HTTPS via Let's Encrypt): validate the full config before reloading;
# drop our file if it does not validate, so the other sites keep working.
ssh "$VPS_HOST" "sudo tee /etc/caddy/conf.d/mark-to-exit.caddy >/dev/null" <<EOF
$DOMAIN {
  encode zstd gzip
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Content-Type-Options nosniff
    Referrer-Policy strict-origin-when-cross-origin
  }
  reverse_proxy 127.0.0.1:$PORT
}
EOF
ssh "$VPS_HOST" "sudo caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 \
  || { sudo rm /etc/caddy/conf.d/mark-to-exit.caddy; echo 'caddy config invalid, site not added' >&2; exit 1; }"

ssh "$VPS_HOST" "sudo systemctl daemon-reload \
  && sudo systemctl enable mark-to-exit-web.service >/dev/null \
  && sudo systemctl restart mark-to-exit-web.service \
  && sudo systemctl reload caddy \
  && sleep 2 && systemctl is-active mark-to-exit-web.service"
echo "deployed: https://$DOMAIN"
