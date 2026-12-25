import { useMemo, useState } from 'react';
import { RefreshCw, Search, ShieldCheck, SlidersHorizontal, Truck, X } from 'lucide-react';
import {
  STANDARD_SIZES,
  STORE_CATEGORIES,
  type AppView,
  type PaymentSettings,
  type Product,
} from '../types';
import { formatINR } from '../lib/format';
import { ProductCard } from '../components/ProductCard';

interface HomeViewProps {
  products: Product[];
  paymentSettings: PaymentSettings | null;
  onSelectProduct: (product: Product) => void;
  onNavigate: (view: AppView) => void;
}

export function HomeView({
  products,
  paymentSettings,
  onSelectProduct,
}: HomeViewProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedSize, setSelectedSize] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price_asc' | 'price_desc' | 'name'>('featured');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const threshold = paymentSettings?.freeShippingThreshold ?? 2999;

  const dynamicCategories = useMemo(() => {
    const set = new Set<string>(STORE_CATEGORIES);
    products.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [products]);

  const dynamicSizes = useMemo(() => {
    const set = new Set<string>(STANDARD_SIZES);
    products.forEach((p) => p.sizes.forEach((s) => set.add(s.label)));
    return Array.from(set);
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = products.filter((p) => {
      if (category !== 'All' && p.category !== category) return false;
      if (q) {
        const matches =
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (selectedSize) {
        const matchSize = p.sizes.find((s) => s.label === selectedSize);
        if (!matchSize) return false;
        if (inStockOnly && matchSize.stock <= 0) return false;
      }
      if (inStockOnly && !p.sizes.some((s) => s.stock > 0)) return false;
      return true;
    });

    if (sortBy === 'price_asc') list = [...list].sort((a, b) => a.price - b.price);
    else if (sortBy === 'price_desc') list = [...list].sort((a, b) => b.price - a.price);
    else if (sortBy === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    else list = [...list].sort((a, b) => Number(b.featured) - Number(a.featured));

    return list;
  }, [products, search, category, selectedSize, inStockOnly, sortBy]);

  const clearFilters = () => {
    setSearch('');
    setCategory('All');
    setSelectedSize('');
    setInStockOnly(false);
    setSortBy('featured');
  };

  const hasActiveFilters = Boolean(search || category !== 'All' || selectedSize || inStockOnly);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10 lg:px-8">
      {/* Single Catalogue Header & Controls */}
      <section id="catalogue" className="border-b border-slate-200 pb-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Cloth dekho · <span className="tabular-nums">{products.length} pieces</span>
            </p>
            <h1 className="font-display text-balance mt-1 text-3xl font-normal tracking-tight text-slate-900 sm:text-4xl">
              Clothing catalogue
            </h1>
          </div>

          <div className="flex w-full items-center gap-3 md:w-auto">
            <div className="relative flex-1 md:w-80">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search shirts, linen, SKU..."
                aria-label="Search clothing catalogue"
                className="min-h-[42px] w-full border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E3A5F] focus:outline-none focus:ring-1 focus:ring-[#1E3A5F]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFiltersMobile((v) => !v)}
              className="inline-flex min-h-[42px] items-center gap-2 border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Filter</span>
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="mt-5 flex items-center gap-2 overflow-x-auto pb-1">
          {dynamicCategories.map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[38px] shrink-0 whitespace-nowrap px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#1E3A5F] text-white'
                    : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Size, Stock & Sort Bar */}
        <div
          className={`mt-4 flex-col gap-4 border-t border-slate-200 pt-4 md:flex md:flex-row md:items-center md:justify-between ${
            showFiltersMobile ? 'flex' : 'hidden'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-xs font-medium text-slate-500">Size:</span>
            {dynamicSizes.map((size) => {
              const active = selectedSize === size;
              return (
                <button
                  key={size}
                  type="button"
                  onClick={() => setSelectedSize((prev) => (prev === size ? '' : size))}
                  className={`min-h-[34px] min-w-[38px] px-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {size}
                </button>
              );
            })}
            <label className="ml-2 inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="h-4 w-4 accent-[#1E3A5F]"
              />
              In stock only
            </label>
          </div>

          <div className="flex items-center justify-between gap-4 md:justify-end">
            <span className="text-xs text-slate-500 tabular-nums">
              Showing {filtered.length} of {products.length}
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort products"
              className="min-h-[38px] border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 focus:border-[#1E3A5F] focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name">Name: A to Z</option>
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Clear
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Uniform Single-Design Catalogue Grid */}
      {filtered.length === 0 ? (
        <div className="py-20 text-center">
          <p className="text-base font-medium text-slate-900">No matching products found</p>
          <p className="mt-1 text-sm text-slate-500">
            Try clearing your search or selecting a different category or size.
          </p>
          <button
            type="button"
            onClick={clearFilters}
            className="mt-5 min-h-[42px] bg-[#1E3A5F] px-5 py-2 text-sm font-medium text-white hover:bg-[#162C49]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
          {filtered.map((product) => (
            <ProductCard key={product.id} product={product} onSelect={onSelectProduct} />
          ))}
        </div>
      )}

      {/* Quiet Store Standards Strip */}
      <section className="mt-16 grid grid-cols-1 gap-8 border-y border-slate-200 py-10 md:grid-cols-3 md:gap-10">
        <div>
          <Truck className="mb-2.5 h-5 w-5 stroke-[1.6] text-[#1E3A5F]" aria-hidden="true" />
          <h2 className="font-sans text-sm font-semibold text-slate-900">
            Free shipping over {formatINR(threshold)}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Orders dispatch within 1–2 business days with step-by-step order tracking and a
            printable shipping address label.
          </p>
        </div>
        <div>
          <RefreshCw className="mb-2.5 h-5 w-5 stroke-[1.6] text-[#1E3A5F]" aria-hidden="true" />
          <h2 className="font-sans text-sm font-semibold text-slate-900">
            14-day size exchanges
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Unworn garments with tags in sizes XS through XXL qualify for simple returns or size
            exchanges.
          </p>
        </div>
        <div>
          <ShieldCheck className="mb-2.5 h-5 w-5 stroke-[1.6] text-[#1E3A5F]" aria-hidden="true" />
          <h2 className="font-sans text-sm font-semibold text-slate-900">
            Direct merchant UPI payments
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
            Pay via PhonePe, Google Pay, or the store QR directly to the verified merchant account.
            We never ask for PINs or banking passwords.
          </p>
        </div>
      </section>
    </div>
  );
}
