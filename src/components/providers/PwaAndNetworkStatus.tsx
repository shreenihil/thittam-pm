'use client';

import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';

/**
 * Progressive offline banner + safe service-worker update prompt.
 * Gracefully no-ops on non-HTTPS LAN origins where service workers are unavailable.
 */
export const PwaAndNetworkStatus: React.FC = () => {
  const [isOffline, setIsOffline] = useState(false);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOffline(!navigator.onLine);

    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    // Register service worker only in secure contexts (HTTPS or localhost) in production
    if (
      process.env.NODE_ENV === 'production' &&
      'serviceWorker' in navigator &&
      window.isSecureContext
    ) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          if (reg.waiting) setWaitingWorker(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const next = reg.installing;
            if (!next) return;
            next.addEventListener('statechange', () => {
              if (next.state === 'installed' && navigator.serviceWorker.controller) {
                setWaitingWorker(next);
              }
            });
          });
        })
        .catch(() => {
          // Graceful degradation when SW is blocked or unsupported
        });
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleApplyUpdate = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    setWaitingWorker(null);
    window.location.reload();
  };

  return (
    <>
      {isOffline && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 left-4 z-50 no-print px-3.5 py-2 rounded-xl bg-amber-950/95 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-2 shadow-card-elevated"
        >
          <WifiOff size={14} className="shrink-0" />
          <span>You are offline — changes will retry when reconnected.</span>
        </div>
      )}

      {waitingWorker && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 no-print px-3.5 py-2 rounded-xl bg-[#151822] border border-[#5e6ad2]/50 text-indigo-100 text-xs font-semibold flex items-center gap-3 shadow-card-elevated"
        >
          <span>Update available</span>
          <button
            type="button"
            onClick={handleApplyUpdate}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#5e6ad2] hover:bg-[#4e5ac0] text-white text-[11px] font-bold"
          >
            <RefreshCw size={12} /> Reload
          </button>
        </div>
      )}
    </>
  );
};
