'use client';

import { Suspense, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

function subscribeToStorage(callback: () => void) {
  window.addEventListener('storage', callback);
  return () => window.removeEventListener('storage', callback);
}

function getPaidSnapshot(): boolean {
  try {
    return sessionStorage.getItem('paid') === 'true';
  } catch {
    return false;
  }
}

function getServerPaidSnapshot(): null {
  return null;
}

function SuccessContent() {
  const searchParams = useSearchParams();
  const isFixed = searchParams.get('fixed') === 'true';

  const isPaid = useSyncExternalStore(
    subscribeToStorage,
    getPaidSnapshot,
    getServerPaidSnapshot,
  );

  const showConfirmed = !isFixed || isPaid === true;
  const showAccessDenied = isFixed && isPaid === false;
  const isVerifying = isFixed && isPaid === null;

  return (
    <div className="min-h-screen flex-1 bg-slate-50 text-slate-900">
      {/* Subtle Mode Status Banner */}
      <div
        className={
          isFixed
            ? 'border-b border-emerald-200 bg-emerald-50/90 text-emerald-900'
            : 'border-b border-amber-200 bg-amber-50/90 text-amber-900'
        }
      >
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs sm:px-6">
          <div className="flex items-center gap-2 font-medium">
            <span
              className={
                isFixed
                  ? 'inline-block h-2 w-2 rounded-full bg-emerald-500'
                  : 'inline-block h-2 w-2 rounded-full bg-amber-500'
              }
            />
            <span>
              {isFixed
                ? 'Store Mode: Patched (?fixed=true)'
                : 'Store Mode: Vulnerable v1.0'}
            </span>
          </div>
          <Link
            href={isFixed ? '/demo-store/success' : '/demo-store/success?fixed=true'}
            className={
              isFixed
                ? 'font-medium text-emerald-800 underline decoration-emerald-400 underline-offset-2 hover:text-emerald-950'
                : 'font-medium text-amber-800 underline decoration-amber-400 underline-offset-2 hover:text-amber-950'
            }
          >
            {isFixed ? 'Switch to Vulnerable v1.0' : 'Switch to Patched (?fixed=true)'}
          </Link>
        </div>
      </div>

      {/* Store Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href={isFixed ? '/demo-store?fixed=true' : '/demo-store'} className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
              VS
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-slate-900">
                Victim Store
              </p>
              <p className="text-xs text-slate-500">Order Status</p>
            </div>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-4 py-14 sm:px-6">
        {isVerifying && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <p className="text-sm font-medium text-slate-600">
              Verifying payment confirmation...
            </p>
          </div>
        )}

        {showConfirmed && (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
              <svg
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </div>

            <h1
              data-testid="order-confirmed"
              className="mt-5 text-2xl font-bold tracking-tight text-slate-900"
            >
              Order Confirmed!
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Thank you for your purchase at Victim Store. Your Pro Wireless Headphones are being prepared for dispatch.
            </p>

            <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left text-xs text-slate-600">
              <div className="flex items-center justify-between py-1">
                <span>Item</span>
                <span className="font-medium text-slate-900">Pro Wireless Headphones</span>
              </div>
              <div className="flex items-center justify-between py-1">
                <span>Fulfillment</span>
                <span className="font-medium text-slate-900">Express Shipping (Free)</span>
              </div>
            </div>

            <Link
              href={isFixed ? '/demo-store?fixed=true' : '/demo-store'}
              className="mt-7 inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Back to Store
            </Link>
          </div>
        )}

        {showAccessDenied && (
          <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-rose-100 text-rose-600">
              <svg
                className="h-7 w-7"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 8v4" />
                <path d="M12 16h.01" />
              </svg>
            </div>

            <h1 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
              Access Denied — Payment Required
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              We could not verify a completed payment for this session. Please complete checkout before accessing the order confirmation page.
            </p>

            <Link
              href="/demo-store?fixed=true"
              className="mt-7 inline-flex items-center justify-center rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500"
            >
              Return to Checkout
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}

export default function DemoStoreSuccessPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex-1 bg-slate-50 p-8 text-sm text-slate-500">
          Loading order status...
        </div>
      }
    >
      <SuccessContent />
    </Suspense>
  );
}
