import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * Thittam PM — 1000 Concurrent Active Users Ramp & Mixed Workload Test
 * Run against staging/VPS:
 *   BASE_URL=https://staging.example.com k6 run k6/load_1000vu.js
 */
export const options = {
  stages: [
    { duration: '1m', target: 250 },
    { duration: '2m', target: 1000 },
    { duration: '3m', target: 1000 },
    { duration: '1m', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<300'],
    http_req_failed: ['rate<0.001'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const health = http.get(`${BASE}/api/health`);
  check(health, { 'health 200': (r) => r.status === 200 });

  const caps = http.get(`${BASE}/api/capabilities`);
  check(caps, { 'capabilities 200': (r) => r.status === 200 });

  sleep(0.5 + Math.random() * 1.5);
}
