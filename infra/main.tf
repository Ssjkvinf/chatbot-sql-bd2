terraform {
  required_version = ">= 1.6"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 4.0"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
    # azurerm todavia no expone la oferta gratuita de Azure SQL; se crea la base con la API de Azure (azapi)
    azapi = {
      source  = "Azure/azapi"
      version = "~> 2.0"
    }
  }
}

provider "azurerm" {
  features {}
  # El ID de suscripcion llega por la variable de entorno ARM_SUBSCRIPTION_ID (no se escribe en el codigo).
  # Los proveedores de recursos se registraron antes con "az provider register".
  resource_provider_registrations = "none"
}

locals {
  etiquetas = {
    proyecto = "chatbot-sql-bd2"
    curso    = "base-de-datos-2"
    gestion  = "terraform"
  }
}

# Sufijo aleatorio: los nombres del App Service y del servidor SQL deben ser unicos en todo Azure
resource "random_string" "sufijo" {
  length  = 5
  upper   = false
  special = false
}

# Contrasenas generadas por Terraform; nunca se escriben a mano ni se suben al repositorio
resource "random_password" "sql_admin" {
  length      = 28
  special     = false
  min_lower   = 4
  min_upper   = 4
  min_numeric = 4
}

resource "random_password" "app_db" {
  length      = 28
  special     = false
  min_lower   = 4
  min_upper   = 4
  min_numeric = 4
}

resource "azurerm_resource_group" "rg" {
  name     = "rg-chatbot-sql-bd2"
  location = var.ubicacion
  tags     = local.etiquetas
}

# ---------- Base de datos: Azure SQL Database (oferta gratuita, serverless) ----------
resource "azurerm_mssql_server" "sql" {
  name                          = "sql-chatbot-${random_string.sufijo.result}"
  resource_group_name           = azurerm_resource_group.rg.name
  location                      = azurerm_resource_group.rg.location
  version                       = "12.0"
  administrator_login           = var.sql_admin_usuario
  administrator_login_password  = random_password.sql_admin.result
  minimum_tls_version           = "1.2"
  public_network_access_enabled = true
  tags                          = local.etiquetas
}

# Base de datos serverless con la OFERTA GRATUITA de Azure SQL (100 000 vCore-segundos al mes).
# Si se agota lo gratis, la base se PAUSA hasta el mes siguiente (AutoPause) y no cobra.
# Se usa azapi porque azurerm (v4.81) no tiene los argumentos use_free_limit / free_limit_exhaustion_behavior.
resource "azapi_resource" "bd" {
  type      = "Microsoft.Sql/servers/databases@2024-05-01-preview"
  name      = var.nombre_bd
  parent_id = azurerm_mssql_server.sql.id
  location  = azurerm_resource_group.rg.location
  tags      = local.etiquetas

  body = {
    sku = {
      name     = "GP_S_Gen5"
      tier     = "GeneralPurpose"
      family   = "Gen5"
      capacity = 1
    }
    properties = {
      collation                        = "SQL_Latin1_General_CP1_CI_AS"
      maxSizeBytes                     = 34359738368 # 32 GB
      autoPauseDelay                   = 60
      minCapacity                      = 0.5
      requestedBackupStorageRedundancy = "Local"
      zoneRedundant                    = false
      useFreeLimit                     = true
      freeLimitExhaustionBehavior      = "AutoPause"
    }
  }
}

# Permite que los servicios internos de Azure (por ejemplo App Service) lleguen al servidor.
# Los runners de GitHub Actions NO entran por aqui: el workflow abre el firewall solo para su IP.
resource "azurerm_mssql_firewall_rule" "servicios_azure" {
  name             = "PermitirServiciosDeAzure"
  server_id        = azurerm_mssql_server.sql.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

# ---------- Aplicacion: App Service (plan gratuito F1, Linux, Node.js) ----------
resource "azurerm_service_plan" "plan" {
  name                = "plan-chatbot-sql-bd2"
  resource_group_name = azurerm_resource_group.rg.name
  location            = var.ubicacion_web
  os_type             = "Linux"
  sku_name            = "F1"
  tags                = local.etiquetas
}

resource "azurerm_linux_web_app" "app" {
  name                = "app-chatbot-sql-${random_string.sufijo.result}"
  resource_group_name = azurerm_resource_group.rg.name
  location            = var.ubicacion_web
  service_plan_id     = azurerm_service_plan.plan.id
  https_only          = true
  tags                = local.etiquetas

  # Para que GitHub Actions pueda desplegar con el perfil de publicacion
  webdeploy_publish_basic_authentication_enabled = true
  ftp_publish_basic_authentication_enabled       = false

  site_config {
    always_on           = false # el plan F1 no admite "siempre encendido"
    ftps_state          = "Disabled"
    minimum_tls_version = "1.2"
    app_command_line    = "npm start"
    application_stack {
      node_version = "22-lts"
    }
  }

  app_settings = {
    DB_SERVER                       = azurerm_mssql_server.sql.fully_qualified_domain_name
    DB_NAME                         = var.nombre_bd
    DB_USER                         = "chatbot_app"
    DB_PASSWORD                     = random_password.app_db.result
    GEMINI_API_KEY                  = var.gemini_api_key
    GEMINI_MODEL                    = var.modelos_gemini
    SCM_DO_BUILD_DURING_DEPLOYMENT  = "false"
    WEBSITE_NODE_DEFAULT_VERSION    = "~22"
  }

  lifecycle {
    ignore_changes = [tags["hidden-link: /app-insights-resource-id"]]
  }
}
