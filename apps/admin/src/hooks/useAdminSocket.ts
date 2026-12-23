import { useEffect, useRef, type MutableRefObject } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { SocketEvents } from '@fastfood/shared-types';
import { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { playOrderChime } from '@/lib/alerts';
import { queryKeys } from '@/api/queryKeys';

interface UseAdminSocketOptions {
  accessToken: string | null;
  soundEnabled: boolean;
  onConnectionStateChange: (state: 'live' | 'connecting' | 'offline') => void;
  onAnnouncement: (msg: string) => void;
}

export function useAdminSocket({
  accessToken,
  soundEnabled,
  onConnectionStateChange,
  onAnnouncement,
}: UseAdminSocketOptions): MutableRefObject<Socket | null> {
  const qc = useQueryClient();
  const socketRef = useRef<Socket | null>(null);
  const soundEnabledRef = useRef(soundEnabled);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    if (!accessToken) return;

    const socket = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });
    socketRef.current = socket;

    let refreshingJwt = false;
    socket.on('connect', () => onConnectionStateChange('live'));
    socket.on('disconnect', () => onConnectionStateChange('offline'));
    socket.io.on('reconnect_attempt', () => onConnectionStateChange('connecting'));
    socket.io.on('reconnect_error', () => onConnectionStateChange('offline'));

    socket.on('connect_error', async (err) => {
      onConnectionStateChange('offline');
      const msg = String(err?.message || '').toLowerCase();
      if (
        !refreshingJwt &&
        (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))
      ) {
        refreshingJwt = true;
        try {
          const freshToken = await refreshAccessToken();
          if (freshToken) {
            socket.auth = { token: freshToken };
            socket.connect();
          }
        } finally {
          refreshingJwt = false;
        }
      }
    });

    socket.on(SocketEvents.ORDER_NEW, (order: any) => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
      const orderNum = order?.orderNumber || 'New';
      const totalFormatted = ((order?.totalPaisa || 0) / 100).toLocaleString('en-PK');
      const msg = `New Order #${orderNum} — Rs. ${totalFormatted}`;

      onAnnouncement(msg);
      toast.success(msg, { duration: 6000 });

      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.orders.placedCount });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['stats'] });
    });

    socket.on(SocketEvents.ORDER_NO_RIDER, (payload: { orderNumber?: string; message?: string }) => {
      if (soundEnabledRef.current) {
        playOrderChime();
      }
      const msg = payload?.message || `No rider accepted Order #${payload?.orderNumber ?? ''}`;
      onAnnouncement(msg);
      toast.error(msg, { duration: 8000 });
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
    });

    socket.on(SocketEvents.ORDER_STATUS, () => {
      qc.invalidateQueries({ queryKey: queryKeys.orders.all });
      qc.invalidateQueries({ queryKey: queryKeys.orders.placedCount });
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['today-summary'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['stats'] });
    });

    socket.on(SocketEvents.RIDER_STATUS_CHANGED, () => {
      qc.invalidateQueries({ queryKey: queryKeys.riders.all });
      qc.invalidateQueries({ queryKey: ['rider-locations'] });
    });

    socket.on(SocketEvents.RIDER_LOCATIONS_UPDATE, (payload: any) => {
      window.dispatchEvent(new CustomEvent('ff:rider-location', { detail: payload }));
    });

    socket.on(SocketEvents.STORE_CONFIG_UPDATED, () => {
      qc.invalidateQueries({ queryKey: ['app-config'] });
    });

    return () => {
      socket.disconnect();
    };
  }, [accessToken, qc, onConnectionStateChange, onAnnouncement]);

  return socketRef;
}
