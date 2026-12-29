import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * Thittam PM — 30-Minute Soak Stability Test
 * Run: BASE_URL=https://staging.example.com k6 run k6/soak_30m.js
 */
export const options = {
  stages: [
    { duration: '2m', target: 300 },
    { duration: '26m', target: 300 },
    { duration: '2m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const res = http.get(`${BASE}/api/health`);
  check(res, { 'health 200': (r) => r.status === 200 });
  sleep(1);
}
