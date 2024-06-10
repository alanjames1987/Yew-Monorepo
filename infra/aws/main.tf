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

///////// CloudWatch //////////

resource "aws_cloudwatch_log_group" "yew-api-log-group" {
  name              = "/ecs/yew-api-log-group"
  retention_in_days = 7  # Adjust the retention period as needed
  tags = {
    Name = "yew-api-log-group"
  }
}

///////// Networking //////////

// VPC
// this is the main network for the application

resource "aws_vpc" "yew-vpc" {
  cidr_block = "10.0.0.0/16"
  tags = {
    Name = "yew-vpc"
  }
}

// Internet Gateway
// this provides a way to access the internet via the VPC
// allows inbound and outbound traffic to the internet

resource "aws_internet_gateway" "yew-api-internet-gateway" {
  vpc_id = aws_vpc.yew-vpc.id
  tags = {
    Name = "yew-api-internet-gateway"
  }
}

// Subnets
// multiple subnets for higher availability and to span multiple AZs

resource "aws_subnet" "yew-subnet-a" {
  vpc_id            = aws_vpc.yew-vpc.id
  cidr_block        = "10.0.1.0/24"
  availability_zone = "us-east-1a"
  tags = {
    Name = "yew-subnet-a"
  }
}

resource "aws_subnet" "yew-subnet-b" {
  vpc_id            = aws_vpc.yew-vpc.id
  cidr_block        = "10.0.2.0/24"
  availability_zone = "us-east-1b"
  tags = {
    Name = "yew-subnet-b"
  }
}

// Route Table
// allows traffic to be routed to specific destinations within the VPC

resource "aws_route_table" "yew-api-route-table" {
  vpc_id = aws_vpc.yew-vpc.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.yew-api-internet-gateway.id
  }

  tags = {
    Name = "yew-api-route-table"
  }
}

// Route Table Associations
// connects the subnets to the route table

resource "aws_route_table_association" "yew-api-route-table-association-a" {
  subnet_id      = aws_subnet.yew-subnet-a.id
  route_table_id = aws_route_table.yew-api-route-table.id
}

resource "aws_route_table_association" "yew-api-route-table-association-b" {
  subnet_id      = aws_subnet.yew-subnet-b.id
  route_table_id = aws_route_table.yew-api-route-table.id
}

///////// EC2 //////////

// Security Group
// acts as a firewall to control traffic to the VPC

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

// Application Load Balancer

resource "aws_lb" "yew-api-load-balancer" {
  name               = "yew-api-load-balancer"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.yew-api-security-group.id]
  subnets            = [
    aws_subnet.yew-subnet-a.id,
    aws_subnet.yew-subnet-b.id
  ]
  tags = {
    Name = "yew-api-load-balancer"
  }
}

// Target Group for the Load Balancer

resource "aws_lb_target_group" "yew-api-target-group" {
  name        = "yew-api-target-group"
  port        = 80  # The port the load balancer will use to forward traffic
  protocol    = "HTTP"
  vpc_id      = aws_vpc.yew-vpc.id
  target_type = "ip"  # Must be 'ip' for awsvpc network mode

  health_check {
    path                = "/healthcheck"  # Path for the health check
    interval            = 30              # Interval between health checks (in seconds)
    timeout             = 20              # Time before health check times out (in seconds)
    healthy_threshold   = 2               # Number of consecutive health checks before considering the target healthy
    unhealthy_threshold = 2               # Number of consecutive health checks before considering the target unhealthy
    matcher             = 200             # Expected HTTP response codes
  }

  tags = {
    Name = "yew-api-target-group"
  }
}

// Listener for the Load Balancer

resource "aws_lb_listener" "yew-api-listener" {
  load_balancer_arn = aws_lb.yew-api-load-balancer.arn
  port              = 80  # The port the load balancer listens on
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew-api-target-group.arn
  }
}

///////// IAM //////////

// IAM Role for ECS Task Execution
// needed to allow ECS tasks to pull images from ECR and send logs to CloudWatch

