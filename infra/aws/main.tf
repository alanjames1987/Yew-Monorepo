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

resource "aws_cloudwatch_log_group" "yew_api_log_group" {
  name              = "/ecs/yew_api_log_group"
  retention_in_days = 7  # Adjust the retention period as needed
  tags = {
    Name = "yew_api_log_group"
  }
}

///////// Networking //////////

// VPC
// this is the main network for the application

resource "aws_vpc" "yew_vpc" {
  cidr_block = "10.0.0.0/16"
  tags = {
    Name = "yew-vpc"
  }
}

// Subnets
// multiple subnets for higher availability and to span multiple AZs

resource "aws_subnet" "yew_subnet_a" {
  vpc_id            = aws_vpc.yew_vpc.id
  cidr_block        = "10.0.1.0/24"
  availability_zone = "us-east-1a"
  tags = {
    Name = "yew-subnet-a"
  }
}

resource "aws_subnet" "yew_subnet_b" {
  vpc_id            = aws_vpc.yew_vpc.id
  cidr_block        = "10.0.2.0/24"
  availability_zone = "us-east-1b"
  tags = {
    Name = "yew-subnet-b"
  }
}

// Internet Gateway
// this provides a way to access the internet via the VPC
// allows inbound and outbound traffic to the internet

resource "aws_internet_gateway" "yew_api_internet_gateway" {
  vpc_id = aws_vpc.yew_vpc.id
  tags = {
    Name = "yew-api-internet-gateway"
  }
}

// Elastic IP for NAT Gateway
// needed for the NAT Gateway to have an internet-facing IP address

resource "aws_eip" "yew_nat_eip" {
  vpc = true
  tags = {
    Name = "yew-nat-eip"
  }
}

// NAT Gateway
// allows instances in the private subnet to connect to the internet via the public subnet

resource "aws_nat_gateway" "yew_nat_gw" {
  allocation_id = aws_eip.yew_nat_eip.id
  subnet_id     = aws_subnet.yew_subnet_a.id  # Public subnet
  tags = {
    Name = "yew-nat-gateway"
  }
}

// Public Route Table
// routes traffic to the internet gateway for public subnet

resource "aws_route_table" "yew_public_rt" {
  vpc_id = aws_vpc.yew_vpc.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.yew_api_internet_gateway.id
  }

  tags = {
    Name = "yew-public-rt"
  }
}

// Private Route Table
// routes traffic to the NAT Gateway for private subnet

resource "aws_route_table" "yew_private_rt" {
  vpc_id = aws_vpc.yew_vpc.id

  route {
    cidr_block = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.yew_nat_gw.id
  }

  tags = {
    Name = "yew-private-rt"
  }
}

// Route Table Associations
// associates each subnet with its appropriate route table

resource "aws_route_table_association" "yew_public_rt_assoc" {
  subnet_id      = aws_subnet.yew_subnet_a.id
  route_table_id = aws_route_table.yew_public_rt.id
}

resource "aws_route_table_association" "yew_private_rt_assoc" {
  subnet_id      = aws_subnet.yew_subnet_b.id
  route_table_id = aws_route_table.yew_private_rt.id
}

///////// EC2 //////////

// Security Group
// acts as a firewall to control traffic to the VPC

resource "aws_security_group" "yew_api_security_group" {
  vpc_id = aws_vpc.yew_vpc.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 8443
    to_port     = 8443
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

resource "aws_lb" "yew_api_load_balancer" {
  name               = "yew-api-load-balancer"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.yew_api_security_group.id]
  subnets            = [
    aws_subnet.yew_subnet_a.id,
    aws_subnet.yew_subnet_b.id
  ]
  tags = {
    Name = "yew-api-load-balancer"
  }
}

// Target Group for the Load Balancer

resource "aws_lb_target_group" "yew_api_target_group" {
  name        = "yew-api-target-group"
  port        = 8443  # The port the load balancer will use to forward traffic
  protocol    = "HTTP"
  vpc_id      = aws_vpc.yew_vpc.id
  target_type = "ip"  # Must be 'ip' for awsvpc network mode

  health_check {
    path                = "/healthcheck"  # Path for the health check
    interval            = 60                   # Interval between health checks (in seconds)
    timeout             = 30                   # Time before health check times out (in seconds)
    healthy_threshold   = 5                    # Number of consecutive health checks before considering the target healthy
    unhealthy_threshold = 5                    # Number of consecutive health checks before considering the target unhealthy
    matcher             = 200                  # Expected HTTP response codes
  }

  tags = {
    Name = "yew-api-target-group"
  }
}

