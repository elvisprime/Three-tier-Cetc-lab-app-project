# Guide 4 — Mandatory AWS Cleanup Checklist

**Application Load Balancers and EBS volumes bill even when idle.** Complete **every row** below in order as soon as you finish the lab.

---

## Teardown Checklist (Follow This Exact Order)

| # | Resource | Where to Check in AWS Console | Action | Done? |
| :--- | :--- | :--- | :--- | :---: |
| 1 | **Application Load Balancer** | **EC2 -> Load Balancers** | Delete `cetc-opsboard-alb` *(stops hourly ALB charges)*. | [ ] |
| 2 | **Target Group** | **EC2 -> Target Groups** | Delete `cetc-opsboard-tg`. | [ ] |
| 3 | **EC2 Instance** | **EC2 -> Instances** | **Terminate** `cetc-opsboard-prod` *(Stop is NOT enough!)*. | [ ] |
| 4 | **EBS Volumes** | **EC2 -> Volumes** | Confirm no `available` volumes remain. | [ ] |
| 5 | **Security Groups** | **EC2 -> Security Groups** | Delete `cetc-opsboard-app-sg` first, then `cetc-opsboard-alb-sg`. | [ ] |
| 6 | **Custom VPC & Networking** | **VPC -> Subnets / Route Tables / Internet Gateways / Your VPCs** | Delete `cetc-opsboard-public-a` & `cetc-opsboard-public-b`, delete `cetc-opsboard-public-rt`, detach & delete `cetc-opsboard-igw`, then delete `cetc-opsboard-vpc`. | [ ] |
| 7 | **Key Pair** | **EC2 -> Key Pairs** | Delete `cetc-opsboard-key` and remove the `.pem` file if no longer needed. | [ ] |
| 8 | **Amazon ECR Repositories** | **ECR -> Repositories** | Force-delete `cetc-opsboard-api` and `cetc-opsboard-frontend`. | [ ] |
| 9 | **IAM Role, User & Policies** | **IAM -> Roles / Users / Policies** | Delete role `cetc-opsboard-ec2-ecr-role`, user `cetc-opsboard-ci-pusher`, and policies `cetc-opsboard-ecr-pull-policy` & `cetc-opsboard-ecr-push-policy`. | [ ] |
| 10 | **GitHub Secrets** | **GitHub Repo -> Settings -> Secrets** | Remove `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION`. | [ ] |

---

## Final Billing Verification (Next Day)

1. Open **AWS Billing and Cost Management -> Cost Explorer**.
2. Group by **Service** and filter by **Tag: `Project = cetc-lab`**.
3. Confirm no ongoing EC2, ELB, EBS, or ECR charges appear.
