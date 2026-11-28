# CETC OpsBoard — DevOps Zero to Hero Fullstack Capstone

A hands-on, industry-standard fullstack DevOps project for the **Cutting Edge Technologies Consulting (CETC) DevOps Zero to Hero Programme**.

This project brings together everything you have learned across **Linux, Networking, Bash, Python, Git & GitHub, AWS Cloud Foundations, CI/CD Pipelines, Artifact Management, Docker, and Docker Compose**.

---

## Architecture Overview

We follow the **"Build Once, Promote Many"** release principle:
- **Locally**, you build and test containers from source code using `compose.yaml`.
- **In CI/CD (GitHub Actions)**, Pull Requests are gated by automated `pytest` tests and Docker build validation. Merging to `main` builds immutable images tagged with the Git commit SHA and pushes them to **Amazon ECR**.
- **On AWS EC2 (Production)**, **no source code is cloned and no images are built**. EC2 uses an **IAM Role (Instance Profile)** to pull the exact immutable images from **Amazon ECR** and orchestrates the 3-tier stack using `compose.prod.yaml`.

```text
Developer Laptop (Git + Docker Compose Local Dev)
        │
        ▼  Pull Request -> main (GitHub Actions CI Quality Gate: pytest + docker build)
        ▼  Merge to main        (Build Once -> Tag with Git SHA -> Push to Amazon ECR)
  ┌─────────────────────────┐
  │       Amazon ECR        │  cetc-opsboard-api:<sha>
  │  (Private Image Store)  │  cetc-opsboard-frontend:<sha>
  └───────────┬─────────────┘
              │  docker compose pull (authenticated via EC2 IAM Role — no static keys!)
              ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │  AWS EC2 Instance (Ubuntu, t3.micro, SG: 22 from My IP, 80 public)  │
  │  /opt/opsboard/compose.prod.yaml  +  .env                           │
  │                                                                     │
  │   ┌──────────────────┐   ┌──────────────────┐   ┌────────────────┐  │
  │   │ frontend (Nginx) │──▶│ api (Flask/WSGI) │──▶│ db (Postgres16)│  │
  │   │  Host :80 -> :80 │   │  Internal :5000  │   │ Internal :5432 │  │
  │   └──────────────────┘   └──────────────────┘   │ Volume: db_data│  │
  │                                                 └────────────────┘  │
  │              Private Docker Bridge Network (app-network)            │
  └─────────────────────────────────────────────────────────────────────┘
```

---

## Repository Structure

```text
cetc-lab-project/
├── backend/
│   ├── app.py                   # Flask API (/, /health, /db-health, /api/incidents CRUD)
│   ├── test_app.py              # Automated pytest unit & API tests
│   ├── requirements.txt         # Pinned Python dependencies
│   ├── Dockerfile               # Optimised, layer-cached, non-root Python 3.12-slim image
│   └── .dockerignore
├── frontend/
│   ├── index.html               # CETC OpsBoard UI
│   ├── style.css
│   ├── app.js
│   ├── nginx.conf               # Static file server + reverse proxy (/api/, /health, /db-health -> api:5000)
│   ├── Dockerfile               # Lightweight nginx:1.27-alpine image
│   └── .dockerignore
├── scripts/
│   ├── ec2-bootstrap.sh         # EC2 User Data script (installs Docker, Compose v2, AWS CLI v2)
│   ├── deploy-ec2.sh            # Pulls immutable ECR images via EC2 IAM Role and deploys stack
│   └── smoke-test.sh            # Post-deploy HTTP & CRUD verification script
├── .github/workflows/ci.yml     # PR quality gate + Build-Once-to-ECR pipeline
├── compose.yaml                 # Local development stack (builds from source)
├── compose.prod.yaml            # Production EC2 stack (pulls from ECR — zero builds)
├── .env.example                 # Safe environment variable template (never commit .env!)
└── docs/
    ├── 01-local-and-ci-guide.md
    ├── 02-aws-setup-guide.md
    ├── 03-ec2-deploy-and-verify.md
    └── 04-cleanup-checklist.md
```

---

## Step-by-Step Student Guides

Follow the four guides in order:

1. **[Guide 1 — Local Docker Compose & CI Quality Gate](docs/01-local-and-ci-guide.md)**
   - Run the fullstack app locally (`docker compose up --build -d`), verify database persistence, and test Pull Request gatekeeping in GitHub Actions.
2. **[Guide 2 — Manual AWS Console Resource Setup](docs/02-aws-setup-guide.md)**
   - Create your AWS resources manually (before learning IaC): Budget alert, Amazon ECR repositories, least-privilege IAM Role for EC2, least-privilege IAM policy for GitHub Actions, Security Group, and EC2 instance with User Data.
3. **[Guide 3 — Production Deployment on EC2 (Pull from ECR)](docs/03-ec2-deploy-and-verify.md)**
   - Copy only the runtime compose & deployment files to EC2, authenticate to ECR using the EC2 IAM Role, deploy an immutable image tag, verify live traffic & DB persistence, promote a new release, and practice instant rollback.
4. **[Guide 4 — Mandatory AWS Cleanup Checklist](docs/04-cleanup-checklist.md)**
   - Tear down all lab resources safely and verify zero unexpected billing in Cost Explorer.

---

## Safety Rules (Read Before Starting)

1. **Never commit secrets**: Never commit `.env`, `.pem` key pairs, AWS access keys, or database passwords to Git.
2. **Tag every AWS resource**: Use `Project = cetc-lab` on every resource you create in AWS.
3. **Always clean up**: Follow [Guide 4](docs/04-cleanup-checklist.md) as soon as you finish your lab.
