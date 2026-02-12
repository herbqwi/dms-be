FROM oven/bun:1

WORKDIR /app

COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile

COPY src ./src
COPY scripts ./scripts
COPY tsconfig.json drizzle.config.ts ./

EXPOSE 3000

CMD ["bun", "run", "src/index.ts"]
