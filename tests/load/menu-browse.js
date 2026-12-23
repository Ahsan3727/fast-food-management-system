import http from 'k6/http';
import { check, sleep } from 'k6';

const API_URL = (__ENV.API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');

export const options = {
  stages: [
    { duration: '20s', target: 25 },
    { duration: '40s', target: 50 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<80'],
  },
};

export default function () {
  const cats = http.get(`${API_URL}/v1/menu/categories`);
  check(cats, { 'categories 200': (r) => r.status === 200 });

  const menu = http.get(`${API_URL}/v1/menu`);
  check(menu, { 'menu 200': (r) => r.status === 200 });
  const etag = menu.headers.ETag;
  if (etag) {
    const cached = http.get(`${API_URL}/v1/menu`, { headers: { 'If-None-Match': etag } });
    check(cached, { 'menu 304 ETag hit': (r) => r.status === 304 });
  }

  sleep(0.5);
}
