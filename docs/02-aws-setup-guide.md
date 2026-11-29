# Guide 2 - Manual AWS Console Resource Setup (A–Z)

Because we have not covered Infrastructure as Code (Terraform / CloudFormation) yet, you will create every required AWS resource manually in the **AWS Management Console** using industry-standard layered security.

> **Important Safety & Cost Rules**
> - Work in **one AWS Region** (e.g., `us-east-1`) for the entire lab.
> - Tag every resource with `Project = cetc-lab`.
> - **Cost note:** An **Application Load Balancer** bills by the hour (~$0.0225/hr). Complete [Guide 4 - Cleanup Checklist](04-cleanup-checklist.md) immediately after verifying your deployment!

---

## Complete AWS Resources You Will Create

| # | AWS Service | Resource Name | Purpose |
| :--- | :--- | :--- | :--- |
| 1 | **VPC** | `cetc-opsboard-vpc` (`10.0.0.0/16`) | Custom isolated virtual network |
| 2 | **Subnets** | `cetc-opsboard-public-a` (`10.0.1.0/24`), `cetc-opsboard-public-b` (`10.0.2.0/24`) | Two AZs (required for an internet-facing ALB) |
| 3 | **IGW & Route Table** | `cetc-opsboard-igw`, `cetc-opsboard-public-rt` | Routes `0.0.0.0/0` to Internet Gateway |
| 4 | **Amazon ECR** | `cetc-opsboard-api`, `cetc-opsboard-frontend` | Private immutable container registries |
| 5 | **IAM Role (EC2)** | `cetc-opsboard-ec2-ecr-role` | Least-privilege ECR pull role attached to EC2 (no static AWS keys!) |
| 6 | **IAM User (CI)** | `cetc-opsboard-ci-pusher` | Scoped ECR-push identity for GitHub Actions |
| 7 | **Security Groups** | `cetc-opsboard-alb-sg`, `cetc-opsboard-app-sg` | `alb-sg`: HTTP `80` from `0.0.0.0/0`; `app-sg`: HTTP `80` **only from `alb-sg`** + SSH `22` **only from `My IP`** |
| 8 | **Key Pair & EC2** | `cetc-opsboard-key`, `cetc-opsboard-prod` | Ubuntu 24.04 `t3.micro` with User Data (`scripts/ec2-bootstrap.sh`) |
| 9 | **Target Group & ALB** | `cetc-opsboard-tg`, `cetc-opsboard-alb` | Internet-facing Layer-7 entry point with `/health` health check |

---

## Step 1 - Build the Custom VPC, 2 Subnets, IGW & Route Table

1. **Create VPC:**
   - **VPC -> Your VPCs -> Create VPC** -> **VPC only**
   - Name: `cetc-opsboard-vpc` | IPv4 CIDR: `10.0.0.0/16` | Tag: `Project = cetc-lab` -> **Create VPC**.
   - Select `cetc-opsboard-vpc` -> **Actions -> Edit VPC settings** -> check **Enable DNS hostnames** and **Enable DNS resolution** -> **Save**.

2. **Create 2 Public Subnets in 2 Different AZs** (**VPC -> Subnets -> Create subnet**, VPC: `cetc-opsboard-vpc`, Tag: `Project = cetc-lab`):
   - `cetc-opsboard-public-a` | AZ: **1st AZ** (e.g. `us-east-1a`) | CIDR: `10.0.1.0/24`
   - `cetc-opsboard-public-b` | AZ: **2nd AZ** (e.g. `us-east-1b`) | CIDR: `10.0.2.0/24`
   - Select `cetc-opsboard-public-a` -> **Actions -> Edit subnet settings** -> check **Enable auto-assign public IPv4 address** -> **Save**.

3. **Create & Attach Internet Gateway (IGW):**
   - **VPC -> Internet gateways -> Create internet gateway** -> Name: `cetc-opsboard-igw` | Tag: `Project = cetc-lab` -> **Create**.
   - **Actions -> Attach to VPC** -> select `cetc-opsboard-vpc` -> **Attach**.

4. **Create Public Route Table & Associate Both Subnets:**
   - **VPC -> Route tables -> Create route table** -> Name: `cetc-opsboard-public-rt` | VPC: `cetc-opsboard-vpc` -> **Create**.
   - **Routes -> Edit routes -> Add route:** Destination `0.0.0.0/0` -> Target `Internet Gateway` (`cetc-opsboard-igw`) -> **Save changes**.
   - **Subnet associations -> Edit subnet associations:** select **`cetc-opsboard-public-a`** and **`cetc-opsboard-public-b`** -> **Save**.

---

## Step 2 - Create Two Private Amazon ECR Repositories

1. **ECR -> Repositories -> Create repository**:
   - Visibility: `Private` | Name: `cetc-opsboard-api` | Tag immutability: `Enabled` | Tag: `Project = cetc-lab` -> **Create**.
2. Repeat for `cetc-opsboard-frontend` (`Private`, Tag immutability: `Enabled`, Tag: `Project = cetc-lab`).
3. Record your **ECR Registry URI** (e.g., `123456789012.dkr.ecr.us-east-1.amazonaws.com`) and **12-digit Account ID**.

---

## Step 3 - Create the IAM Role for EC2 (ECR Pull Only)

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
   Name it `cetc-opsboard-ecr-pull-policy` -> **Create policy**.
