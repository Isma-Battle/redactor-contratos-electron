# Servidor de licencias en el VPS (InterServer)

El servidor del VPS ejecuta el mismo `servidor-licencias/worker.js` que hoy corre en Cloudflare.
Lo único que cambia es dónde se guardan las licencias: en `datos/licencias.json` en lugar de
Workers KV.

En este VPS ya funcionan los contenedores de **yeya** (web, backend, PostgreSQL, VPN) detrás de
**Caddy**, que ocupa los puertos 80/443 y saca los certificados HTTPS. El servidor de licencias va
en su propio contenedor, sin abrir puertos: Caddy lo alcanza por la red interna de Docker.

```
Programa ──HTTPS──> yeya-caddy-1 (licencias.162-35-18-189.sslip.io) ──red interna──> renthouse-licencias:8787 ──> datos/licencias.json
```

Nada de esto toca los contenedores de yeya ni su base de datos; solo se añaden unas líneas al
`Caddyfile` y se recarga Caddy (sin reiniciarlo).

## Antes de empezar

1. **Backup del VPS** desde el panel de InterServer ("Backup VPS").
2. **La dirección** es `licencias.162-35-18-189.sslip.io`: sslip.io lleva cualquier nombre
   terminado en `162-35-18-189.sslip.io` a este VPS, sin configurar DNS (el WiFi ya lo usa así), y
   Caddy le saca el certificado HTTPS. Va escrita en el programa (`WORKER_URL` en
   `renderer/index.html`): cambiarla obliga a publicar otra versión.
3. **La clave privada de firma**: `servidor-licencias/clave-privada.json` en tu computadora
   (creada con `generar-claves.js`; no está en git). Guarda una copia en un lugar seguro
   (gestor de contraseñas): si se pierde, no se puede recuperar.

### Las dos claves de firma

La clave privada del Worker de Cloudflare se perdió, así que el VPS firma con una clave nueva
(`licencia-publica-vps.pem`). Desde esta versión el programa acepta las firmas de las dos
(`licencia-publica.pem` es la de Cloudflare), y pregunta primero al VPS y, si no puede conectar,
al Worker de Cloudflare. Por eso **el Worker de Cloudflare no se toca**: los programas viejos
siguen entrando con él hasta que se actualicen.

## 1. Ver cómo está montado Caddy

En el VPS:

```bash
docker inspect yeya-caddy-1 --format '{{range $k, $v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}'
docker inspect yeya-caddy-1 --format '{{range .Mounts}}{{.Source}} -> {{.Destination}}{{"\n"}}{{end}}'
```

- La primera línea es la **red** de Caddy (normalmente `yeya_default`).
- En la segunda, busca la línea que termina en `/etc/caddy/Caddyfile` (o `/etc/caddy`): la parte
  de la izquierda es **dónde está el Caddyfile** en el VPS.

## 2. Copiar los archivos

Desde tu computadora, en PowerShell, dentro de la carpeta del proyecto:

```powershell
ssh root@162.35.18.189 "mkdir -p /opt/renthouse-licencias/datos"
scp -r servidor-licencias root@162.35.18.189:/opt/renthouse-licencias/
```

En el VPS:

```bash
cd /opt/renthouse-licencias
mv servidor-licencias/clave-privada.json clave-privada.json   # llega con la carpeta
touch config.env                                              # ajustes opcionales (vacío vale)
# El contenedor corre como el usuario "node" (uid 1000): debe poder leer y escribir aquí.
chown -R 1000:1000 datos clave-privada.json config.env
chmod 600 clave-privada.json config.env
```

## 3. Arrancar el contenedor

```bash
cd /opt/renthouse-licencias/servidor-licencias/vps
RED_PROXY=yeya_default docker compose up -d --build    # la red del paso 1, si no es yeya_default
docker ps --filter name=renthouse-licencias             # "Up ... (healthy)" al cabo de un minuto
docker logs renthouse-licencias                          # "Servidor de licencias en http://0.0.0.0:8787"
```

Si la red no es `yeya_default`, guárdala para no repetirla: `echo RED_PROXY=la-red > .env` en esta
carpeta.

