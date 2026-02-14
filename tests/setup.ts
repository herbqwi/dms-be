import { closeDatabaseConnection } from '../src/db';
import { afterAll } from 'bun:test';

afterAll(async () => {
  await closeDatabaseConnection();
});
