import { Module } from '@nestjs/common';
import { SupabaseTokenVerifier } from './supabase-token-verifier.js';
import { SupabaseAuthGuard } from './supabase-auth.guard.js';

@Module({
  providers: [SupabaseTokenVerifier, SupabaseAuthGuard],
  exports: [SupabaseAuthGuard, SupabaseTokenVerifier],
})
export class AuthModule {}
