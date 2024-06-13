output "yew_certificate" {
  value = aws_acm_certificate.yew_certificate
}

output "yewsearch_com_validation" {
  value = aws_route53_record.yewsearch_com_validation
}

output "api_yewsearch_com_route53" {
  value = aws_route53_record.api_yewsearch_com_route53
}

output "app_yewsearch_com_route53" {
  value = aws_route53_record.app_yewsearch_com_route53
}

output "www_yewsearch_com_route53" {
  value = aws_route53_record.www_yewsearch_com_route53
}

# output "yew_certificate_validation" {
#   value = aws_acm_certificate_validation.yew_certificate_validation
# }
