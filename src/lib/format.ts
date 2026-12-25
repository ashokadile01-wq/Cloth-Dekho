import type { OrderStatus, PaymentMethod, PaymentStatus } from '../types';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; colorClass: string }> = {
  placed: { label: 'Order Placed', colorClass: 'text-slate-700' },
  confirmed: { label: 'Confirmed', colorClass: 'text-[#1E3A5F]' },
  packed: { label: 'Packed', colorClass: 'text-[#1E3A5F]' },
  shipped: { label: 'Shipped', colorClass: 'text-amber-800' },
  delivered: { label: 'Delivered', colorClass: 'text-emerald-800' },
  cancelled: { label: 'Cancelled', colorClass: 'text-red-800' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; colorClass: string }> = {
  pending: { label: 'Pending', colorClass: 'text-amber-800' },
  paid_demo: { label: 'Paid · OK', colorClass: 'text-emerald-800' },
  awaiting_verification: { label: 'Awaiting Confirmation', colorClass: 'text-amber-800' },
  failed: { label: 'Failed', colorClass: 'text-red-800' },
  refunded: { label: 'Refunded', colorClass: 'text-slate-700' },
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  phonepe: 'PhonePe (UPI)',
  gpay: 'Google Pay (UPI)',
  paytm: 'Paytm (UPI)',
  upi_qr: 'Merchant QR Code (UPI)',
  cod: 'Cash on Delivery (COD)',
  card: 'Debit / Credit Card',
  netbanking: 'Net Banking / Wallets',
};

export function getShippingReadinessMeta(
  paymentStatus: PaymentStatus,
  orderStatus: OrderStatus,
  paymentMethod?: PaymentMethod
): { isReady: boolean; shortLabel: string; message: string; className: string } {
  if (orderStatus === 'cancelled') {
    return {
      isReady: false,
      shortLabel: 'Cancelled',
      message: 'This order was cancelled and will not be shipped.',
      className: 'border-slate-200 bg-slate-50 text-slate-700',
    };
  }
  if (orderStatus === 'delivered') {
    return {
      isReady: true,
      shortLabel: 'Delivered',
      message: 'Payment confirmed — this order has been delivered.',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    };
  }
  if (orderStatus === 'shipped') {
    return {
      isReady: true,
      shortLabel: 'Shipped',
      message: 'Payment confirmed — this order has been dispatched.',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    };
  }
  if (paymentStatus === 'paid_demo') {
    return {
      isReady: true,
      shortLabel: 'Ready to Ship',
      message: 'Payment OK — order is ready to ship.',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    };
  }
  if (paymentStatus === 'refunded') {
    return {
      isReady: false,
      shortLabel: 'Refunded',
      message: 'Payment refunded — hold shipment.',
      className: 'border-slate-200 bg-slate-50 text-slate-700',
    };
  }
  if (paymentStatus === 'failed') {
    return {
      isReady: false,
      shortLabel: 'Unpaid',
      message: 'Unpaid — payment failed. Do not ship until payment is confirmed.',
      className: 'border-red-200 bg-red-50 text-red-900',
    };
  }
  if (paymentMethod === 'cod') {
    return {
      isReady: true,
      shortLabel: 'COD · Ready to Ship',
      message: 'Cash on Delivery confirmed — collect payment at delivery.',
      className: 'border-emerald-200 bg-emerald-50 text-emerald-900',
    };
  }
  return {
    isReady: false,
    shortLabel: 'Unpaid',
    message: 'Unpaid — awaiting payment confirmation before shipping.',
    className: 'border-amber-200 bg-amber-50 text-amber-900',
  };
}

export const ORDER_STEPS: OrderStatus[] = [
  'placed',
  'confirmed',
  'packed',
  'shipped',
  'delivered',
];

export function buildUpiPaymentUri(params: {
  upiId: string;
  merchantName: string;
  amount: number;
  orderId?: string;
  app?: 'upi' | 'phonepe' | 'gpay' | 'paytm';
  preferAndroidIntent?: boolean;
}): string {
  const pairs: [string, string][] = [
    ['pa', params.upiId.trim()],
    ['pn', params.merchantName.trim().slice(0, 60)],
    ['cu', 'INR'],
  ];
  if (params.amount > 0) {
    pairs.push(['am', params.amount.toFixed(2)]);
  }
  if (params.orderId) {
    pairs.push(['tr', params.orderId]);
    pairs.push(['tn', `Order ${params.orderId}`]);
  }
  const query = pairs
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');

  const isAndroid =
    typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');

  if (
    params.preferAndroidIntent &&
    isAndroid &&
    (params.app === 'phonepe' || params.app === 'gpay' || params.app === 'paytm')
  ) {
    const pkg =
      params.app === 'phonepe'
        ? 'com.phonepe.app'
        : params.app === 'gpay'
        ? 'com.google.android.apps.nbu.paisa.user'
        : 'net.one97.paytm';
    const fallbackUrl = encodeURIComponent(`https://play.google.com/store/apps/details?id=${pkg}`);
    return `intent://pay?${query}#Intent;scheme=upi;package=${pkg};S.browser_fallback_url=${fallbackUrl};end`;
  }

  const scheme =
    params.app === 'phonepe'
      ? 'phonepe://pay'
      : params.app === 'gpay'
      ? 'tez://upi/pay'
      : params.app === 'paytm'
      ? 'paytmmp://pay'
      : 'upi://pay';
  return `${scheme}?${query}`;
}

