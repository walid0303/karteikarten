import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach } from 'vitest';
import { closeDbForTests } from '../db/database';

// Jeder Test bekommt eine frische, leere Datenbank.
afterEach(async () => {
  await closeDbForTests();
  globalThis.indexedDB = new IDBFactory();
});
