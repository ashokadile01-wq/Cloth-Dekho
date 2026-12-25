import { useState, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  ORDER_STATUS_META,
  ORDER_STEPS,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatINR,
  getShippingReadinessMeta,
} from '../lib/format';
import type { OrderItem, OrderStatus, OrderStatusEvent, PaymentMethod, PaymentStatus } from '../types';
import { ProductMedia } from '../components/ProductMedia';

interface TrackedOrder {
  id: string;
  items: OrderItem[];
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  orderStatus: OrderStatus;
  statusHistory: OrderStatusEvent[];
  shippingCity: string;
  shippingState: string;
  isDemoPayment: boolean;
  createdAt: string;
  updatedAt: string;
}

interface TrackOrderViewProps {
  initialOrderId?: string | null;
  gatewayReturnNotice?: boolean;
}

export function TrackOrderView({
  initialOrderId = '',
  gatewayReturnNotice = false,
}: TrackOrderViewProps) {
  const [orderId, setOrderId] = useState(initialOrderId || '');
  const [verifier, setVerifier] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<TrackedOrder | null>(null);

  const handleTrack = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ order: TrackedOrder }>('/api/orders/track', {
        method: 'POST',
        body: JSON.stringify({ orderId: orderId.trim(), verifier: verifier.trim() }),
      });
      setResult(res.order);
    } catch (err: any) {
      setError(err?.message || 'Unable to find that order.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-slate-500">Order Lookup</p>
        <h1 className="font-display mt-1 text-3xl font-normal text-slate-900 sm:text-4xl">
          Track your order
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Enter your order ID (for example, KL-1001) along with the email address or mobile number
          used at checkout.
        </p>
      </div>

      {gatewayReturnNotice && initialOrderId && (
        <div className="mt-6 border border-[#1E3A5F]/25 bg-white px-4 py-3 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">
            Returned from payment gateway for order{' '}
            <span className="font-mono">{initialOrderId}</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Orders are marked paid only after our server verifies the transaction via the payment
            gateway callback or API. Enter your mobile number or email below to view the latest
            verified status.
          </p>
        </div>
      )}

      <form onSubmit={handleTrack} className="mt-8 border border-slate-200 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="track-id" className="block text-sm font-medium text-slate-800">
              Order ID
            </label>
            <input
              id="track-id"
              type="text"
              required
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              placeholder="KL-1001"
              className="mt-1.5 min-h-[44px] w-full border border-slate-300 px-3 font-mono text-sm uppercase focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="track-verifier" className="block text-sm font-medium text-slate-800">
              Email address or mobile number
            </label>
            <input
              id="track-verifier"
              type="text"
              required
              value={verifier}
              onChange={(e) => setVerifier(e.target.value)}
              placeholder="Email or mobile number"
              className="mt-1.5 min-h-[44px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="mt-5 inline-flex min-h-[44px] items-center gap-2 bg-[#1E3A5F] px-6 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
          <span>{loading ? 'Searching...' : 'Track Order'}</span>
        </button>
      </form>

      {error && (
        <div role="alert" className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {result && (
        <div className="mt-6 border border-slate-200 bg-white p-6">
          <div className="flex flex-col justify-between gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-mono text-xl font-semibold text-slate-900">{result.id}</h2>
              <p className="text-xs text-slate-500">
                Placed {formatDateTime(result.createdAt)} · Shipping to {result.shippingCity},{' '}
                {result.shippingState}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className={`text-sm font-semibold ${ORDER_STATUS_META[result.orderStatus].colorClass}`}>
                {ORDER_STATUS_META[result.orderStatus].label}
              </p>
              <p className="text-xs text-slate-600">
                {PAYMENT_METHOD_LABEL[result.paymentMethod]} ·{' '}
                <span className={PAYMENT_STATUS_META[result.paymentStatus].colorClass}>
                  {PAYMENT_STATUS_META[result.paymentStatus].label}
                </span>
              </p>
            </div>
          </div>

          {(() => {
            const shipMeta = getShippingReadinessMeta(
              result.paymentStatus,
              result.orderStatus,
              result.paymentMethod
            );
            return (
              <div className={`mt-4 border px-4 py-2.5 text-xs font-medium sm:text-sm ${shipMeta.className}`}>
                {shipMeta.message}
              </div>
            );
          })()}

          {result.orderStatus !== 'cancelled' && (
            <div className="mt-5 grid grid-cols-5 gap-2">
              {ORDER_STEPS.map((step, idx) => {
                const done = idx <= ORDER_STEPS.indexOf(result.orderStatus);
                return (
                  <div key={step}>
                    <div className={`h-1.5 w-full ${done ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                    <p
                      className={`mt-1.5 text-[11px] ${
                        done ? 'font-semibold text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {ORDER_STATUS_META[step].label.replace('Order ', '')}
                    </p>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-6 divide-y divide-slate-200 border-t border-slate-200">
            {result.items.map((item) => (
              <div key={`${item.productId}-${item.size}`} className="flex items-center gap-3 py-3">
                <div className="h-16 w-12 shrink-0 overflow-hidden bg-[#F1F3F5]">
                  <ProductMedia
                    image={item.image}
                    graphicKey={item.graphicKey}
                    alt={item.name}
                  />
                </div>
                <div className="flex-1 text-sm">
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    Size {item.size} × {item.quantity}
                  </p>
                </div>
                <span className="font-mono text-sm tabular-nums">
                  {formatINR(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 border-t border-slate-200 pt-4">
            <h3 className="font-sans text-xs font-semibold text-slate-500">Timeline</h3>
            <ol className="mt-2 space-y-2">
              {[...result.statusHistory].reverse().map((ev, idx) => (
                <li key={`${ev.timestamp}-${idx}`} className="flex flex-col justify-between gap-1 text-xs sm:flex-row">
                  <span className="text-slate-700">
                    <strong className="font-semibold text-slate-900">
                      {ORDER_STATUS_META[ev.status].label}
                    </strong>{' '}
                    — {ev.note}
                  </span>
                  <span className="shrink-0 font-mono text-slate-500">
                    {formatDateTime(ev.timestamp)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </section>
  );
}
