export type UserRole = 'customer' | 'manager' | 'admin';

export interface SizeOption {
  label: string;
  stock: number;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  compareAtPrice?: number;
  description: string;
  fabric: string;
  fit: string;
  care: string;
  images: string[];
  /** Fallback inline graphic key when image is a custom studio vector */
  graphicKey?: 'tee' | 'tote';
  sizes: SizeOption[];
  featured: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeliveryAddress {
  id: string;
  label: string;
  recipientName: string;
  mobile: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  mobile: string;
  role: UserRole;
  addresses: DeliveryAddress[];
  createdAt: string;
  orderCount?: number;
}

export interface CartItem {
  productId: string;
  size: string;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  size: string;
  quantity: number;
  unitPrice: number;
  image?: string;
  graphicKey?: 'tee' | 'tote';
}

export type PaymentMethod =
  | 'phonepe'
  | 'gpay'
  | 'paytm'
  | 'upi_qr'
  | 'cod'
  | 'card'
  | 'netbanking';

export type GatewayProvider = 'razorpay' | 'phonepe_pg' | 'upi_direct';

export type PaymentStatus =
  | 'pending'
  | 'paid_demo'
  | 'awaiting_verification'
  | 'failed'
  | 'refunded';

export type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface OrderStatusEvent {
  status: OrderStatus;
  note: string;
  timestamp: string;
  actor: string;
}

export interface Order {
  id: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  items: OrderItem[];
  shippingAddress: DeliveryAddress;
  subtotal: number;
  shippingFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference?: string;
  paymentNote?: string;
  gatewayProvider?: GatewayProvider;
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewayTransactionRef?: string;
  gatewayVerifiedAt?: string;
  orderStatus: OrderStatus;
  statusHistory: OrderStatusEvent[];
  isDemoPayment: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentGatewayStatus {
  razorpayReady: boolean;
  razorpayWebhookReady: boolean;
  phonePeReady: boolean;
  activeProvider: GatewayProvider;
  mode: 'test' | 'live';
  razorpayWebhookUrl?: string;
  phonePeWebhookUrl?: string;
}

export interface PaymentSettings {
  merchantName: string;
  upiId: string;
  verifiedMerchantLabel: string;
  qrCodeUrl: string;
  instructions: string;
  phonePeEnabled: boolean;
  gpayEnabled: boolean;
  paytmEnabled?: boolean;
  upiQrEnabled: boolean;
  codEnabled?: boolean;
  codMaxAmount?: number;
  cardEnabled?: boolean;
  netbankingEnabled?: boolean;
  freeShippingThreshold: number;
  flatShippingFee: number;
  demoMode: boolean;
  gatewayProvider?: GatewayProvider;
  gatewayMode?: 'test' | 'live';
  razorpayKeyId?: string;
  phonePeMerchantId?: string;
  phonePeSaltIndex?: string;
  gatewayStatus?: PaymentGatewayStatus;
  updatedAt: string;
  updatedBy: string;
}

export interface AuditLog {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  entityType: 'product' | 'order' | 'customer' | 'payment' | 'auth' | 'system';
  entityId: string;
  summary: string;
  timestamp: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  topic: string;
  message: string;
  createdAt: string;
}

export type AppView =
  | 'home'
  | 'shop'
  | 'product'
  | 'checkout'
  | 'order-confirmation'
  | 'account'
  | 'orders'
  | 'track'
  | 'auth'
  | 'admin'
  | 'privacy'
  | 'returns'
  | 'shipping'
  | 'contact';

export const STANDARD_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
export const STORE_CATEGORIES = ['All', 'Shirts', 'Outerwear', 'Trousers', 'Knitwear', 'Dresses', 'Essentials'];
