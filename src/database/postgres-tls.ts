import { readFileSync } from 'node:fs';
import { EnvironmentError } from '../config/environment.js';

export function postgresConnection(databaseUrl: string) {
  const url = new URL(databaseUrl);
  if (!url.hostname.endsWith('.pooler.supabase.com')) {
    return { connectionString: databaseUrl };
  }

  const overrides = [...url.searchParams.keys()].some(
    (key) =>
      key !== 'sslmode' &&
      /^(?:ssl.*|uselibpqcompat|host|hostname|port)$/i.test(key),
  );
  const modes = url.searchParams.getAll('sslmode');
  if (overrides || modes.length !== 1 || modes[0] !== 'verify-full') {
    throw new EnvironmentError(
      'Supabase DATABASE_URL requires sslmode=verify-full without TLS or host overrides.',
    );
  }

  // node-postgres replaces the SSL object if the URL contains sslmode.
  url.searchParams.delete('sslmode');
  const ca = readFileSync(
    new URL('../../certs/supabase-root-2021.crt', import.meta.url),
  );
  return {
    connectionString: url.href,
    ssl: { ca, rejectUnauthorized: true },
  };
}
