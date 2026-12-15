import { describe, expect, it } from '@jest/globals';
import { validateEnvironment } from '../../src/config/environment.js';

const ref = 'abcdefghijklmnopqrst';
const supabaseUrl = `https://${ref}.supabase.co`;
const databaseUrl = `postgresql://heritej_public_api.${ref}:fixture-password@aws-1-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=verify-full&pgbouncer=true`;
const publicEnvironment = {
  NODE_ENV: 'production',
  APP_RUNTIME_MODE: 'public',
  SUPABASE_URL: supabaseUrl,
  DATABASE_URL: databaseUrl,
  PUBLIC_CONTENT_BUCKET: 'published-media',
};

describe('environment validation', () => {
  it('defaults local offline tests to the development composition', () => {
    expect(validateEnvironment({ NODE_ENV: 'test' })).toMatchObject({
      apiPrefix: 'api/v1',
      apiDocs: false,
      port: 3000,
      frontendOrigins: [],
      runtimeMode: 'development',
    });
  });

  it.each([
    ['NODE_ENV', 'preview'],
    ['APP_RUNTIME_MODE', 'unknown'],
    ['API_PREFIX', 'admin'],
    ['PORT', '0'],
    ['FRONTEND_ORIGIN', 'https://example.com/path'],
    ['ENABLE_API_DOCS', 'yes'],
    ['DATABASE_URL', 'do-not-print-this-secret'],
    ['SUPABASE_URL', 'http://example.com'],
  ])(
    'rejects invalid %s without reflecting the submitted value',
    (name, value) => {
      expect(() => validateEnvironment({ [name]: value })).toThrow(
        `Missing or invalid configuration: ${name}`,
      );
    },
  );

  it.each([
    { NODE_ENV: 'production' },
    { NODE_ENV: 'production', APP_RUNTIME_MODE: 'development' },
    { VERCEL: '1' },
    { VERCEL: '1', APP_RUNTIME_MODE: 'development' },
  ])('requires public mode for hosted startup with %j', (configuration) => {
    expect(() => validateEnvironment(configuration)).toThrow(
      'APP_RUNTIME_MODE',
    );
  });

  it('rejects a development NODE_ENV in Vercel', () => {
    expect(() =>
      validateEnvironment({
        ...publicEnvironment,
        VERCEL: '1',
        NODE_ENV: 'development',
      }),
    ).toThrow('NODE_ENV');
  });

  it.each(['DATABASE_URL', 'SUPABASE_URL', 'PUBLIC_CONTENT_BUCKET'])(
    'requires %s in public mode',
    (name) => {
      expect(() =>
        validateEnvironment({ ...publicEnvironment, [name]: undefined }),
      ).toThrow(name);
    },
  );

  it.each([
    [
      'migration operator',
      databaseUrl.replace('heritej_public_api.', 'postgres.'),
    ],
    [
      'direct connection',
      databaseUrl.replace(
        'aws-1-ap-south-1.pooler.supabase.com:6543',
        `db.${ref}.supabase.co:5432`,
      ),
    ],
    ['session pooler', databaseUrl.replace(':6543', ':5432')],
    ['another project', databaseUrl.replace(ref, 'zyxwvutsrqponmlkjihg')],
    [
      'other host',
      databaseUrl.replace('.pooler.supabase.com', '.example.test'),
    ],
    ['missing password', databaseUrl.replace(':fixture-password', '')],
    ['weak TLS', databaseUrl.replace('verify-full', 'require')],
    ['duplicate TLS mode', databaseUrl + '&sslmode=verify-full'],
    ['host override', databaseUrl + '&host=127.0.0.1'],
    ['user override', databaseUrl + '&user=postgres'],
    ['role startup option', databaseUrl + '&options=-c%20role=postgres'],
  ])('rejects %s for hosted public mode', (_, candidate) => {
    expect(() =>
      validateEnvironment({ ...publicEnvironment, DATABASE_URL: candidate }),
    ).toThrow(/^Missing or invalid configuration: DATABASE_URL$/);
  });

  it('accepts only the project-matched dedicated transaction-pooler login', () => {
    expect(
      validateEnvironment({
        ...publicEnvironment,
        SUPABASE_URL: supabaseUrl + '/',
        FRONTEND_ORIGIN:
          'https://frontend.example.test, https://preview.example.test',
      }),
    ).toMatchObject({
      supabaseUrl,
      runtimeMode: 'public',
      apiDocs: false,
      frontendOrigins: [
        'https://frontend.example.test',
        'https://preview.example.test',
      ],
    });
    expect(() =>
      validateEnvironment({ ...publicEnvironment, ENABLE_API_DOCS: 'true' }),
    ).toThrow('ENABLE_API_DOCS');
  });

  it('allows a dedicated loopback fixture login only outside hosted mode', () => {
    const configuration = {
      ...publicEnvironment,
      NODE_ENV: 'test',
      DATABASE_URL:
        'postgresql://heritej_public_api:synthetic@127.0.0.1:54329/fixture',
    };
    expect(validateEnvironment(configuration).runtimeMode).toBe('public');
    expect(() =>
      validateEnvironment({ ...configuration, NODE_ENV: 'production' }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      validateEnvironment({ ...configuration, DATABASE_URL: databaseUrl }),
    ).toThrow('DATABASE_URL');
    expect(() =>
      validateEnvironment({
        ...configuration,
        DATABASE_URL: configuration.DATABASE_URL.replace(
          'heritej_public_api',
          'postgres',
        ),
      }),
    ).toThrow('DATABASE_URL');
  });
});
