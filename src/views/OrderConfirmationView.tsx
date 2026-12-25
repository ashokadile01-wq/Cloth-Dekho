import { useState } from 'react';
import { CheckCircle2, Clock, Printer } from 'lucide-react';
import type { AppView, Order, PaymentSettings } from '../types';
import {
  ORDER_STATUS_META,
  ORDER_STEPS,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatINR,
  getShippingReadinessMeta,
} from '../lib/format';
import { ProductMedia } from '../components/ProductMedia';
import { ShippingLabelModal } from '../components/ShippingLabelModal';

interface OrderConfirmationViewProps {
  order: Order;
  paymentSettings?: PaymentSettings | null;
  onNavigate: (view: AppView) => void;
}

export function OrderConfirmationView({
  order,
  paymentSettings = null,
  onNavigate,
}: OrderConfirmationViewProps) {
  const [showLabel, setShowLabel] = useState(false);
  const oMeta = ORDER_STATUS_META[order.orderStatus];
  const pMeta = PAYMENT_STATUS_META[order.paymentStatus];
  const stepIndex = ORDER_STEPS.indexOf(order.orderStatus);
  const isPaid = order.paymentStatus === 'paid_demo';
  const isCod = order.paymentMethod === 'cod';
  const shipMeta = getShippingReadinessMeta(
    order.paymentStatus,
    order.orderStatus,
    order.paymentMethod
  );

  return (
    <section className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <div className="border border-slate-200 bg-white p-6 sm:p-10">
        <div className="flex flex-col items-start gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            {isPaid || isCod ? (
              <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-700" />
            ) : (
              <Clock className="mt-0.5 h-7 w-7 shrink-0 text-amber-700" />
            )}
            <div>
              <p className="text-xs font-medium text-slate-500">
                {order.isDemoPayment ? 'Demo Order · No real charge' : 'Order Receipt'}
              </p>
              <h1 className="font-display mt-0.5 text-3xl font-normal text-slate-900">
                Order {order.id} {isPaid || isCod ? 'confirmed' : 'received'}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Placed on {formatDateTime(order.createdAt)} · Current status:{' '}
                <span className={`font-semibold ${oMeta.colorClass}`}>{oMeta.label}</span>
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs text-slate-500">Total</p>
            <p className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
              {formatINR(order.total)}
            </p>
          </div>
        </div>

        {/* Shipping Readiness Banner */}
        <div className={`mt-6 border px-4 py-3 text-sm font-medium ${shipMeta.className}`}>
          {shipMeta.message}
        </div>

        {/* Status Tracker */}
        {order.orderStatus !== 'cancelled' && (
          <div className="mt-8">
            <h2 className="font-sans text-sm font-semibold text-slate-900">Order progress</h2>
            <div className="mt-4 grid grid-cols-5 gap-2">
              {ORDER_STEPS.map((step, idx) => {
                const done = idx <= stepIndex;
                return (
                  <div key={step}>
                    <div className={`h-1.5 w-full ${done ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`} />
                    <p
                      className={`mt-2 text-xs ${
                        done ? 'font-semibold text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {ORDER_STATUS_META[step].label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Details Grid */}
        <div className="mt-8 grid grid-cols-1 gap-6 border-y border-slate-200 py-6 sm:grid-cols-2">
          <div>
            <h3 className="font-sans text-xs font-semibold text-slate-500">Delivery address</h3>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {order.shippingAddress.recipientName}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {order.shippingAddress.line1}
              {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}
            </p>
            <p className="text-sm text-slate-600">
              {order.shippingAddress.city}, {order.shippingAddress.state} —{' '}
              {order.shippingAddress.pincode}
            </p>
            <p className="mt-1 text-xs text-slate-500">{order.shippingAddress.mobile}</p>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold text-slate-500">Payment details</h3>
            <p className="mt-2 text-sm font-medium text-slate-900">
              {PAYMENT_METHOD_LABEL[order.paymentMethod]}
            </p>
            <p className={`mt-1 text-sm font-semibold ${pMeta.colorClass}`}>{pMeta.label}</p>
            {order.paymentReference && order.paymentReference !== 'PAYMENT-OK' && (
              <p className="mt-1 font-mono text-xs text-slate-600">
                Reference: {order.paymentReference}
              </p>
            )}
            {order.paymentNote && (
              <p className="mt-1 text-xs text-slate-500">{order.paymentNote}</p>
            )}
          </div>
        </div>

        {/* Ordered Items */}
        <div className="mt-6 divide-y divide-slate-200">
          {order.items.map((item) => (
            <div key={`${item.productId}-${item.size}`} className="flex items-center gap-4 py-4">
              <div className="h-20 w-16 shrink-0 overflow-hidden bg-[#F1F3F5]">
                <ProductMedia
                  image={item.image}
                  graphicKey={item.graphicKey}
                  alt={item.name}
                />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Size {item.size} · Quantity {item.quantity} ·{' '}
                  <span className="font-mono">{formatINR(item.unitPrice)}</span> each
                </p>
              </div>
              <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                {formatINR(item.unitPrice * item.quantity)}
              </span>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal</span>
            <span className="font-mono tabular-nums">{formatINR(order.subtotal)}</span>
          </div>
          <div className="flex justify-between text-slate-600">
            <span>Shipping</span>
            <span className="font-mono tabular-nums">
              {order.shippingFee === 0 ? 'Free' : formatINR(order.shippingFee)}
            </span>
          </div>
          <div className="flex justify-between pt-2 text-base font-semibold text-slate-900">
            <span>Total</span>
            <span className="font-mono tabular-nums">{formatINR(order.total)}</span>
          </div>
        </div>

        {/* Status Timeline */}
        <div className="mt-8 border-t border-slate-200 pt-6">
          <h3 className="font-sans text-sm font-semibold text-slate-900">Status history</h3>
          <ol className="mt-3 space-y-3">
            {[...order.statusHistory].reverse().map((ev, i) => (
              <li key={`${ev.timestamp}-${i}`} className="flex flex-col justify-between gap-1 text-xs sm:flex-row">
                <div>
                  <span className="font-semibold text-slate-900">
                    {ORDER_STATUS_META[ev.status].label}
                  </span>
                  <span className="text-slate-600"> — {ev.note}</span>
                </div>
                <span className="shrink-0 font-mono text-slate-500">
                  {formatDateTime(ev.timestamp)}
                </span>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="min-h-[44px] bg-[#1E3A5F] px-6 text-sm font-semibold text-white hover:bg-[#162C49]"
          >
            Continue Shopping
          </button>
          <button
            type="button"
            onClick={() => setShowLabel(true)}
            className="inline-flex min-h-[44px] items-center gap-2 border border-slate-900 bg-white px-5 text-sm font-medium text-slate-900 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print Address Label</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="min-h-[44px] border border-slate-300 px-6 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Track Order
          </button>
        </div>
      </div>

      <ShippingLabelModal
        order={showLabel ? order : null}
        paymentSettings={paymentSettings}
        onClose={() => setShowLabel(false)}
      />
    </section>
  );
}
