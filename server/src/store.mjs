import { createHash } from 'node:crypto';
import pg from 'pg';

export class RevisionConflict extends Error {
  constructor() { super('Cloud save revision mismatch'); this.name = 'RevisionConflict'; }
}
export class DuplicateRequest extends Error {
  constructor() { super('Idempotency key reused with different content'); this.name = 'DuplicateRequest'; }
}
const normalizeRow = row => ({
  schemaVersion: 1, revision: Number(row.revision), updatedAt: row.updated_at,
  preferences: row.preferences,
});
const empty = () => ({schemaVersion:1,revision:0,updatedAt:null,preferences:{}});

export function createPgStore(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 10, connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30000, statement_timeout: 8000 });
  return {
    async read(userId) {
      const res = await pool.query('SELECT revision,updated_at,preferences FROM cloud_saves WHERE user_id=$1',[userId]);
      return res.rows.length ? normalizeRow(res.rows[0]) : empty();
    },
    async write(userId, expectedRevision, preferences, requestKey) {
      const hash = createHash('sha256').update(JSON.stringify({expectedRevision,preferences})).digest('hex');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const prior = await client.query(
          'SELECT payload_hash,revision FROM cloud_save_idempotency WHERE user_id=$1 AND request_key=$2',
          [userId,requestKey],
        );
        if (prior.rowCount) {
          if (prior.rows[0].payload_hash !== hash) throw new DuplicateRequest();
          const current = await client.query(
            'SELECT revision,updated_at,preferences FROM cloud_saves WHERE user_id=$1',[userId],
          );
          await client.query('COMMIT');
          return current.rowCount ? normalizeRow(current.rows[0]) : empty();
        }
        const current = await client.query(
          'SELECT revision FROM cloud_saves WHERE user_id=$1 FOR UPDATE',[userId],
        );
        const revision = current.rowCount ? Number(current.rows[0].revision) : 0;
        if (revision !== expectedRevision) throw new RevisionConflict();
        let saved;
        if (revision === 0) {
          saved = await client.query(
            'INSERT INTO cloud_saves(user_id,revision,preferences) VALUES($1,1,$2::jsonb) RETURNING revision,updated_at,preferences',
            [userId,JSON.stringify(preferences)],
          );
        } else {
          saved = await client.query(
            'UPDATE cloud_saves SET revision=revision+1,preferences=$2::jsonb,updated_at=NOW() WHERE user_id=$1 RETURNING revision,updated_at,preferences',
            [userId,JSON.stringify(preferences)],
          );
        }
        await client.query(
          'INSERT INTO cloud_save_idempotency(user_id,request_key,payload_hash,revision) VALUES($1,$2,$3,$4)',
          [userId,requestKey,hash,saved.rows[0].revision],
        );
        await client.query('COMMIT');
        return normalizeRow(saved.rows[0]);
      } catch (error) {
        await client.query('ROLLBACK').catch(()=>{});
        if (error?.code === '23505') throw new RevisionConflict();
        throw error;
      } finally {
        client.release();
      }
    },
    async delete(userId) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM cloud_save_idempotency WHERE user_id=$1',[userId]);
        await client.query('DELETE FROM cloud_saves WHERE user_id=$1',[userId]);
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(()=>{}); throw error;
      } finally {client.release();}
    },
    close: () => pool.end(),
  };
}
