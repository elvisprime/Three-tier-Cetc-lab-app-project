# Guide 2 — Manual AWS Console Resource Setup

Since we have not covered Infrastructure as Code (Terraform / CloudFormation) yet, you will create every required AWS resource manually in the **AWS Management Console** using least-privilege security practices.

> **Important Safety Rules**
> - Work in **one AWS Region** for the entire lab (recommended: `us-east-1`) and write it down.
> - Tag every resource with `Project = cetc-lab`.
> - Never use the AWS root user for daily lab work; use your IAM administrator user.
> - Confirm you have an active **AWS Budget** alert before launching EC2.

---

## Summary of AWS Resources You Will Create

| # | AWS Service | Resource Name | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | **Amazon ECR** | `cetc-opsboard-api` | Private container registry for Flask API images |
| 2 | **Amazon ECR** | `cetc-opsboard-frontend` | Private container registry for Nginx frontend images |
| 3 | **IAM Policy** | `cetc-opsboard-ecr-pull-policy` | Least-privilege read-only ECR permissions for EC2 |
| 4 | **IAM Role** | `cetc-opsboard-ec2-ecr-role` | Instance Profile attached to EC2 (no static AWS keys on server!) |
| 5 | **IAM User & Policy** | `cetc-opsboard-ci-pusher` | Scoped CI identity allowing GitHub Actions to push to ECR only |
| 6 | **EC2 Security Group** | `cetc-opsboard-sg` | Firewall allowing SSH (`22`) from My IP and HTTP (`80`) from `0.0.0.0/0` |
| 7 | **EC2 Key Pair** | `cetc-opsboard-key` | `.pem` SSH key for connecting to EC2 |
| 8 | **Amazon EC2** | `cetc-opsboard-prod` | Ubuntu 24.04 LTS `t3.micro` running Docker Compose (pulls from ECR) |

---

## Step 1 — Create Two Private Amazon ECR Repositories

1. Open **Amazon ECR** in the AWS Console -> click **Repositories** -> **Create repository**.
2. Create the **API repository**:
   - **Visibility:** Private
   - **Repository name:** `cetc-opsboard-api`
   - **Tag immutability:** **Enabled** *(enforces immutable image tags!)*
   - **Tags:** Key `Project`, Value `cetc-lab`
   - Click **Create**.
3. Repeat to create the **Frontend repository**:
   - **Visibility:** Private
   - **Repository name:** `cetc-opsboard-frontend`
   - **Tag immutability:** **Enabled**
   - **Tags:** Key `Project`, Value `cetc-lab`
   - Click **Create**.
4. **Write down your ECR Registry URI** (the part before the `/`, e.g. `123456789012.dkr.ecr.us-east-1.amazonaws.com`) and your **AWS Account ID** (`123456789012`).

---

## Step 2 — Create the Least-Privilege IAM Role for EC2 (ECR Pull Only)

Your EC2 instance should **never** store long-term AWS access keys. Instead, attach an IAM Role so `aws ecr get-login-password` receives temporary credentials automatically.

1. Open **IAM** -> **Policies** -> **Create policy** -> switch to **JSON** tab.
2. Paste the policy below (replace `REGION` and `ACCOUNT_ID` with your values):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "ECRAuthToken",
         "Effect": "Allow",
         "Action": "ecr:GetAuthorizationToken",
         "Resource": "*"
       },
       {
         "Sid": "PullOpsBoardImagesOnly",
         "Effect": "Allow",
         "Action": [
           "ecr:BatchCheckLayerAvailability",
           "ecr:GetDownloadUrlForLayer",
           "ecr:BatchGetImage"
         ],
         "Resource": [
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-api",
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-frontend"
         ]
       }
     ]
   }
   ```
3. Click **Next**, name it `cetc-opsboard-ecr-pull-policy`, add tag `Project = cetc-lab`, and click **Create policy**.
4. Now go to **IAM** -> **Roles** -> **Create role**:
   - **Trusted entity type:** AWS service
   - **Use case:** **EC2**
   - Click **Next**.
   - Search for and attach `cetc-opsboard-ecr-pull-policy`.
   - Click **Next**, name the role `cetc-opsboard-ec2-ecr-role`, add tag `Project = cetc-lab`, and click **Create role**.

---

## Step 3 — Create Scoped CI Credentials for GitHub Actions (ECR Push Only)

GitHub Actions needs permission to push images **only** to your two ECR repositories — nothing else in your AWS account.

1. Open **IAM** -> **Policies** -> **Create policy** -> **JSON** tab.
2. Paste this least-privilege policy (replace `REGION` and `ACCOUNT_ID`):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Sid": "ECRAuthToken",
         "Effect": "Allow",
         "Action": "ecr:GetAuthorizationToken",
         "Resource": "*"
       },
       {
         "Sid": "PushOpsBoardImagesOnly",
         "Effect": "Allow",
         "Action": [
           "ecr:BatchCheckLayerAvailability",
           "ecr:CompleteLayerUpload",
           "ecr:InitiateLayerUpload",
           "ecr:PutImage",
           "ecr:UploadLayerPart"
         ],
         "Resource": [
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-api",
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-frontend"
         ]
       }
     ]
   }
   ```
