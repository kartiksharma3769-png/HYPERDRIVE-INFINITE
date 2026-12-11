import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
const connectionString=process.env.DATABASE_URL;
if(!connectionString) throw Error('DATABASE_URL required');
const pool=new pg.Pool({connectionString});
try {
  const directory=new URL('../sql/',import.meta.url);
  const filenames=(await readdir(directory)).filter(name=>/^\d+_.*\.sql$/.test(name)).sort();
  for(const filename of filenames) {
    const sql=await readFile(new URL(filename,directory),'utf8');
    await pool.query(sql);
  }
  console.log('Cloud save and wallet schemas initialized');
} finally {await pool.end();}
