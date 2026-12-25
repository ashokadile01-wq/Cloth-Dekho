import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  FileText,
  Lock,
  LogOut,
  MessageSquare,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  Shield,
  ShoppingCart,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import {
  ORDER_STATUS_META,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatINR,
  getShippingReadinessMeta,
} from '../lib/format';
import {
  STANDARD_SIZES,
  type AuditLog,
  type ContactMessage,
  type Order,
  type OrderStatus,
  type PaymentSettings,
  type PaymentStatus,
  type Product,
  type SizeOption,
  type UserProfile,
  type UserRole,
} from '../types';
import { ProductMedia } from '../components/ProductMedia';
import { StoreQrCode } from '../components/StoreQrCode';
import { ShippingLabelModal } from '../components/ShippingLabelModal';

interface AdminViewProps {
  user: UserProfile | null;
  products: Product[];
  paymentSettings: PaymentSettings | null;
  onAuthChange: (user: UserProfile | null) => void;
  onProductsChanged: () => Promise<void>;
  onPaymentSettingsChanged: (settings: PaymentSettings) => void;
}

type AdminTab = 'overview' | 'products' | 'orders' | 'customers' | 'payments' | 'logs' | 'messages';

interface OverviewStats {
  totalProducts: number;
  totalOrders: number;
  totalCustomers: number;
  totalRevenue: number;
  pendingOrders: number;
  lowStockVariants: number;
  awaitingVerification: number;
}

