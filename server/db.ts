import { SCHEMA } from './schema'
import { isDev } from './http'

export interface Db {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>
  /** Runs fn in a transaction. Nested calls reuse the outer transaction. */
  tx<T>(fn: (db: Db) => Promise<T>): Promise<T>
}

const g = globalThis as unknown as { __secretSantaDb?: Promise<Db> }

export function getDb(): Promise<Db> {
  if (!g.__secretSantaDb) {
    g.__secretSantaDb = connect().catch((err) => {
      g.__secretSantaDb = undefined
      throw err
    })
  }
  return g.__secretSantaDb
}

/** Test hook: route all requests to the given database. */
export function setDb(db: Db): void {
  g.__secretSantaDb = Promise.resolve(db)
}

async function connect(): Promise<Db> {
  // DATABASE_URL: any Postgres, e.g. a Neon project's connection string. NETLIFY_DB_URL (Netlify
  // Database, credit-based plans) and NETLIFY_DATABASE_URL (older Netlify DB extension) also work.
  const url = process.env.DATABASE_URL || process.env.NETLIFY_DB_URL || process.env.NETLIFY_DATABASE_URL
  if (url) return connectPostgres(url)
  if (!isDev()) throw new Error('No database configured: set DATABASE_URL')
  return connectPglite(process.env.PGLITE_DIR || '.data/pglite')
}

async function connectPostgres(url: string): Promise<Db> {
  const { default: postgres } = await import('postgres')
  // prepare:false keeps us compatible with Neon's pooled (PgBouncer) endpoint.
  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 20, onnotice: () => {} })
  await sql.unsafe(SCHEMA)
  const inTx = (t: any): Db => ({
    query: async (q, params = []) => (await t.unsafe(q, params as any[])) as any,
    tx: (fn) => fn(inTx(t)),
  })
  return {
    query: async (q, params = []) => (await sql.unsafe(q, params as any[])) as any,
    tx: async (fn) => (await sql.begin((t) => fn(inTx(t)))) as any,
  }
}

export async function connectPglite(dataDir: string | 'memory'): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite')
  if (dataDir !== 'memory') {
    const { mkdirSync } = await import('node:fs')
    mkdirSync(dataDir, { recursive: true })
  }
  const pg = dataDir === 'memory' ? new PGlite() : new PGlite(dataDir)
  await pg.exec(SCHEMA)
  const inTx = (t: { query: typeof pg.query }): Db => ({
    query: async (q, params = []) => (await t.query(q, params as any[])).rows as any,
    tx: (fn) => fn(inTx(t)),
  })
  return {
    query: async (q, params = []) => (await pg.query(q, params as any[])).rows as any,
    tx: (fn) => pg.transaction((t) => fn(inTx(t))),
  }
}

export function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505'
}
