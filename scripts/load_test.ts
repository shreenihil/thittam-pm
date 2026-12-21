/**
 * Lightweight concurrent HTTP load test harness for Thittam PM.
 * Usage: node --import tsx/esm scripts/load_test.ts [baseUrl] [concurrency] [totalRequests]
 */

const baseUrl = process.argv[2] || 'http://127.0.0.1:3000';
const concurrency = Math.max(1, Number.parseInt(process.argv[3] || '10', 10));
const totalRequests = Math.max(1, Number.parseInt(process.argv[4] || '100', 10));
const targetPath = process.argv[5] || '/api/health';

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function run() {
  const latencies: number[] = [];
  let succeeded = 0;
  let failed = 0;
  let nextIdx = 0;

  const startedAt = Date.now();

  async function worker() {
    while (true) {
      const current = nextIdx++;
      if (current >= totalRequests) break;
      const t0 = performance.now();
      try {
        const res = await fetch(`${baseUrl}${targetPath}`);
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        if (res.ok) succeeded++;
        else failed++;
      } catch {
        failed++;
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const durationSec = (Date.now() - startedAt) / 1000;
  latencies.sort((a, b) => a - b);

  console.log(JSON.stringify({
    target: `${baseUrl}${targetPath}`,
    concurrency,
    totalRequests,
    succeeded,
    failed,
    durationSec: Number(durationSec.toFixed(2)),
    rps: Number((totalRequests / Math.max(durationSec, 0.001)).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    p99Ms: Number(percentile(latencies, 99).toFixed(1)),
  }, null, 2));

  if (failed > 0) process.exit(1);
}

run();
