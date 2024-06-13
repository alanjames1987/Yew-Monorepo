provider "aws" {
  region = "us-east-1"
}

module "iam" {
  source = "./iam"
}

module "dns" {
  source                 = "./dns"
  load_balancer_dns_name = module.network.yew_load_balancer.dns_name
}

module "network" {
  source          = "./network"
  certificate_arn = module.dns.yew_certificate.arn
}

module "compute" {
  source = "./compute"

  execution_role_arn = module.iam.yew_api_ecs_task_execution_role.arn
  task_role_arn      = module.iam.yew_api_ecs_task_execution_role.arn

  subnet_a_id                        = module.network.yew_subnet_a.id
  subnet_b_id                        = module.network.yew_subnet_b.id
  security_group_id                  = module.network.yew_security_group.id
  api_load_balancer_target_group_arn = module.network.yew_api_target_group.arn
  app_load_balancer_target_group_arn = module.network.yew_app_target_group.arn
  www_load_balancer_target_group_arn = module.network.yew_www_target_group.arn
}

# output "vpc_id" {
#   value = module.network.vpc_id
# }
