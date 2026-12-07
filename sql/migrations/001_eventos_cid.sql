
-- Agenda del CID (la hora se almacena con zona horaria).
CREATE TABLE IF NOT EXISTS eventos_cid (
  id SERIAL PRIMARY KEY,
  titulo VARCHAR(120) NOT NULL,
  inicio TIMESTAMPTZ NOT NULL,
  fin TIMESTAMPTZ NOT NULL CHECK (fin > inicio),
  espacio VARCHAR(40) NOT NULL CHECK (espacio IN ('Sala principal','Cubículo 1','Cubículo 2','Todo el CID')),
  impacto VARCHAR(20) NOT NULL CHECK (impacto IN ('Bajo','Moderado','Alto','Desconocido')),
  acceso VARCHAR(40) NOT NULL CHECK (acceso IN ('Sin restricciones','Acceso parcial','Reservado para el evento')),
  descripcion VARCHAR(1000) NOT NULL DEFAULT '',
  estado VARCHAR(20) NOT NULL DEFAULT 'borrador' CHECK (estado IN ('borrador','publicado','cancelado')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS eventos_cid_inicio_idx ON eventos_cid (inicio);
CREATE INDEX IF NOT EXISTS eventos_cid_publicados_idx ON eventos_cid (fin,inicio) WHERE estado='publicado';
