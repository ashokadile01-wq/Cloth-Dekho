import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';

type UserRole = 'customer' | 'manager' | 'admin';
type PaymentMethod =
  | 'phonepe'
  | 'gpay'
  | 'paytm'
  | 'upi_qr'
  | 'cod'
  | 'card'
  | 'netbanking';
type PaymentStatus =
  | 'pending'
  | 'paid_demo'
  | 'awaiting_verification'
  | 'failed'
  | 'refunded';
type OrderStatus =
  | 'placed'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

interface SizeOption {
  label: string;
  stock: number;
}

interface Product {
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
  graphicKey?: 'tee' | 'tote';
  sizes: SizeOption[];
  featured: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

interface DeliveryAddress {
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

interface StoredUser {
  id: string;
  name: string;
  email: string;
  mobile: string;
  passwordSalt: string;
  passwordHash: string;
  role: UserRole;
  addresses: DeliveryAddress[];
  createdAt: string;
}

interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  size: string;
  quantity: number;
  unitPrice: number;
  image?: string;
  graphicKey?: 'tee' | 'tote';
}

interface OrderStatusEvent {
  status: OrderStatus;
  note: string;
  timestamp: string;
  actor: string;
}

interface Order {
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
  gatewayProvider?: 'razorpay' | 'phonepe_pg' | 'upi_direct';
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  gatewayTransactionRef?: string;
  gatewayVerifiedAt?: string;
  orderStatus: OrderStatus;
  statusHistory: OrderStatusEvent[];
  isDemoPayment: boolean;
  guestTokenHash?: string;
  createdAt: string;
  updatedAt: string;
}

type GatewayProvider = 'razorpay' | 'phonepe_pg' | 'upi_direct';

interface PaymentSettings {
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
  updatedAt: string;
  updatedBy: string;
}

interface AuditLog {
  id: string;
  actorEmail: string;
  actorRole: UserRole;
  action: string;
  entityType: 'product' | 'order' | 'customer' | 'payment' | 'auth' | 'system';
  entityId: string;
  summary: string;
  timestamp: string;
}

interface ContactMessage {
  id: string;
  name: string;
  email: string;
  mobile?: string;
  topic: string;
  message: string;
  createdAt: string;
}

interface StoreData {
  adminClaimedEmail: string | null;
  orderCounter: number;
  users: StoredUser[];
  products: Product[];
  orders: Order[];
  paymentSettings: PaymentSettings;
  auditLogs: AuditLog[];
  contactMessages: ContactMessage[];
}

interface Session {
  token: string;
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  expiresAt: number;
}

interface AuthenticatedRequest extends Request {
  session?: Session;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), '.data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const sessions = new Map<string, Session>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();

function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hashPassword(password: string, existingSalt?: string): { salt: string; hash: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  const computed = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

function verifyPasscodeConstantTime(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function isValidMobile(mobile: string): boolean {
  const cleaned = mobile.replace(/[\s\-()]/g, '');
  return /^\+?\d{10,15}$/.test(cleaned);
}

function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/images/') || url.startsWith('/uploads/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeUser(user: StoredUser, orderCount?: number) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    mobile: user.mobile,
    role: user.role,
    addresses: user.addresses,
    createdAt: user.createdAt,
    ...(typeof orderCount === 'number' ? { orderCount } : {}),
  };
}

function createInitialProducts(): Product[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'prod-linen-shirt',
      sku: 'KL-SH-101',
      name: 'Kora Relaxed Linen Shirt',
      category: 'Shirts',
      price: 2490,
      compareAtPrice: 2990,
      description:
        'Demo product. Woven from breathable long-staple flax linen with mother-of-pearl buttons, twin chest pockets, and a gently curved hem suited for warm days or layered wear.',
      fabric: '100% European Flax Linen (165 GSM)',
      fit: 'Relaxed fit · True to size',
      care: 'Cold gentle wash, line dry in shade',
      images: ['/src/assets/images/prod_linen_shirt_1797911918789.jpg'],
      sizes: [
        { label: 'XS', stock: 6 },
        { label: 'S', stock: 12 },
        { label: 'M', stock: 18 },
        { label: 'L', stock: 14 },
        { label: 'XL', stock: 9 },
        { label: 'XXL', stock: 4 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-indigo-jacket',
      sku: 'KL-OW-204',
      name: 'Nilgiri Indigo Chore Jacket',
      category: 'Outerwear',
      price: 4290,
      description:
        'Demo product. Structured heavy cotton twill overshirt dyed in deep indigo slate, finished with corozo nut buttons, reinforced double-needle seams, and utility chest pockets.',
      fabric: '100% Organic Cotton Twill (320 GSM)',
      fit: 'Structured straight fit · Easy to layer',
      care: 'Wash separately inside out in cold water',
      images: ['/src/assets/images/prod_indigo_jacket_1797911918632.jpg'],
      sizes: [
        { label: 'XS', stock: 4 },
        { label: 'S', stock: 8 },
        { label: 'M', stock: 12 },
        { label: 'L', stock: 10 },
        { label: 'XL', stock: 7 },
        { label: 'XXL', stock: 3 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-charcoal-trousers',
      sku: 'KL-TR-308',
      name: 'Deccan Pleated Wide Trousers',
      category: 'Trousers',
      price: 3490,
      compareAtPrice: 3990,
      description:
        'Demo product. Double-pleated wide-leg trousers tailored from a smooth charcoal wool-blend suiting cloth. Designed with deep side pockets and a clean straight drape.',
      fabric: '55% Merino Wool, 45% Recycled Polyester',
      fit: 'High-rise relaxed wide leg',
      care: 'Dry clean recommended or delicate steam',
      images: ['/src/assets/images/prod_charcoal_trousers_1797911919491.jpg'],
      sizes: [
        { label: 'XS', stock: 5 },
        { label: 'S', stock: 10 },
        { label: 'M', stock: 15 },
        { label: 'L', stock: 11 },
        { label: 'XL', stock: 6 },
        { label: 'XXL', stock: 2 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-knit-sweater',
      sku: 'KL-KN-412',
      name: 'Malabar Merino Crewneck',
      category: 'Knitwear',
      price: 3790,
      description:
        'Demo product. Heather stone-gray crewneck knit from fine extra-soft merino yarn with firm ribbed collar, hem, and cuffs that retain their silhouette season after season.',
      fabric: '100% Extra-Fine Merino Wool (7-gauge)',
      fit: 'Regular tailored fit',
      care: 'Hand wash cold with wool detergent, dry flat',
      images: ['/src/assets/images/prod_knit_sweater_1797911918095.jpg'],
      sizes: [
        { label: 'XS', stock: 3 },
        { label: 'S', stock: 9 },
        { label: 'M', stock: 13 },
        { label: 'L', stock: 9 },
        { label: 'XL', stock: 5 },
        { label: 'XXL', stock: 0 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-wrap-dress',
      sku: 'KL-DR-509',
      name: 'Konkan Cotton Midi Wrap Dress',
      category: 'Dresses',
      price: 3290,
      description:
        'Demo product. Understated steel-blue wrap dress cut in softly structured woven organic cotton with an internal stay button, wide waist tie, and deep concealed pockets.',
      fabric: '100% Combed Organic Cotton (140 GSM)',
      fit: 'Adjustable wrap waist · Midi length',
      care: 'Machine wash cold gentle, warm iron',
      images: ['/src/assets/images/prod_wrap_dress_1797911919015.jpg'],
      sizes: [
        { label: 'XS', stock: 7 },
        { label: 'S', stock: 11 },
        { label: 'M', stock: 14 },
        { label: 'L', stock: 8 },
        { label: 'XL', stock: 6 },
        { label: 'XXL', stock: 4 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-organic-tee',
      sku: 'KL-ES-602',
      name: 'Heavyweight Studio Cotton Tee',
      category: 'Essentials',
      price: 1190,
      description:
        'Demo product. Everyday crewneck tee knitted from dense combed Supima-grade cotton jersey with a structured ribbed neckline and clean boxy shoulder.',
      fabric: '100% Heavy Combed Cotton Jersey (240 GSM)',
      fit: 'Relaxed boxy fit',
      care: 'Machine wash cold with like colors',
      images: ['/src/assets/images/prod_organic_tee_1797915324321.jpg'],
      sizes: [
        { label: 'XS', stock: 12 },
        { label: 'S', stock: 22 },
        { label: 'M', stock: 28 },
        { label: 'L', stock: 20 },
        { label: 'XL', stock: 14 },
        { label: 'XXL', stock: 8 },
      ],
      featured: true,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-canvas-tote',
      sku: 'KL-ES-615',
      name: 'Waxed Canvas Studio Tote',
      category: 'Essentials',
      price: 1690,
      description:
        'Demo product. Minimalist carryall sewn from heavy unbleached cotton duck canvas with reinforced indigo webbing straps and an internal zip pocket for daily essentials.',
      fabric: '16 oz Organic Cotton Duck Canvas',
      fit: 'One Size · 42 cm × 36 cm × 12 cm',
      care: 'Spot clean with mild soap and damp cloth',
      images: ['/src/assets/images/prod_canvas_tote_1797915324604.jpg'],
      sizes: [{ label: 'One Size', stock: 16 }],
      featured: false,
      isDemo: true,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function createInitialStore(): StoreData {
  const now = new Date().toISOString();
  return {
    adminClaimedEmail: null,
    orderCounter: 1001,
    users: [],
    products: createInitialProducts(),
    orders: [],
    paymentSettings: {
      merchantName: 'Cloth dekho',
      upiId: 'yourmerchant@upi',
      verifiedMerchantLabel: 'Verified Store Owner Merchant UPI Account',
      qrCodeUrl: '',
      instructions:
        'Pay directly using PhonePe, Google Pay, or any UPI app by scanning the QR code or tapping your UPI app button. Once payment is received by the store owner, your order will automatically show OK and be ready to ship. Cloth dekho never asks for your UPI PIN, card PIN, or banking password.',
      phonePeEnabled: true,
      gpayEnabled: true,
      paytmEnabled: true,
      upiQrEnabled: true,
      codEnabled: true,
      codMaxAmount: 10000,
      cardEnabled: true,
      netbankingEnabled: true,
      freeShippingThreshold: 2999,
      flatShippingFee: 149,
      demoMode: false,
      updatedAt: now,
      updatedBy: 'System',
    },
    auditLogs: [
      {
        id: `log-${crypto.randomUUID().slice(0, 8)}`,
        actorEmail: 'system@clothdekho.local',
        actorRole: 'admin',
        action: 'STORE_INITIALIZED',
        entityType: 'system',
        entityId: 'catalog',
        summary: 'Initialized store with 7 clearly labeled demo clothing items and demo payment mode.',
        timestamp: now,
      },
    ],
    contactMessages: [],
  };
}

let store: StoreData = loadStore();

function loadStore(): StoreData {
  ensureDirectories();
  if (!fs.existsSync(STORE_FILE)) {
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as StoreData;
    if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.users)) {
      throw new Error('Invalid store structure');
    }
    // Backfill matching studio photos onto initial demo essentials if still empty
    const photoBackfill: Record<string, string> = {
      'prod-organic-tee': '/src/assets/images/prod_organic_tee_1797915324321.jpg',
      'prod-canvas-tote': '/src/assets/images/prod_canvas_tote_1797915324604.jpg',
    };
    let changed = false;
    for (const p of parsed.products) {
      if (photoBackfill[p.id] && (!Array.isArray(p.images) || p.images.length === 0)) {
        p.images = [photoBackfill[p.id]];
        delete p.graphicKey;
        changed = true;
      }
    }
    if (
      parsed.paymentSettings &&
      typeof parsed.paymentSettings.instructions === 'string' &&
      (parsed.paymentSettings.instructions.includes('12-digit UTR') ||
        parsed.paymentSettings.instructions.includes('Confirm Payment (OK)') ||
        parsed.paymentSettings.instructions.includes('Kala & Loom'))
    ) {
      parsed.paymentSettings.instructions =
        'Pay directly using PhonePe, Google Pay, or any UPI app by scanning the QR code or tapping your UPI app button. Once payment is received by the store owner, your order will automatically show OK and be ready to ship. Cloth dekho never asks for your UPI PIN, card PIN, or banking password.';
      changed = true;
    }
    if (
      parsed.paymentSettings &&
      (parsed.paymentSettings.merchantName === 'Kala & Loom Apparel' ||
        parsed.paymentSettings.merchantName === 'Kala & Loom')
    ) {
      parsed.paymentSettings.merchantName = 'Cloth dekho';
      changed = true;
    }
    if (changed) {
      saveStore(parsed);
    }
    return parsed;
  } catch {
    const initial = createInitialStore();
    saveStore(initial);
    return initial;
  }
}

function saveStore(next: StoreData = store): void {
  ensureDirectories();
  const tmpFile = `${STORE_FILE}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
  fs.renameSync(tmpFile, STORE_FILE);
}

function appendAudit(
  actor: { email: string; role: UserRole },
  action: string,
  entityType: AuditLog['entityType'],
  entityId: string,
  summary: string
): void {
  store.auditLogs.unshift({
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    actorEmail: actor.email,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    summary,
    timestamp: new Date().toISOString(),
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs = store.auditLogs.slice(0, 300);
  }
}

function createSession(user: { id: string; email: string; name: string; role: UserRole }): Session {
  const token = crypto.randomBytes(32).toString('hex');
  const session: Session = {
    token,
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  sessions.set(token, session);
  return session;
}

function extractSession(req: Request): Session | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  const token = authHeader.slice(7).trim();
  if (!token) return undefined;
  const session = sessions.get(token);
  if (!session) return undefined;
  if (session.expiresAt < Date.now()) {
    sessions.delete(token);
    return undefined;
  }
  return session;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const session = extractSession(req);
  if (!session) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.session = session;
  next();
}

function hashGuestToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function toPublicOrder(order: Order): Omit<Order, 'guestTokenHash'> {
  const { guestTokenHash: _omit, ...rest } = order;
  return rest;
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const session = extractSession(req);
    if (!session) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!roles.includes(session.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    req.session = session;
    next();
  };
}

function rateLimitAuth(req: Request, res: Response, next: NextFunction): void {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = authAttempts.get(key);
  if (!entry || entry.resetAt < now) {
    authAttempts.set(key, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (entry.count >= 25) {
    res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute.' });
    return;
  }
  entry.count += 1;
  next();
}

function hasForbiddenPinField(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object') return false;
  const blocked = /upi_?pin|card_?pin|cvv|bank(ing)?_?password|atm_?pin|mpin/i;
  for (const key of Object.keys(obj as Record<string, unknown>)) {
    if (blocked.test(key)) return true;
  }
  return false;
}

function calculateTotals(items: { unitPrice: number; quantity: number }[]) {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const threshold = Math.max(0, Number(store.paymentSettings.freeShippingThreshold) || 0);
  const flatFee = Math.max(0, Number(store.paymentSettings.flatShippingFee) || 0);
  const shippingFee = subtotal >= threshold || subtotal === 0 ? 0 : flatFee;
  return { subtotal, shippingFee, total: subtotal + shippingFee };
}

function isValidTransitionStatus(status: unknown): status is OrderStatus {
  return ['placed', 'confirmed', 'packed', 'shipped', 'delivered', 'cancelled'].includes(
    String(status)
  );
}

function isValidPaymentStatus(status: unknown): status is PaymentStatus {
  return ['pending', 'paid_demo', 'awaiting_verification', 'failed', 'refunded'].includes(
    String(status)
  );
}

function detectImageType(buffer: Buffer): { mime: string; ext: string } | null {
  if (buffer.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  return null;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function getRazorpayCreds() {
  const keyId = (process.env.RAZORPAY_KEY_ID || store.paymentSettings.razorpayKeyId || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  return {
    keyId,
    keySecret,
    webhookSecret,
    ready: Boolean(keyId && keySecret),
    webhookReady: Boolean(webhookSecret),
  };
}

function getPhonePeCreds() {
  const merchantId = (
    process.env.PHONEPE_MERCHANT_ID ||
    store.paymentSettings.phonePeMerchantId ||
    ''
  ).trim();
  const saltKey = (process.env.PHONEPE_SALT_KEY || '').trim();
  const saltIndex = (
    process.env.PHONEPE_SALT_INDEX ||
    store.paymentSettings.phonePeSaltIndex ||
    '1'
  ).trim();
  const mode = store.paymentSettings.gatewayMode === 'live' ? 'live' : 'test';
  const baseUrl =
    mode === 'live'
      ? 'https://api.phonepe.com/apis/hermes'
      : 'https://api-preprod.phonepe.com/apis/pg-sandbox';
  return {
    merchantId,
    saltKey,
    saltIndex,
    mode,
    baseUrl,
    ready: Boolean(merchantId && saltKey && saltIndex),
  };
}

function getPublicBaseUrl(req?: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https?:\/\//i.test(envUrl)) return envUrl;
  if (req) {
    const proto = (req.header('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = (req.header('x-forwarded-host') || req.get('host') || '').split(',')[0].trim();
    if (host) return `${proto}://${host}`;
  }
  return '';
}

function buildPublicPaymentSettings(req?: express.Request) {
  const rzp = getRazorpayCreds();
  const pp = getPhonePeCreds();
  const activeProvider: GatewayProvider =
    store.paymentSettings.gatewayProvider &&
    ['razorpay', 'phonepe_pg', 'upi_direct'].includes(store.paymentSettings.gatewayProvider)
      ? store.paymentSettings.gatewayProvider
      : rzp.ready
      ? 'razorpay'
      : pp.ready
      ? 'phonepe_pg'
      : 'upi_direct';
  const baseUrl = getPublicBaseUrl(req);
  return {
    ...store.paymentSettings,
    paytmEnabled: store.paymentSettings.paytmEnabled !== false,
    codEnabled: store.paymentSettings.codEnabled !== false,
    codMaxAmount:
      typeof store.paymentSettings.codMaxAmount === 'number' &&
      store.paymentSettings.codMaxAmount >= 0
        ? store.paymentSettings.codMaxAmount
        : 10000,
    cardEnabled: store.paymentSettings.cardEnabled !== false,
    netbankingEnabled: store.paymentSettings.netbankingEnabled !== false,
    razorpayKeyId: rzp.keyId || store.paymentSettings.razorpayKeyId || '',
    phonePeMerchantId: pp.merchantId || store.paymentSettings.phonePeMerchantId || '',
    phonePeSaltIndex: pp.saltIndex || store.paymentSettings.phonePeSaltIndex || '1',
    gatewayProvider: activeProvider,
    gatewayMode: store.paymentSettings.gatewayMode === 'live' ? 'live' : 'test',
    gatewayStatus: {
      razorpayReady: rzp.ready,
      razorpayWebhookReady: rzp.webhookReady,
      phonePeReady: pp.ready,
      activeProvider,
      mode: (store.paymentSettings.gatewayMode === 'live' ? 'live' : 'test') as 'test' | 'live',
      razorpayWebhookUrl: baseUrl ? `${baseUrl}/api/payments/webhook/razorpay` : undefined,
      phonePeWebhookUrl: baseUrl ? `${baseUrl}/api/payments/webhook/phonepe` : undefined,
    },
  };
}

function isAllowedGatewayUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'mercury.phonepe.com' ||
      host === 'mercury-t2.phonepe.com' ||
      host === 'api.phonepe.com' ||
      host === 'api-preprod.phonepe.com' ||
      host === 'checkout.razorpay.com' ||
      host === 'api.razorpay.com' ||
      host.endsWith('.phonepe.com')
    );
  } catch {
    return false;
  }
}

function hasOrderAccess(req: AuthenticatedRequest, order: Order): boolean {
  const session = extractSession(req);
  const isStaff = Boolean(session && (session.role === 'admin' || session.role === 'manager'));
  const isOwner = Boolean(session && order.userId === session.userId);
  let isGuestOwner = false;
  const rawGuestToken = req.header('x-order-token');
  if (rawGuestToken && order.guestTokenHash) {
    const providedHash = Buffer.from(hashGuestToken(rawGuestToken), 'hex');
    const storedHash = Buffer.from(order.guestTokenHash, 'hex');
    isGuestOwner =
      providedHash.length === storedHash.length &&
      crypto.timingSafeEqual(providedHash, storedHash);
  }
  return isStaff || isOwner || isGuestOwner;
}

function markOrderPaidByGateway(
  order: Order,
  provider: GatewayProvider,
  gatewayPaymentId: string,
  transactionRef: string,
  note: string,
  actor: string
): boolean {
  if (order.paymentStatus === 'paid_demo') return false;
  const now = new Date().toISOString();
  order.paymentStatus = 'paid_demo';
  order.gatewayProvider = provider;
  order.gatewayPaymentId = sanitizeString(gatewayPaymentId, 120);
  order.gatewayTransactionRef = sanitizeString(transactionRef || gatewayPaymentId, 120);
  order.paymentReference = order.gatewayTransactionRef;
  order.gatewayVerifiedAt = now;
  order.paymentNote = note;
  order.isDemoPayment = store.paymentSettings.gatewayMode !== 'live';
  if (order.orderStatus === 'placed') {
    order.orderStatus = 'confirmed';
  }
  order.statusHistory.push({
    status: order.orderStatus,
    note,
    timestamp: now,
    actor,
  });
  order.updatedAt = now;
  appendAudit(
    { email: actor, role: 'admin' },
    'PAYMENT_VERIFIED',
    'order',
    order.id,
    `Gateway (${provider}) verified payment ${order.gatewayTransactionRef} for ${order.id} (₹${order.total}).`
  );
  saveStore();
  return true;
}

function markOrderFailedByGateway(
  order: Order,
  provider: GatewayProvider,
  reason: string,
  transactionRef: string,
  actor: string
): boolean {
  if (order.paymentStatus === 'paid_demo' || order.paymentStatus === 'refunded') return false;
  const now = new Date().toISOString();
  order.paymentStatus = 'failed';
  order.gatewayProvider = provider;
  if (transactionRef) {
    order.gatewayTransactionRef = sanitizeString(transactionRef, 120);
    order.paymentReference = order.gatewayTransactionRef;
  }
  order.paymentNote = sanitizeString(reason, 300);
  order.statusHistory.push({
    status: order.orderStatus,
    note: sanitizeString(reason, 300),
    timestamp: now,
    actor,
  });
  order.updatedAt = now;
  saveStore();
  return true;
}

function buildServerUpiLinks(order: Order) {
  const pa = encodeURIComponent(store.paymentSettings.upiId.trim());
  const pn = encodeURIComponent(store.paymentSettings.merchantName.trim().slice(0, 60));
  const am = encodeURIComponent(order.total.toFixed(2));
  const tr = encodeURIComponent(order.id);
  const tn = encodeURIComponent(`Order ${order.id}`);
  const query = `pa=${pa}&pn=${pn}&cu=INR&am=${am}&tr=${tr}&tn=${tn}`;
  return {
    phonePeUri: `phonepe://pay?${query}`,
    gpayUri: `tez://upi/pay?${query}`,
    genericUpiUri: `upi://pay?${query}`,
  };
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });

  app.use(
    express.json({
      limit: '4mb',
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );

  // Serve uploaded images safely with path confinement
  app.get('/uploads/:filename', (req, res) => {
    const filename = req.params.filename;
    if (!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename' });
      return;
    }
    const resolvedPath = path.resolve(UPLOADS_DIR, filename);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied' });
      return;
    }
    if (!fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'File not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(resolvedPath);
  });

  // Public Storefront & Settings
  app.get('/api/products', (req, res) => {
    const category = sanitizeString(req.query.category, 60);
    const search = sanitizeString(req.query.q, 120).toLowerCase();
    const size = sanitizeString(req.query.size, 20);
    const inStockOnly = req.query.inStock === 'true';
    const sort = sanitizeString(req.query.sort, 40);

    let results = [...store.products];

    if (category && category !== 'All') {
      results = results.filter((p) => p.category.toLowerCase() === category.toLowerCase());
    }
    if (search) {
      results = results.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.description.toLowerCase().includes(search) ||
          p.category.toLowerCase().includes(search) ||
          p.sku.toLowerCase().includes(search)
      );
    }
    if (size) {
      results = results.filter((p) =>
        p.sizes.some((s) => s.label === size && (!inStockOnly || s.stock > 0))
      );
    }
    if (inStockOnly) {
      results = results.filter((p) => p.sizes.some((s) => s.stock > 0));
    }

    if (sort === 'price_asc') results.sort((a, b) => a.price - b.price);
    else if (sort === 'price_desc') results.sort((a, b) => b.price - a.price);
    else if (sort === 'name') results.sort((a, b) => a.name.localeCompare(b.name));
    else results.sort((a, b) => Number(b.featured) - Number(a.featured));

    res.json({ products: results });
  });

  app.get('/api/products/:id', (req, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product });
  });

  app.get('/api/payment-settings', (req, res) => {
    res.json({ paymentSettings: buildPublicPaymentSettings(req) });
  });

  // Public contact form
  app.post('/api/contact', (req, res) => {
    const name = sanitizeString(req.body?.name, 100);
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const mobile = sanitizeString(req.body?.mobile, 20);
    const topic = sanitizeString(req.body?.topic, 80) || 'General Inquiry';
    const message = sanitizeString(req.body?.message, 1500);

    if (!name || !isValidEmail(email) || message.length < 10) {
      res.status(400).json({
        error: 'Please enter your name, a valid email address, and a message (at least 10 characters).',
      });
      return;
    }

    const record: ContactMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      mobile: mobile || undefined,
      topic,
      message,
      createdAt: new Date().toISOString(),
    };
    store.contactMessages.unshift(record);
    if (store.contactMessages.length > 200) {
      store.contactMessages = store.contactMessages.slice(0, 200);
    }
    saveStore();
    res.status(201).json({ ok: true, id: record.id });
  });

  // Admin setup status
  app.get('/api/auth/admin/status', (_req, res) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    const hasAdminAccount = store.users.some((u) => u.role === 'admin');
    res.json({
      envConfigured,
      hasAdminAccount,
      needsSetup: !envConfigured && !hasAdminAccount,
    });
  });

  // First-run admin setup (locked permanently once an admin account exists or env passcode is set)
  app.post('/api/auth/admin/setup', rateLimitAuth, (req, res) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim());
    const hasAdminAccount = store.users.some((u) => u.role === 'admin');
    if (envConfigured || hasAdminAccount) {
      res.status(403).json({ error: 'Admin account setup is already completed and locked.' });
      return;
    }

    const name = sanitizeString(req.body?.name, 100);
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const mobile = sanitizeString(req.body?.mobile, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2 || !isValidEmail(email) || !isValidMobile(mobile) || password.length < 8) {
      res.status(400).json({
        error: 'Provide name, valid email, 10–15 digit mobile number, and password (min 8 chars).',
      });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const adminUser: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      mobile,
      passwordSalt: salt,
      passwordHash: hash,
      role: 'admin',
      addresses: [],
      createdAt: new Date().toISOString(),
    };
    store.users.push(adminUser);
    store.adminClaimedEmail = email;
    appendAudit(
      { email: adminUser.email, role: 'admin' },
      'ADMIN_ACCOUNT_CLAIMED',
      'auth',
      adminUser.id,
      `Initial store owner admin account created for ${adminUser.email}.`
    );
    saveStore();

    const session = createSession(adminUser);
    res.status(201).json({ token: session.token, user: sanitizeUser(adminUser) });
  });

  // Customer registration
  app.post('/api/auth/register', rateLimitAuth, (req, res) => {
    const name = sanitizeString(req.body?.name, 100);
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const mobile = sanitizeString(req.body?.mobile, 20);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!isValidMobile(mobile)) {
      res.status(400).json({ error: 'Please enter a valid mobile number (10–15 digits).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      return;
    }
    if (store.users.some((u) => u.email === email)) {
      res.status(409).json({ error: 'An account with this email address already exists.' });
      return;
    }

    const { salt, hash } = hashPassword(password);
    const user: StoredUser = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name,
      email,
      mobile,
      passwordSalt: salt,
      passwordHash: hash,
      role: 'customer',
      addresses: [],
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    saveStore();

    const session = createSession(user);
    res.status(201).json({ token: session.token, user: sanitizeUser(user) });
  });

  // Customer & Staff Login (Email + Password OR Mobile + Password)
  app.post('/api/auth/login', rateLimitAuth, (req, res) => {
    const identifier = sanitizeString(req.body?.email || req.body?.identifier, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'Email/mobile and password are required.' });
      return;
    }

    const normalizedDigits = identifier.replace(/[\s\-()]/g, '');
    const user = store.users.find(
      (u) =>
        u.email === identifier ||
        u.mobile.replace(/[\s\-()]/g, '') === normalizedDigits
    );

    if (!user || !verifyPassword(password, user.passwordSalt, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }

    const session = createSession(user);
    res.json({ token: session.token, user: sanitizeUser(user) });
  });

  // Admin Login (accepts ADMIN_PASSCODE env override OR registered admin/manager account)
  app.post('/api/auth/admin/login', rateLimitAuth, (req, res) => {
    const envPasscode = process.env.ADMIN_PASSCODE?.trim();
    const email = sanitizeString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!password) {
      res.status(400).json({ error: 'Password or passcode is required.' });
      return;
    }

    // Precedence 1: Server-side ADMIN_PASSCODE secret
    if (envPasscode && verifyPasscodeConstantTime(password, envPasscode)) {
      const adminEmail = email && isValidEmail(email) ? email : 'owner@clothdekho.store';
      let existing = store.users.find((u) => u.email === adminEmail);
      if (!existing) {
        const { salt, hash } = hashPassword(crypto.randomBytes(24).toString('hex'));
        existing = {
          id: `usr-env-admin`,
          name: 'Store Owner',
          email: adminEmail,
          mobile: '',
          passwordSalt: salt,
          passwordHash: hash,
          role: 'admin',
          addresses: [],
          createdAt: new Date().toISOString(),
        };
      }
      const session = createSession({
        id: existing.id,
        email: adminEmail,
        name: existing.name,
        role: 'admin',
      });
      appendAudit(
        { email: adminEmail, role: 'admin' },
        'ADMIN_LOGIN',
        'auth',
        existing.id,
        `Authorized admin signed in using server passcode.`
      );
      saveStore();
      res.json({
        token: session.token,
        user: {
          id: existing.id,
          name: existing.name,
          email: adminEmail,
          mobile: existing.mobile,
          role: 'admin',
          addresses: existing.addresses,
          createdAt: existing.createdAt,
        },
      });
      return;
    }

    // Precedence 2: Registered admin/manager account with scrypt password hash
    if (!email) {
      res.status(401).json({ error: 'Please enter your admin email and password.' });
      return;
    }

    const staff = store.users.find(
      (u) => u.email === email && (u.role === 'admin' || u.role === 'manager')
    );
    if (!staff || !verifyPassword(password, staff.passwordSalt, staff.passwordHash)) {
      res.status(401).json({ error: 'Invalid admin credentials.' });
      return;
    }

    const session = createSession(staff);
    appendAudit(
      { email: staff.email, role: staff.role },
      'ADMIN_LOGIN',
      'auth',
      staff.id,
      `Authorized ${staff.role} signed in.`
    );
    saveStore();
    res.json({ token: session.token, user: sanitizeUser(staff) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      sessions.delete(authHeader.slice(7).trim());
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const session = req.session!;
    const user = store.users.find((u) => u.id === session.userId);
    if (!user) {
      // Env passcode virtual admin
      if (session.userId === 'usr-env-admin' && session.role === 'admin') {
        res.json({
          user: {
            id: session.userId,
            name: session.name,
            email: session.email,
            mobile: '',
            role: 'admin',
            addresses: [],
            createdAt: new Date().toISOString(),
          },
        });
        return;
      }
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ user: sanitizeUser(user) });
  });

  // Update Customer Profile
  app.patch('/api/account/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.users.find((u) => u.id === req.session!.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const name = sanitizeString(req.body?.name, 100);
    const mobile = sanitizeString(req.body?.mobile, 20);
    if (name.length >= 2) user.name = name;
    if (mobile && !isValidMobile(mobile)) {
      res.status(400).json({ error: 'Please provide a valid mobile number.' });
      return;
    }
    if (mobile) user.mobile = mobile;
    saveStore();
    res.json({ user: sanitizeUser(user) });
  });

  // Saved Delivery Addresses CRUD
  app.post('/api/account/addresses', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.users.find((u) => u.id === req.session!.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (user.addresses.length >= 10) {
      res.status(400).json({ error: 'Maximum of 10 saved addresses reached.' });
      return;
    }

    const label = sanitizeString(req.body?.label, 40) || 'Home';
    const recipientName = sanitizeString(req.body?.recipientName, 100);
    const mobile = sanitizeString(req.body?.mobile, 20);
    const line1 = sanitizeString(req.body?.line1, 160);
    const line2 = sanitizeString(req.body?.line2, 160);
    const city = sanitizeString(req.body?.city, 80);
    const state = sanitizeString(req.body?.state, 80);
    const pincode = sanitizeString(req.body?.pincode, 12);
    const isDefault = Boolean(req.body?.isDefault) || user.addresses.length === 0;

    if (!recipientName || !isValidMobile(mobile) || !line1 || !city || !state || !/^\d{5,8}$/.test(pincode)) {
      res.status(400).json({
        error: 'Please fill recipient name, valid mobile, street address, city, state, and pincode.',
      });
      return;
    }

    if (isDefault) {
      user.addresses.forEach((a) => {
        a.isDefault = false;
      });
    }

    const address: DeliveryAddress = {
      id: `addr-${crypto.randomUUID().slice(0, 8)}`,
      label,
      recipientName,
      mobile,
      line1,
      line2: line2 || undefined,
      city,
      state,
      pincode,
      isDefault,
    };
    user.addresses.push(address);
    saveStore();
    res.status(201).json({ address, addresses: user.addresses });
  });

  app.put('/api/account/addresses/:addressId', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.users.find((u) => u.id === req.session!.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const target = user.addresses.find((a) => a.id === req.params.addressId);
    if (!target) {
      res.status(404).json({ error: 'Address not found.' });
      return;
    }

    const label = sanitizeString(req.body?.label, 40) || target.label;
    const recipientName = sanitizeString(req.body?.recipientName, 100);
    const mobile = sanitizeString(req.body?.mobile, 20);
    const line1 = sanitizeString(req.body?.line1, 160);
    const line2 = sanitizeString(req.body?.line2, 160);
    const city = sanitizeString(req.body?.city, 80);
    const state = sanitizeString(req.body?.state, 80);
    const pincode = sanitizeString(req.body?.pincode, 12);
    const isDefault = Boolean(req.body?.isDefault);

    if (!recipientName || !isValidMobile(mobile) || !line1 || !city || !state || !/^\d{5,8}$/.test(pincode)) {
      res.status(400).json({ error: 'Please provide complete valid address fields.' });
      return;
    }

    if (isDefault) {
      user.addresses.forEach((a) => {
        a.isDefault = false;
      });
    }

    target.label = label;
    target.recipientName = recipientName;
    target.mobile = mobile;
    target.line1 = line1;
    target.line2 = line2 || undefined;
    target.city = city;
    target.state = state;
    target.pincode = pincode;
    target.isDefault = isDefault || target.isDefault;
    saveStore();
    res.json({ address: target, addresses: user.addresses });
  });

  app.delete('/api/account/addresses/:addressId', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = store.users.find((u) => u.id === req.session!.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const idx = user.addresses.findIndex((a) => a.id === req.params.addressId);
    if (idx === -1) {
      res.status(404).json({ error: 'Address not found.' });
      return;
    }
    const [removed] = user.addresses.splice(idx, 1);
    if (removed.isDefault && user.addresses.length > 0) {
      user.addresses[0].isDefault = true;
    }
    saveStore();
    res.json({ addresses: user.addresses });
  });

  // Orders: Guest or authenticated customer creation (server computes prices & validates stock!)
  app.post('/api/orders', (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({
        error: 'Security safeguard: Never submit UPI PINs, card PINs, CVVs, or banking passwords.',
      });
      return;
    }

    const session = extractSession(req);
    const user = session ? store.users.find((u) => u.id === session.userId) : undefined;

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0 || rawItems.length > 30) {
      res.status(400).json({ error: 'Your order must include at least one item.' });
      return;
    }

    const paymentMethod = sanitizeString(req.body?.paymentMethod, 20) as PaymentMethod;
    const validMethods: PaymentMethod[] = [
      'phonepe',
      'gpay',
      'paytm',
      'upi_qr',
      'cod',
      'card',
      'netbanking',
    ];
    if (!validMethods.includes(paymentMethod)) {
      res.status(400).json({ error: 'Please select a valid payment method.' });
      return;
    }
    if (paymentMethod === 'phonepe' && !store.paymentSettings.phonePeEnabled) {
      res.status(400).json({ error: 'PhonePe is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'gpay' && !store.paymentSettings.gpayEnabled) {
      res.status(400).json({ error: 'Google Pay is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'paytm' && store.paymentSettings.paytmEnabled === false) {
      res.status(400).json({ error: 'Paytm is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'upi_qr' && !store.paymentSettings.upiQrEnabled) {
      res.status(400).json({ error: 'Store QR payment is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'cod' && store.paymentSettings.codEnabled === false) {
      res.status(400).json({ error: 'Cash on Delivery is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'card' && store.paymentSettings.cardEnabled === false) {
      res.status(400).json({ error: 'Card payment is currently unavailable.' });
      return;
    }
    if (paymentMethod === 'netbanking' && store.paymentSettings.netbankingEnabled === false) {
      res.status(400).json({ error: 'Net Banking is currently unavailable.' });
      return;
    }

    const addrInput = req.body?.shippingAddress;
    if (!addrInput || typeof addrInput !== 'object') {
      res.status(400).json({ error: 'Please select or enter a delivery address.' });
      return;
    }

    const shippingAddress: DeliveryAddress = {
      id: sanitizeString(addrInput.id, 40) || `addr-${crypto.randomUUID().slice(0, 8)}`,
      label: sanitizeString(addrInput.label, 40) || 'Delivery',
      recipientName: sanitizeString(addrInput.recipientName, 100),
      mobile: sanitizeString(addrInput.mobile, 20),
      line1: sanitizeString(addrInput.line1, 160),
      line2: sanitizeString(addrInput.line2, 160) || undefined,
      city: sanitizeString(addrInput.city, 80),
      state: sanitizeString(addrInput.state, 80),
      pincode: sanitizeString(addrInput.pincode, 12),
      isDefault: false,
    };

    if (
      !shippingAddress.recipientName ||
      !isValidMobile(shippingAddress.mobile) ||
      !shippingAddress.line1 ||
      !shippingAddress.city ||
      !shippingAddress.state ||
      !/^\d{5,8}$/.test(shippingAddress.pincode)
    ) {
      res.status(400).json({ error: 'Incomplete delivery address details.' });
      return;
    }

    // Validate stock and build authoritative items list
    const validatedItems: OrderItem[] = [];
    const stockDeductions: { sizeObj: SizeOption; qty: number }[] = [];

    for (const raw of rawItems) {
      const productId = sanitizeString(raw?.productId, 80);
      const sizeLabel = sanitizeString(raw?.size, 30);
      const quantity = Math.floor(Number(raw?.quantity));

      if (!productId || !sizeLabel || !Number.isFinite(quantity) || quantity < 1 || quantity > 20) {
        res.status(400).json({ error: 'Invalid item or quantity in order.' });
        return;
      }

      const product = store.products.find((p) => p.id === productId);
      if (!product) {
        res.status(400).json({ error: 'One of the selected items is no longer available.' });
        return;
      }
      const sizeObj = product.sizes.find((s) => s.label === sizeLabel);
      if (!sizeObj) {
        res.status(400).json({ error: `Size ${sizeLabel} is not available for ${product.name}.` });
        return;
      }
      if (sizeObj.stock < quantity) {
        res.status(400).json({
          error: `Only ${sizeObj.stock} left in stock for ${product.name} (${sizeLabel}).`,
        });
        return;
      }

      stockDeductions.push({ sizeObj, qty: quantity });
      validatedItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        size: sizeLabel,
        quantity,
        unitPrice: product.price,
        image: product.images[0],
        graphicKey: product.graphicKey,
      });
    }

    // Apply stock deductions atomically
    for (const d of stockDeductions) {
      d.sizeObj.stock -= d.qty;
    }

    const { subtotal, shippingFee, total } = calculateTotals(validatedItems);
    const orderId = `KL-${store.orderCounter++}`;
    const now = new Date().toISOString();
    const guestToken = user ? undefined : crypto.randomBytes(24).toString('hex');
    const actorEmail = user ? user.email : 'guest@checkout';

    const codMaxAmount =
      typeof store.paymentSettings.codMaxAmount === 'number' &&
      store.paymentSettings.codMaxAmount >= 0
        ? store.paymentSettings.codMaxAmount
        : 10000;
    if (paymentMethod === 'cod' && codMaxAmount > 0 && total > codMaxAmount) {
      res.status(400).json({
        error: `Cash on Delivery is available up to ₹${codMaxAmount.toLocaleString('en-IN')}. Please pay online via UPI, Card, or Net Banking.`,
      });
      return;
    }

    const methodLabels: Record<PaymentMethod, string> = {
      phonepe: 'PhonePe (UPI)',
      gpay: 'Google Pay (UPI)',
      paytm: 'Paytm (UPI)',
      upi_qr: 'Merchant QR Code (UPI)',
      cod: 'Cash on Delivery (COD)',
      card: 'Debit / Credit Card',
      netbanking: 'Net Banking / Wallets',
    };
    const isCodOrder = paymentMethod === 'cod';
    const order: Order = {
      id: orderId,
      userId: user ? user.id : 'guest',
      customerName: user ? user.name : shippingAddress.recipientName,
      customerEmail: user ? user.email : 'guest-order@local',
      customerMobile: user ? user.mobile : shippingAddress.mobile,
      items: validatedItems,
      shippingAddress,
      subtotal,
      shippingFee,
      total,
      paymentMethod,
      paymentStatus: 'pending',
      paymentNote: isCodOrder
        ? `Cash on Delivery confirmed — please keep ₹${total.toLocaleString('en-IN')} ready at delivery.`
        : undefined,
      orderStatus: isCodOrder ? 'confirmed' : 'placed',
      statusHistory: [
        {
          status: isCodOrder ? 'confirmed' : 'placed',
          note: isCodOrder
            ? `Order confirmed via Cash on Delivery (COD). Collect ₹${total.toLocaleString('en-IN')} at delivery.`
            : `Order created via ${methodLabels[paymentMethod]}. Awaiting payment confirmation.`,
          timestamp: now,
          actor: actorEmail,
        },
      ],
      isDemoPayment: Boolean(store.paymentSettings.demoMode),
      guestTokenHash: guestToken ? hashGuestToken(guestToken) : undefined,
      createdAt: now,
      updatedAt: now,
    };

    store.orders.unshift(order);
    saveStore();
    res.status(201).json({ order: toPublicOrder(order), guestToken });
  });

  // Simulated PhonePe / Google Pay Demo Gateway callback (never collects PINs/passwords!)
  app.post('/api/orders/:id/demo-payment', requireAuth, (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({ error: 'PINs and banking passwords are never accepted.' });
      return;
    }
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.userId !== req.session!.userId && req.session!.role !== 'admin') {
      res.status(403).json({ error: 'You cannot update this order.' });
      return;
    }
    if (order.paymentStatus === 'paid_demo') {
      res.json({ order });
      return;
    }

    const outcome = req.body?.outcome === 'failed' ? 'failed' : 'paid_demo';
    const now = new Date().toISOString();
    const prefix = order.paymentMethod === 'phonepe' ? 'PPDEMO' : 'GPDEMO';

    if (outcome === 'paid_demo') {
      order.paymentStatus = 'paid_demo';
      order.paymentReference = `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      order.paymentNote = 'Test payment approved in Demo Mode. No real funds charged.';
      order.orderStatus = 'confirmed';
      order.statusHistory.push({
        status: 'confirmed',
        note: `Demo payment confirmed (${order.paymentReference}). Preparing your order.`,
        timestamp: now,
        actor: 'Demo Payment Gateway',
      });
    } else {
      order.paymentStatus = 'failed';
      order.paymentReference = `${prefix}-FAIL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      order.paymentNote = 'Test payment declined in Demo Mode.';
      order.statusHistory.push({
        status: order.orderStatus,
        note: 'Demo payment failed. You can retry checkout or choose another method.',
        timestamp: now,
        actor: 'Demo Payment Gateway',
      });
    }

    order.updatedAt = now;
    saveStore();
    res.json({ order });
  });

  // Submit Store QR UTR / Reference (Customer claims payment for admin verification)
  app.post('/api/orders/:id/submit-qr-ref', requireAuth, (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({ error: 'Never enter a UPI PIN or password.' });
      return;
    }
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.userId !== req.session!.userId && req.session!.role !== 'admin') {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const reference = sanitizeString(req.body?.reference, 40).replace(/[^a-zA-Z0-9\-]/g, '');
    if (reference.length < 6) {
      res.status(400).json({
        error: 'Please enter a valid 12-digit UTR / transaction reference number (at least 6 characters).',
      });
      return;
    }

    const now = new Date().toISOString();
    order.paymentStatus = 'awaiting_verification';
    order.paymentReference = reference.toUpperCase();
    order.isDemoPayment = Boolean(store.paymentSettings.demoMode);
    order.paymentNote = 'Customer submitted UPI UTR reference. Verify receipt in your PhonePe Business / Bank app before dispatch.';
    order.statusHistory.push({
      status: order.orderStatus,
      note: `UPI payment reference ${order.paymentReference} submitted for merchant verification.`,
      timestamp: now,
      actor: req.session!.email,
    });
    order.updatedAt = now;
    saveStore();
    res.json({ order });
  });

  // List authenticated customer's orders
  app.get('/api/orders/mine', requireAuth, (req: AuthenticatedRequest, res) => {
    const orders = store.orders.filter((o) => o.userId === req.session!.userId);
    res.json({ orders });
  });

  // Get single order (owner, admin/manager, or guest with matching X-Order-Token)
  app.get('/api/orders/:id', (req: AuthenticatedRequest, res) => {
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const session = extractSession(req);
    const isStaff = session && (session.role === 'admin' || session.role === 'manager');
    const isOwner = session && order.userId === session.userId;

    let isGuestOwner = false;
    const rawGuestToken = req.header('x-order-token');
    if (rawGuestToken && order.guestTokenHash) {
      const providedHash = Buffer.from(hashGuestToken(rawGuestToken), 'hex');
      const storedHash = Buffer.from(order.guestTokenHash, 'hex');
      isGuestOwner =
        providedHash.length === storedHash.length &&
        crypto.timingSafeEqual(providedHash, storedHash);
    }

    if (!isStaff && !isOwner && !isGuestOwner) {
      res.status(403).json({ error: 'You do not have access to this order.' });
      return;
    }
    res.json({ order: toPublicOrder(order) });
  });

  // Confirm Order (records order confirmation; keeps payment pending until store owner verifies receipt)
  app.post('/api/orders/:id/confirm-order', (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({ error: 'Never enter a UPI PIN or password.' });
      return;
    }
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const session = extractSession(req);
    const isStaff = session && (session.role === 'admin' || session.role === 'manager');
    const isOwner = session && order.userId === session.userId;

    let isGuestOwner = false;
    const rawGuestToken = req.header('x-order-token');
    if (rawGuestToken && order.guestTokenHash) {
      const providedHash = Buffer.from(hashGuestToken(rawGuestToken), 'hex');
      const storedHash = Buffer.from(order.guestTokenHash, 'hex');
      isGuestOwner =
        providedHash.length === storedHash.length &&
        crypto.timingSafeEqual(providedHash, storedHash);
    }

    if (!isStaff && !isOwner && !isGuestOwner) {
      res.status(403).json({ error: 'You do not have access to this order.' });
      return;
    }

    const now = new Date().toISOString();
    if (order.orderStatus === 'placed') {
      order.orderStatus = 'confirmed';
      order.statusHistory.push({
        status: 'confirmed',
        note:
          order.paymentStatus === 'paid_demo'
            ? 'Order confirmed — Payment OK, ready to ship.'
            : 'Order confirmed by customer. Awaiting payment confirmation before shipping.',
        timestamp: now,
        actor: session ? session.email : 'guest@checkout',
      });
      order.updatedAt = now;
      saveStore();
    }

    res.json({ order: toPublicOrder(order) });
  });

  // Payment Gateway: Create secure payment session (amount strictly from server order.total)
  app.post('/api/payments/create-session', async (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({ error: 'Never submit UPI PINs, card PINs, or banking passwords.' });
      return;
    }

    const orderId = sanitizeString(req.body?.orderId, 40);
    const preferredApp = sanitizeString(req.body?.method, 20) as PaymentMethod;
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!hasOrderAccess(req, order)) {
      res.status(403).json({ error: 'You do not have access to this order.' });
      return;
    }
    if (order.paymentStatus === 'paid_demo') {
      res.json({ mode: 'already_paid', order: toPublicOrder(order) });
      return;
    }

    if (
      preferredApp &&
      ['phonepe', 'gpay', 'paytm', 'upi_qr', 'cod', 'card', 'netbanking'].includes(preferredApp)
    ) {
      order.paymentMethod = preferredApp;
    }
    if (order.paymentMethod === 'cod') {
      res.json({ mode: 'cod', order: toPublicOrder(order) });
      return;
    }
    // Reset failed status back to pending on retry
    if (order.paymentStatus === 'failed') {
      order.paymentStatus = 'pending';
      order.paymentNote = 'Payment retry started.';
      order.updatedAt = new Date().toISOString();
      saveStore();
    }

    const rzp = getRazorpayCreds();
    const pp = getPhonePeCreds();
    const configuredProvider: GatewayProvider =
      store.paymentSettings.gatewayProvider === 'phonepe_pg' && pp.ready
        ? 'phonepe_pg'
        : store.paymentSettings.gatewayProvider === 'razorpay' && rzp.ready
        ? 'razorpay'
        : rzp.ready && store.paymentSettings.gatewayProvider !== 'upi_direct'
        ? 'razorpay'
        : pp.ready && store.paymentSettings.gatewayProvider !== 'upi_direct'
        ? 'phonepe_pg'
        : 'upi_direct';

    const amountPaise = Math.round(order.total * 100);
    if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
      res.status(400).json({ error: 'Invalid order total.' });
      return;
    }

    // 1. Razorpay Standard Checkout (supports PhonePe & Google Pay UPI natively)
    if (configuredProvider === 'razorpay' && rzp.ready) {
      try {
        const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const apiRes = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountPaise,
            currency: 'INR',
            receipt: order.id,
            notes: {
              storeOrderId: order.id,
              preferredApp: order.paymentMethod,
            },
          }),
        });
        const data = (await apiRes.json()) as any;
        if (!apiRes.ok || !data?.id) {
          res.status(502).json({
            error: data?.error?.description || 'Unable to start Razorpay payment session.',
          });
          return;
        }
        order.gatewayProvider = 'razorpay';
        order.gatewayOrderId = String(data.id);
        order.updatedAt = new Date().toISOString();
        saveStore();

        res.json({
          mode: 'razorpay',
          orderId: order.id,
          keyId: rzp.keyId,
          razorpayOrderId: String(data.id),
          amountPaise,
          currency: 'INR',
          merchantName: store.paymentSettings.merchantName,
          preferredApp: order.paymentMethod,
          customerName: order.shippingAddress.recipientName,
          customerMobile: order.shippingAddress.mobile,
          customerEmail: order.customerEmail !== 'guest-order@local' ? order.customerEmail : '',
        });
        return;
      } catch {
        res.status(502).json({ error: 'Could not reach payment gateway. Please try again.' });
        return;
      }
    }

    // 2. PhonePe Payment Gateway (/pg/v1/pay with SHA-256 X-VERIFY)
    if (configuredProvider === 'phonepe_pg' && pp.ready) {
      try {
        const baseUrl = getPublicBaseUrl(req);
        const merchantTransactionId = `${order.id.replace(/[^A-Z0-9]/gi, '')}-${Date.now()
          .toString(36)
          .toUpperCase()}`;
        const payload = {
          merchantId: pp.merchantId,
          merchantTransactionId,
          merchantUserId: order.userId === 'guest' ? `GUEST-${order.id}` : order.userId,
          amount: amountPaise,
          redirectUrl: `${baseUrl}/?payment_return=1&order=${encodeURIComponent(
            order.id
          )}&provider=phonepe_pg`,
          redirectMode: 'REDIRECT',
          callbackUrl: `${baseUrl}/api/payments/webhook/phonepe`,
          mobileNumber: order.shippingAddress.mobile.replace(/\D/g, '').slice(-10),
          paymentInstrument: { type: 'PAY_PAGE' },
        };
        const base64Payload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64');
        const checksum =
          crypto.createHash('sha256').update(`${base64Payload}/pg/v1/pay${pp.saltKey}`).digest('hex') +
          `###${pp.saltIndex}`;

        const apiRes = await fetch(`${pp.baseUrl}/pg/v1/pay`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-VERIFY': checksum,
          },
          body: JSON.stringify({ request: base64Payload }),
        });
        const data = (await apiRes.json()) as any;
        const redirectUrl = String(data?.data?.instrumentResponse?.redirectInfo?.url || '');
        if (!apiRes.ok || !data?.success || !isAllowedGatewayUrl(redirectUrl)) {
          res.status(502).json({
            error: data?.message || 'Unable to start PhonePe Payment Gateway session.',
          });
          return;
        }
        order.gatewayProvider = 'phonepe_pg';
        order.gatewayOrderId = merchantTransactionId;
        order.updatedAt = new Date().toISOString();
        saveStore();

        res.json({
          mode: 'phonepe_pg',
          orderId: order.id,
          redirectUrl,
          merchantTransactionId,
        });
        return;
      } catch {
        res.status(502).json({ error: 'Could not reach PhonePe Payment Gateway. Please try again.' });
        return;
      }
    }

    // 3. Approved fallback when live gateway secrets are not yet configured in Settings -> Secrets
    order.gatewayProvider = 'upi_direct';
    order.updatedAt = new Date().toISOString();
    saveStore();
    const links = buildServerUpiLinks(order);
    res.json({
      mode: 'upi_fallback',
      orderId: order.id,
      amount: order.total,
      merchantName: store.paymentSettings.merchantName,
      upiId: store.paymentSettings.upiId,
      ...links,
      message:
        'Live gateway credentials are not yet configured in Settings → Secrets. Use an approved UPI app or scan the QR code below. Payment is verified once confirmed by the server or store owner.',
    });
  });

  // Payment Gateway: Server-side transaction verification (NEVER marks paid from client flags alone!)
  app.post('/api/payments/verify', async (req: AuthenticatedRequest, res) => {
    const orderId = sanitizeString(req.body?.orderId, 40);
    const action = sanitizeString(req.body?.action, 20);
    const order = store.orders.find((o) => o.id === orderId);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!hasOrderAccess(req, order)) {
      res.status(403).json({ error: 'You do not have access to this order.' });
      return;
    }

    if (order.paymentStatus === 'paid_demo') {
      res.json({ verified: true, status: 'paid', order: toPublicOrder(order) });
      return;
    }

    // Explicit cancelled/abandoned checkout notification (never downgrades a paid order)
    if (action === 'cancel') {
      const reason =
        sanitizeString(req.body?.reason, 240) ||
        'Payment was cancelled before completion. You can retry anytime.';
      markOrderFailedByGateway(
        order,
        order.gatewayProvider || 'upi_direct',
        reason,
        '',
        'gateway-checkout'
      );
      res.json({ verified: false, status: 'cancelled', order: toPublicOrder(order) });
      return;
    }

    // Razorpay HMAC-SHA256 signature + server-to-server payment status fetch
    if (
      order.gatewayProvider === 'razorpay' &&
      req.body?.razorpay_order_id &&
      req.body?.razorpay_payment_id &&
      req.body?.razorpay_signature
    ) {
      const rzp = getRazorpayCreds();
      if (!rzp.ready) {
        res.status(400).json({ error: 'Razorpay credentials are not configured on the server.' });
        return;
      }
      const rzpOrderId = sanitizeString(req.body.razorpay_order_id, 120);
      const rzpPaymentId = sanitizeString(req.body.razorpay_payment_id, 120);
      const rzpSignature = sanitizeString(req.body.razorpay_signature, 200);

      if (order.gatewayOrderId && rzpOrderId !== order.gatewayOrderId) {
        res.status(400).json({ error: 'Order ID mismatch during payment verification.' });
        return;
      }

      const expectedSig = crypto
        .createHmac('sha256', rzp.keySecret)
        .update(`${rzpOrderId}|${rzpPaymentId}`)
        .digest('hex');

      if (!timingSafeHexEqual(expectedSig, rzpSignature)) {
        markOrderFailedByGateway(
          order,
          'razorpay',
          'Payment signature verification failed. Order kept unpaid.',
          rzpPaymentId,
          'razorpay-verify'
        );
        res.status(400).json({
          verified: false,
          status: 'failed',
          error: 'Payment verification signature failed.',
          order: toPublicOrder(order),
        });
        return;
      }

      try {
        const authHeader = Buffer.from(`${rzp.keyId}:${rzp.keySecret}`).toString('base64');
        const payRes = await fetch(
          `https://api.razorpay.com/v1/payments/${encodeURIComponent(rzpPaymentId)}`,
          { headers: { Authorization: `Basic ${authHeader}` } }
        );
        const payData = (await payRes.json()) as any;
        const expectedPaise = Math.round(order.total * 100);
        if (
          payRes.ok &&
          payData?.order_id === rzpOrderId &&
          Number(payData?.amount) === expectedPaise &&
          (payData?.status === 'captured' || payData?.status === 'authorized')
        ) {
          const ref = String(payData?.acquirer_data?.upi_transaction_id || rzpPaymentId);
          markOrderPaidByGateway(
            order,
            'razorpay',
            rzpPaymentId,
            ref,
            `Payment verified by Razorpay (${ref}) — order is ready to ship.`,
            'razorpay-api'
          );
          res.json({ verified: true, status: 'paid', order: toPublicOrder(order) });
          return;
        }
        res.json({ verified: false, status: 'pending', order: toPublicOrder(order) });
        return;
      } catch {
        res.status(502).json({ error: 'Unable to reach Razorpay to confirm transaction status.' });
        return;
      }
    }

    // PhonePe PG server-to-server Status API check
    if (order.gatewayProvider === 'phonepe_pg' && order.gatewayOrderId) {
      const pp = getPhonePeCreds();
      if (pp.ready) {
        try {
          const pathSuffix = `/pg/v1/status/${pp.merchantId}/${order.gatewayOrderId}`;
          const checksum =
            crypto.createHash('sha256').update(`${pathSuffix}${pp.saltKey}`).digest('hex') +
            `###${pp.saltIndex}`;
          const statusRes = await fetch(`${pp.baseUrl}${pathSuffix}`, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'X-VERIFY': checksum,
              'X-MERCHANT-ID': pp.merchantId,
            },
          });
          const statusData = (await statusRes.json()) as any;
          const expectedPaise = Math.round(order.total * 100);
          if (
            statusRes.ok &&
            statusData?.success &&
            statusData?.code === 'PAYMENT_SUCCESS' &&
            Number(statusData?.data?.amount) === expectedPaise
          ) {
            const ref = String(
              statusData?.data?.paymentInstrument?.utr ||
                statusData?.data?.transactionId ||
                order.gatewayOrderId
            );
            markOrderPaidByGateway(
              order,
              'phonepe_pg',
              String(statusData?.data?.transactionId || order.gatewayOrderId),
              ref,
              `Payment verified by PhonePe PG (${ref}) — order is ready to ship.`,
              'phonepe-api'
            );
            res.json({ verified: true, status: 'paid', order: toPublicOrder(order) });
            return;
          }
          if (
            statusData?.code === 'PAYMENT_ERROR' ||
            statusData?.code === 'PAYMENT_DECLINED' ||
            statusData?.code === 'PAYMENT_CANCELLED'
          ) {
            markOrderFailedByGateway(
              order,
              'phonepe_pg',
              statusData?.message || 'PhonePe payment failed or was cancelled.',
              String(statusData?.data?.transactionId || ''),
              'phonepe-api'
            );
            res.json({ verified: false, status: 'failed', order: toPublicOrder(order) });
            return;
          }
        } catch {
          res.status(502).json({ error: 'Unable to check PhonePe transaction status.' });
          return;
        }
      }
    }

    // Default: report current server-side verified state without trusting client claims
    res.json({
      verified: false,
      status: order.paymentStatus === 'failed' ? 'failed' : 'pending',
      order: toPublicOrder(order),
    });
  });

  // Trusted Webhook Callback: Razorpay (HMAC-SHA256 verified against raw wire bytes)
  app.post('/api/payments/webhook/razorpay', (req, res) => {
    const rzp = getRazorpayCreds();
    if (!rzp.webhookReady) {
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }
    const sig = String(req.header('x-razorpay-signature') || '');
    const rawBody = (req as express.Request & { rawBody?: Buffer }).rawBody;
    if (!rawBody || !sig) {
      res.status(400).json({ error: 'Missing signature or body.' });
      return;
    }
    const expected = crypto.createHmac('sha256', rzp.webhookSecret).update(rawBody).digest('hex');
    if (!timingSafeHexEqual(expected, sig)) {
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const event = String(req.body?.event || '');
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;
    const rzpOrderId = String(paymentEntity?.order_id || orderEntity?.id || '');
    const order = store.orders.find((o) => o.gatewayOrderId && o.gatewayOrderId === rzpOrderId);

    if (order) {
      const expectedPaise = Math.round(order.total * 100);
      const webhookAmount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? NaN);
      if (
        (event === 'payment.captured' || event === 'order.paid') &&
        Number.isFinite(webhookAmount) &&
        webhookAmount === expectedPaise
      ) {
        const payId = String(paymentEntity?.id || rzpOrderId);
        const ref = String(paymentEntity?.acquirer_data?.upi_transaction_id || payId);
        markOrderPaidByGateway(
          order,
          'razorpay',
          payId,
          ref,
          `Payment verified via Razorpay webhook (${ref}) — order is ready to ship.`,
          'razorpay-webhook'
        );
      } else if (event === 'payment.failed') {
        markOrderFailedByGateway(
          order,
          'razorpay',
          String(paymentEntity?.error_description || 'Payment failed at gateway.'),
          String(paymentEntity?.id || ''),
          'razorpay-webhook'
        );
      }
    }
    res.json({ received: true });
  });

  // Trusted Webhook Callback: PhonePe PG (X-VERIFY SHA-256 checksum verified)
  app.post('/api/payments/webhook/phonepe', (req, res) => {
    const pp = getPhonePeCreds();
    if (!pp.ready) {
      res.status(503).json({ error: 'PhonePe gateway not configured.' });
      return;
    }
    const xVerify = String(req.header('x-verify') || '');
    const base64Response = String(req.body?.response || '');
    if (!xVerify || !base64Response) {
      res.status(400).json({ error: 'Missing PhonePe verification payload.' });
      return;
    }
    const expected =
      crypto.createHash('sha256').update(`${base64Response}${pp.saltKey}`).digest('hex') +
      `###${pp.saltIndex}`;
    if (!timingSafeHexEqual(expected, xVerify)) {
      res.status(401).json({ error: 'Invalid PhonePe signature.' });
      return;
    }

    try {
      const decoded = JSON.parse(Buffer.from(base64Response, 'base64').toString('utf8')) as any;
      const merchantTxId = String(decoded?.data?.merchantTransactionId || '');
      const order = store.orders.find((o) => o.gatewayOrderId && o.gatewayOrderId === merchantTxId);
      if (order) {
        const expectedPaise = Math.round(order.total * 100);
        if (decoded?.code === 'PAYMENT_SUCCESS' && Number(decoded?.data?.amount) === expectedPaise) {
          const ref = String(
            decoded?.data?.paymentInstrument?.utr || decoded?.data?.transactionId || merchantTxId
          );
          markOrderPaidByGateway(
            order,
            'phonepe_pg',
            String(decoded?.data?.transactionId || merchantTxId),
            ref,
            `Payment verified via PhonePe webhook (${ref}) — order is ready to ship.`,
            'phonepe-webhook'
          );
        } else if (
          decoded?.code === 'PAYMENT_ERROR' ||
          decoded?.code === 'PAYMENT_DECLINED' ||
          decoded?.code === 'PAYMENT_CANCELLED'
        ) {
          markOrderFailedByGateway(
            order,
            'phonepe_pg',
            String(decoded?.message || 'PhonePe payment failed.'),
            String(decoded?.data?.transactionId || ''),
            'phonepe-webhook'
          );
        }
      }
    } catch {
      res.status(400).json({ error: 'Malformed PhonePe callback payload.' });
      return;
    }
    res.json({ received: true });
  });

  // Public Order Status Tracker (requires matching Order ID + Mobile last 4 or Email)
  app.post('/api/orders/track', (req, res) => {
    const orderId = sanitizeString(req.body?.orderId, 40).toUpperCase();
    const verifier = sanitizeString(req.body?.verifier, 160).toLowerCase();
    if (!orderId || !verifier) {
      res.status(400).json({ error: 'Please enter both Order ID and your registered email or mobile number.' });
      return;
    }

    const order = store.orders.find((o) => o.id.toUpperCase() === orderId);
    if (!order) {
      res.status(404).json({ error: 'No matching order found. Please check your Order ID and email/mobile.' });
      return;
    }

    const cleanVerifierMobile = verifier.replace(/[\s\-()]/g, '');
    const orderMobileClean = order.customerMobile.replace(/[\s\-()]/g, '');
    const matchesEmail = order.customerEmail.toLowerCase() === verifier;
    const matchesMobile =
      cleanVerifierMobile.length >= 4 &&
      (orderMobileClean === cleanVerifierMobile || orderMobileClean.endsWith(cleanVerifierMobile));

    if (!matchesEmail && !matchesMobile) {
      res.status(404).json({ error: 'No matching order found. Please check your Order ID and email/mobile.' });
      return;
    }

    res.json({
      order: {
        id: order.id,
        items: order.items,
        subtotal: order.subtotal,
        shippingFee: order.shippingFee,
        total: order.total,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        paymentReference: order.paymentReference,
        gatewayProvider: order.gatewayProvider,
        gatewayTransactionRef: order.gatewayTransactionRef,
        orderStatus: order.orderStatus,
        statusHistory: order.statusHistory,
        shippingCity: order.shippingAddress.city,
        shippingState: order.shippingAddress.state,
        isDemoPayment: order.isDemoPayment,
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      },
    });
  });

  // ==========================
  // ADMIN PANEL ROUTES (RBAC)
  // ==========================

  app.get('/api/admin/overview', requireRoles('admin', 'manager'), (_req, res) => {
    const totalRevenue = store.orders
      .filter((o) => o.paymentStatus === 'paid_demo' && o.orderStatus !== 'cancelled')
      .reduce((sum, o) => sum + o.total, 0);
    const pendingOrders = store.orders.filter(
      (o) => !['delivered', 'cancelled'].includes(o.orderStatus)
    ).length;
    const lowStockVariants = store.products.reduce(
      (count, p) => count + p.sizes.filter((s) => s.stock > 0 && s.stock <= 5).length,
      0
    );
    const awaitingVerification = store.orders.filter(
      (o) => o.paymentStatus === 'awaiting_verification'
    ).length;

    res.json({
      stats: {
        totalProducts: store.products.length,
        totalOrders: store.orders.length,
        totalCustomers: store.users.filter((u) => u.role === 'customer').length,
        totalRevenue,
        pendingOrders,
        lowStockVariants,
        awaitingVerification,
      },
    });
  });

  // Upload image (product photo or store QR code)
  app.post('/api/admin/upload', requireRoles('admin', 'manager'), (req: AuthenticatedRequest, res) => {
    const purpose = req.body?.purpose === 'qr' ? 'qr' : 'product';
    if (purpose === 'qr' && req.session!.role !== 'admin') {
      res.status(403).json({ error: 'Only admins can update the store payment QR code.' });
      return;
    }

    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPEG, or WebP images are allowed.' });
      return;
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
      res.status(400).json({ error: 'Image file must be under 2 MB.' });
      return;
    }

    const detected = detectImageType(buffer);
    if (!detected) {
      res.status(400).json({ error: 'Uploaded file does not match a valid PNG, JPEG, or WebP image.' });
      return;
    }

    const filename = `${crypto.randomUUID()}.${detected.ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload path.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    const publicUrl = `/uploads/${filename}`;

    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      purpose === 'qr' ? 'QR_IMAGE_UPLOADED' : 'PRODUCT_IMAGE_UPLOADED',
      purpose === 'qr' ? 'payment' : 'product',
      filename,
      `Uploaded ${purpose === 'qr' ? 'payment QR code' : 'product photo'} (${Math.round(
        buffer.length / 1024
      )} KB).`
    );
    saveStore();
    res.status(201).json({ url: publicUrl });
  });

  // Admin Products CRUD
  app.post('/api/admin/products', requireRoles('admin', 'manager'), (req: AuthenticatedRequest, res) => {
    const name = sanitizeString(req.body?.name, 120);
    const sku = sanitizeString(req.body?.sku, 40) || `KL-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    const category = sanitizeString(req.body?.category, 60) || 'Essentials';
    const price = Math.round(Number(req.body?.price));
    const compareAtPriceRaw = req.body?.compareAtPrice ? Math.round(Number(req.body.compareAtPrice)) : undefined;
    const description = sanitizeString(req.body?.description, 1500);
    const fabric = sanitizeString(req.body?.fabric, 160) || 'Cotton blend';
    const fit = sanitizeString(req.body?.fit, 120) || 'Regular fit';
    const care = sanitizeString(req.body?.care, 160) || 'Cold gentle wash';
    const featured = Boolean(req.body?.featured);
    const isDemo = req.body?.isDemo !== false;

    if (!name || !Number.isFinite(price) || price <= 0 || !description) {
      res.status(400).json({ error: 'Name, positive price, and description are required.' });
      return;
    }

    const rawSizes = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
    const sizes: SizeOption[] = rawSizes
      .map((s: any) => ({
        label: sanitizeString(s?.label, 20),
        stock: Math.max(0, Math.min(10000, Math.floor(Number(s?.stock) || 0))),
      }))
      .filter((s: SizeOption) => s.label.length > 0);

    if (sizes.length === 0) {
      res.status(400).json({ error: 'Please add at least one size option.' });
      return;
    }

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
    const images = rawImages
      .filter((u: unknown): u is string => typeof u === 'string' && isSafeImageUrl(u))
      .slice(0, 6);

    const now = new Date().toISOString();
    const product: Product = {
      id: `prod-${crypto.randomUUID().slice(0, 8)}`,
      sku,
      name,
      category,
      price,
      compareAtPrice:
        compareAtPriceRaw && Number.isFinite(compareAtPriceRaw) && compareAtPriceRaw > price
          ? compareAtPriceRaw
          : undefined,
      description,
      fabric,
      fit,
      care,
      images,
      sizes,
      featured,
      isDemo,
      createdAt: now,
      updatedAt: now,
    };

    store.products.unshift(product);
    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'PRODUCT_CREATED',
      'product',
      product.id,
      `Added product "${product.name}" (₹${product.price}) with sizes ${sizes.map((s) => s.label).join(', ')}.`
    );
    saveStore();
    res.status(201).json({ product });
  });

  app.put('/api/admin/products/:id', requireRoles('admin', 'manager'), (req: AuthenticatedRequest, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const name = sanitizeString(req.body?.name, 120);
    const sku = sanitizeString(req.body?.sku, 40) || product.sku;
    const category = sanitizeString(req.body?.category, 60) || product.category;
    const price = Math.round(Number(req.body?.price));
    const compareAtPriceRaw = req.body?.compareAtPrice ? Math.round(Number(req.body.compareAtPrice)) : undefined;
    const description = sanitizeString(req.body?.description, 1500);
    const fabric = sanitizeString(req.body?.fabric, 160);
    const fit = sanitizeString(req.body?.fit, 120);
    const care = sanitizeString(req.body?.care, 160);

    if (!name || !Number.isFinite(price) || price <= 0 || !description) {
      res.status(400).json({ error: 'Name, positive price, and description are required.' });
      return;
    }

    const rawSizes = Array.isArray(req.body?.sizes) ? req.body.sizes : [];
    const sizes: SizeOption[] = rawSizes
      .map((s: any) => ({
        label: sanitizeString(s?.label, 20),
        stock: Math.max(0, Math.min(10000, Math.floor(Number(s?.stock) || 0))),
      }))
      .filter((s: SizeOption) => s.label.length > 0);

    if (sizes.length === 0) {
      res.status(400).json({ error: 'At least one size option is required.' });
      return;
    }

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : product.images;
    const images = rawImages
      .filter((u: unknown): u is string => typeof u === 'string' && isSafeImageUrl(u))
      .slice(0, 6);

    const oldPrice = product.price;
    product.name = name;
    product.sku = sku;
    product.category = category;
    product.price = price;
    product.compareAtPrice =
      compareAtPriceRaw && Number.isFinite(compareAtPriceRaw) && compareAtPriceRaw > price
        ? compareAtPriceRaw
        : undefined;
    product.description = description;
    product.fabric = fabric || product.fabric;
    product.fit = fit || product.fit;
    product.care = care || product.care;
    product.sizes = sizes;
    product.images = images;
    product.featured = Boolean(req.body?.featured);
    product.isDemo = Boolean(req.body?.isDemo);
    product.updatedAt = new Date().toISOString();

    const priceNote = oldPrice !== price ? ` (price ₹${oldPrice} → ₹${price})` : '';
    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'PRODUCT_UPDATED',
      'product',
      product.id,
      `Updated "${product.name}"${priceNote}; sizes: ${sizes.map((s) => `${s.label}:${s.stock}`).join(', ')}.`
    );
    saveStore();
    res.json({ product });
  });

  app.patch('/api/admin/products/:id/price', requireRoles('admin', 'manager'), (req: AuthenticatedRequest, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const price = Math.round(Number(req.body?.price));
    if (!Number.isFinite(price) || price <= 0 || price > 10000000) {
      res.status(400).json({ error: 'Please enter a valid positive price in INR.' });
      return;
    }

    const oldPrice = product.price;
    product.price = price;

    if (req.body && Object.prototype.hasOwnProperty.call(req.body, 'compareAtPrice')) {
      const compareAtPriceRaw =
        req.body.compareAtPrice !== null && req.body.compareAtPrice !== ''
          ? Math.round(Number(req.body.compareAtPrice))
          : undefined;
      product.compareAtPrice =
        compareAtPriceRaw && Number.isFinite(compareAtPriceRaw) && compareAtPriceRaw > price
          ? compareAtPriceRaw
          : undefined;
    } else if (product.compareAtPrice && product.compareAtPrice <= price) {
      product.compareAtPrice = undefined;
    }

    product.updatedAt = new Date().toISOString();
    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'PRODUCT_UPDATED',
      'product',
      product.id,
      `Updated cost for "${product.name}" (₹${oldPrice} → ₹${price}).`
    );
    saveStore();
    res.json({ product });
  });

  app.delete('/api/admin/products/:id', requireRoles('admin'), (req: AuthenticatedRequest, res) => {
    const idx = store.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const [removed] = store.products.splice(idx, 1);
    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'PRODUCT_DELETED',
      'product',
      removed.id,
      `Removed product "${removed.name}" (${removed.sku}).`
    );
    saveStore();
    res.json({ ok: true });
  });

  // Admin Orders Management
  app.get('/api/admin/orders', requireRoles('admin', 'manager'), (_req, res) => {
    res.json({ orders: store.orders.map(toPublicOrder) });
  });

  app.patch('/api/admin/orders/:id', requireRoles('admin', 'manager'), (req: AuthenticatedRequest, res) => {
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const nextOrderStatus = req.body?.orderStatus;
    const nextPaymentStatus = req.body?.paymentStatus;
    const note = sanitizeString(req.body?.note, 300);
    const changes: string[] = [];

    if (nextOrderStatus !== undefined) {
      if (!isValidTransitionStatus(nextOrderStatus)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }
      if (order.orderStatus !== nextOrderStatus) {
        // Restore stock if cancelled
        if (nextOrderStatus === 'cancelled' && order.orderStatus !== 'cancelled') {
          for (const item of order.items) {
            const p = store.products.find((prod) => prod.id === item.productId);
            const sz = p?.sizes.find((s) => s.label === item.size);
            if (sz) sz.stock += item.quantity;
          }
        }
        changes.push(`order ${order.orderStatus} → ${nextOrderStatus}`);
        order.orderStatus = nextOrderStatus;
      }
    }

    if (nextPaymentStatus !== undefined) {
      if (!isValidPaymentStatus(nextPaymentStatus)) {
        res.status(400).json({ error: 'Invalid payment status.' });
        return;
      }
      if (order.paymentStatus !== nextPaymentStatus) {
        changes.push(`payment ${order.paymentStatus} → ${nextPaymentStatus}`);
        order.paymentStatus = nextPaymentStatus;
        if (nextPaymentStatus === 'paid_demo') {
          order.paymentNote = 'Payment received (OK) — order is ready to ship.';
          if (!nextOrderStatus && order.orderStatus === 'placed') {
            order.orderStatus = 'confirmed';
            changes.push('order placed → confirmed');
          }
        }
      }
    }

    if (changes.length > 0 || note) {
      const now = new Date().toISOString();
      order.updatedAt = now;
      order.statusHistory.push({
        status: order.orderStatus,
        note: note || `Updated: ${changes.join(', ')}.`,
        timestamp: now,
        actor: req.session!.email,
      });
      appendAudit(
        { email: req.session!.email, role: req.session!.role },
        'ORDER_UPDATED',
        'order',
        order.id,
        `Order ${order.id}: ${changes.join(', ') || 'added status note'}${note ? ` — "${note}"` : ''}.`
      );
      saveStore();
    }

    res.json({ order });
  });

  // Admin Customers & Role Management
  app.get('/api/admin/customers', requireRoles('admin', 'manager'), (_req, res) => {
    const customers = store.users.map((u) =>
      sanitizeUser(
        u,
        store.orders.filter((o) => o.userId === u.id).length
      )
    );
    res.json({ customers });
  });

  app.patch('/api/admin/customers/:id/role', requireRoles('admin'), (req: AuthenticatedRequest, res) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const nextRole = sanitizeString(req.body?.role, 20) as UserRole;
    if (!['customer', 'manager', 'admin'].includes(nextRole)) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (target.id === req.session!.userId && nextRole !== 'admin') {
      res.status(400).json({ error: 'You cannot remove your own admin access.' });
      return;
    }
    const oldRole = target.role;
    target.role = nextRole;
    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'ROLE_CHANGED',
      'customer',
      target.id,
      `Changed role for ${target.email} from ${oldRole} to ${nextRole}.`
    );
    saveStore();
    res.json({ customer: sanitizeUser(target) });
  });

  // Admin Payment Gateway Readiness Status (non-secret booleans and webhook URLs only)
  app.get('/api/admin/gateway-status', requireRoles('admin', 'manager'), (req, res) => {
    res.json({ paymentSettings: buildPublicPaymentSettings(req) });
  });

  // Admin Payment Settings & QR Code (never accepts or stores secret keys in JSON file!)
  app.put('/api/admin/payment-settings', requireRoles('admin'), (req: AuthenticatedRequest, res) => {
    if (hasForbiddenPinField(req.body)) {
      res.status(400).json({ error: 'Payment settings must never include PINs or passwords.' });
      return;
    }
    const forbiddenSecretKeys = [
      'keySecret',
      'razorpayKeySecret',
      'webhookSecret',
      'razorpayWebhookSecret',
      'saltKey',
      'phonePeSaltKey',
    ];
    for (const k of forbiddenSecretKeys) {
      if (req.body && req.body[k]) {
        res.status(400).json({
          error:
            'Secret keys must be configured in Settings → Secrets (environment variables), never saved in app settings.',
        });
        return;
      }
    }

    const merchantName = sanitizeString(req.body?.merchantName, 120);
    const upiId = sanitizeString(req.body?.upiId, 120);
    const verifiedMerchantLabel =
      sanitizeString(req.body?.verifiedMerchantLabel, 140) ||
      'Verified Store Owner Merchant Account';
    const qrCodeUrl = sanitizeString(req.body?.qrCodeUrl, 300);
    const instructions = sanitizeString(req.body?.instructions, 1000);
    const gatewayProviderRaw = sanitizeString(req.body?.gatewayProvider, 30) as GatewayProvider;
    const gatewayProvider: GatewayProvider = ['razorpay', 'phonepe_pg', 'upi_direct'].includes(
      gatewayProviderRaw
    )
      ? gatewayProviderRaw
      : 'upi_direct';
    const gatewayMode: 'test' | 'live' = req.body?.gatewayMode === 'live' ? 'live' : 'test';
    const razorpayKeyId = sanitizeString(req.body?.razorpayKeyId, 80);
    const phonePeMerchantId = sanitizeString(req.body?.phonePeMerchantId, 80);
    const phonePeSaltIndex = sanitizeString(req.body?.phonePeSaltIndex, 10) || '1';

    if (!merchantName || !upiId) {
      res.status(400).json({ error: 'Merchant name and UPI ID are required.' });
      return;
    }
    if (qrCodeUrl && !isSafeImageUrl(qrCodeUrl)) {
      res.status(400).json({ error: 'QR code URL must be an uploaded image or valid HTTPS URL.' });
      return;
    }

    store.paymentSettings = {
      merchantName,
      upiId,
      verifiedMerchantLabel,
      qrCodeUrl,
      instructions,
      phonePeEnabled: Boolean(req.body?.phonePeEnabled),
      gpayEnabled: Boolean(req.body?.gpayEnabled),
      paytmEnabled: req.body?.paytmEnabled !== false,
      upiQrEnabled: Boolean(req.body?.upiQrEnabled),
      codEnabled: req.body?.codEnabled !== false,
      codMaxAmount: Math.max(0, Math.round(Number(req.body?.codMaxAmount ?? 10000) || 0)),
      cardEnabled: req.body?.cardEnabled !== false,
      netbankingEnabled: req.body?.netbankingEnabled !== false,
      freeShippingThreshold: Math.max(0, Math.round(Number(req.body?.freeShippingThreshold) || 0)),
      flatShippingFee: Math.max(0, Math.round(Number(req.body?.flatShippingFee) || 0)),
      demoMode: Boolean(req.body?.demoMode),
      gatewayProvider,
      gatewayMode,
      razorpayKeyId,
      phonePeMerchantId,
      phonePeSaltIndex,
      updatedAt: new Date().toISOString(),
      updatedBy: req.session!.email,
    };

    appendAudit(
      { email: req.session!.email, role: req.session!.role },
      'PAYMENT_SETTINGS_UPDATED',
      'payment',
      'settings',
      `Updated payment settings for "${merchantName}" (${upiId}); gateway=${gatewayProvider} (${gatewayMode}); QR ${qrCodeUrl ? 'set' : 'default demo'}.`
    );
    saveStore();
    res.json({ paymentSettings: buildPublicPaymentSettings(req) });
  });

  // Admin Audit Logs & Contact Inbox
  app.get('/api/admin/audit-logs', requireRoles('admin', 'manager'), (_req, res) => {
    res.json({ auditLogs: store.auditLogs });
  });

  app.get('/api/admin/messages', requireRoles('admin', 'manager'), (_req, res) => {
    res.json({ messages: store.contactMessages });
  });

  // Serve Vite or static dist
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cloth dekho server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
