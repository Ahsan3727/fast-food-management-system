// ============================================================
// ENUMS — single source of truth for all status values, roles
// and payment types. Import from here everywhere.
// ============================================================

export enum Role {
  CUSTOMER = 'customer',
  RIDER = 'rider',
  STAFF = 'staff',
  ADMIN = 'admin',
}

export enum OrderStatus {
  PLACED = 'PLACED',
  ACCEPTED = 'ACCEPTED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  PREPARING = 'PREPARING',
  READY = 'READY',
  RIDER_ASSIGNED = 'RIDER_ASSIGNED',
  PICKED_UP = 'PICKED_UP',
  DELIVERED = 'DELIVERED',
  DELIVERY_FAILED = 'DELIVERY_FAILED',
}

export enum PaymentMethod {
  COD = 'cod',
  EASYPAISA = 'easypaisa',
  JAZZCASH = 'jazzcash',
}

export enum PaymentStatus {
  PENDING = 'pending',
  AUTHORIZED = 'authorized',
  COLLECTED = 'collected',
  SETTLED = 'settled',
  REFUNDED = 'refunded',
  FAILED = 'failed',
}

export enum DiscountType {
  PERCENT = 'percent',
  FIXED = 'fixed',
}

export enum Platform {
  ANDROID = 'android',
  WEB = 'web',
}

// ============================================================
// SOCKET EVENT NAMES
// All socket event names live here — apps and the API both
// import from this package so event strings never drift apart.
// ============================================================

export type SessionLevel = 'limited' | 'verified';

export const SocketEvents = {
  // Server → Admin panel room
  ORDER_NEW: 'order:new',
  ORDER_NO_RIDER: 'order:no-rider',

  // Server → Customer order / session room
  ORDER_STATUS: 'order:status',

  // Server → riders:available / rider session room
  DELIVERY_REQUEST: 'delivery:request',
  DELIVERY_REQUEST_CANCELLED: 'delivery:request:cancelled',
  DELIVERY_UNASSIGNED: 'delivery:unassigned',

  // Rider → Server (client emits)
  RIDER_LOCATION_EMIT: 'rider:location',

  // Server → Customer order room (forwarded rider location)
  RIDER_LOCATION_UPDATE: 'rider:location:update',

  // Server → Admin panel room (fleet + store updates)
  RIDER_LOCATIONS_UPDATE: 'rider:locations:update',
  RIDER_STATUS_CHANGED: 'rider:status:changed',
  STORE_CONFIG_UPDATED: 'store:config:updated',

  // System events
  CONNECT: 'connect',
  DISCONNECT: 'disconnect',
  CONNECT_ERROR: 'connect_error',
} as const;

export type SocketEventName = (typeof SocketEvents)[keyof typeof SocketEvents];

// ============================================================
// EMBER DESIGN SYSTEM: UNIFIED STATUS METADATA
// ============================================================

export interface StatusMeta {
  label: string;
  tone: 'blue' | 'indigo' | 'amber' | 'teal' | 'purple' | 'orange' | 'green' | 'stone' | 'red' | 'rose';
  icon: string;
  step: number;
  isActive: boolean;
  customerDescription: string;
  riderDescription: string;
}

export const STATUS_META: Record<OrderStatus, StatusMeta> = {
  [OrderStatus.PLACED]: {
    label: 'Order Placed',
    tone: 'blue',
    icon: 'clipboard',
    step: 1,
    isActive: true,
    customerDescription: 'Waiting for the restaurant to accept your order.',
    riderDescription: 'Order placed by customer.',
  },
  [OrderStatus.ACCEPTED]: {
    label: 'Accepted',
    tone: 'indigo',
    icon: 'check',
    step: 2,
    isActive: true,
    customerDescription: 'The restaurant is getting started.',
    riderDescription: 'Restaurant accepted order.',
  },
  [OrderStatus.PREPARING]: {
    label: 'Preparing',
    tone: 'amber',
    icon: 'chef',
    step: 3,
    isActive: true,
    customerDescription: 'Your food is being cooked.',
    riderDescription: 'Kitchen is preparing food.',
  },
  [OrderStatus.READY]: {
    label: 'Ready · Finding Rider',
    tone: 'teal',
    icon: 'package',
    step: 3,
    isActive: true,
    customerDescription: 'Your order is packed. We are finding a rider.',
    riderDescription: 'Ready for pickup. Accept now.',
  },
  [OrderStatus.RIDER_ASSIGNED]: {
    label: 'Rider on the Way',
    tone: 'purple',
    icon: 'bike',
    step: 4,
    isActive: true,
    customerDescription: 'Your rider is heading to the restaurant.',
    riderDescription: 'Heading to restaurant for pickup.',
  },
  [OrderStatus.PICKED_UP]: {
    label: 'On the Way to You',
    tone: 'orange',
    icon: 'nav',
    step: 4,
    isActive: true,
    customerDescription: 'Your rider is on the way. Keep your delivery code ready.',
    riderDescription: 'Delivering to customer. Collect cash & verify OTP.',
  },
  [OrderStatus.DELIVERED]: {
    label: 'Delivered',
    tone: 'green',
    icon: 'check',
    step: 5,
    isActive: false,
    customerDescription: 'Enjoy your meal.',
    riderDescription: 'Order successfully delivered.',
  },
  [OrderStatus.CANCELLED]: {
    label: 'Cancelled',
    tone: 'stone',
    icon: 'ban',
    step: 0,
    isActive: false,
    customerDescription: 'Order was cancelled.',
    riderDescription: 'Order cancelled.',
  },
  [OrderStatus.REJECTED]: {
    label: 'Rejected',
    tone: 'red',
    icon: 'ban',
    step: 0,
    isActive: false,
    customerDescription: 'Restaurant could not accept order.',
    riderDescription: 'Order rejected.',
  },
  [OrderStatus.DELIVERY_FAILED]: {
    label: 'Delivery Failed',
    tone: 'rose',
    icon: 'ban',
    step: 0,
    isActive: true,
    customerDescription: 'Delivery attempt failed — we are re-dispatching your order.',
    riderDescription: 'Delivery marked as failed.',
  },
};

export const ACTIVE_ORDER_STATUSES: readonly OrderStatus[] = (
  Object.keys(STATUS_META) as OrderStatus[]
).filter((status) => STATUS_META[status].isActive);

export const CATEGORY_TILES = [
  '#FED7AA', // orange
  '#FDE68A', // amber
  '#FCE7F3', // pink
  '#D9F99D', // lime
  '#BAE6FD', // sky
  '#FECDD3', // rose
  '#DDD6FE', // violet
  '#99F6E4', // teal
] as const;
