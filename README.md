# CETC OpsBoard - DevOps Zero to Hero Fullstack Capstone

A hands-on, fully automated fullstack DevOps capstone for the **Cutting Edge Technologies Consulting (CETC) DevOps Zero to Hero Programme**.

---

## Architecture

- **CI/CD Pipeline (`.github/workflows/ci.yml`):**
  1. **PR Quality Gate:** Runs `pytest`, validates `compose.yaml`, and verifies both Dockerfiles build cleanly (never pushes or deploys on PRs).
  2. **Build Once & Push to ECR (on `main`):** Builds immutable images tagged with the 7-char Git commit SHA and pushes them to **Amazon ECR**.
  3. **Automated Deploy to EC2 (on `main`):** Deploys directly to EC2 via **AWS Systems Manager (SSM)** — pulls the exact ECR images via the EC2 IAM Role, runs `compose.prod.yaml up -d`, and executes live smoke tests. Zero manual `scp`, zero manual deploy commands, zero source code on EC2.
- **AWS Network & Security (Custom VPC `10.0.0.0/16` across 2 AZs):**
  - **ALB (`cetc-opsboard-alb`)** in Public Subnets A & B (`cetc-opsboard-alb-sg`: `HTTP 80` from `0.0.0.0/0`).
  - **EC2 (`cetc-opsboard-prod`)** with `cetc-opsboard-app-sg`: `HTTP 80` **only from `cetc-opsboard-alb-sg`** (no direct internet HTTP access!) + `SSH 22` **only from `My IP`** (for admin inspection/debugging).
- **Docker Compose Dual-Network Isolation:**
  - `public-net`: `frontend` (React 18 + Vite multi-stage build served by Nginx on port `80`) <-> `api` (Flask + Gunicorn, non-root `appuser`, no host port).
  - `internal-net` (`internal: true`): `api` <-> `db` (PostgreSQL 16, `pg_isready` healthcheck, `db_data` volume, no host port). `frontend` cannot reach `db`.

```text
CODE & CI/CD:
  git push main -> GitHub Actions (pytest -> multi-stage builds -> Amazon ECR :<sha> -> AWS SSM Deploy & Smoke Test on EC2)

USER TRAFFIC:
  Browser -> ALB DNS (:80, alb-sg) -> EC2 (:80, app-sg allows alb-sg ONLY)
          -> frontend React/Nginx (public-net) -> api Flask (public-net + internal-net) -> db Postgres (internal-net, db_data)

ADMIN SSH:
  Laptop -> SSH (:22, app-sg allows My IP ONLY) -> EC2
```

---

## Local Development

```bash
docker compose up --build -d
./scripts/smoke-test.sh http://localhost:8080
# Open http://localhost:8080 in your browser

# Run unit tests
cd backend && python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt && pytest -q

# Clean up local containers & volume
docker compose down -v
```

---

## AWS Setup, Automated Deployment & Cleanup

Follow the single complete guide: **[docs/aws-setup-guide.md](docs/aws-setup-guide.md)**.
