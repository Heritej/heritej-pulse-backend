import {
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { JWTPayload } from 'jose';
import { validateEnvironment } from '../../src/config/environment.js';
import { SupabaseTokenVerifier } from '../../src/modules/auth/supabase-token-verifier.js';

const project = 'https://project.example.test';
const issuer = project + '/auth/v1';
const user = '123e4567-e89b-42d3-a456-426614174000';
let keyPair: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: Awaited<ReturnType<typeof exportJWK>>;

beforeAll(async () => {
  keyPair = await generateKeyPair('ES256');
  jwk = {
    ...(await exportJWK(keyPair.publicKey)),
    alg: 'ES256',
    kid: 'fixture',
  };
});

afterEach(() => {
  jest.restoreAllMocks();
});

function makeVerifier() {
  const fetch = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async () => Response.json({ keys: [jwk] }));
  return {
    fetch,
    verifier: new SupabaseTokenVerifier(
      validateEnvironment({
        NODE_ENV: 'test',
        SUPABASE_URL: project,
      }),
    ),
  };
}

function sign(overrides: JWTPayload = {}, key = keyPair.privateKey) {
  return new SignJWT({
    sub: user,
    iss: issuer,
    aud: 'authenticated',
    exp: Math.floor(Date.now() / 1000) + 300,
    role: 'authenticated',
    ...overrides,
  })
    .setProtectedHeader({ alg: 'ES256', kid: 'fixture' })
    .sign(key);
}

describe('Supabase token verification', () => {
  it('verifies locally with the configured JWKS and returns only the subject', async () => {
    const { fetch, verifier } = makeVerifier();
    const token = await sign({ user_metadata: { role: 'admin' } });
    await expect(verifier.verify(token)).resolves.toEqual({ userId: user });
    await expect(verifier.verify(token)).resolves.toEqual({ userId: user });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('verifies an RS256 token from a supported Supabase signing key', async () => {
    const rsa = await generateKeyPair('RS256');
    jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({
        keys: [
          {
            ...(await exportJWK(rsa.publicKey)),
            kid: 'rsa-fixture',
            alg: 'RS256',
          },
        ],
      }),
    );
    const verifier = new SupabaseTokenVerifier(
      validateEnvironment({
        NODE_ENV: 'test',
        SUPABASE_URL: project,
      }),
    );
    const token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'RS256', kid: 'rsa-fixture' })
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setSubject(user)
      .setExpirationTime('5m')
      .sign(rsa.privateKey);
    await expect(verifier.verify(token)).resolves.toEqual({ userId: user });
  });

  it.each<JWTPayload>([
    { iss: 'https://another.example.test' },
    { aud: 'anon' },
    { exp: 1 },
    { exp: undefined },
    { sub: 'not-a-user-uuid' },
    { sub: undefined },
    { role: 'service_role' },
  ])('rejects invalid or missing claims (%j)', async (claims) => {
    const { verifier } = makeVerifier();
    await expect(verifier.verify(await sign(claims))).rejects.toThrow();
  });

  it('rejects another signing key', async () => {
    const { verifier } = makeVerifier();
    const otherKey = await generateKeyPair('ES256');
    await expect(
      verifier.verify(await sign({}, otherKey.privateKey)),
    ).rejects.toThrow();
  });

  it('fails closed without Supabase configuration', async () => {
    const verifier = new SupabaseTokenVerifier(
      validateEnvironment({ NODE_ENV: 'test' }),
    );
    await expect(verifier.verify(await sign())).rejects.toThrow('unconfigured');
  });
});
