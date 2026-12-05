'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

const UNIT_PRICE = 100;
const VALID_COUPON = 'SAVE20';
const COUPON_DISCOUNT_RATE = 0.2;

function formatCurrency(amount: number): string {
  const normalized = Math.abs(amount) < 0.005 ? 0 : amount;
  const formatted = Math.abs(normalized).toFixed(2);
  return normalized < 0 ? `-$${formatted}` : `$${formatted}`;
}

function DemoStoreCheckout({ isFixed }: { isFixed: boolean }) {
  const router = useRouter();

  const [qtyInput, setQtyInput] = useState<string>('1');
  const [quantity, setQuantity] = useState<number>(1);
  const [qtyMessage, setQtyMessage] = useState<string | null>(null);

  const [couponInput, setCouponInput] = useState<string>('');
  const [appliedCoupons, setAppliedCoupons] = useState<number>(0);
  const [couponFeedback, setCouponFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const handleQtyChange = (rawValue: string) => {
    if (isFixed) {
      if (rawValue === '') {
        setQtyInput('');
        return;
      }
      const parsed = parseInt(rawValue, 10);
      if (Number.isNaN(parsed) || parsed < 1) {
        setQuantity(1);
        setQtyInput('1');
        setQtyMessage('Minimum quantity is 1. Quantity has been reset to 1.');
        return;
      }
      setQuantity(parsed);
      setQtyInput(String(parsed));
      setQtyMessage(null);
      return;
    }

    setQtyInput(rawValue);
    setQtyMessage(null);
    if (rawValue === '' || rawValue === '-') {
      setQuantity(0);
      return;
    }
    const parsed = parseInt(rawValue, 10);
    if (!Number.isNaN(parsed)) {
      setQuantity(parsed);
    }
  };

  const handleQtyBlur = () => {
    if (isFixed && (qtyInput === '' || Number.isNaN(parseInt(qtyInput, 10)) || parseInt(qtyInput, 10) < 1)) {
      setQuantity(1);
      setQtyInput('1');
      setQtyMessage('Minimum quantity is 1. Quantity has been reset to 1.');
    }
  };

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponFeedback({
        tone: 'error',
        text: 'Enter a promo code to apply (try SAVE20).',
      });
      return;
    }

    if (code !== VALID_COUPON) {
      setCouponFeedback({
        tone: 'error',
        text: `Promo code "${couponInput.trim()}" is not valid. Try SAVE20.`,
      });
      return;
    }

    if (isFixed && appliedCoupons >= 1) {
      setCouponFeedback({
        tone: 'info',
        text: 'SAVE20 has already been applied (limit 1 per order).',
      });
      return;
    }

    const nextCount = appliedCoupons + 1;
    setAppliedCoupons(nextCount);
    setCouponFeedback({
      tone: 'success',
      text: isFixed
        ? 'Promo code SAVE20 applied — 20% off your order.'
        : `Promo code SAVE20 applied (${nextCount * 20}% discount).`,
    });
  };

  const handlePay = () => {
    try {
      sessionStorage.setItem('paid', 'true');
    } catch {
      // Ignore storage errors silently
    }
    router.push(isFixed ? '/demo-store/success?fixed=true' : '/demo-store/success');
  };

  const subtotal = UNIT_PRICE * quantity;
  const discount = subtotal * COUPON_DISCOUNT_RATE * appliedCoupons;
  const total = subtotal - discount;
  const isCouponLimitReached = isFixed && appliedCoupons >= 1;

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
            href={isFixed ? '/demo-store' : '/demo-store?fixed=true'}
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
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-bold text-white">
              VS
            </div>
            <div>
              <p className="text-base font-semibold tracking-tight text-slate-900">
                Victim Store
              </p>
              <p className="text-xs text-slate-500">Audio &amp; Studio Essentials</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-700">
              Secure Checkout
            </span>
          </div>
        </div>
      </header>

      {/* Main Checkout Content */}
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Checkout
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review your cart items, apply a promo code, and complete your order.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          {/* Left Column: Product & Promo */}
          <div className="space-y-6 lg:col-span-7">
            {/* Cart Item Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                  Your Cart
                </h2>
                <span className="text-xs text-slate-500">1 item</span>
              </div>

              <div className="mt-5 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-4">
                  {/* Product Thumbnail */}
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700">
                    <svg
                      className="h-10 w-10"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                    </svg>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      Pro Wireless Headphones
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Matte Black · Active Noise Cancellation · USB-C
                    </p>
                    <p className="mt-2 text-sm text-slate-600">
                      Unit price:{' '}
                      <span
                        data-testid="unit-price"
                        className="font-semibold text-slate-900"
                      >
                        $100.00
                      </span>
                    </p>
                  </div>
                </div>

                {/* Quantity Control */}
                <div className="sm:text-right">
                  <label
                    htmlFor="qty-input"
                    className="block text-xs font-medium text-slate-600"
                  >
                    Quantity
                  </label>
                  <input
                    id="qty-input"
                    data-testid="qty-input"
                    type="number"
                    min={isFixed ? 1 : undefined}
                    step={1}
                    value={qtyInput}
                    onChange={(e) => handleQtyChange(e.target.value)}
                    onBlur={handleQtyBlur}
                    className="mt-1.5 w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 shadow-2xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                </div>
              </div>

              {qtyMessage && (
                <p
                  role="status"
                  className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
                >
                  {qtyMessage}
                </p>
              )}
            </section>

            {/* Promo Code Card */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Promo Code
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Have a discount code? Enter it below to apply 20% off your subtotal.
              </p>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  data-testid="coupon-input"
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  placeholder="Try SAVE20"
                  aria-label="Promo code"
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs transition focus:border-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                />
                <button
                  type="button"
                  data-testid="apply-coupon-btn"
                  onClick={handleApplyCoupon}
                  className={
                    isCouponLimitReached
                      ? 'cursor-default rounded-lg border border-slate-200 bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-500 transition'
                      : 'cursor-pointer rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-slate-800 active:bg-slate-950'
                  }
                >
                  {isCouponLimitReached ? 'Applied' : 'Apply'}
                </button>
              </div>

              {couponFeedback && (
                <p
                  role="status"
                  className={
                    couponFeedback.tone === 'success'
                      ? 'mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800'
                      : couponFeedback.tone === 'error'
                        ? 'mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700'
                        : 'mt-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-700'
                  }
                >
                  {couponFeedback.text}
                </p>
              )}
            </section>
          </div>

          {/* Right Column: Order Summary */}
          <aside className="lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="text-base font-semibold text-slate-900">
                Order Summary
              </h2>

              <dl className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between text-slate-600">
                  <dt>Subtotal</dt>
                  <dd
                    data-testid="subtotal-display"
                    className="font-medium text-slate-900 tabular-nums"
                  >
                    {formatCurrency(subtotal)}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-slate-600">
                  <dt className="flex items-center gap-2">
                    <span>Applied Coupons</span>
                    <span
                      data-testid="applied-coupons-count"
                      className="inline-flex min-w-5 items-center justify-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700 tabular-nums"
                    >
                      {appliedCoupons}
                    </span>
                  </dt>
                  <dd className="text-xs text-slate-500">
                    {appliedCoupons > 0 ? 'SAVE20 (20%)' : 'None'}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-slate-600">
                  <dt>Discount</dt>
                  <dd
                    data-testid="discount-display"
                    className="font-medium text-emerald-700 tabular-nums"
                  >
                    {formatCurrency(discount)}
                  </dd>
                </div>

                <div className="flex items-center justify-between text-slate-600">
                  <dt>Shipping</dt>
                  <dd className="font-medium text-slate-900">Free</dd>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <div className="flex items-center justify-between">
                    <dt className="text-base font-semibold text-slate-900">
                      Total
                    </dt>
                    <dd
                      data-testid="total-display"
                      className="text-xl font-bold text-slate-900 tabular-nums"
                    >
                      {formatCurrency(total)}
                    </dd>
                  </div>
                </div>
              </dl>

              <button
                type="button"
                data-testid="pay-btn"
                onClick={handlePay}
                className="mt-6 w-full cursor-pointer rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-500 active:bg-indigo-700"
              >
                Pay {formatCurrency(total)}
              </button>

              <p className="mt-3 text-center text-xs text-slate-500">
                Instant digital receipt · 30-day returns included
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function DemoStoreContent() {
  const searchParams = useSearchParams();
  const isFixed = searchParams.get('fixed') === 'true';
  return <DemoStoreCheckout key={isFixed ? 'fixed' : 'vulnerable'} isFixed={isFixed} />;
}

export default function DemoStorePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex-1 bg-slate-50 p-8 text-sm text-slate-500">
          Loading checkout...
        </div>
      }
    >
      <DemoStoreContent />
    </Suspense>
  );
}
