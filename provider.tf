terraform {
  required_version = ">= 1.9.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
    github = {
      source  = "integrations/github"
      version = "~> 6.13"
    }
  }
}

provider "aws" {
  region  = var.region
  profile = var.profile
  # If you have entered your credentials in AWS CLI before, you do not need to set keys here.
}

provider "github" {
  token = var.github-token
}
