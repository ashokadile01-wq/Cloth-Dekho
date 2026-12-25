import type { AppView } from '../types';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="mt-20 border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4">
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="font-display text-xl font-semibold text-slate-900"
            >
              Cloth dekho
            </button>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-600">
              Modern everyday clothing cut in breathable natural fabrics. This storefront
              runs in demo mode with clearly labeled sample garments and simulated payments
              for preview purposes.
            </p>
            <p className="mt-3 text-xs text-slate-500">
              Security notice: Customer payments go directly to the store owner&apos;s verified
              merchant account. We never collect or store UPI PINs, card PINs, or banking passwords.
            </p>
          </div>

          <div>
            <h3 className="font-sans text-sm font-semibold text-slate-900">Storefront</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <button type="button" onClick={() => onNavigate('home')} className="hover:text-slate-900">
                  Catalogue
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('track')} className="hover:text-slate-900">
                  Track Order
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('admin')} className="hover:text-slate-900">
                  Admin Panel
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-sm font-semibold text-slate-900">Policies &amp; Support</h3>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              <li>
                <button type="button" onClick={() => onNavigate('shipping')} className="hover:text-slate-900">
                  Shipping Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('returns')} className="hover:text-slate-900">
                  Returns &amp; Exchanges
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-slate-900">
                  Privacy Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('contact')} className="hover:text-slate-900">
                  Contact Us
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-slate-200 pt-6 text-xs text-slate-500 sm:flex-row sm:items-center">
          <p>© {new Date().getFullYear()} Cloth dekho. All demo products shown for preview.</p>
          <p>PhonePe &amp; Google Pay UPI · Verified Merchant Checkout</p>
        </div>
      </div>
    </footer>
  );
}
