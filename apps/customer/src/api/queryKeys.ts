/**
 * Unified query key factory for FastFood CustomerApp (WP4)
 * Import QK from here instead of writing inline arrays.
 */
export const QK = {
  appConfig:   ['app-config'] as const,
  categories:  ['categories'] as const,
  menu:        (catId?: string, includeUnavailable?: boolean) => ['menu', catId ?? '', includeUnavailable ?? false] as const,
  menuItem:    (id: string)    => ['menu-item', id] as const,
  myOrders:    ['my-orders'] as const,
  activeOrders:['orders', 'active'] as const,
  order:       (id: string)    => ['order', id] as const,
  orderOtp:    (id: string)    => ['order-otp', id] as const,
  orderTracking: (id: string)  => ['order-tracking', id] as const,
  profile:     ['profile'] as const,
  loyaltySummary: ['loyalty-summary'] as const,
  paymentMethods: ['payment-methods'] as const,
  search:      (q: string)     => ['menu', 'search', q] as const,
} as const;
