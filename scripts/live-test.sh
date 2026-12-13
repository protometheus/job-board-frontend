#!/bin/bash
# Run the integration suite (test/integration) against the deployed Cloud Run web app.
#
#   scripts/live-test.sh
#
# Needs: node (see .nvmrc), gcloud (logged in, with permission to impersonate the invoker
# account), and gh unless the variables below are set. The suite changes state through the
# app: it uploads a made-up resume, edits and deletes it, and clears the search cache.
# Environment (all optional):
#   GCP_PROJECT_ID, GCP_REGION   default: the repo variables of the same name
#   GCP_INVOKER_SA               default: job-board-invoker@PROJECT.iam.gserviceaccount.com
#   GCP_SERVICE_HOST             the host the service allows (ALLOWED_HOSTS); default: the repo variable
#   REPO                         GitHub repo, default protometheus/job-board-frontend
set -euo pipefail

REPO="${REPO:-protometheus/job-board-frontend}"
SERVICE=job-board-frontend
var() { gh variable get "$1" --repo "$REPO" 2>/dev/null || true; }

PROJECT="${GCP_PROJECT_ID:-$(var GCP_PROJECT_ID)}"
REGION="${GCP_REGION:-$(var GCP_REGION)}"
: "${PROJECT:?set GCP_PROJECT_ID or run scripts/gcp-bootstrap.sh}"
: "${REGION:?set GCP_REGION or run scripts/gcp-bootstrap.sh}"
INVOKER_SA="${GCP_INVOKER_SA:-$(var GCP_INVOKER_SA)}"
INVOKER_SA="${INVOKER_SA:-job-board-invoker@$PROJECT.iam.gserviceaccount.com}"

url=$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format 'value(status.url)')
[ -n "$url" ] || { echo "Service $SERVICE not found in $PROJECT/$REGION"; exit 1; }

# The app answers only to hosts in ALLOWED_HOSTS (GCP_SERVICE_HOST, and the status.url host the deploy adds).
# Cloud Run serves the service on two hostnames; call it by the allowed one when status.url differs.
host="${GCP_SERVICE_HOST:-$(var GCP_SERVICE_HOST)}"
if [ -n "$host" ] && [ "$url" != "https://$host" ]; then
  echo "status.url is $url; using the allowed host $host"
  url="https://$host"
fi

token=$(gcloud auth print-identity-token --impersonate-service-account="$INVOKER_SA" --audiences="$url" --include-email)

cd "$(dirname "$0")/.."
echo "Running the integration suite against $url"
LIVE_BASE_URL="$url" LIVE_ID_TOKEN="$token" npm run test:integration
