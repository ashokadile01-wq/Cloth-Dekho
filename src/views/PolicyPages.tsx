import { useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, MapPin, Phone } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { PaymentSettings } from '../types';
import { formatINR } from '../lib/format';

export function PrivacyPolicyView() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-medium text-slate-500">Store Policy</p>
      <h1 className="font-display mt-1 text-3xl font-normal text-slate-900 sm:text-4xl">
        Privacy Policy
      </h1>
      <p className="mt-2 text-xs text-slate-500">Last updated: December 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Information we collect
          </h2>
          <p className="mt-2">
            When you create an account or place an order with Cloth dekho, we collect your
            name, email address, mobile number, and delivery addresses solely to fulfill your orders
            and provide order-status tracking.
          </p>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Payment security &amp; sensitive credentials
          </h2>
          <p className="mt-2">
            We never collect, request, transmit, or store customers&apos; UPI PINs, card PINs,
            CVV numbers, or banking passwords. Payments go directly through a supported merchant
            payment gateway or the store owner&apos;s verified merchant UPI account. In demo mode,
            no real payments are processed.
          </p>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Password protection
          </h2>
          <p className="mt-2">
            Customer and admin passwords are hashed using salted scrypt cryptography on the
            server and are never stored in plain text. Admin actions such as price edits, stock
            updates, order status changes, and payment settings edits are recorded in an internal
            audit log.
          </p>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Your choices
          </h2>
          <p className="mt-2">
            You can edit your profile details and add or remove saved delivery addresses anytime
            from your Account page. To request account deletion, reach out via our Contact page.
          </p>
        </section>
      </div>
    </article>
  );
}

export function ReturnsPolicyView() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-medium text-slate-500">Store Policy</p>
      <h1 className="font-display mt-1 text-3xl font-normal text-slate-900 sm:text-4xl">
        Returns &amp; Exchanges
      </h1>
      <p className="mt-2 text-xs text-slate-500">Easy 14-day policy for unworn garments</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">Eligibility</h2>
          <p className="mt-2">
            Unworn, unwashed clothing items with original tags attached may be returned or
            exchanged for another size (subject to availability) within 14 days of delivery.
          </p>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            How to request a return or size exchange
          </h2>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>Note your Order ID (for example, KL-1001) from your Account or confirmation receipt.</li>
            <li>Submit a request on our Contact page selecting &ldquo;Return / Exchange&rdquo;.</li>
            <li>Our team confirms pickup availability and shares the exchange dispatch timeline.</li>
          </ol>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">Refunds</h2>
          <p className="mt-2">
            Once inspected, approved refunds for live orders are returned to the original PhonePe,
            Google Pay, or UPI payment source within 5–7 business days. Demo orders placed in test
            mode do not involve real charges.
          </p>
        </section>
      </div>
    </article>
  );
}

export function ShippingPolicyView({
  paymentSettings,
}: {
  paymentSettings: PaymentSettings | null;
}) {
  const threshold = paymentSettings?.freeShippingThreshold ?? 2999;
  const flatFee = paymentSettings?.flatShippingFee ?? 149;

  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-medium text-slate-500">Store Policy</p>
      <h1 className="font-display mt-1 text-3xl font-normal text-slate-900 sm:text-4xl">
        Shipping Policy
      </h1>
      <p className="mt-2 text-xs text-slate-500">Reliable nationwide delivery &amp; tracking</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed text-slate-700">
        <div className="grid grid-cols-1 gap-4 border-y border-slate-200 py-6 sm:grid-cols-2">
          <div>
            <p className="text-xs text-slate-500">Standard shipping fee</p>
            <p className="font-mono mt-1 text-xl font-medium text-slate-900 tabular-nums">
              {formatINR(flatFee)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Complimentary shipping threshold</p>
            <p className="font-mono mt-1 text-xl font-medium text-slate-900 tabular-nums">
              Orders over {formatINR(threshold)}
            </p>
          </div>
        </div>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Processing &amp; dispatch
          </h2>
          <p className="mt-2">
            Confirmed orders are packed and dispatched within 1–2 business days from our studio
            warehouse. Typical delivery takes 3–5 business days for metro cities and 5–7 business
            days for other locations.
          </p>
        </section>

        <section>
          <h2 className="font-sans text-base font-semibold text-slate-900">
            Multiple delivery addresses
          </h2>
          <p className="mt-2">
            Registered customers can save multiple home, office, or gift delivery addresses inside
            their Account and pick the right one during order review before payment.
          </p>
        </section>
      </div>
    </article>
  );
}

export function ContactView() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [topic, setTopic] = useState('Order Inquiry');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/contact', {
        method: 'POST',
        body: JSON.stringify({ name, email, mobile, topic, message }),
      });
      setSubmitted(true);
      setName('');
      setEmail('');
      setMobile('');
      setMessage('');
    } catch (err: any) {
      setError(err?.message || 'Unable to send your message.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-slate-200 pb-6">
        <p className="text-xs font-medium text-slate-500">Customer Care</p>
        <h1 className="font-display mt-1 text-3xl font-normal text-slate-900 sm:text-4xl">
          Contact us
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Questions about sizing, orders, returns, or demo checkout? Send us a message and it will
          appear right in the Admin Inbox.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-4">
          <div className="flex items-start gap-3 text-sm">
            <Mail className="mt-0.5 h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900">Email support</p>
              <p className="text-slate-600">care@clothdekho.store (demo)</p>
            </div>
          </div>
          <div className="flex items-start gap-3 text-sm">
            <Phone className="mt-0.5 h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900">Studio desk</p>
              <p className="text-slate-600">+91 80 4000 1234 · Mon–Sat, 10 AM – 6 PM</p>
            </div>
          </div>
          <div className="flex items-start gap-3 text-sm">
            <MapPin className="mt-0.5 h-4 w-4 text-[#1E3A5F]" aria-hidden="true" />
            <div>
              <p className="font-semibold text-slate-900">Address</p>
              <p className="text-slate-600">12 Indiranagar 100 Feet Road, Bengaluru 560038</p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8">
          {submitted ? (
            <div className="border border-emerald-200 bg-emerald-50 p-6 text-sm text-emerald-900">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5" />
                <span>Message received</span>
              </div>
              <p className="mt-2">
                Thank you for contacting Cloth dekho. Our team will respond shortly.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="mt-4 min-h-[38px] border border-emerald-700 px-4 text-xs font-medium text-emerald-900 hover:bg-emerald-100"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4 border border-slate-200 bg-white p-6">
              {error && (
                <div role="alert" className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {error}
                </div>
              )}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Mobile (optional)
                  </label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Topic</label>
                  <select
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 bg-white px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  >
                    <option>Order Inquiry</option>
                    <option>Return / Exchange</option>
                    <option>Sizing Help</option>
                    <option>Payment Verification</option>
                    <option>General Question</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Message</label>
                <textarea
                  required
                  minLength={10}
                  rows={5}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your Order ID or question..."
                  className="mt-1 w-full border border-slate-300 p-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] bg-[#1E3A5F] px-6 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60"
              >
                {submitting ? 'Sending...' : 'Send message'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
