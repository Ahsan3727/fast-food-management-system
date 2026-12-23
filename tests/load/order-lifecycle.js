import http from 'k6/http';
import { check, sleep } from 'k6';

const API_URL = (__ENV.API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
const CUSTOMER_PHONE = __ENV.CUSTOMER_PHONE || '03001234567';
const ADMIN_ID = __ENV.ADMIN_IDENTIFIER || '';
const ADMIN_PW = __ENV.ADMIN_PASSWORD || '';

export const options = {
  scenarios: {
    orders_burst: {
      executor: 'constant-arrival-rate',
      rate: 10,
      timeUnit: '1m', // 600 orders/hour target (> 500/hr SLA)
      duration: '1m',
      preAllocatedVUs: 10,
      maxVUs: 30,
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<250'],
  },
};

export function setup() {
  const menuRes = http.get(`${API_URL}/v1/menu`);
  const items = menuRes.status === 200 ? menuRes.json() : [];
  const firstAvailable = Array.isArray(items) ? items.find((m) => m.isAvailable) : null;

  let adminToken = '';
  if (ADMIN_ID && ADMIN_PW) {
    const login = http.post(
      `${API_URL}/v1/auth/login`,
      JSON.stringify({ identifier: ADMIN_ID, password: ADMIN_PW }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    if (login.status === 200 || login.status === 201) {
      adminToken = login.json().accessToken || '';
    }
  }

  return { menuItemId: firstAvailable?._id || '', adminToken };
}

export default function (data) {
  if (!data.menuItemId) return;

  const phone = `0300${String(1000000 + ((__VU * 1000 + __ITER) % 8999999)).slice(0, 7)}`;
  const authRes = http.post(
    `${API_URL}/v1/auth/guest`,
    JSON.stringify({ phone: __VU === 1 ? CUSTOMER_PHONE : phone, name: 'Load User' }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(authRes, { 'guest sign-in 200/201': (r) => r.status === 200 || r.status === 201 });
  const token = authRes.json()?.accessToken;
  if (!token) return;

  const orderRes = http.post(
    `${API_URL}/v1/orders`,
    JSON.stringify({
      items: [{ menuItemId: data.menuItemId, quantity: 1 }],
      deliveryAddress: {
        lat: 31.7205,
        lng: 72.9795,
        addressLine: 'Main Sargodha Road, Chiniot',
      },
      payment: { method: 'cod' },
      contactName: 'Load User',
      contactPhone: phone,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'idempotency-key': `k6-${__VU}-${__ITER}-${Date.now()}`,
      },
    },
  );
  check(orderRes, {
    'order created or rate-capped cleanly': (r) =>
      r.status === 201 || r.status === 409 || r.status === 429,
  });

  if (orderRes.status === 201 && data.adminToken) {
    const orderId = orderRes.json()?._id;
    http.patch(
      `${API_URL}/v1/orders/${orderId}/status`,
      JSON.stringify({ status: 'accepted' }),
      {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${data.adminToken}`,
        },
      },
    );
  }

  sleep(0.5);
}
