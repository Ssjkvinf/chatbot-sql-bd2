-- Datos de ejemplo (solo se insertan si la tabla esta vacia, asi un nuevo despliegue no duplica ni pisa tus cambios)
IF NOT EXISTS (SELECT 1 FROM tienda.categorias)
INSERT INTO tienda.categorias (nombre) VALUES
    (N'Tecnología'), (N'Hogar'), (N'Papelería'), (N'Deportes'), (N'Libros');
GO

IF NOT EXISTS (SELECT 1 FROM tienda.productos)
INSERT INTO tienda.productos (nombre, categoria_id, precio, stock)
SELECT v.nombre, c.id, v.precio, v.stock
FROM (VALUES
    (N'Mouse inalámbrico',           N'Tecnología', 45.90, 40),
    (N'Teclado mecánico',            N'Tecnología', 189.00, 15),
    (N'Audífonos Bluetooth',         N'Tecnología', 129.50, 25),
    (N'Cargador USB-C 65W',          N'Tecnología', 65.00, 60),
    (N'Monitor 24 pulgadas',         N'Tecnología', 649.00, 8),
    (N'Lámpara de escritorio LED',   N'Hogar', 79.90, 30),
    (N'Termo de acero 1L',           N'Hogar', 54.00, 45),
    (N'Organizador de cables',       N'Hogar', 19.90, 100),
    (N'Cuaderno universitario A4',   N'Papelería', 12.50, 200),
    (N'Set de resaltadores',         N'Papelería', 18.00, 80),
    (N'Agenda 2027',                 N'Papelería', 35.00, 50),
    (N'Pelota de fútbol N5',         N'Deportes', 89.00, 20),
    (N'Botella deportiva',           N'Deportes', 29.90, 70),
    (N'Fundamentos de Bases de Datos', N'Libros', 120.00, 12),
    (N'SQL para principiantes',      N'Libros', 85.50, 18)
) AS v (nombre, categoria, precio, stock)
JOIN tienda.categorias c ON c.nombre = v.categoria;
GO

IF NOT EXISTS (SELECT 1 FROM tienda.clientes)
INSERT INTO tienda.clientes (nombre, email, ciudad, fecha_registro) VALUES
    (N'Rosa Mamani',    N'rosa.mamani@example.com',    N'Tacna',    '20260105'),
    (N'Luis Quispe',    N'luis.quispe@example.com',    N'Tacna',    '20260212'),
    (N'Carla Flores',   N'carla.flores@example.com',   N'Lima',     '20260301'),
    (N'Diego Ramos',    N'diego.ramos@example.com',    N'Arequipa', '20260318'),
    (N'María Condori',  N'maria.condori@example.com',  N'Cusco',    '20260422'),
    (N'José Huanca',    N'jose.huanca@example.com',    N'Tacna',    '20260530'),
    (N'Ana Salas',      N'ana.salas@example.com',      N'Lima',     '20260614'),
    (N'Pedro Choque',   N'pedro.choque@example.com',   N'Puno',     '20260720'),
    (N'Lucía Vargas',   N'lucia.vargas@example.com',   N'Arequipa', '20260809'),
    (N'Mateo Paredes',  N'mateo.paredes@example.com',  N'Lima',     '20260915');
GO

IF NOT EXISTS (SELECT 1 FROM tienda.pedidos)
INSERT INTO tienda.pedidos (cliente_id, producto_id, cantidad, fecha, estado)
SELECT cl.id, pr.id, v.cantidad, v.fecha, v.estado
FROM (VALUES
    (N'rosa.mamani@example.com',   N'Mouse inalámbrico',            2, '20260915', N'entregado'),
    (N'rosa.mamani@example.com',   N'Cuaderno universitario A4',    5, '20261002', N'entregado'),
    (N'luis.quispe@example.com',   N'Teclado mecánico',             1, '20260918', N'entregado'),
    (N'luis.quispe@example.com',   N'Audífonos Bluetooth',          1, '20261020', N'enviado'),
    (N'carla.flores@example.com',  N'Monitor 24 pulgadas',          1, '20260925', N'entregado'),
    (N'carla.flores@example.com',  N'Organizador de cables',        3, '20261105', N'entregado'),
    (N'diego.ramos@example.com',   N'Pelota de fútbol N5',          2, '20261008', N'entregado'),
    (N'diego.ramos@example.com',   N'Botella deportiva',            2, '20261112', N'enviado'),
    (N'maria.condori@example.com', N'Lámpara de escritorio LED',    1, '20261015', N'entregado'),
    (N'maria.condori@example.com', N'Termo de acero 1L',            2, '20261118', N'pendiente'),
    (N'jose.huanca@example.com',   N'Fundamentos de Bases de Datos',1, '20261022', N'entregado'),
    (N'jose.huanca@example.com',   N'SQL para principiantes',       1, '20261122', N'enviado'),
    (N'ana.salas@example.com',     N'Cargador USB-C 65W',           2, '20261025', N'entregado'),
    (N'ana.salas@example.com',     N'Mouse inalámbrico',            1, '20261125', N'pendiente'),
    (N'pedro.choque@example.com',  N'Agenda 2027',                  3, '20261030', N'entregado'),
    (N'pedro.choque@example.com',  N'Set de resaltadores',          4, '20261128', N'pendiente'),
    (N'lucia.vargas@example.com',  N'Audífonos Bluetooth',          1, '20261102', N'cancelado'),
    (N'lucia.vargas@example.com',  N'Teclado mecánico',             1, '20261129', N'pendiente'),
    (N'mateo.paredes@example.com', N'Monitor 24 pulgadas',          1, '20261110', N'enviado'),
    (N'mateo.paredes@example.com', N'Cargador USB-C 65W',           1, '20261203', N'pendiente'),
    (N'rosa.mamani@example.com',   N'Termo de acero 1L',            1, '20261204', N'pendiente'),
    (N'luis.quispe@example.com',   N'Pelota de fútbol N5',          1, '20261205', N'pendiente'),
    (N'carla.flores@example.com',  N'SQL para principiantes',       2, '20261206', N'enviado'),
    (N'jose.huanca@example.com',   N'Lámpara de escritorio LED',    1, '20261208', N'pendiente')
) AS v (email, producto, cantidad, fecha, estado)
JOIN tienda.clientes cl ON cl.email = v.email
JOIN tienda.productos pr ON pr.nombre = v.producto;
GO
