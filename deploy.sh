#!/bin/bash
# Usage: ./deploy.sh           newest release
#        ./deploy.sh v2.0.0    a chosen release, also the way to go back to an older one
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${1:-latest}"
IMAGE="ghcr.io/p0w/stock-strategies"

compose() { sudo APP_VERSION="$VERSION" docker-compose "$@"; }

redis_ready() {
    for _ in $(seq 30); do
        if [ "$(compose exec -T redis redis-cli ping < /dev/null | tr -d '\r')" = PONG ]; then return 0; fi
        sleep 1
    done
    echo "Redis did not start." >&2
    return 1
}

start() {
    compose rm -sf app || return 1
    # The app connects to Redis only once, when it starts
    compose up -d redis || return 1
    redis_ready || return 1
    compose up -d --scale app=2 || return 1
    # nginx looks up the app's address only when it starts
    compose restart nginx
}

# The app can refuse a wrong login, or say there were too many, only after asking Redis. Tried 4 times to cover both app containers.
login_works() {
    for _ in 1 2 3 4; do
        curl -sk -m 5 -H 'Content-Type: application/json' -d '{"username":"deploy-check","hashedPassword":"none"}' \
            https://localhost/login | grep -qE 'Invalid username or password|Too many wrong logins' || return 1
    done
}

healthy() {
    for _ in $(seq 30); do
        if curl -fsk -m 5 -o /dev/null https://localhost/ && login_works; then return 0; fi
        sleep 2
    done
    return 1
}

# The daily job runs from this folder, so the code here has to be current too
git pull --ff-only

echo "Downloading $IMAGE:$VERSION..."
compose pull app

# Keep the running version so it can be restored
RUNNING="$(compose ps -q app | head -n 1)"
if [ -n "$RUNNING" ]; then
    sudo docker tag "$(sudo docker inspect --format '{{.Image}}' "$RUNNING")" "$IMAGE:previous"
fi

# Accounts live only in Redis, so keep a copy before anything restarts
if [ -n "$(compose ps -q redis)" ]; then
    compose exec -T redis redis-cli save < /dev/null
    sudo cp -p redis_data/dump.rdb redis_data/before-deploy.rdb
fi

if start && healthy; then
    echo "APP_VERSION=$VERSION" > .env
    sudo docker image prune -f > /dev/null
    echo "Deployed $VERSION."
    exit 0
fi

echo "The site did not respond with $VERSION." >&2
compose logs --tail=40 app >&2 || true
if [ -n "$RUNNING" ]; then
    VERSION=previous
    if start && healthy; then
        echo "APP_VERSION=previous" > .env
        echo "The previous version is running again." >&2
    else
        echo "The previous version did not start either." >&2
    fi
fi
exit 1
