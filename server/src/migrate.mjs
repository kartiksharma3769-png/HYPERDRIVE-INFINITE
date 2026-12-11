import { readFile } from 'node:fs/promises';
import pg from 'pg';
const connectionString=process.env.DATABASE_URL;
if(!connectionString) throw Error('DATABASE_URL required');
const pool=new pg.Pool({connectionString});
try {
  const sql=await readFile(new URL('../sql/001_cloud_saves.sql',import.meta.url),'utf8');
  await pool.query(sql);
  console.log('Cloud save schema initialized');
} finally {await pool.end();}
