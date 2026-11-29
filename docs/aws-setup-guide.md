# CETC OpsBoard - Complete AWS Console Setup, Automated Deployment & Cleanup Guide

Everything you need to provision manually in the **AWS Management Console** (before IaC), connect GitHub Actions for **100% automated CI/CD deployment**, verify the live app via the **ALB**, and clean up safely afterward.

> **Rules:** Stay in **one AWS Region** (e.g., `us-east-1`) for every step, tag every resource `Project = cetc-lab`, and run the Cleanup Checklist at the end so the ALB does not keep billing.

---

## Step 1 - Custom VPC, 2 Public Subnets, IGW & Route Table (**VPC Console**)

1. **Create VPC:**
   - **VPC -> Your VPCs -> Create VPC** -> **VPC only**
   - Name: `cetc-opsboard-vpc` | IPv4 CIDR: `10.0.0.0/16` | Tag: `Project = cetc-lab` -> **Create VPC**.
   - Select `cetc-opsboard-vpc` -> **Actions -> Edit VPC settings** -> enable **DNS hostnames** and **DNS resolution** -> **Save**.
2. **Create 2 Subnets in 2 AZs** (**VPC -> Subnets -> Create subnet**, VPC: `cetc-opsboard-vpc`, Tag: `Project = cetc-lab`):
   - `cetc-opsboard-public-a` | 1st AZ (e.g. `us-east-1a`) | `10.0.1.0/24`
   - `cetc-opsboard-public-b` | 2nd AZ (e.g. `us-east-1b`) | `10.0.2.0/24`
   - Select `cetc-opsboard-public-a` -> **Actions -> Edit subnet settings** -> check **Enable auto-assign public IPv4 address** -> **Save**.
3. **Create & Attach Internet Gateway:**
   - **VPC -> Internet gateways -> Create internet gateway** -> Name: `cetc-opsboard-igw` | Tag: `Project = cetc-lab` -> **Create**.
   - **Actions -> Attach to VPC** -> `cetc-opsboard-vpc` -> **Attach**.
4. **Create Public Route Table & Associate Both Subnets:**
   - **VPC -> Route tables -> Create route table** -> Name: `cetc-opsboard-public-rt` | VPC: `cetc-opsboard-vpc` -> **Create**.
   - **Routes -> Edit routes -> Add route:** `0.0.0.0/0` -> `Internet Gateway` (`cetc-opsboard-igw`) -> **Save changes**.
   - **Subnet associations -> Edit subnet associations:** select **both** `cetc-opsboard-public-a` and `cetc-opsboard-public-b` -> **Save**.

---

## Step 2 - Create 2 Private Amazon ECR Repositories (**ECR Console**)

1. **ECR -> Repositories -> Create repository**:
   - Visibility: `Private` | Name: `cetc-opsboard-api` | Tag immutability: **`Immutable`** | Tag: `Project = cetc-lab` -> **Create**.
2. Repeat for **`cetc-opsboard-frontend`** (`Private`, **`Immutable`**, Tag: `Project = cetc-lab`).
3. Write down your **12-digit AWS Account ID**.

---

## Step 3 - Create IAM Role for EC2 (ECR Pull + SSM Agent) (**IAM Console**)

1. **IAM -> Policies -> Create policy -> JSON tab** (replace `REGION` and `ACCOUNT_ID`):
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
   Name it `cetc-opsboard-ecr-pull-policy`, tag `Project = cetc-lab` -> **Create policy**.
2. **IAM -> Roles -> Create role**:
   - Trusted entity: `AWS service` | Use case: `EC2` -> **Next**.
   - Attach **TWO** policies:
     1. `cetc-opsboard-ecr-pull-policy` *(pulls images from ECR with zero static keys)*
     2. `AmazonSSMManagedInstanceCore` *(lets GitHub Actions deploy automatically to EC2 without opening SSH port 22 to the internet!)*
   - Name: `cetc-opsboard-ec2-ecr-role`, tag `Project = cetc-lab` -> **Create role**.

---

## Step 4 - Create Scoped IAM User for GitHub Actions (ECR Push + SSM Deploy) (**IAM Console**)

