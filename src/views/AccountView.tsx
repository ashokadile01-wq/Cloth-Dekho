import { useEffect, useState, type FormEvent } from 'react';
import { LogOut, MapPin, Package, Plus, Trash2, User as UserIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import {
  ORDER_STATUS_META,
  ORDER_STEPS,
  PAYMENT_METHOD_LABEL,
  PAYMENT_STATUS_META,
  formatDateTime,
  formatINR,
  getShippingReadinessMeta,
} from '../lib/format';
import type { DeliveryAddress, Order, UserProfile } from '../types';
import { ProductMedia } from '../components/ProductMedia';

interface AccountViewProps {
  user: UserProfile;
  onUpdateUser: (user: UserProfile) => void;
  onLogout: () => void;
  onViewOrder: (order: Order) => void;
}

const emptyAddressForm = {
  label: 'Home',
  recipientName: '',
  mobile: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  isDefault: false,
};

export function AccountView({
  user,
  onUpdateUser,
  onLogout,
  onViewOrder,
}: AccountViewProps) {
  const [tab, setTab] = useState<'orders' | 'addresses' | 'profile'>('orders');
  const [orders, setOrders] = useState<Order[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Profile form
  const [profileName, setProfileName] = useState(user.name);
  const [profileMobile, setProfileMobile] = useState(user.mobile);

  // Address form
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrForm, setAddrForm] = useState({
    ...emptyAddressForm,
    recipientName: user.name,
    mobile: user.mobile,
  });

  useEffect(() => {
    let active = true;
    setLoadingOrders(true);
    apiFetch<{ orders: Order[] }>('/api/orders/mine')
      .then((res) => {
        if (active) setOrders(res.orders);
      })
      .catch(() => {
        if (active) setOrders([]);
      })
      .finally(() => {
        if (active) setLoadingOrders(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName, mobile: profileMobile }),
      });
      onUpdateUser(res.user);
      setFeedback({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const openNewAddress = () => {
    setEditingAddrId(null);
    setAddrForm({
      ...emptyAddressForm,
      recipientName: user.name,
      mobile: user.mobile,
      isDefault: user.addresses.length === 0,
    });
    setShowAddrForm(true);
    setFeedback(null);
  };

  const openEditAddress = (addr: DeliveryAddress) => {
    setEditingAddrId(addr.id);
    setAddrForm({
      label: addr.label,
      recipientName: addr.recipientName,
      mobile: addr.mobile,
      line1: addr.line1,
      line2: addr.line2 || '',
      city: addr.city,
      state: addr.state,
      pincode: addr.pincode,
      isDefault: addr.isDefault,
    });
    setShowAddrForm(true);
    setFeedback(null);
  };

  const handleSaveAddress = async (e: FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = editingAddrId
        ? await apiFetch<{ addresses: DeliveryAddress[] }>(
            `/api/account/addresses/${editingAddrId}`,
            { method: 'PUT', body: JSON.stringify(addrForm) }
          )
        : await apiFetch<{ addresses: DeliveryAddress[] }>('/api/account/addresses', {
            method: 'POST',
            body: JSON.stringify(addrForm),
          });
      onUpdateUser({ ...user, addresses: res.addresses });
      setShowAddrForm(false);
      setEditingAddrId(null);
      setFeedback({
        type: 'success',
        text: editingAddrId ? 'Delivery address updated.' : 'New delivery address saved.',
      });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  const handleDeleteAddress = async (id: string) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ addresses: DeliveryAddress[] }>(
        `/api/account/addresses/${id}`,
        { method: 'DELETE' }
      );
      onUpdateUser({ ...user, addresses: res.addresses });
      setFeedback({ type: 'success', text: 'Address removed.' });
    } catch (err: any) {
      setFeedback({ type: 'error', text: err.message });
    }
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col items-start justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs text-slate-500">
            Customer Account · {user.role.charAt(0).toUpperCase() + user.role.slice(1)}
          </p>
          <h1 className="font-display mt-1 text-3xl font-normal text-slate-900">
            Hello, {user.name}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {user.email}
            {user.mobile ? ` · ${user.mobile}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex min-h-[40px] items-center gap-2 border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-3">
        {[
          { id: 'orders' as const, label: 'My Orders', icon: Package },
          { id: 'addresses' as const, label: `Saved Addresses (${user.addresses.length})`, icon: MapPin },
          { id: 'profile' as const, label: 'Profile', icon: UserIcon },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setFeedback(null);
            }}
            className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm font-medium transition-colors ${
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

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`mt-5 border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Orders Tab */}
      {tab === 'orders' && (
        <div className="mt-6 space-y-5">
          {loadingOrders ? (
            <p className="py-12 text-center text-sm text-slate-500">Loading your orders...</p>
          ) : orders.length === 0 ? (
            <div className="border border-slate-200 bg-white px-6 py-14 text-center">
              <Package className="mx-auto mb-3 h-9 w-9 stroke-[1.25] text-slate-400" />
              <p className="text-base font-medium text-slate-900">No orders yet</p>
              <p className="mt-1 text-sm text-slate-500">
                Once you place an order, you can track its payment and delivery status right here.
              </p>
            </div>
          ) : (
            orders.map((order) => {
              const oMeta = ORDER_STATUS_META[order.orderStatus];
              const pMeta = PAYMENT_STATUS_META[order.paymentStatus];
              const currentStepIdx = ORDER_STEPS.indexOf(order.orderStatus);
              return (
                <article key={order.id} className="border border-slate-200 bg-white p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-mono font-semibold text-slate-900">{order.id}</span>
                        <span className="text-slate-300" aria-hidden="true">·</span>
                        <span className="text-slate-500">{formatDateTime(order.createdAt)}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        {PAYMENT_METHOD_LABEL[order.paymentMethod]} ·{' '}
                        <span className={`font-medium ${pMeta.colorClass}`}>{pMeta.label}</span>
                        {order.paymentReference && (
                          <span className="font-mono"> · Ref {order.paymentReference}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-left sm:text-right">
                        <p className={`text-sm font-semibold ${oMeta.colorClass}`}>{oMeta.label}</p>
                        <p className="font-mono text-base font-medium text-slate-900 tabular-nums">
                          {formatINR(order.total)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onViewOrder(order)}
                        className="min-h-[38px] shrink-0 border border-slate-300 px-3.5 text-xs font-medium text-slate-800 hover:bg-slate-50"
                      >
                        View details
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
                      <div className={`mt-4 border px-3.5 py-2 text-xs font-medium ${shipMeta.className}`}>
                        {shipMeta.message}
                      </div>
                    );
                  })()}

                  {/* Items preview */}
                  <div className="mt-4 flex flex-wrap gap-4">
                    {order.items.map((item) => (
                      <div key={`${item.productId}-${item.size}`} className="flex items-center gap-3">
                        <div className="h-16 w-12 shrink-0 overflow-hidden bg-[#F1F3F5]">
                          <ProductMedia
                            image={item.image}
                            graphicKey={item.graphicKey}
                            alt={item.name}
                          />
                        </div>
                        <div className="text-xs">
                          <p className="font-medium text-slate-900">{item.name}</p>
                          <p className="text-slate-500">
                            Size {item.size} × {item.quantity}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Compact progress bar */}
                  {order.orderStatus !== 'cancelled' && (
                    <div className="mt-5 grid grid-cols-5 gap-1.5 border-t border-slate-100 pt-4">
                      {ORDER_STEPS.map((step, idx) => {
                        const done = idx <= currentStepIdx;
                        return (
                          <div key={step}>
                            <div
                              className={`h-1 w-full ${done ? 'bg-[#1E3A5F]' : 'bg-slate-200'}`}
                            />
                            <p
                              className={`mt-1.5 text-[11px] ${
                                done ? 'font-medium text-slate-900' : 'text-slate-400'
                              }`}
                            >
                              {ORDER_STATUS_META[step].label.replace('Order ', '')}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Addresses Tab */}
      {tab === 'addresses' && (
        <div className="mt-6">
          <div className="mb-5 flex items-center justify-between">
            <p className="text-sm text-slate-600">
              Save multiple delivery addresses for faster checkout.
            </p>
            {!showAddrForm && (
              <button
                type="button"
                onClick={openNewAddress}
                className="inline-flex min-h-[40px] items-center gap-1.5 bg-[#1E3A5F] px-4 text-sm font-medium text-white hover:bg-[#162C49]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add address</span>
              </button>
            )}
          </div>

          {showAddrForm && (
            <form
              onSubmit={handleSaveAddress}
              className="mb-6 border border-slate-200 bg-white p-5 sm:p-6"
            >
              <h2 className="font-sans text-base font-semibold text-slate-900">
                {editingAddrId ? 'Edit delivery address' : 'New delivery address'}
              </h2>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Address label</label>
                  <input
                    type="text"
                    required
                    value={addrForm.label}
                    onChange={(e) => setAddrForm({ ...addrForm, label: e.target.value })}
                    placeholder="Home, Office, Parents..."
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Recipient name</label>
                  <input
                    type="text"
                    required
                    value={addrForm.recipientName}
                    onChange={(e) => setAddrForm({ ...addrForm, recipientName: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Mobile number</label>
                  <input
                    type="tel"
                    required
                    value={addrForm.mobile}
                    onChange={(e) => setAddrForm({ ...addrForm, mobile: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Pincode / Postal code</label>
                  <input
                    type="text"
                    required
                    value={addrForm.pincode}
                    onChange={(e) => setAddrForm({ ...addrForm, pincode: e.target.value })}
                    placeholder="560001"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Address line 1</label>
                  <input
                    type="text"
                    required
                    value={addrForm.line1}
                    onChange={(e) => setAddrForm({ ...addrForm, line1: e.target.value })}
                    placeholder="House/Flat No., Street name"
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700">Landmark / Line 2 (optional)</label>
                  <input
                    type="text"
                    value={addrForm.line2}
                    onChange={(e) => setAddrForm({ ...addrForm, line2: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={addrForm.city}
                    onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">State</label>
                  <input
                    type="text"
                    required
                    value={addrForm.state}
                    onChange={(e) => setAddrForm({ ...addrForm, state: e.target.value })}
                    className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
                  />
                </div>
              </div>

              <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={addrForm.isDefault}
                  onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })}
                  className="h-4 w-4 accent-[#1E3A5F]"
                />
                Set as default delivery address
              </label>

              <div className="mt-5 flex gap-3">
                <button
                  type="submit"
                  className="min-h-[42px] bg-[#1E3A5F] px-5 text-sm font-medium text-white hover:bg-[#162C49]"
                >
                  Save address
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddrForm(false);
                    setEditingAddrId(null);
                  }}
                  className="min-h-[42px] border border-slate-300 px-5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {user.addresses.length === 0 ? (
            <div className="border border-slate-200 bg-white px-6 py-12 text-center text-sm text-slate-500">
              No delivery addresses saved yet. Add your first address above.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {user.addresses.map((addr) => (
                <div key={addr.id} className="flex flex-col justify-between border border-slate-200 bg-white p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-900">
                        {addr.label}
                        {addr.isDefault && (
                          <span className="ml-2 text-xs font-medium text-[#1E3A5F]">· Default</span>
                        )}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-slate-800">{addr.recipientName}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {addr.line1}
                      {addr.line2 ? `, ${addr.line2}` : ''}
                    </p>
                    <p className="text-sm text-slate-600">
                      {addr.city}, {addr.state} — {addr.pincode}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Mobile: {addr.mobile}</p>
                  </div>

                  <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3">
                    <button
                      type="button"
                      onClick={() => openEditAddress(addr)}
                      className="text-xs font-medium text-[#1E3A5F] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteAddress(addr.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Profile Tab */}
      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="mt-6 max-w-lg border border-slate-200 bg-white p-6">
          <h2 className="font-sans text-base font-semibold text-slate-900">Personal details</h2>
          <div className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Full name</label>
              <input
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Email address</label>
              <input
                type="email"
                disabled
                value={user.email}
                className="mt-1 min-h-[42px] w-full border border-slate-200 bg-slate-50 px-3 text-sm text-slate-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700">Mobile number</label>
              <input
                type="tel"
                value={profileMobile}
                onChange={(e) => setProfileMobile(e.target.value)}
                className="mt-1 min-h-[42px] w-full border border-slate-300 px-3 text-sm focus:border-[#1E3A5F] focus:outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            className="mt-5 min-h-[42px] bg-[#1E3A5F] px-5 text-sm font-medium text-white hover:bg-[#162C49]"
          >
            Save changes
          </button>
        </form>
      )}
    </section>
  );
}
