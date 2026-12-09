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
