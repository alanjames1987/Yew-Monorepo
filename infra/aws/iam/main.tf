// needed to allow ECS to execute tasks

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

// needed to allow ECS tasks to pull images from ECR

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
        Resource = "arn:aws:ecr:us-east-1:739923678554:repository/yew-api-ecr-repository" ## resource was manually created
      },
      {
        Effect   = "Allow",
        Action   = "ecr:GetAuthorizationToken",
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
