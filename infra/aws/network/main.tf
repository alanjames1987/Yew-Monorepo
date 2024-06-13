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

# // Internet Gateway
# // this provides a way to access the internet via the VPC
# // allows inbound and outbound traffic to the internet

resource "aws_internet_gateway" "yew_api_internet_gateway" {
  vpc_id = aws_vpc.yew_vpc.id
  tags = {
    Name = "yew-api-internet-gateway"
  }
}

# // Route Table
# // routes traffic to the internet gateway for public subnet

resource "aws_route_table" "yew_route_table" {
  vpc_id = aws_vpc.yew_vpc.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.yew_api_internet_gateway.id
  }

  tags = {
    Name = "yew-public-rt"
  }
}

# // Route Table Associations
# // associates each subnet with its appropriate route table

resource "aws_route_table_association" "yew_route_table_assoc_a" {
  subnet_id      = aws_subnet.yew_subnet_a.id
  route_table_id = aws_route_table.yew_route_table.id
}

resource "aws_route_table_association" "yew_route_table_assoc_b" {
  subnet_id      = aws_subnet.yew_subnet_b.id
  route_table_id = aws_route_table.yew_route_table.id
}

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
    from_port   = 443
    to_port     = 443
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

resource "aws_lb" "yew_load_balancer" {
  name               = "yew-load-balancer"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.yew_api_security_group.id]
  subnets = [
    aws_subnet.yew_subnet_a.id,
    aws_subnet.yew_subnet_b.id
  ]
  tags = {
    Name = "yew-load-balancer"
  }
}

// Listener for the Load Balancer

resource "aws_lb_listener" "yew_http_load_balancer_listener" {
  load_balancer_arn = aws_lb.yew_load_balancer.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew_api_target_group.arn
  }

  # default_action {
  #   type = "redirect"
  #   redirect {
  #     protocol    = "HTTPS"
  #     port        = "443"
  #     status_code = "HTTP_301"
  #   }
  # }
}

# resource "aws_lb_listener" "yew_https_load_balancer_listener" {
#   load_balancer_arn = aws_lb.yew_load_balancer.arn
#   port              = 443 # The port the load balancer listens on
#   protocol          = "HTTPS"
#   certificate_arn   = var.certificate_arn

#   default_action {
#     type             = "forward"
#     target_group_arn = aws_lb_target_group.yew_api_target_group.arn
#   }
# }

// Listener rules

resource "aws_lb_listener_rule" "yew_api_load_balancer_listener_rule" {
  listener_arn = aws_lb_listener.yew_http_load_balancer_listener.arn
  priority     = 10
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew_api_target_group.arn
  }
  condition {
    host_header {
      values = ["api.yewsearch.com"]
    }
  }
}

resource "aws_lb_listener_rule" "yew_app_load_balancer_listener_rule" {
  listener_arn = aws_lb_listener.yew_http_load_balancer_listener.arn
  priority     = 11
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew_app_target_group.arn
  }
  condition {
    host_header {
      values = ["app.yewsearch.com"]
    }
  }
}

resource "aws_lb_listener_rule" "yew_www_load_balancer_listener_rule" {
  listener_arn = aws_lb_listener.yew_http_load_balancer_listener.arn
  priority     = 12
  action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.yew_www_target_group.arn
  }
  condition {
    host_header {
      values = ["www.yewsearch.com"]
    }
  }
}

// Target Group for the Load Balancer

resource "aws_lb_target_group" "yew_api_target_group" {
  name        = "yew-api-target-group"
  port        = 8443 # The port the load balancer will use to forward traffic
  protocol    = "HTTP"
  vpc_id      = aws_vpc.yew_vpc.id
  target_type = "ip" # Must be 'ip' for awsvpc network mode

  health_check {
    path                = "/healthcheck" # Path for the health check
    interval            = 60             # Interval between health checks (in seconds)
    timeout             = 30             # Time before health check times out (in seconds)
    healthy_threshold   = 5              # Number of consecutive health checks before considering the target healthy
    unhealthy_threshold = 5              # Number of consecutive health checks before considering the target unhealthy
    matcher             = 200            # Expected HTTP response codes
  }

  tags = {
    Name = "yew-api-target-group"
  }
}

resource "aws_lb_target_group" "yew_app_target_group" {
  name        = "yew-app-target-group"
  port        = 8443 # The port the load balancer will use to forward traffic
  protocol    = "HTTP"
  vpc_id      = aws_vpc.yew_vpc.id
  target_type = "ip" # Must be 'ip' for awsvpc network mode

  health_check {
    path                = "/healthcheck" # Path for the health check
    interval            = 60             # Interval between health checks (in seconds)
    timeout             = 30             # Time before health check times out (in seconds)
    healthy_threshold   = 5              # Number of consecutive health checks before considering the target healthy
    unhealthy_threshold = 5              # Number of consecutive health checks before considering the target unhealthy
    matcher             = 200            # Expected HTTP response codes
  }

  tags = {
    Name = "yew-app-target-group"
  }
}

resource "aws_lb_target_group" "yew_www_target_group" {
  name        = "yew-www-target-group"
  port        = 8443 # The port the load balancer will use to forward traffic
  protocol    = "HTTP"
  vpc_id      = aws_vpc.yew_vpc.id
  target_type = "ip" # Must be 'ip' for awsvpc network mode

  health_check {
    path                = "/healthcheck" # Path for the health check
    interval            = 60             # Interval between health checks (in seconds)
    timeout             = 30             # Time before health check times out (in seconds)
    healthy_threshold   = 5              # Number of consecutive health checks before considering the target healthy
    unhealthy_threshold = 5              # Number of consecutive health checks before considering the target unhealthy
    matcher             = 200            # Expected HTTP response codes
  }

  tags = {
    Name = "yew-www-target-group"
  }
}