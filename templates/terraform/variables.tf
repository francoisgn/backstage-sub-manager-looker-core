variable "looker_project_id" {
  description = "Project of the Looker (Google Cloud core) instance: <gcp-project-id>"
  type        = string
}

variable "backend_service_account_email" {
  description = "Service account of the Backstage backend: <service-account>@<gcp-project-id>.iam.gserviceaccount.com"
  type        = string
}

variable "managed_group_emails" {
  description = "E-mails of the managed Google Groups (lookerCoreAdmin.governance.managedGroups[].groupEmail)"
  type        = list(string)
}

variable "managed_group_ids" {
  description = "Map of managed group e-mail to its Cloud Identity resource name (groups/<id>)"
  type        = map(string)
}

variable "iam_reader_role_id" {
  description = "Id of the custom role that reads the project IAM policy"
  type        = string
  default     = "lookerCoreAdminIamReader"
}
