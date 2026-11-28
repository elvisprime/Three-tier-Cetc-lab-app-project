# Guide 1 — Local Development & CI Quality Gate

In this guide, you will run **CETC OpsBoard** locally using Docker Compose, verify PostgreSQL persistence, run `pytest`, and prove that GitHub Actions blocks broken Pull Requests.

---

## Prerequisites

- Git, Python 3.12+, Docker Engine & Docker Compose v2 (`docker compose version`)
- A GitHub account (fork or push this repo to your own GitHub repository)

---

## Part A — Run the Fullstack Application Locally

1. **Clone the repository** and enter the project directory:
   ```bash
   git clone <YOUR_REPO_URL>
   cd cetc-lab-project
   ```

2. **Create a local `.env` file** from the template (optional for local dev, as `compose.yaml` has safe local defaults):
   ```bash
   cp .env.example .env
   ```

3. **Validate the Compose file syntax:**
   ```bash
   docker compose config
   ```

4. **Build and launch all three containers** (`db`, `api`, `frontend`):
   ```bash
   docker compose up --build -d
   ```

5. **Watch the containers become healthy:**
   ```bash
   docker compose ps
   ```
   Wait until `db` shows `(healthy)` and both `api` and `frontend` are `Up`.

6. **Open the application in your browser:**
   - Visit `http://localhost:8080`
   - Confirm both **API: ok** and **DB: connected** badges turn green.
   - Log 1 or 2 sample incidents in the UI.

7. **Run the Bash smoke-test script:**
   ```bash
   chmod +x scripts/smoke-test.sh
   ./scripts/smoke-test.sh http://localhost:8080
   ```

---

## Part B — Verify Container Hardening, DNS & Volume Persistence

1. **Confirm the API runs as a non-root user (`appuser`):**
   ```bash
   docker compose exec api whoami
   ```
   Expected output: `appuser`

2. **Confirm internal Docker bridge DNS resolution** (`api` resolves `db` by service name, NOT `localhost`):
   ```bash
   docker compose exec api python -c "import socket; print(socket.gethostbyname('db'))"
   ```

3. **Prove database persistence across container recreation:**
   - Create an incident in the UI titled `"Verify volume persistence"`.
   - Stop and remove all containers (WITHOUT `-v`):
     ```bash
     docker compose down
     docker volume ls | grep db_data
     ```
   - Start the stack again:
     ```bash
     docker compose up -d
     ```
   - Refresh `http://localhost:8080` — your incident is still there!

4. **Clean up local stack when done:**
   ```bash
   docker compose down -v
   ```
   *(Remember: `-v` deletes the named volume and wipes all local database rows.)*

---

## Part C — Run Unit Tests Locally

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pytest -q
deactivate
cd ..
```

All 7 tests should pass.

---

## Part D — Test the GitHub Actions Pull Request Quality Gate

Before configuring AWS, verify that CI blocks broken code on Pull Requests:

1. Create a feature branch:
   ```bash
   git checkout -b test/break-ci
   ```
2. Open `backend/test_app.py` and intentionally break `test_home` (e.g., change `"Hello from CETC OpsBoard"` to `"Wrong Message"`).
3. Commit and push the branch:
   ```bash
   git add backend/test_app.py
   git commit -m "test: intentionally break unit test to verify CI gate"
   git push -u origin test/break-ci
   ```
4. Open a **Pull Request** targeting `main` on GitHub.
   - Observe the **CETC OpsBoard CI/CD -> Test & Validate Containers** check fail with a red **X**.
   - Notice that **Build Once & Push to Amazon ECR** does **not** run on Pull Requests!
5. Revert the broken change, push again, and confirm the PR check turns green.
   - Close or delete the test branch (do not merge until you complete Guide 2 and set up ECR + GitHub Secrets).

---

**Next:** Proceed to [Guide 2 — Manual AWS Console Resource Setup](02-aws-setup-guide.md).
