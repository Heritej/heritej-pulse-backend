import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ENVIRONMENT } from '../../config/environment.js';
import type { Environment } from '../../config/environment.js';

@Injectable()
export class SupabaseTokenVerifier {
  private readonly issuer?: string;
  private readonly jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(@Inject(ENVIRONMENT) environment: Environment) {
    if (environment.supabaseUrl) {
      this.issuer = `${environment.supabaseUrl}/auth/v1`;
      this.jwks = createRemoteJWKSet(
        new URL(`${this.issuer}/.well-known/jwks.json`),
        {
          cacheMaxAge: 600_000,
          timeoutDuration: 2_000,
        },
      );
    }
  }

  async verify(token: string): Promise<{ userId: string }> {
    if (!this.issuer || !this.jwks)
      throw new Error('Supabase Auth is unconfigured');
    const { payload } = await jwtVerify(token, this.jwks, {
      issuer: this.issuer,
      audience: 'authenticated',
      algorithms: ['ES256', 'RS256'],
      requiredClaims: ['exp', 'sub'],
    });
    if (
      !payload.sub ||
      !isUUID(payload.sub, 'all') ||
      payload.role !== 'authenticated'
    ) {
      throw new Error('Token does not identify a Supabase user');
    }
    return { userId: payload.sub };
  }
}
