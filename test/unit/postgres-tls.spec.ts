import { X509Certificate } from 'node:crypto';
import { describe, expect, it } from '@jest/globals';
import { EnvironmentError } from '../../src/config/environment.js';
import { postgresConnection } from '../../src/database/postgres-tls.js';

const pooler =
  'postgresql://test@aws-1-ap-south-1.pooler.supabase.com:6543/postgres';

describe('PostgreSQL TLS settings', () => {
  it('uses the verified Supabase CA with one source of node-postgres TLS settings', () => {
    const result = postgresConnection(
      pooler + '?sslmode=verify-full&pgbouncer=true',
    );
    expect(new URL(result.connectionString).searchParams.toString()).toBe(
      'pgbouncer=true',
    );
    expect(result.ssl?.rejectUnauthorized).toBe(true);
    expect(new X509Certificate(result.ssl!.ca).fingerprint256).toBe(
      '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA',
    );
  });

  it.each([
    '',
    '?sslmode=require',
    '?sslmode=verify-ca',
    '?sslmode=verify-full&sslmode=disable',
    '?sslmode=verify-full&ssl=false',
    '?sslmode=verify-full&sslrootcert=other.crt',
    '?sslmode=verify-full&sslcert=other.crt',
    '?sslmode=verify-full&uselibpqcompat=true',
    '?sslmode=verify-full&host=other.example.test',
  ])('rejects conflicting or non-verifying pooler options (%s)', (query) => {
    expect(() => postgresConnection(pooler + query)).toThrow(EnvironmentError);
  });

  it('preserves local and unrelated PostgreSQL connections', () => {
    const local = 'postgresql://test@127.0.0.1:5432/test';
    expect(postgresConnection(local)).toEqual({ connectionString: local });
  });
});
