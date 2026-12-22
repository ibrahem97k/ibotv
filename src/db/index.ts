import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
      allowExitOnIdle: true,
      keepAlive: true,
    });

    global._postgresPool.on('error', (err) => {
      const msg = err?.message || '';
      // Cloud SQL scale-to-zero / proxy closes idle sockets normally; pg.Pool opens a fresh client on the next query
      if (msg.includes('Connection terminated unexpectedly') || msg.includes('terminating connection')) {
        return;
      }
      console.error('SQL pool error:', msg);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
