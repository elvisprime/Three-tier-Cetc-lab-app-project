# Guide 3 — Production Deployment on EC2 (Pull from Amazon ECR)

In this guide, you will trigger the CI/CD pipeline to publish immutable Docker images to **Amazon ECR**, then deploy those exact images to your **EC2 instance** using `compose.prod.yaml` — with **zero source code and zero builds on the production server**.

---

## Step 1 — Trigger the CI/CD Pipeline to Publish to ECR

1. Push your `main` branch (or merge a Pull Request into `main`) on GitHub.
2. Open the **Actions** tab in your GitHub repository and watch **CETC OpsBoard CI/CD**:
   - Job 1 (**Test & Validate Containers**) runs `pytest` and validates the Dockerfiles.
   - Job 2 (**Build Once & Push to Amazon ECR**) builds both images once, tags them with the 7-character Git commit SHA (e.g., `a1b2c3d`), and pushes them to `cetc-opsboard-api` and `cetc-opsboard-frontend`.
3. Click on the completed workflow run and read the **Build & ECR Publish Summary** at the bottom.
4. **Copy the Immutable Image Tag** (e.g., `a1b2c3d`) — you will deploy this exact tag on EC2.

---

## Step 2 — Verify EC2 Bootstrap & IAM Role Identity

1. SSH into your EC2 instance from your laptop:
   ```bash
   ssh -i ~/Downloads/cetc-opsboard-key.pem ubuntu@<EC2_PUBLIC_IP>
   ```

2. Verify User Data finished installing Docker, Docker Compose, and AWS CLI:
   ```bash
   docker --version
   docker compose version
   aws --version
   ```
   *(If `docker` is not ready yet, wait 30 seconds and check `tail -n 30 /var/log/cloud-init-output.log`.)*

3. Verify the EC2 **IAM Role (Instance Profile)** is active (notice you never ran `aws configure`!):
   ```bash
   aws sts get-caller-identity
   ```
   Confirm the ARN contains `assumed-role/cetc-opsboard-ec2-ecr-role/...`.

4. Exit SSH for a moment (`exit`) so we can copy only the runtime deployment files from your laptop.

---

## Step 3 — Copy ONLY Runtime Files to EC2 (No Source Code!)

From your **local laptop** inside the `cetc-lab-project` directory, copy `compose.prod.yaml`, `.env.example`, `deploy-ec2.sh`, and `smoke-test.sh` to `/opt/opsboard` on EC2:

```bash
scp -i ~/Downloads/cetc-opsboard-key.pem \
  compose.prod.yaml \
  .env.example \
  scripts/deploy-ec2.sh \
  scripts/smoke-test.sh \
  ubuntu@<EC2_PUBLIC_IP>:/opt/opsboard/
```

---

## Step 4 — Configure `.env` and Deploy from Amazon ECR

1. SSH back into your EC2 instance:
   ```bash
   ssh -i ~/Downloads/cetc-opsboard-key.pem ubuntu@<EC2_PUBLIC_IP>
   cd /opt/opsboard
   chmod +x deploy-ec2.sh smoke-test.sh
   ```

2. Create your production `.env` file:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Update the values with:
   - `POSTGRES_PASSWORD=` a strong password (never use the default!)
   - `AWS_REGION=` your working region (e.g., `us-east-1`)
   - `ECR_REGISTRY=` your ECR registry URI (e.g., `123456789012.dkr.ecr.us-east-1.amazonaws.com`)

   Lock down `.env` file permissions:
   ```bash
   chmod 600 .env
   ```

3. **Deploy your immutable image tag from ECR:**
   ```bash
   ./deploy-ec2.sh <IMAGE_TAG>
   ```
   *(Replace `<IMAGE_TAG>` with the 7-character SHA from Step 1, e.g. `./deploy-ec2.sh a1b2c3d`.)*

   Watch what the script does:
   - Verifies the EC2 IAM Role identity
   - Logs Docker into ECR using temporary credentials
   - Pulls `cetc-opsboard-api:<IMAGE_TAG>` and `cetc-opsboard-frontend:<IMAGE_TAG>`
   - Starts `db`, `api`, and `frontend` via `compose.prod.yaml`

---

## Step 5 — Verify Live Application & Database Persistence

1. **Run the smoke test directly on EC2:**
   ```bash
   ./smoke-test.sh http://localhost
   ```
   Confirm `ALL SMOKE TESTS PASSED!`.

2. **Open the live app in your browser:**
   - Visit `http://<EC2_PUBLIC_IP>`
   - Confirm **API: ok**, **DB: connected**, and **version: `<IMAGE_TAG>`** appear in the top bar!
   - Log an incident (e.g. `"Production EC2 launch verified"`).

3. **Verify database persistence on EC2:**
   ```bash
   docker compose -f compose.prod.yaml down
   docker compose -f compose.prod.yaml up -d
   ```
   Refresh `http://<EC2_PUBLIC_IP>` — your incident is still stored safely in the `db_data` volume!

---

## Step 6 — End-to-End Release Promotion & Instant Rollback Exercise

Experience the power of immutable tags in production:

1. On your laptop, create a branch (`git checkout -b feat/v2-banner`), update the subtitle in `frontend/index.html`, open a PR, let CI pass, and merge to `main`.
2. Wait for GitHub Actions to push the new `<NEW_TAG>` to ECR.
3. On EC2, deploy the new release:
   ```bash
   cd /opt/opsboard
   ./deploy-ec2.sh <NEW_TAG>
   ```
   Refresh your browser — the new version tag and updated UI are live, and your database records are untouched.
4. **Simulate an instant rollback** to your previous tag:
   ```bash
   ./deploy-ec2.sh <OLD_TAG>
   ```
   Refresh your browser — you rolled back in seconds without rebuilding anything!

---

## Layered Troubleshooting Playbook

If something fails, diagnose **one layer at a time**:

| Symptom | Check in Order |
| :--- | :--- |
| **SSH times out** | 1. Confirm EC2 is `running` and has a Public IP. 2. Check `cetc-opsboard-sg` allows TCP `22` from your current IP (home IPs can change!). |
| **`aws ecr get-login-password` returns `AccessDenied`** | 1. Run `aws sts get-caller-identity` — confirm `cetc-opsboard-ec2-ecr-role` is attached. 2. Check `cetc-opsboard-ecr-pull-policy` ARN region & account ID. |
| **`docker compose pull` fails with `manifest unknown`** | Confirm `<IMAGE_TAG>` matches the exact 7-char tag in Amazon ECR and `ECR_REGISTRY` in `.env` has no trailing slash. |
| **Browser cannot reach `http://<EC2_PUBLIC_IP>`** | 1. Run `docker compose -f compose.prod.yaml ps` on EC2. 2. Test `curl http://localhost/health` on EC2. 3. Check `cetc-opsboard-sg` allows TCP `80` from `0.0.0.0/0`. |
| **UI shows `DB: unreachable`** | 1. Run `docker compose -f compose.prod.yaml logs api db`. 2. Confirm `POSTGRES_PASSWORD` in `.env` matches what `db` initialized with (if you changed `.env` after creating `db_data`, Postgres keeps the original password unless the volume is recreated). |

---

**Next:** When finished with the lab, complete [Guide 4 — Mandatory AWS Cleanup Checklist](04-cleanup-checklist.md).
