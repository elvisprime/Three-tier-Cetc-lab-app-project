# Guide 3 — Production Deployment on EC2 (SSH, ECR & ALB)

In this guide, you will trigger GitHub Actions to publish immutable images to **Amazon ECR**, copy only the runtime files to EC2 via `scp`, SSH in from your restricted IP, pull and run the stack with `compose.prod.yaml`, verify that direct internet HTTP access to EC2 is **blocked**, and access the live app through the **Application Load Balancer (ALB)**.

---

## Step 1 — Trigger the CI/CD Pipeline to Publish to ECR

1. Push your `main` branch (or merge a Pull Request into `main`) on GitHub.
2. Open the **Actions** tab and verify both jobs pass:
   - **Test & Validate Containers** (`pytest`, `compose.yaml` validation, Docker build check)
   - **Build Once & Push to Amazon ECR** (builds once, tags with 7-char Git commit SHA, pushes to ECR)
3. Open the workflow run summary and copy your 7-character **Immutable Image Tag** (e.g., `a1b2c3d`).

---

## Step 2 — Copy ONLY Runtime Files to EC2 via `scp` (No Source Code!)

From your **local laptop** inside `cetc-lab-project`:

```bash
scp -i ~/Downloads/cetc-opsboard-key.pem \
  compose.prod.yaml \
  .env.example \
  scripts/deploy-ec2.sh \
  scripts/smoke-test.sh \
  ubuntu@<EC2_PUBLIC_IP>:/opt/opsboard/
```
*(If `/opt/opsboard` doesn't exist yet, wait 30 seconds for User Data to finish and retry `scp`.)*

---

## Step 3 — SSH Into EC2 (Allowed From Your IP Only) & Deploy From ECR

1. Connect via SSH:
   ```bash
   ssh -i ~/Downloads/cetc-opsboard-key.pem ubuntu@<EC2_PUBLIC_IP>
   cd /opt/opsboard
   chmod +x deploy-ec2.sh smoke-test.sh
   ```

2. Verify Docker, Docker Compose, and the EC2 IAM Role (no `aws configure` needed!):
   ```bash
   docker --version
   docker compose version
   aws sts get-caller-identity
   ```
   Confirm the ARN contains `assumed-role/cetc-opsboard-ec2-ecr-role/...`.

3. Create and lock down `.env`:
   ```bash
   cp .env.example .env
   nano .env
   ```
   Fill in `POSTGRES_PASSWORD` (strong password), `AWS_REGION`, and `ECR_REGISTRY`, save, then run:
   ```bash
   chmod 600 .env
   ```

4. **Deploy your immutable image tag from Amazon ECR:**
   ```bash
   ./deploy-ec2.sh <YOUR_7_CHAR_IMAGE_TAG>
   ```

5. **Run the post-deploy smoke test on EC2:**
   ```bash
   ./smoke-test.sh http://localhost
   ```
   Confirm `ALL SMOKE TESTS PASSED!`.

6. **Verify Docker two-network isolation (`frontend` CANNOT reach `db`!):**
   ```bash
   # Should SUCCEED (api is on internal-net with db):
   docker compose -f compose.prod.yaml exec api python -c "import socket; print('api -> db:', socket.gethostbyname('db'))"

   # Should FAIL (frontend is ONLY on public-net — isolated from db!):
   docker compose -f compose.prod.yaml exec frontend getent hosts db || echo "ISOLATED: frontend cannot resolve db!"
   ```

---

## Step 4 — Verify ALB-Only Access & Database Persistence

1. **Prove EC2 port 80 is NOT directly accessible from the internet:**
   From your **laptop**, run:
   ```bash
   curl --max-time 5 http://<EC2_PUBLIC_IP>
   ```
   This **must time out** — proving `cetc-opsboard-app-sg` blocks direct internet traffic to port `80`!

2. **Check ALB Target Health:**
   - In the AWS Console, open **EC2 -> Target Groups -> `cetc-opsboard-tg` -> Targets**.
   - Confirm `cetc-opsboard-prod` shows **`healthy`** (proving the ALB's `/health` check succeeded via `alb-sg` -> `app-sg` -> Nginx -> Flask).

3. **Open the live app via the ALB DNS name in your browser:**
   ```text
   http://<YOUR_ALB_DNS_NAME>
   ```
   Confirm **API: ok**, **DB: connected**, and **`version: <IMAGE_TAG>`** appear in the top bar.

4. **Verify database persistence on EC2:**
   - Log an incident in the UI via the ALB URL.
   - On EC2, run:
     ```bash
     docker compose -f compose.prod.yaml down
     docker compose -f compose.prod.yaml up -d
     ```
   - Refresh `http://<YOUR_ALB_DNS_NAME>` — your incident survived container recreation!

---

## Step 5 — Layered Troubleshooting Playbook

| Symptom | Check in Order |
| :--- | :--- |
| **SSH times out** | 1. Confirm `cetc-opsboard-app-sg` allows TCP `22` from your current IP (home IPs change!). 2. Confirm `cetc-opsboard-public-rt` routes `0.0.0.0/0` to `cetc-opsboard-igw`. |
| **SSH says `Permission denied (publickey)`** | Check `chmod 400` on `.pem` file and confirm username is `ubuntu`. |
| **ALB returns `503 Service Temporarily Unavailable`** | Target is unhealthy: confirm `cetc-opsboard-tg` health check path is `/health`, `cetc-opsboard-app-sg` allows TCP `80` from `cetc-opsboard-alb-sg`, and `frontend` container is `Up`. |
| **ALB returns `502 Bad Gateway`** | Check `docker compose -f compose.prod.yaml logs frontend api` on EC2. |
| **Browser times out on ALB DNS** | Confirm `cetc-opsboard-alb-sg` allows TCP `80` from `0.0.0.0/0` and both public subnets are associated with `cetc-opsboard-public-rt`. |
| **`aws ecr get-login-password` AccessDenied** | Verify `cetc-opsboard-ecr-pull-policy` has the exact Region and Account ID ARNs for both ECR repos. |

---

**Next:** Complete [Guide 4 — Mandatory AWS Cleanup Checklist](04-cleanup-checklist.md) immediately after verifying to stop hourly ALB charges.
