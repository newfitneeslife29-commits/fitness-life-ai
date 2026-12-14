#!/bin/bash
# Single-container runtime (Railway): migrations, API + worker on localhost, web on $PORT.
set -e
cd /srv
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --proxy-headers --forwarded-allow-ips 127.0.0.1 &
python -m app.worker &
cd /web
PORT="${PORT:-3000}" HOSTNAME=0.0.0.0 node server.js &
# Exit (and let the platform restart us) as soon as any process dies.
wait -n
exit 1
