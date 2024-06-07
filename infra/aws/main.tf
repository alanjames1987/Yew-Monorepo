terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 4.0"
    }
  }
}

provider "aws" {
  region = "us-east-1"
}

resource "aws_s3_bucket" "yew-api-bucket" {
  bucket = "yew-api-bucket"
}

resource "aws_ecr_repository" "yew-api-repo" {
  name = "yew-api-repo"
}