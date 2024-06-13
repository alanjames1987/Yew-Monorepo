// Fargate Cluster

resource "aws_ecs_cluster" "yew_ecs_cluster" {
  name = "yew-ecs-cluster"
  tags = {
    Name = "yew-ecs-cluster"
  }
}

// API service and task definition

resource "aws_ecs_task_definition" "yew_api_task" {
  family                   = "yew-api-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256" # Smallest possible
  memory                   = "512" # Smallest possible
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  container_definitions = jsonencode([
    {
      name      = "yew-api-container"
      image     = "739923678554.dkr.ecr.us-east-1.amazonaws.com/yew-api-ecr-repository:v0.0.7" # resource was manually created
      essential = true
      portMappings = [
        {
          containerPort = 8443
          hostPort      = 8443 # Mapping the same port
        }
      ]
      healthCheck = {
        command     = ["CMD-SHELL", "curl -f http://localhost:8443/healthcheck || exit 1"]
        interval    = 60 # Interval between health checks (in seconds)
        timeout     = 30 # Time before health check times out (in seconds)
        retries     = 5  # Number of retries before considering the container unhealthy
        startPeriod = 60 # Grace period before starting health checks (in seconds)
      }
      logConfiguration = {
        logDriver = "awslogs"
        options = {
          awslogs-group         = "/ecs/yew_api_log_group" # resource was manually created
          awslogs-region        = "us-east-1"
          awslogs-stream-prefix = "yew-api"
        }
      }
    }
  ])

  tags = {
    Name = "yew-api-task"
  }
}

resource "aws_ecs_service" "yew_api_service" {
  name            = "yew-api-service"
  cluster         = aws_ecs_cluster.yew_ecs_cluster.id
  task_definition = aws_ecs_task_definition.yew_api_task.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets = [
      var.subnet_a_id,
      var.subnet_b_id
    ]
    security_groups = [
      var.security_group_id
    ]

    // this is needed for ECS to be able to pull the image from ECR
    // I don't know why this is needed
    // the subnets should allow traffic to the internet
    // so this should not be needed
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = var.api_load_balancer_target_group_arn
    container_name   = "yew-api-container"
    container_port   = 8443
  }

  tags = {
    Name = "yew-api-service"
  }
}

// App service and task definition

resource "aws_ecs_task_definition" "yew_app_task" {
  family                   = "yew-app-task"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "256" # Smallest possible
  memory                   = "512" # Smallest possible
  execution_role_arn       = var.execution_role_arn
  task_role_arn            = var.task_role_arn

  container_definitions = jsonencode([
    {
      name      = "yew-app-container"
      image     = "739923678554.dkr.ecr.us-east-1.amazonaws.com/yew-app-ecr-repository:v0.0.1" # resource was manually created
      essential = true
      portMappings = [
        {
          containerPort = 8443
          hostPort      = 8443 # Mapping the same port
        }
      ]
      # healthCheck = {
      #   command     = ["CMD-SHELL", "curl -f http://localhost:8443/healthcheck || exit 1"]
      #   interval    = 60 # Interval between health checks (in seconds)
      #   timeout     = 30 # Time before health check times out (in seconds)
      #   retries     = 5  # Number of retries before considering the container unhealthy
      #   startPeriod = 60 # Grace period before starting health checks (in seconds)
      # }
      # logConfiguration = {
      #   logDriver = "awslogs"
      #   options = {
      #     awslogs-group         = "/ecs/yew_app_log_group" # resource was manually created
      #     awslogs-region        = "us-east-1"
      #     awslogs-stream-prefix = "yew-app"
      #   }
      # }
    }
  ])

  tags = {
    Name = "yew-app-task"
  }
}

resource "aws_ecs_service" "yew_app_service" {
  name            = "yew-app-service"
  cluster         = aws_ecs_cluster.yew_ecs_cluster.id
  task_definition = aws_ecs_task_definition.yew_app_task.arn
  desired_count   = 1
  launch_type     = "FARGATE"

  network_configuration {
    subnets = [
      var.subnet_a_id,
      var.subnet_b_id
    ]
    security_groups = [
      var.security_group_id
    ]

    // this is needed for ECS to be able to pull the image from ECR
    // I don't know why this is needed
    // the subnets should allow traffic to the internet
    // so this should not be needed
    assign_public_ip = true
  }

  load_balancer {
    target_group_arn = var.app_load_balancer_target_group_arn
    container_name   = "yew-app-container"
    container_port   = 8443
  }

  tags = {
    Name = "yew-app-service"
  }
}
