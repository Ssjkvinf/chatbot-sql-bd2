-- Esquema de la tienda (idempotente: se puede ejecutar muchas veces sin perder datos)
IF SCHEMA_ID(N'tienda') IS NULL EXEC (N'CREATE SCHEMA tienda');
GO

IF OBJECT_ID(N'tienda.categorias', N'U') IS NULL
CREATE TABLE tienda.categorias (
    id     INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_categorias PRIMARY KEY,
    nombre NVARCHAR(60)      NOT NULL CONSTRAINT uq_categorias_nombre UNIQUE
);
GO

IF OBJECT_ID(N'tienda.productos', N'U') IS NULL
CREATE TABLE tienda.productos (
    id           INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_productos PRIMARY KEY,
    nombre       NVARCHAR(100)     NOT NULL,
    categoria_id INT               NOT NULL CONSTRAINT fk_productos_categoria REFERENCES tienda.categorias (id),
    precio       DECIMAL(10,2)     NOT NULL CONSTRAINT ck_productos_precio CHECK (precio >= 0),
    stock        INT               NOT NULL CONSTRAINT df_productos_stock DEFAULT 0 CONSTRAINT ck_productos_stock CHECK (stock >= 0)
);
GO

IF OBJECT_ID(N'tienda.clientes', N'U') IS NULL
CREATE TABLE tienda.clientes (
    id             INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_clientes PRIMARY KEY,
    nombre         NVARCHAR(100)     NOT NULL,
    email          NVARCHAR(120)     NOT NULL CONSTRAINT uq_clientes_email UNIQUE,
    ciudad         NVARCHAR(60)      NOT NULL,
    fecha_registro DATE              NOT NULL CONSTRAINT df_clientes_fecha DEFAULT (CONVERT(date, GETDATE()))
);
GO

IF OBJECT_ID(N'tienda.pedidos', N'U') IS NULL
CREATE TABLE tienda.pedidos (
    id          INT IDENTITY(1,1) NOT NULL CONSTRAINT pk_pedidos PRIMARY KEY,
    cliente_id  INT               NOT NULL CONSTRAINT fk_pedidos_cliente REFERENCES tienda.clientes (id),
    producto_id INT               NOT NULL CONSTRAINT fk_pedidos_producto REFERENCES tienda.productos (id),
    cantidad    INT               NOT NULL CONSTRAINT ck_pedidos_cantidad CHECK (cantidad > 0),
    fecha       DATE              NOT NULL CONSTRAINT df_pedidos_fecha DEFAULT (CONVERT(date, GETDATE())),
    estado      NVARCHAR(20)      NOT NULL CONSTRAINT df_pedidos_estado DEFAULT (N'pendiente')
                CONSTRAINT ck_pedidos_estado CHECK (estado IN (N'pendiente', N'enviado', N'entregado', N'cancelado'))
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_productos_categoria' AND object_id = OBJECT_ID(N'tienda.productos'))
    CREATE INDEX ix_productos_categoria ON tienda.productos (categoria_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_pedidos_cliente' AND object_id = OBJECT_ID(N'tienda.pedidos'))
    CREATE INDEX ix_pedidos_cliente ON tienda.pedidos (cliente_id);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'ix_pedidos_producto' AND object_id = OBJECT_ID(N'tienda.pedidos'))
    CREATE INDEX ix_pedidos_producto ON tienda.pedidos (producto_id);
GO
