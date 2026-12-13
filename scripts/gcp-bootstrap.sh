#!/bin/bash
# One-time (idempotent) GCP setup for the private Cloud Run web app. It reuses the
# project, Artifact Registry repo, deploy account and Workload Identity pool that
# job-board-backend's scripts/gcp-bootstrap.sh created, so run that first.
#
#   scripts/gcp-bootstrap.sh
#
# Needs: gcloud (logged in as a project owner) and gh. The backend's invoker account must exist (backend script).
# Environment (optional):
#   REPO          this GitHub repo, default protometheus/job-board-frontend
#   BACKEND_REPO  default protometheus/job-board-backend
#
# Creates no keys. GitHub Actions authenticates through Workload Identity Federation,
# limited to pushes to main of $REPO. The service stays private.
set -euo pipefail

REPO="${REPO:-protometheus/job-board-frontend}"
BACKEND_REPO="${BACKEND_REPO:-protometheus/job-board-backend}"
POOL=github
PROVIDER=github-actions-frontend
BACKEND_SERVICE=job-board-backend
SERVICE=job-board-frontend

bvar() { gh variable get "$1" --repo "$BACKEND_REPO"; }
PROJECT_ID="$(bvar GCP_PROJECT_ID)"
REGION="$(bvar GCP_REGION)"
DEPLOY_SA="$(bvar GCP_DEPLOY_SA)"
BACKEND_HOST="$(bvar GCP_SERVICE_HOST)"
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format 'value(projectNumber)')"
USER_ACCOUNT="$(gcloud config get-value account 2>/dev/null)"
echo "Project: $PROJECT_ID  Region: $REGION  User: $USER_ACCOUNT"

RUNTIME_SA="job-board-web-runtime@$PROJECT_ID.iam.gserviceaccount.com"
gcloud iam service-accounts describe "$RUNTIME_SA" --project "$PROJECT_ID" >/dev/null 2>&1 ||
  gcloud iam service-accounts create job-board-web-runtime --project "$PROJECT_ID" \
    --display-name "Job board web app runtime (may only invoke the backend)"

quiet() { "$@" >/dev/null; }
quiet gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" --project "$PROJECT_ID" \
  --member "serviceAccount:$DEPLOY_SA" --role roles/iam.serviceAccountUser

# Workload Identity Federation: only pushes to main of $REPO may act as the deploy account.
POOL_NAME="projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --project "$PROJECT_ID" --location global \
  --workload-identity-pool "$POOL" >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --project "$PROJECT_ID" --location global \
    --workload-identity-pool "$POOL" --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository=='$REPO' && assertion.ref=='refs/heads/main'"
quiet gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --project "$PROJECT_ID" \
  --member "principalSet://iam.googleapis.com/$POOL_NAME/attribute.repository/$REPO" \
  --role roles/iam.workloadIdentityUser

# The post-deploy live tests (scripts/live-test.sh) call the private service as the backend's invoker account:
# the deploy account may mint its token, and the account may invoke this service (granted below, once deployed).
INVOKER_SA="job-board-invoker@$PROJECT_ID.iam.gserviceaccount.com"
quiet gcloud iam service-accounts add-iam-policy-binding "$INVOKER_SA" --project "$PROJECT_ID" \
  --member "serviceAccount:$DEPLOY_SA" --role roles/iam.serviceAccountTokenCreator

# Whitelisting: the web app's runtime account may call the private backend, and nothing else may.
quiet gcloud run services add-iam-policy-binding "$BACKEND_SERVICE" --project "$PROJECT_ID" --region "$REGION" \
  --member "serviceAccount:$RUNTIME_SA" --role roles/run.invoker

# The service exists only after the first deploy; then you (the tunnel's caller) may invoke it.
if gcloud run services describe "$SERVICE" --project "$PROJECT_ID" --region "$REGION" >/dev/null 2>&1; then
  quiet gcloud run services add-iam-policy-binding "$SERVICE" --project "$PROJECT_ID" --region "$REGION" \
    --member "user:$USER_ACCOUNT" --role roles/run.invoker
  quiet gcloud run services add-iam-policy-binding "$SERVICE" --project "$PROJECT_ID" --region "$REGION" \
    --member "serviceAccount:$INVOKER_SA" --role roles/run.invoker
else
  echo "Service not deployed yet: run this script again after the first deploy to grant run.invoker to you and the invoker account."
fi

set_var() { gh variable set "$1" --repo "$REPO" --body "$2"; }
set_var GCP_PROJECT_ID "$PROJECT_ID"
set_var GCP_REGION "$REGION"
set_var GCP_WIF_PROVIDER "$POOL_NAME/providers/$PROVIDER"
set_var GCP_DEPLOY_SA "$DEPLOY_SA"
set_var GCP_RUNTIME_SA "$RUNTIME_SA"
set_var GCP_INVOKER_SA "$INVOKER_SA"
set_var GCP_LIVE_TESTS 1
set_var GCP_SERVICE_HOST "$SERVICE-$PROJECT_NUMBER.$REGION.run.app"
set_var GCP_BACKEND_HOST "$BACKEND_HOST"

echo "Done. Service URL will be https://$SERVICE-$PROJECT_NUMBER.$REGION.run.app"
