variable "ubicacion" {
  description = "Region de Azure. En Azure for Students solo westus3 permite a la vez el plan F1 de App Service y servidores de Azure SQL."
  type        = string
  default     = "westus3"
}

variable "ubicacion_web" {
  description = "Region del plan y de la web app (F1). La base de datos sigue en var.ubicacion; la web app puede estar en otra region."
  type        = string
  default     = "brazilsouth"
}

variable "nombre_bd" {
  type    = string
  default = "chatbotdb"
}

variable "sql_admin_usuario" {
  type    = string
  default = "adminbd2"
}

variable "modelos_gemini" {
  description = "Modelos de Gemini a probar, en orden, separados por coma"
  type        = string
  default     = "gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.8-flash"
}

variable "gemini_api_key" {
  description = "Clave de la API de Gemini (se pasa con TF_VAR_gemini_api_key; nunca en un archivo)"
  type        = string
  sensitive   = true
}
