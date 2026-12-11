-- SOLO se ejecuta cuando el workflow "Cargar base de datos" se lanza con la opcion reiniciar = true.
-- Borra las tablas de la tienda y el usuario de la app para volver a crearlos desde cero.
IF DATABASE_PRINCIPAL_ID(N'chatbot_app') IS NOT NULL
    DROP USER chatbot_app;
GO
IF OBJECT_ID(N'tienda.pedidos', N'U') IS NOT NULL DROP TABLE tienda.pedidos;
IF OBJECT_ID(N'tienda.clientes', N'U') IS NOT NULL DROP TABLE tienda.clientes;
IF OBJECT_ID(N'tienda.productos', N'U') IS NOT NULL DROP TABLE tienda.productos;
IF OBJECT_ID(N'tienda.categorias', N'U') IS NOT NULL DROP TABLE tienda.categorias;
GO
IF SCHEMA_ID(N'tienda') IS NOT NULL DROP SCHEMA tienda;
GO