1. **IAM -> Policies -> Create policy -> JSON tab** (replace `REGION` and `ACCOUNT_ID`):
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
           "ecr:BatchGetImage",
           "ecr:GetDownloadUrlForLayer",
           "ecr:CompleteLayerUpload",
           "ecr:InitiateLayerUpload",
           "ecr:PutImage",
           "ecr:UploadLayerPart"
         ],
         "Resource": [
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-api",
           "arn:aws:ecr:REGION:ACCOUNT_ID:repository/cetc-opsboard-frontend"
         ]
       },
       {
         "Sid": "SSMDeployToEC2",
         "Effect": "Allow",
         "Action": [
           "ssm:SendCommand",
           "ssm:GetCommandInvocation"
         ],
         "Resource": [
           "arn:aws:ec2:REGION:ACCOUNT_ID:instance/*",
           "arn:aws:ssm:REGION::document/AWS-RunShellScript",
           "arn:aws:ssm:REGION:ACCOUNT_ID:*"
         ]
       }
     ]
   }
   ```
   Name it `cetc-opsboard-ci-deploy-policy`, tag `Project = cetc-lab` -> **Create policy**.
2. **IAM -> Users -> Create user**:
   - Name: `cetc-opsboard-ci-pusher` (leave Console access unchecked) -> **Attach policies directly** -> select `cetc-opsboard-ci-deploy-policy` -> **Create user**.
3. Open `cetc-opsboard-ci-pusher` -> **Security credentials -> Create access key** -> **Application running outside AWS** -> **Create access key**.
   - Copy **Access key ID** and **Secret access key**.

---

## Step 5 - Create Security Group Chain (**EC2 -> Security Groups**)

1. **`cetc-opsboard-alb-sg`** (VPC: `cetc-opsboard-vpc`, Tag: `Project = cetc-lab`):
   - Inbound: `HTTP` (TCP `80`) | Source: `Anywhere-IPv4` (`0.0.0.0/0`).
2. **`cetc-opsboard-app-sg`** (VPC: `cetc-opsboard-vpc`, Tag: `Project = cetc-lab`):
   - Inbound rule 1: `HTTP` (TCP `80`) | Source: **Custom -> `cetc-opsboard-alb-sg`** *(blocks direct internet access to port 80!)*.
   - Inbound rule 2: `SSH` (TCP `22`) | Source: **`My IP`** *(admin SSH from your IP only)*.
   - Outbound: leave default (All traffic).

---

## Step 6 - Launch EC2 Instance (**EC2 -> Launch instances**)

1. **Name:** `cetc-opsboard-prod` | Tag: `Project = cetc-lab`.
2. **AMI:** `Ubuntu Server 24.04 LTS (HVM)` (64-bit x86) | **Instance type:** `t3.micro`.
3. **Key pair:** Create `cetc-opsboard-key` (`RSA`, `.pem`) -> `chmod 400 ~/Downloads/cetc-opsboard-key.pem`.
4. **Network settings -> Edit:**
   - VPC: `cetc-opsboard-vpc` | Subnet: `cetc-opsboard-public-a` | Auto-assign public IP: `Enable`
   - Security group: **`cetc-opsboard-app-sg`**
5. **Storage:** `20 GiB gp3`.
6. **Advanced details:**
   - **IAM instance profile:** **`cetc-opsboard-ec2-ecr-role`**
   - **Metadata version:** `V2 only (token required)`
   - **User data:** paste the entire contents of `scripts/ec2-bootstrap.sh`.
7. Click **Launch instance**, wait ~2–3 minutes for `2/2 checks passed`, and copy the **Instance ID** (e.g., `i-0abc123def456789`) and **Public IPv4 address**.

---

## Step 7 - Create Target Group & Application Load Balancer (**EC2 -> Load Balancing**)

1. **Target Group (`cetc-opsboard-tg`):**
   - Target type: `Instances` | Protocol/Port: `HTTP` / `80` | VPC: `cetc-opsboard-vpc`
   - **Health check path:** **`/health`**
   - Register `cetc-opsboard-prod` on port `80` -> **Create target group**.
2. **Application Load Balancer (`cetc-opsboard-alb`):**
   - Scheme: `Internet-facing` | VPC: `cetc-opsboard-vpc` | Subnets: **both** `cetc-opsboard-public-a` and `cetc-opsboard-public-b`
   - Security group: **`cetc-opsboard-alb-sg`** (remove default SG)
   - Listener: `HTTP:80` -> Forward to **`cetc-opsboard-tg`**
   - Tag: `Project = cetc-lab` -> **Create load balancer**.
3. Wait ~2 minutes for **Active** state and copy the **ALB DNS name**.

---

## Step 8 - Add 5 GitHub Secrets & Watch Full Automated Deployment

1. In your GitHub repo -> **Settings -> Secrets and variables -> Actions -> New repository secret**, add:
   - `AWS_ACCESS_KEY_ID` — from Step 4
   - `AWS_SECRET_ACCESS_KEY` — from Step 4
   - `AWS_REGION` — e.g. `us-east-1`
   - `EC2_INSTANCE_ID` — from Step 6 (e.g. `i-0abc123def456789`)
   - `POSTGRES_PASSWORD` — any strong password (e.g. `OpsBoardProd2026!`)
2. Open the **Actions** tab -> click the latest **CETC OpsBoard CI/CD** run -> click **Re-run all jobs** (or push a commit to `main`).
3. Watch all 3 stages run automatically:
   - **1. Test & Validate Containers** (`pytest` + Compose + Dockerfiles)
   - **2. Build Once & Push to Amazon ECR** (immutable `:<sha>` images)
   - **3. Automated Deploy & Verify on EC2 (SSM)** (pulls from ECR via EC2 IAM Role, starts stack, runs `smoke-test.sh`)

---

## Step 9 - Verify Live Application & Security Controls

1. **Confirm ALB target is healthy:** **EC2 -> Target Groups -> `cetc-opsboard-tg` -> Targets** -> `cetc-opsboard-prod` = **`healthy`**.
2. **Open the live app via ALB DNS:** visit `http://<YOUR_ALB_DNS_NAME>` -> confirm **API: ok**, **DB: connected**, and your commit SHA version tag, then log an incident!
3. **Prove direct internet HTTP to EC2 is blocked:**
   ```bash
   curl --max-time 5 http://<EC2_PUBLIC_IP>   # MUST time out!
   ```