// Listener for the Load Balancer

resource "aws_lb_listener" "yew_api_listener" {
  load_balancer_arn = aws_lb.yew_api_load_balancer.arn
  port              = 80  # The port the load balancer listens on
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew_api_target_group.arn
  }
}

///////// IAM //////////

// IAM Role for ECS Task Execution
// needed to allow ECS tasks to pull images from ECR and send logs to CloudWatch

resource "aws_iam_role" "yew_api_ecs_task_execution_role" {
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

resource "aws_iam_policy" "yew_api_ecr_pull_policy" {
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
        Resource = aws_ecr_repository.yew_api_ecr_repository.arn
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

resource "aws_iam_role_policy_attachment" "yew_api_ecs_task_execution_role_policy" {
  role       = aws_iam_role.yew_api_ecs_task_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role_policy_attachment" "yew_api_ecr_pull_policy_attachment" {
  role       = aws_iam_role.yew_api_ecs_task_execution_role.name
  policy_arn = aws_iam_policy.yew_api_ecr_pull_policy.arn
}

// TODO: remove this after testing
// this is to give full access to the ECS task role
// this is to test if this allows ECS tasks to pull images from the ECR repository
// I'm unsure if we are having a real networking error or if it is a permissions error
resource "aws_iam_role_policy_attachment" "yew_api_ecs_task_full_access_policy_attachment" {
  role       = aws_iam_role.yew_api_ecs_task_execution_role.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

///////// ECR //////////

// ECR Repository
// this is where we store our Docker images

resource "aws_ecr_repository" "yew_api_ecr_repository" {
  name = "yew-api-ecr-repository"
  tags = {
    Name = "yew-api-ecr-repository"
  }
}

///////// ECS //////////

// Fargate Cluster

resource "aws_ecs_cluster" "yew_api_ecs_cluster" {
  name = "yew-api-ecs-cluster"
  tags = {
    Name = "yew-api-ecs-cluster"
  }
}

// Fargate Task Definition
// defines the Docker container settings for the application

resource "aws_ecs_task_definition" "yew_api_task" {
  family                   = "yew-api-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256"  # Smallest possible
  memory                   = "512"  # Smallest possible
  execution_role_arn       = aws_iam_role.yew_api_ecs_task_execution_role.arn
  task_role_arn            = aws_iam_role.yew_api_ecs_task_execution_role.arn

  container_definitions = jsonencode([
    {
      name      = "yew-api-container"
      image     = "${aws_ecr_repository.yew_api_ecr_repository.repository_url}:v0.0.4"
      essential = true
      portMappings = [
        {
          containerPort = 8443
          hostPort      = 8443  # Mapping the same port
        }
      ]
      healthCheck = {
        command     = ["CMD-SHELL", "curl -f http://localhost:8443/healthcheck || exit 1"]
        interval    = 60   # Interval between health checks (in seconds)
        timeout     = 30   # Time before health check times out (in seconds)
        retries     = 5    # Number of retries before considering the container unhealthy
        startPeriod = 60   # Grace period before starting health checks (in seconds)
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = "/ecs/yew_api_log_group"  # Log group name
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

resource "aws_ecs_service" "yew_api_service" {
  name            = "yew-api-service"
  cluster         = aws_ecs_cluster.yew_api_ecs_cluster.id
  task_definition = aws_ecs_task_definition.yew_api_task.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets         = [
      aws_subnet.yew_subnet_a.id,
      aws_subnet.yew_subnet_b.id
    ]
    security_groups = [aws_security_group.yew_api_security_group.id]
    # assign_public_ip = true
  }

  load_balancer {
    target_group_arn = aws_lb_target_group.yew_api_target_group.arn
    container_name   = "yew-api-container"
    container_port   = 8443
  }

  tags = {
    Name = "yew-api-service"
  }
}