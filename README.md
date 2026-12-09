# Task Manager on AWS ECS Fargate

[![CI](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml)
![Node.js](https://img.shields.io/badge/Node.js-26_LTS-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-AWS_IaC-5835CC?logo=terraform&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECR_%2B_ECS_Fargate-FF9900?logo=amazonwebservices&logoColor=white)

A containerized Node.js/Express task manager with a small web UI. It stores tasks in SQLite (default) or MySQL, and ships with Terraform for the Jenkins host, a GitHub Actions CI pipeline, and an ECS Fargate task definition.

---

## Architecture Overview

1. **Application (`src/`, `Dockerfile`):**
   - Express 5 REST API: `GET /health`, `GET /items`, `POST /items`, `PUT /items/:id`, `DELETE /items/:id`.
   - Storage: SQLite through the built-in `node:sqlite` module (no native addon), or MySQL through `mysql2` when `MYSQL_HOST` is set.
   - The image is `node:26-alpine`. It runs as the non-root `node` user, runs `node` directly so SIGTERM shuts it down cleanly, and has a `/health` Docker healthcheck.
2. **Infrastructure as Code (`main.tf`, `variables.tf`, `provider.tf`, `output.tf`):**
   - Creates a security group, an IAM role with instance profile, and an EC2 Jenkins host with Docker and AWS CLI v2.
   - `task_definition.json` is a template for the ECS Fargate task. The ECR repository, the ECS cluster, and the service are not created by this Terraform code. Create them in AWS first, or add them to `main.tf`.
3. **CI and delivery:**
   - `.github/workflows/node.js.yml` runs on every push and pull request to `main`: tests on Node 24 and 26, a production `npm audit`, a Docker build with a `/health` smoke test, and `terraform validate`.
   - `Jenkinsfile` is the older delivery path: build, push to ECR, and `aws ecs update-service`. It still has a placeholder ECR registry and the old names, so review it before use.

---

## Local Setup & Tests

```bash
npm ci
npm test
npm start
```

Requires Node.js 24 or newer, because `node:sqlite` is built in from 22.13 and this code targets the current LTS line. The server listens on `http://localhost:3000`, and the health endpoint is `GET /health`.

Configuration, all optional:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `SQLITE_DB_LOCATION` | `/etc/todos/todo.db` | SQLite file path. Used when `MYSQL_HOST` is unset |
| `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DB` | unset | Switches storage to MySQL. Each also has a `_FILE` variant that reads the value from a file, for Docker or Kubernetes secrets |

---

## Terraform Configuration

Copy the example variables file before customizing credentials (never commit `*.tfvars`):

```bash
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
```

Pinned providers: AWS `~> 6.75` and GitHub `~> 6.13`. Terraform `>= 1.9.0`. `terraform validate` runs in CI.

Review before applying. The Jenkins role currently has `AdministratorAccess`, and the security group opens SSH and Jenkins to `0.0.0.0/0`. Both are kept as they were, so the existing pipeline still works. Narrow them once the pipeline's real permissions are known.

---

## License

Apache-2.0. See [LICENSE](LICENSE).
