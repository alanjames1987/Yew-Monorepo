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

///////// Networking //////////

locals {
  availability_zones = ["us-east-1a", "us-east-1b"]
}

// VPC

resource "aws_vpc" "yew-vpc" {
  cidr_block = "10.0.0.0/16"
  tags = {
    Name = "yew-vpc"
  }
}

// Subnet

resource "aws_subnet" "yew-subnet" {
  count             = 2
  vpc_id            = aws_vpc.yew-vpc.id
  cidr_block        = cidrsubnet(aws_vpc.yew-vpc.cidr_block, 4, count.index)
  availability_zone = local.availability_zones[count.index]
}

# Security Group

resource "aws_security_group" "yew-api-security-group" {
  vpc_id = aws_vpc.yew-vpc.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "yew-api-security-group"
  }
}

// S3 Bucket

resource "aws_s3_bucket" "yew-api-s3-bucket" {
  bucket = "yew-api-s3-bucket"
}

///////// ECR //////////

// ECR Repository

resource "aws_ecr_repository" "yew-api-ecr-repository" {
  name = "yew-api-ecr-repository"
}

///////// ECS //////////

// Fargate Cluster

resource "aws_ecs_cluster" "yew-api-ecs-cluster" {
  name = "yew-api-ecs-cluster"
}

// Fargate service

# resource "aws_ecs_service" "yew-api-service" {
#   name            = "yew-api-service"
#   cluster         = aws_ecs_cluster.yew-api-ecs-cluster.id
#   task_definition = aws_ecs_task_definition.yew-api-task.arn
#   desired_count   = 1
#   launch_type     = "FARGATE"

#   network_configuration {
#     subnets         = aws_subnet.yew-subnet[*].id
#     security_groups = [aws_security_group.yew-api-sg.id]
#     assign_public_ip = true
#   }

#   tags = {
#     Name = "yew-api-service"
#   }
# }

// Fargate task

# resource "aws_ecs_task_definition" "yew-api-task" {
#   family                   = "yew-api-task"
#   network_mode             = "awsvpc"
#   requires_compatibilities = ["FARGATE"]
#   cpu                      = "256"  # Adjust CPU as needed
#   memory                   = "512"  # Adjust memory as needed
#   execution_role_arn       = aws_iam_role.ecs_task_execution_role.arn
#   task_role_arn            = aws_iam_role.ecs_task_execution_role.arn

#   container_definitions = jsonencode([
#     {
#       name      = "yew-api-container"
#       image     = "739923678554.dkr.ecr.us-east-1.amazonaws.com/yew-api-ecr-repository:latest"
#       essential = true
#       portMappings = [
#         {
#           containerPort = 80
#           hostPort      = 80
#         }
#       ]
#     }
#   ])

#   tags = {
#     Name = "yew-api-task"
#   }
# }