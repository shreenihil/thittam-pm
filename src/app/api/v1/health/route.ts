import { GET as healthGet } from '@/app/api/health/route';

/**
 * Versioned v1 health endpoint — mirrors /api/health under stable /api/v1 contract.
 */
export const GET = healthGet;
