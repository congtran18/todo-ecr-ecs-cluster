# Architecture decisions

Each entry records what was decided, why, and what it costs. A later change to a decision gets a new entry that supersedes this one.

## ADR-1: Fargate, not EC2, for the app

- **Decision:** the app runs as ECS Fargate tasks behind an Application Load Balancer.
- **Why:** no host to patch, and each task maps to one container with its own IAM execution role.
- **Cost:** a higher price per vCPU-hour than EC2 at steady load. Autoscaling keeps the average down.

## ADR-2: RDS MySQL for storage, not SQLite on the task

- **Decision:** production uses MySQL on RDS. SQLite stays as the local and test default.
- **Why:** Fargate tasks are replaced on every deploy and can move between hosts. A SQLite file on a task would lose data.
- **Cost:** the database is always on. Single-AZ is the default. `db_multi_az` doubles the cost and survives an AZ outage.

## ADR-3: OIDC for GitHub Actions, no access keys

- **Decision:** the deploy job exchanges a GitHub token for a short-lived role session. The role trusts only the `production` environment of this repository.
- **Why:** no long-lived AWS key exists to leak, and rotating one is not needed.
- **Cost:** the environment protection rule must be set in GitHub. Without it, any push to `main` that passes CI deploys.

## ADR-4: Immutable image tags, one per commit

- **Decision:** ECR is `IMMUTABLE` and each image is tagged with the commit SHA. `latest` is never used.
- **Why:** a task definition points at one exact image, so a rollback means deploying an earlier SHA.
- **Cost:** tags cannot be overwritten, so a bad push needs a new commit to fix.

## ADR-5: CI owns task revisions after the first apply

- **Decision:** Terraform creates the task definition and the service once. After that, the deploy job registers new task definition revisions. The service ignores drift in `task_definition` and `desired_count`.
- **Why:** Terraform and CI would otherwise fight over the same revision on every run.
- **Cost:** a change to the task definition's non-image fields (CPU, memory, environment) has to go through Terraform. The deploy job reuses the current revision for those.

## ADR-6: The Jenkins host is removed from state, not deleted

- **Decision:** `removed` blocks with `destroy = false` drop the Jenkins instance, its security group and its IAM role from state. Nothing is deleted by `apply`.
- **Why:** deleting a host by accident is a data loss risk. The operator deletes it by hand once the new pipeline is confirmed.
- **Cost:** the old resources keep running (and billing) until someone deletes them in the console.

## ADR-7: HTTP by default, HTTPS when a certificate is given

- **Decision:** without `acm_certificate_arn` the listener serves HTTP. With one, port 80 redirects to HTTPS.
- **Why:** no domain is part of this repository, and an ACM certificate needs one.
- **Cost:** plain HTTP is the default until a certificate is configured.

## ADR-8: Deploy from the CI workflow, not a second workflow

- **Decision:** the deploy job lives in `node.js.yml` and needs every test job. It runs only on a push to `main` with `AWS_DEPLOY_ENABLED=true`. The separate `deploy.yml` that listened to `workflow_run` is removed.
- **Why:** the deploy builds the commit that CI tested, from the same run. `workflow_run` runs with write access in a context that zizmor flags as a dangerous trigger, and it made the deploy depend on a second run finding the first.
- **Cost:** a failed CI job blocks the deploy, which is what we want. Re-running CI alone does not redeploy.

## ADR-9: TLS to RDS, enforced on the server and verified in the app

- **Decision:** the RDS parameter group sets `require_secure_transport = 1`. The app sets `MYSQL_SSL_CA_FILE` to the RDS CA bundle copied into the image at `/app/certs/rds-global-bundle.pem`, and rejects servers whose certificate does not verify.
- **Why:** the server refuses plaintext, so a misconfigured client fails loudly. Verifying the certificate stops a spoofed endpoint from receiving the password.
- **Cost:** the bundle in `certs/` must be refreshed from `https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem` when AWS rotates its CA, and the image rebuilt. The TLS path is not run in CI, because CI's MySQL service has no certificate. It is checked on the first deploy.

## ADR-10: Rate limit by client IP, behind a known number of proxies

- **Decision:** `/items` is limited to `RATE_LIMIT_PER_MINUTE` (default 120) per client. `TRUST_PROXY_HOPS=1` makes Express read the client address from `X-Forwarded-For` one hop back, which is the ALB.
- **Why:** without the setting, every request arrives from the ALB's address, so all users share one limit of 120 a minute. The ALB appends the real client address as the last entry of `X-Forwarded-For`. With one hop, Express trusts only that entry, so a client that sends its own `X-Forwarded-For` header cannot pick the address it is limited by.
- **Cost:** if a second proxy is added in front of the ALB, the value must go up, or clients will be counted by the wrong address. The rate limit is per process, so with several tasks the effective limit is per task.

## ADR-11: `/health` checks the process, not the database

- **Decision:** the ALB and the container health check call `/health`, which returns 200 whenever the process answers.
- **Why:** a database check would also fail every task during a database outage. ECS would then replace tasks in a loop, which makes recovery slower.
- **Cost:** a deploy with a broken database connection still passes its health checks, and the circuit breaker does not roll it back. The 5xx alarm is the signal. A readiness check is the next step if this matters more than replacement churn.
