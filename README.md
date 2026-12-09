# AWS ECS Fargate & ECR Deployment Pipeline (`todo-ecr-ecs-cluster`)

[![CI](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml)
![Terraform](https://img.shields.io/badge/Terraform-AWS_IaC-5835CC?logo=terraform&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Node_22_Alpine-2496ED?logo=docker&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECR_%2B_ECS_Fargate-FF9900?logo=amazonwebservices&logoColor=white)

A containerized Node.js/Express Todo service paired with **Terraform** infrastructure definitions and **Jenkins** / **GitHub Actions** pipelines to build Docker images, push to **Amazon ECR**, and deploy to **Amazon ECS (Fargate)**.

---

## Architecture Overview

```mermaid
flowchart LR
    Dev["Git Push / PR"] --> GHA["GitHub Actions (Jest CI)"]
    Dev --> J["Jenkins Controller (EC2 via Terraform)"]
    J --> D["Docker Build (Node 22 Alpine)"]
    D --> ECR["Amazon ECR"]
    ECR --> ECS["Amazon ECS Fargate"]
```

1. **Application Tier (`src/`, `Dockerfile`):**
   - Express REST API (`/items`, `/health`) backed by SQLite (local/container default) or MySQL (`mysql` adapter).
   - Multi-layer Alpine container running **Node.js 22** as a non-root `node` user with `/health` Docker healthchecks.
2. **Infrastructure as Code (`main.tf`, `variables.tf`, `provider.tf`, `output.tf`, `task_definition.json`):**
   - Provisions AWS IAM role + instance profile, VPC security groups, and an EC2 Jenkins controller configured with Docker and AWS CLI v2.
   - Defines an ECS Fargate task specification (`task_definition.json`).
3. **CI/CD Pipelines (`.github/workflows/node.js.yml`, `Jenkinsfile`, `docker.Jenkinsfile`):**
   - GitHub Actions runs Jest tests on Node 20 and Node 22 on every push/PR to `main`.
   - Jenkins builds the container image, authenticates with ECR, pushes the image tag, and triggers `aws ecs update-service --force-new-deployment`.

---

## Local Setup & Tests

```bash
npm ci
npm test
npm start
```

Server listens on `http://localhost:3000` (health endpoint at `GET /health`).

---

## Terraform Configuration

Copy the example variables file before customizing credentials (never commit `*.tfvars`):

```bash
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
```

---

## License

Apache-2.0 — see [LICENSE](LICENSE).
