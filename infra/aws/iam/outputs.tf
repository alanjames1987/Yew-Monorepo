output "yew_api_ecs_task_execution_role" {
  value = aws_iam_role.yew_api_ecs_task_execution_role
}

output "yew_api_ecr_pull_policy" {
  value = aws_iam_policy.yew_api_ecr_pull_policy
}

output "yew_api_ecs_task_execution_role_policy" {
  value = aws_iam_role_policy_attachment.yew_api_ecs_task_execution_role_policy
}

output "yew_api_ecr_pull_policy_attachment" {
  value = aws_iam_role_policy_attachment.yew_api_ecr_pull_policy_attachment
}
