resource "aws_acm_certificate" "yew_certificate" {
  domain_name               = "yewsearch.com"
  subject_alternative_names = ["*.yewsearch.com"]
  validation_method         = "DNS"
  tags = {
    Name = "yew-certificate"
  }
}

// DNS Validation Record for yewsearch.com and *.yewsearch.com
resource "aws_route53_record" "yewsearch_com_validation" {
  zone_id = "Z02743202KGYEXXRMFM6K"
  name    = "_8ec5cf8fc76268cae2ecd34eb9c5f23c.yewsearch.com" // CNAME name from the screenshot
  type    = "CNAME"
  ttl     = 300
  records = ["_fb452babab4e30dca75e36e09e204645.sdgjtddhdhz.acm-validations.aws"] // CNAME value from the screenshot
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
# resource "aws_acm_certificate_validation" "yew_certificate_validation" {
#   certificate_arn = aws_acm_certificate.yew_certificate.arn
#   validation_record_fqdns = [
#     aws_route53_record.yewsearch_com_validation.fqdn
#   ]
# }