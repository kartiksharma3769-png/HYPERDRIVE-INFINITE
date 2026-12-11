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
          'SELECT payload_hash,response FROM cloud_save_idempotency WHERE user_id=$1 AND request_key=$2',
          [userId,requestKey],
        );
        if (prior.rowCount) {
          if (prior.rows[0].payload_hash !== hash) throw new DuplicateRequest();
          const storedResponse = prior.rows[0].response;
          await client.query('COMMIT');
          return storedResponse;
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
        const result = normalizeRow(saved.rows[0]);
        await client.query(
          'INSERT INTO cloud_save_idempotency(user_id,request_key,payload_hash,revision,response) VALUES($1,$2,$3,$4,$5::jsonb)',
          [userId,requestKey,hash,saved.rows[0].revision,JSON.stringify(result)],
        );
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK').catch(()=>{});
        if (error?.code === '23505') throw new RevisionConflict();
        throw error;
      } finally {
        client.release();
      }
    },
    async readWallet(userId) {
      const result=await pool.query('SELECT balance FROM wallet_balances WHERE user_id=$1',[userId]);
      return { balance: result.rowCount ? Number(result.rows[0].balance) : 0 };
    },
    async claimFixedGrant(userId,kind,day=null) {
      if (kind !== 'starter' && kind !== 'daily') throw new Error('Unknown grant type');
      const amount=kind==='starter'?2500:1500;
      const currentDay=new Date().toISOString().slice(0,10);
      // Ignore any caller-provided day. Only server UTC determines daily grants.
      const operationKey=kind==='starter'?'grant:starter:v1':`grant:daily:${currentDay}`;
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        const inserted=await client.query(
          'INSERT INTO wallet_ledger(user_id,operation_key,delta) VALUES($1,$2,$3) ON CONFLICT (user_id,operation_key) DO NOTHING RETURNING id',
          [userId,operationKey,amount],
        );
        if(inserted.rowCount) {
          await client.query(
            'INSERT INTO wallet_balances(user_id,balance) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET balance=wallet_balances.balance+EXCLUDED.balance,updated_at=NOW()',
            [userId,amount],
          );
        }
        const wallet=await client.query('SELECT balance FROM wallet_balances WHERE user_id=$1',[userId]);
        await client.query('COMMIT');
        return {claimed:inserted.rowCount>0,grant:inserted.rowCount?amount:0,
          balance:wallet.rowCount?Number(wallet.rows[0].balance):0};
      }catch(error) {
        await client.query('ROLLBACK').catch(()=>{});throw error;
      }finally {client.release();}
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
    async deleteAllGameData(userId) {
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('DELETE FROM wallet_ledger WHERE user_id=$1',[userId]);
        await client.query('DELETE FROM wallet_balances WHERE user_id=$1',[userId]);
        await client.query('DELETE FROM cloud_save_idempotency WHERE user_id=$1',[userId]);
        await client.query('DELETE FROM cloud_saves WHERE user_id=$1',[userId]);
        await client.query('COMMIT');
      }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally{client.release();}
    },
    close: () => pool.end(),
  };
}
