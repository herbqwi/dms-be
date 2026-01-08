# Use Node.js for reliable Docker builds
FROM node:20-alpine

WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies
RUN npm install --legacy-peer-deps

# Copy source code
COPY src ./src
COPY tsconfig.json drizzle.config.ts ./

# Expose port
EXPOSE 3000

# Override entrypoint to prevent Azure startup command issues
# Azure may pass startup commands that fail with the default Node.js entrypoint
ENTRYPOINT []

# Start application with tsx (TypeScript execution)
CMD ["npx", "tsx", "src/index.ts"]
