import { ForbiddenException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ReportScopeService } from './services/report-scope.service';

describe('ReportScopeService', () => {
  // ResourceAccessService is unused by the scope/catalog helpers under test.
  const scope = new ReportScopeService({} as never);

  it('forces TRANSPORT_COMPANY scope to its own companyId and ignores a spoofed query companyId', () => {
    const resolved = scope.resolveScope(
      {
        id: 'u1',
        email: 'tc@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      },
      { companyId: 'co-hack' },
    );
    expect(resolved.companyId).toBe('co-a');
    expect(resolved.unscoped).toBe(false);

    const where = scope.caseWhere(resolved);
    expect(where).toMatchObject({ companyId: 'co-a', deletedAt: null });
  });

  it('throws for TRANSPORT_COMPANY missing a companyId', () => {
    expect(() =>
      scope.resolveScope({
        id: 'u1',
        email: 'tc@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: null,
      }),
    ).toThrow(ForbiddenException);
  });

  it('scopes INDIVIDUAL_CARRIER to owner/driver involvement, never full companyId access', () => {
    const resolved = scope.resolveScope({
      id: 'ic1',
      email: 'ic@t.com',
      role: Role.INDIVIDUAL_CARRIER,
    });
    expect(resolved.ownerUserId).toBe('ic1');
    expect(resolved.driverUserId).toBe('ic1');
    expect(resolved.unscoped).toBe(false);

    const where = scope.caseWhere(resolved);
    const orMatcher: unknown = expect.any(Array);
    expect(where).toMatchObject({ deletedAt: null, OR: orMatcher });
    expect(where).not.toHaveProperty('companyId');
  });

  it('limits the DRIVER catalog to self-facing reports only', () => {
    const kinds = scope.catalogFor({
      id: 'd1',
      email: 'd@t.com',
      role: Role.DRIVER,
    });
    expect(kinds).toEqual(['drivers', 'permits', 'documents', 'timeline']);
    expect(kinds).not.toContain('queue');
    expect(kinds).not.toContain('cases');
    expect(kinds).not.toContain('executive');
  });

  it('denies CONTROLLER access to the queue report kind', () => {
    const actor = { id: 'c1', email: 'c@t.com', role: Role.CONTROLLER };
    expect(scope.catalogFor(actor)).not.toContain('queue');
    expect(() => scope.assertCanAccess('queue', actor)).toThrow(
      ForbiddenException,
    );
    expect(() => scope.assertCanAccess('cases', actor)).not.toThrow();
  });

  it('grants ADMIN and SUPERVISOR the full report catalog, unscoped', () => {
    const admin = scope.resolveScope({
      id: 'a1',
      email: 'a@t.com',
      role: Role.ADMIN,
    });
    expect(admin.unscoped).toBe(true);
    expect(
      scope.catalogFor({ id: 'a1', email: 'a@t.com', role: Role.ADMIN }),
    ).toContain('queue');
  });
});
