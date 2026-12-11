import { createApi } from './app.mjs';
import { createPgStore } from './store.mjs';
import { makeOidcAuthenticator } from './auth.mjs';

const required=['DATABASE_URL','OIDC_ISSUER','OIDC_AUDIENCE','OIDC_JWKS_URL','ALLOWED_ORIGINS'];
for(const name of required) if(!process.env[name]) throw new Error(name+' must be configured');
const store=createPgStore(process.env.DATABASE_URL);
const authenticate=makeOidcAuthenticator({
  issuer:process.env.OIDC_ISSUER,audience:process.env.OIDC_AUDIENCE,
  jwksUrl:process.env.OIDC_JWKS_URL,
});
const origins=process.env.ALLOWED_ORIGINS.split(',').map(x=>x.trim()).filter(Boolean);
if(origins.some(x=>x==='*')) throw Error('Wildcard CORS origins prohibited');
const app=createApi({store,authenticate,allowedOrigins:origins});
const server=app.listen(Number(process.env.PORT)||8080,()=>{
  console.log('Hyperdrive cloud preferences API listening');
});
for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
  server.close(async()=>{await store.close();process.exit(0);});
});
