output "alb_dns_name" {
  description = "Public address of the app. Use http:// or https:// depending on acm_certificate_arn."
  value       = aws_lb.app.dns_name
}

output "ecr_repository_url" {
  description = "Push images here. CI tags each one with the commit SHA."
  value       = aws_ecr_repository.app.repository_url
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.app.name
}

output "ecs_service_name" {
  value = aws_ecs_service.app.name
}

output "github_deploy_role_arn" {
  description = "Set this as the AWS_DEPLOY_ROLE_ARN variable in the GitHub production environment."
  value       = aws_iam_role.github_deploy.arn
}

output "database_endpoint" {
  value = aws_db_instance.this.address
}