## 4. Traer las licencias de Cloudflare

Crea un token en Cloudflare (My Profile → API Tokens → Create Token → Custom, permiso
"Workers KV Storage: Read") y ejecuta:

```bash
docker exec -e CF_CUENTA=<Account ID> -e CF_NAMESPACE=<ID del namespace LICENSES> -e CF_TOKEN=<token> \
  renthouse-licencias node importar-de-cloudflare.mjs
docker exec renthouse-licencias node claves.mjs listar
```

Se copian también los equipos ya activados: nadie tiene que volver a activar. Borra el token
después. Hazlo justo antes de publicar la versión nueva (paso 6): lo que se active o cambie en
Cloudflare después no pasa al VPS (se puede repetir con `--reemplazar` mientras nadie use el VPS).

## 5. Darle la dirección en Caddy

Abre el Caddyfile del paso 1 (con `nano`, que guarda en el mismo archivo) y añade al final:

```
licencias.162-35-18-189.sslip.io {
	reverse_proxy licencias:8787 {
		header_up X-Real-IP {remote_host}
	}
}
```

Comprueba y recarga (los sitios de yeya siguen funcionando durante la recarga):

```bash
docker exec yeya-caddy-1 caddy validate --config /etc/caddy/Caddyfile
docker exec yeya-caddy-1 caddy reload --config /etc/caddy/Caddyfile
```

Prueba desde tu computadora: `https://licencias.162-35-18-189.sslip.io/salud` debe responder `{"ok":true}`
(Caddy tarda unos segundos en sacar el certificado la primera vez).

Si algún día recreas los contenedores de yeya (`docker compose down` en su proyecto), el de
licencias se desconecta de la red: vuelve a levantarlo con `docker compose up -d` en esta carpeta.

## 6. Publicar la versión nueva del programa

1. Comprueba `https://licencias.162-35-18-189.sslip.io/salud` (paso 5) y repite el paso 4 si
   pasó tiempo desde la importación.
2. Publica la versión (`npm run release`). Ya lleva la dirección del VPS y las dos claves.
3. Los clientes la instalan desde Configuración → Buscar actualizaciones. Mientras tanto, los que
   tienen la versión vieja siguen con Cloudflare. **Desde ahora crea y cambia las claves solo
   desde la versión nueva** (va al VPS); una clave nueva funciona solo con la versión nueva.
   Un empleado sin la sección Configuración no ve el botón: que lo actualice su administrador o
   que instale la versión nueva a mano.
4. Cuando nadie use la versión vieja: en una versión posterior pon `WORKER_URL_RESPALDO = ''`
   en `renderer/index.html`, quita `licencia-publica.pem` de `main.js` y `package.json`, y borra
   el Worker de Cloudflare.

## Uso diario

- Las claves se siguen administrando desde el programa (Configuración → Usuarios y permisos).
- Desde la consola del VPS: `docker exec renthouse-licencias node claves.mjs listar | ver CLAVE |
  crear CLAVE '{...}' | liberar CLAVE | borrar CLAVE`.
- Actualizar el servidor: copia de nuevo `servidor-licencias/` y, en `servidor-licencias/vps`,
  `docker compose up -d --build`.
- **Respaldos:** todo está en `/opt/renthouse-licencias/datos/licencias.json` (más un `.bak` del
  cambio anterior). Cópialo fuera del VPS con regularidad, p. ej. con un cron diario:
  `0 3 * * * cp /opt/renthouse-licencias/datos/licencias.json /root/respaldos/licencias-$(date +\%F).json`

## Otra opción: sin Docker (systemd + Nginx)

Para un VPS sin nada en los puertos 80/443: Node.js 20+ instalado con apt,
`renthouse-licencias.service` (systemd; copia `config.env.ejemplo` como
`/opt/renthouse-licencias/config.env` y pásalo por `sed -i 's/\r$//'`) y `nginx-licencias.conf`
con `certbot --nginx -d licencias.162-35-18-189.sslip.io`. En **este** VPS no: Nginx chocaría con Caddy.
