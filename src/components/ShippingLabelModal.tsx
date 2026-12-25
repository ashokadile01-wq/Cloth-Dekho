import { Printer, X } from 'lucide-react';
import type { Order, PaymentSettings } from '../types';
import {
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  formatDate,
  formatINR,
  getShippingReadinessMeta,
} from '../lib/format';

interface ShippingLabelModalProps {
  order: Order | null;
  paymentSettings: PaymentSettings | null;
  onClose: () => void;
}

/** Deterministic Code-style visual parcel barcode derived from the Order ID */
function OrderBarcode({ value }: { value: string }) {
  const bars: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    bars.push(((code >> 0) & 1) ? 3 : 1);
    bars.push(1);
    bars.push(((code >> 1) & 1) ? 2 : 1);
    bars.push(1);
    bars.push(((code >> 2) & 1) ? 3 : 2);
    bars.push(1);
  }
  const totalWidth = bars.reduce((s, w) => s + w, 0) + 12;
  let x = 6;

  return (
    <svg
      viewBox={`0 0 ${totalWidth} 38`}
      className="h-10 w-full max-w-[220px]"
      role="img"
      aria-label={`Barcode for order ${value}`}
    >
      <rect width={totalWidth} height="38" fill="#FFFFFF" />
      {bars.map((width, idx) => {
        const currentX = x;
        x += width;
        if (idx % 2 === 1) return null;
        return <rect key={idx} x={currentX} y="2" width={width} height="34" fill="#111827" />;
      })}
    </svg>
  );
}

export function ShippingLabelModal({
  order,
  paymentSettings,
  onClose,
}: ShippingLabelModalProps) {
  if (!order) return null;

  const isPaymentOk = order.paymentStatus === 'paid_demo';
  const isCod = order.paymentMethod === 'cod' && !isPaymentOk;
  const shipMeta = getShippingReadinessMeta(
    order.paymentStatus,
    order.orderStatus,
    order.paymentMethod
  );
  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const storeName = paymentSettings?.merchantName || 'Cloth dekho';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
      aria-label={`Printable shipping address label for order ${order.id}`}
    >
      <div className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto border border-slate-200 bg-white shadow-xl print:max-h-none print:max-w-none print:border-0 print:shadow-none">
        {/* Modal Actions (hidden when printing) */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 print:hidden">
          <div>
            <h2 className="font-sans text-sm font-semibold text-slate-900">
              Shipping Address Label
            </h2>
            <p className="text-xs text-slate-500">Order {order.id} · Print-ready A6 / 4×6 format</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[38px] items-center gap-1.5 bg-[#1E3A5F] px-4 text-xs font-semibold text-white hover:bg-[#162C49]"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print Label</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close shipping label preview"
              className="flex h-9 w-9 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Label Content */}
        <div className="p-5 print:p-0">
          <div
            id="shipping-label-print-area"
            className="mx-auto w-full max-w-[420px] border-2 border-slate-900 bg-white text-slate-900"
          >
            {/* Top Brand & Order Bar */}
            <div className="flex items-center justify-between border-b-2 border-slate-900 px-4 py-3">
              <div>
                <p className="font-display text-lg font-semibold leading-tight text-slate-900">
                  Cloth dekho
                </p>
                <p className="text-[11px] font-medium text-slate-600">Standard Parcel Dispatch</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-sm font-bold text-slate-900">{order.id}</p>
                <p className="text-[11px] text-slate-600">{formatDate(order.createdAt)}</p>
              </div>
            </div>

            {/* Deliver To Block */}
            <div className="border-b-2 border-slate-900 px-4 py-4">
              <p className="text-[11px] font-bold tracking-wider text-slate-600">
                DELIVER TO ({order.shippingAddress.label.toUpperCase()})
              </p>
              <p className="mt-1.5 text-lg font-bold leading-snug text-slate-900">
                {order.shippingAddress.recipientName}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-slate-900">
                {order.shippingAddress.line1}
                {order.shippingAddress.line2 ? (
                  <>
                    <br />
                    {order.shippingAddress.line2}
                  </>
                ) : null}
                <br />
                {order.shippingAddress.city}, {order.shippingAddress.state}
              </p>
              <div className="mt-2.5 flex items-baseline justify-between gap-2">
                <p className="font-mono text-xl font-bold tracking-wider text-slate-900">
                  PIN: {order.shippingAddress.pincode}
                </p>
                <p className="font-mono text-xs font-semibold text-slate-900">
                  PH: {order.shippingAddress.mobile}
                </p>
              </div>
            </div>

            {/* Barcode & Payment Summary */}
            <div className="grid grid-cols-2 border-b-2 border-slate-900">
              <div className="flex flex-col items-center justify-center border-r border-slate-900 px-3 py-3">
                <OrderBarcode value={order.id} />
                <p className="mt-1 font-mono text-[10px] font-semibold tracking-widest text-slate-900">
                  {order.id}
                </p>
              </div>
              <div className="flex flex-col justify-center px-3 py-3 text-xs">
                <p className="text-[10px] font-bold tracking-wider text-slate-600">PAYMENT</p>
                {isPaymentOk ? (
                  <div className="mt-1 flex items-center gap-2">
                    <span className="border-2 border-slate-900 bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold tracking-wider text-white">
                      OK
                    </span>
                    <span className="text-sm font-bold text-slate-900">PAID</span>
                  </div>
                ) : isCod ? (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="border-2 border-slate-900 bg-white px-1.5 py-0.5 font-mono text-xs font-bold tracking-wider text-slate-900">
                      COD
                    </span>
                    <span className="font-mono text-xs font-bold text-slate-900 tabular-nums">
                      COLLECT {formatINR(order.total)}
                    </span>
                  </div>
                ) : (
                  <p className="mt-0.5 text-sm font-bold text-slate-900">
                    {order.paymentStatus === 'pending' ||
                    order.paymentStatus === 'awaiting_verification'
                      ? 'UNPAID'
                      : PAYMENT_STATUS_META[order.paymentStatus].label.toUpperCase()}
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-700">
                  {PAYMENT_METHOD_LABEL[order.paymentMethod]}
                </p>
                <p className="mt-1 font-mono text-xs font-bold text-slate-900 tabular-nums">
                  Total: {formatINR(order.total)} ({totalQty} item{totalQty === 1 ? '' : 's'})
                </p>
              </div>
            </div>

            {/* Dispatch Readiness Strip */}
            <div
              className={`border-b-2 border-slate-900 px-4 py-2 text-center text-xs font-bold uppercase tracking-wider ${
                shipMeta.isReady ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'
              }`}
            >
              {shipMeta.message}
            </div>

            {/* Items Packed */}
            <div className="border-b border-slate-300 px-4 py-3 text-[11px]">
              <p className="font-bold tracking-wider text-slate-600">CONTENTS</p>
              <ul className="mt-1.5 space-y-1 text-slate-900">
                {order.items.map((item) => (
                  <li key={`${item.productId}-${item.size}`} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.name} · Size {item.size}
                    </span>
                    <span className="shrink-0 font-mono font-semibold">×{item.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Return / Ship From Address */}
            <div className="px-4 py-2.5 text-[10px] leading-relaxed text-slate-700">
              <p>
                <strong className="font-bold text-slate-900">FROM / RETURN ADDRESS:</strong>{' '}
                {storeName}, 12 Indiranagar 100 Feet Road, Bengaluru 560038
              </p>
              {order.paymentReference && order.paymentReference !== 'PAYMENT-OK' && (
                <p className="mt-0.5 font-mono">Payment Ref: {order.paymentReference}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
