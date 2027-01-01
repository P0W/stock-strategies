#!/bin/bash
# Usage: ./deploy.sh           newest release
#        ./deploy.sh v2.0.0    a chosen release, also the way to go back to an older one
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${1:-latest}"
IMAGE="ghcr.io/p0w/stock-strategies"

compose() { sudo APP_VERSION="$VERSION" docker-compose "$@"; }

start() {
    compose rm -sf app
    compose up -d --scale app=2
    # nginx looks up the app's address only when it starts
    compose restart nginx
}

healthy() {
    for _ in $(seq 30); do
        if curl -fsk -m 5 -o /dev/null https://localhost/; then return 0; fi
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
