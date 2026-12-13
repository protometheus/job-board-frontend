#!/bin/bash
# Open the private Cloud Run web app on http://localhost:3100 through an
# authenticated tunnel (your Google account needs roles/run.invoker).
#
#   scripts/gcp-open.sh
set -euo pipefail

PROJECT_ID="${GCP_PROJECT_ID:-$(gh variable get GCP_PROJECT_ID --repo "${REPO:-protometheus/job-board-frontend}")}"
REGION="${GCP_REGION:-us-central1}"
PORT=3100 # matches ALLOWED_ORIGINS in the deploy workflow and the backend

echo "Tunnel to job-board-frontend: open http://localhost:$PORT (Ctrl-C to stop)"
exec gcloud run services proxy job-board-frontend --project "$PROJECT_ID" --region "$REGION" --port "$PORT"
