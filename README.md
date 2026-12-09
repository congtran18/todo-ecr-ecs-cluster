# Task Manager on AWS ECS Fargate

[![CI](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml/badge.svg)](https://github.com/congtran18/todo-ecr-ecs-cluster/actions/workflows/node.js.yml)
![Node.js](https://img.shields.io/badge/Node.js-26_LTS-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![Terraform](https://img.shields.io/badge/Terraform-AWS_IaC-5835CC?logo=terraform&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-ECR_%2B_ECS_Fargate-FF9900?logo=amazonwebservices&logoColor=white)

A containerized task manager: a JSON API and a small web UI on Express 5. Tasks live in SQLite by default, or in MySQL when `MYSQL_HOST` is set. The repo also holds Terraform for a Jenkins host, a GitHub Actions pipeline, and an ECS Fargate task definition.

---

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|HTTP| APP[Express 5 app<br/>src/app.js]
  APP -->|node:sqlite| SQ[(SQLite file)]
  APP -->|mysql2| MY[(MySQL)]
  GH[GitHub Actions] -->|test, build, smoke test, validate| IMG[Container image]
  IMG -->|run| APP
```

| Layer | Where | Notes |
|---|---|---|
| HTTP app | `src/app.js` | Routes, JSON parsing with a 10 kB limit, JSON errors, no stack traces in responses |
| Process | `src/index.js` | Database startup, listener, graceful shutdown on SIGINT and SIGTERM |
| Storage | `src/persistence/` | `sqlite.js` (node:sqlite, no native addon) or `mysql.js` (mysql2). Chosen by `MYSQL_HOST` |
| UI | `src/static/` | React and Babel loaded in the browser. See the known gaps below |
| Container | `Dockerfile` | `node:26-alpine`, non-root `node` user, `/health` healthcheck, runs `node` directly |
| Infrastructure | `*.tf` | Jenkins host, its security group and IAM role. See the scope note below |
| CI | `.github/workflows/node.js.yml` | Tests on Node 24 and 26, `npm audit`, image smoke test, Terraform validate |

---

## API

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| `GET` | `/health` | none | `200 {"status":"ok"}` | none |
| `GET` | `/items` | none | `200` array of items | none |
| `POST` | `/items` | `{"name": "..."}` | `200` the new item | `400` when the name is missing, blank, or over 255 characters |
| `PUT` | `/items/:id` | `{"name": "...", "completed": true}` | `200` the updated item | `400` for a bad body, `404` when no item has that id |
| `DELETE` | `/items/:id` | none | `200` | none. Deleting an unknown id also returns `200` |

Every error is JSON: `{"error": "..."}`. Malformed JSON returns `400`, and a body over 10 kB returns `413`. An unknown route returns `404`. Server errors return `500` with a generic message, and the details go to the server log.

An item looks like `{"id": "<uuid>", "name": "buy milk", "completed": false}`.

---

## Local Setup & Tests

```bash
npm ci
npm test
npm start            # http://localhost:3000
```

Requires Node.js 24 or newer. The image and CI use Node 26 (with 24 also tested). `node:sqlite` itself is available from Node 22.13.

Run the container:

```bash
docker build -t task-manager .
docker run --rm -p 3000:3000 task-manager
curl http://localhost:3000/health
```

Configuration, all optional:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `SQLITE_DB_LOCATION` | `/etc/todos/todo.db` | SQLite file. Used when `MYSQL_HOST` is unset. In the container, mount a volume on this path to keep data |
| `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DB` | unset | Switches storage to MySQL. Each also has a `_FILE` variant that reads the value from a file, for Docker or Kubernetes secrets. Values read from files are trimmed |

The test suite has two layers. The route specs mock the persistence layer. `spec/app.spec.js` runs the real app on a random port against a temporary SQLite file, and covers the full create, update, list, and delete flow, the error contract, and the 404 for unknown ids.

### Shutdown

On SIGTERM or SIGINT the process stops accepting connections, lets in-flight requests finish, closes the database, and exits with code 0. If that takes more than 10 seconds it exits with code 1. ECS allows 30 seconds by default, so the 10-second limit keeps the process inside that window.

---

## Terraform

Copy the example variables file before customizing credentials (never commit `*.tfvars`):

```bash
cp terraform.tfvars.example terraform.tfvars
terraform init
terraform plan
```

Scope: this code creates a security group, an IAM role with an instance profile, and an EC2 Jenkins host with Docker and AWS CLI v2. The ECR repository, the ECS cluster, and the ECS service are not created here. `task_definition.json` is a template for the task, not a deployed resource.

Pinned providers: AWS `~> 6.75`, GitHub `~> 6.13`. Terraform `>= 1.9.0`. CI runs `fmt`, `init -backend=false`, and `validate`.

Review before applying. The Jenkins role currently has `AdministratorAccess`, and the security group opens SSH and Jenkins to `0.0.0.0/0`. Both are kept as they are, so the current pipeline keeps working. Narrow them once the pipeline's real permissions are known.

---

## Delivery

| Path | Status | What it does |
|---|---|---|
| GitHub Actions (`node.js.yml`) | Active on every push and pull request to `main` | Tests, audit, image smoke test, Terraform validate. It does not push an image or deploy |
| `Jenkinsfile` | Legacy, not verified | Builds the image, pushes to ECR, runs `aws ecs update-service`. Contains a placeholder ECR registry and the older names `to-do-app` and `todo` |

---

## Known gaps

| Gap | Why it matters | Next Action |
|---|---|---|
| No deploy job in GitHub Actions | A merged change does not reach ECS without Jenkins | Add an OIDC role and an ECR push, then deploy with an immutable image tag (the commit SHA), not `latest` |
| Terraform keeps state locally | State holds the GitHub token passed as a variable | Move state to S3 with locking (`use_lockfile` on Terraform 1.10 or newer) before any shared use |
| The token is passed to a `remote-exec` over SSH | It ends up in the command line, the logs, and the state | Use `user_data` with a secret store, or an SSM parameter, instead of inline SSH |
| The provisioner downloads a tarball from another GitHub repo | Anyone with access to that repo can change what runs on the host | Remove the download, and take the code from this repo at a pinned commit |
| The Jenkins role has `AdministratorAccess` | Any compromise of the host gives full account access | Replace it with the three actions the pipeline uses (ECR push, ECS update, and the pass role) |
| The ECS task has no log configuration, no healthcheck, and no resource limits in its definition | Logs are lost, and a stuck task is not replaced | Add `awslogs`, the container healthcheck, and a stop timeout to `task_definition.json` |
| Tables have no primary key | Duplicate ids are possible | Add `PRIMARY KEY (id)` in a migration. The current tables are created with `IF NOT EXISTS`, so existing tables need a manual change |
| The UI loads React and Babel in the browser | Slower first load, and a larger attack surface than a build step | Move the UI to a Vite build, and keep the API unchanged |
| Container image not scanned | Vulnerabilities in the base image go unnoticed | Add a Trivy step to the CI image job |

---

## License

Apache-2.0. See [LICENSE](LICENSE).
