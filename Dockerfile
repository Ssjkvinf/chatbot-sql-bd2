# Imagen opcional para ejecutar la app en local o en cualquier servicio de contenedores.
# En Azure App Service se despliega el codigo directamente (ver .github/workflows/despliegue.yml).
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
