import { describe, it, expect, beforeEach } from 'vitest';
import { useRiderAuthStore } from './auth.store';

describe('useRiderAuthStore', () => {
  beforeEach(() => {
    useRiderAuthStore.getState().logout();
  });

  it('stores tokens and rider profile, and updates auth status', () => {
    expect(useRiderAuthStore.getState().accessToken).toBeNull();
    expect(useRiderAuthStore.getState().rider).toBeNull();

    useRiderAuthStore.getState().setTokens('rider-access', 'rider-refresh');
    useRiderAuthStore.getState().setRider({
      _id: 'r1',
      name: 'Bilal Rider',
      phone: '+923001112233',
      role: 'rider',
    });

    const state = useRiderAuthStore.getState();
    expect(state.accessToken).toBe('rider-access');
    expect(state.refreshToken).toBe('rider-refresh');
    expect(state.rider?.role).toBe('rider');
  });

  it('clears tokens and rider profile on logout', () => {
    useRiderAuthStore.getState().setTokens('t1', 't2');
    useRiderAuthStore.getState().setRider({
      _id: 'r1',
      name: 'Bilal',
      phone: '+923001112233',
      role: 'rider',
    });

    useRiderAuthStore.getState().logout();
    const state = useRiderAuthStore.getState();
    expect(state.accessToken).toBeNull();
    expect(state.refreshToken).toBeNull();
    expect(state.rider).toBeNull();
  });
});
