#!/bin/bash
# EC2 User Data script for Ubuntu 22.04 / 24.04 LTS
# Installs Docker Engine, Docker Compose v2 plugin, AWS CLI v2, and prepares /opt/opsboard.
# Runs once as root on first boot. Logs are written to /var/log/cloud-init-output.log.

set -euo pipefail

export DEBIAN_FRONTEND=noninteractive

apt-get update -y
apt-get install -y ca-certificates curl gnupg unzip

# 1. Install Docker Engine & Docker Compose plugin from Docker's official repository
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list

apt-get update -y
apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

systemctl enable --now docker
usermod -aG docker ubuntu

# 2. Install AWS CLI v2 (uses the EC2 IAM Role — no static access keys needed!)
ARCH=$(uname -m)
if [ "$ARCH" = "aarch64" ]; then
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip" -o /tmp/awscliv2.zip
else
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o /tmp/awscliv2.zip
fi
unzip -q /tmp/awscliv2.zip -d /tmp
/tmp/aws/install
rm -rf /tmp/aws /tmp/awscliv2.zip

# 3. Create deployment directory owned by ubuntu (no source code lives here)
mkdir -p /opt/opsboard
chown -R ubuntu:ubuntu /opt/opsboard

echo "CETC OpsBoard EC2 bootstrap completed successfully."
