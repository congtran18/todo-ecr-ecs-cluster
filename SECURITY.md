# Security policy

## Reporting a vulnerability

Do not open a public issue for a security problem. Report it privately through GitHub: open the **Security** tab and choose **Report a vulnerability**. Private vulnerability reporting must be enabled in the repository settings first.

## Supported versions

Only the latest commit on `main` is supported. The production deployment follows `main`.

## What is already in place

- Dependency audit (`npm audit`) and CodeQL run on every push and pull request.
- Dependabot opens update pull requests for npm, Docker, GitHub Actions and Terraform.
- GitHub Actions are pinned to full commit SHAs and checked by zizmor.
- The container runs as a non-root user with a read-only root filesystem in ECS.
- Database traffic is TLS-only, and the app verifies the RDS certificate.
