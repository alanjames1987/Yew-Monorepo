variable "execution_role_arn" {
  description = "The ARN of the IAM role that will be used to execute the ECS tasks"
  type        = string
}

variable "task_role_arn" {
  description = "The ARN of the IAM role that will be used to run the ECS tasks"
  type        = string
}

variable "subnet_a_id" {
  description = "The ID of the subnet in the first AZ"
  type        = string
}

variable "subnet_b_id" {
  description = "The ID of the subnet in the second AZ"
  type        = string
}

variable "security_group_id" {
  description = "The ID of the security group that will be used to allow traffic to the internet"
  type        = string
}

variable "api_load_balancer_target_group_arn" {
  description = "The ARN of the target group for the load balancer"
  type        = string
}

variable "app_load_balancer_target_group_arn" {
  description = "The ARN of the target group for the load balancer"
  type        = string
}

variable "www_load_balancer_target_group_arn" {
  description = "The ARN of the target group for the load balancer"
  type        = string
}
