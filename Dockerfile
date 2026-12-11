# ---- Runtime Stage ----
FROM node:22-alpine

WORKDIR /app

# Create non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Install backend dependencies (production only)
COPY package*.json ./
RUN npm ci --only=production

# Copy server source and pre-built frontend
COPY server/ ./server/
COPY client/build/ ./client/build/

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