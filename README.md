# CETC OpsBoard — DevOps Zero to Hero Fullstack Capstone

A hands-on, industry-standard fullstack DevOps project for the **Cutting Edge Technologies Consulting (CETC) DevOps Zero to Hero Programme**.

---

## What This Application Is All About

**CETC OpsBoard** is a lightweight **Service & Incident Management Dashboard** built specifically so DevOps learners can practice taking a real 3-tier fullstack application from source code on a laptop all the way to an automated, production-hardened AWS deployment.

### Functional Capabilities (What Users Can Do)
- **Live System Health Monitoring:** The header continuously polls `/health` (API liveness + deployed Git commit version tag) and `/db-health` (live PostgreSQL connectivity check) and displays real-time green/red status badges.
- **Incident Logging & Management (Full CRUD):** Teams can log service incidents (title, affected service, severity: `low`, `medium`, `high`, `critical`), resolve or reopen incidents (`PATCH`), and delete entries (`DELETE`) persisted in PostgreSQL.

### 3-Tier Technical Stack
| Tier | Technology | Role & Hardening |
| :--- | :--- | :--- |
| **Frontend & Reverse Proxy** | **React 18 + Vite 5** -> **Nginx 1.27 Alpine** | Built with a **multi-stage Dockerfile** (`node:22-alpine` compiles static assets, `nginx:1.27-alpine` serves them — discarding Node & `node_modules`). Only container exposing port `80`. Reverse-proxies `/api/`, `/health`, and `/db-health` to `api:5000`. |
| **Backend API** | **Python 3.12 Slim + Flask + Gunicorn + `psycopg`** | RESTful JSON API with startup DB retry logic and a 7-test `pytest` suite. Runs as a **non-root user (`appuser`)**, binds to `0.0.0.0:5000`, and exposes **no host ports**. |
| **Database** | **PostgreSQL 16 Alpine** | Containerized relational database with `pg_isready` healthcheck and a persistent named Docker volume (`db_data`). Exposes **no host ports** and is isolated on `internal-net` (`internal: true`). |

### API Endpoints Reference
| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/` | Service metadata & deployed version |
| `GET` | `/health` | Lightweight API liveness probe (used by the AWS ALB Target Group) |
| `GET` | `/db-health` | Live PostgreSQL `SELECT 1` connectivity check (`200` or `503`) |
| `GET` | `/api/incidents` | List all incidents ordered by newest first |
| `POST` | `/api/incidents` | Create a new incident (`title`, `service`, `severity`) |
| `PATCH` | `/api/incidents/<id>` | Update incident status (`open` / `resolved`) |
| `DELETE` | `/api/incidents/<id>` | Delete an incident by ID |

---

## End-to-End Architecture

- **CI/CD Pipeline (`.github/workflows/ci.yml`) — "Build Once, Promote Many":**
  1. **Pull Request Quality Gate:** Runs `pytest`, validates `compose.yaml`, and verifies both Dockerfiles build cleanly (never pushes or deploys on unmerged PRs).
  2. **Build Once & Push to ECR (on `main`):** Builds immutable images tagged with the 7-character Git commit SHA (`<sha>`) and pushes them to private **Amazon ECR** repositories (`cetc-opsboard-api`, `cetc-opsboard-frontend`, Tag Immutability enabled).
  3. **Automated Deploy & Verify on EC2 (on `main`):** Deploys automatically via **AWS Systems Manager (SSM)** — sends `compose.prod.yaml` and `.env` to `/opt/opsboard`, logs EC2 into ECR via the **EC2 IAM Role**, pulls the exact `<sha>` images, runs `docker compose -f compose.prod.yaml up -d`, and executes `smoke-test.sh`. **Zero manual `scp`, zero manual deploy commands, zero source code on EC2.**
- **AWS Network & Security (Custom VPC `10.0.0.0/16` across 2 AZs):**
  - **ALB (`cetc-opsboard-alb`)** in Public Subnets A & B (`cetc-opsboard-alb-sg`: `HTTP 80` from `0.0.0.0/0`).
  - **EC2 (`cetc-opsboard-prod`)** with `cetc-opsboard-app-sg`: `HTTP 80` **only from `cetc-opsboard-alb-sg`** (no direct internet HTTP access!) + `SSH 22` **only from `My IP`**.
- **Docker Compose Dual-Network Isolation:**
  - `public-net`: connects `frontend` (Nginx) <-> `api` (Flask).
  - `internal-net` (`internal: true`): connects `api` (Flask) <-> `db` (PostgreSQL) **only** — `frontend` has zero network path to `db`.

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
# 1. Build and run all 3 containers locally (port 8080)
docker compose up --build -d
docker compose ps

# 2. Run automated smoke tests against localhost:8080
./scripts/smoke-test.sh http://localhost:8080

# 3. Open http://localhost:8080 in your browser

# 4. Run Python unit tests
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pytest -q
deactivate && cd ..

# 5. Clean up local containers & named volume
docker compose down -v
```

