#!/bin/bash
# Post-deployment smoke test for CETC OpsBoard.
# Verifies /health, /db-health, and full CRUD persistence via the Nginx reverse proxy.
#
# Usage:
#   ./scripts/smoke-test.sh                      # defaults to http://localhost:8080 (local dev)
#   ./scripts/smoke-test.sh http://localhost      # on EC2 (port 80)
#   ./scripts/smoke-test.sh http://<EC2_PUBLIC_IP>

set -euo pipefail

BASE_URL="${1:-http://localhost:8080}"

echo "==> Running smoke tests against ${BASE_URL}"

echo -n "1. Checking GET /health ... "
HEALTH=$(curl -fsS "${BASE_URL}/health")
echo "${HEALTH}"

echo -n "2. Checking GET /db-health ... "
DB_HEALTH=$(curl -fsS "${BASE_URL}/db-health")
echo "${DB_HEALTH}"

echo -n "3. Creating test incident via POST /api/incidents ... "
CREATED=$(curl -fsS -X POST "${BASE_URL}/api/incidents" \
  -H "Content-Type: application/json" \
  -d '{"title":"Smoke test incident","service":"smoke-check","severity":"low"}')
echo "${CREATED}"

INCIDENT_ID=$(echo "${CREATED}" | python3 -c "import sys, json; print(json.load(sys.stdin)['incident']['id'])")

echo -n "4. Verifying incident #${INCIDENT_ID} in GET /api/incidents ... "
curl -fsS "${BASE_URL}/api/incidents" | grep -q "Smoke test incident"
echo "OK"

echo -n "5. Cleaning up test incident #${INCIDENT_ID} via DELETE ... "
curl -fsS -X DELETE "${BASE_URL}/api/incidents/${INCIDENT_ID}" > /dev/null
echo "OK"

echo ""
echo "ALL SMOKE TESTS PASSED!"