resource "aws_iam_role" "yew-api-ecs-task-execution-role" {
  name = "yew-api-ecs-task-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17",
    Statement = [{
      Effect = "Allow",
      Principal = {
        Service = "ecs-tasks.amazonaws.com"
      },
      Action = "sts:AssumeRole"
    }]
  })

  tags = {
    Name = "yew-api-ecs-task-execution-role"
  }
}

resource "aws_iam_policy" "yew-api-ecr-pull-policy" {
  name        = "yew-api-ecr-pull-policy"
  description = "Policy to allow ECS tasks to pull images from yew-api ECR repository"

  policy = jsonencode({
    Version = "2012-10-17",
    Statement = [
      {
        Effect = "Allow",
        Action = [
          "ecr:GetDownloadUrlForLayer",
          "ecr:BatchGetImage",
          "ecr:BatchCheckLayerAvailability"
        ],
        Resource = aws_ecr_repository.yew-api-ecr-repository.arn
      },
      {
        Effect = "Allow",
        Action = "ecr:GetAuthorizationToken",
        Resource = "*"
      }
    ]
  })
}

// IAM Role Policy Attachment for ECS Task Execution Role

resource "aws_iam_role_policy_attachment" "yew-api-ecs-task-execution-role-policy" {
  role       = aws_iam_role.yew-api-ecs-task-execution-role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy_attachment" "yew-api-ecr-pull-policy-attachment" {
  role       = aws_iam_role.yew-api-ecs-task-execution-role.name
  policy_arn = aws_iam_policy.yew-api-ecr-pull-policy.arn
}

///////// ECR //////////

// ECR Repository
// this is where we store our Docker images

resource "aws_ecr_repository" "yew-api-ecr-repository" {
  name = "yew-api-ecr-repository"
  tags = {
    Name = "yew-api-ecr-repository"
  }
}

///////// ECS //////////

// Fargate Cluster

resource "aws_ecs_cluster" "yew-api-ecs-cluster" {
  name = "yew-api-ecs-cluster"
  tags = {
    Name = "yew-api-ecs-cluster"
  }
}

// Fargate Task Definition
// defines the Docker container settings for the application

resource "aws_ecs_task_definition" "yew-api-task" {
  family                   = "yew-api-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"  # Smallest possible
  memory                   = "512"  # Smallest possible
  execution_role_arn       = aws_iam_role.yew-api-ecs-task-execution-role.arn
  task_role_arn            = aws_iam_role.yew-api-ecs-task-execution-role.arn

  container_definitions = jsonencode([
    {
      name      = "yew-api-container"
      image     = "${aws_ecr_repository.yew-api-ecr-repository.repository_url}:v0.0.4"
      essential = true
      portMappings = [
        {
          containerPort = 8443
          hostPort      = 8443  # Mapping the same port
        }
      ]
      healthCheck = {
        command     = ["CMD-SHELL", "curl -f http://localhost:8443/healthcheck || exit 1"]
        interval    = 30   # Interval between health checks (in seconds)
        timeout     = 20   # Time before health check times out (in seconds)
        retries     = 5    # Number of retries before considering the container unhealthy
        startPeriod = 60   # Grace period before starting health checks (in seconds)
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = "/ecs/yew-api-log-group"  # Log group name
          awslogs-region        = "us-east-1"  # Region where the logs should be stored
          awslogs-stream-prefix = "yew-api"    # Stream prefix for logs
        }
      }
    }
  ])

  tags = {
    Name = "yew-api-task"
  }
}

// Fargate Service
// runs and manages the Fargate tasks using the defined task definition

resource "aws_ecs_service" "yew-api-service" {
  name            = "yew-api-service"
  cluster         = aws_ecs_cluster.yew-api-ecs-cluster.id
  task_definition = aws_ecs_task_definition.yew-api-task.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets         = [
      aws_subnet.yew-subnet-a.id,
      aws_subnet.yew-subnet-b.id
    ]
    security_groups = [aws_security_group.yew-api-security-group.id]
    # assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.yew-api-target-group.arn
    container_name   = "yew-api-container"
    container_port   = 8443
  }

  tags = {
    Name = "yew-api-service"
  }
}