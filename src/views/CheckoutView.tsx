import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Lock,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { buildUpiPaymentUri, formatINR } from '../lib/format';
import type {
  CartItem,
  DeliveryAddress,
  Order,
  PaymentMethod,
  PaymentSettings,
  Product,
  UserProfile,
} from '../types';
import { ProductMedia } from '../components/ProductMedia';
import { StoreQrCode } from '../components/StoreQrCode';

interface CheckoutViewProps {
  items: CartItem[];
  isBuyNow: boolean;
  products: Product[];
  user: UserProfile | null;
  paymentSettings: PaymentSettings | null;
  onBack: () => void;
  onOrderComplete: (order: Order, clearCart: boolean) => void;
  onUserUpdated: (user: UserProfile) => void;
}

type PaymentGroup = 'upi' | 'cod' | 'card' | 'netbanking';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: any) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset.razorpayCheckout = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function groupForMethod(method: PaymentMethod): PaymentGroup {
  if (method === 'cod') return 'cod';
  if (method === 'card') return 'card';
  if (method === 'netbanking') return 'netbanking';
  return 'upi';
}

function BrandMonogram({
  label,
  bgClass,
}: {
  label: string;
  bgClass: string;
}) {
  return (
    <span
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm text-xs font-bold text-white ${bgClass}`}
      aria-hidden="true"
    >
      {label}
    </span>
  );
}

export function CheckoutView({
  items,
  isBuyNow,
  products,
  user,
  paymentSettings,
  onBack,
  onOrderComplete,
  onUserUpdated,
}: CheckoutViewProps) {
  const enriched = items
    .map((ci) => {
      const product = products.find((p) => p.id === ci.productId);
      if (!product) return null;
      return { item: ci, product };
    })
    .filter(Boolean) as { item: CartItem; product: Product }[];

  const subtotal = enriched.reduce(
    (sum, entry) => sum + entry.product.price * entry.item.quantity,
    0
  );
  const mrpTotal = enriched.reduce((sum, entry) => {
    const unitMrp =
      entry.product.compareAtPrice && entry.product.compareAtPrice > entry.product.price
        ? entry.product.compareAtPrice
        : entry.product.price;
    return sum + unitMrp * entry.item.quantity;
  }, 0);
  const totalDiscount = Math.max(0, mrpTotal - subtotal);

  const threshold = paymentSettings?.freeShippingThreshold ?? 2999;
  const flatFee = paymentSettings?.flatShippingFee ?? 149;
  const shippingFee = subtotal === 0 || subtotal >= threshold ? 0 : flatFee;
  const total = subtotal + shippingFee;

  const phonePeEnabled = paymentSettings?.phonePeEnabled !== false;
  const gpayEnabled = paymentSettings?.gpayEnabled !== false;
  const paytmEnabled = paymentSettings?.paytmEnabled !== false;
  const upiQrEnabled = paymentSettings?.upiQrEnabled !== false;
  const anyUpiEnabled = phonePeEnabled || gpayEnabled || paytmEnabled || upiQrEnabled;
  const codEnabled = paymentSettings?.codEnabled !== false;
  const codMaxAmount =
    typeof paymentSettings?.codMaxAmount === 'number' && paymentSettings.codMaxAmount >= 0
      ? paymentSettings.codMaxAmount
      : 10000;
  const codEligible = codEnabled && (codMaxAmount === 0 || total <= codMaxAmount);
  const cardEnabled = paymentSettings?.cardEnabled !== false;
  const netbankingEnabled = paymentSettings?.netbankingEnabled !== false;

  const defaultAddr = user?.addresses.find((a) => a.isDefault) || user?.addresses[0];
  const [selectedAddressId, setSelectedAddressId] = useState<string>(defaultAddr?.id || 'new');
  const [saveNewAddress, setSaveNewAddress] = useState(true);
  const [newAddr, setNewAddr] = useState({
    label: 'Home',
    recipientName: user?.name || '',
    mobile: user?.mobile || '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
  });

  const defaultMethod: PaymentMethod = phonePeEnabled
    ? 'phonepe'
    : gpayEnabled
    ? 'gpay'
    : paytmEnabled
    ? 'paytm'
    : upiQrEnabled
    ? 'upi_qr'
    : codEligible
    ? 'cod'
    : cardEnabled
    ? 'card'
    : 'netbanking';

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(defaultMethod);
  const [expandedGroup, setExpandedGroup] = useState<PaymentGroup>(groupForMethod(defaultMethod));
  const [step, setStep] = useState<'review' | 'pay'>('review');
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [guestOrderToken, setGuestOrderToken] = useState<string | null>(null);
  const [qrMode, setQrMode] = useState<'dynamic' | 'uploaded'>('dynamic');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [redirectedApp, setRedirectedApp] = useState<'phonepe' | 'gpay' | 'paytm' | null>(null);
  const [gatewayMessage, setGatewayMessage] = useState('');
  const [gatewayHostedUrl, setGatewayHostedUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (step !== 'pay' || !activeOrder) return;
    if (activeOrder.paymentStatus === 'paid_demo' || activeOrder.paymentStatus === 'failed') {
      return;
    }

    let cancelled = false;
    let completed = false;
    const pollOrder = async () => {
      if (completed) return;
      try {
        const res = await apiFetch<{ order: Order }>(`/api/orders/${activeOrder.id}`, {
          headers: guestOrderToken ? { 'X-Order-Token': guestOrderToken } : undefined,
        });
        if (!cancelled && res.order) {
          setActiveOrder(res.order);
          if (res.order.paymentStatus === 'paid_demo' && !completed) {
            completed = true;
            onOrderComplete(res.order, !isBuyNow);
          }
        }
      } catch {
        // Ignore transient poll errors while waiting for payment
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void pollOrder();
      }
    };

    const timer = setInterval(pollOrder, 2500);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [step, activeOrder?.id, activeOrder?.paymentStatus, guestOrderToken, isBuyNow, onOrderComplete]);

  if (enriched.length === 0) {
    return (
      <section className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="font-display text-3xl text-slate-900">Nothing to check out</h1>
        <p className="mt-2 text-sm text-slate-600">Select a clothing item and size first.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-6 min-h-[44px] bg-[#1E3A5F] px-6 text-sm font-medium text-white hover:bg-[#162C49]"
        >
          Return to Catalogue
        </button>
      </section>
    );
  }

  const chosenSavedAddress =
    selectedAddressId !== 'new'
      ? user?.addresses.find((a) => a.id === selectedAddressId)
      : undefined;

  const merchantName = paymentSettings?.merchantName || 'Cloth dekho';
  const merchantUpi = paymentSettings?.upiId || 'yourmerchant@upi';

  const selectGroup = (group: PaymentGroup) => {
    setExpandedGroup(group);
    if (group === 'cod' && codEligible) {
      setPaymentMethod('cod');
    } else if (group === 'card' && cardEnabled) {
      setPaymentMethod('card');
    } else if (group === 'netbanking' && netbankingEnabled) {
      setPaymentMethod('netbanking');
    } else if (group === 'upi' && anyUpiEnabled) {
      if (!['phonepe', 'gpay', 'paytm', 'upi_qr'].includes(paymentMethod)) {
        setPaymentMethod(
          phonePeEnabled ? 'phonepe' : gpayEnabled ? 'gpay' : paytmEnabled ? 'paytm' : 'upi_qr'
        );
      }
    }
  };

  const copyUpi = async () => {
    try {
      await navigator.clipboard.writeText(merchantUpi);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 1800);
    } catch {
      setCopiedUpi(false);
    }
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (paymentMethod === 'cod' && !codEligible) {
      setError(
        codEnabled
          ? `Cash on Delivery is available up to ${formatINR(codMaxAmount)}. Please select UPI, Card, or Net Banking.`
          : 'Cash on Delivery is currently unavailable.'
      );
      return;
    }

    let shippingAddress: DeliveryAddress;
    if (chosenSavedAddress) {
      shippingAddress = chosenSavedAddress;
    } else {
      if (
        !newAddr.recipientName.trim() ||
        !newAddr.mobile.trim() ||
        !newAddr.line1.trim() ||
        !newAddr.city.trim() ||
        !newAddr.state.trim() ||
        !/^\d{5,8}$/.test(newAddr.pincode.trim())
      ) {
        setError('Please complete all required delivery address fields (with a valid pincode).');
        return;
      }
      shippingAddress = {
        id: 'new',
        label: newAddr.label.trim() || 'Home',
        recipientName: newAddr.recipientName.trim(),
        mobile: newAddr.mobile.trim(),
        line1: newAddr.line1.trim(),
        line2: newAddr.line2.trim() || undefined,
        city: newAddr.city.trim(),
        state: newAddr.state.trim(),
        pincode: newAddr.pincode.trim(),
        isDefault: user ? user.addresses.length === 0 : false,
      };
    }

    setBusy(true);
    try {
      if (user && !chosenSavedAddress && saveNewAddress) {
        const addrRes = await apiFetch<{ addresses: DeliveryAddress[] }>('/api/account/addresses', {
          method: 'POST',
          body: JSON.stringify(shippingAddress),
        });
        onUserUpdated({ ...user, addresses: addrRes.addresses });
      }

      const orderRes = await apiFetch<{ order: Order; guestToken?: string }>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: items.map((i) => ({
            productId: i.productId,
            size: i.size,
            quantity: i.quantity,
          })),
          shippingAddress,
          paymentMethod,
        }),
      });

      if (paymentMethod === 'cod') {
        onOrderComplete(orderRes.order, !isBuyNow);
        return;
      }

      setActiveOrder(orderRes.order);
      setGuestOrderToken(orderRes.guestToken || null);
      setQrMode(paymentMethod === 'upi_qr' && paymentSettings?.qrCodeUrl ? 'uploaded' : 'dynamic');
      setStep('pay');

      await startGatewayPayment(orderRes.order, paymentMethod, orderRes.guestToken || null);
    } catch (err: any) {
      setError(err?.message || 'Could not place order. Please review your details.');
    } finally {
      setBusy(false);
    }
  };

  const startGatewayPayment = async (
    order: Order,
    method: PaymentMethod,
    token: string | null
  ) => {
    setError('');
    setGatewayMessage('');
    setGatewayHostedUrl('');
    const headers = token ? { 'X-Order-Token': token } : undefined;

    const sessionRes = await apiFetch<{
      mode: 'razorpay' | 'phonepe_pg' | 'upi_fallback' | 'already_paid' | 'cod';
      order?: Order;
      keyId?: string;
      razorpayOrderId?: string;
      amountPaise?: number;
      currency?: string;
      merchantName?: string;
      preferredApp?: PaymentMethod;
      customerName?: string;
      customerMobile?: string;
      customerEmail?: string;
      redirectUrl?: string;
      message?: string;
    }>('/api/payments/create-session', {
      method: 'POST',
      headers,
      body: JSON.stringify({ orderId: order.id, method }),
    });

    if ((sessionRes.mode === 'already_paid' || sessionRes.mode === 'cod') && sessionRes.order) {
      onOrderComplete(sessionRes.order, !isBuyNow);
      return;
    }

    if (sessionRes.mode === 'phonepe_pg' && sessionRes.redirectUrl) {
      setGatewayHostedUrl(sessionRes.redirectUrl);
      setRedirectedApp('phonepe');
      setGatewayMessage('Opening PhonePe Payment Gateway...');
      try {
        if (window.top) {
          window.top.location.assign(sessionRes.redirectUrl);
        } else {
          window.location.assign(sessionRes.redirectUrl);
        }
      } catch {
        // Fallback link below lets the customer continue to the gateway directly
      }
      return;
    }

    if (sessionRes.mode === 'razorpay' && sessionRes.keyId && sessionRes.razorpayOrderId) {
      const loaded = await loadRazorpayScript();
      if (!loaded || !window.Razorpay) {
        setError('Unable to load the payment gateway window. Please retry or use UPI fallback.');
        return;
      }

      const preferredBlockKey =
        method === 'card' ? 'card' : method === 'netbanking' ? 'netbanking' : 'upi';
      const preferredBlockTitle =
        method === 'card'
          ? 'Pay by Debit / Credit Card'
          : method === 'netbanking'
          ? 'Pay by Net Banking / Wallet'
          : method === 'gpay'
          ? 'Pay via Google Pay / UPI'
          : method === 'paytm'
          ? 'Pay via Paytm / UPI'
          : 'Pay via PhonePe / UPI';

      const instruments =
        method === 'card'
          ? [{ method: 'card' }]
          : method === 'netbanking'
          ? [{ method: 'netbanking' }, { method: 'wallet' }]
          : [{ method: 'upi' }];

      const rzp = new window.Razorpay({
        key: sessionRes.keyId,
        amount: sessionRes.amountPaise,
        currency: sessionRes.currency || 'INR',
        name: sessionRes.merchantName || merchantName,
        description: `Order ${order.id}`,
        order_id: sessionRes.razorpayOrderId,
        prefill: {
          name: sessionRes.customerName || order.shippingAddress.recipientName,
          contact: sessionRes.customerMobile || order.shippingAddress.mobile,
          email: sessionRes.customerEmail || undefined,
        },
        config: {
          display: {
            blocks: {
              [preferredBlockKey]: {
                name: preferredBlockTitle,
                instruments,
              },
            },
            sequence: [`block.${preferredBlockKey}`],
            preferences: { show_default_blocks: true },
          },
        },
        handler: async (response: any) => {
          setBusy(true);
          try {
            const verifyRes = await apiFetch<{ verified: boolean; order: Order }>(
              '/api/payments/verify',
              {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  orderId: order.id,
                  razorpay_order_id: response?.razorpay_order_id,
                  razorpay_payment_id: response?.razorpay_payment_id,
                  razorpay_signature: response?.razorpay_signature,
                }),
              }
            );
            setActiveOrder(verifyRes.order);
            if (verifyRes.verified) {
              onOrderComplete(verifyRes.order, !isBuyNow);
            }
          } catch (err: any) {
            setError(
              err?.message || 'Payment verification is pending. Please wait or check order status.'
            );
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            try {
              const cancelRes = await apiFetch<{ order: Order }>('/api/payments/verify', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  orderId: order.id,
                  action: 'cancel',
                  reason: 'Payment window was closed before completion. You can retry anytime.',
                }),
              });
              setActiveOrder(cancelRes.order);
            } catch {
              // ignore
            }
          },
        },
        theme: { color: '#1E3A5F' },
      });

      rzp.on('payment.failed', async (resp: any) => {
        try {
          const failRes = await apiFetch<{ order: Order }>('/api/payments/verify', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              orderId: order.id,
              action: 'cancel',
              reason:
                resp?.error?.description || 'Payment failed at the gateway. Please retry payment.',
            }),
          });
          setActiveOrder(failRes.order);
        } catch {
          // ignore
        }
      });

      rzp.open();
      return;
    }

    // Approved UPI fallback mode (when live gateway secrets are not yet configured)
    if (sessionRes.message) {
      setGatewayMessage(sessionRes.message);
    }
    if (method === 'phonepe' || method === 'gpay' || method === 'paytm') {
      setRedirectedApp(method);
      const redirectUri = buildUpiPaymentUri({
        upiId: merchantUpi,
        merchantName,
        amount: order.total,
        orderId: order.id,
        app: method,
        preferAndroidIntent: true,
      });
      try {
        const anchor = document.createElement('a');
        anchor.href = redirectUri;
        anchor.target = '_top';
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      } catch {
        // Fallback button / QR code remains visible right below
      }
    } else {
      setRedirectedApp(null);
    }
  };

  const handleRetryPayment = async (methodOverride?: PaymentMethod) => {
    if (!activeOrder) return;
    const nextMethod = methodOverride || activeOrder.paymentMethod;
    setBusy(true);
    setError('');
    try {
      setPaymentMethod(nextMethod);
      setActiveOrder({ ...activeOrder, paymentStatus: 'pending', paymentMethod: nextMethod });
      await startGatewayPayment(activeOrder, nextMethod, guestOrderToken);
    } catch (err: any) {
      setError(err?.message || 'Could not restart payment. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPayment = async () => {
    if (!activeOrder) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ order: Order }>('/api/payments/verify', {
        method: 'POST',
        headers: guestOrderToken ? { 'X-Order-Token': guestOrderToken } : undefined,
        body: JSON.stringify({
          orderId: activeOrder.id,
          action: 'cancel',
          reason: 'Payment cancelled by customer. You can retry with PhonePe, Google Pay, or Paytm.',
        }),
      });
      setActiveOrder(res.order);
    } catch (err: any) {
      setError(err?.message || 'Unable to cancel payment.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmOrder = async () => {
    if (!activeOrder) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${activeOrder.id}/confirm-order`, {
        method: 'POST',
        headers: guestOrderToken ? { 'X-Order-Token': guestOrderToken } : undefined,
      });
      onOrderComplete(res.order, !isBuyNow);
    } catch (err: any) {
      setError(err?.message || 'Could not confirm order. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const CheckoutStepper = ({ active }: { active: 'review' | 'pay' | 'done' }) => {
    const steps: { id: string; label: string; done: boolean; current: boolean }[] = [
      { id: 'bag', label: '1. Bag', done: true, current: false },
      { id: 'address', label: '2. Address & Payment', done: active !== 'review', current: active === 'review' },
      { id: 'pay', label: '3. Gateway', done: active === 'done', current: active === 'pay' },
      { id: 'done', label: '4. Confirmed', done: active === 'done', current: active === 'done' },
    ];
    return (
      <nav aria-label="Checkout progress" className="mb-6 border-b border-slate-200 pb-4">
        <ol className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          {steps.map((s, idx) => (
            <li key={s.id} className="flex items-center gap-2 whitespace-nowrap">
              <span
                className={
                  s.current
                    ? 'font-semibold text-[#1E3A5F]'
                    : s.done
                    ? 'font-medium text-emerald-800'
                    : 'text-slate-400'
                }
              >
                {s.done && !s.current ? '✓ ' : ''}
                {s.label}
              </span>
              {idx < steps.length - 1 && (
                <span aria-hidden="true" className="text-slate-300">
                  /
                </span>
              )}
            </li>
          ))}
        </ol>
      </nav>
    );
  };

  // Online Payment Step (UPI Apps, QR Fallback, Hosted Gateway, Retry/Cancel)
  if (step === 'pay' && activeOrder) {
    const phonePeUri = buildUpiPaymentUri({
      upiId: merchantUpi,
      merchantName,
      amount: activeOrder.total,
      orderId: activeOrder.id,
      app: 'phonepe',
      preferAndroidIntent: true,
    });
    const gpayUri = buildUpiPaymentUri({
      upiId: merchantUpi,
      merchantName,
      amount: activeOrder.total,
      orderId: activeOrder.id,
      app: 'gpay',
      preferAndroidIntent: true,
    });
    const paytmUri = buildUpiPaymentUri({
      upiId: merchantUpi,
      merchantName,
      amount: activeOrder.total,
      orderId: activeOrder.id,
      app: 'paytm',
      preferAndroidIntent: true,
    });
    const genericUpiUri = buildUpiPaymentUri({
      upiId: merchantUpi,
      merchantName,
      amount: activeOrder.total,
      orderId: activeOrder.id,
      app: 'upi',
    });
    const isPlaceholderUpi = merchantUpi.trim().toLowerCase() === 'yourmerchant@upi';
    const hasUploadedQr = Boolean(paymentSettings?.qrCodeUrl);
    const isPaymentOk = activeOrder.paymentStatus === 'paid_demo';
    const isPaymentFailed = activeOrder.paymentStatus === 'failed';
    const isCardOrBank =
      activeOrder.paymentMethod === 'card' || activeOrder.paymentMethod === 'netbanking';

    if (isPaymentFailed) {
      return (
        <section className="mx-auto max-w-xl px-4 py-10 sm:py-14">
          <CheckoutStepper active="pay" />
          <div className="border border-red-200 bg-white p-7 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-red-50 text-red-700">
              <AlertCircle className="h-8 w-8" aria-hidden="true" />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-red-800">
              Payment Not Completed
            </p>
            <h1 className="font-display mt-1 text-3xl font-normal text-slate-900">
              Payment cancelled or failed
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Order <span className="font-mono font-semibold text-slate-900">{activeOrder.id}</span>
              {' · '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(activeOrder.total)}
              </span>
            </p>
            <div className="mt-4 border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-900">
              {activeOrder.paymentNote ||
                'No amount was confirmed as paid. Your order remains unpaid until the gateway verifies your transaction.'}
            </div>

            {error && (
              <div role="alert" className="mt-3 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                {error}
              </div>
            )}

            <div className="mt-6 space-y-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleRetryPayment(activeOrder.paymentMethod)}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#1E3A5F] px-5 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? 'Starting payment...' : 'Retry Payment'}</span>
              </button>
              <div className="grid grid-cols-3 gap-2">
                {phonePeEnabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRetryPayment('phonepe')}
                    className="min-h-[42px] border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                  >
                    PhonePe
                  </button>
                )}
                {gpayEnabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRetryPayment('gpay')}
                    className="min-h-[42px] border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                  >
                    Google Pay
                  </button>
                )}
                {paytmEnabled && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRetryPayment('paytm')}
                    className="min-h-[42px] border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                  >
                    Paytm
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => onOrderComplete(activeOrder, !isBuyNow)}
                className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                View unpaid order receipt
              </button>
            </div>
          </div>
        </section>
      );
    }

    if (isPaymentOk) {
      return (
        <section className="mx-auto max-w-xl px-4 py-10 sm:py-14">
          <CheckoutStepper active="done" />
          <div className="border border-emerald-200 bg-white p-8 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <p className="mt-4 font-mono text-lg font-bold tracking-wider text-emerald-800">
              OK
            </p>
            <h1 className="font-display mt-1 text-3xl font-normal text-slate-900">
              Payment received
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              Order <span className="font-mono font-semibold text-slate-900">{activeOrder.id}</span>
              {' · '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatINR(activeOrder.total)}
              </span>
            </p>
            <div className="mt-5 border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">
              Payment OK — order is ready to ship.
            </div>
            <button
              type="button"
              onClick={() => onOrderComplete(activeOrder, !isBuyNow)}
              className="mt-6 min-h-[48px] w-full bg-[#1E3A5F] px-6 text-sm font-semibold text-white transition-colors hover:bg-[#162C49]"
            >
              View Receipt &amp; Print Address Label
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        <CheckoutStepper active="pay" />
        <div className="border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-medium text-[#1E3A5F]">
                {gatewayHostedUrl
                  ? 'Secure Payment Gateway'
                  : isCardOrBank
                  ? 'Gateway Checkout · UPI Fallback Available'
                  : 'Complete UPI Payment'}
              </p>
              <h1 className="font-display mt-1 text-2xl text-slate-900 sm:text-3xl">
                Pay <span className="font-mono tabular-nums">{formatINR(activeOrder.total)}</span>
              </h1>
              <p className="mt-1 text-xs text-slate-600">
                Order <span className="font-mono font-semibold text-slate-900">{activeOrder.id}</span>
                {' · '}Paying {merchantName}
              </p>
            </div>
            <Smartphone className="mt-1 h-6 w-6 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
          </div>

          {gatewayMessage && (
            <div className="mt-5 border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
              {gatewayMessage}
            </div>
          )}

          {gatewayHostedUrl && (
            <a
              href={gatewayHostedUrl}
              target="_top"
              className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#1E3A5F] px-4 text-sm font-semibold text-white hover:bg-[#162C49]"
            >
              <span>Continue to Payment Gateway</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}

          {redirectedApp && !gatewayHostedUrl && (
            <div className="mt-4 border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
              <p className="font-semibold text-[#1E3A5F]">
                Opening{' '}
                {redirectedApp === 'phonepe'
                  ? 'PhonePe'
                  : redirectedApp === 'gpay'
                  ? 'Google Pay'
                  : 'Paytm'}{' '}
                for <span className="font-mono">{formatINR(activeOrder.total)}</span>...
              </p>
              <p className="mt-0.5 text-slate-600">
                If the app did not open automatically, tap an app button below or scan the QR code.
              </p>
            </div>
          )}

          {isPlaceholderUpi && !gatewayHostedUrl && (
            <div className="mt-4 border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Store owner: configure Razorpay/PhonePe keys in <strong>Settings → Secrets</strong> or
              set your merchant UPI ID in <strong>Admin → Payments &amp; QR</strong>.
            </div>
          )}

          {/* QR Code & Direct UPI App Buttons */}
          <div className="mt-5 flex flex-col items-center bg-slate-50 p-5 text-center">
            {hasUploadedQr && (
              <div className="mb-4 grid grid-cols-2 border border-slate-200 bg-white p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setQrMode('dynamic')}
                  className={`min-h-[34px] px-3 font-medium transition-colors ${
                    qrMode === 'dynamic'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Exact Amount QR
                </button>
                <button
                  type="button"
                  onClick={() => setQrMode('uploaded')}
                  className={`min-h-[34px] px-3 font-medium transition-colors ${
                    qrMode === 'uploaded'
                      ? 'bg-[#1E3A5F] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Store QR Image
                </button>
              </div>
            )}

            <StoreQrCode
              qrCodeUrl={paymentSettings?.qrCodeUrl}
              merchantName={merchantName}
              upiId={merchantUpi}
              demoMode={Boolean(paymentSettings?.demoMode)}
              amount={activeOrder.total}
              orderId={activeOrder.id}
              preferDynamicUpi={qrMode === 'dynamic'}
              size={192}
            />

            <p className="mt-3 text-sm font-semibold text-slate-900">{merchantName}</p>
            <div className="mt-1 flex items-center justify-center gap-2 text-xs text-slate-700">
              <span className="font-mono">{merchantUpi}</span>
              <button
                type="button"
                onClick={copyUpi}
                className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline"
              >
                {copiedUpi ? (
                  <>
                    <Check className="h-3.5 w-3.5" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </>
                )}
              </button>
            </div>

            <div className="mt-5 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3">
              {phonePeEnabled && (
                <a
                  href={phonePeUri}
                  target="_top"
                  onClick={() => setRedirectedApp('phonepe')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 text-xs font-semibold transition-colors ${
                    activeOrder.paymentMethod === 'phonepe'
                      ? 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                      : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span>PhonePe</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {gpayEnabled && (
                <a
                  href={gpayUri}
                  target="_top"
                  onClick={() => setRedirectedApp('gpay')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 text-xs font-semibold transition-colors ${
                    activeOrder.paymentMethod === 'gpay'
                      ? 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                      : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span>Google Pay</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
              {paytmEnabled && (
                <a
                  href={paytmUri}
                  target="_top"
                  onClick={() => setRedirectedApp('paytm')}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 px-3 text-xs font-semibold transition-colors ${
                    activeOrder.paymentMethod === 'paytm'
                      ? 'bg-[#1E3A5F] text-white hover:bg-[#162C49]'
                      : 'border border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <span>Paytm</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </div>

            <a
              href={genericUpiUri}
              target="_top"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#1E3A5F] hover:underline"
            >
              <span>Open BHIM or any other UPI app</span>
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </a>
          </div>

          {error && (
            <div role="alert" className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Confirm Order & Cancel / Retry Buttons */}
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmOrder}
              className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-[#1E3A5F] px-5 text-sm font-semibold text-white transition-colors hover:bg-[#162C49] disabled:opacity-60"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>{busy ? 'Please wait...' : 'Confirmed Order'}</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelPayment}
              className="min-h-[46px] w-full border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel / Retry Payment
            </button>
          </div>

          {/* Automatic Payment Status Note */}
          <div className="mt-4 flex items-start gap-3 border-t border-slate-200 pt-4">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <p className="text-xs leading-relaxed text-slate-600">
              Waiting for gateway confirmation ({formatINR(activeOrder.total)}). Your order switches
              automatically to <strong className="text-emerald-800">OK · Ready to ship</strong> as
              soon as the payment gateway verifies the transaction. Never enter your UPI PIN, card
              PIN, or banking password here.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const isCodSelected = paymentMethod === 'cod';
  const primaryButtonText = busy
    ? isCodSelected
      ? 'Placing order...'
      : 'Starting secure payment...'
    : isCodSelected
    ? `Place Order (COD) · ${formatINR(total)}`
    : `Pay Now · ${formatINR(total)}`;

  // Review Order & Meesho-Style Payment Gateway Selection
  return (
    <section className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back</span>
      </button>

      <CheckoutStepper active="review" />

      <div className="pb-2">
        <h1 className="font-display text-3xl font-normal text-slate-900 sm:text-4xl">
          Checkout &amp; Payment
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {isBuyNow ? 'Express checkout' : 'Bag checkout'} · {enriched.length} item
          {enriched.length === 1 ? '' : 's'} · 100% secure gateway verification
        </p>
      </div>

      {error && (
        <div role="alert" className="mt-5 border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      <form
        id="checkout-form"
        onSubmit={handlePlaceOrder}
        className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12"
      >
        {/* Left: Delivery Address & Meesho-style Accordion Payment Methods */}
        <div className="space-y-6 lg:col-span-7">
          {/* Step 1: Delivery Address */}
          <div className="border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="font-sans text-base font-semibold text-slate-900">
              1. Delivery Address
            </h2>

            {user && user.addresses.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {user.addresses.map((addr) => {
                  const active = selectedAddressId === addr.id;
                  return (
                    <label
                      key={addr.id}
                      className={`cursor-pointer border p-4 text-sm transition-colors ${
                        active
                          ? 'border-[#1E3A5F] bg-slate-50'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="delivery-addr"
                          checked={active}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-1 accent-[#1E3A5F]"
                        />
                        <div>
                          <p className="font-semibold text-slate-900">{addr.label}</p>
                          <p className="mt-0.5 text-slate-700">{addr.recipientName}</p>
                          <p className="text-xs text-slate-600">
                            {addr.line1}
                            {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state}{' '}
                            {addr.pincode}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">{addr.mobile}</p>
                        </div>
                      </div>
                    </label>
                  );
                })}
                <label
                  className={`flex cursor-pointer items-center gap-2.5 border p-4 text-sm ${
                    selectedAddressId === 'new'
                      ? 'border-[#1E3A5F] bg-slate-50 font-medium text-slate-900'
                      : 'border-slate-200 text-slate-700 hover:border-slate-400'
                  }`}
                >
                  <input
                    type="radio"
                    name="delivery-addr"
                    checked={selectedAddressId === 'new'}
                    onChange={() => setSelectedAddressId('new')}
                    className="accent-[#1E3A5F]"
                  />
                  <span>Deliver to a new address</span>
                </label>
              </div>
            )}

            {(selectedAddressId === 'new' || !user || user.addresses.length === 0) && (
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Label</label>
                  <input
                    type="text"
                    value={newAddr.label}
                    onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}
                    placeholder="Home or Office"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Recipient name</label>
                  <input
                    type="text"
                    required
                    value={newAddr.recipientName}
                    onChange={(e) => setNewAddr({ ...newAddr, recipientName: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Mobile number</label>
                  <input
                    type="tel"
                    required
                    value={newAddr.mobile}
                    onChange={(e) => setNewAddr({ ...newAddr, mobile: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Pincode</label>
                  <input
                    type="text"
                    required
                    value={newAddr.pincode}
                    onChange={(e) => setNewAddr({ ...newAddr, pincode: e.target.value })}
                    placeholder="560001"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Street address</label>
                  <input
                    type="text"
                    required
                    value={newAddr.line1}
                    onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })}
                    placeholder="Flat / House No., Street"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">
                    Area / Landmark (optional)
                  </label>
                  <input
                    type="text"
                    value={newAddr.line2}
                    onChange={(e) => setNewAddr({ ...newAddr, line2: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={newAddr.city}
                    onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={newAddr.state}
                    onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                {user && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={saveNewAddress}
                      onChange={(e) => setSaveNewAddress(e.target.checked)}
                      className="h-4 w-4 accent-[#1E3A5F]"
                    />
                    Save this address to my account for future orders
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Meesho-style Accordion Payment Method Selector */}
          <div className="border border-slate-200 bg-white">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-sans text-base font-semibold text-slate-900">
                  2. Select Payment Method
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Choose online UPI, Cash on Delivery, Card, or Net Banking
                </p>
              </div>
              <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums">
                {formatINR(total)}
              </span>
            </div>

            <div className="divide-y divide-slate-200">
              {/* Group 1: UPI (PhonePe / Google Pay / Paytm / QR) */}
              {anyUpiEnabled && (
                <div>
                  <button
                    type="button"
                    onClick={() => selectGroup('upi')}
                    className="flex min-h-[60px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 sm:px-6"
                  >
                    <div className="flex items-center gap-3.5">
                      <Smartphone className="h-5 w-5 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Pay by any UPI App
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          PhonePe · Google Pay · Paytm · Instant confirmation
                        </p>
                      </div>
                    </div>
                    {expandedGroup === 'upi' ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </button>

                  {expandedGroup === 'upi' && (
                    <div className="space-y-2.5 bg-slate-50 px-5 pb-5 pt-2 sm:px-6">
                      {phonePeEnabled && (
                        <label
                          className={`flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border bg-white px-4 py-3 transition-colors ${
                            paymentMethod === 'phonepe'
                              ? 'border-[#1E3A5F]'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="payment-method"
                              checked={paymentMethod === 'phonepe'}
                              onChange={() => setPaymentMethod('phonepe')}
                              className="h-4 w-4 accent-[#1E3A5F]"
                            />
                            <BrandMonogram label="Pe" bgClass="bg-[#5F259F]" />
                            <div>
                              <p className="text-sm font-semibold text-slate-900">PhonePe</p>
                              <p className="text-xs text-slate-500">
                                Fast UPI checkout via gateway or PhonePe app
                              </p>
                            </div>
                          </div>
                          {paymentMethod === 'phonepe' && (
                            <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
                              {formatINR(total)}
                            </span>
                          )}
                        </label>
                      )}

                      {gpayEnabled && (
                        <label
                          className={`flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border bg-white px-4 py-3 transition-colors ${
                            paymentMethod === 'gpay'
                              ? 'border-[#1E3A5F]'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="payment-method"
                              checked={paymentMethod === 'gpay'}
                              onChange={() => setPaymentMethod('gpay')}
                              className="h-4 w-4 accent-[#1E3A5F]"
                            />
                            <BrandMonogram label="G" bgClass="bg-[#1A73E8]" />
                            <div>
                              <p className="text-sm font-semibold text-slate-900">Google Pay</p>
                              <p className="text-xs text-slate-500">
                                Fast UPI payment via Google Pay app
                              </p>
                            </div>
                          </div>
                          {paymentMethod === 'gpay' && (
                            <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
                              {formatINR(total)}
                            </span>
                          )}
                        </label>
                      )}

                      {paytmEnabled && (
                        <label
                          className={`flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border bg-white px-4 py-3 transition-colors ${
                            paymentMethod === 'paytm'
                              ? 'border-[#1E3A5F]'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="payment-method"
                              checked={paymentMethod === 'paytm'}
                              onChange={() => setPaymentMethod('paytm')}
                              className="h-4 w-4 accent-[#1E3A5F]"
                            />
                            <BrandMonogram label="Pm" bgClass="bg-[#002970]" />
                            <div>
                              <p className="text-sm font-semibold text-slate-900">Paytm UPI</p>
                              <p className="text-xs text-slate-500">
                                Pay using Paytm UPI directly
                              </p>
                            </div>
                          </div>
                          {paymentMethod === 'paytm' && (
                            <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
                              {formatINR(total)}
                            </span>
                          )}
                        </label>
                      )}

                      {upiQrEnabled && (
                        <label
                          className={`flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border bg-white px-4 py-3 transition-colors ${
                            paymentMethod === 'upi_qr'
                              ? 'border-[#1E3A5F]'
                              : 'border-slate-200 hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="payment-method"
                              checked={paymentMethod === 'upi_qr'}
                              onChange={() => setPaymentMethod('upi_qr')}
                              className="h-4 w-4 accent-[#1E3A5F]"
                            />
                            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm border border-slate-300 bg-slate-100 text-slate-700">
                              <QrCode className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                Scan QR Code (Any UPI App)
                              </p>
                              <p className="text-xs text-slate-500">
                                Scan with BHIM, CRED, Amazon Pay, or any UPI app
                              </p>
                            </div>
                          </div>
                          {paymentMethod === 'upi_qr' && (
                            <span className="font-mono text-xs font-semibold text-[#1E3A5F] tabular-nums">
                              {formatINR(total)}
                            </span>
                          )}
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Group 2: Cash on Delivery (COD) */}
              {codEnabled && (
                <div>
                  <button
                    type="button"
                    onClick={() => selectGroup('cod')}
                    className="flex min-h-[60px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 sm:px-6"
                  >
                    <div className="flex items-center gap-3.5">
                      <Banknote className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">Cash on Delivery</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {codEligible
                            ? 'Pay cash when your order arrives at your doorstep'
                            : `Available up to ${formatINR(codMaxAmount)} — please pay online`}
                        </p>
                      </div>
                    </div>
                    {expandedGroup === 'cod' ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </button>

                  {expandedGroup === 'cod' && (
                    <div className="bg-slate-50 px-5 pb-5 pt-2 sm:px-6">
                      {codEligible ? (
                        <label
                          className={`flex min-h-[56px] cursor-pointer items-center justify-between gap-3 border bg-white px-4 py-3 ${
                            paymentMethod === 'cod' ? 'border-[#1E3A5F]' : 'border-slate-200'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="payment-method"
                              checked={paymentMethod === 'cod'}
                              onChange={() => setPaymentMethod('cod')}
                              className="h-4 w-4 accent-[#1E3A5F]"
                            />
                            <div>
                              <p className="text-sm font-semibold text-slate-900">
                                Pay cash at delivery ({formatINR(total)})
                              </p>
                              <p className="text-xs text-slate-500">
                                Order is confirmed right away. No advance payment required.
                              </p>
                            </div>
                          </div>
                        </label>
                      ) : (
                        <p className="border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                          Cash on Delivery is only available for orders up to{' '}
                          <span className="font-mono font-semibold">{formatINR(codMaxAmount)}</span>.
                          Please select PhonePe, Google Pay, Card, or Net Banking above.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Group 3: Debit / Credit Card (Gateway-hosted only) */}
              {cardEnabled && (
                <div>
                  <button
                    type="button"
                    onClick={() => selectGroup('card')}
                    className="flex min-h-[60px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 sm:px-6"
                  >
                    <div className="flex items-center gap-3.5">
                      <CreditCard className="h-5 w-5 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Debit / Credit Card
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Visa · Mastercard · RuPay via secure payment gateway
                        </p>
                      </div>
                    </div>
                    {expandedGroup === 'card' ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </button>

                  {expandedGroup === 'card' && (
                    <div className="bg-slate-50 px-5 pb-5 pt-2 sm:px-6">
                      <label
                        className={`flex cursor-pointer items-start gap-3 border bg-white px-4 py-3.5 ${
                          paymentMethod === 'card' ? 'border-[#1E3A5F]' : 'border-slate-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="payment-method"
                          checked={paymentMethod === 'card'}
                          onChange={() => setPaymentMethod('card')}
                          className="mt-1 h-4 w-4 accent-[#1E3A5F]"
                        />
                        <div className="text-xs text-slate-600">
                          <p className="text-sm font-semibold text-slate-900">
                            Pay securely on gateway checkout
                          </p>
                          <p className="mt-1 leading-relaxed">
                            Tap <strong>Pay Now</strong> to open the encrypted Razorpay or PhonePe
                            payment window. Card details are never entered or stored on this
                            website.
                          </p>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* Group 4: Net Banking & Wallets (Gateway-hosted only) */}
              {netbankingEnabled && (
                <div>
                  <button
                    type="button"
                    onClick={() => selectGroup('netbanking')}
                    className="flex min-h-[60px] w-full items-center justify-between gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50 sm:px-6"
                  >
                    <div className="flex items-center gap-3.5">
                      <Building2 className="h-5 w-5 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Net Banking &amp; Wallets
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          SBI · HDFC · ICICI · Axis &amp; all major Indian banks
                        </p>
                      </div>
                    </div>
                    {expandedGroup === 'netbanking' ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                    )}
                  </button>

                  {expandedGroup === 'netbanking' && (
                    <div className="bg-slate-50 px-5 pb-5 pt-2 sm:px-6">
                      <label
                        className={`flex cursor-pointer items-start gap-3 border bg-white px-4 py-3.5 ${
                          paymentMethod === 'netbanking' ? 'border-[#1E3A5F]' : 'border-slate-200'
                        }`}
                      >
                        <input
                          type="radio"
                          name="payment-method"
                          checked={paymentMethod === 'netbanking'}
                          onChange={() => setPaymentMethod('netbanking')}
                          className="mt-1 h-4 w-4 accent-[#1E3A5F]"
                        />
                        <div className="text-xs text-slate-600">
                          <p className="text-sm font-semibold text-slate-900">
                            Continue to bank via secure gateway
                          </p>
                          <p className="mt-1 leading-relaxed">
                            Tap <strong>Pay Now</strong> to pick your bank or wallet directly on the
                            payment gateway page. Banking passwords are never asked for here.
                          </p>
                        </div>
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-start gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3.5 text-xs text-slate-600 sm:px-6">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
              <p>
                Payments are verified server-side for{' '}
                <strong className="font-medium text-slate-900">{merchantName}</strong>. Never share
                UPI PINs, card PINs, OTPs, or banking passwords.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Meesho-Style Price Details Sidebar */}
        <aside className="lg:col-span-5">
          <div className="border border-slate-200 bg-white p-5 sm:p-6 lg:sticky lg:top-24">
            <h2 className="font-display text-xl font-normal text-slate-900">
              Price Details ({enriched.length} item{enriched.length === 1 ? '' : 's'})
            </h2>

            <div className="mt-4 divide-y divide-slate-200">
              {enriched.map(({ item, product }) => (
                <div key={`${item.productId}-${item.size}`} className="flex gap-3.5 py-3">
                  <div className="h-18 w-14 shrink-0 overflow-hidden bg-[#F1F3F5]">
                    <ProductMedia
                      image={product.images[0]}
                      graphicKey={product.graphicKey}
                      alt={product.name}
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between text-sm">
                    <div>
                      <p className="line-clamp-1 font-medium text-slate-900">{product.name}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Size {item.size} · Qty {item.quantity}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                      {formatINR(product.price * item.quantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 border-t border-slate-200 pt-3 text-xs">
              <p className="font-semibold text-slate-900">Delivering to</p>
              {chosenSavedAddress ? (
                <p className="mt-1 text-slate-600">
                  {chosenSavedAddress.recipientName} · {chosenSavedAddress.line1},{' '}
                  {chosenSavedAddress.city}, {chosenSavedAddress.state} —{' '}
                  {chosenSavedAddress.pincode}
                </p>
              ) : newAddr.line1 ? (
                <p className="mt-1 text-slate-600">
                  {newAddr.recipientName || 'Recipient'} · {newAddr.line1}
                  {newAddr.city ? `, ${newAddr.city}` : ''}
                  {newAddr.pincode ? ` — ${newAddr.pincode}` : ''}
                </p>
              ) : (
                <p className="mt-1 text-slate-500">Enter your delivery address on the left.</p>
              )}
            </div>

            <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Total Product Price</span>
                <span className="font-mono tabular-nums">
                  {formatINR(totalDiscount > 0 ? mrpTotal : subtotal)}
                </span>
              </div>
              {totalDiscount > 0 && (
                <div className="flex justify-between text-emerald-800">
                  <span>Total Discounts</span>
                  <span className="font-mono tabular-nums">- {formatINR(totalDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Delivery Charges</span>
                <span className="font-mono tabular-nums">
                  {shippingFee === 0 ? (
                    <span className="font-sans font-medium text-emerald-800">Free</span>
                  ) : (
                    formatINR(shippingFee)
                  )}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-semibold text-slate-900">
                <span>Order Total</span>
                <span className="font-mono tabular-nums">{formatINR(total)}</span>
              </div>
            </div>

            {totalDiscount > 0 && (
              <div className="mt-3 border border-emerald-200 bg-emerald-50 px-3 py-2 text-center text-xs font-medium text-emerald-900">
                You save <span className="font-mono font-semibold">{formatINR(totalDiscount)}</span>{' '}
                on this order
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-5 inline-flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#1E3A5F] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#162C49] disabled:opacity-60"
            >
              {isCodSelected ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{primaryButtonText}</span>
            </button>

            <p className="mt-3 text-center text-[11px] text-slate-500">
              {isCodSelected
                ? 'Pay cash on delivery · Easy returns & size exchange'
                : 'Encrypted gateway checkout · Orders marked OK only after server verification'}
            </p>
          </div>
        </aside>
      </form>

      {/* Compact Mobile Sticky Action Bar (well under 15% viewport height) */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-3 border-t border-slate-200 bg-white px-4 py-2.5 shadow-sm lg:hidden">
        <div>
          <p className="font-mono text-base font-bold leading-tight text-slate-900 tabular-nums">
            {formatINR(total)}
          </p>
          <p className="text-[11px] text-slate-500">
            {isCodSelected ? 'Cash on Delivery' : 'Order Total'}
          </p>
        </div>
        <button
          type="submit"
          form="checkout-form"
          disabled={busy}
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 bg-[#1E3A5F] px-5 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60 whitespace-nowrap"
        >
          <span>{busy ? 'Please wait...' : isCodSelected ? 'Place Order' : 'Pay Now'}</span>
        </button>
      </div>
    </section>
  );
}
