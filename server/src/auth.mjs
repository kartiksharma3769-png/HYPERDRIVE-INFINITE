import { createRemoteJWKSet, jwtVerify } from 'jose';

/** Identity is always derived from a verified OIDC token, never a user header.
 * No fallback/guest accounts in the cloud-save API.
 */
export function makeOidcAuthenticator({issuer,audience,jwksUrl}) {
  if (!issuer?.startsWith('https://') || !jwksUrl?.startsWith('https://') || !audience) {
    throw new Error('OIDC_ISSUER, OIDC_AUDIENCE and HTTPS OIDC_JWKS_URL are required');
  }
  const jwks = createRemoteJWKSet(new URL(jwksUrl), { timeoutDuration: 5000 });
  return async bearerToken => {
    const {payload} = await jwtVerify(bearerToken,jwks,{
      issuer,audience,algorithms:['RS256','ES256'],clockTolerance:'5s',
    });
    if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 255) {
      throw new Error('Missing or invalid OIDC subject');
    }
    return payload.sub;
  };
}
