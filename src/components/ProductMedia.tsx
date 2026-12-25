import { useState } from 'react';
import { Shirt } from 'lucide-react';

interface ProductMediaProps {
  image?: string;
  graphicKey?: 'tee' | 'tote';
  alt: string;
  className?: string;
}

function StudioVectorTee() {
  return (
    <svg
      viewBox="0 0 300 400"
      className="h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width="300" height="400" fill="#F1F3F5" />
      <ellipse cx="150" cy="342" rx="76" ry="10" fill="#DFE3E8" />
      <path
        d="M108 86 L62 110 L36 168 L74 184 L88 156 L88 326 L212 326 L212 156 L226 184 L264 168 L238 110 L192 86 C181 102 167 109 150 109 C133 109 119 102 108 86 Z"
        fill="#FFFFFF"
        stroke="#CFD5DC"
        strokeWidth="2"
      />
      <path
        d="M108 86 C120 112 135 120 150 120 C165 120 180 112 192 86"
        fill="none"
        stroke="#CFD5DC"
        strokeWidth="2"
      />
      <path
        d="M114 90 C125 107 137 113 150 113 C163 113 175 107 186 90"
        fill="none"
        stroke="#E5E7EB"
        strokeWidth="4"
      />
      <line x1="88" y1="316" x2="212" y2="316" stroke="#E5E7EB" strokeWidth="1.5" strokeDasharray="3 3" />
      <line x1="88" y1="154" x2="72" y2="146" stroke="#E5E7EB" strokeWidth="1.5" />
      <line x1="212" y1="154" x2="228" y2="146" stroke="#E5E7EB" strokeWidth="1.5" />
      <text
        x="150"
        y="372"
        textAnchor="middle"
        fill="#6B7280"
        fontSize="11"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        Heavy Cotton Jersey · 240 GSM
      </text>
    </svg>
  );
}

function StudioVectorTote() {
  return (
    <svg
      viewBox="0 0 300 400"
      className="h-full w-full"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect width="300" height="400" fill="#F1F3F5" />
      <ellipse cx="150" cy="340" rx="82" ry="10" fill="#DFE3E8" />
      {/* Back strap */}
      <path
        d="M118 158 C118 90 182 90 182 158"
        fill="none"
        stroke="#1E3A5F"
        strokeWidth="12"
        strokeLinecap="round"
        opacity="0.82"
      />
      {/* Bag body */}
      <path
        d="M74 152 L226 152 L238 326 L62 326 Z"
        fill="#ECE8E1"
        stroke="#CFCAC0"
        strokeWidth="2"
      />
      {/* Front strap */}
      <path
        d="M108 154 C108 98 192 98 192 154"
        fill="none"
        stroke="#1E3A5F"
        strokeWidth="14"
        strokeLinecap="round"
      />
      <rect x="101" y="152" width="14" height="30" fill="#1E3A5F" />
      <rect x="185" y="152" width="14" height="30" fill="#1E3A5F" />
      <line x1="74" y1="168" x2="226" y2="168" stroke="#D5CFC5" strokeWidth="1.5" strokeDasharray="3 3" />
      <line x1="150" y1="226" x2="150" y2="262" stroke="#1E3A5F" strokeWidth="1" opacity="0.35" />
      <text
        x="150"
        y="246"
        textAnchor="middle"
        fill="#1E3A5F"
        fontSize="10"
        fontFamily="Fraunces, serif"
        letterSpacing="1.5"
      >
        KALA &amp; LOOM
      </text>
      <text
        x="150"
        y="372"
        textAnchor="middle"
        fill="#6B7280"
        fontSize="11"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        16 oz Organic Duck Canvas
      </text>
    </svg>
  );
}

export function ProductMedia({ image, graphicKey, alt, className = '' }: ProductMediaProps) {
  const [failed, setFailed] = useState(false);

  if (image && !failed) {
    return (
      <img
        src={image}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover object-center ${className}`}
      />
    );
  }

  if (graphicKey === 'tee') return <StudioVectorTee />;
  if (graphicKey === 'tote') return <StudioVectorTote />;

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-[#F1F3F5] p-6 text-center text-slate-500 ${className}`}
    >
      <Shirt className="mb-2 h-8 w-8 stroke-[1.25] text-slate-400" />
      <span className="max-w-[160px] text-xs font-medium text-slate-600">{alt}</span>
    </div>
  );
}