---

## EC2 Server Verification & SSH Testing Playbook

After your GitHub Actions pipeline completes all 3 jobs, SSH into your EC2 instance (allowed from **your IP only**) and run these verification checks to prove every security, networking, and persistence control works:

```bash
ssh -o IdentitiesOnly=yes -i ~/Downloads/cetc-opsboard-key.pem ubuntu@<EC2_PUBLIC_IP>
cd /opt/opsboard
```

### 1. Verify Running Containers, Immutable ECR Tags & Exposed Ports
```bash
docker ps
docker compose -f compose.prod.yaml ps
```
**What to confirm:**
- `opsboard-frontend-1` and `opsboard-api-1` are running images from your private **ECR** registry tagged with the exact 7-character Git commit SHA.
- **Only** `opsboard-frontend-1` maps a host port (`0.0.0.0:80->80/tcp`). `api` (`5000/tcp`) and `db` (`5432/tcp`, `healthy`) expose **no host ports**.

### 2. Verify Zero Source Code & Secure `.env` Permissions
```bash
ls -la /opt/opsboard
```
**What to confirm:**
- Only runtime files exist (`compose.prod.yaml`, `.env`, `smoke-test.sh`) — **no `.git/`, no Python/React source code**.
- `.env` permissions are `-rw-------` (`600`) owned by `ubuntu`.

### 3. Verify EC2 IAM Role (Zero Static AWS Keys on Server)
```bash
aws sts get-caller-identity
ls -la ~/.aws 2>&1 || true
```
**What to confirm:**
- `get-caller-identity` returns `assumed-role/cetc-opsboard-ec2-ecr-role/...`.
- `~/.aws` does not exist (no long-term AWS credentials stored on disk).

### 4. Verify Container Security Hardening (Non-Root User)
```bash
docker compose -f compose.prod.yaml exec api whoami
```
**Expected output:** `appuser` (NOT `root`).

### 5. Verify Dual-Network Isolation (`public-net` vs `internal-net`)
```bash
# Must SUCCEED — api is attached to internal-net with db:
docker compose -f compose.prod.yaml exec api python -c "import socket; print('api -> db:', socket.gethostbyname('db'))"

# Must FAIL — frontend is ONLY on public-net and cannot resolve db:
docker compose -f compose.prod.yaml exec frontend getent hosts db || echo "ISOLATED: frontend cannot reach db!"
```

### 6. Verify Live Endpoints & End-to-End CRUD Smoke Test
```bash
curl -s http://localhost/health
curl -s http://localhost/db-health
./smoke-test.sh http://localhost
```
**Expected output:** `{"status":"ok",...}`, `{"database":"connected","status":"ok"}`, and `ALL SMOKE TESTS PASSED!`.

### 7. Inspect PostgreSQL Directly & Prove Volume Persistence
```bash
# Query live rows directly inside the db container:
docker compose -f compose.prod.yaml exec db psql -U opsuser -d opsboard -c "SELECT id, title, service, severity, status FROM incidents;"

# Stop and remove containers WITHOUT -v (preserves db_data volume):
docker compose -f compose.prod.yaml down
docker volume ls | grep db_data

# Recreate containers and confirm all rows survived:
docker compose -f compose.prod.yaml up -d
docker compose -f compose.prod.yaml exec db psql -U opsuser -d opsboard -c "SELECT id, title, status FROM incidents;"
```

### 8. Inspect Live Application & Proxy Logs
```bash
docker compose -f compose.prod.yaml logs --tail=30 api
docker compose -f compose.prod.yaml logs --tail=30 frontend
```

### 9. Verify ALB-Only Public Access (Run From Your Laptop)
```bash
# Direct HTTP to EC2 MUST time out (blocked by cetc-opsboard-app-sg):
curl --max-time 5 http://<EC2_PUBLIC_IP>

# Traffic through the ALB DNS MUST succeed:
curl -s http://<YOUR_ALB_DNS_NAME>/health
```

---

## AWS Setup, Automated Deployment & Cleanup

Follow the complete step-by-step AWS Management Console guide: **[docs/aws-setup-guide.md](docs/aws-setup-guide.md)**.
