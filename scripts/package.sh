#!/bin/bash
# Package the web app as a container image (and optionally push it).
#
#   scripts/package.sh [--push]
#
# Environment:
#   GCP_PROJECT_ID  required; the Artifact Registry project
#   GCP_REGION      default us-central1
#   IMAGE_TAG       default: the short git commit
# The Node version comes from .nvmrc, the single source of truth. Prints the image ref last.
set -euo pipefail

cd "$(dirname "$0")/.."

: "${GCP_PROJECT_ID:?set GCP_PROJECT_ID}"
region="${GCP_REGION:-us-central1}"
tag="${IMAGE_TAG:-$(git rev-parse --short HEAD)}"
node_version="$(tr -d 'v \n' < .nvmrc)"
image="${region}-docker.pkg.dev/${GCP_PROJECT_ID}/job-board/frontend:${tag}"

# The Dockerfile bundles public/js into one hashed file (scripts/bundle.js); dev is unchanged.
docker build --build-arg "NODE_VERSION=${node_version}" -t "$image" .

if [ "${1:-}" = "--push" ]; then
  docker push "$image"
fi

echo "$image"
