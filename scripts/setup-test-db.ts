import postgres from 'postgres';

const testDbUrl =
  process.env.TEST_DATABASE_URL || 'postgresql://dms_user:dms_password@127.0.0.1:15432/dms_test_db';

const parseDbUrl = (url: string) => {
  const parsed = new URL(url);
  const dbName = parsed.pathname.slice(1);
  const baseUrl = `${parsed.protocol}//${parsed.username}:${parsed.password}@${parsed.host}/postgres`;
  return { dbName, baseUrl };
};

const setup = async () => {
  const { dbName, baseUrl } = parseDbUrl(testDbUrl);

  console.info(`Setting up test database "${dbName}"...`);

  const adminClient = postgres(baseUrl, { max: 1 });
  try {
    const result = await adminClient`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
    if (result.length === 0) {
      await adminClient.unsafe(`CREATE DATABASE "${dbName}"`);
      console.info(`Database "${dbName}" created.`);
    }
  } finally {
    await adminClient.end();
  }

  const client = postgres(testDbUrl, { max: 1 });
  try {
    console.info('Nuking test database...');
    await client`DROP SCHEMA public CASCADE`;
    await client`CREATE SCHEMA public`;
    console.info('Schema reset.');
  } finally {
    await client.end();
  }

  console.info('Pushing schema with drizzle-kit...');
  const result = Bun.spawnSync(['bunx', 'drizzle-kit', 'push', '--force'], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: testDbUrl },
    stdout: 'inherit',
    stderr: 'inherit',
  });

  if (result.exitCode !== 0) {
    console.error('drizzle-kit push failed');
    process.exit(1);
  }

  console.info('Test database ready.');
  process.exit(0);
};

setup().catch((error) => {
  console.error('Setup failed:', error);
  process.exit(1);
});
