# Imagen del servidor de licencias. Se construye desde la carpeta
# servidor-licencias (ver docker-compose.yml): solo lleva worker.js y los
# .mjs de vps/, sin dependencias de npm.
FROM node:22-alpine
WORKDIR /app
COPY worker.js ./worker.js
COPY vps/almacen.mjs vps/servidor.mjs vps/claves.mjs vps/importar-de-cloudflare.mjs ./vps/
WORKDIR /app/vps
ENV PUERTO=8787 HOST=0.0.0.0 DATOS=/app/datos/licencias.json CLAVE_PRIVADA=/app/clave-privada.json
USER node
EXPOSE 8787
HEALTHCHECK --interval=60s --timeout=5s CMD wget -qO- http://127.0.0.1:8787/salud || exit 1
CMD ["node", "servidor.mjs"]