2. **IAM -> Roles -> Create role**:
   - Trusted entity: `AWS service` -> Use case: `EC2` -> **Next**.
   - Attach `cetc-opsboard-ecr-pull-policy` -> **Next**.
   - Name: `cetc-opsboard-ec2-ecr-role`, tag `Project = cetc-lab` -> **Create role**.

---

## Step 4 - Create Scoped CI Credentials for GitHub Actions (ECR Push Only)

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
   Name it `cetc-opsboard-ecr-push-policy` -> **Create policy**.
2. **IAM -> Users -> Create user**:
   - Name: `cetc-opsboard-ci-pusher` (no Console access) -> **Attach policies directly** -> select `cetc-opsboard-ecr-push-policy` -> **Create user**.
3. Open `cetc-opsboard-ci-pusher` -> **Security credentials -> Create access key** -> **Application running outside AWS** -> copy **Access key ID** and **Secret access key**.

---

## Step 5 - Add GitHub Repository Secrets

In GitHub -> **Settings -> Secrets and variables -> Actions -> New repository secret**, add:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION` (e.g., `us-east-1`)

---

## Step 6 - Create the Least-Privilege Security Group Chain

1. **ALB Security Group (`cetc-opsboard-alb-sg`):**
   - **EC2 -> Security Groups -> Create security group**
   - Name: `cetc-opsboard-alb-sg` | Description: `Public HTTP access to ALB` | VPC: **`cetc-opsboard-vpc`**
   - Inbound rule: `HTTP` (TCP `80`) | Source: `Anywhere-IPv4` (`0.0.0.0/0`)
   - Tag: `Project = cetc-lab` -> **Create**.

2. **Application Server Security Group (`cetc-opsboard-app-sg`):**
   - **EC2 -> Security Groups -> Create security group**
   - Name: `cetc-opsboard-app-sg` | Description: `HTTP 80 from ALB only; SSH 22 from My IP only` | VPC: **`cetc-opsboard-vpc`**
   - Inbound rules:
     1. `HTTP` (TCP `80`) | Source: **Custom -> select `cetc-opsboard-alb-sg`** *(security group reference — blocks direct internet access to port 80!)*
     2. `SSH` (TCP `22`) | Source: **`My IP`** *(never `0.0.0.0/0`!)*
   - **No port 5000! No port 5432!**
   - Leave Outbound at default (All traffic) -> Tag: `Project = cetc-lab` -> **Create**.

---

## Step 7 - Launch the EC2 Instance

1. **EC2 -> Instances -> Launch instances**:
   - **Name:** `cetc-opsboard-prod` | Tag: `Project = cetc-lab`
   - **AMI:** `Ubuntu Server 24.04 LTS (HVM)` (64-bit x86)
   - **Instance type:** `t3.micro`
   - **Key pair:** Click **Create new key pair** -> name it `cetc-opsboard-key` (`RSA`, `.pem`) -> download it and immediately restrict permissions on your laptop:
     ```bash
     chmod 400 ~/Downloads/cetc-opsboard-key.pem
     ```
   - **Network settings -> Edit:**
     - **VPC:** `cetc-opsboard-vpc`
     - **Subnet:** `cetc-opsboard-public-a`
     - **Auto-assign public IP:** `Enable` *(used strictly for your `My IP` SSH access; HTTP port 80 is blocked from the internet by `cetc-opsboard-app-sg`!)*
     - **Firewall:** Select existing security group -> **`cetc-opsboard-app-sg`**
   - **Storage:** `20 GiB gp3`
   - **Advanced details:**
     - **IAM instance profile:** **`cetc-opsboard-ec2-ecr-role`**
     - **IMDSv2:** `V2 only (token required)`
     - **User data:** Paste the entire contents of `scripts/ec2-bootstrap.sh`
2. Click **Launch instance**, wait ~2 minutes for status checks (`2/2 checks passed`), and note the instance's **Public IPv4 address** (for SSH/`scp`).

---

## Step 8 - Create Target Group & Application Load Balancer (ALB)

1. **Create Target Group:**
   - **EC2 -> Load Balancing -> Target Groups -> Create target group**
   - Target type: `Instances` | Name: `cetc-opsboard-tg` | Protocol / Port: `HTTP` / `80` | VPC: `cetc-opsboard-vpc`
   - **Health checks -> Health check path:** **`/health`**
   - Click **Next** -> select `cetc-opsboard-prod` -> click **Include as pending below** (Port `80`) -> **Create target group**.

2. **Create Application Load Balancer:**
   - **EC2 -> Load Balancing -> Load Balancers -> Create load balancer -> Application Load Balancer**
   - Name: `cetc-opsboard-alb` | Scheme: `Internet-facing` | IP address type: `IPv4`
   - **Network mapping:** VPC `cetc-opsboard-vpc` -> select **both AZs** (`cetc-opsboard-public-a` and `cetc-opsboard-public-b`)
   - **Security groups:** remove default SG, select **`cetc-opsboard-alb-sg`**
   - **Listeners and routing:** Protocol `HTTP`, Port `80` -> Forward to **`cetc-opsboard-tg`**
   - Tag: `Project = cetc-lab` -> **Create load balancer**.
3. Wait ~2 minutes for the ALB state to become **Active**, and copy its **DNS name** (e.g., `cetc-opsboard-alb-123456789.us-east-1.elb.amazonaws.com`).

---

**Next:** Proceed to [Guide 3 — Production Deployment on EC2 (SSH, ECR & ALB)](03-ec2-deploy-and-verify.md).
