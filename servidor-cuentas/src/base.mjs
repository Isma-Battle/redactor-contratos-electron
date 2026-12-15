// ---------------------------------------------------------------
// Base de datos (PostgreSQL). Cada empresa (un cliente que compró el
// programa) tiene sus usuarios y sus registros; todo lleva empresa_id y
// ninguna consulta de datos se hace sin él.
//
// registros: una fila por registro del programa (un inquilino, una
// factura...), con su colección, su id y el JSON. "rev" es un contador
// por empresa que sube con cada cambio: un equipo pide "lo que cambió
// desde mi rev" para ponerse al día. Lo borrado queda marcado (borrado)
// para que los otros equipos se enteren.
// ---------------------------------------------------------------
import pg from 'pg';

const MIGRACIONES = [
  `CREATE TABLE IF NOT EXISTS empresas (
     id uuid PRIMARY KEY,
     nombre text NOT NULL,
     modulos jsonb,
     max_usuarios integer NOT NULL DEFAULT 0,
     max_equipos integer,
     suspendida boolean NOT NULL DEFAULT false,
     rev bigint NOT NULL DEFAULT 0,
     creada timestamptz NOT NULL DEFAULT now(),
     notas text NOT NULL DEFAULT ''
   )`,
  `CREATE TABLE IF NOT EXISTS usuarios (
     id uuid PRIMARY KEY,
     empresa_id uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
     email text NOT NULL UNIQUE,
     nombre text NOT NULL DEFAULT '',
     clave text NOT NULL,
     debe_cambiar boolean NOT NULL DEFAULT false,
     rol text NOT NULL DEFAULT '',
     modulos jsonb,
     suspendido boolean NOT NULL DEFAULT false,
     fallos integer NOT NULL DEFAULT 0,
     bloqueado_hasta timestamptz,
     creado timestamptz NOT NULL DEFAULT now(),
     ultimo_ingreso timestamptz
   )`,
  `CREATE INDEX IF NOT EXISTS usuarios_empresa ON usuarios(empresa_id)`,
  `CREATE TABLE IF NOT EXISTS sesiones (
     token_hash text PRIMARY KEY,
     usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
     equipo text NOT NULL,
     equipo_nombre text NOT NULL DEFAULT '',
     creada timestamptz NOT NULL DEFAULT now(),
     ultima timestamptz NOT NULL DEFAULT now(),
     expira timestamptz NOT NULL
   )`,
  `CREATE INDEX IF NOT EXISTS sesiones_usuario ON sesiones(usuario_id)`,
  `CREATE TABLE IF NOT EXISTS registros (
     empresa_id uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
     coleccion text NOT NULL,
     id text NOT NULL,
     datos jsonb,
     borrado boolean NOT NULL DEFAULT false,
     rev bigint NOT NULL,
     actualizado timestamptz NOT NULL DEFAULT now(),
     actualizado_por uuid,
     PRIMARY KEY (empresa_id, coleccion, id)
   )`,
  `CREATE INDEX IF NOT EXISTS registros_rev ON registros(empresa_id, rev)`,
  // Claves de licencia antiguas ya convertidas en cuenta.
  `CREATE TABLE IF NOT EXISTS licencias_vinculadas (
     clave text PRIMARY KEY,
     usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
     empresa_id uuid NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
     vinculada timestamptz NOT NULL DEFAULT now()
   )`
];

// DATABASE_URL, o la base del docker-compose con POSTGRES_PASSWORD.
export function urlBase() {
  const url = (process.env.DATABASE_URL || '').trim();
  if (url) return url;
  const pw = (process.env.POSTGRES_PASSWORD || '').trim();
  return pw ? 'postgres://renthouse:' + encodeURIComponent(pw) + '@' + ((process.env.DB_HOST || 'db').trim()) + ':5432/renthouse' : '';
}

export async function abrirBase(url) {
  const pool = new pg.Pool({ connectionString: url, max: 8, idleTimeoutMillis: 30000 });
  pool.on('error', (err) => console.error(new Date().toISOString(), 'PostgreSQL:', err.message));
  // La base puede tardar unos segundos en aceptar conexiones al arrancar.
  for (let intento = 1; ; intento++) {
    try { await pool.query('SELECT 1'); break; }
    catch (err) {
      if (intento >= 30) throw err;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  for (const sql of MIGRACIONES) await pool.query(sql);
  return {
    pool,
    consulta: (sql, params) => pool.query(sql, params),
    // fn(cliente) dentro de una transacción; se deshace si lanza un error.
    async transaccion(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const r = await fn(c);
        await c.query('COMMIT');
        return r;
      } catch (err) {
        await c.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        c.release();
      }
    }
  };
}
