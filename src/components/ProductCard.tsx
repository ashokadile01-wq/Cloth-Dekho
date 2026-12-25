import type { Product } from '../types';
import { formatINR } from '../lib/format';
import { ProductMedia } from './ProductMedia';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
}

export function ProductCard({ product, onSelect }: ProductCardProps) {
  const totalStock = product.sizes.reduce((sum, s) => sum + s.stock, 0);
  const availableSizes = product.sizes.filter((s) => s.stock > 0).map((s) => s.label);

  return (
    <article className="group flex h-full flex-col border border-slate-200 bg-white transition-colors hover:border-slate-300">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E3A5F]"
      >
        <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#F1F3F5]">
          <ProductMedia
            image={product.images[0]}
            graphicKey={product.graphicKey}
            alt={product.name}
            className="transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
          {totalStock === 0 && (
            <div className="absolute inset-x-0 bottom-0 bg-white/95 px-3 py-2 text-center text-xs font-medium text-red-800">
              Sold out
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="truncate">{product.category}</span>
            <span
              className={`shrink-0 ${
                totalStock === 0
                  ? 'font-medium text-red-800'
                  : totalStock <= 10
                  ? 'text-amber-800'
                  : 'text-slate-500'
              }`}
            >
              {totalStock === 0 ? 'Out of stock' : totalStock <= 10 ? 'Low stock' : 'In stock'}
            </span>
          </div>

          <h3 className="font-sans mt-1.5 line-clamp-2 text-sm font-semibold leading-snug text-slate-900 group-hover:text-[#1E3A5F] sm:text-base">
            {product.name}
          </h3>

          <div className="mt-auto pt-3">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-[15px] font-medium text-slate-900 tabular-nums">
                {formatINR(product.price)}
              </span>
              {product.compareAtPrice && product.compareAtPrice > product.price && (
                <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                  {formatINR(product.compareAtPrice)}
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-xs text-slate-500">
              {availableSizes.length > 0
                ? `Sizes: ${availableSizes.join(' · ')}`
                : 'Currently unavailable'}
            </p>
          </div>
        </div>
      </button>
    </article>
  );
}
