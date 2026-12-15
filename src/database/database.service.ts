import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { OnApplicationShutdown } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  ENVIRONMENT,
  EnvironmentError,
  PUBLIC_DATABASE_ROLE,
} from '../config/environment.js';
import type { Environment } from '../config/environment.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { postgresConnection } from './postgres-tls.js';
import { PUBLIC_RUNTIME_PRIVILEGES } from './public-runtime-privileges.js';

export function withStatementDeadline<T>(
  client: PrismaClient,
  run: (transaction: Prisma.TransactionClient) => Promise<T>,
  isolationLevel?: Prisma.TransactionIsolationLevel,
) {
  return client.$transaction(
    async (transaction) => {
      // Give PostgreSQL time to cancel before node-postgres reports its read timeout.
      await transaction.$executeRaw`SET LOCAL statement_timeout = '1500ms'`;
      return run(transaction);
    },
    { isolationLevel },
  );
}

@Injectable()
export class DatabaseService implements OnApplicationShutdown {
  private readonly client?: PrismaClient;

  constructor(@Inject(ENVIRONMENT) environment: Environment) {
    if (environment.databaseUrl) {
      const adapter = new PrismaPg({
        ...postgresConnection(environment.databaseUrl),
        max: 1,
        connectionTimeoutMillis: 2_000,
        query_timeout: 2_000,
        idleTimeoutMillis: 10_000,
        allowExitOnIdle: true,
      });
      this.client = new PrismaClient({ adapter });
    }
  }

  getClient(): PrismaClient {
    if (!this.client) throw new ServiceUnavailableException();
    return this.client;
  }

  async probe(): Promise<'ready' | 'unconfigured' | 'unreachable'> {
    if (!this.client) return 'unconfigured';
    try {
      await withStatementDeadline(
        this.client,
        (transaction) => transaction.$queryRaw`SELECT 1`,
      );
      return 'ready';
    } catch {
      return 'unreachable';
    }
  }

  async verifyPublicRuntime(): Promise<void> {
    try {
      const [result] = await withStatementDeadline(
        this.getClient(),
        (transaction) =>
          transaction.$queryRaw<{ allowed: boolean }[]>(Prisma.sql`
        SELECT allowed
          AND current_user = ${PUBLIC_DATABASE_ROLE}
          AND session_user = current_user
          AND EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = current_user AND rolcanlogin)
          AS allowed
        FROM (${PUBLIC_RUNTIME_PRIVILEGES}) AS verification
      `),
      );
      if (result?.allowed === true) return;
    } catch {
      // The driver can include connection details in errors.
    }
    throw new EnvironmentError('Public database role verification failed.');
  }

  async onApplicationShutdown() {
    await this.client?.$disconnect();
  }
}
