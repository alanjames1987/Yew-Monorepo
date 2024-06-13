resource "aws_acm_certificate" "yew_certificate" {
  domain_name               = "yewsearch.com"
  subject_alternative_names = ["*.yewsearch.com"]
  validation_method         = "DNS"
  tags = {
    Name = "yew-certificate"
  }
}

# Define a local variable to hold unique validation records
locals {
  unique_domain_validation_records = distinct([
    for dvo in aws_acm_certificate.yew_certificate.domain_validation_options : {
      name         = dvo.resource_record_name
      type         = dvo.resource_record_type
      record_value = dvo.resource_record_value
    }
  ])
}

# Iterate over unique validation records to create Route 53 records
resource "aws_route53_record" "yewsearch_com_validation" {
  for_each = {
    for idx, record in local.unique_domain_validation_records : idx => record
  }

  zone_id = "Z02743202KGYEXXRMFM6K"
  name    = each.value.name
  type    = each.value.type
  ttl     = 300
  records = [each.value.record_value]
}

// Existing Route 53 Records for Application Traffic
resource "aws_route53_record" "api_yewsearch_com_route53" {
  zone_id         = "Z02743202KGYEXXRMFM6K"
  name            = "api.yewsearch.com"
  type            = "CNAME"
  ttl             = 300
  allow_overwrite = true
  records         = [var.load_balancer_dns_name]
}

resource "aws_route53_record" "app_yewsearch_com_route53" {
  zone_id         = "Z02743202KGYEXXRMFM6K"
  name            = "app.yewsearch.com"
  type            = "CNAME"
  ttl             = 300
  allow_overwrite = true
  records         = [var.load_balancer_dns_name]
}

resource "aws_route53_record" "www_yewsearch_com_route53" {
  zone_id         = "Z02743202KGYEXXRMFM6K"
  name            = "www.yewsearch.com"
  type            = "CNAME"
  ttl             = 300
  allow_overwrite = true
  records         = [var.load_balancer_dns_name]
}

// ACM Certificate Validation
resource "aws_acm_certificate_validation" "yew_certificate_validation" {
  certificate_arn         = aws_acm_certificate.yew_certificate.arn
  validation_record_fqdns = [for record in aws_route53_record.yewsearch_com_validation : record.fqdn]
}
