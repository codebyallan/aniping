import Database from "@tauri-apps/plugin-sql";

/** Must match `DATABASE_URL` in `src-tauri/src/migrations.rs`. */
export const DATABASE_URL = "sqlite:animetrack.db";

export interface ExecuteResult {
  rowsAffected: number;
  lastInsertId?: number;
}

/**
 * Minimal database surface used by repositories. Having this interface keeps
 * repository tests free of Tauri and of the real AniList API.
 */
export interface SqlExecutor {
  select: (query: string, values?: unknown[]) => Promise<unknown[]>;
  execute: (query: string, values?: unknown[]) => Promise<ExecuteResult>;
}

let executorPromise: Promise<SqlExecutor> | null = null;

/** Loads the SQLite database through the official plugin, running pending migrations. */
export function getDb(): Promise<SqlExecutor> {
  executorPromise ??= Database.load(DATABASE_URL).then(
    (database): SqlExecutor => ({
      select: (query, values) => database.select<unknown[]>(query, values),
      execute: async (query, values) => {
        const result = await database.execute(query, values);
        return { rowsAffected: result.rowsAffected, lastInsertId: result.lastInsertId };
      },
    }),
    (error: unknown) => {
      // Allow a later retry after a failed load or migration.
      executorPromise = null;
      throw error;
    },
  );
  return executorPromise;
}

/** Test-only hook to drop the cached connection. */
export function resetDbForTests(): void {
  executorPromise = null;
}
