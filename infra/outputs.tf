output "sitio_url" {
  value = "https://${azurerm_linux_web_app.app.default_hostname}"
}

output "app_nombre" {
  value = azurerm_linux_web_app.app.name
}

output "grupo_recursos" {
  value = azurerm_resource_group.rg.name
}

output "sql_fqdn" {
  value = azurerm_mssql_server.sql.fully_qualified_domain_name
}

output "sql_admin_usuario" {
  value = azurerm_mssql_server.sql.administrator_login
}

output "nombre_bd" {
  value = var.nombre_bd
}

output "sql_admin_password" {
  value     = random_password.sql_admin.result
  sensitive = true
}

output "app_db_password" {
  value     = random_password.app_db.result
  sensitive = true
}
