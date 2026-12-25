import { useCallback, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from './lib/api';
import type { AppView, CartItem, Order, PaymentSettings, Product, UserProfile } from './types';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { CartDrawer } from './components/CartDrawer';
import { HomeView } from './views/HomeView';
import { ProductDetailView } from './views/ProductDetailView';
import { AccountView } from './views/AccountView';
import { CheckoutView } from './views/CheckoutView';
import { OrderConfirmationView } from './views/OrderConfirmationView';
import { TrackOrderView } from './views/TrackOrderView';
import { AdminView } from './views/AdminView';
import {
  ContactView,
  PrivacyPolicyView,
  ReturnsPolicyView,
  ShippingPolicyView,
} from './views/PolicyPages';

const CART_STORAGE_KEY = 'kala_loom_guest_cart_v1';

function loadInitialCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (i) =>
        i &&
        typeof i.productId === 'string' &&
        typeof i.size === 'string' &&
        typeof i.quantity === 'number' &&
        i.quantity > 0
    );
  } catch {
    return [];
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('home');
  const [products, setProducts] = useState<Product[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings | null>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState('');

  const [user, setUser] = useState<UserProfile | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [cart, setCart] = useState<CartItem[]>(loadInitialCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [buyNowItem, setBuyNowItem] = useState<CartItem | null>(null);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [gatewayReturnOrderId, setGatewayReturnOrderId] = useState<string | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const res = await apiFetch<{ products: Product[] }>('/api/products');
      setProducts(res.products);
      setCatalogError('');
      setSelectedProduct((prev) =>
        prev ? res.products.find((p) => p.id === prev.id) || null : null
      );
    } catch (err: any) {
      setCatalogError(err?.message || 'Unable to load store catalog.');
    }
  }, []);

  useEffect(() => {
    // Handle hosted payment gateway return safely (never marks paid based on URL params alone!)
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('payment_return') === '1' && params.get('order')) {
        const returnedOrderId = params.get('order')!.slice(0, 40);
        setGatewayReturnOrderId(returnedOrderId);
        setView('track');
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch {
      // ignore URL parsing errors
    }

    Promise.all([
      loadProducts(),
      apiFetch<{ paymentSettings: PaymentSettings }>('/api/payment-settings')
        .then((res) => setPaymentSettings(res.paymentSettings))
        .catch(() => {}),
    ]).finally(() => setLoadingCatalog(false));
  }, [loadProducts]);

  // Persist guest cart items only (never auth tokens or personal info)
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  const navigate = (next: AppView) => {
    if (next !== 'checkout') {
      setBuyNowItem(null);
    }
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectProduct = (product: Product) => {
    setSelectedProduct(product);
    navigate('product');
  };

  const handleAddToCart = (productId: string, size: string, quantity: number) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId && i.size === size);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId && i.size === size
            ? { ...i, quantity: i.quantity + quantity }
            : i
        );
      }
      return [...prev, { productId, size, quantity }];
    });
    setCartOpen(true);
  };

  const handleUpdateQty = (productId: string, size: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.productId === productId && item.size === size
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (productId: string, size: string) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.size === size))
    );
  };

  const handleBuyNow = (productId: string, size: string, quantity: number) => {
    setBuyNowItem({ productId, size, quantity });
    setView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartCartCheckout = () => {
    setBuyNowItem(null);
    setCartOpen(false);
    setView('checkout');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    navigate('home');
  };

  const handleOrderComplete = async (order: Order, clearCart: boolean) => {
    setActiveOrder(order);
    if (clearCart) setCart([]);
    setBuyNowItem(null);
    await loadProducts();
    setView('order-confirmation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewOrder = (order: Order) => {
    setActiveOrder(order);
    setView('order-confirmation');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const totalCartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8F9FA] text-slate-900">
      <Navbar
        currentView={view}
        onNavigate={navigate}
        cartCount={totalCartCount}
        onOpenCart={() => setCartOpen(true)}
        user={user}
      />

      <main className="flex-1">
        {loadingCatalog ? (
          <div className="mx-auto max-w-7xl px-4 py-24 text-center text-sm text-slate-500">
            Loading collection...
          </div>
        ) : catalogError ? (
          <div className="mx-auto max-w-2xl px-4 py-20 text-center">
            <p className="text-base font-medium text-red-800">{catalogError}</p>
            <button
              type="button"
              onClick={loadProducts}
              className="mt-4 min-h-[42px] bg-[#1E3A5F] px-5 text-sm font-medium text-white"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {(view === 'home' || view === 'shop') && (
              <HomeView
                products={products}
                paymentSettings={paymentSettings}
                onSelectProduct={handleSelectProduct}
                onNavigate={navigate}
              />
            )}

            {view === 'product' && selectedProduct && (
              <ProductDetailView
                product={selectedProduct}
                onBack={() => navigate('home')}
                onAddToCart={handleAddToCart}
                onBuyNow={handleBuyNow}
              />
            )}

            {view === 'account' &&
              (user ? (
                <AccountView
                  user={user}
                  onUpdateUser={setUser}
                  onLogout={handleLogout}
                  onViewOrder={handleViewOrder}
                />
              ) : (
                <TrackOrderView />
              ))}
            {view === 'auth' && <TrackOrderView />}

            {view === 'checkout' && (
              <CheckoutView
                items={buyNowItem ? [buyNowItem] : cart}
                isBuyNow={Boolean(buyNowItem)}
                products={products}
                user={user}
                paymentSettings={paymentSettings}
                onBack={() => navigate(buyNowItem && selectedProduct ? 'product' : 'shop')}
                onOrderComplete={handleOrderComplete}
                onUserUpdated={setUser}
              />
            )}

            {view === 'order-confirmation' && activeOrder && (
              <OrderConfirmationView
                order={activeOrder}
                paymentSettings={paymentSettings}
                onNavigate={navigate}
              />
            )}

            {(view === 'track' || view === 'orders') && (
              <TrackOrderView
                initialOrderId={gatewayReturnOrderId}
                gatewayReturnNotice={Boolean(gatewayReturnOrderId)}
              />
            )}

            {view === 'admin' && (
              <AdminView
                user={user}
                products={products}
                paymentSettings={paymentSettings}
                onAuthChange={setUser}
                onProductsChanged={loadProducts}
                onPaymentSettingsChanged={setPaymentSettings}
              />
            )}

            {view === 'privacy' && <PrivacyPolicyView />}
            {view === 'returns' && <ReturnsPolicyView />}
            {view === 'shipping' && <ShippingPolicyView paymentSettings={paymentSettings} />}
            {view === 'contact' && <ContactView />}
          </>
        )}
      </main>

      <Footer onNavigate={navigate} />

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        products={products}
        paymentSettings={paymentSettings}
        onUpdateQty={handleUpdateQty}
        onRemove={handleRemoveCartItem}
        onCheckout={handleStartCartCheckout}
        onBrowseShop={() => navigate('shop')}
      />
    </div>
  );
}
