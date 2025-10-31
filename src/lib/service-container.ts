import type { Database } from '../db';

export class ServiceContainer {
  constructor(private db: Database) {}

  getDatabase(): Database {
    return this.db;
  }
}

export const createServiceContainer = (db: Database) => new ServiceContainer(db);
