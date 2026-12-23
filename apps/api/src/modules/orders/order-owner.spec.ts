import fs from 'node:fs';
import path from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import { Role } from '@fastfood/shared-types';
import {
  actorRef,
  assertCustomerAccess,
  ownerFilter,
  resolveOrderOwner,
} from './order-owner';

describe('Order Ownership Helpers & Guardrails (WP-02 / CQ)', () => {
  it('resolves account owner when customerId is present and session owner otherwise', () => {
    expect(resolveOrderOwner({ customerId: 'user-1', placedBySessionId: 'sess-1' })).toEqual({
      type: 'account',
      userId: 'user-1',
    });
    expect(resolveOrderOwner({ customerId: null, placedBySessionId: 'sess-1' })).toEqual({
      type: 'session',
      sessionId: 'sess-1',
    });
  });

  it('builds isolated ownerFilter fragments for account vs unclaimed session orders', () => {
    expect(ownerFilter({ customerId: 'user-1', placedBySessionId: 'sess-1' })).toEqual({
      customerId: 'user-1',
    });
    expect(ownerFilter({ customerId: null, placedBySessionId: 'sess-1' })).toEqual({
      placedBySessionId: 'sess-1',
      $or: [{ customerId: null }, { customerId: { $exists: false } }],
    });
  });

  it('formats actorRef distinctly for limited session vs verified account', () => {
    expect(
      actorRef({ userId: 'u1', sessionId: 's1', sessionLevel: 'limited', role: Role.CUSTOMER }),
    ).toBe('session:s1');
    expect(
      actorRef({ userId: 'u1', sessionId: 's1', sessionLevel: 'verified', role: Role.CUSTOMER }),
    ).toBe('user:u1');
  });

  it('enforces order ownership for verified, limited, and cross-user attempts', () => {
    const ownedByAccount = { _id: 'o1', customerId: 'user-1', placedBySessionId: 'sess-1' };
    expect(() =>
      assertCustomerAccess(ownedByAccount, {
        userId: 'user-1',
        sub: 'user-1',
        sessionId: 'sess-other',
        sessionLevel: 'verified',
        role: Role.CUSTOMER,
      }),
    ).not.toThrow();

    expect(() =>
      assertCustomerAccess(ownedByAccount, {
        userId: 'user-2',
        sub: 'user-2',
        sessionId: 'sess-1',
        sessionLevel: 'verified',
        role: Role.CUSTOMER,
      }),
    ).toThrow(ForbiddenException);

    const ownedBySession = { _id: 'o2', customerId: null, placedBySessionId: 'sess-1' };
    expect(() =>
      assertCustomerAccess(ownedBySession, {
        userId: 'any',
        sub: 'any',
        sessionId: 'sess-1',
        sessionLevel: 'limited',
        role: Role.CUSTOMER,
      }),
    ).not.toThrow();

    expect(() =>
      assertCustomerAccess(ownedBySession, {
        userId: 'any',
        sub: 'any',
        sessionId: 'sess-other',
        sessionLevel: 'limited',
        role: Role.CUSTOMER,
      }),
    ).toThrow(ForbiddenException);
  });

  it('forbids raw `.customerId` reads across non-exempt order source files', () => {
    const ordersDir = path.resolve(__dirname);
    const exempt = new Set([
      'order-owner.ts',
      'order-owner.spec.ts',
      'order.schema.ts',
      'order-queries.service.ts', // projections/list filters still map owner refs
      'order-recovery.service.ts', // claims unclaimed orders where customerId is null
    ]);

    const offenders: string[] = [];
    for (const file of fs.readdirSync(ordersDir)) {
      if (!file.endsWith('.ts') || file.endsWith('.spec.ts') || exempt.has(file)) continue;
      const src = fs.readFileSync(path.join(ordersDir, file), 'utf8');
      if (/\border\.customerId\b/.test(src)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });
});
