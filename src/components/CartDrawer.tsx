import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem, PaymentSettings, Product } from '../types';
import { formatINR } from '../lib/format';
import { ProductMedia } from './ProductMedia';

interface CartDrawerProps {
  open: boolean;
  onClose: () => void;
  cart: CartItem[];
  products: Product[];
  paymentSettings: PaymentSettings | null;
  onUpdateQty: (productId: string, size: string, delta: number) => void;
  onRemove: (productId: string, size: string) => void;
  onCheckout: () => void;
  onBrowseShop: () => void;
}

export function CartDrawer({
  open,
  onClose,
  cart,
  products,
  paymentSettings,
  onUpdateQty,
  onRemove,
  onCheckout,
  onBrowseShop,
}: CartDrawerProps) {
  if (!open) return null;

  const enriched = cart
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      const sizeObj = product?.sizes.find((s) => s.label === item.size);
      if (!product) return null;
      return { item, product, maxStock: sizeObj?.stock ?? 0 };
    })
    .filter(Boolean) as { item: CartItem; product: Product; maxStock: number }[];

  const subtotal = enriched.reduce(
    (sum, entry) => sum + entry.product.price * entry.item.quantity,
    0
  );
  const threshold = paymentSettings?.freeShippingThreshold ?? 2999;
  const flatFee = paymentSettings?.flatShippingFee ?? 149;
  const shippingFee = subtotal === 0 || subtotal >= threshold ? 0 : flatFee;
  const total = subtotal + shippingFee;
  const remainingForFree = Math.max(0, threshold - subtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div
        className="fixed inset-0 bg-slate-900/40 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-semibold text-slate-900">Shopping Bag</h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {cart.reduce((s, c) => s + c.quantity, 0)} item(s)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="flex h-10 w-10 items-center justify-center text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A5F]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {enriched.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <ShoppingBag className="mb-3 h-10 w-10 stroke-[1.25] text-slate-400" />
            <p className="text-base font-medium text-slate-900">Your bag is empty</p>
            <p className="mt-1 max-w-xs text-sm text-slate-500">
              Explore our demo clothing collection and select your preferred size to get started.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onBrowseShop();
              }}
              className="mt-6 min-h-[44px] bg-[#1E3A5F] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#162C49]"
            >
              Browse Clothing
            </button>
          </div>
        ) : (
          <>
            {remainingForFree > 0 ? (
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-slate-700">
                Add <span className="font-mono font-medium tabular-nums">{formatINR(remainingForFree)}</span> more for complimentary shipping.
              </div>
            ) : (
              <div className="border-b border-slate-200 bg-slate-50 px-5 py-2.5 text-xs text-emerald-800">
                Your order qualifies for complimentary shipping.
              </div>
            )}

            <div className="flex-1 divide-y divide-slate-200 overflow-y-auto px-5">
              {enriched.map(({ item, product, maxStock }) => (
                <div key={`${item.productId}-${item.size}`} className="flex gap-4 py-4">
                  <div className="h-24 w-20 shrink-0 overflow-hidden bg-[#F1F3F5]">
                    <ProductMedia
                      image={product.images[0]}
                      graphicKey={product.graphicKey}
                      alt={product.name}
                    />
                  </div>
                  <div className="flex flex-1 flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-sans text-sm font-semibold text-slate-900">
                          {product.name}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {product.category} · Size {item.size}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemove(item.productId, item.size)}
                        aria-label={`Remove ${product.name} size ${item.size}`}
                        className="p-1.5 text-slate-400 hover:text-red-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="inline-flex items-center border border-slate-300">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.productId, item.size, -1)}
                          aria-label="Decrease quantity"
                          className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-100"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-8 text-center font-mono text-xs font-medium tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.productId, item.size, 1)}
                          disabled={item.quantity >= maxStock}
                          aria-label="Increase quantity"
                          className="flex h-8 w-8 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="font-mono text-sm font-medium text-slate-900 tabular-nums">
                        {formatINR(product.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 bg-slate-50 px-5 py-5">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">{formatINR(subtotal)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Shipping</span>
                  <span className="font-mono tabular-nums">
                    {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-semibold text-slate-900">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatINR(total)}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCheckout}
                className="mt-4 min-h-[44px] w-full bg-[#1E3A5F] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#162C49]"
              >
                Review Order &amp; Checkout
              </button>
              <p className="mt-2.5 text-center text-[11px] text-slate-500">
                PhonePe, Google Pay &amp; Store QR supported (Demo Mode)
              </p>
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
