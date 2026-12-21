import React from 'react';
import Link from 'next/link';
import { Clock } from 'lucide-react';

export default function PendingApprovalPage() {
  return (
    <div className="min-h-screen bg-[#0b0c0e] bg-mesh-dark flex items-center justify-center p-4">
      <div className="w-full max-w-md glass-panel rounded-2xl p-8 border border-white/10 text-center space-y-4">
        <Clock className="mx-auto text-amber-400" size={30} />
        <h1 className="text-xl font-extrabold text-white">Pending Admin Approval</h1>
        <p className="text-xs text-gray-300 leading-relaxed">
          Your registration has been received. Please verify your email address if you have not already done so, then wait for a workspace administrator to approve your account.
        </p>
        <div className="pt-2 flex justify-center gap-3 text-xs">
          <Link href="/login" className="px-4 py-2 rounded-xl bg-[#5e6ad2] text-white font-bold">Back to Sign In</Link>
          <Link href="/resend-verification" className="px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-gray-200 font-semibold">Resend Verification</Link>
        </div>
      </div>
    </div>
  );
}
