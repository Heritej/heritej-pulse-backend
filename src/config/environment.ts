export interface Environment {
  nodeEnv: 'development' | 'test' | 'production';
  runtimeMode: 'development' | 'public';
  port: number;
  apiPrefix: string;
  frontendOrigins: string[];
  apiDocs: boolean;
  databaseUrl?: string;
  supabaseUrl?: string;
  publicContentBucket?: string;
}

export const ENVIRONMENT = Symbol('ENVIRONMENT');
export const PUBLIC_DATABASE_ROLE = 'heritej_public_api';

export class EnvironmentError extends Error {}

function invalid(name: string): never {
  throw new EnvironmentError(`Missing or invalid configuration: ${name}`);
}

function parseUrl(value: string, name: string): URL {
  try {
    return new URL(value);
  } catch {
    return invalid(name);
  }
}

function validatePublicDatabase(database: URL, supabase: URL, hosted: boolean) {
  if (!database.password) invalid('DATABASE_URL');
  if (!hosted) {
    if (
      database.username !== PUBLIC_DATABASE_ROLE ||
      !['127.0.0.1', '[::1]'].includes(database.hostname) ||
      !database.port ||
      database.searchParams.size !== 0
    )
      invalid('DATABASE_URL');
    return;
  }

  const ref = /^([a-z0-9]{20})\.supabase\.co$/.exec(supabase.host)?.[1];
  if (!ref) invalid('SUPABASE_URL');
  const options = database.searchParams;
  if (
    database.username !== PUBLIC_DATABASE_ROLE + '.' + ref ||
    !/^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(database.hostname) ||
    database.port !== '6543' ||
    database.pathname !== '/postgres' ||
    options.getAll('sslmode').join('|') !== 'verify-full' ||
    options.getAll('pgbouncer').length > 1 ||
    ![...options].every(
      ([key, value]) =>
        key === 'sslmode' || (key === 'pgbouncer' && value === 'true'),
    )
  )
    invalid('DATABASE_URL');
}

export function validateEnvironment(env: NodeJS.ProcessEnv): Environment {
  const read = (name: string) => env[name]?.trim() || undefined;
  const vercel = env.VERCEL === '1';
  const nodeEnv = read('NODE_ENV') ?? (vercel ? 'production' : 'development');
  if (
    (nodeEnv !== 'development' &&
      nodeEnv !== 'test' &&
      nodeEnv !== 'production') ||
    (vercel && nodeEnv !== 'production')
  )
    return invalid('NODE_ENV');

  const hosted = nodeEnv === 'production';
  const runtimeMode =
    read('APP_RUNTIME_MODE') ?? (hosted ? undefined : 'development');
  if (
    (runtimeMode !== 'development' && runtimeMode !== 'public') ||
    (hosted && runtimeMode !== 'public')
  )
    return invalid('APP_RUNTIME_MODE');

  const portText = read('PORT') ?? '3000';
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port < 1 || port > 65535) invalid('PORT');

  const apiPrefix = (read('API_PREFIX') ?? 'api/v1').replace(/^\/+|\/+$/g, '');
  if (!/^api\/v[1-9]\d*$/.test(apiPrefix)) invalid('API_PREFIX');

  const frontendOrigins = (read('FRONTEND_ORIGIN') ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map((value) => {
      const url = parseUrl(value, 'FRONTEND_ORIGIN');
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
      if (
        value !== url.origin ||
        (url.protocol !== 'https:' &&
          !(nodeEnv !== 'production' && local && url.protocol === 'http:'))
      )
        invalid('FRONTEND_ORIGIN');
      return url.origin;
    });

  const docs = read('ENABLE_API_DOCS');
  if (
    (docs !== undefined && docs !== 'true' && docs !== 'false') ||
    (runtimeMode === 'public' && docs === 'true')
  )
    invalid('ENABLE_API_DOCS');

  const databaseUrl = read('DATABASE_URL');
  const supabaseUrl = read('SUPABASE_URL');
  const publicContentBucket = read('PUBLIC_CONTENT_BUCKET');
  if (
    (publicContentBucket &&
      !/^[a-z0-9][a-z0-9-]{0,62}$/.test(publicContentBucket)) ||
    (runtimeMode === 'public' && !publicContentBucket)
  )
    invalid('PUBLIC_CONTENT_BUCKET');

  const database = databaseUrl
    ? parseUrl(databaseUrl, 'DATABASE_URL')
    : undefined;
  if (
    database &&
    (!['postgres:', 'postgresql:'].includes(database.protocol) ||
      !database.hostname ||
      !database.username ||
      database.pathname.length < 2 ||
      database.hash)
  )
    invalid('DATABASE_URL');

  const supabase = supabaseUrl
    ? parseUrl(supabaseUrl, 'SUPABASE_URL')
    : undefined;
  if (
    supabase &&
    (supabase.protocol !== 'https:' ||
      (supabaseUrl !== supabase.origin &&
        supabaseUrl !== supabase.origin + '/'))
  )
    invalid('SUPABASE_URL');

  if (runtimeMode === 'public') {
    if (!database) return invalid('DATABASE_URL');
    if (!supabase) return invalid('SUPABASE_URL');
    validatePublicDatabase(database, supabase, hosted);
  }

  return {
    nodeEnv,
    runtimeMode,
    port,
    apiPrefix,
    frontendOrigins,
    apiDocs:
      docs === undefined
        ? runtimeMode === 'development' && nodeEnv === 'development'
        : docs === 'true',
    databaseUrl,
    supabaseUrl: supabase?.origin,
    publicContentBucket,
  };
}
