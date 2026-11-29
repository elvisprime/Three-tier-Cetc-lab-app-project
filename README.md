# CETC OpsBoard — DevOps Zero to Hero Fullstack Capstone

A hands-on, industry-standard fullstack DevOps project for the **Cutting Edge Technologies Consulting (CETC) DevOps Zero to Hero Programme**.

This project brings together everything covered across **Linux, Networking, Bash, Python, Git & GitHub, AWS Cloud Foundations (Custom VPC, Subnets, IGW, Route Tables, ALB, Security Group Chains, IAM Roles, ECR, EC2), CI/CD Pipelines, Artifact Management, Docker, and Docker Compose**.

---

## Architecture Overview

We follow **Defense in Depth** and **"Build Once, Promote Many"**:

- **CI/CD (GitHub Actions):** Pull Requests run `pytest`, Compose validation, and Docker build checks (quality gate, no push). Merging to `main` builds immutable images tagged with the Git commit SHA and pushes them to **Amazon ECR**.
- **AWS Network Layer (Custom VPC `10.0.0.0/16` across 2 AZs):**
  - **Application Load Balancer (`cetc-opsboard-alb`)** in `cetc-opsboard-public-a` (`10.0.1.0/24`) and `cetc-opsboard-public-b` (`10.0.2.0/24`), with `cetc-opsboard-alb-sg` allowing `HTTP (80)` from `0.0.0.0/0`.
  - **EC2 Instance (`cetc-opsboard-prod`)** with `cetc-opsboard-app-sg` allowing:
    - `HTTP (80)` **ONLY from `cetc-opsboard-alb-sg`** (the web app is never directly reachable from the internet!).
    - `SSH (22)` **ONLY from `My IP`** (so you can SSH/`scp` securely from your own machine).
  - **IAM Role (`cetc-opsboard-ec2-ecr-role`)** attached to EC2 for least-privilege ECR image pulls (zero static AWS keys on the server).
- **Container Runtime Layer (Docker Compose on EC2 — Two Isolated Networks):**
  - **`public-net`:** Connects `frontend` (React 18 + Vite compiled via **multi-stage Docker build** and served by Nginx on port `80`) <-> `api` (Flask, port `5000`, no host port).
  - **`internal-net` (`internal: true`):** Connects `api` (Flask) <-> `db` (PostgreSQL 16, port `5432`, no host port, persistent volume `db_data`). `frontend` has **zero network path** to `db`.

```text
Internet Users (HTTP :80)                 Admin Laptop (SSH :22 from My IP ONLY)
      │                                                    │
      ▼                                                    │
┌──────────────────────────────────────────────────────────┼──────────────────┐
│ AWS Custom VPC (10.0.0.0/16) -> IGW                      │                  │
│                                                          │                  │
│  [ Application Load Balancer (Public A & B) ]            │                  │
│    alb-sg: TCP 80 from 0.0.0.0/0                         │                  │
│            │                                             │                  │
│            │ TCP 80 (ONLY from alb-sg)                   ▼ TCP 22 (My IP)   │
│            ▼                                                                │
│  ┌───────────────────────────────────────────────────────────────────────┐  │
│  │ EC2 Instance (cetc-opsboard-prod)                                     │  │
│  │ app-sg: TCP 80 from alb-sg ONLY | TCP 22 from My IP ONLY              │  │
│  │ IAM Role: ECR Pull (no static AWS keys!)                              │  │
│  │                                                                       │  │
│  │   ┌──────────────────┐  public-net   ┌──────────────────┐             │  │
│  │   │ frontend (Nginx) │──────────────▶│ api (Flask/WSGI) │             │  │
│  │   │  Host :80 -> :80 │               │  (no host port)  │             │  │
│  │   └──────────────────┘               └────────┬─────────┘             │  │
│  │                                               │ internal-net          │  │
│  │                                               ▼ (internal: true)      │  │
│  │                                      ┌──────────────────┐             │  │
│  │                                      │ db (Postgres 16) │             │  │
│  │                                      │  Volume: db_data │             │  │
│  │                                      └──────────────────┘             │  │
│  └───────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## Step-by-Step Student Guides

1. **[Guide 1 — Local Docker Compose & CI Quality Gate](docs/01-local-and-ci-guide.md)**
2. **[Guide 2 — Manual AWS Console Resource Setup (A–Z)](docs/02-aws-setup-guide.md)**
3. **[Guide 3 — Production Deployment on EC2 (SSH, ECR & ALB)](docs/03-ec2-deploy-and-verify.md)**
4. **[Guide 4 — Mandatory AWS Cleanup Checklist](docs/04-cleanup-checklist.md)**
