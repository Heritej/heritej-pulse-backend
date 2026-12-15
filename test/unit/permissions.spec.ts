import { describe, expect, it } from '@jest/globals';
import { ForbiddenException } from '@nestjs/common';
import {
  assertPermissions,
  effectivePermissions,
  PERMISSIONS,
} from '../../src/modules/identity/permissions.js';

describe('application authorization', () => {
  it.each([
    [],
    ['editor'],
    ['writer'],
    ['publisher'],
    ['unknown', 'editor', 'publisher'],
  ])(
    'gives non-administrative role combinations only the self-profile permission',
    (...roles) =>
      expect(effectivePermissions(roles)).toEqual([PERMISSIONS.ownProfile]),
  );

  it('allows known admins to use the declared admin permissions', () => {
    expect(effectivePermissions(['writer', 'admin'])).toEqual(
      Object.values(PERMISSIONS),
    );
  });

  it('denies a missing principal, missing metadata, or a missing permission', () => {
    const principal = {
      userId: 'test',
      permissions: effectivePermissions(['editor']),
    };
    expect(() =>
      assertPermissions(undefined, [PERMISSIONS.ownProfile]),
    ).toThrow(ForbiddenException);
    expect(() => assertPermissions(principal, [])).toThrow(ForbiddenException);
    expect(() =>
      assertPermissions(principal, [
        PERMISSIONS.ownProfile,
        PERMISSIONS.readStaff,
      ]),
    ).toThrow(ForbiddenException);
  });
});
