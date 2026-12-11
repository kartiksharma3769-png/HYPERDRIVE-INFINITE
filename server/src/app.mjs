import express from 'express';
import { randomUUID } from 'node:crypto';
import { validatePreferences } from './preferences.mjs';
import { RevisionConflict, DuplicateRequest } from './store.mjs';

const errorBody = error => ({ error });
const validateRequestKey = key => typeof key === 'string' &&
  /^[A-Za-z0-9_-]{12,100}$/.test(key);
const parseRevision = header => {
  if (typeof header !== 'string' || !/^(0|[1-9][0-9]{0,12})$/.test(header)) return null;
  const n = Number(header);
  return Number.isSafeInteger(n) ? n : null;
};

/** Authenticator must return a verified stable subject or throw. */
export function createApi({ store, authenticate, allowedOrigins = [] }) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req,res,next) => {
    res.set('X-Content-Type-Options','nosniff');
    res.set('Cache-Control','no-store');
    res.set('Referrer-Policy','no-referrer');
    res.set('X-Frame-Options','DENY');
    res.set('Vary','Origin');
    const origin = req.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) return res.status(403).json(errorBody('origin_not_allowed'));
    if (origin) res.set('Access-Control-Allow-Origin',origin);
    res.set('Access-Control-Allow-Methods','GET,PUT,POST,DELETE,OPTIONS');
    res.set('Access-Control-Allow-Headers','Authorization,Content-Type,If-Match,Idempotency-Key,X-Confirm-Delete');
    if(req.method==='OPTIONS') return res.sendStatus(204);
    next();
  });
  app.use(express.json({limit:'16kb',type:'application/json'}));
  app.get('/healthz',(_req,res)=>res.json({status:'ok',service:'hyperdrive-preferences'}));
  app.use('/v1', async(req,res,next)=>{
    const header = req.headers.authorization;
    if (typeof header !== 'string' || !/^Bearer [^\s]+$/.test(header)) {
      return res.status(401).json(errorBody('authentication_required'));
    }
    try {
      res.locals.userId = await authenticate(header.slice(7));
      if(typeof res.locals.userId!=='string'||!res.locals.userId) {
        return res.status(401).json(errorBody('authentication_required'));
      }
      next();
    }catch{return res.status(401).json(errorBody('invalid_token'));}
  });
  app.get('/v1/me/wallet',async(req,res,next)=>{
    try {res.json(await store.readWallet(res.locals.userId));}catch(error){next(error);}
  });
  app.post('/v1/me/wallet/claim-starter',async(req,res,next)=>{
    try {res.json(await store.claimFixedGrant(res.locals.userId,'starter'));}
    catch(error){next(error);}
  });
  app.post('/v1/me/wallet/claim-daily',async(req,res,next)=>{
    try {res.json(await store.claimFixedGrant(res.locals.userId,'daily'));}
    catch(error){next(error);}
  });
  app.get('/v1/me/save',async(req,res,next)=>{
    try {res.json(await store.read(res.locals.userId));} catch(error){next(error);}
  });
  app.put('/v1/me/save',async(req,res,next)=>{
    const expectedRevision=parseRevision(req.headers['if-match']);
    if(expectedRevision===null) return res.status(428).json(errorBody('revision_required'));
    const requestKey=req.headers['idempotency-key'];
    if(!validateRequestKey(requestKey)) return res.status(400).json(errorBody('idempotency_key_required'));
    if(!req.body||req.body.schemaVersion!==1) return res.status(400).json(errorBody('unsupported_schema'));
    let preferences;
    try {preferences=validatePreferences(req.body.preferences);}
    catch{return res.status(400).json(errorBody('invalid_preferences'));}
    try {
      const saved=await store.write(res.locals.userId,expectedRevision,preferences,requestKey);
      res.set('ETag',String(saved.revision));
      res.json(saved);
    }catch(error) {
      if(error instanceof RevisionConflict) return res.status(412).json(errorBody('revision_conflict'));
      if(error instanceof DuplicateRequest) return res.status(409).json(errorBody('idempotency_conflict'));
      next(error);
    }
  });
  app.delete('/v1/me/save',async(req,res,next)=>{
    if(req.headers['x-confirm-delete']!=='DELETE_MY_CLOUD_SAVE') {
      return res.status(400).json(errorBody('confirmation_required'));
    }
    try {await store.delete(res.locals.userId);res.status(204).end();}
    catch(error){next(error);}
  });
  app.delete('/v1/me/data',async(req,res,next)=>{
    if(req.headers['x-confirm-delete']!=='DELETE_MY_GAME_DATA') {
      return res.status(400).json(errorBody('confirmation_required'));
    }
    try {await store.deleteAllGameData(res.locals.userId);res.status(204).end();}
    catch(error){next(error);}
  });
  app.use((error,_req,res,_next)=>{
    if(error?.type==='entity.too.large') return res.status(413).json(errorBody('payload_too_large'));
    if(error instanceof SyntaxError && error.status === 400) return res.status(400).json(errorBody('invalid_json'));
    // Log only error codes; never request bodies, tokens or raw PII.
    console.error('api error',error?.code || error?.name || 'unknown');
    res.status(500).json(errorBody('internal_error'));
  });
  return app;
}
