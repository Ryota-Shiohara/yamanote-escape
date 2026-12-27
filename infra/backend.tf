terraform {
  backend "gcs" {
    bucket = "yamanote-escape-tfstate"
    prefix = "terraform/infra"
  }
}
