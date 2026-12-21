import type { Socket } from 'socket.io-client';
import { SocketEvents } from '@fastfood/shared-types';

let sharedSocket: Socket | null = null;

export function setRiderSocket(socket: Socket | null) {
  sharedSocket = socket;
}

export function getRiderSocket(): Socket | null {
  return sharedSocket;
}

export function joinOrderRoom(orderId: string) {
  if (sharedSocket?.connected && orderId) {
    sharedSocket.emit('join:order', { orderId });
  }
}

export function emitRiderLocation(orderId: string, lat: number, lng: number) {
  if (sharedSocket?.connected && orderId) {
    sharedSocket.emit(SocketEvents.RIDER_LOCATION_EMIT, { orderId, lat, lng });
  }
}
