# The Jenkins host, its security group and its IAM role are no longer managed here.
# destroy = false takes them out of state without deleting them. Delete them by hand in the console once the new pipeline is verified.
removed {
  from = aws_instance.jenkins-server
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_security_group.ec2-sec-gr
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_role.roleforjenkins
  lifecycle {
    destroy = false
  }
}

removed {
  from = aws_iam_instance_profile.ec2_profile
  lifecycle {
    destroy = false
  }
}
