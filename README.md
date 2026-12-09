# Task Manager on AWS ECS Fargate

[![CI](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml)
[![CodeQL](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/codeql.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/codeql.yml)
![Node.js](https://img.shields.io/badge/Node.js-26_LTS-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-AWS_IaC-5835CC?logo=terraform&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECS_Fargate_%2B_RDS-FF9900?logo=amazonwebservices&logoColor=white)

A task manager API and web UI on Express 5, deployed to AWS: a VPC with three subnet tiers, ECS Fargate behind an ALB, RDS MySQL with a managed password and enforced TLS, ECR with immutable tags, and a GitHub Actions pipeline that signs in with OIDC.

---

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTP or HTTPS| ALB[ALB<br/>public subnets]
  ALB -->|port 3000| T[ECS tasks<br/>private subnets]
  T -->|port 3306, TLS| DB[(RDS MySQL<br/>database subnets)]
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
npm run build:ui    # rebuilds src/static/js/app.js from ui/app.jsx (commit the result)
npm test            # unit, HTTP and security tests on SQLite, no network
npm run test:mysql  # the API spec against a MySQL server (MYSQL_HOST, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DB)
npm start           # http://localhost:3000
```

Requires Node.js 24 or newer. The image and CI use Node 26, and CI also runs the tests on 24. `node:sqlite` is available from Node 22.13.

The UI is plain JSX in `ui/app.jsx`, compiled with esbuild into `src/static/js/app.js`. The browser runs no Babel and loads no third-party fonts or scripts. CI fails if the committed bundle does not match the source. The Lato 400 and 700 files in `src/static/css/fonts/` (Latin subset, SIL Open Font License) were copied from `@fontsource/lato` 5.3.1 and are served from this origin.

API, error contract and graceful shutdown are documented in the [API section](#api) and [Shutdown](#shutdown).

### API

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| `GET` | `/health` | none | `200 {"status":"ok"}` | none |
| `GET` | `/items` | none | `200` array of items | `429` over the rate limit |
| `POST` | `/items` | `{"name": "..."}` | `200` the new item | `400` when the name is missing, blank, or over 255 characters. `429` over the rate limit |
| `PUT` | `/items/:id` | `{"name": "...", "completed": true}` | `200` the updated item | `400` for a bad body, `404` when no item has that id, `429` over the rate limit |
| `DELETE` | `/items/:id` | none | `200` | `429` over the rate limit. Deleting an unknown id also returns `200` |

Every error is JSON: `{"error": "..."}`. Malformed JSON returns `400`, a body over 10 kB returns `413`, and an unknown route returns `404`. Server errors return `500` with a generic message, and the details go to the server log. The rate limit applies per client IP to the four `/items` routes.

### Configuration

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `SQLITE_DB_LOCATION` | `/etc/todos/todo.db` | SQLite file. Used when `MYSQL_HOST` is unset |
| `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DB` | unset | Switches storage to MySQL. Each has a `_FILE` variant for secret files. Values read from files are trimmed |
| `MYSQL_SSL_CA_FILE` | unset | Path to a CA bundle. When set, the connection uses TLS and the server certificate must verify against it. A missing file stops startup. The image ships the RDS bundle at `/app/certs/rds-global-bundle.pem` |
| `TRUST_PROXY_HOPS` | `0` | Number of proxies in front of the app. Set to `1` behind the ALB, so the rate limit sees the real client IP instead of the ALB's address. Any value other than a non-negative integer stops startup |
| `RATE_LIMIT_PER_MINUTE` | `120` | Requests per minute per client IP on the `/items` routes |

### Shutdown

On SIGTERM or SIGINT the process stops accepting connections, finishes in-flight requests, closes the database, and exits with code 0. After 10 seconds it exits with code 1. ECS allows 30 seconds by default, and the task definition sets `stopTimeout` to 30.

---

## Security

### Controls in place

| Control | Where it is set | Notes |
|---|---|---|
| Content Security Policy: `default-src 'self'`, no inline script, `frame-ancestors 'none'` | `src/app.js` (helmet) | The page loads only its own scripts, styles and fonts. `upgrade-insecure-requests` is off because the ALB serves HTTP |
| Rate limit on `/items` | `src/app.js` | 120 requests per minute per client, configurable. Works behind the ALB with `TRUST_PROXY_HOPS=1` |
| Request body limit and JSON-only errors | `src/app.js` | 10 kB body limit. No stack traces reach clients |
| Input validation | `src/validation.js`, `src/routes/` | Names are 1 to 255 characters, `completed` must be a boolean |
| Database TLS, enforced on both sides | `infra/database.tf` (`require_secure_transport`), `src/persistence/mysql.js` | The server refuses plaintext. The app verifies the certificate against the bundled RDS CA |
| Database password never in code or the task definition | RDS managed secret, `infra/ecs.tf` | ECS injects it from Secrets Manager at start |
| Non-root container, read-only root filesystem | `Dockerfile`, `infra/ecs.tf` | Runs as `node`. The base image is pinned by digest |
| Network tiers | `infra/network.tf` | The database has no internet route. The VPC default security group allows nothing |
| Encryption at rest | RDS storage, ECR (KMS) | CloudWatch logs are kept 365 days |
| Dependency and code scanning | `node.js.yml`, `codeql.yml` | `npm audit` at high severity for runtime and full trees, CodeQL with `security-extended`, Dependabot for npm, Docker, Actions and Terraform |
| Workflow hardening | `node.js.yml` | Actions pinned to full commit SHAs, checked by zizmor. No `pull_request_target`, no `workflow_run` |
| Deploy credentials | `iam.tf` | No static AWS keys. OIDC role trusts only the `production` environment of this repository |

The reporting process is in [SECURITY.md](SECURITY.md).

### Accepted risks

Each row is a finding that is known and not fixed. The checks come from `checkov` run against `infra/`.

| Risk | Why it stays for now | Next Action |
|---|---|---|
| No authentication. Anyone with the URL can read, change or delete every item | Single shared list, no accounts in scope | Add login before storing anything private |
| HTTP only at the ALB (CKV_AWS_260, CKV_AWS_378) | No domain or certificate yet. Tasks sit in private subnets | Set `acm_certificate_arn`. Port 80 then redirects to 443 |
| No WAF (CKV2_AWS_28) | A web ACL bills monthly. The app has its own rate limit | Add AWS WAF with `AWSManagedRulesCommonRuleSet` once the app is public |
| No ALB access logs (CKV_AWS_91) | Needs an S3 bucket with a lifecycle rule | Create a log bucket and enable `access_logs` on the ALB |
| Single-AZ database (CKV_AWS_157) | Multi-AZ doubles the database cost | Set `db_multi_az = true` when downtime costs more than the instance |
| RDS IAM authentication off (CKV_AWS_161) | The app authenticates with the Secrets Manager password | Enable IAM auth and switch the app to tokens if rotation becomes frequent |
| CloudWatch log group not encrypted with a customer key (CKV_AWS_158) | Logs contain no secrets. A customer key adds cost and a key policy | Add a KMS key to the log group if policy requires it |
| SNS alarm topic not encrypted (CKV_AWS_26) | The AWS managed SNS key blocks CloudWatch alarms from publishing, per AWS SNS docs (not tested here). A customer key needs a policy for `cloudwatch.amazonaws.com` | Add a customer managed key with that policy |
| Deploy role uses `*` for some ECS and ECR actions (CKV_AWS_356) | `ecr:GetAuthorizationToken`, `ecs:RegisterTaskDefinition` and `ecs:DescribeTaskDefinition` do not support resource-level permissions | None. The role is limited to this environment and these actions |
| Default security group flagged (CKV2_AWS_12), a checkov false positive | The module sets `manage_default_security_group = true` with no rules. A standalone file with the same resources passes, so checkov does not resolve the module's resource | Confirm with `terraform plan` that the VPC default security group has no rules |
| Health check does not query the database | A database outage leaves tasks healthy, and the 5xx alarm reports it. A readiness check would replace tasks during an outage | Decide whether replacement churn is acceptable, then add a readiness probe |

---

## Infrastructure

Terraform lives in [`infra/`](infra/). Every resource name starts with `task-manager-prod`.

| File | Creates |
|---|---|
| `network.tf` | VPC (`terraform-aws-modules/vpc`, pinned to the v6.9.0 commit), three subnet tiers in two AZs, NAT gateway, chained security groups, default security group locked down |
| `database.tf` | RDS MySQL 8.4, encrypted, managed master password, parameter group that requires TLS, enhanced monitoring, error and slow-query logs |
| `ecr.tf` | Repository with immutable tags, KMS encryption, scan on push, and a 30-image lifecycle rule |
| `ecs.tf` | Cluster with Container Insights, Fargate task definition (rate limit and TLS settings included), service with a deployment circuit breaker, CPU autoscaling |
| `alb.tf` | Application Load Balancer with deletion protection, target group with a `/health` check, and HTTP or HTTPS listeners |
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
6. **Configure GitHub.** Create an environment named `production`, add a required reviewer to it, and add these:

   | Name | Kind | Set to |
   |---|---|---|
   | `AWS_DEPLOY_ROLE_ARN` | environment variable | `terraform output -raw github_deploy_role_arn` |
   | `AWS_REGION` | environment variable | `us-east-1` |
   | `ECR_REPOSITORY` | environment variable | `task-manager` |
   | `ECS_CLUSTER` | environment variable | `task-manager-prod` |
   | `ECS_SERVICE` | environment variable | `task-manager-prod` |
   | `ECS_TASK_FAMILY` | environment variable | `task-manager-prod` |
   | `AWS_DEPLOY_ENABLED` | **repository** variable | `true` |

   After that, each push to `main` that passes CI waits for the reviewer's approval, then deploys. The deploy job's `if` reads `AWS_DEPLOY_ENABLED` before the environment is applied, so that one must be a repository variable. Set it last, once the reviewer rule is in place.

### Destroying the stack

Deletion protection is on by default for the database and the load balancer (`deletion_protection`). To tear the stack down:

```bash
terraform apply -var deletion_protection=false -var image_uri=unused   # turns protection off
terraform destroy -var image_uri=unused
```

The database keeps a final snapshot named `task-manager-prod-mysql-final`. Delete it by hand when you no longer need it. The Jenkins host from the old setup is not touched by `destroy`. Remove it in the console if it still exists.

---

## Delivery

| Workflow | Trigger | What it does |
|---|---|---|
| `node.js.yml` (CI) | Push or pull request to `main` | Tests on Node 24 and 26, `npm audit` (runtime and full tree), UI bundle check, the API spec against MySQL 8.4, an image smoke test, `terraform fmt` and `validate`, and zizmor |
| `node.js.yml` (deploy job) | Push to `main`, after every CI job passes, with `AWS_DEPLOY_ENABLED=true` | Builds and pushes the image tagged with the commit SHA, registers a new task definition revision, and waits for the service to become stable. ECS rolls back if the new tasks fail their health checks |
| `codeql.yml` | Push, pull request, and weekly | CodeQL for JavaScript with `security-extended` queries |

The deploy job assumes the role through OIDC for the `production` environment. It holds no static AWS keys. It builds the image from the commit that CI tested, so no artifact is passed between jobs.

Dependabot opens weekly update pull requests for npm, Docker, GitHub Actions and Terraform.

---

## Operating

| Signal | Source | Next Action |
|---|---|---|
| ALB 5xx above 5 in 5 minutes, twice | `task-manager-prod-alb-5xx` alarm | Open the target group's logs in CloudWatch, then check the last deploy |
| A task fails its health check for 3 minutes | `task-manager-prod-unhealthy-targets` alarm | Read the task's stopped reason in the ECS console. Circuit breaker rolls back a failed deploy automatically |
| CPU above 85% for 10 minutes | `task-manager-prod-ecs-cpu` alarm | Autoscaling adds tasks up to `max_capacity`. Raise it if the alarm keeps firing |
| Database CPU or storage | `task-manager-prod-db-cpu`, `-db-storage` alarms | Raise `db_instance_class` or `max_allocated_storage` |
| Many 429 responses from one client | Application log, `RateLimit` response header | Check that `TRUST_PROXY_HOPS` is 1. If one real user is limited, raise `RATE_LIMIT_PER_MINUTE` |

Logs are in CloudWatch Logs group `/ecs/task-manager-prod`, kept for `log_retention_days` (365 by default).

---

## Costs

Every resource below bills while it exists. The NAT gateway, ALB, and RDS instance bill by the hour even when no one uses them. Price the stack with the AWS Pricing Calculator before the first apply. This README does not state prices, because they were not checked against the current price list.

| Resource | Bills by | Setting that changes it |
|---|---|---|
| NAT gateway | Hour plus data processed | `single_nat_gateway` |
| Application Load Balancer | Hour plus capacity units | Fixed |
| Fargate tasks | vCPU and GB per hour | `task_cpu`, `task_memory`, `min_capacity`, `max_capacity` |
| RDS instance and storage | Hour, GB-month, backups, enhanced monitoring | `db_instance_class`, `db_multi_az` |
| ECR storage | GB-month | Lifecycle rule keeps 30 images |
| CloudWatch Logs, alarms, Container Insights | GB ingested, alarm count | `log_retention_days` |
| Secrets Manager | Per secret per month | One secret |
| KMS (ECR) | Per request, uses the AWS managed key | None |

---

## Known gaps

| Gap | Why it matters | Next Action |
|---|---|---|
| Terraform is verified only with `fmt`, `validate` and `checkov` here | No AWS account was available, so `plan` and `apply` have not run | Run `plan` against the account, then `apply` |
| The MySQL TLS path and the `TRUST_PROXY_HOPS=1` setting are not exercised against real RDS or a real ALB | CI's MySQL service runs without TLS, and the tests send no `X-Forwarded-For` through an ALB | On the first deploy, check the app logs for a clean start and a TLS connection, then send requests through the ALB |
| One NAT gateway by default | An AZ outage cuts off outbound traffic from the tasks | Set `single_nat_gateway = false` when availability matters more than cost |
| HTTP by default | Traffic is not encrypted between the browser and the ALB without a certificate | Set `acm_certificate_arn` once a domain is in place |
| Base image scanned by ECR only | Vulnerabilities in the Node base image are reported after push, not as a CI failure | Review ECR findings after each deploy, or add Trivy to CI with a failure threshold |
| Table `todo_items` has no primary key on `id` | Duplicate ids are possible if the application ever inserted a repeated id. Adding one to an existing table needs a migration | Add `PRIMARY KEY (id)` in a planned migration on the live table |

---

## License

Apache-2.0. See [LICENSE](LICENSE).
