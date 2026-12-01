/** Node-only local/test D1 adapter. Never import into the deployed Worker. */
import {DatabaseSync} from 'node:sqlite';

export function createSqliteD1({filename = ':memory:', schema = ''} = {}) {
  const sqlite = new DatabaseSync(filename);
  if (schema) sqlite.exec(schema);
  function statement(sql, values = []) {
    const execute = () => {
      const prepared = sqlite.prepare(sql);
      const before = sqlite.prepare('SELECT total_changes() AS value').get().value;
      const results = prepared.all(...values);
      const changes = sqlite.prepare('SELECT total_changes() AS value').get().value - before;
      return {success: true, results, meta: {changes}};
    };
    return {
      bind(...bound) { return statement(sql, bound); },
      async all() { return execute(); },
      async run() { return execute(); },
      async first(column) { const result = execute().results[0] ?? null; return result && column ? result[column] : result; },
      execute,
    };
  }
  return {
    prepare: statement,
    async batch(statements) {
      sqlite.exec('BEGIN IMMEDIATE');
      try {
        const results = statements.map(item => item.execute());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) { sqlite.exec('ROLLBACK'); throw error; }
    },
    close() { sqlite.close(); },
    // Used only for local schema migration and test assertions, not HTTP input.
    sqlite,
  };
}
