output "yew_api_ecs_cluster" {
  value = aws_ecs_cluster.yew_api_ecs_cluster
}

output "yew_api_ecs_task_definition" {
  value = aws_ecs_task_definition.yew_api_task
}

output "yew_api_ecs_service" {
  value = aws_ecs_service.yew_api_service
}