#!/bin/bash
# Industry-standard EC2 deployment script:
# Authenticates to Amazon ECR using the EC2 IAM Role (Instance Profile),
# pulls the specified immutable image tag, and updates the running Docker Compose stack.
#
# Usage: ./deploy-ec2.sh <IMAGE_TAG>
# Example: ./deploy-ec2.sh a1b2c3d

set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: $0 <IMAGE_TAG>"
  echo "Example: $0 a1b2c3d"
  exit 1
fi

IMAGE_TAG="$1"

if [ ! -f ".env" ]; then
  echo "ERROR: .env file not found in $(pwd)."
  echo "Copy .env.example to .env and fill in POSTGRES_PASSWORD, AWS_REGION, and ECR_REGISTRY."
  exit 1
fi

if [ ! -f "compose.prod.yaml" ]; then
  echo "ERROR: compose.prod.yaml not found in $(pwd)."
  exit 1
fi

# Load environment variables from .env
set -a
# shellcheck disable=SC1091
source .env
set +a

: "${AWS_REGION:?AWS_REGION must be set in .env}"
: "${ECR_REGISTRY:?ECR_REGISTRY must be set in .env}"

echo "==> Verifying EC2 IAM Role identity..."
aws sts get-caller-identity --output table

echo "==> Authenticating Docker to Amazon ECR (${ECR_REGISTRY})..."
aws ecr get-login-password --region "${AWS_REGION}" | \
  docker login --username AWS --password-stdin "${ECR_REGISTRY}"

echo "==> Pulling immutable images for tag: ${IMAGE_TAG}..."
export IMAGE_TAG
docker compose -f compose.prod.yaml pull

echo "==> Deploying updated stack (preserving PostgreSQL volume db_data)..."
docker compose -f compose.prod.yaml up -d --remove-orphans

echo "==> Current container status:"
docker compose -f compose.prod.yaml ps

echo ""
echo "Deployment of tag '${IMAGE_TAG}' complete!"
echo "Next step: run ./smoke-test.sh http://localhost"
