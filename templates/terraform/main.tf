# Least-privilege IAM for looker-core-admin (docs/iam-permissions.md). Every value comes from variables.
# Governance model (spec §3, ADR 0002): each managed Google Group holds roles/looker.instanceUser on the Looker
# project; the backend's service account manages the members of those groups only, never domain-wide.

terraform {
  required_providers {
    google = {
      source = "hashicorp/google"
    }
  }
}

# Sign-in to the instance through group membership only: no individual binding (an individual binding is drift).
# roles/looker.instanceUser: https://docs.cloud.google.com/looker/docs/looker-core-access-control
resource "google_project_iam_member" "managed_group_instance_user" {
  for_each = toset(var.managed_group_emails)
  project  = var.looker_project_id
  role     = "roles/looker.instanceUser"
  member   = "group:${each.value}"
}

# Read the project IAM policy to detect direct user bindings (drift). Custom role with one permission.
resource "google_project_iam_custom_role" "iam_policy_reader" {
  project     = var.looker_project_id
  role_id     = var.iam_reader_role_id
  title       = "looker-core-admin IAM policy reader"
  permissions = ["resourcemanager.projects.getIamPolicy"]
}

resource "google_project_iam_member" "backend_iam_policy_reader" {
  project = var.looker_project_id
  role    = google_project_iam_custom_role.iam_policy_reader.id
  member  = "serviceAccount:${var.backend_service_account_email}"
}

# The backend's service account is a MANAGER of each managed group, so it can add and remove members of those
# groups only. google_cloud_identity_group_membership needs the group's resource name (groups/<id>).
resource "google_cloud_identity_group_membership" "backend_manager" {
  for_each = var.managed_group_ids
  group    = each.value
  preferred_member_key {
    id = var.backend_service_account_email
  }
  roles {
    name = "MEMBER"
  }
  roles {
    name = "MANAGER"
  }
}
