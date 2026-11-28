# Guide 4 — Mandatory AWS Cleanup Checklist

Leftover cloud resources are the #1 cause of unexpected AWS bills. Complete **every row** below in your working Region as soon as you finish the lab.

---

## Teardown Checklist

| # | Resource | Where to Check in AWS Console | Action | Done? |
| :--- | :--- | :--- | :--- | :---: |
| 1 | **EC2 Instance** | **EC2 -> Instances** | Select `cetc-opsboard-prod` -> **Instance state -> Terminate instance** *(Stop is NOT enough; EBS still bills!)*. | [ ] |
| 2 | **EBS Volumes** | **EC2 -> Elastic Block Store -> Volumes** | Confirm the instance's root volume was deleted (no `available` volumes left behind). | [ ] |
| 3 | **Security Group** | **EC2 -> Security Groups** | Delete `cetc-opsboard-sg` (after instance is terminated). | [ ] |
| 4 | **Key Pair** | **EC2 -> Key Pairs** | Delete `cetc-opsboard-key` and remove the `.pem` file from your laptop if no longer needed. | [ ] |
| 5 | **Amazon ECR Repositories** | **ECR -> Repositories** | Delete `cetc-opsboard-api` and `cetc-opsboard-frontend` (force delete removes stored images). | [ ] |
| 6 | **IAM Role** | **IAM -> Roles** | Delete `cetc-opsboard-ec2-ecr-role`. | [ ] |
| 7 | **IAM User & Access Keys** | **IAM -> Users** | Delete `cetc-opsboard-ci-pusher` (this also revokes its access keys). | [ ] |
| 8 | **IAM Custom Policies** | **IAM -> Policies** (filter: Customer managed) | Delete `cetc-opsboard-ecr-pull-policy` and `cetc-opsboard-ecr-push-policy`. | [ ] |
| 9 | **GitHub Secrets** | **GitHub Repo -> Settings -> Secrets** | Remove `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION`. | [ ] |

---

## Final Billing Verification (Next Day)

1. Open **AWS Billing and Cost Management -> Cost Explorer**.
2. Filter or group by **Service** and by **Tag: `Project = cetc-lab`**.
3. Confirm no unexpected EC2, EBS, or ECR charges continue to accrue.
4. Keep your **AWS Budget** alert active for future labs!
