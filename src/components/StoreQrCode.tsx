import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { buildUpiPaymentUri } from '../lib/format';

interface StoreQrCodeProps {
  qrCodeUrl?: string;
  merchantName: string;
  upiId: string;
  demoMode: boolean;
  amount?: number;
  orderId?: string;
  /** When true, generates a live scannable UPI QR with exact amount instead of the uploaded static image */
  preferDynamicUpi?: boolean;
  size?: number;
}

export function StoreQrCode({
  qrCodeUrl,
  merchantName,
  upiId,
  demoMode,
  amount,
  orderId,
  preferDynamicUpi = false,
  size = 196,
}: StoreQrCodeProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [generatedQr, setGeneratedQr] = useState<string>('');

  const shouldUseUploaded = Boolean(qrCodeUrl && !imgFailed && !preferDynamicUpi);
  const upiUri = buildUpiPaymentUri({
    upiId,
    merchantName,
    amount: amount && amount > 0 ? amount : 0,
    orderId,
    app: 'upi',
  });

  useEffect(() => {
    setImgFailed(false);
  }, [qrCodeUrl]);

  useEffect(() => {
    if (shouldUseUploaded || !upiId) return;
    let active = true;
    QRCode.toDataURL(upiUri, {
      width: size * 2,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((dataUrl) => {
        if (active) setGeneratedQr(dataUrl);
      })
      .catch(() => {
        if (active) setGeneratedQr('');
      });
    return () => {
      active = false;
    };
  }, [shouldUseUploaded, upiId, upiUri, size]);

  if (shouldUseUploaded) {
    return (
      <div className="inline-flex flex-col items-center border border-slate-200 bg-white p-3">
        <img
          src={qrCodeUrl}
          alt={`${merchantName} merchant payment QR code`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          style={{ width: size, height: size }}
          className="object-contain"
        />
        <div
          className={`mt-2 text-center text-[11px] font-semibold ${
            demoMode ? 'text-amber-900' : 'text-emerald-800'
          }`}
        >
          {demoMode ? 'Demo mode active — verify before paying' : 'Verified Merchant QR · Scan with PhonePe / GPay'}
        </div>
      </div>
    );
  }

  return (
    <div className="inline-flex flex-col items-center border border-slate-200 bg-white p-3">
      {generatedQr ? (
        <img
          src={generatedQr}
          alt={`Scannable UPI QR code for ${merchantName}`}
          style={{ width: size, height: size }}
          className="block"
        />
      ) : (
        <div
          style={{ width: size, height: size }}
          className="flex items-center justify-center bg-slate-50 text-xs text-slate-500"
        >
          Generating UPI QR...
        </div>
      )}
      <div
        className={`mt-2 text-center text-[11px] font-semibold ${
          demoMode ? 'text-amber-900' : 'text-emerald-800'
        }`}
      >
        {demoMode
          ? 'Demo UPI ID — replace in Admin Payments'
          : amount && amount > 0
          ? `Scan with PhonePe / GPay · Exact ₹${amount}`
          : 'Scan with PhonePe / GPay / Any UPI App'}
      </div>
    </div>
  );
}