3. Name it `cetc-opsboard-ecr-push-policy`, tag `Project = cetc-lab`, and create it.
4. Go to **IAM** -> **Users** -> **Create user**:
   - **User name:** `cetc-opsboard-ci-pusher`
   - Leave **Provide user access to the AWS Management Console** unchecked.
   - Click **Next** -> **Attach policies directly** -> select `cetc-opsboard-ecr-push-policy`.
   - Click **Next** -> **Create user**.
5. Open `cetc-opsboard-ci-pusher` -> **Security credentials** -> **Create access key**:
   - Select **Application running outside AWS** -> **Create access key**.
   - Keep this tab open for Step 4 (and remember to delete this user & key during cleanup!).

> **Industry Note (OIDC):** In production enterprises, teams use **GitHub OIDC Federation** (covered in CI/CD Module 7) instead of IAM user access keys so GitHub Actions assumes a short-lived IAM role with zero static keys.

---

## Step 4 — Add GitHub Repository Secrets

1. Open your GitHub repository -> **Settings** -> **Secrets and variables** -> **Actions** -> **New repository secret**.
2. Add the following **3 repository secrets**:
   - `AWS_ACCESS_KEY_ID` — Access key ID from Step 3
   - `AWS_SECRET_ACCESS_KEY` — Secret access key from Step 3
   - `AWS_REGION` — Your working region (e.g., `us-east-1`)

---

## Step 5 — Create the Security Group

1. Open **EC2** -> **Security Groups** -> **Create security group**.
2. Configure:
   - **Security group name:** `cetc-opsboard-sg`
   - **Description:** `Allow SSH from admin IP and HTTP 80 from internet`
   - **VPC:** Your default VPC (or your custom lab VPC's public subnet)
3. Add **Inbound rules**:
   - **Type:** `SSH` (TCP `22`) | **Source:** **My IP** *(never `0.0.0.0/0`!)*
   - **Type:** `HTTP` (TCP `80`) | **Source:** **Anywhere-IPv4** (`0.0.0.0/0`)
4. Leave **Outbound rules** at default (all outbound allowed — needed so EC2 can pull from ECR and Docker Hub).
5. Add tag `Project = cetc-lab` and click **Create security group**.

> Notice we do **NOT** open port `5000` (Flask) or port `5432` (PostgreSQL). Only Nginx on port `80` is reachable from the internet!

---

## Step 6 — Launch the EC2 Instance with User Data & IAM Role

1. Open **EC2** -> **Instances** -> **Launch instances**.
2. Configure:
   - **Name:** `cetc-opsboard-prod`
   - **Tags:** Add `Project = cetc-lab`
   - **AMI:** **Ubuntu Server 24.04 LTS (HVM)** (64-bit x86)
   - **Instance type:** `t3.micro` (or `t2.micro` if required by your account's free tier)
   - **Key pair:** Create a new key pair named `cetc-opsboard-key` (RSA, `.pem`) and save it safely. Set permissions immediately on your laptop:
     ```bash
     chmod 400 ~/Downloads/cetc-opsboard-key.pem
     ```
   - **Network settings:** Click **Edit** -> **Select existing security group** -> choose `cetc-opsboard-sg` (confirm **Auto-assign public IP** is **Enable**).
   - **Configure storage:** `20 GiB gp3` (gives comfortable space for Docker images).
3. Expand **Advanced details**:
   - **IAM instance profile:** Select **`cetc-opsboard-ec2-ecr-role`**
   - **Metadata accessible / IMDSv2:** Keep **V2 only (token required)**
   - **User data:** Open `scripts/ec2-bootstrap.sh` from this repo, copy its entire contents, and paste it into the **User data** box.
4. Click **Launch instance**.
5. Wait ~2–3 minutes for the instance status checks to pass (`2/2 checks passed`) and for the User Data script to finish installing Docker and AWS CLI.
6. Record your instance's **Public IPv4 address**.

---

**Next:** Proceed to [Guide 3 — Production Deployment on EC2 (Pull from ECR)](03-ec2-deploy-and-verify.md).
