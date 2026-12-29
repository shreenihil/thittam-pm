import http from 'k6/http';
import { check, sleep } from 'k6';

/**
 * Thittam PM — 2x Traffic Spike Test (1000 -> 2000 VUs)
 * Run: BASE_URL=https://staging.example.com k6 run k6/spike_2x.js
 */
export const options = {
  stages: [
    { duration: '30s', target: 1000 },
    { duration: '30s', target: 2000 },
    { duration: '1m', target: 2000 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://localhost:3000';

export default function () {
  const res = http.get(`${BASE}/api/ready`);
  check(res, { 'ready 200 or 503 load-shed': (r) => r.status === 200 || r.status === 429 || r.status === 503 });
  sleep(0.3 + Math.random());
}
