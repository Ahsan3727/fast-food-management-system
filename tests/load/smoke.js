import http from 'k6/http';
import { check, sleep } from 'k6';

const API_URL = (__ENV.API_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');

export const options = {
  vus: 5,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<400'],
  },
};

export default function () {
  const health = http.get(`${API_URL}/v1/health`);
  check(health, { 'health 200': (r) => r.status === 200 });

  const cfg = http.get(`${API_URL}/v1/app-config`);
  check(cfg, { 'config 200': (r) => r.status === 200 });

  const menu = http.get(`${API_URL}/v1/menu`);
  check(menu, { 'menu 200': (r) => r.status === 200 });

  sleep(1);
}
