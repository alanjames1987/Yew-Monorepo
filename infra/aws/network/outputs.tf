// VPC

output "yew_vpc" {
  value = aws_vpc.yew_vpc
}

// Subnets

output "yew_subnet_a" {
  value = aws_subnet.yew_subnet_a
}

output "yew_subnet_b" {
  value = aws_subnet.yew_subnet_b
}

# // Internet Gateway

output "yew_api_internet_gateway" {
  value = aws_internet_gateway.yew_api_internet_gateway
}

# // Route Table

output "yew_public_route_table" {
  value = aws_route_table.yew_route_table
}

# // Route Table Associations

output "yew_route_table_assoc_a" {
  value = aws_route_table_association.yew_route_table_assoc_a
}

output "yew_route_table_assoc_b" {
  value = aws_route_table_association.yew_route_table_assoc_b
}

// Security Group

output "yew_security_group" {
  value = aws_security_group.yew_api_security_group
}

// Application Load Balancer

output "yew_load_balancer" {
  value = aws_lb.yew_load_balancer
}

// Listener for the Load Balancer

output "yew_http_load_balancer_listener" {
  value = aws_lb_listener.yew_http_load_balancer_listener
}

# output "yew_https_load_balancer_listener" {
#   value = aws_lb_listener.yew_https_load_balancer_listener
# }

// Listener rules

output "yew_api_load_balancer_listener_rule" {
  value = aws_lb_listener_rule.yew_api_load_balancer_listener_rule
}

output "yew_app_load_balancer_listener_rule" {
  value = aws_lb_listener_rule.yew_app_load_balancer_listener_rule
}

output "yew_www_load_balancer_listener_rule" {
  value = aws_lb_listener_rule.yew_www_load_balancer_listener_rule
}

// Target Group for the Load Balancer

output "yew_api_target_group" {
  value = aws_lb_target_group.yew_api_target_group
}

output "yew_app_target_group" {
  value = aws_lb_target_group.yew_app_target_group
}

output "yew_www_target_group" {
  value = aws_lb_target_group.yew_www_target_group
}