4. **Optional — SSH from your IP to inspect containers, dual-network isolation & persistence** *(see [README.md](../README.md#ec2-server-verification--ssh-testing-playbook) for the full 9-point SSH testing playbook)*:
   ```bash
   ssh -o IdentitiesOnly=yes -i ~/Downloads/cetc-opsboard-key.pem ubuntu@<EC2_PUBLIC_IP>
   cd /opt/opsboard
   docker compose -f compose.prod.yaml ps
   docker compose -f compose.prod.yaml exec frontend getent hosts db || echo "ISOLATED: frontend cannot reach db!"
   ```

---

## Step 10 - Mandatory AWS Cleanup Checklist (Stop All Billing)

Complete in this exact order immediately after testing:

1. **EC2 -> Load Balancers:** Delete `cetc-opsboard-alb`.
2. **EC2 -> Target Groups:** Delete `cetc-opsboard-tg`.
3. **EC2 -> Instances:** **Terminate** `cetc-opsboard-prod` (and confirm EBS volume is deleted).
4. **EC2 -> Security Groups:** Delete `cetc-opsboard-app-sg`, then `cetc-opsboard-alb-sg`.
5. **VPC:** Delete `cetc-opsboard-public-a` & `cetc-opsboard-public-b` -> delete `cetc-opsboard-public-rt` -> detach & delete `cetc-opsboard-igw` -> delete `cetc-opsboard-vpc`.
6. **EC2 -> Key Pairs:** Delete `cetc-opsboard-key`.
7. **ECR -> Repositories:** Force-delete `cetc-opsboard-api` and `cetc-opsboard-frontend`.
8. **IAM:** Delete role `cetc-opsboard-ec2-ecr-role`, user `cetc-opsboard-ci-pusher`, and policies `cetc-opsboard-ecr-pull-policy` & `cetc-opsboard-ci-deploy-policy`.
9. **GitHub Secrets:** Remove the 5 repository secrets if no longer needed.
10. **Next day:** Check **AWS Cost Explorer** (grouped by Service / Tag `Project = cetc-lab`) to verify zero ongoing charges.
