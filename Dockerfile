# syntax=docker/dockerfile:1
ARG NODE_VERSION
FROM node:${NODE_VERSION}-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY src ./src
COPY public ./public
COPY scripts/bundle.js ./scripts/bundle.js
RUN node scripts/bundle.js public && rm -rf scripts
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
