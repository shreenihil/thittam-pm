import { redirect } from 'next/navigation';
import { TrialWorkspace } from '@/components/trial/TrialWorkspace';
import type { TrialRoleKey } from '@/lib/trial/trialTypes';

export const dynamic = 'force-dynamic';

const VALID_TRIAL_ROLES: TrialRoleKey[] = ['ADMIN', 'HR', 'HOD', 'PM', 'MEMBER', 'VIEWER'];

export default function TrialPage({ searchParams }: { searchParams?: { role?: string } }) {
  // Strict server-side env flag gate: Trial Mode is completely unreachable when disabled
  if (process.env.ENABLE_TRIAL_MODE !== 'true') {
    redirect('/login');
  }

  const rawRole = (searchParams?.role || 'ADMIN').toUpperCase() as TrialRoleKey;
  const initialRole: TrialRoleKey = VALID_TRIAL_ROLES.includes(rawRole) ? rawRole : 'ADMIN';

  return <TrialWorkspace initialRole={initialRole} />;
}
