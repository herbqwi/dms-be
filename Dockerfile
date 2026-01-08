# Build stage
FROM oven/bun:1-alpine AS builder

WORKDIR /app

# Copy package files
COPY package.json bun.lock ./

# Install all dependencies (including dev for db:generate)
RUN bun install --frozen-lockfile

# Copy source code
COPY . .

# Generate Drizzle types (if needed)
RUN bun run db:generate || true

# Remove dev dependencies for smaller production image
RUN rm -rf node_modules && bun install --frozen-lockfile --production

# Production stage
FROM oven/bun:1-alpine

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Copy dependencies and source from builder (bun user already exists in base image)
COPY --from=builder --chown=bun:bun /app/node_modules ./node_modules
COPY --from=builder --chown=bun:bun /app/src ./src
COPY --from=builder --chown=bun:bun /app/package.json ./
COPY --from=builder --chown=bun:bun /app/tsconfig.json ./
COPY --from=builder --chown=bun:bun /app/drizzle.config.ts ./

# Switch to non-root user (bun user is built into oven/bun image)
USER bun

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD bun run -e "fetch('http://localhost:3000/api/v1/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start application
CMD ["bun", "run", "start"]
