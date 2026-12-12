import { describe, it, expect, beforeEach } from 'vitest';
import { Role } from '@fastfood/shared-types';
import { useAdminStore, selectIsAuthenticated } from './admin.store';

describe('useAdminStore & selectIsAuthenticated', () => {
  beforeEach(() => {
    useAdminStore.getState().logout();
  });

  it('rejects unauthenticated state and customer/rider roles', () => {
    expect(selectIsAuthenticated(useAdminStore.getState())).toBe(false);

    useAdminStore.getState().setAuth({
      accessToken: 'tok-1',
      refreshToken: 'ref-1',
      user: { _id: 'u1', name: 'Cust', role: Role.CUSTOMER as unknown as 'admin' },
    });
    expect(selectIsAuthenticated(useAdminStore.getState())).toBe(false);

    useAdminStore.getState().setAuth({
      accessToken: 'tok-2',
      refreshToken: 'ref-2',
      user: { _id: 'u2', name: 'Rider', role: Role.RIDER as unknown as 'admin' },
    });
    expect(selectIsAuthenticated(useAdminStore.getState())).toBe(false);
  });

  it('allows admin and staff roles and clears state on logout', () => {
    useAdminStore.getState().setAuth({
      accessToken: 'admin-tok',
      refreshToken: 'admin-ref',
      user: { _id: 'a1', name: 'Manager', role: Role.STAFF },
    });
    expect(selectIsAuthenticated(useAdminStore.getState())).toBe(true);

    useAdminStore.getState().setTokens('new-tok', 'new-ref');
    expect(useAdminStore.getState().accessToken).toBe('new-tok');
    expect(useAdminStore.getState().refreshToken).toBe('new-ref');

    useAdminStore.getState().logout();
    expect(useAdminStore.getState().accessToken).toBeNull();
    expect(useAdminStore.getState().user).toBeNull();
    expect(selectIsAuthenticated(useAdminStore.getState())).toBe(false);
  });
});
