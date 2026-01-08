# Single stage build - simpler and more reliable
FROM oven/bun:1.1-alpine

WORKDIR /app

# Install dumb-init for proper signal handling
RUN apk add --no-cache dumb-init

# Copy package files first for better caching
COPY package.json bun.lock ./

# Install dependencies using explicit path
RUN /usr/local/bin/bun install --production

# Copy source code
COPY src ./src
COPY tsconfig.json drizzle.config.ts ./

# Expose port
EXPOSE 3000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD /usr/local/bin/bun run -e "fetch('http://localhost:3000/api/v1/health').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

# Use dumb-init to handle signals properly
ENTRYPOINT ["dumb-init", "--"]

# Start application with explicit path
CMD ["/usr/local/bin/bun", "run", "src/index.ts"]
