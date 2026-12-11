-- Usuario de la aplicacion con permisos MINIMOS.
-- Solo puede leer y modificar DATOS del esquema "tienda". No puede crear, alterar ni borrar objetos.
-- $(APP_DB_PASSWORD) lo reemplaza scripts/cargar-bd.js con el secreto de GitHub (nunca esta escrito aqui).
IF DATABASE_PRINCIPAL_ID(N'chatbot_app') IS NULL
    CREATE USER chatbot_app WITH PASSWORD = '$(APP_DB_PASSWORD)', DEFAULT_SCHEMA = tienda;
ELSE
    ALTER USER chatbot_app WITH PASSWORD = '$(APP_DB_PASSWORD)';
GO

-- Si una version anterior de este script dejo DENY sobre el esquema, se quitan (ocultaban las tablas al usuario).
REVOKE ALTER, CONTROL, REFERENCES, TAKE OWNERSHIP ON SCHEMA::tienda FROM chatbot_app;
GO

-- Solo datos (no ALTER, no CONTROL) y poder ver la estructura para que el LLM conozca el esquema.
GRANT SELECT, INSERT, UPDATE, DELETE, VIEW DEFINITION ON SCHEMA::tienda TO chatbot_app;
GO

DENY CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, CREATE FUNCTION, CREATE SCHEMA TO chatbot_app;
GO
