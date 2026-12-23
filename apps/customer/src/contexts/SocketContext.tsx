import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { OrderStatus, SocketEvents } from '@fastfood/shared-types';
import { SOCKET_URL, refreshAccessToken } from '@/lib/api';
import { useAuthStore } from '@/store/auth.store';
import { QK } from '@/api/queryKeys';
import { registerAppLifecycle } from '@/lib/lifecycle';

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
}

const SocketContext = createContext<SocketContextValue>({ socket: null, connected: false });

const STATUS_MESSAGES: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.ACCEPTED]: 'Your order has been accepted!',
  [OrderStatus.PREPARING]: 'Kitchen has started preparing your food.',
  [OrderStatus.READY]: 'Your order is ready for rider pickup.',
  [OrderStatus.RIDER_ASSIGNED]: 'A rider has been assigned to your order.',
  [OrderStatus.PICKED_UP]: 'Your rider is on the way!',
  [OrderStatus.DELIVERED]: 'Order delivered — enjoy your meal!',
  [OrderStatus.DELIVERY_FAILED]: 'Delivery attempt delayed. Please check order details.',
  [OrderStatus.CANCELLED]: 'Your order was cancelled.',
  [OrderStatus.REJECTED]: 'Your order could not be accepted.',
};

/** Single shared Socket.IO connection for CustomerApp (`IN-09`). */
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { accessToken, user } = useAuthStore();
  const qc = useQueryClient();
  const socketRef = useRef<Socket | null>(null);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    return registerAppLifecycle(
      () => {
        const s = socketRef.current;
        if (s && !s.connected) s.connect();
        window.dispatchEvent(new Event('ff:socket-reconnect'));
      },
      () => {
        void qc.invalidateQueries({ queryKey: QK.myOrders });
        void qc.invalidateQueries({ queryKey: QK.activeOrders });
        void qc.invalidateQueries({ queryKey: QK.appConfig });
      },
    );
  }, [qc]);

  useEffect(() => {
    if (!accessToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
      return;
    }

    const client = io(SOCKET_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
    socketRef.current = client;
    setSocket(client);

    let refreshingJwt = false;
    client.on('connect', () => setConnected(true));
    client.on('disconnect', () => setConnected(false));

    client.on('connect_error', async (err) => {
      const msg = String(err?.message || '').toLowerCase();
      if (
        !refreshingJwt &&
        (msg.includes('unauthorized') || msg.includes('jwt') || msg.includes('token') || msg.includes('auth'))
      ) {
        refreshingJwt = true;
        try {
          const newToken = await refreshAccessToken();
          client.auth = { token: newToken };
          client.connect();
        } catch {
          // refreshAccessToken handles logout on failure
        } finally {
          refreshingJwt = false;
        }
      }
    });

    client.on(
      SocketEvents.ORDER_STATUS,
      (payload: { orderId?: string; orderNumber?: string; status?: OrderStatus }) => {
        void qc.invalidateQueries({ queryKey: QK.myOrders });
        void qc.invalidateQueries({ queryKey: QK.activeOrders });
        if (payload?.orderId) {
          void qc.invalidateQueries({ queryKey: QK.order(payload.orderId) });
          void qc.invalidateQueries({ queryKey: QK.orderOtp(payload.orderId) });
          void qc.invalidateQueries({ queryKey: QK.orderTracking(payload.orderId) });
        }
        const msg = payload?.status ? STATUS_MESSAGES[payload.status] : undefined;
        if (msg) {
          toast.success(payload.orderNumber ? `${payload.orderNumber}: ${msg}` : msg, {
            id: `order-${payload.orderId ?? 'status'}-${payload.status}`,
          });
        }
      },
    );

    client.on(SocketEvents.STORE_CONFIG_UPDATED, () => {
      void qc.invalidateQueries({ queryKey: QK.appConfig });
    });

    return () => {
      client.disconnect();
      if (socketRef.current === client) {
        socketRef.current = null;
      }
      setSocket(null);
      setConnected(false);
    };
  }, [accessToken, user?._id, qc]);

  return (
    <SocketContext.Provider value={{ socket, connected }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useCustomerSocket() {
  return useContext(SocketContext);
}
