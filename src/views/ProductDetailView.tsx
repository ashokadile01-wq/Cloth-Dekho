import { useState } from 'react';
import { ArrowLeft, Check, Minus, Plus, ShieldCheck, ShoppingBag, Zap } from 'lucide-react';
import type { Product } from '../types';
import { formatINR } from '../lib/format';
import { ProductMedia } from '../components/ProductMedia';

interface ProductDetailViewProps {
  product: Product;
  onBack: () => void;
  onAddToCart: (productId: string, size: string, quantity: number) => void;
  onBuyNow: (productId: string, size: string, quantity: number) => void;
}

export function ProductDetailView({
  product,
  onBack,
  onAddToCart,
  onBuyNow,
}: ProductDetailViewProps) {
  const firstInStock = product.sizes.find((s) => s.stock > 0)?.label || product.sizes[0]?.label || '';
  const [selectedSize, setSelectedSize] = useState(firstInStock);
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [addedFeedback, setAddedFeedback] = useState(false);

  const activeSizeObj = product.sizes.find((s) => s.label === selectedSize);
  const stockCount = activeSizeObj?.stock ?? 0;

  const handleSizeSelect = (label: string) => {
    setSelectedSize(label);
    const nextStock = product.sizes.find((s) => s.label === label)?.stock ?? 0;
    if (quantity > nextStock && nextStock > 0) setQuantity(nextStock);
    else if (quantity < 1) setQuantity(1);
  };

  const handleAdd = () => {
    if (!selectedSize || stockCount < 1) return;
    onAddToCart(product.id, selectedSize, quantity);
    setAddedFeedback(true);
    setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleBuy = () => {
    if (!selectedSize || stockCount < 1) return;
    onBuyNow(product.id, selectedSize, quantity);
  };

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to catalogue</span>
      </button>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
        {/* Image Gallery */}
        <div className="lg:col-span-7">
          <div className="aspect-[3/4] w-full overflow-hidden bg-[#F1F3F5]">
            <ProductMedia
              image={product.images[activeImageIdx]}
              graphicKey={product.graphicKey}
              alt={product.name}
            />
          </div>
          {product.images.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {product.images.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`View photo ${idx + 1}`}
                  className={`h-24 w-20 shrink-0 overflow-hidden bg-[#F1F3F5] ${
                    activeImageIdx === idx ? 'ring-2 ring-[#1E3A5F]' : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <ProductMedia image={img} alt={`${product.name} photo ${idx + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Contiguous Purchase Module */}
        <div className="lg:col-span-5">
          <div className="lg:sticky lg:top-24">
            <p className="text-xs text-slate-500">
              {product.category} · <span className="font-mono">{product.sku}</span>
              {product.isDemo ? ' · Demo product' : ''}
            </p>
            <h1 className="font-display mt-2 text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
              {product.name}
            </h1>

            <div className="mt-4 flex items-baseline gap-3">
              <span className="font-mono text-2xl font-medium text-slate-900 tabular-nums">
                {formatINR(product.price)}
              </span>
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="font-mono text-base text-slate-400 line-through tabular-nums">
                  {formatINR(product.compareAtPrice)}
                </span>
              )}
              <span className="text-xs text-slate-500">Inclusive of all taxes</span>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-slate-700">{product.description}</p>

            {/* Size Selector */}
            <div className="mt-8 border-t border-slate-200 pt-6">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  Select size: <span className="font-normal text-slate-600">{selectedSize}</span>
                </span>
                <span
                  className={`text-xs font-medium ${
                    stockCount === 0
                      ? 'text-red-800'
                      : stockCount <= 5
                      ? 'text-amber-800'
                      : 'text-emerald-800'
                  }`}
                >
                  {stockCount === 0
                    ? 'Out of stock'
                    : stockCount <= 5
                    ? `Low stock · ${stockCount} left`
                    : `In stock · ${stockCount} available`}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {product.sizes.map((size) => {
                  const isSelected = selectedSize === size.label;
                  const out = size.stock === 0;
                  return (
                    <button
                      key={size.label}
                      type="button"
                      onClick={() => handleSizeSelect(size.label)}
                      className={`min-h-[44px] border px-2 text-sm font-medium transition-colors ${
                        isSelected
                          ? 'border-[#1E3A5F] bg-[#1E3A5F] text-white'
                          : out
                          ? 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                          : 'border-slate-300 bg-white text-slate-900 hover:border-slate-900'
                      }`}
                    >
                      {size.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quantity */}
            <div className="mt-6 flex items-center gap-4">
              <span className="text-sm font-semibold text-slate-900">Quantity</span>
              <div className="inline-flex items-center border border-slate-300 bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1 || stockCount === 0}
                  aria-label="Decrease quantity"
                  className="flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="w-10 text-center font-mono text-sm font-medium tabular-nums">
                  {stockCount === 0 ? 0 : quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(stockCount, q + 1))}
                  disabled={quantity >= stockCount || stockCount === 0}
                  aria-label="Increase quantity"
                  className="flex h-10 w-10 items-center justify-center text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Actions */}
            <div className="mt-7 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleBuy}
                disabled={stockCount === 0}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 bg-[#1E3A5F] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#162C49] disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                <span>Buy Now · {formatINR(product.price * Math.max(1, quantity))}</span>
              </button>
              <button
                type="button"
                onClick={handleAdd}
                disabled={stockCount === 0}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 border border-slate-900 bg-white px-6 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400"
              >
                {addedFeedback ? (
                  <>
                    <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                    <span>Added to Bag</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    <span>{stockCount === 0 ? 'Out of Stock' : 'Add to Bag'}</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-5 flex items-start gap-2.5 text-xs leading-relaxed text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#1E3A5F]" aria-hidden="true" />
              <p>
                Supports PhonePe, Google Pay &amp; Store QR in demo mode. You will review size,
                quantity, delivery address, and total price before completing checkout.
              </p>
            </div>

            {/* Garment Details */}
            <dl className="mt-8 divide-y divide-slate-200 border-y border-slate-200 text-sm">
              <div className="grid grid-cols-3 gap-4 py-3.5">
                <dt className="font-medium text-slate-500">Fabric</dt>
                <dd className="col-span-2 text-slate-900">{product.fabric}</dd>
              </div>
              <div className="grid grid-cols-3 gap-4 py-3.5">
                <dt className="font-medium text-slate-500">Fit</dt>
                <dd className="col-span-2 text-slate-900">{product.fit}</dd>
              </div>
              <div className="grid grid-cols-3 gap-4 py-3.5">
                <dt className="font-medium text-slate-500">Care</dt>
                <dd className="col-span-2 text-slate-900">{product.care}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}
