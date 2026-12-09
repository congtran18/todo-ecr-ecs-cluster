# Task Manager on AWS ECS Fargate

[![CI](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml)
![Node.js](https://img.shields.io/badge/Node.js-26_LTS-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-AWS_IaC-5835CC?logo=terraform&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECS_Fargate_%2B_RDS-FF9900?logo=amazonwebservices&logoColor=white)

A task manager API and web UI on Express 5, deployed to AWS: a VPC with three subnet tiers, ECS Fargate behind an ALB, RDS MySQL with a managed password, ECR with immutable tags, and a GitHub Actions pipeline that signs in with OIDC.

---

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTP or HTTPS| ALB[ALB<br/>public subnets]
  ALB -->|port 3000| T[ECS tasks<br/>private subnets]
  T -->|port 3306| DB[(RDS MySQL<br/>database subnets)]
  T -->|egress| NAT[NAT gateway]
  T -.->|password| SM[Secrets Manager]
  T -.->|logs| CW[CloudWatch Logs]
  GH[GitHub Actions] -->|OIDC| IAM[Deploy role]
  GH -->|push image| ECR[ECR]
  IAM -->|register and update| ECS[ECS service]
```

| Tier | Subnets | Reachable from | Holds |
|---|---|---|---|
| Public | ALB, NAT gateway | Internet (80, 443) | Load balancer |
| Private | ECS tasks | ALB only (port 3000) | Application |
| Database | RDS | Tasks only (port 3306) | Data |

The app itself has no AWS permissions. Its task role is empty. Only the execution role can read the database secret, and only for pulling the password at start.

---

## Local Setup & Tests

```bash
npm ci
npm test            # unit and API tests on SQLite, no network
npm run test:mysql  # the same API spec against a MySQL server (MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DB)
npm start           # http://localhost:3000
```

Requires Node.js 24 or newer. The image and CI use Node 26, and CI also runs the tests on 24. `node:sqlite` is available from Node 22.13.

API, error contract and graceful shutdown are documented in the [API section](#api) and [Shutdown](#shutdown).

### API

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| `GET` | `/health` | none | `200 {"status":"ok"}` | none |
| `GET` | `/items` | none | `200` array of items | none |
| `POST` | `/items` | `{"name": "..."}` | `200` the new item | `400` when the name is missing, blank, or over 255 characters |
| `PUT` | `/items/:id` | `{"name": "...", "completed": true}` | `200` the updated item | `400` for a bad body, `404` when no item has that id |
| `DELETE` | `/items/:id` | none | `200` | none. Deleting an unknown id also returns `200` |

Every error is JSON: `{"error": "..."}`. Malformed JSON returns `400`, a body over 10 kB returns `413`, and an unknown route returns `404`. Server errors return `500` with a generic message, and the details go to the server log.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `SQLITE_DB_LOCATION` | `/etc/todos/todo.db` | SQLite file. Used when `MYSQL_HOST` is unset |
| `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DB` | unset | Switches storage to MySQL. Each has a `_FILE` variant for secret files. Values read from files are trimmed |

### Shutdown

On SIGTERM or SIGINT the process stops accepting connections, finishes in-flight requests, closes the database, and exits with code 0. After 10 seconds it exits with code 1. ECS allows 30 seconds by default, and the task definition sets `stopTimeout` to 30.

---

## Infrastructure

Terraform lives in [`infra/`](infra/). Every resource name starts with `task-manager-prod`.

| File | Creates |
|---|---|
| `network.tf` | VPC (`terraform-aws-modules/vpc` 6.9.0), three subnet tiers in two AZs, NAT gateway, and the chained security groups |
| `database.tf` | RDS MySQL 8.4, encrypted, with a managed master password in Secrets Manager |
| `ecr.tf` | Repository with immutable tags, scan on push, and a 30-image lifecycle rule |
| `ecs.tf` | Cluster with Container Insights, Fargate task definition, service with a deployment circuit breaker, CPU autoscaling |
| `alb.tf` | Application Load Balancer, target group with a `/health` check, and HTTP or HTTPS listeners |
| `iam.tf` | Execution role, GitHub OIDC provider, and the deploy role |
| `monitoring.tf` | Alarms for ALB 5xx, unhealthy targets, ECS CPU, RDS CPU, and RDS free storage. Optional email |
| `removed.tf` | Drops the old Jenkins host from state without deleting it (ADR-6) |

Decisions and their costs are in [`docs/decisions.md`](docs/decisions.md).

### First deployment

Each step is run once, in order.

1. **Create the state bucket** in your account, with versioning, default encryption, and public access blocked. Terraform does not create this bucket itself.
2. **Configure the backend:**
   ```bash
   cd infra
   cp backend.hcl.example backend.hcl        # set the bucket name
   terraform init -backend-config=backend.hcl
   ```
3. **Create the registry first.** A full apply needs an image that exists:
   ```bash
   terraform apply -target=aws_ecr_repository.app -var image_uri=unused
   ```
4. **Push the first image** with the SHA of the commit you are deploying:
   ```bash
   REGISTRY=$(terraform output -raw ecr_repository_url | cut -d/ -f1)
   aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin "$REGISTRY"
   docker build -t "$(terraform output -raw ecr_repository_url):$(git rev-parse HEAD)" ..
   docker push "$(terraform output -raw ecr_repository_url):$(git rev-parse HEAD)"
   ```
5. **Apply everything:**
   ```bash
   terraform apply -var image_uri="$(terraform output -raw ecr_repository_url):$(git rev-parse HEAD)" \
     -var alarm_email=you@example.com
   ```
   Pass `-var acm_certificate_arn=...` as well when you have a certificate.
6. **Configure GitHub.** Create an environment named `production` and add these, then run the deploy workflow:

   | Name | Kind | Set to |
   |---|---|---|
   | `AWS_DEPLOY_ROLE_ARN` | environment variable | `terraform output -raw github_deploy_role_arn` |
   | `AWS_REGION` | environment variable | `us-east-1` |
   | `ECR_REPOSITORY` | environment variable | `task-manager` |
   | `ECS_CLUSTER` | environment variable | `task-manager-prod` |
   | `ECS_SERVICE` | environment variable | `task-manager-prod` |
   | `ECS_TASK_FAMILY` | environment variable | `task-manager-prod` |
   | `AWS_DEPLOY_ENABLED` | **repository** variable | `true` |

   Also add a required reviewer to the `production` environment. Without one, every green CI run on `main` deploys.

   The deploy job's `if` reads `AWS_DEPLOY_ENABLED` before the environment is applied, so that one must be a repository variable.

### Destroying the stack

Deletion protection is on by default for the database (`db_deletion_protection`). To tear the stack down:

```bash
terraform apply -var db_deletion_protection=false -var image_uri=unused   # turns protection off
terraform destroy -var image_uri=unused
```

The database keeps a final snapshot named `task-manager-prod-mysql-final`. Delete it by hand when you no longer need it. The Jenkins host from the old setup is not touched by `destroy`. Remove it in the console if it still exists.

---

## Delivery

| Workflow | Trigger | What it does |
|---|---|---|
| `node.js.yml` (CI) | Push or pull request to `main` | Tests on Node 24 and 26, `npm audit`, the app spec against MySQL 8.4, an image smoke test, and `terraform validate` |
| `deploy.yml` | CI succeeds on `main` | Builds and pushes the image tagged with the commit SHA, registers a new task definition revision, and waits for the service to become stable. ECS rolls back if the new tasks fail their health checks |

The deploy job assumes the role through OIDC for the `production` environment. It holds no static AWS keys.

---

## Operating

| Signal | Source | Next Action |
|---|---|---|
| ALB 5xx above 5 in 5 minutes, twice | `task-manager-prod-alb-5xx` alarm | Open the target group's logs in CloudWatch, then check the last deploy |
| A task fails its health check for 3 minutes | `task-manager-prod-unhealthy-targets` alarm | Read the task's stopped reason in the ECS console. Circuit breaker rolls back a failed deploy automatically |
| CPU above 85% for 10 minutes | `task-manager-prod-ecs-cpu` alarm | Autoscaling adds tasks up to `max_capacity`. Raise it if the alarm keeps firing |
| Database CPU or storage | `task-manager-prod-db-cpu`, `-db-storage` alarms | Raise `db_instance_class` or `max_allocated_storage` |

Logs are in CloudWatch Logs group `/ecs/task-manager-prod`, kept for 30 days.

---

## Costs

Every resource below bills while it exists. The NAT gateway, ALB, and RDS instance bill by the hour even when no one uses them. Price the stack with the AWS Pricing Calculator before the first apply. This README does not state prices, because they were not checked against the current price list.

| Resource | Bills by | Setting that changes it |
|---|---|---|
| NAT gateway | Hour plus data processed | `single_nat_gateway` |
| Application Load Balancer | Hour plus capacity units | Fixed |
| Fargate tasks | vCPU and GB per hour | `task_cpu`, `task_memory`, `min_capacity`, `max_capacity` |
| RDS instance and storage | Hour, GB-month, backups | `db_instance_class`, `db_multi_az` |
| ECR storage | GB-month | Lifecycle rule keeps 30 images |
| CloudWatch Logs, alarms, Container Insights | GB ingested, alarm count | `retention_in_days` is 30 |
| Secrets Manager | Per secret per month | One secret |

---

## Known gaps

| Gap | Why it matters | Next Action |
|---|---|---|
| The UI loads React and Babel in the browser | Slower first load and a larger attack surface than a build step | Move the UI to a Vite build, and keep the API unchanged |
| One NAT gateway by default | An AZ outage cuts off outbound traffic from the tasks | Set `single_nat_gateway = false` when availability matters more than cost |
| HTTP by default | Traffic is not encrypted without a certificate | Set `acm_certificate_arn` once a domain is in place |
| Terraform is verified only with `validate` here | No AWS account was available, so `plan` and `apply` have not run | Run `plan` against the account, then `apply` |
| Image is not scanned in CI | Vulnerabilities in the base image go unnoticed | ECR scans on push, so review the findings after each deploy. Add Trivy to CI if you want failures on high severity |

---

## License

Apache-2.0. See [LICENSE](LICENSE).
