# ---- Build Stage ----
FROM node:18-alpine AS build

WORKDIR /app

# Copy backend package files
COPY package*.json ./
RUN npm ci --only=production

# Copy client package files and build frontend (need all deps including devDependencies for react-scripts)
COPY client/package*.json ./client/
RUN cd client && npm install
RUN cd client && NODE_ENV=production npm run build

# Copy source code
COPY server ./server
COPY client ./client

# ---- Production Stage ----
FROM node:18-alpine

WORKDIR /app

# Create non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Install dependencies
COPY package*.json ./
RUN npm ci --only=production

# Copy built frontend and server from build stage
COPY --from=build /app/server ./server
COPY --from=build /app/client/build ./client/build
COPY --from=build /app/node_modules ./node_modules

# Create data directories and set permissions
RUN mkdir -p /app/data/uploads /app/data/avatars && chown -R appuser:appgroup /app

USER appuser

# Expose port
EXPOSE 3100

ENV NODE_ENV=production
ENV PORT=3100

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3100/api/health', (r) => { process.exit(r.statusCode === 200 ? 0 : 1) })"

# Start the server
CMD ["node", "server/index.js"]