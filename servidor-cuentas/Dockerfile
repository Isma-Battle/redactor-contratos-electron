# Imagen del servidor de cuentas (ver docker-compose.yml y README.md).
FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src/ ./
USER node
EXPOSE 8790
HEALTHCHECK --interval=60s --timeout=5s --start-period=30s CMD wget -qO- http://127.0.0.1:8790/salud || exit 1
CMD ["node", "servidor.mjs"]
