# Servidor de cuentas de RentHouse

Cuentas con correo y contraseña, empresas (cada cliente) y sincronización
de los datos del programa. Node 22 + PostgreSQL 16, sin más dependencias
que `pg`.

- Cada empresa ve solo sus datos (`registros.empresa_id`).
- **Módulos** (como las aplicaciones de Odoo): Alquileres, Finanzas, Legal,
  Autopartes y Redactor. El vendedor elige los de cada empresa
  (`empresas.modulos`). **Permisos**: dentro de esos módulos, el dueño elige
  qué pantallas y acciones usa cada usuario (`usuarios.modulos`). Ver
  `src/modulos.mjs`.
- Roles: **vendedor** (administra empresas), **admin** (dueño de una
  empresa, crea sus usuarios) y usuario normal (solo sus secciones).
- El programa sigue funcionando sin internet: trabaja con su archivo local
  y sincroniza cuando hay conexión (`src/sync.mjs` combina los cambios
  campo por campo; la existencia de productos se suma como diferencia).
- Los tokens que recibe el programa se firman con la misma clave Ed25519
  que el servidor de licencias.

## Primer paso: crear tu cuenta de vendedor

La cuenta de vendedor es la tuya: con ella creas las empresas (cada
cliente) desde el programa. Se crea una sola vez, desde el VPS:

1. Abre **PowerShell** en tu computadora y conéctate al VPS:

   ```
   ssh root@162.35.18.189
   ```

2. Ya dentro del VPS, crea la cuenta (cambia el correo y el nombre por los tuyos):

   ```
   docker exec -it renthouse-cuentas node consola.mjs crear-vendedor tucorreo@gmail.com "Tu nombre"
   ```

   Responde algo así:

   ```
   Cuenta de vendedor creada: tucorreo@gmail.com
   Contraseña temporal: abcd-efgh-ijkl
   (se cambia al entrar)
   ```

3. Copia esa contraseña temporal y escribe `exit` para salir del VPS.
4. Abre el programa, entra con tu correo y la contraseña temporal, y elige
   tu contraseña definitiva (mínimo 8 caracteres).
5. En **Configuración → Usuarios y permisos** verás "+ Nueva empresa":
   ahí creas a cada cliente. El programa te da la contraseña temporal del
   dueño de esa empresa para que se la entregues.

Si olvidas tu contraseña, repite el paso 1 y luego:

```
docker exec -it renthouse-cuentas node consola.mjs nueva-clave tucorreo@gmail.com
```

## Rutas

| Ruta | Sesión | Para qué |
|---|---|---|
| `GET /salud` | no | Comprobar que responde |
| `/cuenta/entrar` | no | `{ email, clave, equipo }` |
| `/cuenta/vincular-licencia` | no | Crear la cuenta con una clave de licencia antigua |
| `/cuenta/sesion` | sí | Renovar el token y las secciones |
| `/cuenta/salir` | sí | Cerrar la sesión de ese equipo |
| `/cuenta/cambiar-clave` | sí | `{ actual, nueva }` (cierra las otras sesiones) |
| `/cuenta/verificar-clave` | sí | `{ clave }` (quitar el PIN olvidado) |
| `/admin` | sí | Empresas y usuarios (`accion`: `empresas-listar`, `empresa-crear`, `empresa-borrar`, `usuario-crear`...) |
| `/sync` | sí | `{ rev, cambios: [{ c, id, base, datos }] }` |

Sesión: `Authorization: Bearer <token>`. Un 401 responde `session_expired`.

## Despliegue (VPS)

```
/opt/renthouse-cuentas/
  config.env            POSTGRES_PASSWORD=... (solo root, nunca en git)
  postgres/             datos de PostgreSQL
  servidor-cuentas/     esta carpeta (src, Dockerfile, docker-compose.yml)
```

Necesita `/opt/renthouse-licencias/clave-privada.json` (la monta en solo
lectura) y la red de Caddy (`yeya_default`, cambiable con `RED_PROXY`).

```sh
cd /opt/renthouse-cuentas/servidor-cuentas
docker compose up -d --build          # primera vez y cada actualización
docker compose logs -f cuentas
```

Bloque de Caddy (`/opt/yeya/Caddyfile`):

```
cuentas.162-35-18-189.sslip.io {
  reverse_proxy cuentas:8790 {
    header_up X-Real-IP {remote_host}
  }
}
```

## Consola de administración

```sh
docker exec -it renthouse-cuentas node consola.mjs empresas
docker exec -it renthouse-cuentas node consola.mjs usuarios
docker exec -it renthouse-cuentas node consola.mjs crear-vendedor CORREO "NOMBRE"
docker exec -it renthouse-cuentas node consola.mjs nueva-clave CORREO
```

`crear-vendedor` y `nueva-clave` muestran una contraseña temporal: al
entrar, el programa pide cambiarla.

## Respaldos

```sh
docker exec renthouse-cuentas-db pg_dump -U renthouse renthouse | gzip > respaldo-$(date +%F).sql.gz
# restaurar en una base vacía:
gunzip -c respaldo.sql.gz | docker exec -i renthouse-cuentas-db psql -U renthouse renthouse
```

## Pruebas

```sh
npm ci
docker run -d --name rh-pg-prueba -e POSTGRES_USER=renthouse -e POSTGRES_PASSWORD=prueba123 -p 55432:5432 postgres:16-alpine
PRUEBA_DATABASE_URL=postgres://renthouse:prueba123@127.0.0.1:55432/renthouse npm test
```

La prueba de integración **borra las tablas** de esa base: nunca la
apuntes a la de producción.

El vendedor puede eliminar una empresa desde **Configuración → Usuarios y
permisos → ⋯ → Eliminar empresa y datos**. Esta acción elimina también sus
usuarios, sesiones, licencias vinculadas y registros sincronizados. La cuenta
vendedora no se puede eliminar desde el programa.
