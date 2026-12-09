variable "region" {
  description = "AWS region for every resource."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Short name used in resource names and tags."
  type        = string
  default     = "task-manager"
}

variable "environment" {
  description = "Environment name, used in resource names and tags."
  type        = string
  default     = "prod"
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC. Subnets are carved from it."
  type        = string
  default     = "10.20.0.0/16"
}

variable "availability_zones" {
  description = "Two availability zones in var.region. Listed explicitly so a new AZ in the region cannot change the layout."
  type        = list(string)
  default     = ["us-east-1a", "us-east-1b"]

  validation {
    condition     = length(var.availability_zones) == 2
    error_message = "Exactly two availability zones are required."
  }
}

variable "single_nat_gateway" {
  description = "One NAT gateway shared by all subnets (cheaper). Set false for one per AZ (survives an AZ outage)."
  type        = bool
  default     = true
}

variable "image_uri" {
  description = "Full image reference for the first task definition, for example 123456789012.dkr.ecr.us-east-1.amazonaws.com/task-manager:<sha>. CI replaces it on every deploy."
  type        = string
}

variable "container_port" {
  description = "Port the app listens on inside the container. Must match PORT in the Dockerfile."
  type        = number
  default     = 3000
}

variable "task_cpu" {
  description = "Fargate task CPU units."
  type        = number
  default     = 256
}

variable "task_memory" {
  description = "Fargate task memory in MiB."
  type        = number
  default     = 512
}

variable "desired_count" {
  description = "Starting task count. Autoscaling changes it after apply."
  type        = number
  default     = 2
}

variable "min_capacity" {
  description = "Lowest task count autoscaling may reach."
  type        = number
  default     = 2
}

variable "max_capacity" {
  description = "Highest task count autoscaling may reach."
  type        = number
  default     = 6
}

variable "db_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t4g.micro"
}

variable "db_name" {
  description = "Initial database name."
  type        = string
  default     = "tasks"
}

variable "db_multi_az" {
  description = "Run the database in two AZs. Doubles the database cost."
  type        = bool
  default     = false
}

variable "deletion_protection" {
  description = "Block deletion of the database and the load balancer. Set false only when you intend to destroy the stack."
  type        = bool
  default     = true
}

variable "log_retention_days" {
  description = "How long application logs stay in CloudWatch. Must be a value CloudWatch accepts, such as 90, 365 or 731."
  type        = number
  default     = 365
}

variable "github_owner" {
  description = "GitHub user or organization that owns the repository. Used in the OIDC trust policy."
  type        = string
  default     = "congtran18"
}

variable "github_repo" {
  description = "Repository name. Used in the OIDC trust policy."
  type        = string
  default     = "todo-ecr-ecs-cluster"
}

variable "github_environment" {
  description = "GitHub environment the deploy job must run in. The OIDC trust policy accepts only this environment."
  type        = string
  default     = "production"
}

variable "acm_certificate_arn" {
  description = "ACM certificate for HTTPS. When set, port 80 redirects to 443. Leave null to serve HTTP only."
  type        = string
  default     = null
}

variable "alarm_email" {
  description = "Email for CloudWatch alarm notifications. Leave null to create the alarms without a subscription."
  type        = string
  default     = null
}
