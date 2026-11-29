# Stage 1: Build the React (Vite) production bundle using Node.js
FROM node:22-alpine AS builder

WORKDIR /app

# Copy dependency manifest first for Docker layer cache reuse
COPY package.json ./
RUN npm install --no-audit --no-fund

# Copy source and compile static production assets into /app/dist
COPY index.html vite.config.js ./
COPY src ./src
RUN npm run build

# Stage 2: Serve compiled static assets with lightweight Nginx (Node & node_modules excluded!)
FROM nginx:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80
