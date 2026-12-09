locals {
  name = "${var.project}-${var.environment}"
}

# Public subnets hold the ALB and the NAT gateway. Private subnets hold the tasks.
# Database subnets have no route to the internet at all.
# Pinned to the commit behind tag v6.9.0, not the tag, so the code that runs is fixed even if the tag moves.
module "vpc" {
  source = "git::https://github.com/terraform-aws-modules/terraform-aws-vpc.git?ref=de96717ffa9ef9315ea14687055c0d53f85db5c6"

  name = local.name
  cidr = var.vpc_cidr
  azs  = var.availability_zones

  public_subnets   = [cidrsubnet(var.vpc_cidr, 8, 0), cidrsubnet(var.vpc_cidr, 8, 1)]
  private_subnets  = [cidrsubnet(var.vpc_cidr, 8, 10), cidrsubnet(var.vpc_cidr, 8, 11)]
  database_subnets = [cidrsubnet(var.vpc_cidr, 8, 20), cidrsubnet(var.vpc_cidr, 8, 21)]

  create_database_subnet_group = true
  enable_nat_gateway           = true
  single_nat_gateway           = var.single_nat_gateway
  one_nat_gateway_per_az       = !var.single_nat_gateway

  enable_dns_hostnames = true
  enable_dns_support   = true

  # The VPC's default security group would otherwise allow all traffic inside the VPC. Nothing uses it: each tier has its own group.
  manage_default_security_group  = true
  default_security_group_ingress = []
  default_security_group_egress  = []
}

# Security groups are chained: internet -> ALB -> tasks -> database. Each tier accepts traffic only from the one above.
resource "aws_security_group" "alb" {
  name        = "${local.name}-alb"
  description = "Public HTTP and HTTPS to the load balancer"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "alb_http" {
  description       = "HTTP from the internet. Plain HTTP until an ACM certificate is set."
  security_group_id = aws_security_group.alb.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 80
  to_port           = 80
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_ingress_rule" "alb_https" {
  count             = var.acm_certificate_arn == null ? 0 : 1
  description       = "HTTPS from the internet"
  security_group_id = aws_security_group.alb.id
  cidr_ipv4         = "0.0.0.0/0"
  from_port         = 443
  to_port           = 443
  ip_protocol       = "tcp"
}

resource "aws_vpc_security_group_egress_rule" "alb_to_tasks" {
  description                  = "Forward requests to the app port on the tasks"
  security_group_id            = aws_security_group.alb.id
  referenced_security_group_id = aws_security_group.tasks.id
  from_port                    = var.container_port
  to_port                      = var.container_port
  ip_protocol                  = "tcp"
}

resource "aws_security_group" "tasks" {
  name        = "${local.name}-tasks"
  description = "Application tasks, reachable only from the ALB"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "tasks_from_alb" {
  description                  = "App port, from the load balancer only"
  security_group_id            = aws_security_group.tasks.id
  referenced_security_group_id = aws_security_group.alb.id
  from_port                    = var.container_port
  to_port                      = var.container_port
  ip_protocol                  = "tcp"
}

# Egress to the internet goes through the NAT gateway, for ECR image pulls and CloudWatch logs.
resource "aws_vpc_security_group_egress_rule" "tasks_all" {
  description       = "Outbound for ECR pulls, CloudWatch logs, and the database"
  security_group_id = aws_security_group.tasks.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_security_group" "database" {
  name        = "${local.name}-database"
  description = "MySQL, reachable only from the tasks"
  vpc_id      = module.vpc.vpc_id
}

resource "aws_vpc_security_group_ingress_rule" "database_from_tasks" {
  description                  = "MySQL, from the tasks only"
  security_group_id            = aws_security_group.database.id
  referenced_security_group_id = aws_security_group.tasks.id
  from_port                    = 3306
  to_port                      = 3306
  ip_protocol                  = "tcp"
}