const emptyProductForm = {
  id: '',
  sku: '',
  name: '',
  category: 'Shirts',
  price: '2490',
  compareAtPrice: '',
  description: '',
  fabric: '',
  fit: '',
  care: '',
  featured: true,
  isDemo: true,
  images: [] as string[],
  sizes: STANDARD_SIZES.map((label) => ({ label, stock: 10 })) as SizeOption[],
};

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export function AdminView({
  user,
  products,
  paymentSettings,
  onAuthChange,
  onProductsChanged,
  onPaymentSettingsChanged,
}: AdminViewProps) {
  const isStaff = Boolean(user && (user.role === 'admin' || user.role === 'manager'));
  const isAdmin = user?.role === 'admin';

  // Gate state
  const [setupStatus, setSetupStatus] = useState<{
    needsSetup: boolean;
    envConfigured: boolean;
    loading: boolean;
  }>({ needsSetup: false, envConfigured: false, loading: true });
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authMobile, setAuthMobile] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [tab, setTab] = useState<AdminTab>('overview');
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Product editor state
  const [editingProduct, setEditingProduct] = useState(false);
  const [productForm, setProductForm] = useState(emptyProductForm);
  const [customSizeLabel, setCustomSizeLabel] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [quickPriceId, setQuickPriceId] = useState<string | null>(null);
  const [quickPriceValue, setQuickPriceValue] = useState('');
  const [savingQuickPrice, setSavingQuickPrice] = useState(false);

  // Payment settings form
  const [payForm, setPayForm] = useState<PaymentSettings | null>(paymentSettings);
  const [uploadingQr, setUploadingQr] = useState(false);
  const [qrUrlInput, setQrUrlInput] = useState(paymentSettings?.qrCodeUrl || '');
  const [labelOrder, setLabelOrder] = useState<Order | null>(null);

  useEffect(() => {
    setPayForm(paymentSettings);
    setQrUrlInput(paymentSettings?.qrCodeUrl || '');
  }, [paymentSettings]);

  useEffect(() => {
    if (isStaff) return;
    apiFetch<{ needsSetup: boolean; envConfigured: boolean }>('/api/auth/admin/status')
      .then((res) => {
        setSetupStatus({
          needsSetup: res.needsSetup,
          envConfigured: res.envConfigured,
          loading: false,
        });
      })
      .catch(() => {
        setSetupStatus({ needsSetup: false, envConfigured: false, loading: false });
      });
  }, [isStaff]);

  const loadAdminData = async () => {
    if (!isStaff) return;
    try {
      const [ov, ord, cust, logs, msgs] = await Promise.all([
        apiFetch<{ stats: OverviewStats }>('/api/admin/overview'),
        apiFetch<{ orders: Order[] }>('/api/admin/orders'),
        apiFetch<{ customers: UserProfile[] }>('/api/admin/customers'),
        apiFetch<{ auditLogs: AuditLog[] }>('/api/admin/audit-logs'),
        apiFetch<{ messages: ContactMessage[] }>('/api/admin/messages'),
      ]);
      setStats(ov.stats);
      setOrders(ord.orders);
      setCustomers(cust.customers);
      setAuditLogs(logs.auditLogs);
      setMessages(msgs.messages);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Unable to load admin data.' });
    }
  };

  useEffect(() => {
    if (isStaff) {
      loadAdminData();
    }
  }, [isStaff]);

  const handleFirstRunSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/admin/setup', {
        method: 'POST',
        body: JSON.stringify({
          name: authName,
          email: authEmail,
          mobile: authMobile,
          password: authPassword,
        }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to set up admin account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email: authEmail, password: authPassword }),
      });
      setAuthToken(res.token);
      onAuthChange(res.user);
    } catch (err: any) {
      setAuthError(err?.message || 'Invalid admin credentials.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    onAuthChange(null);
  };

  // Product editor helpers
  const startNewProduct = () => {
    setProductForm({
      ...emptyProductForm,
      images: [],
      sizes: STANDARD_SIZES.map((label) => ({ label, stock: 10 })),
    });
    setEditingProduct(true);
    setBanner(null);
  };

  const startEditProduct = (p: Product) => {
    setProductForm({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      price: String(p.price),
      compareAtPrice: p.compareAtPrice ? String(p.compareAtPrice) : '',
      description: p.description,
      fabric: p.fabric,
      fit: p.fit,
      care: p.care,
      featured: p.featured,
      isDemo: p.isDemo,
      images: [...p.images],
      sizes: p.sizes.map((s) => ({ ...s })),
    });
    setEditingProduct(true);
    setBanner(null);
  };

  const handleProductPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setBanner(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, purpose: 'product' }),
      });
      setProductForm((prev) => ({
        ...prev,
        images: [...prev.images, res.url].slice(0, 6),
      }));
      setBanner({ type: 'success', text: 'Product photo uploaded securely.' });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Upload failed (PNG, JPEG, WebP under 2 MB).' });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const addCustomSize = () => {
    const label = customSizeLabel.trim().toUpperCase();
    if (!label) return;
    if (productForm.sizes.some((s) => s.label.toUpperCase() === label)) {
      setCustomSizeLabel('');
      return;
    }
    setProductForm((prev) => ({
      ...prev,
      sizes: [...prev.sizes, { label, stock: 0 }],
    }));
    setCustomSizeLabel('');
  };

  const saveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setBanner(null);
    const parsedPrice = Math.round(Number(productForm.price));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setBanner({ type: 'error', text: 'Please enter a valid positive price in INR.' });
      return;
    }
    const compareRaw = productForm.compareAtPrice.trim();
    const parsedCompare = compareRaw ? Math.round(Number(compareRaw)) : undefined;
    try {
      const payload = {
        ...productForm,
        price: parsedPrice,
        compareAtPrice:
          parsedCompare && Number.isFinite(parsedCompare) && parsedCompare > 0
            ? parsedCompare
            : null,
      };
      if (productForm.id) {
        await apiFetch(`/api/admin/products/${productForm.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: `Updated "${productForm.name}" (${formatINR(parsedPrice)}).` });
      } else {
        await apiFetch('/api/admin/products', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setBanner({ type: 'success', text: `Added "${productForm.name}" (${formatINR(parsedPrice)}).` });
      }
      setEditingProduct(false);
      await onProductsChanged();
      await loadAdminData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not save product.' });
    }
  };

  const startQuickPriceEdit = (product: Product) => {
    setQuickPriceId(product.id);
    setQuickPriceValue(String(product.price));
    setBanner(null);
  };

  const cancelQuickPriceEdit = () => {
    setQuickPriceId(null);
    setQuickPriceValue('');
  };

  const saveQuickPrice = async (product: Product) => {
    const parsedPrice = Math.round(Number(quickPriceValue));
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setBanner({ type: 'error', text: 'Please enter a valid positive price in INR.' });
      return;
    }
    setSavingQuickPrice(true);
    setBanner(null);
    try {
      await apiFetch(`/api/admin/products/${product.id}/price`, {
        method: 'PATCH',
        body: JSON.stringify({ price: parsedPrice }),
      });
      setQuickPriceId(null);
      setQuickPriceValue('');
      setBanner({
        type: 'success',
        text: `Updated cost for "${product.name}" to ${formatINR(parsedPrice)}.`,
      });
      await onProductsChanged();
      await loadAdminData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not update product price.' });
    } finally {
      setSavingQuickPrice(false);
    }
  };

  const deleteProduct = async (product: Product) => {
    if (!isAdmin) return;
    setBanner(null);
    try {
      await apiFetch(`/api/admin/products/${product.id}`, { method: 'DELETE' });
      setBanner({ type: 'success', text: `Removed "${product.name}".` });
      await onProductsChanged();
      await loadAdminData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to delete product.' });
    }
  };

  const updateOrder = async (
    orderId: string,
    patch: { orderStatus?: OrderStatus; paymentStatus?: PaymentStatus; note?: string }
  ) => {
    setBanner(null);
    try {
      await apiFetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setBanner({ type: 'success', text: `Order ${orderId} updated.` });
      await loadAdminData();
      await onProductsChanged();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update order.' });
    }
  };

  const updateRole = async (userId: string, role: UserRole) => {
    setBanner(null);
    try {
      await apiFetch(`/api/admin/customers/${userId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setBanner({ type: 'success', text: `Updated user role to ${role}.` });
      await loadAdminData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update role.' });
    }
  };

  const persistPaymentSettings = async (
    nextSettings: PaymentSettings,
    successText: string
  ) => {
    const res = await apiFetch<{ paymentSettings: PaymentSettings }>(
      '/api/admin/payment-settings',
      {
        method: 'PUT',
        body: JSON.stringify(nextSettings),
      }
    );
    setPayForm(res.paymentSettings);
    setQrUrlInput(res.paymentSettings.qrCodeUrl || '');
    onPaymentSettingsChanged(res.paymentSettings);
    setBanner({ type: 'success', text: successText });
    await loadAdminData();
  };

  const handleQrUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !payForm) return;
    setUploadingQr(true);
    setBanner(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await apiFetch<{ url: string }>('/api/admin/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, purpose: 'qr' }),
      });
      const updated: PaymentSettings = { ...payForm, qrCodeUrl: res.url };
      await persistPaymentSettings(
        updated,
        'New payment QR code uploaded and published live to checkout.'
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'QR upload failed.' });
    } finally {
      setUploadingQr(false);
      e.target.value = '';
    }
  };

  const handleApplyQrUrl = async () => {
    if (!payForm || !isAdmin) return;
    const trimmed = qrUrlInput.trim();
    if (!trimmed) {
      setBanner({ type: 'error', text: 'Paste an HTTPS or /uploads/ QR image URL first.' });
      return;
    }
    setUploadingQr(true);
    setBanner(null);
    try {
      await persistPaymentSettings(
        { ...payForm, qrCodeUrl: trimmed },
        'Store payment QR code URL updated and live at checkout.'
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Unable to update QR code URL.' });
    } finally {
      setUploadingQr(false);
    }
  };

  const handleResetDemoQr = async () => {
    if (!payForm || !isAdmin) return;
    setUploadingQr(true);
    setBanner(null);
    try {
      await persistPaymentSettings(
        { ...payForm, qrCodeUrl: '' },
        'Reset store payment QR code back to the demo placeholder.'
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Unable to reset QR code.' });
    } finally {
      setUploadingQr(false);
    }
  };

  const savePaymentSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!payForm) return;
    setBanner(null);
    try {
      await persistPaymentSettings(payForm, 'Store payment settings saved.');
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Unable to save payment settings.' });
    }
  };

  // Protected Login / First-Run Setup Gate
  if (!isStaff) {
    return (
      <section className="mx-auto max-w-md px-4 py-14">
        <div className="border border-slate-200 bg-white p-6 sm:p-8">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1E3A5F]">
            <Shield className="h-4 w-4" aria-hidden="true" />
            <span>Authorized Store Management</span>
          </div>
          <h1 className="font-display mt-2 text-3xl font-normal text-slate-900">
            {setupStatus.loading
              ? 'Admin Panel'
              : setupStatus.needsSetup
              ? 'Set up owner account'
              : 'Admin Sign In'}
          </h1>

          {user && user.role === 'customer' && (
            <div className="mt-4 border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              You are currently signed in as a customer ({user.email}). Please sign in with an
              authorized admin or manager account to access store management.
            </div>
          )}

          {setupStatus.needsSetup ? (
            <>
              <p className="mt-2 text-sm text-slate-600">
                No admin account has been configured yet. Create the store owner&apos;s primary
                admin login below. This one-time setup locks immediately once submitted.
              </p>
              {authError && (
                <div role="alert" className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {authError}
                </div>
              )}
              <form onSubmit={handleFirstRunSetup} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Owner name</label>
                  <input
                    type="text"
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Store Owner"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Admin email</label>
                  <input
                    type="email"
                    required
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="owner@yourstore.com"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Mobile number</label>
                  <input
                    type="tel"
                    required
                    value={authMobile}
                    onChange={(e) => setAuthMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Choose admin password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    autoComplete="new-password"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[46px] w-full bg-[#1E3A5F] px-4 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60"
                >
                  {authBusy ? 'Creating admin account...' : 'Claim Admin Access'}
                </button>
              </form>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm text-slate-600">
                Sign in with your authorized admin or manager credentials
                {setupStatus.envConfigured ? ' (server passcode override active).' : '.'}
              </p>
              {authError && (
                <div role="alert" className="mt-4 border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {authError}
                </div>
              )}
              <form onSubmit={handleAdminLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Admin email {setupStatus.envConfigured ? '(optional with passcode)' : ''}
                  </label>
                  <input
                    type="email"
                    required={!setupStatus.envConfigured}
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="owner@yourstore.com"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Password / Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    autoComplete="current-password"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="min-h-[46px] w-full bg-[#1E3A5F] px-4 text-sm font-semibold text-white hover:bg-[#162C49] disabled:opacity-60"
                >
                  {authBusy ? 'Signing in...' : 'Sign in to Admin'}
                </button>
              </form>
            </>
          )}

          <div className="mt-5 flex items-start gap-2 border-t border-slate-200 pt-4 text-xs text-slate-500">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <p>
              Protected by server-side password verification, role-based access control, and an
              audit log of every change.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const tabs: { id: AdminTab; label: string; icon: any }[] = [
    { id: 'overview', label: 'Overview', icon: Shield },
    { id: 'products', label: `Products (${products.length})`, icon: Package },
    { id: 'orders', label: `Orders (${orders.length})`, icon: ShoppingCart },
    { id: 'customers', label: `Customers (${customers.length})`, icon: Users },
    { id: 'payments', label: 'Payments & QR', icon: QrCode },
    { id: 'logs', label: 'Audit Log', icon: FileText },
    { id: 'messages', label: `Inbox (${messages.length})`, icon: MessageSquare },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Signed in as {user?.email} · Role: {user?.role.toUpperCase()}
          </p>
          <h1 className="font-display mt-1 text-3xl font-normal text-slate-900">
            Store Admin Panel
          </h1>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex min-h-[40px] items-center gap-2 border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>

      {/* Tab Bar */}
      <div className="mt-5 flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-3">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setBanner(null);
            }}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap px-3.5 text-sm font-medium transition-colors ${
              tab === id
                ? 'bg-[#1E3A5F] text-white'
                : 'bg-white text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-50'
            }`}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {banner && (
        <div
          role={banner.type === 'error' ? 'alert' : 'status'}
          className={`mt-5 border px-4 py-3 text-sm ${
            banner.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="mt-6 space-y-8">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Verified revenue (Paid)</p>
              <p className="font-mono mt-2 text-2xl font-medium text-slate-900 tabular-nums">
                {formatINR(stats?.totalRevenue ?? 0)}
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Total orders</p>
              <p className="font-mono mt-2 text-2xl font-medium text-slate-900 tabular-nums">
                {stats?.totalOrders ?? 0}
              </p>
              <p className="mt-1 text-xs text-slate-500 tabular-nums">
                {stats?.pendingOrders ?? 0} active · {stats?.awaitingVerification ?? 0} awaiting QR check
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Products &amp; low stock</p>
              <p className="font-mono mt-2 text-2xl font-medium text-slate-900 tabular-nums">
                {stats?.totalProducts ?? products.length}
              </p>
              <p className="mt-1 text-xs text-amber-800 tabular-nums">
                {stats?.lowStockVariants ?? 0} size variant(s) at 1–5 left
              </p>
            </div>
            <div className="border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">Registered customers</p>
              <p className="font-mono mt-2 text-2xl font-medium text-slate-900 tabular-nums">
                {stats?.totalCustomers ?? 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="border border-slate-200 bg-white p-6 lg:col-span-8">
              <h2 className="font-sans text-base font-semibold text-slate-900">
                Recent admin activity
              </h2>
              <div className="mt-4 divide-y divide-slate-200">
                {auditLogs.slice(0, 6).map((log) => (
                  <div key={log.id} className="flex flex-col justify-between gap-1 py-3 text-sm sm:flex-row">
                    <div>
                      <span className="font-medium text-slate-900">{log.summary}</span>
                      <p className="text-xs text-slate-500">
                        {log.actorEmail} ({log.actorRole}) · {log.action}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-slate-500">
                      {formatDateTime(log.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {paymentSettings && (
              <div className="flex flex-col items-center justify-between border border-slate-200 bg-white p-6 text-center lg:col-span-4">
                <div>
                  <h2 className="font-sans text-base font-semibold text-slate-900">
                    Active payment QR
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {paymentSettings.qrCodeUrl ? 'Custom merchant QR live' : 'Demo placeholder QR'}
                  </p>
                </div>
                <div className="my-4">
                  <StoreQrCode
                    qrCodeUrl={paymentSettings.qrCodeUrl}
                    merchantName={paymentSettings.merchantName}
                    upiId={paymentSettings.upiId}
                    demoMode={paymentSettings.demoMode}
                    size={132}
                  />
                </div>
                <div className="w-full">
                  <p className="truncate font-mono text-xs text-slate-600">
                    {paymentSettings.upiId}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setTab('payments');
                      setBanner(null);
                    }}
                    className="mt-3 min-h-[40px] w-full bg-[#1E3A5F] px-4 text-sm font-medium text-white hover:bg-[#162C49]"
                  >
                    {isAdmin ? 'Change QR Code' : 'View Payment Settings'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PRODUCTS */}
      {tab === 'products' && (
        <div className="mt-6">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Add or edit clothing items, upload photos, customize size options (XS–XXL or custom),
              and update stock counts.
            </p>
            {!editingProduct && (
              <button
                type="button"
                onClick={startNewProduct}
                className="inline-flex min-h-[42px] items-center gap-2 bg-[#1E3A5F] px-4 text-sm font-semibold text-white hover:bg-[#162C49]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add product</span>
              </button>
            )}
          </div>

          {editingProduct ? (
            <form onSubmit={saveProduct} className="border border-slate-200 bg-white p-5 sm:p-6">
              <h2 className="font-sans text-lg font-semibold text-slate-900">
                {productForm.id ? 'Edit product' : 'New product'}
              </h2>
              <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Product name</label>
                  <input
                    type="text"
                    required
                    value={productForm.name}
                    onChange={(e) => setProductForm({ ...productForm, name: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">SKU</label>
                  <input
                    type="text"
                    value={productForm.sku}
                    onChange={(e) => setProductForm({ ...productForm, sku: e.target.value })}
                    placeholder="KL-SH-105"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Category</label>
                  <input
                    type="text"
                    required
                    value={productForm.category}
                    onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="product-price" className="block text-xs font-medium text-slate-700">
                    Price / Cost (INR ₹)
                  </label>
                  <div className="mt-1 flex min-h-[42px] items-center border border-slate-300 bg-white focus-within:border-[#1E3A5F]">
                    <span className="pl-3 pr-1.5 font-mono text-sm text-slate-500">₹</span>
                    <input
                      id="product-price"
                      type="number"
                      min={1}
                      step="1"
                      inputMode="numeric"
                      required
                      value={productForm.price}
                      onChange={(e) =>
                        setProductForm({ ...productForm, price: e.target.value })
                      }
                      placeholder="e.g. 2490"
                      className="min-h-[40px] w-full pr-3 font-mono text-sm tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="product-compare-price" className="block text-xs font-medium text-slate-700">
                    Compare-at / MRP (optional)
                  </label>
                  <div className="mt-1 flex min-h-[42px] items-center border border-slate-300 bg-white focus-within:border-[#1E3A5F]">
                    <span className="pl-3 pr-1.5 font-mono text-sm text-slate-500">₹</span>
                    <input
                      id="product-compare-price"
                      type="number"
                      min={0}
                      step="1"
                      inputMode="numeric"
                      value={productForm.compareAtPrice}
                      onChange={(e) =>
                        setProductForm({ ...productForm, compareAtPrice: e.target.value })
                      }
                      placeholder="Leave blank if no MRP"
                      className="min-h-[40px] w-full pr-3 font-mono text-sm tabular-nums focus:outline-none"
                    />
                  </div>
                  {(() => {
                    const priceNum = Math.round(Number(productForm.price));
                    const mrpNum = Math.round(Number(productForm.compareAtPrice));
                    if (Number.isFinite(priceNum) && priceNum > 0 && Number.isFinite(mrpNum) && mrpNum > priceNum) {
                      const pct = Math.round(((mrpNum - priceNum) / mrpNum) * 100);
                      return (
                        <p className="mt-1 text-[11px] font-medium text-emerald-700 tabular-nums">
                          Shows {formatINR(mrpNum - priceNum)} off ({pct}% discount)
                        </p>
                      );
                    }
                    return null;
                  })()}
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-medium text-slate-700">Description</label>
                  <textarea
                    required
                    rows={3}
                    value={productForm.description}
                    onChange={(e) =>
                      setProductForm({ ...productForm, description: e.target.value })
                    }
                    className="mt-1 w-full border border-slate-300 p-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Fabric</label>
                  <input
                    type="text"
                    value={productForm.fabric}
                    onChange={(e) => setProductForm({ ...productForm, fabric: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Fit</label>
                  <input
                    type="text"
                    value={productForm.fit}
                    onChange={(e) => setProductForm({ ...productForm, fit: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Care</label>
                  <input
                    type="text"
                    value={productForm.care}
                    onChange={(e) => setProductForm({ ...productForm, care: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              {/* Photos */}
              <div className="mt-6 border-t border-slate-200 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="text-sm font-semibold text-slate-900">
                    Product photos ({productForm.images.length}/6)
                  </label>
                  <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload photo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingPhoto}
                      onChange={handleProductPhotoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                {productForm.images.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-3">
                    {productForm.images.map((img, i) => (
                      <div key={`${img}-${i}`} className="relative h-24 w-20 bg-[#F1F3F5]">
                        <ProductMedia image={img} alt={`Product preview ${i + 1}`} />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              images: prev.images.filter((_, idx) => idx !== i),
                            }))
                          }
                          aria-label="Remove photo"
                          className="absolute right-1 top-1 bg-white/90 p-1 text-red-700 hover:bg-white"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Size Options & Stock */}
              <div className="mt-6 border-t border-slate-200 pt-5">
                <h3 className="font-sans text-sm font-semibold text-slate-900">
                  Size options &amp; stock counts
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {productForm.sizes.map((s, idx) => (
                    <div key={`${s.label}-${idx}`} className="border border-slate-200 p-3">
                      <div className="flex items-center justify-between">
                        <input
                          type="text"
                          value={s.label}
                          onChange={(e) => {
                            const next = [...productForm.sizes];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setProductForm({ ...productForm, sizes: next });
                          }}
                          className="w-16 text-xs font-semibold text-slate-900 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setProductForm((prev) => ({
                              ...prev,
                              sizes: prev.sizes.filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label={`Remove size ${s.label}`}
                          className="text-slate-400 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <label className="mt-2 block text-[11px] text-slate-500">Stock</label>
                      <input
                        type="number"
                        min={0}
                        value={s.stock}
                        onChange={(e) => {
                          const next = [...productForm.sizes];
                          next[idx] = { ...next[idx], stock: Math.max(0, Number(e.target.value)) };
                          setProductForm({ ...productForm, sizes: next });
                        }}
                        className="mt-1 min-h-[36px] w-full border border-slate-300 px-2 font-mono text-xs tabular-nums"
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={customSizeLabel}
                    onChange={(e) => setCustomSizeLabel(e.target.value)}
                    placeholder="Add custom size (e.g. 3XL, Free)"
                    className="min-h-[38px] w-56 border border-slate-300 px-3 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addCustomSize}
                    className="min-h-[38px] border border-slate-300 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                  >
                    Add size
                  </button>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-5 text-sm text-slate-700">
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.featured}
                    onChange={(e) => setProductForm({ ...productForm, featured: e.target.checked })}
                    className="h-4 w-4 accent-[#1E3A5F]"
                  />
                  Highlight at top of catalogue
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={productForm.isDemo}
                    onChange={(e) => setProductForm({ ...productForm, isDemo: e.target.checked })}
                    className="h-4 w-4 accent-[#1E3A5F]"
                  />
                  Label as demo product
                </label>
              </div>

              <div className="mt-6 flex gap-3 border-t border-slate-200 pt-5">
                <button
                  type="submit"
                  className="min-h-[42px] bg-[#1E3A5F] px-6 text-sm font-semibold text-white hover:bg-[#162C49]"
                >
                  Save product
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProduct(false)}
                  className="min-h-[42px] border border-slate-300 px-5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="overflow-x-auto border border-slate-200 bg-white">
              <table className="w-full min-w-[700px] divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Price</th>
                    <th className="px-4 py-3">Sizes &amp; Stock</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {products.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-14 w-11 shrink-0 overflow-hidden bg-[#F1F3F5]">
                            <ProductMedia
                              image={p.images[0]}
                              graphicKey={p.graphicKey}
                              alt={p.name}
                            />
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">{p.name}</p>
                            <p className="font-mono text-xs text-slate-500">
                              {p.sku}
                              {p.isDemo ? ' · Demo' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{p.category}</td>
                      <td className="px-4 py-3 font-mono font-medium tabular-nums">
                        {quickPriceId === p.id ? (
                          <div className="flex items-center gap-1.5">
                            <div className="flex min-h-[36px] w-28 items-center border border-[#1E3A5F] bg-white">
                              <span className="pl-2 pr-1 text-xs text-slate-500">₹</span>
                              <input
                                type="number"
                                min={1}
                                step="1"
                                inputMode="numeric"
                                autoFocus
                                aria-label={`New cost for ${p.name}`}
                                value={quickPriceValue}
                                onChange={(e) => setQuickPriceValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    saveQuickPrice(p);
                                  } else if (e.key === 'Escape') {
                                    cancelQuickPriceEdit();
                                  }
                                }}
                                className="min-h-[34px] w-full pr-2 text-xs tabular-nums focus:outline-none"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={savingQuickPrice}
                              onClick={() => saveQuickPrice(p)}
                              aria-label="Save new cost"
                              className="inline-flex h-9 w-9 items-center justify-center bg-[#1E3A5F] text-white hover:bg-[#162C49] disabled:opacity-60"
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelQuickPriceEdit}
                              aria-label="Cancel price edit"
                              className="inline-flex h-9 w-9 items-center justify-center border border-slate-300 text-slate-600 hover:bg-slate-50"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => startQuickPriceEdit(p)}
                            title="Click to edit cost"
                            className="group inline-flex min-h-[36px] items-center gap-1.5 text-left hover:text-[#1E3A5F]"
                          >
                            <span>{formatINR(p.price)}</span>
                            {p.compareAtPrice && p.compareAtPrice > p.price && (
                              <span className="text-xs font-normal text-slate-400 line-through">
                                {formatINR(p.compareAtPrice)}
                              </span>
                            )}
                            <Pencil
                              className="h-3.5 w-3.5 text-slate-400 transition-colors group-hover:text-[#1E3A5F]"
                              aria-hidden="true"
                            />
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600 tabular-nums">
                        {p.sizes.map((s) => `${s.label}:${s.stock}`).join(' · ')}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEditProduct(p)}
                          className="mr-3 text-xs font-medium text-[#1E3A5F] hover:underline"
                        >
                          Edit
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => deleteProduct(p)}
                            className="text-xs font-medium text-red-700 hover:underline"
                          >
                            Delete
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ORDERS */}
      {tab === 'orders' && (
        <div className="mt-6 space-y-4">
          {orders.length === 0 ? (
            <div className="border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500">
              No orders have been placed yet.
            </div>
          ) : (
            orders.map((order) => (
              <div key={order.id} className="border border-slate-200 bg-white p-5">
                <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 lg:flex-row lg:items-center">
                  <div>
                    <p className="font-mono text-base font-semibold text-slate-900">
                      {order.id}{' '}
                      <span className="font-sans text-xs font-normal text-slate-500">
                        · {formatDateTime(order.createdAt)}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {order.customerName} ({order.customerEmail} · {order.customerMobile})
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {PAYMENT_METHOD_LABEL[order.paymentMethod]}
                      {order.gatewayProvider ? ` · ${order.gatewayProvider}` : ''}
                      {order.gatewayTransactionRef
                        ? ` · Txn ${order.gatewayTransactionRef}`
                        : order.paymentReference
                        ? ` · Ref ${order.paymentReference}`
                        : ''}
                    </p>
                    {order.gatewayOrderId && (
                      <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                        Gateway Order: {order.gatewayOrderId}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-500">Order status</label>
                      <select
                        value={order.orderStatus}
                        onChange={(e) =>
                          updateOrder(order.id, { orderStatus: e.target.value as OrderStatus })
                        }
                        className="mt-0.5 min-h-[36px] border border-slate-300 bg-white px-2.5 text-xs font-medium"
                      >
                        {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500">Payment status</label>
                      <select
                        value={order.paymentStatus}
                        onChange={(e) =>
                          updateOrder(order.id, { paymentStatus: e.target.value as PaymentStatus })
                        }
                        className="mt-0.5 min-h-[36px] border border-slate-300 bg-white px-2.5 text-xs font-medium"
                      >
                        {Object.entries(PAYMENT_STATUS_META).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="pl-2 text-right">
                      <p className="text-[11px] text-slate-500">Total</p>
                      <p className="font-mono text-base font-semibold tabular-nums">
                        {formatINR(order.total)}
                      </p>
                    </div>
                    {order.paymentStatus !== 'paid_demo' &&
                      order.paymentStatus !== 'refunded' &&
                      order.orderStatus !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() =>
                            updateOrder(order.id, {
                              paymentStatus: 'paid_demo',
                              orderStatus:
                                order.orderStatus === 'placed' ? 'confirmed' : order.orderStatus,
                              note: 'Payment received (OK) — order is ready to ship.',
                            })
                          }
                          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Mark Paid (OK)</span>
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() => setLabelOrder(order)}
                      className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 border border-slate-900 bg-white px-3 text-xs font-semibold text-slate-900 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Print Label</span>
                    </button>
                  </div>
                </div>

                {(() => {
                  const shipMeta = getShippingReadinessMeta(
                    order.paymentStatus,
                    order.orderStatus,
                    order.paymentMethod
                  );
                  return (
                    <div className={`mt-3 border px-3.5 py-2 text-xs font-medium ${shipMeta.className}`}>
                      {shipMeta.message}
                    </div>
                  );
                })()}

                <div className="mt-3 grid grid-cols-1 gap-4 text-xs md:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-700">Items</p>
                    <ul className="mt-1 space-y-1 text-slate-600">
                      {order.items.map((item) => (
                        <li key={`${item.productId}-${item.size}`}>
                          {item.name} · Size {item.size} × {item.quantity} ({formatINR(item.unitPrice)})
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-700">Delivery address</p>
                    <p className="mt-1 text-slate-600">
                      {order.shippingAddress.recipientName}, {order.shippingAddress.line1}
                      {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''},{' '}
                      {order.shippingAddress.city}, {order.shippingAddress.state} —{' '}
                      {order.shippingAddress.pincode}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* CUSTOMERS & ROLES */}
      {tab === 'customers' && (
        <div className="mt-6 overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[680px] divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email &amp; Mobile</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Addresses</th>
                <th className="px-4 py-3">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {customers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-500">
                    No registered users yet.
                  </td>
                </tr>
              ) : (
                customers.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>{c.email}</p>
                      <p className="text-slate-500">{c.mobile}</p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {c.orderCount ?? 0}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {c.addresses.length}
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin ? (
                        <select
                          value={c.role}
                          onChange={(e) => updateRole(c.id, e.target.value as UserRole)}
                          className="min-h-[34px] border border-slate-300 bg-white px-2 text-xs font-medium"
                        >
                          <option value="customer">customer</option>
                          <option value="manager">manager</option>
                          <option value="admin">admin</option>
                        </select>
                      ) : (
                        <span className="text-xs font-medium text-slate-700">{c.role}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PAYMENT SETTINGS & QR */}
      {tab === 'payments' && payForm && (
        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Prominent QR Code Manager */}
          <div className="border border-slate-200 bg-white p-6 lg:col-span-5">
            <div className="text-center">
              <h2 className="font-sans text-base font-semibold text-slate-900">
                Change Store Payment QR Code
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                {payForm.qrCodeUrl
                  ? 'Custom merchant QR is active on checkout.'
                  : 'Currently showing the demo placeholder QR.'}
              </p>
              <div className="mt-5 flex justify-center">
                <StoreQrCode
                  qrCodeUrl={payForm.qrCodeUrl}
                  merchantName={payForm.merchantName}
                  upiId={payForm.upiId}
                  demoMode={payForm.demoMode}
                  size={196}
                />
              </div>
              <p className="mt-3 text-xs font-medium text-slate-800">{payForm.merchantName}</p>
              <p className="font-mono text-xs text-slate-500">{payForm.upiId}</p>
            </div>

            {isAdmin ? (
              <div className="mt-6 space-y-4 border-t border-slate-200 pt-5">
                <label className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 bg-[#1E3A5F] px-5 text-sm font-semibold text-white hover:bg-[#162C49]">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>{uploadingQr ? 'Saving QR...' : 'Upload & Publish New QR Image'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingQr}
                    onChange={handleQrUpload}
                    className="sr-only"
                  />
                </label>
                <p className="text-center text-[11px] text-slate-500">
                  PNG, JPEG, or WebP under 2 MB · Saves immediately to checkout
                </p>

                <div className="border-t border-slate-100 pt-4">
                  <label className="block text-xs font-medium text-slate-700">
                    Or paste a QR image URL (HTTPS)
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="url"
                      value={qrUrlInput}
                      onChange={(e) => setQrUrlInput(e.target.value)}
                      placeholder="https://example.com/merchant-qr.png"
                      className="min-h-[40px] flex-1 border border-slate-300 px-3 text-xs focus:border-[#1E3A5F] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={uploadingQr}
                      onClick={handleApplyQrUrl}
                      className="min-h-[40px] shrink-0 border border-slate-900 px-3.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Apply
                    </button>
                  </div>
                </div>

                {payForm.qrCodeUrl && (
                  <button
                    type="button"
                    disabled={uploadingQr}
                    onClick={handleResetDemoQr}
                    className="w-full py-1 text-center text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
                  >
                    Reset to default demo QR
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-5 border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Only authorized admins can change the store payment QR code.
              </div>
            )}
          </div>

          <form
            onSubmit={savePaymentSettings}
            className="space-y-5 border border-slate-200 bg-white p-6 lg:col-span-7"
          >
            <div>
              <h2 className="font-sans text-base font-semibold text-slate-900">
                Merchant payment settings
              </h2>
              <p className="mt-1 text-xs text-slate-600">
                Customer payments are routed strictly to the store owner&apos;s verified merchant
                account. Never enter or request UPI PINs, card PINs, or banking passwords.
              </p>
            </div>

            {!isAdmin && (
              <div className="border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                Read-only for managers. Only authorized admins can modify payment settings or QR
                codes.
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Merchant name</label>
                <input
                  type="text"
                  required
                  disabled={!isAdmin}
                  value={payForm.merchantName}
                  onChange={(e) => setPayForm({ ...payForm, merchantName: e.target.value })}
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Merchant UPI ID</label>
                <input
                  type="text"
                  required
                  disabled={!isAdmin}
                  value={payForm.upiId}
                  onChange={(e) => setPayForm({ ...payForm, upiId: e.target.value })}
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Verified merchant notice shown at checkout
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={payForm.verifiedMerchantLabel}
                  onChange={(e) =>
                    setPayForm({ ...payForm, verifiedMerchantLabel: e.target.value })
                  }
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm disabled:bg-slate-50"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">
                  Payment instructions for customers
                </label>
                <textarea
                  rows={3}
                  disabled={!isAdmin}
                  value={payForm.instructions}
                  onChange={(e) => setPayForm({ ...payForm, instructions: e.target.value })}
                  className="mt-1 w-full border border-slate-300 p-3 text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Free shipping threshold (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={payForm.freeShippingThreshold}
                  onChange={(e) =>
                    setPayForm({ ...payForm, freeShippingThreshold: Number(e.target.value) })
                  }
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Flat shipping fee (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={!isAdmin}
                  value={payForm.flatShippingFee}
                  onChange={(e) =>
                    setPayForm({ ...payForm, flatShippingFee: Number(e.target.value) })
                  }
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 border-t border-slate-200 pt-4 text-sm text-slate-700">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.phonePeEnabled}
                  onChange={(e) => setPayForm({ ...payForm, phonePeEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                PhonePe enabled
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.gpayEnabled}
                  onChange={(e) => setPayForm({ ...payForm, gpayEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Google Pay enabled
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.paytmEnabled !== false}
                  onChange={(e) => setPayForm({ ...payForm, paytmEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Paytm enabled
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.upiQrEnabled}
                  onChange={(e) => setPayForm({ ...payForm, upiQrEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Store QR enabled
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.codEnabled !== false}
                  onChange={(e) => setPayForm({ ...payForm, codEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Cash on Delivery (COD)
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.cardEnabled !== false}
                  onChange={(e) => setPayForm({ ...payForm, cardEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Debit / Credit Cards
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.netbankingEnabled !== false}
                  onChange={(e) => setPayForm({ ...payForm, netbankingEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Net Banking / Wallets
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!isAdmin}
                  checked={payForm.demoMode}
                  onChange={(e) => setPayForm({ ...payForm, demoMode: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Demo mode banner
              </label>
            </div>

            {payForm.codEnabled !== false && (
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-slate-700">
                  Max Cash on Delivery (COD) order value (INR)
                </label>
                <input
                  type="number"
                  min={0}
                  step={500}
                  disabled={!isAdmin}
                  value={payForm.codMaxAmount ?? 10000}
                  onChange={(e) =>
                    setPayForm({
                      ...payForm,
                      codMaxAmount: Math.max(0, Math.round(Number(e.target.value) || 0)),
                    })
                  }
                  className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-sm disabled:bg-slate-50"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Set 0 for no maximum COD limit.
                </p>
              </div>
            )}

            <div className="border-t border-slate-200 pt-5">
              <h3 className="font-sans text-sm font-semibold text-slate-900">
                Payment gateway integration (PhonePe &amp; Google Pay)
              </h3>
              <p className="mt-1 text-xs text-slate-600">
                Secret keys are never stored in browser settings or exposed to shoppers. Add API
                secrets in <strong>Settings → Secrets</strong> (server environment variables) for
                automatic webhook and API verification.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Active gateway</label>
                  <select
                    disabled={!isAdmin}
                    value={payForm.gatewayProvider || 'upi_direct'}
                    onChange={(e) =>
                      setPayForm({
                        ...payForm,
                        gatewayProvider: e.target.value as 'razorpay' | 'phonepe_pg' | 'upi_direct',
                      })
                    }
                    className="mt-1 min-h-[42px] w-full border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50"
                  >
                    <option value="razorpay">Razorpay (PhonePe + Google Pay UPI)</option>
                    <option value="phonepe_pg">PhonePe Payment Gateway</option>
                    <option value="upi_direct">Direct UPI QR (Approved Fallback)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Gateway mode</label>
                  <select
                    disabled={!isAdmin}
                    value={payForm.gatewayMode || 'test'}
                    onChange={(e) =>
                      setPayForm({
                        ...payForm,
                        gatewayMode: e.target.value === 'live' ? 'live' : 'test',
                      })
                    }
                    className="mt-1 min-h-[42px] w-full border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50"
                  >
                    <option value="test">Test / Sandbox</option>
                    <option value="live">Live Production</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Razorpay Key ID (public)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={payForm.razorpayKeyId || ''}
                    onChange={(e) => setPayForm({ ...payForm, razorpayKeyId: e.target.value })}
                    placeholder="rzp_test_..."
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-xs disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    PhonePe Merchant ID (public)
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={payForm.phonePeMerchantId || ''}
                    onChange={(e) => setPayForm({ ...payForm, phonePeMerchantId: e.target.value })}
                    placeholder="PGTESTPAYUAT"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-xs disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    PhonePe Salt Index
                  </label>
                  <input
                    type="text"
                    disabled={!isAdmin}
                    value={payForm.phonePeSaltIndex || '1'}
                    onChange={(e) => setPayForm({ ...payForm, phonePeSaltIndex: e.target.value })}
                    placeholder="1"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 font-mono text-xs disabled:bg-slate-50"
                  />
                </div>
              </div>

              {payForm.gatewayStatus && (
                <div className="mt-4 space-y-2 border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <p className="font-semibold text-slate-900">Server-side secret readiness</p>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    <p className="text-slate-700">
                      Razorpay API:{' '}
                      <strong
                        className={
                          payForm.gatewayStatus.razorpayReady ? 'text-emerald-800' : 'text-amber-800'
                        }
                      >
                        {payForm.gatewayStatus.razorpayReady ? 'Configured' : 'Needs Secrets'}
                      </strong>
                    </p>
                    <p className="text-slate-700">
                      Razorpay Webhook:{' '}
                      <strong
                        className={
                          payForm.gatewayStatus.razorpayWebhookReady
                            ? 'text-emerald-800'
                            : 'text-amber-800'
                        }
                      >
                        {payForm.gatewayStatus.razorpayWebhookReady ? 'Configured' : 'Needs Secret'}
                      </strong>
                    </p>
                    <p className="text-slate-700">
                      PhonePe PG:{' '}
                      <strong
                        className={
                          payForm.gatewayStatus.phonePeReady ? 'text-emerald-800' : 'text-amber-800'
                        }
                      >
                        {payForm.gatewayStatus.phonePeReady ? 'Configured' : 'Needs Secrets'}
                      </strong>
                    </p>
                  </div>
                  {payForm.gatewayStatus.razorpayWebhookUrl && (
                    <p className="pt-1 font-mono text-[11px] text-slate-600 break-all">
                      Razorpay Webhook: {payForm.gatewayStatus.razorpayWebhookUrl}
                    </p>
                  )}
                  {payForm.gatewayStatus.phonePeWebhookUrl && (
                    <p className="font-mono text-[11px] text-slate-600 break-all">
                      PhonePe Callback: {payForm.gatewayStatus.phonePeWebhookUrl}
                    </p>
                  )}
                </div>
              )}
            </div>

            {isAdmin && (
              <button
                type="submit"
                className="min-h-[44px] bg-[#1E3A5F] px-6 text-sm font-semibold text-white hover:bg-[#162C49]"
              >
                Save payment settings
              </button>
            )}
          </form>
        </div>
      )}

      {/* AUDIT LOGS */}
      {tab === 'logs' && (
        <div className="mt-6 overflow-x-auto border border-slate-200 bg-white">
          <table className="w-full min-w-[680px] divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 whitespace-nowrap">
                    {formatDateTime(log.timestamp)}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700 whitespace-nowrap">
                    {log.actorEmail} · {log.actorRole}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-medium text-[#1E3A5F] whitespace-nowrap">
                    {log.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* MESSAGES INBOX */}
      {tab === 'messages' && (
        <div className="mt-6 space-y-4">
          {messages.length === 0 ? (
            <div className="border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-500">
              No customer messages yet.
            </div>
          ) : (
            messages.map((m) => (
              <div key={m.id} className="border border-slate-200 bg-white p-5">
                <div className="flex flex-col justify-between gap-2 sm:flex-row">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {m.name} · <span className="font-normal text-slate-600">{m.topic}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {m.email}
                      {m.mobile ? ` · ${m.mobile}` : ''}
                    </p>
                  </div>
                  <span className="font-mono text-xs text-slate-500">
                    {formatDateTime(m.createdAt)}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{m.message}</p>
              </div>
            ))
          )}
        </div>
      )}
      <ShippingLabelModal
        order={labelOrder}
        paymentSettings={paymentSettings}
        onClose={() => setLabelOrder(null)}
      />
    </section>
  );
}
