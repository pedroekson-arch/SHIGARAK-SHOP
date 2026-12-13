import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  type FunctionDeclaration,
  GoogleGenAI,
  ThinkingLevel,
  Type,
} from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  buildWhatsappOrderMessage,
  buildWhatsappUrl,
  calculateSuggestedOrderPoints,
  DEFAULT_APP_PUBLISHING_CONFIG,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_BANK_NAME,
  DEFAULT_CATALOG,
  DEFAULT_COUPON_DISCOUNT_PERCENT,
  DEFAULT_CURRENCY_CONFIG,
  DEFAULT_SHOP_BANNER,
  DEFAULT_STORE_BANNER,
  DELIVERY_SEAL_TEXT,
  EXCHANGE_RATE_KZ_PER_USD,
  formatPriceByRegion,
  getRegionPaymentGuide,
  INTERNATIONAL_FEE_NOTE,
  isBankTransferMethod,
  isUsdtRateAlertActive,
  LOYALTY_POINTS_TARGET,
  normalizeOwnerPassword,
  OFFICIAL_BRANDED_URL,
  OWNER_DEFAULT_EMAIL,
  OWNER_DEFAULT_WHATSAPP,
  OWNER_OFFICIAL_PHONE_DISPLAY,
  OWNER_OFFICIAL_PHONE_LOCAL,
  PAYMENT_METHODS,
  PAYMENT_SEAL_TEXT,
  sanitizeCurrencyConfig,
  sanitizeCustomerBotPermissions,
  sanitizeOwnerBotPermissions,
  STORE_BACKGROUND_IMAGE,
  STORE_BRAND_PATH,
  STORE_COMPARISON_TITLE,
  USDT_ALERT_MESSAGE,
  type AdminCustomerOverview,
  type AppPublishingConfig,
  type BannedEntry,
  type BlockedIpEntry,
  type ChatAttachment,
  type ChatMessageRecord,
  type ClientUser,
  type CouponRecord,
  type CurrencyRateConfig,
  type CustomerTrustTag,
  type OwnerBotMessage,
  type ShigaBotGuideTargetId,
  type OrderRecord,
  type PaymentMethod,
  type ProductItem,
  type PublicRaffleShowcase,
  type PublicReviewStats,
  type RaffleConfig,
  type RaffleWinnerRecord,
  type RegionOption,
  type SecurityAlertConfig,
  type SecurityAlertRecord,
  type SecurityAlertType,
  type SecurityShieldStats,
  type StoreBannerConfig,
  type StoreReviewRecord,
} from './src/shared/catalog.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');
const REVIEWS_ARCHIVE_PATH = path.resolve(DATA_DIR, 'reviews.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

interface StoredSession {
  sub: string;
  role: 'user' | 'admin';
  exp: number;
}

interface StoredUser extends ClientUser {
  passwordHash: string;
}

interface GroundingSourceLink {
  title: string;
  uri: string;
}

interface RestoredCustomerBucket {
  id: string;
  name: string;
  email: string;
  defaultUid: string;
  defaultGameName: string;
  createdAt: string;
  authMethod?: 'google' | 'password';
  trustTag?: CustomerTrustTag;
  ownerNote?: string;
  loyaltyPoints?: number;
  totalPointsEarned?: number;
  couponsEarnedCount?: number;
  messages: ChatMessageRecord[];
}

interface StoreState {
  users: StoredUser[];
  restoredCustomerData: Record<string, RestoredCustomerBucket>;
  products: ProductItem[];
  orders: OrderRecord[];
  orderSeq: number;
  coupons: CouponRecord[];
  couponDiscountPercent: number;
  raffleConfig: RaffleConfig;
  reviews: StoreReviewRecord[];
  deletedReviewIds?: string[];
  messages: Record<string, ChatMessageRecord[]>;
  ownerMessages: OwnerBotMessage[];
  banned: BannedEntry[];
  blockedIps: BlockedIpEntry[];
  securityStats: Omit<SecurityShieldStats, 'activeAdminSessionsCount'>;
  sessions: Record<string, StoredSession>;
  ownerConfig: {
    whatsappNumber: string;
    multicaixaNumber: string;
    bankName: string;
    bankAccountNumber: string;
    iban: string;
  };
  adminCredential: {
    hash?: string;
    updatedAt?: string;
  };
  adminResetCode?: {
    hash: string;
    salt: string;
    expiresAt: number;
    attempts: number;
  };
  adminLockouts: Record<string, { attempts: number; lockedUntil: number }>;
  securityAlerts: SecurityAlertRecord[];
  securityAlertConfig: {
    alertWhatsapp: string;
    alertEmail: string;
    callmebotApiKey: string;
    ntfyTopic: string;
  };
  currencyConfig: CurrencyRateConfig;
  appPublishingConfig: AppPublishingConfig;
  bannerConfig: StoreBannerConfig;
  storeBanner: StoreBannerConfig;
  storeBackgroundUrl: string;
  storeUpdatedAt: number;
}

function sanitizePublicProduct(p: ProductItem): ProductItem {
  const { costKz: _c, profitKz: _pr, topUpLiveUsd: _u, topUpLiveLabel: _l, ...pub } = p;
  return pub;
}

function createInitialStore(): StoreState {
  return {
    users: [],
    restoredCustomerData: {},
    products: DEFAULT_CATALOG.map((p) => sanitizePublicProduct({ ...p })),
    orders: [],
    orderSeq: 1,
    coupons: [],
    couponDiscountPercent: DEFAULT_COUPON_DISCOUNT_PERCENT,
    raffleConfig: {
      enabled: true,
      year: new Date().getFullYear(),
      prizeTitle: 'Mega Recarga de Fim de Ano (6.720 Diamantes)',
      prizeDescription:
        'Todo final de ano sorteamos prémios oficiais entre os clientes que mais compraram na SHIGARAK SHOP durante o ano.',
      topBuyersLimit: 10,
      winners: [],
    },
    reviews: [],
    messages: {},
    ownerMessages: [
      {
        id: 'owner-welcome',
        role: 'bot',
        text: 'Modo Dono ativo. Podes falar por texto, comando de voz, áudio ou foto: "Mete vendida SHIGA-001", "Confirma pontos do pedido SHIGA-001", "Realiza sorteio de fim de ano", "Muda o banner para Natal", ou "Altera os preços".',
        createdAt: new Date().toISOString(),
      },
    ],
    banned: [],
    blockedIps: [],
    securityStats: {
      blockedRequestsCount: 0,
      suspiciousPayloadsBlocked: 0,
      rateLimitedCount: 0,
    },
    sessions: {},
    ownerConfig: {
      whatsappNumber: OWNER_DEFAULT_WHATSAPP,
      multicaixaNumber: OWNER_OFFICIAL_PHONE_LOCAL,
      bankName: DEFAULT_BANK_NAME,
      bankAccountNumber: DEFAULT_BANK_ACCOUNT,
      iban: '',
    },
    adminCredential: {},
    adminLockouts: {},
    securityAlerts: [],
    securityAlertConfig: {
      alertWhatsapp: OWNER_DEFAULT_WHATSAPP,
      alertEmail: OWNER_DEFAULT_EMAIL,
      callmebotApiKey: '',
      ntfyTopic: '',
    },
    currencyConfig: { ...DEFAULT_CURRENCY_CONFIG },
    appPublishingConfig: { ...DEFAULT_APP_PUBLISHING_CONFIG },
    bannerConfig: { ...DEFAULT_STORE_BANNER },
    storeBanner: { ...DEFAULT_SHOP_BANNER },
    storeBackgroundUrl: STORE_BACKGROUND_IMAGE,
    storeUpdatedAt: Date.now(),
  };
}

function loadStore(): StoreState {
  if (!fs.existsSync(STORE_PATH)) {
    const initial = createInitialStore();
    fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreState>;
    const base = createInitialStore();
    const isLegacyCatalog =
      !Array.isArray(parsed.products) ||
      parsed.products.length === 0 ||
      parsed.products.some((p) => p.id === 'dimas-78' && (p.priceKz === 1200 || !p.internationalPrices));

    const normalizedProducts = (
      isLegacyCatalog ? base.products : parsed.products!
    ).map((p) =>
      sanitizePublicProduct({
        ...p,
        description: p.description.replace(/ACHIGAME/gi, STORE_COMPARISON_TITLE),
      })
    );

    const now = Date.now();
    const validSessions: Record<string, StoredSession> = {};
    for (const [k, v] of Object.entries(parsed.sessions || {})) {
      if (v && typeof v.exp === 'number' && v.exp > now && typeof v.sub === 'string') {
        validSessions[k] = v;
      }
    }
    const mergedOwnerConfig = { ...base.ownerConfig, ...(parsed.ownerConfig || {}) };
    if (!mergedOwnerConfig.whatsappNumber || mergedOwnerConfig.whatsappNumber === '244911111111') {
      mergedOwnerConfig.whatsappNumber = OWNER_DEFAULT_WHATSAPP;
    }
    if (!mergedOwnerConfig.multicaixaNumber || mergedOwnerConfig.multicaixaNumber === '911111111') {
      mergedOwnerConfig.multicaixaNumber = OWNER_OFFICIAL_PHONE_LOCAL;
    }
    const mergedSecurityConfig = {
      ...base.securityAlertConfig,
      ...(parsed.securityAlertConfig || {}),
    };
    if (!mergedSecurityConfig.alertWhatsapp) {
      mergedSecurityConfig.alertWhatsapp = OWNER_DEFAULT_WHATSAPP;
    }
    if (!mergedSecurityConfig.alertEmail) {
      mergedSecurityConfig.alertEmail = OWNER_DEFAULT_EMAIL;
    }
    const mergedRaffleConfig: RaffleConfig = {
      ...base.raffleConfig,
      ...(parsed.raffleConfig && typeof parsed.raffleConfig === 'object' ? parsed.raffleConfig : {}),
      winners: Array.isArray(parsed.raffleConfig?.winners) ? parsed.raffleConfig.winners : [],
    };
    const rawDiscount = Number(parsed.couponDiscountPercent);
    const couponDiscountPercent =
      Number.isFinite(rawDiscount) && rawDiscount >= 5 && rawDiscount <= 80
        ? Math.round(rawDiscount)
        : DEFAULT_COUPON_DISCOUNT_PERCENT;

    const mergedAdminCredential = parsed.adminCredential?.hash
      ? { ...parsed.adminCredential }
      : { ...base.adminCredential };

    const isLegacyFx =
      isLegacyCatalog ||
      (parsed.currencyConfig && Math.round(Number(parsed.currencyConfig.usdRateKz)) === 1233);

    return {
      ...base,
      ...parsed,
      products: normalizedProducts,
      coupons: Array.isArray(parsed.coupons) ? parsed.coupons : [],
      couponDiscountPercent,
      raffleConfig: mergedRaffleConfig,
      reviews: mergePersistedReviews(
        Array.isArray(parsed.reviews) ? parsed.reviews : [],
        Array.isArray(parsed.deletedReviewIds) ? parsed.deletedReviewIds : []
      ),
      deletedReviewIds: mergeDeletedReviewIds(
        Array.isArray(parsed.deletedReviewIds) ? parsed.deletedReviewIds : []
      ),
      ownerConfig: mergedOwnerConfig,
      adminCredential: mergedAdminCredential,
      adminLockouts: parsed.adminLockouts || {},
      blockedIps: Array.isArray(parsed.blockedIps) ? parsed.blockedIps.slice(0, 200) : [],
      securityStats: {
        blockedRequestsCount: Number(parsed.securityStats?.blockedRequestsCount || 0),
        suspiciousPayloadsBlocked: Number(parsed.securityStats?.suspiciousPayloadsBlocked || 0),
        rateLimitedCount: Number(parsed.securityStats?.rateLimitedCount || 0),
        lastBlockedAt:
          typeof parsed.securityStats?.lastBlockedAt === 'string'
            ? parsed.securityStats.lastBlockedAt
            : undefined,
      },
      securityAlerts: Array.isArray(parsed.securityAlerts) ? parsed.securityAlerts.slice(0, 200) : [],
      securityAlertConfig: mergedSecurityConfig,
      currencyConfig: isLegacyFx
        ? { ...DEFAULT_CURRENCY_CONFIG }
        : sanitizeCurrencyConfig(parsed.currencyConfig),
      appPublishingConfig: {
        androidPackageId:
          typeof parsed.appPublishingConfig?.androidPackageId === 'string' &&
          parsed.appPublishingConfig.androidPackageId.trim()
            ? parsed.appPublishingConfig.androidPackageId.trim().slice(0, 100)
            : DEFAULT_APP_PUBLISHING_CONFIG.androidPackageId,
        sha256Fingerprint:
          typeof parsed.appPublishingConfig?.sha256Fingerprint === 'string'
            ? parsed.appPublishingConfig.sha256Fingerprint.trim().slice(0, 500)
            : '',
        iosBundleId:
          typeof parsed.appPublishingConfig?.iosBundleId === 'string' &&
          parsed.appPublishingConfig.iosBundleId.trim()
            ? parsed.appPublishingConfig.iosBundleId.trim().slice(0, 100)
            : DEFAULT_APP_PUBLISHING_CONFIG.iosBundleId,
      },
      bannerConfig:
        !isLegacyCatalog &&
        parsed.bannerConfig &&
        typeof parsed.bannerConfig === 'object' &&
        parsed.bannerConfig.updatedAt !== '2026-12-10T00:00:00.000Z' &&
        parsed.bannerConfig.updatedAt !== '2026-12-11T00:00:00.000Z'
          ? { ...base.bannerConfig, ...parsed.bannerConfig }
          : base.bannerConfig,
      storeBanner:
        !isLegacyCatalog &&
        parsed.storeBanner &&
        typeof parsed.storeBanner === 'object' &&
        !(
          parsed.storeBanner.updatedAt === '2026-12-10T01:00:00.000Z' &&
          parsed.storeBanner.imageUrl === 'preset:loja'
        ) &&
        !(
          parsed.storeBanner.updatedAt === '2026-12-11T00:00:00.000Z' &&
          parsed.storeBanner.imageUrl === 'preset:hero'
        )
          ? { ...base.storeBanner, ...parsed.storeBanner }
          : base.storeBanner,
      storeBackgroundUrl:
        typeof parsed.storeBackgroundUrl === 'string' && parsed.storeBackgroundUrl.trim()
          ? parsed.storeBackgroundUrl.trim()
          : STORE_BACKGROUND_IMAGE,
      messages: parsed.messages || {},
      ownerMessages:
        parsed.ownerMessages && parsed.ownerMessages.length > 0
          ? parsed.ownerMessages
          : base.ownerMessages,
      banned: parsed.banned || [],
      sessions: validSessions,
      orders: parsed.orders || [],
      users: parsed.users || [],
      restoredCustomerData: parsed.restoredCustomerData || {},
      storeUpdatedAt: typeof parsed.storeUpdatedAt === 'number' ? parsed.storeUpdatedAt : Date.now(),
    };
  } catch {
    return createInitialStore();
  }
}

function readReviewsArchive(): { reviews: StoreReviewRecord[]; deletedIds: string[] } {
  try {
    if (!fs.existsSync(REVIEWS_ARCHIVE_PATH)) {
      return { reviews: [], deletedIds: [] };
    }
    const raw = JSON.parse(fs.readFileSync(REVIEWS_ARCHIVE_PATH, 'utf-8')) as {
      reviews?: StoreReviewRecord[];
      deletedIds?: string[];
    };
    return {
      reviews: Array.isArray(raw.reviews) ? raw.reviews : [],
      deletedIds: Array.isArray(raw.deletedIds) ? raw.deletedIds : [],
    };
  } catch {
    return { reviews: [], deletedIds: [] };
  }
}

function mergeDeletedReviewIds(storeDeleted: string[]): string[] {
  const archive = readReviewsArchive();
  return Array.from(new Set([...storeDeleted, ...archive.deletedIds])).slice(-500);
}

function mergePersistedReviews(
  storeReviews: StoreReviewRecord[],
  storeDeleted: string[]
): StoreReviewRecord[] {
  const archive = readReviewsArchive();
  const deletedSet = new Set([...storeDeleted, ...archive.deletedIds]);
  const byId = new Map<string, StoreReviewRecord>();
  for (const r of archive.reviews) {
    if (r && typeof r.id === 'string' && !deletedSet.has(r.id)) {
      byId.set(r.id, r);
    }
  }
  for (const r of storeReviews) {
    if (r && typeof r.id === 'string' && !deletedSet.has(r.id)) {
      byId.set(r.id, r);
    }
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
}

let store: StoreState = loadStore();

function saveStore(touchCloudSync = true): void {
  if (touchCloudSync) {
    store.storeUpdatedAt = Date.now();
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);

  // Mirror reviews independently so public reviews persist even if catalog/store resets
  const tmpRevPath = `${REVIEWS_ARCHIVE_PATH}.tmp`;
  fs.writeFileSync(
    tmpRevPath,
    JSON.stringify(
      {
        reviews: store.reviews,
        deletedIds: (store.deletedReviewIds || []).slice(-500),
        updatedAt: new Date().toISOString(),
      },
      null,
      2
    ),
    'utf-8'
  );
  fs.renameSync(tmpRevPath, REVIEWS_ARCHIVE_PATH);
}

// Password hashing via scrypt
function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || typeof storedHash !== 'string') return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (!salt || keyBuf.length === 0) return false;

  const candidates = Array.from(
    new Set([password, normalizeOwnerPassword(password)].filter((v) => v.length > 0))
  );
  for (const candidate of candidates) {
    try {
      const derived = crypto.scryptSync(candidate, salt, 64);
      if (derived.length === keyBuf.length && crypto.timingSafeEqual(derived, keyBuf)) {
        return true;
      }
    } catch {
      // try next candidate
    }
  }
  return false;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf-8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf-8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function isOwnerPasswordValid(rawPassword: unknown): boolean {
  const raw = String(rawPassword ?? '');
  if (!raw) return false;
  const normalized = normalizeOwnerPassword(raw);
  const envPass = process.env.ADMIN_PASSWORD;
  if (envPass && envPass.trim()) {
    const normEnv = normalizeOwnerPassword(envPass);
    const eqRaw = timingSafeStringEqual(raw, envPass);
    const eqTrim = timingSafeStringEqual(raw.trim(), envPass.trim());
    const eqNorm = normalized.length > 0 && timingSafeStringEqual(normalized, normEnv);
    return eqRaw || eqTrim || eqNorm;
  }
  if (!store.adminCredential.hash) return false;
  return verifyPassword(raw, store.adminCredential.hash);
}

const OWNER_EMAIL = (process.env.OWNER_EMAIL || 'pedroekson@gmail.com').trim().toLowerCase();

function getFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // fallback below
  }
  return process.env.GOOGLE_CLOUD_PROJECT || 'gen-lang-client-0679237190';
}

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGoogleSecureTokenCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Não foi possível obter os certificados públicos da Google.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeJwtPart<T>(b64Url: string): T {
  const padded = b64Url.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf-8');
  return JSON.parse(json) as T;
}

async function verifyGoogleFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  name: string;
  iat: number;
  authTime?: number;
}> {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) {
    throw new Error('Token Google inválido.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeJwtPart<{ alg?: string; kid?: string }>(headerB64);
  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritmo ou chave do token Google inválido.');
  }

  const certs = await getGoogleSecureTokenCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Certificado do token Google não encontrado.');
  }

  const sigBuf = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  const isValidSig = crypto
    .createVerify('RSA-SHA256')
    .update(`${headerB64}.${payloadB64}`)
    .verify(certPem, sigBuf);
  if (!isValidSig) {
    throw new Error('Assinatura do token Google inválida.');
  }

  const payload = decodeJwtPart<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
  }>(payloadB64);

  const projectId = getFirebaseProjectId();
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) {
    throw new Error('Token Google pertence a outro projeto.');
  }
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Emissor do token Google inválido.');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Identificador de utilizador Google em falta.');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Sessão Google expirada. Tenta entrar novamente.');
  }
  if (!payload.iat || payload.iat > nowSec + 120) {
    throw new Error('Timestamp do token Google inválido.');
  }
  if (!payload.email || !payload.email_verified) {
    throw new Error('Email da conta Google não verificado.');
  }

  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    name: (payload.name || payload.email.split('@')[0] || 'Cliente Google').trim(),
    iat: payload.iat,
    authTime: typeof payload.auth_time === 'number' ? payload.auth_time : undefined,
  };
}

// Persisted Session helpers (SHA-256 hashed tokens in store.json + HttpOnly Cookies)
const USER_COOKIE_NAME = 'shigarak_session';
const ADMIN_COOKIE_NAME = 'shigarak_admin_session';
const USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [k, s] of Object.entries(store.sessions)) {
    if (!s || s.exp <= now) {
      delete store.sessions[k];
    }
  }
}

function createPersistedSession(sub: string, role: 'user' | 'admin', ttlMs: number): string {
  pruneExpiredSessions();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const hash = hashSessionToken(rawToken);
  store.sessions[hash] = {
    sub,
    role,
    exp: Date.now() + ttlMs,
  };
  saveStore(false);
  return rawToken;
}

function verifyPersistedSession(rawToken: string, expectedRole: 'user' | 'admin'): StoredSession | null {
  if (!rawToken) return null;
  const hash = hashSessionToken(rawToken);
  const entry = store.sessions[hash];
  if (!entry) return null;
  if (Date.now() > entry.exp) {
    delete store.sessions[hash];
    saveStore(false);
    return null;
  }
  if (entry.role !== expectedRole) return null;
  return entry;
}

function deletePersistedSession(rawToken: string | null): void {
  if (!rawToken) return;
  const hash = hashSessionToken(rawToken);
  if (store.sessions[hash]) {
    delete store.sessions[hash];
    saveStore(false);
  }
}

function revokeAdminSessions(exceptRawToken?: string): number {
  const keepHash = exceptRawToken ? hashSessionToken(exceptRawToken) : null;
  let revoked = 0;
  for (const [k, s] of Object.entries(store.sessions)) {
    if (s && s.role === 'admin' && k !== keepHash) {
      delete store.sessions[k];
      revoked += 1;
    }
  }
  if (revoked > 0) saveStore(false);
  return revoked;
}

function countActiveAdminSessions(): number {
  pruneExpiredSessions();
  let count = 0;
  for (const s of Object.values(store.sessions)) {
    if (s && s.role === 'admin') count += 1;
  }
  return count;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return null;
  const tok = auth.slice(7).trim();
  return tok && tok !== 'cookie-session' ? tok : null;
}

function extractAuthToken(req: Request, cookieName: string): { token: string | null; viaCookie: boolean } {
  const bearer = extractBearer(req);
  if (bearer) return { token: bearer, viaCookie: false };
  const cookies = parseCookies(req);
  const cookieVal = cookies[cookieName];
  if (cookieVal) return { token: cookieVal, viaCookie: true };
  return { token: null, viaCookie: false };
}

function isHttpsRequest(req: Request): boolean {
  const fwdProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return req.secure || fwdProto === 'https' || req.protocol === 'https';
}

function setSessionCookie(res: Response, req: Request, name: string, value: string, maxAgeSec: number): void {
  const encoded = encodeURIComponent(value);
  const parts = [`${name}=${encoded}`, 'Path=/', `Max-Age=${maxAgeSec}`, 'HttpOnly'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response, req: Request, name: string): void {
  const parts = [`${name}=`, 'Path=/', 'Max-Age=0', 'HttpOnly'];
  if (isHttpsRequest(req)) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.append('Set-Cookie', parts.join('; '));
}

function verifyCookieCsrf(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'SHIGARAK-WEB') {
    return true;
  }
  const origin = req.headers.origin;
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && expectedHost) {
    try {
      const originHost = new URL(origin).host;
      return originHost === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function sanitizeClientUser(user: StoredUser): ClientUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    defaultUid: user.defaultUid,
    defaultGameName: user.defaultGameName,
    createdAt: user.createdAt,
    authMethod: user.authMethod || (user.passwordHash ? 'password' : 'google'),
    trustTag: user.trustTag || 'AUTO',
    ownerNote: user.ownerNote || '',
    loyaltyPoints: typeof user.loyaltyPoints === 'number' ? user.loyaltyPoints : 0,
    totalPointsEarned: typeof user.totalPointsEarned === 'number' ? user.totalPointsEarned : 0,
    couponsEarnedCount: typeof user.couponsEarnedCount === 'number' ? user.couponsEarnedCount : 0,
  };
}

function buildAllCustomersForDashboard(): ClientUser[] {
  return [
    ...store.users.map(sanitizeClientUser),
    ...Object.values(store.restoredCustomerData)
      .filter((r) => !store.users.some((u) => u.email.toLowerCase() === r.email.toLowerCase()))
      .map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        defaultUid: r.defaultUid,
        defaultGameName: r.defaultGameName,
        createdAt: r.createdAt,
        authMethod: r.authMethod || 'password',
        trustTag: r.trustTag || 'AUTO',
        ownerNote: r.ownerNote || '',
        loyaltyPoints: typeof r.loyaltyPoints === 'number' ? r.loyaltyPoints : 0,
        totalPointsEarned: typeof r.totalPointsEarned === 'number' ? r.totalPointsEarned : 0,
        couponsEarnedCount: typeof r.couponsEarnedCount === 'number' ? r.couponsEarnedCount : 0,
      })),
  ];
}

function buildCustomerMessagesMap(): Record<string, ChatMessageRecord[]> {
  const map: Record<string, ChatMessageRecord[]> = { ...store.messages };
  for (const bucket of Object.values(store.restoredCustomerData)) {
    if (!store.users.some((u) => u.email.toLowerCase() === bucket.email.toLowerCase())) {
      map[bucket.id] = bucket.messages || [];
    }
  }
  return map;
}

function formatPublicReviewerName(fullName: string): string {
  const parts = (fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Cliente Verificado';
  if (parts.length === 1) return parts[0].slice(0, 24);
  return `${parts[0].slice(0, 18)} ${parts[1][0].toUpperCase()}.`;
}

function getUserCoupons(userId: string, email: string): CouponRecord[] {
  const emailLower = (email || '').trim().toLowerCase();
  return store.coupons
    .filter((c) => c.userId === userId || (emailLower && c.userEmail.toLowerCase() === emailLower))
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'ACTIVE' ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
}

function findRedeemableCoupon(user: StoredUser, rawCode: unknown): CouponRecord | null {
  if (typeof rawCode !== 'string') return null;
  const code = rawCode.trim().toUpperCase();
  if (!code) return null;
  const emailLower = user.email.toLowerCase();
  return (
    store.coupons.find(
      (c) =>
        c.code.toUpperCase() === code &&
        c.status === 'ACTIVE' &&
        (c.userId === user.id || c.userEmail.toLowerCase() === emailLower)
    ) || null
  );
}

function calculateCouponDiscount(priceKz: number, discountPercent: number): {
  finalPriceKz: number;
  discountKz: number;
} {
  if (priceKz <= 100) {
    return { finalPriceKz: priceKz, discountKz: 0 };
  }
  const rawDiscount = Math.round(priceKz * (discountPercent / 100));
  const discountKz = Math.max(0, Math.min(priceKz - 100, rawDiscount));
  return {
    finalPriceKz: Math.max(100, priceKz - discountKz),
    discountKz,
  };
}

function generateUniqueCouponCode(): string {
  for (let i = 0; i < 10; i++) {
    const candidate = `SHIGA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (!store.coupons.some((c) => c.code === candidate)) {
      return candidate;
    }
  }
  return `SHIGA-${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

function creditCustomerPointsAndIssueCoupons(params: {
  userId?: string;
  userEmail?: string;
  userName?: string;
  pointsToAdd: number;
  sourceLabel: string;
  awardedBy: 'owner' | 'bot';
}): {
  found: boolean;
  targetName: string;
  targetEmail: string;
  targetUserId: string;
  newPoints: number;
  totalPointsEarned: number;
  newCouponsIssued: CouponRecord[];
} {
  const emailLower = (params.userEmail || '').trim().toLowerCase();
  const userTarget = store.users.find(
    (u) => (params.userId && u.id === params.userId) || (emailLower && u.email.toLowerCase() === emailLower)
  );
  const bucketTarget = !userTarget
    ? Object.values(store.restoredCustomerData).find(
        (b) => (params.userId && b.id === params.userId) || (emailLower && b.email.toLowerCase() === emailLower)
      )
    : undefined;

  if (!userTarget && !bucketTarget) {
    return {
      found: false,
      targetName: params.userName || 'Cliente',
      targetEmail: emailLower,
      targetUserId: params.userId || '',
      newPoints: 0,
      totalPointsEarned: 0,
      newCouponsIssued: [],
    };
  }

  const targetObj = userTarget || bucketTarget!;
  const currentPts = typeof targetObj.loyaltyPoints === 'number' ? targetObj.loyaltyPoints : 0;
  const currentTotal = typeof targetObj.totalPointsEarned === 'number' ? targetObj.totalPointsEarned : 0;
  const currentCouponsCount =
    typeof targetObj.couponsEarnedCount === 'number' ? targetObj.couponsEarnedCount : 0;

  let nextPts = currentPts + Math.max(0, Math.round(params.pointsToAdd));
  const nextTotal = currentTotal + Math.max(0, Math.round(params.pointsToAdd));
  let nextCouponsCount = currentCouponsCount;

  const newCouponsIssued: CouponRecord[] = [];
  const discountPercent = store.couponDiscountPercent || DEFAULT_COUPON_DISCOUNT_PERCENT;

  while (nextPts >= LOYALTY_POINTS_TARGET) {
    nextPts -= LOYALTY_POINTS_TARGET;
    const coupon: CouponRecord = {
      id: `cpn_${crypto.randomUUID().slice(0, 10)}`,
      code: generateUniqueCouponCode(),
      userId: targetObj.id,
      userEmail: targetObj.email,
      userName: targetObj.name,
      discountPercent,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      awardedBy: params.awardedBy,
    };
    store.coupons.unshift(coupon);
    newCouponsIssued.push(coupon);
    nextCouponsCount += 1;

    const botNotice: ChatMessageRecord = {
      id: `bot_cpn_${crypto.randomUUID().slice(0, 10)}`,
      userId: targetObj.id,
      role: 'bot',
      text: `🎉 Parabéns ${targetObj.name}! Completaste ${LOYALTY_POINTS_TARGET} pontos de fidelidade na SHIGARAK SHOP (${params.sourceLabel}).\n\n🎁 O teu cupom de uso único (${discountPercent}% de desconto) chegou:\nCódigo do Cupom: ${coupon.code}\n\nPodes usar este código uma única vez para ganhar ${discountPercent}% de desconto na tua próxima recarga (no Checkout ou escrevendo-me "Quero usar o cupom ${coupon.code}").`,
      createdAt: new Date().toISOString(),
    };

    if (userTarget) {
      if (!store.messages[userTarget.id]) store.messages[userTarget.id] = [];
      store.messages[userTarget.id].push(botNotice);
    } else if (bucketTarget) {
      bucketTarget.messages.push(botNotice);
    }
  }

  targetObj.loyaltyPoints = nextPts;
  targetObj.totalPointsEarned = nextTotal;
  targetObj.couponsEarnedCount = nextCouponsCount;

  return {
    found: true,
    targetName: targetObj.name,
    targetEmail: targetObj.email,
    targetUserId: targetObj.id,
    newPoints: nextPts,
    totalPointsEarned: nextTotal,
    newCouponsIssued,
  };
}

function confirmOrderPoints(params: {
  order: OrderRecord;
  customPoints?: number;
  confirmedBy: 'owner' | 'bot';
  markSoldIfPending?: boolean;
}): {
  ok: boolean;
  error?: string;
  pointsAwarded?: number;
  newPoints?: number;
  newCouponsIssued?: CouponRecord[];
} {
  const { order } = params;
  if (order.status === 'CANCELADA') {
    return { ok: false, error: `O pedido ${order.id} está CANCELADO e não pode receber pontos.` };
  }
  if (order.pointsConfirmed) {
    return {
      ok: false,
      error: `Os pontos do pedido ${order.id} já foram confirmados (+${order.pointsAwarded || 1} pt).`,
    };
  }

  if (params.markSoldIfPending !== false && order.status !== 'VENDIDA') {
    order.status = 'VENDIDA';
    order.approvedAt = order.approvedAt || new Date().toISOString();
  }

  const parsedCustom = Number(params.customPoints);
  const pointsAwarded =
    Number.isFinite(parsedCustom) && parsedCustom >= 1 && parsedCustom <= 10
      ? Math.round(parsedCustom)
      : calculateSuggestedOrderPoints(order.priceKz);

  order.pointsAwarded = pointsAwarded;
  order.pointsConfirmed = true;
  order.pointsConfirmedAt = new Date().toISOString();
  order.pointsConfirmedBy = params.confirmedBy;

  const credit = creditCustomerPointsAndIssueCoupons({
    userId: order.userId,
    userEmail: order.userEmail,
    userName: order.userName,
    pointsToAdd: pointsAwarded,
    sourceLabel: `Pedido ${order.id} · ${order.productName}`,
    awardedBy: params.confirmedBy,
  });

  if (!credit.found) {
    return {
      ok: false,
      error: `Conta do cliente (${order.userEmail || order.userName}) não encontrada para creditar os pontos.`,
    };
  }

  return {
    ok: true,
    pointsAwarded,
    newPoints: credit.newPoints,
    newCouponsIssued: credit.newCouponsIssued,
  };
}

function normalizeForModeration(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/\$/g, 's')
    .replace(/@/g, 'a');
}

const OFFENSIVE_REVIEW_REGEX =
  /\b(puta|putinha|puto|filho da puta|filha da puta|fdp|caralho|krl|krh|porra|merda|mrd|foda-se|fodase|foder|fuder|vai tomar no cu|tomar no cu|vtnc|vsf|pqp|arrombado|corno|viado|bixa|paneleiro|desgracado|desgracada|vagabundo|vagabunda|otario|otaria|idiota|imbecil|burro de merda|lixo de loja|lixo humano|ladrao|ladra|burlao|burlador|golpista|estelionato|scam|scammer|fraud|fraude|fuck|fucking|shit|bullshit|bitch|asshole|bastard|whore|cunt|cabron|mierda|pendejo|conard|salope|encule)\b/i;

function checkDeterministicOffensiveReview(comment: string): { offensive: boolean; reason?: string } {
  const normalized = normalizeForModeration(comment);
  const match = OFFENSIVE_REVIEW_REGEX.exec(normalized);
  if (match) {
    return {
      offensive: true,
      reason: `Linguagem ofensiva ou imprópria detetada ("${match[1]}").`,
    };
  }
  return { offensive: false };
}

async function moderateReviewWithBot(comment: string): Promise<{ offensive: boolean; reason?: string }> {
  const deterministic = checkDeterministicOffensiveReview(comment);
  if (deterministic.offensive) {
    return deterministic;
  }
  const normalized = normalizeForModeration(comment);
  const borderlineTrigger =
    /\b(lixo|horrivel|pessimo|pessima|roubo|roubar|falso|fake|mentira|enganar|nunca comprem|nao comprem|maldito|estupido|porcaria)\b/i.test(
      normalized
    );
  if (!borderlineTrigger) {
    return { offensive: false };
  }
  try {
    const ai = getGeminiClient();
    const res = await generateGeminiJsonWithRetry<{ offensive?: boolean; reason?: string }>({
      ai,
      parts: [
        {
          text: `Analisa este comentário de avaliação da loja SHIGARAK SHOP e responde APENAS em JSON se ele contém ofensas pessoais, palavrões, insultos, discurso de ódio ou acusações maliciosas/difamação:\n"${comment}"`,
        },
      ],
      systemInstruction:
        'És o moderador automático SHIGA BOT. Marca offensive=true apenas quando o comentário tem palavrões, insultos, ofensas graves ou difamação abusiva. Críticas construtivas e educadas são offensive=false.',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          offensive: { type: Type.BOOLEAN },
          reason: { type: Type.STRING },
        },
        required: ['offensive'],
      },
      fallback: () => ({ offensive: false }),
    });
    return {
      offensive: Boolean(res.offensive),
      reason: res.reason || 'Comentário sinalizado como ofensivo pelo SHIGA BOT.',
    };
  } catch {
    return { offensive: false };
  }
}

async function sweepOffensiveReviews(): Promise<number> {
  const removed: Array<{ userName: string; comment: string; reason: string }> = [];
  const kept: StoreReviewRecord[] = [];
  if (!Array.isArray(store.deletedReviewIds)) {
    store.deletedReviewIds = [];
  }

  for (const rev of store.reviews) {
    const check = await moderateReviewWithBot(rev.comment);
    if (check.offensive) {
      store.deletedReviewIds.push(rev.id);
      removed.push({
        userName: rev.userName,
        comment: rev.comment.slice(0, 80),
        reason: check.reason || 'Conteúdo ofensivo detetado automaticamente.',
      });
    } else {
      kept.push(rev);
    }
  }

  if (removed.length > 0) {
    store.reviews = kept;
    store.ownerMessages.push({
      id: `bot_mod_${crypto.randomUUID().slice(0, 8)}`,
      role: 'bot',
      text: `🛡️ Moderação automática do SHIGA BOT: ${removed.length} comentário(s) ofensivo(s) removido(s) das avaliações públicas (${removed
        .map((r) => `${r.userName}: "${r.comment}"`)
        .join('; ')}).`,
      createdAt: new Date().toISOString(),
    });
    saveStore();
  }
  return removed.length;
}

function getCheaperPackageAlternative(productId?: string): ProductItem | null {
  const sorted = store.products.slice().sort((a, b) => a.priceKz - b.priceKz);
  if (sorted.length === 0) return null;
  const current = productId ? store.products.find((p) => p.id === productId) : undefined;
  if (!current) return sorted[0];
  const cheaper = sorted.filter((p) => p.priceKz < current.priceKz);
  if (cheaper.length === 0) return sorted[0];
  return cheaper[cheaper.length - 1];
}

function getPublicReviewStatsAndList(): {
  reviews: StoreReviewRecord[];
  reviewStats: PublicReviewStats;
} {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  const publicReviews: StoreReviewRecord[] = store.reviews
    .slice()
    .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt))
    .map((r) => {
      const clamped = Math.min(5, Math.max(1, Math.round(r.rating))) as 1 | 2 | 3 | 4 | 5;
      distribution[clamped] += 1;
      sum += clamped;
      return {
        id: r.id,
        userId: r.userId,
        userName: formatPublicReviewerName(r.userName),
        rating: clamped,
        comment: r.comment,
        verifiedBuyer: r.verifiedBuyer,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    });

  const totalReviews = publicReviews.length;
  const averageRating = totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : 0;

  return {
    reviews: publicReviews,
    reviewStats: {
      averageRating,
      totalReviews,
      distribution,
    },
  };
}

function buildTopBuyersRanking(limit?: number): Array<{
  rank: number;
  userId: string;
  userName: string;
  userEmail: string;
  displayName: string;
  soldOrdersCount: number;
  totalSpentKz: number;
  totalPointsEarned: number;
}> {
  const targetYear = store.raffleConfig?.year || new Date().getFullYear();
  const customers = buildAllCustomersForDashboard();

  const ranked = customers
    .filter((c) => !isUserBanned({ userId: c.id, email: c.email, uid: c.defaultUid }))
    .map((c) => {
      const emailLower = c.email.toLowerCase();
      const yearSoldOrders = store.orders.filter((o) => {
        if (o.status !== 'VENDIDA') return false;
        if (o.userId !== c.id && o.userEmail.toLowerCase() !== emailLower) return false;
        const orderYear = new Date(o.approvedAt || o.createdAt).getFullYear();
        return orderYear === targetYear;
      });
      const totalSpentKz = yearSoldOrders.reduce((acc, o) => acc + o.priceKz, 0);
      return {
        userId: c.id,
        userName: c.name,
        userEmail: c.email,
        displayName: formatPublicReviewerName(c.name),
        soldOrdersCount: yearSoldOrders.length,
        totalSpentKz,
        totalPointsEarned: c.totalPointsEarned || 0,
      };
    })
    .filter((entry) => entry.soldOrdersCount > 0)
    .sort((a, b) => {
      if (b.soldOrdersCount !== a.soldOrdersCount) return b.soldOrdersCount - a.soldOrdersCount;
      if (b.totalSpentKz !== a.totalSpentKz) return b.totalSpentKz - a.totalSpentKz;
      return b.totalPointsEarned - a.totalPointsEarned;
    });

  const maxLimit =
    typeof limit === 'number' && limit > 0
      ? limit
      : store.raffleConfig?.topBuyersLimit || 10;

  return ranked.slice(0, maxLimit).map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}

function getPublicRaffleShowcase(): PublicRaffleShowcase {
  const cfg = store.raffleConfig;
  const topBuyers = buildTopBuyersRanking(cfg.topBuyersLimit).map((item) => ({
    rank: item.rank,
    displayName: item.displayName,
    soldOrdersCount: item.soldOrdersCount,
    totalSpentKz: item.totalSpentKz,
    totalPointsEarned: item.totalPointsEarned,
  }));

  return {
    enabled: cfg.enabled,
    year: cfg.year,
    prizeTitle: cfg.prizeTitle,
    prizeDescription: cfg.prizeDescription,
    topBuyersLimit: cfg.topBuyersLimit,
    topBuyers,
    winners: (cfg.winners || []).map((w) => ({
      id: w.id,
      year: w.year,
      displayName: formatPublicReviewerName(w.userName),
      prizeTitle: w.prizeTitle,
      soldOrdersCount: w.soldOrdersCount,
      totalSpentKz: w.totalSpentKz,
      drawnAt: w.drawnAt,
    })),
  };
}

function drawYearEndRaffleWinner(): {
  ok: boolean;
  error?: string;
  winner?: RaffleWinnerRecord;
} {
  const cfg = store.raffleConfig;
  const candidates = buildTopBuyersRanking(cfg.topBuyersLimit);
  if (candidates.length === 0) {
    return {
      ok: false,
      error: `Ainda não há clientes com compras confirmadas (VENDIDA) em ${cfg.year} para o sorteio.`,
    };
  }

  // Weight tickets by confirmed purchases so more purchases = higher chance among Top Buyers
  const weightedPool: typeof candidates = [];
  for (const cand of candidates) {
    const tickets = Math.max(1, Math.min(100, cand.soldOrdersCount));
    for (let i = 0; i < tickets; i++) {
      weightedPool.push(cand);
    }
  }
  const chosen = weightedPool[crypto.randomInt(0, weightedPool.length)];
  const winner: RaffleWinnerRecord = {
    id: `raf_${crypto.randomUUID().slice(0, 8)}`,
    year: cfg.year,
    userId: chosen.userId,
    userName: chosen.userName,
    userEmail: chosen.userEmail,
    prizeTitle: cfg.prizeTitle,
    soldOrdersCount: chosen.soldOrdersCount,
    totalSpentKz: chosen.totalSpentKz,
    drawnAt: new Date().toISOString(),
  };

  cfg.winners = [winner, ...(cfg.winners || [])].slice(0, 20);

  // Notify winner directly in their SHIGA BOT account
  const winMsg: ChatMessageRecord = {
    id: `bot_raf_${crypto.randomUUID().slice(0, 10)}`,
    userId: chosen.userId,
    role: 'bot',
    text: `🏆 PARABÉNS ${chosen.userName}! Foste o(a) GRANDE VENCEDOR(A) do Sorteio de Fim de Ano ${cfg.year} da SHIGARAK SHOP!\n\nPrémio: ${cfg.prizeTitle}\nCompras confirmadas: ${chosen.soldOrdersCount}\nFala com o dono no WhatsApp para receberes o teu prémio oficial!`,
    createdAt: new Date().toISOString(),
  };
  if (store.users.some((u) => u.id === chosen.userId)) {
    if (!store.messages[chosen.userId]) store.messages[chosen.userId] = [];
    store.messages[chosen.userId].push(winMsg);
  } else {
    const bucket = Object.values(store.restoredCustomerData).find((b) => b.id === chosen.userId);
    if (bucket) bucket.messages.push(winMsg);
  }

  return { ok: true, winner };
}

function buildAdminCustomerOverviews(): AdminCustomerOverview[] {
  const customers = buildAllCustomersForDashboard();
  const messagesMap = buildCustomerMessagesMap();

  const overviews: AdminCustomerOverview[] = customers.map((c) => {
    const emailLower = c.email.toLowerCase();
    const custOrders = store.orders.filter(
      (o) => o.userId === c.id || o.userEmail.toLowerCase() === emailLower
    );
    const soldOrders = custOrders.filter((o) => o.status === 'VENDIDA');
    const pendingOrders = custOrders.filter((o) => o.status === 'PENDENTE');
    const cancelledOrders = custOrders.filter((o) => o.status === 'CANCELADA');
    const totalSpentKz = soldOrders.reduce((acc, o) => acc + o.priceKz, 0);
    const custMsgs = messagesMap[c.id] || [];
    const banEntry = isUserBanned({ userId: c.id, email: emailLower, uid: c.defaultUid });
    const isBanned = Boolean(banEntry);
    const trustTag: CustomerTrustTag = c.trustTag || 'AUTO';
    const custCoupons = getUserCoupons(c.id, c.email);
    const activeCouponsCount = custCoupons.filter((cp) => cp.status === 'ACTIVE').length;
    const usedCouponsCount = custCoupons.filter((cp) => cp.status === 'USED').length;
    const unconfirmedOrders = custOrders.filter(
      (o) => o.status !== 'CANCELADA' && !o.pointsConfirmed
    );
    const pendingPointsOrdersCount = unconfirmedOrders.length;
    const unconfirmedSuggestedPoints = unconfirmedOrders.reduce(
      (sum, o) => sum + calculateSuggestedOrderPoints(o.priceKz),
      0
    );

    let computedStatus: AdminCustomerOverview['computedStatus'] = 'NOVO';
    if (isBanned || trustTag === 'BURLADOR') {
      computedStatus = 'BURLADOR';
    } else if (trustTag === 'LEAL') {
      computedStatus = 'LEAL';
    } else if (cancelledOrders.length >= 2 && soldOrders.length === 0) {
      computedStatus = 'BURLADOR';
    } else if (soldOrders.length >= 2) {
      computedStatus = 'LEAL';
    } else if (soldOrders.length === 1) {
      computedStatus = 'VERIFICADO';
    }

    const timestamps = [
      c.createdAt,
      ...custOrders.map((o) => o.createdAt),
      ...custMsgs.map((m) => m.createdAt),
    ].filter(Boolean);
    const lastActivityAt = timestamps.sort((a, b) => b.localeCompare(a))[0] || c.createdAt;

    return {
      ...c,
      trustTag,
      ownerNote: c.ownerNote || '',
      soldOrdersCount: soldOrders.length,
      pendingOrdersCount: pendingOrders.length,
      cancelledOrdersCount: cancelledOrders.length,
      totalSpentKz,
      messagesCount: custMsgs.length,
      lastActivityAt,
      isBanned,
      banReason: banEntry?.reason,
      computedStatus,
      loyaltyPoints: c.loyaltyPoints ?? 0,
      totalPointsEarned: c.totalPointsEarned ?? 0,
      couponsEarnedCount: c.couponsEarnedCount ?? 0,
      activeCouponsCount,
      usedCouponsCount,
      pendingPointsOrdersCount,
      unconfirmedSuggestedPoints,
    };
  });

  overviews.sort((a, b) => (b.lastActivityAt || '').localeCompare(a.lastActivityAt || ''));
  return overviews;
}

function getEffectiveOwnerConfig() {
  return {
    whatsappNumber: process.env.OWNER_WHATSAPP?.trim() || store.ownerConfig.whatsappNumber || '',
    multicaixaNumber:
      process.env.OWNER_MULTICAIXA?.trim() ||
      store.ownerConfig.multicaixaNumber ||
      process.env.OWNER_WHATSAPP?.trim() ||
      store.ownerConfig.whatsappNumber ||
      '',
    bankName: process.env.OWNER_BANK_NAME?.trim() || store.ownerConfig.bankName || DEFAULT_BANK_NAME,
    bankAccountNumber:
      process.env.OWNER_BANK_ACCOUNT?.trim() ||
      store.ownerConfig.bankAccountNumber ||
      DEFAULT_BANK_ACCOUNT,
    iban: process.env.OWNER_IBAN?.trim() || store.ownerConfig.iban || '',
  };
}

function getPublicOwnerConfig() {
  const cfg = getEffectiveOwnerConfig();
  return {
    whatsappConfigured: Boolean(cfg.whatsappNumber),
    whatsappDisplay: cfg.whatsappNumber ? cfg.whatsappNumber : 'Configurar no /admin',
    multicaixaDisplay: cfg.multicaixaNumber ? cfg.multicaixaNumber : 'Configurar no /admin',
    bankName: cfg.bankName,
    bankAccountNumber: cfg.bankAccountNumber,
    ibanConfigured: Boolean(cfg.iban),
  };
}

function getPublicSecurityAlertConfig(): SecurityAlertConfig {
  const cfg = store.securityAlertConfig;
  const callmebotKey = process.env.CALLMEBOT_APIKEY?.trim() || cfg.callmebotApiKey || '';
  return {
    alertWhatsapp: (cfg.alertWhatsapp || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, ''),
    alertEmail: cfg.alertEmail || OWNER_DEFAULT_EMAIL,
    callmebotApiKeySet: Boolean(callmebotKey),
    ntfyTopic: cfg.ntfyTopic || '',
    resendConfigured: Boolean(process.env.RESEND_API_KEY?.trim()),
  };
}

function formatSecurityAlertBody(alert: SecurityAlertRecord): string {
  const when = new Date(alert.createdAt).toLocaleString('pt-PT');
  return [
    `🚨 ALERTA DE SEGURANÇA SHIGARAK SHOP [${alert.severity}]`,
    `Evento: ${alert.title}`,
    `Detalhes: ${alert.details}`,
    alert.attemptedEmail ? `Email tentado: ${alert.attemptedEmail}` : '',
    `IP: ${alert.ip}`,
    `Rota: ${alert.endpoint}`,
    `Dispositivo: ${alert.userAgent}`,
    `Hora: ${when}`,
  ]
    .filter(Boolean)
    .join('\n');
}

async function sendEmailViaGmailOAuth(params: {
  gmailAccessToken: string;
  toEmail: string;
  subjectText: string;
  bodyText: string;
}): Promise<{ ok: boolean; status: number }> {
  const subject = `=?UTF-8?B?${Buffer.from(params.subjectText, 'utf-8').toString('base64')}?=`;
  const rawEmail = [
    `From: ${params.toEmail}`,
    `To: ${params.toEmail}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.bodyText.replace(/\r?\n/g, '\r\n'),
  ].join('\r\n');
  const rawBase64Url = Buffer.from(rawEmail, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const gmailResp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.gmailAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: rawBase64Url }),
  });
  return { ok: gmailResp.ok, status: gmailResp.status };
}

async function dispatchExternalSecurityAlert(alert: SecurityAlertRecord): Promise<void> {
  const cfg = store.securityAlertConfig;
  const phoneDigits = (cfg.alertWhatsapp || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, '');
  const callmebotKey = (process.env.CALLMEBOT_APIKEY?.trim() || cfg.callmebotApiKey || '').trim();
  const ntfyTopic = (cfg.ntfyTopic || '').trim();
  const resendKey = process.env.RESEND_API_KEY?.trim() || '';
  const targetEmail = (cfg.alertEmail || OWNER_DEFAULT_EMAIL).trim();

  const textBody = formatSecurityAlertBody(alert);
  const dispatch: NonNullable<SecurityAlertRecord['autoDispatch']> = {};
  let changed = false;

  if (callmebotKey && /^\d{8,16}$/.test(phoneDigits)) {
    try {
      const waUrl = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(
        phoneDigits
      )}&text=${encodeURIComponent(textBody)}&apikey=${encodeURIComponent(callmebotKey)}`;
      const waRes = await fetch(waUrl, { signal: AbortSignal.timeout(8000) });
      dispatch.whatsappApiSent = waRes.ok;
      dispatch.whatsappApiNote = waRes.ok
        ? `Enviado para WhatsApp +${phoneDigits}`
        : `Erro WhatsApp (${waRes.status})`;
      changed = true;
    } catch {
      dispatch.whatsappApiSent = false;
      dispatch.whatsappApiNote = 'Falha de rede ao enviar WhatsApp automático';
      changed = true;
    }
  }

  if (/^[a-zA-Z0-9_-]{6,64}$/.test(ntfyTopic)) {
    try {
      const ntfyRes = await fetch(`https://ntfy.sh/${encodeURIComponent(ntfyTopic)}`, {
        method: 'POST',
        headers: {
          Title: `SHIGARAK SHOP: ${alert.title}`.slice(0, 120),
          Priority: alert.severity === 'CRÍTICO' ? 'urgent' : 'high',
          Tags: 'rotating_light,shield',
        },
        body: textBody,
        signal: AbortSignal.timeout(8000),
      });
      dispatch.ntfySent = ntfyRes.ok;
      dispatch.ntfyNote = ntfyRes.ok
        ? `Push enviado (canal ${ntfyTopic})`
        : `Erro push (${ntfyRes.status})`;
      changed = true;
    } catch {
      dispatch.ntfySent = false;
      dispatch.ntfyNote = 'Falha de rede no push offline';
      changed = true;
    }
  }

  if (resendKey && targetEmail) {
    try {
      const emailRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL?.trim() || 'SHIGARAK SHOP <onboarding@resend.dev>',
          to: [targetEmail],
          subject: `🚨 [${alert.severity}] ${alert.title} — SHIGARAK SHOP`,
          text: textBody,
        }),
        signal: AbortSignal.timeout(8000),
      });
      dispatch.emailApiSent = emailRes.ok;
      dispatch.emailApiNote = emailRes.ok
        ? `Email enviado para ${targetEmail}`
        : `Erro Email API (${emailRes.status})`;
      changed = true;
    } catch {
      dispatch.emailApiSent = false;
      dispatch.emailApiNote = 'Falha ao enviar email automático';
      changed = true;
    }
  }

  if (changed) {
    alert.autoDispatch = dispatch;
    saveStore(false);
  }
}

function recordSecurityAlert(
  req: Request,
  params: {
    type: SecurityAlertType;
    severity: 'ALTO' | 'CRÍTICO';
    title: string;
    details: string;
    attemptedEmail?: string;
    endpoint?: string;
    forceDispatch?: boolean;
  }
): SecurityAlertRecord {
  const ip = getClientIpKey(req);
  const now = Date.now();
  const isCriticalUnique =
    params.forceDispatch ||
    params.type === 'ADMIN_LOCKOUT' ||
    params.type === 'ADMIN_WRONG_GOOGLE';

  if (!isCriticalUnique) {
    const recentSame = store.securityAlerts.find(
      (a) =>
        a.ip === ip &&
        a.type === params.type &&
        now - new Date(a.createdAt).getTime() < 45_000
    );
    if (recentSame) {
      return recentSame;
    }
  }

  const alert: SecurityAlertRecord = {
    id: `sec_${crypto.randomUUID().slice(0, 10)}`,
    type: params.type,
    severity: params.severity,
    title: params.title.slice(0, 140),
    details: params.details.slice(0, 400),
    ip,
    userAgent: String(req.headers['user-agent'] || 'Desconhecido').slice(0, 140),
    attemptedEmail: params.attemptedEmail ? params.attemptedEmail.slice(0, 120) : undefined,
    endpoint: String(params.endpoint || req.originalUrl || '/admin').slice(0, 120),
    createdAt: new Date().toISOString(),
    read: false,
  };

  store.securityAlerts.unshift(alert);
  if (store.securityAlerts.length > 200) {
    store.securityAlerts = store.securityAlerts.slice(0, 200);
  }
  saveStore();

  void dispatchExternalSecurityAlert(alert);
  return alert;
}

function isUserBanned(params: { userId?: string; email?: string; uid?: string }): BannedEntry | undefined {
  const emailNorm = params.email?.trim().toLowerCase();
  const uidNorm = params.uid?.trim();
  return store.banned.find((entry) => {
    if (params.userId && entry.identifier === params.userId) return true;
    if (emailNorm && (entry.email?.toLowerCase() === emailNorm || entry.identifier.toLowerCase() === emailNorm)) {
      return true;
    }
    if (uidNorm && (entry.uid === uidNorm || entry.identifier === uidNorm)) {
      return true;
    }
    return false;
  });
}

function getNextOrderId(): string {
  const num = store.orderSeq;
  store.orderSeq += 1;
  return `SHIGA-${String(num).padStart(3, '0')}`;
}

function detectValidatedMediaFormat(
  buffer: Buffer,
  kind: 'image' | 'audio'
): { ext: string; mimeType: string } | null {
  if (buffer.length < 4) return null;

  // Reject HTML / SVG / executable payloads disguised as media
  const headAscii = buffer.subarray(0, 256).toString('utf-8').trimStart().toLowerCase();
  if (
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<script') ||
    headAscii.startsWith('<?xml')
  ) {
    return null;
  }

  if (kind === 'image') {
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { ext: 'jpg', mimeType: 'image/jpeg' };
    }
    if (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    ) {
      return { ext: 'png', mimeType: 'image/png' };
    }
    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { ext: 'webp', mimeType: 'image/webp' };
    }
    if (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' || buffer.subarray(0, 6).toString('ascii') === 'GIF89a') {
      return { ext: 'gif', mimeType: 'image/gif' };
    }
    return null;
  }

  // Audio formats: WEBM (EBML), OGG, WAV, MP3 (ID3 or MPEG sync), MP4/M4A (ftyp)
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) {
    return { ext: 'webm', mimeType: 'audio/webm' };
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') {
    return { ext: 'ogg', mimeType: 'audio/ogg' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return { ext: 'wav', mimeType: 'audio/wav' };
  }
  if (
    buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
    (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)
  ) {
    return { ext: 'mp3', mimeType: 'audio/mpeg' };
  }
  if (buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    return { ext: 'm4a', mimeType: 'audio/mp4' };
  }
  return null;
}

function saveBase64Media(params: {
  base64: string;
  mimeType: string;
  kind: 'image' | 'audio';
  name: string;
}): ChatAttachment {
  const cleanBase64 = params.base64.includes(',') ? params.base64.split(',')[1] : params.base64;
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.length === 0) {
    throw new Error('Ficheiro vazio.');
  }
  if (buffer.length > 12 * 1024 * 1024) {
    throw new Error('Ficheiro excede o limite máximo de 12MB.');
  }

  const detected = detectValidatedMediaFormat(buffer, params.kind);
  if (!detected) {
    throw new Error(
      params.kind === 'image'
        ? 'Formato de imagem inválido ou inseguro. Usa apenas JPG, PNG ou WEBP reais.'
        : 'Formato de áudio inválido ou não suportado.'
    );
  }

  const id = crypto.randomUUID();
  const filename = `${id}.${detected.ext}`;
  const targetPath = path.resolve(UPLOAD_DIR, filename);
  if (!targetPath.startsWith(UPLOAD_DIR + path.sep)) {
    throw new Error('Caminho de ficheiro inválido.');
  }
  fs.writeFileSync(targetPath, buffer);

  return {
    id,
    kind: params.kind,
    mimeType: detected.mimeType,
    url: `/api/media/${filename}`,
    name: params.name.slice(0, 80) || filename,
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada no servidor. Configura a chave em Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

let cachedTtsClient: GoogleGenAI | null = null;
let cachedTtsApiKey = '';

function getTtsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY não configurada no servidor. Configura a chave em Settings > Secrets.');
  }
  if (!cachedTtsClient || cachedTtsApiKey !== apiKey) {
    cachedTtsApiKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsClient;
}

function sanitizeSafeMediaOrPresetUrl(rawUrl: string): string | null {
  const val = rawUrl.trim();
  if (!val) return null;
  if (
    val === 'preset:hero' ||
    val === 'preset:diamonds' ||
    val === 'preset:pass' ||
    val === 'preset:emblem' ||
    val === 'preset:natal' ||
    val === 'preset:loja' ||
    val === 'preset:anonovo' ||
    val === 'preset:feriados'
  ) {
    return val;
  }
  if (val.startsWith('/api/media/') || val.startsWith('/assets/')) {
    return val.slice(0, 260);
  }
  return null;
}

function readLocalImageInlinePart(
  imageUrl?: string
): { inlineData: { mimeType: string; data: string } } | null {
  const val = (imageUrl || '').trim();
  if (!val) return null;
  let targetPath = '';
  let mimeType = 'image/jpeg';

  if (val === 'preset:hero') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/hero_freefire_diamonds_1796388308160.jpg');
  } else if (val === 'preset:diamonds') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/diamond_pack_tier_1796388308673.jpg');
  } else if (val === 'preset:pass') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/booyah_pass_emblem_1796388309276.jpg');
  } else if (val === 'preset:natal') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/banner_natal_shigarak_1796902631812.jpg');
  } else if (val === 'preset:loja') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/banner_loja_oficial_1796902632048.jpg');
  } else if (val === 'preset:anonovo') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/banner_ano_novo_1796902632842.jpg');
  } else if (val === 'preset:feriados') {
    targetPath = path.resolve(process.cwd(), 'src/assets/images/banner_feriados_angola_1796902633050.jpg');
  } else if (val === 'preset:emblem') {
    targetPath = path.resolve(process.cwd(), 'public/assets/aistudio/IMG_20261207_152050_867_120511fc.webp');
    mimeType = 'image/webp';
  } else if (val.startsWith('/api/media/')) {
    const rawName = path.basename(val.slice('/api/media/'.length));
    const resolved = path.resolve(UPLOAD_DIR, rawName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep)) return null;
    targetPath = resolved;
    const ext = path.extname(rawName).toLowerCase();
    mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  } else if (val.startsWith('/assets/')) {
    const publicDir = path.resolve(process.cwd(), 'public');
    const resolved = path.resolve(publicDir, val.replace(/^\/+/, ''));
    if (!resolved.startsWith(publicDir + path.sep)) return null;
    targetPath = resolved;
    const ext = path.extname(targetPath).toLowerCase();
    mimeType = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  }

  if (!targetPath || !fs.existsSync(targetPath)) return null;
  try {
    const buf = fs.readFileSync(targetPath);
    if (buf.length > 8 * 1024 * 1024) return null;
    return { inlineData: { mimeType, data: buf.toString('base64') } };
  } catch {
    return null;
  }
}

function parseGeminiJsonSafe<T>(rawText: string): T | null {
  let cleaned = (rawText || '').trim();
  if (!cleaned) return null;
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

let flashLiteCooldownUntil = 0;
let hydrogenCooldownUntil = 0;

function isQuotaOrRateLimitError(msg: string): boolean {
  return (
    msg.includes('429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('Quota exceeded') ||
    msg.includes('rate-limit')
  );
}

function isTransientModelUnavailableError(msg: string): boolean {
  return (
    isQuotaOrRateLimitError(msg) ||
    msg.includes('503') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('DEADLINE_EXCEEDED') ||
    msg.includes('overloaded') ||
    msg.includes('temporarily') ||
    msg.includes('timeout')
  );
}

function withTimeoutPromise<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timeout after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function formatGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('GEMINI_API_KEY') || raw.includes('API_KEY_INVALID') || raw.includes('API key not valid')) {
    return 'Chave da API Gemini inválida ou não configurada em Settings > Secrets.';
  }
  if (isQuotaOrRateLimitError(raw)) {
    return 'O limite temporário de respostas da API Gemini foi atingido. Tenta novamente dentro de instantes ou usa uma chave com faturação em Settings > Secrets.';
  }
  return 'O SHIGA BOT demorou a responder agora. Clica em "Tentar" para reenviar.';
}

async function generateGeminiJsonWithRetry<T>(params: {
  ai: GoogleGenAI;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  responseSchema: Record<string, unknown>;
  fallback: (rawText: string) => T;
  timeoutMs?: number;
}): Promise<T> {
  const now = Date.now();
  const modelOrder =
    now < flashLiteCooldownUntil && now >= hydrogenCooldownUntil
      ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
      : ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'];

  let lastError: unknown;
  const perAttemptMs = params.timeoutMs ?? 18000;

  for (const model of modelOrder) {
    const thinkingLevel =
      model === 'gemini-3.5-flash-lite' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
    try {
      const response = await withTimeoutPromise(
        params.ai.models.generateContent({
          model,
          contents: { parts: params.parts },
          config: {
            systemInstruction: params.systemInstruction,
            thinkingConfig: {
              thinkingLevel,
            },
            responseMimeType: 'application/json',
            responseSchema: params.responseSchema as never,
          },
        }),
        perAttemptMs,
        model
      );
      const raw = (response.text || '').trim();
      const parsed = parseGeminiJsonSafe<T>(raw);
      if (parsed) return parsed;
      if (raw) return params.fallback(raw);
      throw new Error('Resposta vazia do modelo.');
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      if (errMsg.includes('GEMINI_API_KEY') || errMsg.includes('API key not valid')) {
        throw err;
      }
      if (isTransientModelUnavailableError(errMsg)) {
        if (model === 'gemini-3.5-flash-lite') {
          flashLiteCooldownUntil = Date.now() + 2 * 60 * 1000;
        } else {
          hydrogenCooldownUntil = Date.now() + 2 * 60 * 1000;
        }
        continue;
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Erro temporário na comunicação com o bot.');
}

function extractGroundingSourcesFromResponse(response: {
  candidates?: Array<{
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
    };
  }>;
}): GroundingSourceLink[] {
  const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const seenUris = new Set<string>();
  const out: GroundingSourceLink[] = [];
  for (const chunk of groundingChunks) {
    const uri = chunk?.web?.uri?.trim();
    const title = chunk?.web?.title?.trim() || uri || 'Fonte Web';
    if (uri && /^https?:\/\//i.test(uri) && !seenUris.has(uri)) {
      seenUris.add(uri);
      out.push({ title: title.slice(0, 120), uri });
    }
  }
  return out;
}

async function generateShigaBotHybridAction<T extends Record<string, unknown>>(params: {
  ai: GoogleGenAI;
  parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }>;
  systemInstruction: string;
  functionDeclaration: FunctionDeclaration;
  responseSchemaFallback: Record<string, unknown>;
  allowWebAccess: boolean;
  fallbackFromText: (rawText: string) => T;
  timeoutMs?: number;
}): Promise<{ data: T; groundingSources: GroundingSourceLink[] }> {
  if (!params.allowWebAccess) {
    const data = await generateGeminiJsonWithRetry<T>({
      ai: params.ai,
      parts: params.parts,
      systemInstruction: params.systemInstruction,
      responseSchema: params.responseSchemaFallback,
      fallback: params.fallbackFromText,
      timeoutMs: params.timeoutMs,
    });
    return { data, groundingSources: [] };
  }

  try {
    const response = await withTimeoutPromise(
      params.ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: params.parts }],
        config: {
          systemInstruction: params.systemInstruction,
          tools: [
            { googleSearch: {} },
            { urlContext: {} },
            { functionDeclarations: [params.functionDeclaration] },
          ],
          toolConfig: {
            includeServerSideToolInvocations: true,
          },
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      params.timeoutMs ?? 18000,
      'shiga-bot-hybrid'
    );

    const groundingSources = extractGroundingSourcesFromResponse(
      response as unknown as Parameters<typeof extractGroundingSourcesFromResponse>[0]
    );
    const fnCall = response.functionCalls?.[0];
    if (fnCall && fnCall.args && typeof fnCall.args === 'object') {
      return {
        data: fnCall.args as unknown as T,
        groundingSources,
      };
    }

    const rawText = (response.text || '').trim();
    const parsedJson = parseGeminiJsonSafe<T>(rawText);
    if (parsedJson) {
      return { data: parsedJson, groundingSources };
    }
    if (rawText) {
      return {
        data: params.fallbackFromText(rawText),
        groundingSources,
      };
    }
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (errMsg.includes('GEMINI_API_KEY') || errMsg.includes('API key not valid')) {
      throw err;
    }
    console.warn('SHIGA BOT hybrid fallback to structured JSON:', errMsg);
  }

  const data = await generateGeminiJsonWithRetry<T>({
    ai: params.ai,
    parts: params.parts,
    systemInstruction: params.systemInstruction,
    responseSchema: params.responseSchemaFallback,
    fallback: params.fallbackFromText,
    timeoutMs: params.timeoutMs,
  });
  return { data, groundingSources: [] };
}

function isPortugueseSpeechLang(lang: string): boolean {
  const l = (lang || '').toLowerCase();
  return (
    !l ||
    l.includes('português') ||
    l.includes('portugues') ||
    l.includes('angola') ||
    l.includes('brasil') ||
    l.includes('portugal') ||
    l.includes('automático') ||
    l.includes('automatico')
  );
}

function prepareTextForSpeech(rawText: string, language: string): string {
  let out = String(rawText || '');
  out = out.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  out = out.replace(/https?:\/\/[^\s)]+/gi, ' shigarakshop ponto shop ');
  out = out.replace(/[*_`#>~]+/g, ' ');
  out = out.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}✅❌🎟️🚨💬⭐🏆🚫🎉💎⚔️🛡️🎄🎆🇦🇴🕊️💐🎭🐣❤️🖤🎃🎫💠📦🔒🔑]/gu, ' ');

  const l = (language || '').toLowerCase();
  const isEn = l.includes('english') || l.includes('inglês');
  const isFr = l.includes('français') || l.includes('francês');
  const isEs = l.includes('español') || l.includes('espanhol');

  // Speak Angolan phone numbers clearly in 3-digit groups instead of hundreds of millions
  out = out.replace(/\b(9\d{2})[\s.-]?(\d{3})[\s.-]?(\d{3})\b/g, '$1, $2, $3');

  // Expand minute abbreviations cleanly for speech
  out = out.replace(/(\d+)\s*min\b/gi, (_m, num) =>
    isEn ? `${num} minutes` : `${num} minutos`
  );

  const kwanzaWord = (numStr: string) => {
    const cleanNum = Number(numStr.replace(/\s+/g, ''));
    return cleanNum === 1 ? 'kwanza' : 'kwanzas';
  };
  const usdWord = isEn ? 'dollars' : isFr ? 'dollars' : isEs ? 'dólares' : 'dólares';
  const eurWord = 'euros';
  const brlWord = isEn ? 'Brazilian reais' : 'reais';
  const mznWord = 'meticais';
  const decimalWord = isEn ? ' point ' : isFr || isEs ? ' virgule ' : ' vírgula ';
  const percentWord = isEn ? ' percent' : isFr ? ' pour cent' : isEs ? ' por ciento' : ' por cento';

  // Normalize thousands separators in numbers before currency units (e.g. 20.000 Kz -> 20000 kwanzas)
  out = out.replace(/(\d{1,3}(?:[.\s]\d{3})+|\d+)\s*(?:Kz|AOA)\b/gi, (_m, num) => {
    const compact = String(num).replace(/[.\s]+/g, '');
    return `${compact} ${kwanzaWord(compact)}`;
  });
  out = out.replace(/\bAOA\b/g, 'kwanzas');
  out = out.replace(/\bKz\b/gi, 'kwanzas');

  // USD: $23.92 USD or $23.92 or 23.92 USD
  out = out.replace(/\$\s*(\d+(?:[.,]\d{1,2})?)\s*(?:USD)?\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${usdWord}`;
  });
  out = out.replace(/(\d+(?:[.,]\d{1,2})?)\s*USD\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${usdWord}`;
  });

  // EUR: €5,50 EUR or 0.85€ or 5,50 EUR
  out = out.replace(/€\s*(\d+(?:[.,]\d{1,2})?)\s*(?:EUR)?\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${eurWord}`;
  });
  out = out.replace(/(\d+(?:[.,]\d{1,2})?)\s*€/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${eurWord}`;
  });
  out = out.replace(/(\d+(?:[.,]\d{1,2})?)\s*EUR\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${eurWord}`;
  });

  // BRL: R$ 53,90 BRL or R$5.10 or 53,90 BRL
  out = out.replace(/R\$\s*(\d+(?:[.,]\d{1,2})?)\s*(?:BRL)?\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${brlWord}`;
  });
  out = out.replace(/(\d+(?:[.,]\d{1,2})?)\s*BRL\b/gi, (_m, num) => {
    const spoken = String(num).replace(/[.,]/g, decimalWord);
    return `${spoken} ${brlWord}`;
  });

  // MZN: 375 MT MZN or 59 MT or 375 MZN
  out = out.replace(/(\d+(?:[.\s]\d{3})*|\d+)\s*(?:MT\s*MZN|MZN|MT)\b/gi, (_m, num) => {
    const compact = String(num).replace(/[.\s]+/g, '');
    return `${compact} ${mznWord}`;
  });

  // Strip dot thousands separators on standalone large integers like 22.500 so TTS reads cleanly
  out = out.replace(/\b(\d{1,3})\.(\d{3})\b/g, '$1$2');

  out = out.replace(/\bUSDT\b/g, 'U S D T');
  out = out.replace(/\bTRC20\b/gi, 'T R C 20');
  out = out.replace(/\bBEP20\b/gi, 'B E P 20');
  out = out.replace(/\bERC20\b/gi, 'E R C 20');
  out = out.replace(/\bSHIGA-(\d+)\b/gi, 'SHIGA $1');
  out = out.replace(/\bUID\b/g, 'U I D');
  out = out.replace(/%/g, percentWord);

  out = out.replace(/[•|]/g, ', ');
  out = out.replace(/\s+/g, ' ').trim();

  if (out.length <= 420) return out;
  const sliced = out.slice(0, 450);
  const lastStop = Math.max(
    sliced.lastIndexOf('. '),
    sliced.lastIndexOf('! '),
    sliced.lastIndexOf('? '),
    sliced.lastIndexOf(', ')
  );
  if (lastStop > 180) {
    return sliced.slice(0, lastStop + 1).trim();
  }
  return out.slice(0, 420).trim();
}

const ttsAudioCache = new Map<string, string>();
const TTS_AUDIO_CACHE_MAX = 60;
let ttsQuotaCooldownUntil = 0;

function parseSampleRateFromMime(mimeType?: string): number {
  const match = String(mimeType || '').match(/rate=(\d{4,6})/i);
  const parsed = match ? Number(match[1]) : 24000;
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 48000 ? parsed : 24000;
}

function isQuotaOrRateError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('quota') ||
    msg.includes('rate limit')
  );
}

function markTtsQuotaCooldownIfNeeded(err: unknown): void {
  if (isQuotaOrRateError(err)) {
    ttsQuotaCooldownUntil = Date.now() + 15 * 60 * 1000;
  }
}

function ensureWavBase64(rawBase64: string, mimeType?: string): string {
  const rawBuf = Buffer.from(rawBase64, 'base64');
  if (
    rawBuf.length > 44 &&
    rawBuf.toString('ascii', 0, 4) === 'RIFF' &&
    rawBuf.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return rawBase64;
  }
  const sampleRate = parseSampleRateFromMime(mimeType);
  return wrapPcmAsWavBase64(rawBuf, sampleRate);
}

async function generateSpeechWavCached(params: {
  spokenText: string;
  voiceName: string;
  chosenLang: string;
  tonePrefix: string;
}): Promise<string> {
  const cacheKey = `${params.voiceName}|${params.chosenLang}|${params.spokenText}`;
  const cached = ttsAudioCache.get(cacheKey);
  if (cached) {
    ttsAudioCache.delete(cacheKey);
    ttsAudioCache.set(cacheKey, cached);
    return cached;
  }

  if (Date.now() < ttsQuotaCooldownUntil) {
    throw new Error('TTS quota cooldown active');
  }

  const isAutoLang =
    params.chosenLang.toLowerCase().startsWith('automático') ||
    params.chosenLang.toLowerCase().startsWith('automatico') ||
    params.chosenLang.toLowerCase().startsWith('outro idioma');

  const ttsAi = getTtsGeminiClient();
  let response;
  try {
    response = await withTimeoutPromise(
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: params.spokenText,
                speechMetadata: {
                  style: isAutoLang
                    ? `${params.tonePrefix} matching the exact language of the text, pronouncing numbers and currencies clearly`
                    : `${params.tonePrefix} native speaker of ${params.chosenLang}, pronouncing currency names and numbers clearly in ${params.chosenLang}`,
                } as never,
              } as never,
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.voiceName },
            },
          },
        },
      }),
      4500,
      'gemini-tts'
    );
  } catch (err) {
    markTtsQuotaCooldownIfNeeded(err);
    throw err;
  }

  const inlinePart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  const rawAudio = inlinePart?.data;
  if (!rawAudio) {
    throw new Error('Não foi possível gerar áudio desta vez.');
  }

  const wavBase64 = ensureWavBase64(rawAudio, inlinePart?.mimeType);

  if (ttsAudioCache.size >= TTS_AUDIO_CACHE_MAX) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(cacheKey, wavBase64);
  return wavBase64;
}

function wrapPcmAsWavBase64(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): string {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]).toString('base64');
}

function stripWavHeaderIfPresent(wavOrPcm: Buffer): Buffer {
  if (
    wavOrPcm.length > 44 &&
    wavOrPcm.toString('ascii', 0, 4) === 'RIFF' &&
    wavOrPcm.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return wavOrPcm.subarray(44);
  }
  return wavOrPcm;
}

async function streamSpeechPcmResponse(params: {
  res: Response;
  spokenText: string;
  voiceName: string;
  chosenLang: string;
  tonePrefix: string;
}): Promise<void> {
  const cacheKey = `${params.voiceName}|${params.chosenLang}|${params.spokenText}`;
  const cachedWavBase64 = ttsAudioCache.get(cacheKey);
  if (cachedWavBase64) {
    ttsAudioCache.delete(cacheKey);
    ttsAudioCache.set(cacheKey, cachedWavBase64);
    // Serve complete WAV JSON so HTMLAudioElement plays smoothly with lock-screen & background audio
    params.res.json({ audioBase64: cachedWavBase64, mimeType: 'audio/wav' });
    return;
  }

  if (Date.now() < ttsQuotaCooldownUntil) {
    params.res.json({ fallbackBrowserSynthesis: true });
    return;
  }

  const isAutoLang =
    params.chosenLang.toLowerCase().startsWith('automático') ||
    params.chosenLang.toLowerCase().startsWith('automatico') ||
    params.chosenLang.toLowerCase().startsWith('outro idioma');

  const ttsAi = getTtsGeminiClient();
  let responseStream;
  try {
    responseStream = await withTimeoutPromise(
      ttsAi.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: params.spokenText,
                speechMetadata: {
                  style: isAutoLang
                    ? `${params.tonePrefix} matching the exact language of the text, crisp natural human pacing, pronouncing numbers and currencies clearly`
                    : `${params.tonePrefix} native speaker of ${params.chosenLang}, crisp natural human pacing, pronouncing currency names and numbers clearly in ${params.chosenLang}`,
                } as never,
              } as never,
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.voiceName },
            },
          },
        },
      }),
      4000,
      'gemini-tts-stream'
    );
  } catch (err) {
    markTtsQuotaCooldownIfNeeded(err);
    params.res.json({ fallbackBrowserSynthesis: true });
    return;
  }

  const pcmChunks: Buffer[] = [];
  let headersSent = false;
  let checkedWavHeader = false;

  try {
    for await (const chunk of responseStream) {
      const data = chunk.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!data) continue;
      const rawChunk = Buffer.from(data, 'base64');
      const buf = checkedWavHeader ? rawChunk : stripWavHeaderIfPresent(rawChunk);
      checkedWavHeader = true;
      if (buf.length === 0) continue;

      if (!headersSent) {
        headersSent = true;
        params.res.setHeader('Content-Type', 'application/octet-stream');
        params.res.setHeader('Cache-Control', 'no-store');
        params.res.setHeader('X-Audio-Sample-Rate', '24000');
        params.res.setHeader('X-Audio-Channels', '1');
        params.res.setHeader('X-Audio-Bit-Depth', '16');
        params.res.flushHeaders?.();
      }
      pcmChunks.push(buf);
      params.res.write(buf);
    }
  } catch (err) {
    markTtsQuotaCooldownIfNeeded(err);
    if (!headersSent && !params.res.headersSent) {
      params.res.json({ fallbackBrowserSynthesis: true });
      return;
    }
  }

  if (!headersSent && !params.res.headersSent) {
    params.res.json({ fallbackBrowserSynthesis: true });
    return;
  }

  params.res.end();

  if (pcmChunks.length > 0) {
    const fullPcm = Buffer.concat(pcmChunks);
    const wavBase64 = wrapPcmAsWavBase64(fullPcm);
    if (ttsAudioCache.size >= TTS_AUDIO_CACHE_MAX) {
      const oldestKey = ttsAudioCache.keys().next().value;
      if (oldestKey) ttsAudioCache.delete(oldestKey);
    }
    ttsAudioCache.set(cacheKey, wavBase64);
  }
}

interface RivalAnalysisResult {
  adviceTitle: string;
  adviceBody: string;
  suggestedPromo: string;
  groundingSources: GroundingSourceLink[];
}

async function analyzeRivalsAndBusinessWithGrounding(params: {
  ai: GoogleGenAI;
  summary: string;
  language?: string;
}): Promise<RivalAnalysisResult> {
  const requestedLang = (params.language || 'Português (Angola)').trim();
  const useExplicitLang =
    requestedLang &&
    !requestedLang.toLowerCase().startsWith('automático') &&
    !requestedLang.toLowerCase().startsWith('automatico') &&
    !requestedLang.toLowerCase().startsWith('outro idioma');
  const langInstruction = useExplicitLang
    ? `Responde EXCLUSIVAMENTE no idioma "${requestedLang}".`
    : 'Responde em Português natural de Angola.';

  const promptText = `Faz uma pesquisa online rápida e objetiva sobre preços atuais de recargas de diamantes Free Fire em lojas rivais (Codashop, TopUpLive, Rei dos Coins em Angola Kz e USD) e compara com a SHIGARAK SHOP:

${params.summary}

${langInstruction}
Sê muito direto e claro (sem textos longos). Devolve APENAS um objeto JSON válido (sem markdown nem crases):
{
  "adviceTitle": "Título curto do resumo",
  "adviceBody": "Em no máximo 3 tópicos curtos e diretos: 1) Rivais vs SHIGARAK SHOP; 2) Alerta cambial rápido; 3) 2 ações práticas para vender mais hoje.",
  "suggestedPromo": "Frase curta de promoção pronta"
}`;

  try {
    const response = await withTimeoutPromise(
      params.ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        config: {
          systemInstruction:
            'És a SHIGA IA consultora comercial da SHIGARAK SHOP. Dá respostas curtas, diretas e fáceis de entender.',
          tools: [{ googleSearch: {} }],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      }),
      18000,
      'rival-grounding'
    );

    const raw = (response.text || '').trim();
    const parsed = parseGeminiJsonSafe<{
      adviceTitle?: string;
      adviceBody?: string;
      suggestedPromo?: string;
    }>(raw);

    const groundingChunks = (
      response.candidates?.[0]?.groundingMetadata?.groundingChunks || []
    ) as Array<{ web?: { uri?: string; title?: string } }>;
    const seenUris = new Set<string>();
    const groundingSources: GroundingSourceLink[] = [];
    for (const chunk of groundingChunks) {
      const uri = chunk?.web?.uri?.trim();
      const title = chunk?.web?.title?.trim() || uri || 'Fonte Web';
      if (uri && /^https?:\/\//i.test(uri) && !seenUris.has(uri)) {
        seenUris.add(uri);
        groundingSources.push({ title: title.slice(0, 120), uri });
      }
    }

    if (parsed && (parsed.adviceBody || parsed.adviceTitle)) {
      return {
        adviceTitle: (parsed.adviceTitle || 'Comparação de Lojas Rivais · SHIGARAK SHOP').slice(0, 160),
        adviceBody: (parsed.adviceBody || raw).slice(0, 2600),
        suggestedPromo: (
          parsed.suggestedPromo ||
          'Destaca o pacote de 624 Dimas + entrega rápida no UID nas redes sociais.'
        ).slice(0, 280),
        groundingSources,
      };
    }

    if (raw) {
      return {
        adviceTitle: 'Análise de Lojas Rivais & Mercado · SHIGARAK SHOP',
        adviceBody: raw.slice(0, 2600),
        suggestedPromo: 'Destaca pacotes abaixo de 5.000 Kz para atrair novos jogadores.',
        groundingSources,
      };
    }
  } catch (err) {
    console.warn('Grounded rival search fallback:', err instanceof Error ? err.message : err);
  }

  const fallbackResult = await generateGeminiJsonWithRetry<{
    adviceTitle?: string;
    adviceBody?: string;
    suggestedPromo?: string;
  }>({
    ai: params.ai,
    parts: [
      {
        text: `Compara os preços da SHIGARAK SHOP com o mercado rival de recargas Free Fire e dá ideias práticas para atrair mais clientes:\n${params.summary}\n${langInstruction}`,
      },
    ],
    systemInstruction:
      'És a SHIGA IA consultora comercial da SHIGARAK SHOP. Dá conselhos diretos sobre preços vs concorrência, margem líquida sem perdas cambiais e como conquistar mais clientes.',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        adviceTitle: { type: Type.STRING },
        adviceBody: { type: Type.STRING },
        suggestedPromo: { type: Type.STRING },
      },
      required: ['adviceTitle', 'adviceBody', 'suggestedPromo'],
    },
    fallback: (raw) => ({
      adviceTitle: 'Análise Comercial · SHIGARAK SHOP',
      adviceBody: raw.slice(0, 1400),
      suggestedPromo: 'Destaca o pacote de 624 Dimas no banner do topo.',
    }),
  });

  return {
    adviceTitle: fallbackResult.adviceTitle || 'Análise Comercial · SHIGARAK SHOP',
    adviceBody: fallbackResult.adviceBody || '',
    suggestedPromo: fallbackResult.suggestedPromo || '',
    groundingSources: [],
  };
}

function normalizeClientIp(raw: string): string {
  const clean = raw.trim().replace(/^::ffff:/i, '');
  return clean || 'unknown';
}

function getClientIpKey(req: Request): string {
  // Prefer req.ip (respects Express trust proxy = 1) instead of trusting spoofable multi-hop X-Forwarded-For chains
  const directIp = req.ip || req.socket?.remoteAddress || '';
  return normalizeClientIp(directIp);
}

function isLoopbackIp(ip: string): boolean {
  const n = normalizeClientIp(ip).toLowerCase();
  return n === '127.0.0.1' || n === '::1' || n === 'localhost';
}

function escapeHtmlAttr(val: string): string {
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeProtoKeysInPlace(obj: unknown, depth = 0): void {
  if (!obj || typeof obj !== 'object' || depth > 12) return;
  if (Array.isArray(obj)) {
    for (const item of obj) sanitizeProtoKeysInPlace(item, depth + 1);
    return;
  }
  const record = obj as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete record[key];
      continue;
    }
    sanitizeProtoKeysInPlace(record[key], depth + 1);
  }
}

function getActiveBlockedIp(ip: string): BlockedIpEntry | undefined {
  const now = Date.now();
  const active: BlockedIpEntry[] = [];
  let changed = false;
  for (const entry of store.blockedIps) {
    if (entry.expiresAt && new Date(entry.expiresAt).getTime() <= now) {
      changed = true;
      continue;
    }
    active.push(entry);
  }
  if (changed) {
    store.blockedIps = active;
    saveStore(false);
  }
  return active.find((b) => normalizeClientIp(b.ip) === normalizeClientIp(ip));
}

function autoBlockSuspiciousIp(req: Request, reason: string, hours = 12): boolean {
  const ip = getClientIpKey(req);
  if (!ip || ip === 'unknown' || isLoopbackIp(ip)) return false;
  if (getActiveBlockedIp(ip)) return false;
  const entry: BlockedIpEntry = {
    id: `ipb_${crypto.randomUUID().slice(0, 8)}`,
    ip,
    reason: reason.slice(0, 140),
    blockedAt: new Date().toISOString(),
    autoBlocked: true,
    expiresAt: new Date(Date.now() + hours * 3600 * 1000).toISOString(),
  };
  store.blockedIps.unshift(entry);
  if (store.blockedIps.length > 200) store.blockedIps = store.blockedIps.slice(0, 200);
  store.securityStats.blockedRequestsCount += 1;
  store.securityStats.lastBlockedAt = entry.blockedAt;
  saveStore(false);
  recordSecurityAlert(req, {
    type: 'IP_AUTO_BLOCKED',
    severity: 'CRÍTICO',
    title: `IP ${ip} bloqueado automaticamente pelo Escudo Anti-Invasão`,
    details: reason,
  });
  return true;
}

const GLOBAL_OWNER_LOCK_KEY = '__global_owner__';

function checkOwnerAuthLock(req: Request): { locked: boolean; lockedUntil: number; attemptsRemaining: number } {
  const ipKey = getClientIpKey(req);
  const now = Date.now();
  const ipLock = store.adminLockouts[ipKey] || { attempts: 0, lockedUntil: 0 };
  const globalLock = store.adminLockouts[GLOBAL_OWNER_LOCK_KEY] || { attempts: 0, lockedUntil: 0 };

  if (ipLock.lockedUntil > 0 && ipLock.lockedUntil <= now) {
    store.adminLockouts[ipKey] = { attempts: 0, lockedUntil: 0 };
  }
  if (globalLock.lockedUntil > 0 && globalLock.lockedUntil <= now) {
    store.adminLockouts[GLOBAL_OWNER_LOCK_KEY] = { attempts: 0, lockedUntil: 0 };
  }

  const activeIp = store.adminLockouts[ipKey] || { attempts: 0, lockedUntil: 0 };
  const activeGlobal = store.adminLockouts[GLOBAL_OWNER_LOCK_KEY] || { attempts: 0, lockedUntil: 0 };

  if (activeIp.lockedUntil > now || activeGlobal.lockedUntil > now) {
    return {
      locked: true,
      lockedUntil: Math.max(activeIp.lockedUntil, activeGlobal.lockedUntil),
      attemptsRemaining: 0,
    };
  }
  return {
    locked: false,
    lockedUntil: 0,
    attemptsRemaining: Math.max(0, 3 - activeIp.attempts),
  };
}

function recordOwnerAuthFailure(req: Request): {
  nextAttempts: number;
  shouldLock: boolean;
  lockedUntil: number;
} {
  const ipKey = getClientIpKey(req);
  const now = Date.now();
  const prevIp = store.adminLockouts[ipKey] || { attempts: 0, lockedUntil: 0 };
  const nextAttempts = (prevIp.lockedUntil > 0 && prevIp.lockedUntil <= now ? 0 : prevIp.attempts) + 1;
  const ipShouldLock = nextAttempts >= 3;
  const ipLockedUntil = ipShouldLock ? now + 10 * 60 * 1000 : 0;
  store.adminLockouts[ipKey] = { attempts: nextAttempts, lockedUntil: ipLockedUntil };

  // Global brute-force protection stops attackers rotating proxies/IPs
  const prevGlobal = store.adminLockouts[GLOBAL_OWNER_LOCK_KEY] || { attempts: 0, lockedUntil: 0 };
  const nextGlobalAttempts =
    (prevGlobal.lockedUntil > 0 && prevGlobal.lockedUntil <= now ? 0 : prevGlobal.attempts) + 1;
  const globalShouldLock = nextGlobalAttempts >= 6;
  const globalLockedUntil = globalShouldLock ? now + 10 * 60 * 1000 : 0;
  store.adminLockouts[GLOBAL_OWNER_LOCK_KEY] = {
    attempts: nextGlobalAttempts,
    lockedUntil: globalLockedUntil,
  };

  if (ipShouldLock) {
    autoBlockSuspiciousIp(req, 'Bloqueio automático após 3 tentativas erradas na área do dono', 6);
  }
  saveStore(false);
  return {
    nextAttempts,
    shouldLock: ipShouldLock || globalShouldLock,
    lockedUntil: Math.max(ipLockedUntil, globalLockedUntil),
  };
}

function createSlidingRateLimiter(params: {
  name: string;
  windowMs: number;
  maxRequests: number;
  alertOnAbuse?: boolean;
}) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = getClientIpKey(req);
    const key = `${params.name}:${ip}`;
    const now = Date.now();
    const cutoff = now - params.windowMs;
    const prev = (hits.get(key) || []).filter((ts) => ts > cutoff);
    if (prev.length >= params.maxRequests) {
      hits.set(key, prev);
      store.securityStats.rateLimitedCount += 1;
      store.securityStats.blockedRequestsCount += 1;
      store.securityStats.lastBlockedAt = new Date().toISOString();
      if (params.alertOnAbuse) {
        recordSecurityAlert(req, {
          type: 'RATE_LIMIT_ABUSE',
          severity: 'ALTO',
          title: `Excesso de pedidos bloqueado (${params.name})`,
          details: `IP ${ip} ultrapassou o limite de segurança (${params.maxRequests} pedidos/${Math.round(params.windowMs / 1000)}s).`,
        });
      }
      res.setHeader('Retry-After', String(Math.ceil(params.windowMs / 1000)));
      res.status(429).json({
        error: 'Demasiados pedidos seguidos. Aguarda alguns segundos por segurança.',
      });
      return;
    }
    prev.push(now);
    hits.set(key, prev);
    if (hits.size > 5000) {
      for (const [k, list] of hits.entries()) {
        if (list.length === 0 || list[list.length - 1] < cutoff) hits.delete(k);
      }
    }
    next();
  };
}

function requireUser(req: Request, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractAuthToken(req, USER_COOKIE_NAME);
  if (!token) {
    res.status(401).json({ error: 'Sessão necessária. Faz login na tua conta.' });
    return;
  }
  if (viaCookie && !verifyCookieCsrf(req)) {
    res.status(403).json({ error: 'Pedido bloqueado por proteção CSRF.' });
    return;
  }
  const session = verifyPersistedSession(token, 'user');
  if (!session) {
    res.status(401).json({ error: 'Sessão expirada ou inválida. Faz login novamente.' });
    return;
  }
  const user = store.users.find((u) => u.id === session.sub);
  if (!user) {
    res.status(401).json({ error: 'Conta não encontrada.' });
    return;
  }
  (req as Request & { currentUser: StoredUser; currentToken: string }).currentUser = user;
  (req as Request & { currentUser: StoredUser; currentToken: string }).currentToken = token;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  // Strictly require in-memory Bearer token for /admin so cookies never auto-unlock owner access
  const token = extractBearer(req);
  if (!token) {
    if (req.method !== 'GET') {
      recordSecurityAlert(req, {
        type: 'UNAUTHORIZED_ADMIN_PROBE',
        severity: 'ALTO',
        title: 'Tentativa de ação protegida no /admin sem autenticação',
        details: `Tentativa de ${req.method} em ${req.originalUrl} sem token de dono.`,
      });
    }
    res.status(401).json({ error: 'Autenticação restrita de dono necessária.' });
    return;
  }
  const session = verifyPersistedSession(token, 'admin');
  if (!session) {
    if (req.method !== 'GET' || !req.originalUrl.includes('/api/admin/dashboard')) {
      recordSecurityAlert(req, {
        type: 'UNAUTHORIZED_ADMIN_PROBE',
        severity: 'CRÍTICO',
        title: 'Token falso ou inválido enviado para área do dono (/admin)',
        details: `Pedido ${req.method} para ${req.originalUrl} com token rejeitado.`,
      });
    }
    res.status(401).json({ error: 'Sessão de dono inválida ou expirada.' });
    return;
  }
  (req as Request & { adminToken: string }).adminToken = token;
  next();
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Global Security Headers (AI Studio iframe compatible: no X-Frame-Options)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), geolocation=(), payment=(), usb=(), microphone=(self), clipboard-write=(self)'
    );
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.usercontent.goog"
    );
    if (isHttpsRequest(req)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  app.use(express.json({ limit: '16mb' }));

  // Strip prototype-pollution keys (__proto__, constructor, prototype) from request body & query
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === 'object') sanitizeProtoKeysInPlace(req.body);
    if (req.query && typeof req.query === 'object') sanitizeProtoKeysInPlace(req.query);
    next();
  });

  // Firewall: IP blocklist + Scanner / Path-Traversal / Injection shield
  app.use((req, res, next) => {
    const ip = getClientIpKey(req);
    const lowerUrl = (req.originalUrl || req.url || '').toLowerCase();
    const userAgent = String(req.headers['user-agent'] || '').toLowerCase();

    if (req.path.startsWith('/api/')) {
      const blocked = getActiveBlockedIp(ip);
      if (blocked) {
        store.securityStats.blockedRequestsCount += 1;
        store.securityStats.lastBlockedAt = new Date().toISOString();
        res.status(403).json({
          error: 'Acesso bloqueado pelo sistema de segurança da SHIGARAK SHOP.',
        });
        return;
      }
    }

    const suspiciousPathPatterns = [
      '/.env',
      '/.git',
      '/wp-admin',
      '/wp-login',
      '/phpmyadmin',
      '/etc/passwd',
      '../',
      '..%2f',
      '%2e%2e',
      '<script',
      'union+select',
      'union%20select',
      'sleep(',
      'benchmark(',
    ];
    const suspiciousScannerUas = [
      'sqlmap',
      'nikto',
      'nessus',
      'acunetix',
      'dirbuster',
      'gobuster',
      'masscan',
      'zgrab',
    ];

    const matchedPath = suspiciousPathPatterns.some((pat) => lowerUrl.includes(pat));
    const matchedUa = suspiciousScannerUas.some((ua) => userAgent.includes(ua));

    if (matchedPath || matchedUa) {
      store.securityStats.suspiciousPayloadsBlocked += 1;
      store.securityStats.blockedRequestsCount += 1;
      store.securityStats.lastBlockedAt = new Date().toISOString();
      recordSecurityAlert(req, {
        type: 'SUSPICIOUS_PAYLOAD',
        severity: 'CRÍTICO',
        title: matchedUa
          ? 'Scanner automático de vulnerabilidades bloqueado'
          : 'Tentativa suspeita de exploração ou acesso a ficheiros internos bloqueada',
        details: `Pedido bloqueado pelo firewall em ${req.originalUrl.slice(0, 120)}`,
      });
      autoBlockSuspiciousIp(req, 'Atividade maliciosa ou varredura de rotas detetada', 24);
      res.status(403).json({ error: 'Pedido bloqueado por política de segurança.' });
      return;
    }

    next();
  });

  // Origin enforcement on state-changing API mutations to prevent cross-site forgery
  app.use('/api', (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
      next();
      return;
    }
    const originHeader = req.headers.origin;
    if (!originHeader) {
      next();
      return;
    }
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const allowedHosts = new Set(
        [expectedHost, 'shigarakshop.shop', 'www.shigarakshop.shop'].filter(Boolean)
      );
      if (originHost && allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        store.securityStats.blockedRequestsCount += 1;
        store.securityStats.lastBlockedAt = new Date().toISOString();
        res.status(403).json({ error: 'Origem não autorizada para esta operação.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'Cabeçalho Origin inválido.' });
      return;
    }
    next();
  });

  // Tiered Sliding-Window Rate Limiters
  app.use('/api', createSlidingRateLimiter({ name: 'api-general', windowMs: 60_000, maxRequests: 240 }));
  app.use(
    '/api/auth',
    createSlidingRateLimiter({ name: 'customer-auth', windowMs: 10 * 60_000, maxRequests: 35, alertOnAbuse: true })
  );
  app.use(
    [
      '/api/admin/login',
      '/api/admin/google-login',
      '/api/admin/google-verify-email',
      '/api/admin/google-direct-login',
      '/api/admin/claim',
      '/api/admin/reset-password',
      '/api/admin/reset-password/request-code',
    ],
    createSlidingRateLimiter({ name: 'admin-auth', windowMs: 10 * 60_000, maxRequests: 15, alertOnAbuse: true })
  );
  app.use(
    ['/api/bot', '/api/bot/tts', '/api/bot/tts/stream', '/api/admin/bot', '/api/admin/tts', '/api/admin/tts/stream'],
    createSlidingRateLimiter({ name: 'bot-tts', windowMs: 60_000, maxRequests: 45 })
  );

  // Serve uploaded media safely with strict MIME sniffing & sandbox protections
  app.get('/api/media/:filename', (req, res) => {
    const rawName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(rawName)) {
      res.status(400).json({ error: 'Nome de ficheiro inválido.' });
      return;
    }
    const resolved = path.resolve(UPLOAD_DIR, rawName);
    if (!resolved.startsWith(UPLOAD_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Ficheiro não encontrado.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(resolved);
  });

  // Android TWA Digital Asset Links for Google Play Store publication
  app.get('/.well-known/assetlinks.json', (_req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    const pkg = (store.appPublishingConfig.androidPackageId || '').trim();
    const rawFps = (store.appPublishingConfig.sha256Fingerprint || '')
      .split(/[\n,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter((s) => /^[0-9A-F:]{20,120}$/.test(s));
    if (!pkg || rawFps.length === 0) {
      res.json([]);
      return;
    }
    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: pkg,
          sha256_cert_fingerprints: rawFps,
        },
      },
    ]);
  });

  // Public storefront bootstrap (NEVER includes IBAN, cost/profit, or customer PII)
  app.get('/api/store', (_req, res) => {
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      products: store.products.map(sanitizePublicProduct),
      ownerPublic: getPublicOwnerConfig(),
      bannerConfig: store.bannerConfig,
      storeBanner: store.storeBanner,
      storeBackgroundUrl: store.storeBackgroundUrl,
      exchangeRate: store.currencyConfig.usdRateKz || EXCHANGE_RATE_KZ_PER_USD,
      currencyConfig: store.currencyConfig,
      couponDiscountPercent: store.couponDiscountPercent,
      raffleShowcase: getPublicRaffleShowcase(),
      reviews,
      reviewStats,
    });
  });

  // Public reviews endpoint (visible to everyone before & after login)
  app.get('/api/reviews', (_req, res) => {
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      reviews,
      reviewStats,
      moderatedByBot: true,
    });
  });

  // Customer Site/App Rating & Reviews (automatically moderated by SHIGA BOT)
  app.post('/api/reviews', requireUser, async (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    if (ban) {
      res.status(403).json({
        error: `Estás banido da SHIGARAK SHOP (${ban.reason}). Não podes avaliar o site.`,
        banned: ban,
      });
      return;
    }

    const { rating, comment } = req.body || {};
    const numRating = Math.round(Number(rating || 0));
    const cleanComment = String(comment || '').trim().slice(0, 500);

    if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
      res.status(400).json({ error: 'Escolhe uma nota entre 1 e 5 estrelas.' });
      return;
    }
    if (cleanComment.length < 3) {
      res.status(400).json({ error: 'Escreve um comentário sobre a loja ou app (mínimo 3 caracteres).' });
      return;
    }

    const moderation = await moderateReviewWithBot(cleanComment);
    if (moderation.offensive) {
      store.ownerMessages.push({
        id: `bot_mod_block_${crypto.randomUUID().slice(0, 8)}`,
        role: 'bot',
        text: `🛡️ SHIGA BOT bloqueou automaticamente uma avaliação ofensiva de ${user.name} (${user.email}): "${cleanComment.slice(0, 100)}".`,
        createdAt: new Date().toISOString(),
      });
      saveStore(false);
      res.status(400).json({
        error:
          'O SHIGA BOT bloqueou este comentário por conter linguagem ofensiva ou imprópria. Escreve uma avaliação respeitosa.',
        moderatedByBot: true,
      });
      return;
    }

    const emailLower = user.email.toLowerCase();
    const verifiedBuyer = store.orders.some(
      (o) =>
        o.status === 'VENDIDA' &&
        (o.userId === user.id || o.userEmail.toLowerCase() === emailLower)
    );

    const existing = store.reviews.find((r) => r.userId === user.id);
    if (existing) {
      existing.rating = numRating;
      existing.comment = cleanComment;
      existing.userName = user.name;
      existing.verifiedBuyer = existing.verifiedBuyer || verifiedBuyer;
      existing.updatedAt = new Date().toISOString();
    } else {
      store.reviews.unshift({
        id: `rev_${crypto.randomUUID().slice(0, 10)}`,
        userId: user.id,
        userName: user.name,
        rating: numRating,
        comment: cleanComment,
        verifiedBuyer,
        createdAt: new Date().toISOString(),
      });
    }

    saveStore();
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      reviews,
      reviewStats,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Checkout info (IBAN is ONLY returned here for checkout & WhatsApp message)
  app.get('/api/checkout-info', (_req, res) => {
    const cfg = getEffectiveOwnerConfig();
    res.json({
      whatsappNumber: cfg.whatsappNumber,
      multicaixaNumber: cfg.multicaixaNumber,
      bankName: cfg.bankName,
      bankAccountNumber: cfg.bankAccountNumber,
      iban: cfg.iban,
      whatsappConfigured: Boolean(cfg.whatsappNumber),
      ibanConfigured: Boolean(cfg.iban),
      currencyConfig: store.currencyConfig,
    });
  });

  // Redirect legacy/short store URLs directly to the official store path
  app.use((req, res, next) => {
    if (req.method === 'GET' && req.path === `${STORE_BRAND_PATH}/`) {
      const queryIdx = req.originalUrl.indexOf('?');
      const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
      res.redirect(302, `${STORE_BRAND_PATH}${qs}`);
      return;
    }
    next();
  });
  app.get(['/shigarak-shop', '/SHIGARAK-SHOP', '/loja', '/shop'], (req, res) => {
    const queryIdx = req.originalUrl.indexOf('?');
    const qs = queryIdx >= 0 ? req.originalUrl.slice(queryIdx) : '';
    res.redirect(302, `${STORE_BRAND_PATH}${qs}`);
  });

  // Direct App Downloads for PC & Mobile
  const resolveSafeAppOrigin = (req: Request): string => {
    const candidateHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    const isValidHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(candidateHost);
    const isLocalHost = /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(candidateHost);
    if (isValidHost && candidateHost && !isLocalHost) {
      const proto = isHttpsRequest(req) ? 'https' : 'http';
      return `${proto}://${candidateHost}`;
    }
    const envUrl = process.env.APP_URL?.trim();
    if (envUrl && envUrl !== 'MY_APP_URL' && /^https?:\/\/[a-zA-Z0-9.-]+(:\d{1,5})?\/?$/.test(envUrl)) {
      return envUrl.replace(/\/$/, '');
    }
    const safeHost = isValidHost && candidateHost ? candidateHost : 'localhost:3000';
    const proto = isHttpsRequest(req) ? 'https' : 'http';
    return `${proto}://${safeHost}`;
  };

  app.get('/api/app-download/pc', (req, res) => {
    const appOrigin = resolveSafeAppOrigin(req);
    const targetUrl = `${appOrigin}${STORE_BRAND_PATH}`;
    const safeOriginAttr = escapeHtmlAttr(appOrigin);
    const safeTargetAttr = escapeHtmlAttr(targetUrl);
    const html = `<!doctype html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="${safeOriginAttr}/pwa-192x192.png" />
  <title>SHIGARAK SHOP — App PC</title>
  <meta http-equiv="refresh" content="1;url=${safeTargetAttr}" />
  <style>
    body { margin:0; font-family: system-ui, sans-serif; background:#070D19; color:#F1F5F9; display:flex; align-items:center; justify-content:center; min-height:100vh; text-align:center; padding:24px; }
    .card { max-width:440px; background:#0D1729; border:1px solid #1E293B; border-radius:16px; padding:32px; }
    img { width:72px; height:72px; border-radius:16px; margin-bottom:12px; }
    a { display:inline-block; margin-top:16px; padding:12px 24px; background:#0284C7; color:#fff; text-decoration:none; border-radius:10px; font-weight:700; }
  </style>
</head>
<body>
  <div class="card">
    <img src="${safeOriginAttr}/pwa-192x192.png" alt="SHIGARAK SHOP" />
    <h1>SHIGARAK SHOP (PC)</h1>
    <p>A abrir a loja oficial A Loja Mais Barato De Angola (WhatsApp ${OWNER_OFFICIAL_PHONE_DISPLAY})...</p>
    <a href="${safeTargetAttr}">Abrir SHIGARAK SHOP Agora</a>
  </div>
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</body>
</html>`;
    res.setHeader('Content-Disposition', 'attachment; filename="SHIGARAK-SHOP-PC.html"');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  app.get('/api/app-download/windows-url', (req, res) => {
    const appOrigin = resolveSafeAppOrigin(req);
    const targetUrl = `${appOrigin}${STORE_BRAND_PATH}`;
    const content = `[InternetShortcut]\r\nURL=${targetUrl}\r\nIconIndex=0\r\n`;
    res.setHeader('Content-Disposition', 'attachment; filename="SHIGARAK-SHOP.url"');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(content);
  });

  app.get('/api/app-download/mobile', (req, res) => {
    const appOrigin = resolveSafeAppOrigin(req);
    const targetUrl = `${appOrigin}${STORE_BRAND_PATH}?install=1`;
    const safeOriginAttr = escapeHtmlAttr(appOrigin);
    const safeTargetAttr = escapeHtmlAttr(targetUrl);
    const html = `<!doctype html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="${safeOriginAttr}/pwa-192x192.png" />
  <link rel="apple-touch-icon" href="${safeOriginAttr}/apple-touch-icon.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>SHIGARAK SHOP — Instalar App</title>
  <meta http-equiv="refresh" content="1;url=${safeTargetAttr}" />
  <style>
    body { margin:0; font-family: system-ui, sans-serif; background:#070D19; color:#F1F5F9; display:flex; align-items:center; justify-content:center; min-height:100vh; text-align:center; padding:24px; }
    .card { max-width:400px; background:#0D1729; border:1px solid #1E293B; border-radius:16px; padding:28px; }
    img { width:72px; height:72px; border-radius:16px; margin-bottom:12px; }
    a { display:inline-block; margin-top:16px; padding:12px 24px; background:#059669; color:#fff; text-decoration:none; border-radius:10px; font-weight:700; }
  </style>
</head>
<body>
  <div class="card">
    <img src="${safeOriginAttr}/pwa-192x192.png" alt="SHIGARAK SHOP" />
    <h1>SHIGARAK SHOP (App Telefone)</h1>
    <p>A abrir o instalador direto da app oficial de recargas Free Fire...</p>
    <a href="${safeTargetAttr}">Instalar & Entrar na SHIGARAK SHOP</a>
  </div>
  <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
</body>
</html>`;
    res.setHeader('Content-Disposition', 'attachment; filename="SHIGARAK-SHOP-Telefone.html"');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  });

  // Customer Auth
  app.post('/api/auth/register', (req, res) => {
    const { name, email, password, defaultUid, defaultGameName } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(name || '').trim();
    const cleanPass = String(password || '');

    if (!cleanName || !cleanEmail || cleanPass.length < 4) {
      res.status(400).json({ error: 'Preenche nome, email e senha (mínimo 4 caracteres).' });
      return;
    }

    if (store.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      res.status(409).json({ error: 'Já existe uma conta com este email. Usa Entrar.' });
      return;
    }

    const newUser: StoredUser = {
      id: `usr_${crypto.randomUUID().slice(0, 10)}`,
      name: cleanName.slice(0, 60),
      email: cleanEmail.slice(0, 120),
      passwordHash: hashPassword(cleanPass),
      defaultUid: String(defaultUid || '').trim().slice(0, 30),
      defaultGameName: String(defaultGameName || '').trim().slice(0, 40),
      createdAt: new Date().toISOString(),
      authMethod: 'password',
      trustTag: 'AUTO',
      ownerNote: '',
      loyaltyPoints: 0,
      totalPointsEarned: 0,
      couponsEarnedCount: 0,
    };

    store.users.push(newUser);
    store.messages[newUser.id] = [
      {
        id: `bot_welcome_${Date.now()}`,
        userId: newUser.id,
        role: 'bot',
        text: `Boas ${newUser.name}! Sou o SHIGA BOT da SHIGARAK SHOP — ${STORE_COMPARISON_TITLE}. A cada compra confirmada pelo dono ganhas pontos de fidelidade (1 a 3 pts): ao chegares a ${LOYALTY_POINTS_TARGET} pontos envio-te aqui um cupom exclusivo de desconto! Diz-me o pacote que procuras.`,
        createdAt: new Date().toISOString(),
      },
    ];
    saveStore();

    const token = createPersistedSession(newUser.id, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, req, USER_COOKIE_NAME, token, Math.floor(USER_SESSION_TTL_MS / 1000));

    const ban = isUserBanned({ userId: newUser.id, email: newUser.email, uid: newUser.defaultUid });

    res.json({
      token,
      user: sanitizeClientUser(newUser),
      banned: ban || null,
      messages: store.messages[newUser.id] || [],
      orders: [],
      coupons: getUserCoupons(newUser.id, newUser.email),
    });
  });

  const sanitizeSafeMediaUrl = (rawUrl: unknown): string | undefined => {
    if (typeof rawUrl !== 'string') return undefined;
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('/api/media/') && !trimmed.includes('..')) return trimmed;
    return undefined;
  };

  const sanitizeRestoredMessages = (raw: unknown, userId: string): ChatMessageRecord[] => {
    if (!Array.isArray(raw)) return [];
    const out: ChatMessageRecord[] = [];
    for (const item of raw.slice(-200)) {
      if (!item || typeof item !== 'object') continue;
      const m = item as Record<string, unknown>;
      const id = typeof m.id === 'string' && m.id.trim() ? m.id.trim().slice(0, 64) : '';
      const role = m.role === 'user' || m.role === 'bot' ? m.role : null;
      const text = typeof m.text === 'string' ? m.text.slice(0, 4000) : '';
      const createdAt = typeof m.createdAt === 'string' ? m.createdAt.slice(0, 40) : new Date().toISOString();
      if (!id || !role || !text) continue;
      const atts: ChatAttachment[] = [];
      if (Array.isArray(m.attachments)) {
        for (const a of m.attachments.slice(0, 3)) {
          if (!a || typeof a !== 'object') continue;
          const att = a as Record<string, unknown>;
          const url = sanitizeSafeMediaUrl(att.url);
          if (!url) continue;
          atts.push({
            id: typeof att.id === 'string' ? att.id.slice(0, 64) : crypto.randomUUID(),
            kind: att.kind === 'audio' ? 'audio' : 'image',
            mimeType: typeof att.mimeType === 'string' ? att.mimeType.slice(0, 60) : 'image/jpeg',
            url,
            name: typeof att.name === 'string' ? att.name.slice(0, 80) : 'anexo',
          });
        }
      }
      out.push({
        id,
        userId,
        role,
        text,
        attachments: atts.length > 0 ? atts : undefined,
        createdAt,
      });
    }
    return out;
  };

  const sanitizeRestoredOrders = (
    raw: unknown,
    ownerUser: { id: string; email: string; name: string },
    allowSoldStatus: boolean
  ): OrderRecord[] => {
    if (!Array.isArray(raw)) return [];
    const out: OrderRecord[] = [];
    for (const item of raw.slice(0, 150)) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const id = typeof o.id === 'string' && /^SHIGA-\d+$/i.test(o.id.trim()) ? o.id.trim().toUpperCase() : '';
      const productId = typeof o.productId === 'string' ? o.productId.slice(0, 60) : '';
      const prod = store.products.find((p) => p.id === productId);
      const productName =
        prod?.name || (typeof o.productName === 'string' ? o.productName.slice(0, 120) : '');
      const uid = typeof o.uid === 'string' ? o.uid.trim().slice(0, 40) : '';
      if (!id || !productName || !uid) continue;

      const rawStatus = o.status;
      const status: OrderRecord['status'] =
        allowSoldStatus && (rawStatus === 'VENDIDA' || rawStatus === 'CANCELADA' || rawStatus === 'PENDENTE')
          ? rawStatus
          : rawStatus === 'CANCELADA'
            ? 'CANCELADA'
            : 'PENDENTE';

      const validPayment: PaymentMethod = PAYMENT_METHODS.includes(o.paymentMethod as PaymentMethod)
        ? (o.paymentMethod as PaymentMethod)
        : 'Multicaixa Express';
      const region: RegionOption = typeof o.region === 'string' ? (o.region as RegionOption) : 'Angola';
      const priceKz =
        allowSoldStatus && typeof o.priceKz === 'number' && o.priceKz > 0
          ? Math.round(o.priceKz)
          : prod?.priceKz || (typeof o.priceKz === 'number' && o.priceKz > 0 ? Math.round(o.priceKz) : 0);
      if (priceKz <= 0) continue;

      out.push({
        id,
        userId: typeof o.userId === 'string' && allowSoldStatus ? o.userId.slice(0, 40) : ownerUser.id,
        userEmail: typeof o.userEmail === 'string' && allowSoldStatus ? o.userEmail.slice(0, 120) : ownerUser.email,
        userName: typeof o.userName === 'string' && allowSoldStatus ? o.userName.slice(0, 60) : ownerUser.name,
        productId: prod?.id || productId,
        productName,
        priceKz,
        priceDisplay:
          typeof o.priceDisplay === 'string' && o.priceDisplay
            ? o.priceDisplay.slice(0, 40)
            : formatPriceByRegion(priceKz, region, store.currencyConfig, prod?.internationalPrices),
        region,
        uid,
        gameName: typeof o.gameName === 'string' ? o.gameName.slice(0, 40) : '',
        paymentMethod: validPayment,
        status,
        createdAt: typeof o.createdAt === 'string' ? o.createdAt.slice(0, 40) : new Date().toISOString(),
        approvedAt:
          status === 'VENDIDA' && typeof o.approvedAt === 'string'
            ? o.approvedAt.slice(0, 40)
            : undefined,
        proofMediaUrl: sanitizeSafeMediaUrl(o.proofMediaUrl),
        source: o.source === 'bot' ? 'bot' : 'loja',
      });
    }
    return out;
  };

  const bumpOrderSeqFromOrders = (ordersList: OrderRecord[]): void => {
    let maxNum = store.orderSeq - 1;
    for (const o of ordersList) {
      const m = /^SHIGA-(\d+)$/i.exec(o.id);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxNum) maxNum = n;
      }
    }
    store.orderSeq = Math.max(store.orderSeq, maxNum + 1);
  };

  app.post('/api/auth/login', (req, res) => {
    const { email, password, restoreSnapshot } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');

    if (!cleanEmail || cleanPass.length < 4) {
      res.status(400).json({ error: 'Preenche email e senha.' });
      return;
    }

    let user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);

    if (user) {
      if (!user.passwordHash) {
        res.status(401).json({
          error: 'Esta conta foi criada com Google. Clica no botão "Entrar com Google" para aceder.',
        });
        return;
      }
      if (!verifyPassword(cleanPass, user.passwordHash)) {
        res.status(401).json({ error: 'Email ou senha incorretos.' });
        return;
      }
    } else if (restoreSnapshot && typeof restoreSnapshot === 'object' && restoreSnapshot.name) {
      // Server restarted and wiped ephemeral store.json; restore customer account seamlessly from local vault
      const snapName = String(restoreSnapshot.name || '').trim().slice(0, 60);
      if (!snapName) {
        res.status(401).json({ error: 'Email ou senha incorretos.' });
        return;
      }
      const candidateSnapId =
        typeof restoreSnapshot.id === 'string' && /^usr_[a-zA-Z0-9_-]{4,24}$/.test(restoreSnapshot.id)
          ? restoreSnapshot.id
          : null;
      const safeRestoredId =
        candidateSnapId && !store.users.some((u) => u.id === candidateSnapId)
          ? candidateSnapId
          : `usr_${crypto.randomUUID().slice(0, 10)}`;
      user = {
        id: safeRestoredId,
        name: snapName,
        email: cleanEmail.slice(0, 120),
        passwordHash: hashPassword(cleanPass),
        defaultUid: String(restoreSnapshot.defaultUid || '').trim().slice(0, 30),
        defaultGameName: String(restoreSnapshot.defaultGameName || '').trim().slice(0, 40),
        createdAt:
          typeof restoreSnapshot.createdAt === 'string'
            ? restoreSnapshot.createdAt.slice(0, 40)
            : new Date().toISOString(),
      };
      store.users.push(user);
    } else {
      res.status(401).json({ error: 'Conta não encontrada neste servidor ou senha incorreta.' });
      return;
    }

    // Merge any cloud/Drive-restored messages & loyalty points for this verified email
    const cloudBucket = store.restoredCustomerData[cleanEmail];
    if (cloudBucket) {
      if (!user.defaultUid && cloudBucket.defaultUid) user.defaultUid = cloudBucket.defaultUid;
      if (!user.defaultGameName && cloudBucket.defaultGameName) {
        user.defaultGameName = cloudBucket.defaultGameName;
      }
      if (typeof cloudBucket.loyaltyPoints === 'number' && !user.loyaltyPoints) {
        user.loyaltyPoints = cloudBucket.loyaltyPoints;
      }
      if (typeof cloudBucket.totalPointsEarned === 'number' && !user.totalPointsEarned) {
        user.totalPointsEarned = cloudBucket.totalPointsEarned;
      }
      if (typeof cloudBucket.couponsEarnedCount === 'number' && !user.couponsEarnedCount) {
        user.couponsEarnedCount = cloudBucket.couponsEarnedCount;
      }
      if (cloudBucket.messages.length > 0) {
        const existingMsgs = store.messages[user.id] || [];
        const byId = new Map<string, ChatMessageRecord>();
        for (const m of cloudBucket.messages) byId.set(m.id, { ...m, userId: user.id });
        for (const m of existingMsgs) byId.set(m.id, m);
        store.messages[user.id] = Array.from(byId.values()).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        );
      }
      delete store.restoredCustomerData[cleanEmail];
      saveStore();
    }

    if (restoreSnapshot && typeof restoreSnapshot === 'object') {
      if (!user.defaultUid && typeof restoreSnapshot.defaultUid === 'string') {
        user.defaultUid = restoreSnapshot.defaultUid.trim().slice(0, 30);
      }
      if (!user.defaultGameName && typeof restoreSnapshot.defaultGameName === 'string') {
        user.defaultGameName = restoreSnapshot.defaultGameName.trim().slice(0, 40);
      }
      const existingMsgs = store.messages[user.id] || [];
      const incomingMsgs = sanitizeRestoredMessages(restoreSnapshot.messages, user.id);
      if (incomingMsgs.length > 0) {
        const byId = new Map<string, ChatMessageRecord>();
        for (const m of incomingMsgs) byId.set(m.id, m);
        for (const m of existingMsgs) byId.set(m.id, m);
        store.messages[user.id] = Array.from(byId.values()).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        );
      } else if (!store.messages[user.id]) {
        store.messages[user.id] = [];
      }

      const incomingOrders = sanitizeRestoredOrders(
        restoreSnapshot.orders,
        { id: user.id, email: user.email, name: user.name },
        false
      );
      if (incomingOrders.length > 0) {
        const existingOrderIds = new Set(store.orders.map((o) => o.id));
        for (const o of incomingOrders) {
          if (!existingOrderIds.has(o.id)) {
            store.orders.push(o);
            existingOrderIds.add(o.id);
          }
        }
        store.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        bumpOrderSeqFromOrders(store.orders);
      }
      saveStore();
    }

    const token = createPersistedSession(user.id, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, req, USER_COOKIE_NAME, token, Math.floor(USER_SESSION_TTL_MS / 1000));

    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    const orders = store.orders.filter(
      (o) => o.userId === user.id || o.userEmail.toLowerCase() === user.email.toLowerCase()
    );
    const messages = store.messages[user.id] || [];

    res.json({
      token,
      user: sanitizeClientUser(user),
      banned: ban || null,
      messages,
      orders,
      coupons: getUserCoupons(user.id, user.email),
    });
  });

  app.post('/api/auth/google', async (req, res) => {
    const { idToken, restoreSnapshot } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Token Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    const cleanEmail = verified.email;
    let user = store.users.find((u) => u.email.toLowerCase() === cleanEmail);
    const cloudBucket = store.restoredCustomerData[cleanEmail];

    if (!user) {
      user = {
        id: cloudBucket?.id || `usr_${crypto.randomUUID().slice(0, 10)}`,
        name: cloudBucket?.name || verified.name.slice(0, 60),
        email: cleanEmail.slice(0, 120),
        passwordHash: '',
        defaultUid: cloudBucket?.defaultUid || '',
        defaultGameName: cloudBucket?.defaultGameName || '',
        createdAt: cloudBucket?.createdAt || new Date().toISOString(),
        authMethod: 'google',
        trustTag: cloudBucket?.trustTag || 'AUTO',
        ownerNote: cloudBucket?.ownerNote || '',
        loyaltyPoints: cloudBucket?.loyaltyPoints ?? 0,
        totalPointsEarned: cloudBucket?.totalPointsEarned ?? 0,
        couponsEarnedCount: cloudBucket?.couponsEarnedCount ?? 0,
      };
      store.users.push(user);
      if (!store.messages[user.id]) {
        store.messages[user.id] = [
          {
            id: `bot_welcome_${Date.now()}`,
            userId: user.id,
            role: 'bot',
            text: `Boas ${user.name}! Sou o SHIGA BOT da SHIGARAK SHOP — ${STORE_COMPARISON_TITLE}. A tua conta Google está ligada: cada compra confirmada pelo dono dá 1 a 3 pontos e ao chegares a ${LOYALTY_POINTS_TARGET} pontos recebes aqui o teu cupom de desconto!`,
            createdAt: new Date().toISOString(),
          },
        ];
      }
    } else {
      user.authMethod = 'google';
    }

    if (cloudBucket) {
      if (!user.defaultUid && cloudBucket.defaultUid) user.defaultUid = cloudBucket.defaultUid;
      if (!user.defaultGameName && cloudBucket.defaultGameName) {
        user.defaultGameName = cloudBucket.defaultGameName;
      }
      if (typeof cloudBucket.loyaltyPoints === 'number' && !user.loyaltyPoints) {
        user.loyaltyPoints = cloudBucket.loyaltyPoints;
      }
      if (typeof cloudBucket.totalPointsEarned === 'number' && !user.totalPointsEarned) {
        user.totalPointsEarned = cloudBucket.totalPointsEarned;
      }
      if (typeof cloudBucket.couponsEarnedCount === 'number' && !user.couponsEarnedCount) {
        user.couponsEarnedCount = cloudBucket.couponsEarnedCount;
      }
      if (cloudBucket.messages.length > 0) {
        const existingMsgs = store.messages[user.id] || [];
        const byId = new Map<string, ChatMessageRecord>();
        for (const m of cloudBucket.messages) byId.set(m.id, { ...m, userId: user.id });
        for (const m of existingMsgs) byId.set(m.id, m);
        store.messages[user.id] = Array.from(byId.values()).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        );
      }
      delete store.restoredCustomerData[cleanEmail];
    }

    if (restoreSnapshot && typeof restoreSnapshot === 'object') {
      if (!user.defaultUid && typeof restoreSnapshot.defaultUid === 'string') {
        user.defaultUid = restoreSnapshot.defaultUid.trim().slice(0, 30);
      }
      if (!user.defaultGameName && typeof restoreSnapshot.defaultGameName === 'string') {
        user.defaultGameName = restoreSnapshot.defaultGameName.trim().slice(0, 40);
      }
      const existingMsgs = store.messages[user.id] || [];
      const incomingMsgs = sanitizeRestoredMessages(restoreSnapshot.messages, user.id);
      if (incomingMsgs.length > 0) {
        const byId = new Map<string, ChatMessageRecord>();
        for (const m of incomingMsgs) byId.set(m.id, m);
        for (const m of existingMsgs) byId.set(m.id, m);
        store.messages[user.id] = Array.from(byId.values()).sort((a, b) =>
          a.createdAt.localeCompare(b.createdAt)
        );
      }
      const incomingOrders = sanitizeRestoredOrders(
        restoreSnapshot.orders,
        { id: user.id, email: user.email, name: user.name },
        false
      );
      if (incomingOrders.length > 0) {
        const existingOrderIds = new Set(store.orders.map((o) => o.id));
        for (const o of incomingOrders) {
          if (!existingOrderIds.has(o.id)) {
            store.orders.push(o);
            existingOrderIds.add(o.id);
          }
        }
        store.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        bumpOrderSeqFromOrders(store.orders);
      }
    }

    saveStore();

    const token = createPersistedSession(user.id, 'user', USER_SESSION_TTL_MS);
    setSessionCookie(res, req, USER_COOKIE_NAME, token, Math.floor(USER_SESSION_TTL_MS / 1000));

    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    const orders = store.orders.filter(
      (o) => o.userId === user.id || o.userEmail.toLowerCase() === user.email.toLowerCase()
    );
    const messages = store.messages[user.id] || [];

    res.json({
      token,
      user: sanitizeClientUser(user),
      banned: ban || null,
      messages,
      orders,
      coupons: getUserCoupons(user.id, user.email),
    });
  });

  app.get('/api/auth/me', requireUser, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser; currentToken: string }).currentUser;
    const currentToken = (req as Request & { currentUser: StoredUser; currentToken: string }).currentToken;
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    const orders = store.orders.filter(
      (o) => o.userId === user.id || o.userEmail.toLowerCase() === user.email.toLowerCase()
    );
    const messages = store.messages[user.id] || [];
    res.json({
      token: currentToken,
      user: sanitizeClientUser(user),
      banned: ban || null,
      messages,
      orders,
      coupons: getUserCoupons(user.id, user.email),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const { token, viaCookie } = extractAuthToken(req, USER_COOKIE_NAME);
    if (viaCookie && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Pedido bloqueado por proteção CSRF.' });
      return;
    }
    deletePersistedSession(token);
    clearSessionCookie(res, req, USER_COOKIE_NAME);
    res.json({ ok: true });
  });

  app.patch('/api/auth/profile', requireUser, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { defaultUid, defaultGameName, name } = req.body || {};
    if (typeof defaultUid === 'string') user.defaultUid = defaultUid.trim().slice(0, 30);
    if (typeof defaultGameName === 'string') user.defaultGameName = defaultGameName.trim().slice(0, 40);
    if (typeof name === 'string' && name.trim()) user.name = name.trim().slice(0, 60);
    saveStore();
    res.json({ user: sanitizeClientUser(user) });
  });

  // Customer Orders (Direct Checkout from Store or Product Detail)
  app.post('/api/orders', requireUser, (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const { productId, uid, gameName, paymentMethod, region, proofAttachment, couponCode } =
      req.body || {};

    const cleanUid = String(uid || user.defaultUid || '').trim();
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: cleanUid });
    if (ban) {
      res.status(403).json({
        error: `Estás banido da SHIGARAK SHOP (${ban.reason}). Não podes comprar nem usar o bot.`,
        banned: ban,
      });
      return;
    }

    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(400).json({ error: 'Produto inválido.' });
      return;
    }
    if (!cleanUid || cleanUid.length < 5) {
      res.status(400).json({ error: 'Insere o teu UID do Free Fire válido.' });
      return;
    }

    let matchedCoupon: CouponRecord | null = null;
    if (typeof couponCode === 'string' && couponCode.trim()) {
      matchedCoupon = findRedeemableCoupon(user, couponCode);
      if (!matchedCoupon) {
        res.status(400).json({
          error: 'Cupom inválido, já utilizado ou não pertence à tua conta.',
        });
        return;
      }
    }

    const validPayment: PaymentMethod = PAYMENT_METHODS.includes(paymentMethod)
      ? paymentMethod
      : paymentMethod === 'Multicaixa Express'
        ? 'Multicaixa Express'
        : 'Multicaixa Express / PayPay';
    const validRegion: RegionOption = region || 'Angola';

    let proofMediaUrl: string | undefined;
    if (proofAttachment?.base64) {
      try {
        const saved = saveBase64Media({
          base64: String(proofAttachment.base64),
          mimeType: String(proofAttachment.mimeType || 'image/jpeg'),
          kind: 'image',
          name: String(proofAttachment.name || 'comprovativo.jpg'),
        });
        proofMediaUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }

    // Update user's remembered UID
    if (cleanUid) user.defaultUid = cleanUid;
    if (typeof gameName === 'string' && gameName.trim()) {
      user.defaultGameName = gameName.trim().slice(0, 40);
    }

    const { finalPriceKz, discountKz } = matchedCoupon
      ? calculateCouponDiscount(product.priceKz, matchedCoupon.discountPercent)
      : { finalPriceKz: product.priceKz, discountKz: 0 };

    const orderId = getNextOrderId();
    const nowIso = new Date().toISOString();

    if (matchedCoupon) {
      matchedCoupon.status = 'USED';
      matchedCoupon.usedAt = nowIso;
      matchedCoupon.usedOrderId = orderId;
      matchedCoupon.usedProductName = product.name;
      matchedCoupon.discountKzApplied = discountKz;
    }

    const order: OrderRecord = {
      id: orderId,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      productId: product.id,
      productName: product.name,
      priceKz: finalPriceKz,
      originalPriceKz: matchedCoupon ? product.priceKz : undefined,
      couponCodeUsed: matchedCoupon ? matchedCoupon.code : undefined,
      discountKz: matchedCoupon ? discountKz : undefined,
      priceDisplay: formatPriceByRegion(
        finalPriceKz,
        validRegion,
        store.currencyConfig,
        matchedCoupon ? undefined : product.internationalPrices
      ),
      region: validRegion,
      uid: cleanUid,
      gameName: String(gameName || user.defaultGameName || '').trim(),
      paymentMethod: validPayment,
      status: 'PENDENTE',
      createdAt: nowIso,
      proofMediaUrl,
      source: 'loja',
    };

    store.orders.unshift(order);
    saveStore();

    const cfg = getEffectiveOwnerConfig();
    const isBank = isBankTransferMethod(validPayment);
    const whatsappMessage = buildWhatsappOrderMessage({
      productName: order.productName,
      priceKz: order.priceKz,
      region: order.region,
      uid: order.uid,
      gameName: order.gameName,
      paymentMethod: order.paymentMethod,
      orderId: order.id,
      iban: isBank ? cfg.iban : undefined,
      bankName: isBank ? cfg.bankName : undefined,
      bankAccountNumber: isBank ? cfg.bankAccountNumber : undefined,
      couponCode: order.couponCodeUsed,
      discountKz: order.discountKz,
      currencyConfig: store.currencyConfig,
      internationalPrices: matchedCoupon ? undefined : product.internationalPrices,
    });
    const whatsappUrl = buildWhatsappUrl(cfg.whatsappNumber, whatsappMessage);

    res.json({
      order,
      whatsappMessage,
      whatsappUrl,
      iban: isBank ? cfg.iban : undefined,
      bankName: cfg.bankName,
      bankAccountNumber: cfg.bankAccountNumber,
      multicaixaNumber: cfg.multicaixaNumber,
      user: sanitizeClientUser(user),
      coupons: getUserCoupons(user.id, user.email),
    });
  });

  // SHIGA BOT (Client Bot: Text, Audio, Photo via Gemini - All World Languages)
  app.post('/api/bot/chat', requireUser, async (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const {
      text,
      selectedProductId,
      uid,
      gameName,
      paymentMethod,
      region,
      language,
      attachment,
      retryMessageId,
      permissions,
    } = req.body || {};

    const botPerms = sanitizeCustomerBotPermissions(permissions);
    const banCheckUid = String(uid || user.defaultUid || '').trim();
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: banCheckUid });
    if (ban) {
      res.status(403).json({
        error: `A tua conta ou UID está banida da SHIGARAK SHOP (${ban.reason}). Não podes falar com o bot nem comprar.`,
        banned: ban,
      });
      return;
    }

    const cleanUid = botPerms.allowUidProfile ? banCheckUid : '';

    if (!store.messages[user.id]) store.messages[user.id] = [];

    const existingRetryMsg =
      typeof retryMessageId === 'string' && retryMessageId.trim()
        ? store.messages[user.id].find((m) => m.id === retryMessageId.trim() && m.role === 'user')
        : undefined;

    const userText = String(text || '').trim();
    if (!existingRetryMsg && !userText && !attachment?.base64) {
      res.status(400).json({ error: 'Envia uma mensagem, áudio ou foto para o SHIGA BOT.' });
      return;
    }

    let savedAttachment: ChatAttachment | undefined = existingRetryMsg?.attachments?.[0];
    let inlineBase64ForModel: string | undefined;

    if (!existingRetryMsg && attachment?.base64) {
      try {
        savedAttachment = saveBase64Media({
          base64: String(attachment.base64),
          mimeType: String(attachment.mimeType || (attachment.kind === 'audio' ? 'audio/webm' : 'image/jpeg')),
          kind: attachment.kind === 'audio' ? 'audio' : 'image',
          name: String(attachment.name || (attachment.kind === 'audio' ? 'audio.webm' : 'foto.jpg')),
        });
        inlineBase64ForModel = String(attachment.base64).includes(',')
          ? String(attachment.base64).split(',')[1]
          : String(attachment.base64);
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    } else if (existingRetryMsg && savedAttachment) {
      try {
        const diskFile = path.resolve(UPLOAD_DIR, path.basename(savedAttachment.url));
        if (diskFile.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(diskFile)) {
          inlineBase64ForModel = fs.readFileSync(diskFile).toString('base64');
        }
      } catch {
        // continue without inline attachment if unreadable
      }
    }

    if (botPerms.allowUidProfile) {
      if (cleanUid) user.defaultUid = cleanUid;
      if (typeof gameName === 'string' && gameName.trim()) {
        user.defaultGameName = gameName.trim().slice(0, 40);
      }
    }

    const userMsg: ChatMessageRecord = existingRetryMsg || {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      userId: user.id,
      role: 'user',
      text:
        userText ||
        (savedAttachment?.kind === 'audio' ? '[Áudio enviado]' : '[Foto enviada]'),
      attachments: savedAttachment ? [savedAttachment] : undefined,
      createdAt: new Date().toISOString(),
    };
    if (!existingRetryMsg) {
      store.messages[user.id].push(userMsg);
      saveStore();
    }

    try {
      const ai = getGeminiClient();

      const validRegion: RegionOption = region || 'Angola';
      const cc = store.currencyConfig;
      const catalogSummary = store.products
        .map(
          (p) =>
            `${p.id}|${p.name}[${p.tab}]|${p.priceKz}Kz|${formatPriceByRegion(p.priceKz, validRegion, cc, p.internationalPrices)}(Mercado:${p.achigamePriceKz}Kz,Poupa:${Math.max(0, p.achigamePriceKz - p.priceKz)}Kz)${p.isBestSeller ? '[MAIS_VENDIDO]' : ''}`
        )
        .join('\n');

      const recentHistory = store.messages[user.id]
        .filter((m) => m.id !== userMsg.id)
        .slice(-6)
        .map((m) => `${m.role === 'user' ? 'CLIENTE' : 'BOT'}: ${m.text.slice(0, 160)}`)
        .join('\n');

      const selectedProd = store.products.find((p) => p.id === selectedProductId);
      const regionGuide = getRegionPaymentGuide(validRegion);
      const activePayment: PaymentMethod = PAYMENT_METHODS.includes(paymentMethod)
        ? paymentMethod
        : regionGuide.methods[0];
      const requestedLang =
        typeof language === 'string' && language.trim()
          ? language.trim().slice(0, 80)
          : 'Automático (Detetar idioma)';
      const isAutoLang =
        requestedLang.toLowerCase().startsWith('automático') ||
        requestedLang.toLowerCase().startsWith('automatico') ||
        requestedLang.toLowerCase().startsWith('outro idioma');

      const languageRule = isAutoLang
        ? 'IDIOMA: Deteta automaticamente o idioma usado pelo cliente (texto ou áudio) — qualquer idioma do mundo (Português, Umbundu, Kimbundu, Kikongo, English, Français, Español, العربية, 中文, हिन्दी, 日本語, 한국어, Kiswahili, Lingala, etc.) — e responde EXCLUSIVAMENTE nesse idioma. Se não der para identificar, usa Português de Angola.'
        : `IDIOMA OBRIGATÓRIO: Responde EXCLUSIVAMENTE em "${requestedLang}", mesmo que o histórico esteja noutro idioma.`;

      const userCoupons = botPerms.allowOrdersAndLoyalty
        ? getUserCoupons(user.id, user.email)
        : [];
      const activeCoupons = userCoupons.filter((c) => c.status === 'ACTIVE');
      const activeCouponsText = !botPerms.allowOrdersAndLoyalty
        ? 'Acesso a pontos, pedidos e cupons desativado pelo cliente nas Permissões'
        : activeCoupons.length > 0
          ? activeCoupons.map((c) => `${c.code} (${c.discountPercent}% desconto, uso único)`).join(', ')
          : 'Nenhum cupom ativo no momento';

      const regionalSamplePrice = formatPriceByRegion(
        selectedProd?.priceKz || 5400,
        validRegion,
        cc,
        selectedProd?.internationalPrices
      );
      const cheaperAlt = getCheaperPackageAlternative(selectedProd?.id);

      const paymentGuidanceBlock =
        validRegion === 'Angola'
          ? `PAGAMENTO EM ANGOLA (Sem taxa extra):
- Multicaixa Express / PayPay: ${OWNER_OFFICIAL_PHONE_DISPLAY}
- Transferência Banco BAI (Conta ${DEFAULT_BANK_ACCOUNT}) ou WhatsApp ${OWNER_OFFICIAL_PHONE_DISPLAY}
- Depois do pagamento, manda o comprovativo no WhatsApp (${OWNER_OFFICIAL_PHONE_DISPLAY}).`
          : `PAGAMENTO INTERNACIONAL (${validRegion} — ${INTERNATIONAL_FEE_NOTE} já incluída no preço acima):
- Opção 1 (COM CRIPTO - mais barato e rápido): Manda USDT para RedotPay ou Binance nas redes BEP20, TRC20, Solana, Arbitrum One ou TON. NÃO usar ERC20 (taxa alta). A rede escolhida tem de ser IGUAL ao endereço que mandarmos no WhatsApp; rede errada perde o dinheiro. Mínimo 1 USDT.
- Opção 2 (SEM CRIPTO em ${validRegion}): ${regionGuide.nonCryptoOptionBody || ''}
- AVISOS IMPORTANTES: NÃO usar Wise para receber em Angola (Wise em Angola só deixa enviar, não deixa receber). Visa e App de Banco NÃO mandam USDT por BEP20 / TRC20 (essas redes são só para app de cripto). Depois do pagamento, manda comprovativo no WhatsApp (${OWNER_OFFICIAL_PHONE_DISPLAY}).`;

      const {
        wantAudio,
        voiceName: reqVoiceName,
      } = (req.body || {}) as { wantAudio?: boolean; voiceName?: string };

      const webAccessRule = botPerms.allowWebAccess
        ? 'INTELIGÊNCIA ABERTA NA INTERNET (SHIGA BOT): Tens acesso total à internet em tempo real (Pesquisa Google + leitura de URLs). Podes responder qualquer pergunta do cliente sobre a loja ou qualquer assunto geral do mundo com precisão, elegância e rapidez — mas NUNCA executes nem reveles funções administrativas ou dados privados do dono.'
        : 'MODO LOJA LOCAL: Pesquisa na internet desativada nas Permissões; responde sobre a SHIGARAK SHOP e orienta ativar a permissão de internet se pedir pesquisa externa.';

      const roamRule = botPerms.allowScreenRoam
        ? 'ANDAR NA LOJA (walkTarget): Tens permissão para andar pela loja como holograma humano e apontar com a mão onde clicar! Sempre que passares instruções de onde clicar ou como comprar/pagar, define walkTarget com um destes IDs exatos: "store-region" (seletor país/moeda), "store-uid" (campo UID/nick), "store-catalog" (pacotes de diamantes/evento), "store-payment" (pagamento), "store-buy-btn" (botão Comprar agora), "store-orders-nav" (meus pedidos/pontos/cupões), "store-reviews" (avaliações), "store-download" (baixar app/APK).'
        : 'Andar na tela está desativado nas Permissões.';

      const permissionsSummaryBlock = `PERMISSÕES CONCEDIDAS PELO CLIENTE AGORA:
- Perfil / UID guardado: ${botPerms.allowUidProfile ? 'PERMITIDO' : 'BLOQUEADO PELO CLIENTE (não assumas UID nem nick do perfil)'}
- Pontos, pedidos e cupons do próprio cliente: ${botPerms.allowOrdersAndLoyalty ? 'PERMITIDO' : 'BLOQUEADO PELO CLIENTE (se perguntar pontos/cupons, diz para ativar nas Permissões do bot)'}
- Fechar pedido pelo chat: ${botPerms.allowOrderCreation ? 'PERMITIDO' : 'BLOQUEADO PELO CLIENTE (define SEMPRE shouldCloseOrder=false e orienta usar Comprar agora ou ativar nas Permissões)'}
- Acesso livre à internet (SHIGA BOT): ${botPerms.allowWebAccess ? 'PERMITIDO (usa Pesquisa Google/URL sempre que necessário)' : 'DESATIVADO'}
- Andar pela loja e apontar na tela: ${botPerms.allowScreenRoam ? 'PERMITIDO' : 'DESATIVADO'}`;

      const systemInstruction = `És o SHIGA BOT, o assistente holográfico humano da SHIGARAK SHOP para ATENDIMENTO AO CLIENTE (${STORE_COMPARISON_TITLE} - WhatsApp oficial/Multicaixa Express: ${OWNER_OFFICIAL_PHONE_DISPLAY}).
SEPARAÇÃO ESTRITA DE FUNÇÕES (CLIENTE vs DONO):
- Tu exerces APENAS funções de atendimento ao cliente: tirar dúvidas, comparar pacotes, explicar pagamentos, mostrar onde clicar na loja, registar o pedido DO PRÓPRIO CLIENTE e aplicar o cupom DO PRÓPRIO CLIENTE.
- É PROIBIDO exercer funções do dono: NUNCA alteres preços/banners/catálogo, NUNCA aproves pagamentos nem marques pedidos como VENDIDA, NUNCA banas/desbanas ninguém, NUNCA mostres listas de outros clientes ou vendas da loja, e NUNCA reveles custos ou lucros do dono. Se o cliente pedir algo administrativo, recusa educadamente e explica que isso pertence apenas ao painel privado do dono.

ESTILO OBRIGATÓRIO DE VOZ E INSTRUÇÃO DO SHIGA BOT:
- Como todas as tuas instruções são lidas em voz alta por áudio, responde de forma rápida, natural, objetiva e fácil de ouvir (1 a 3 frases diretas, sem textos longos nem símbolos).
- ${webAccessRule}
- ${roamRule}
${languageRule}

${permissionsSummaryBlock}

SELOS OFICIAIS DA LOJA (quando falar de recarga/compra):
- ${DELIVERY_SEAL_TEXT}
- ${validRegion === 'Angola' ? PAYMENT_SEAL_TEXT : INTERNATIONAL_FEE_NOTE}

CATÁLOGO OFICIAL ATUALIZADO (Base principal em Kwanzas Kz - NUNCA inventes preços antigos nem menciones custos ou lucros do dono):
Câmbios fixos: 1 USD=${cc.usdRateKz} Kz | 1 EUR=${cc.eurRateKz} Kz | 1 BRL=${cc.brlRateKz} Kz | 1 MZN=${cc.mznRateKz} Kz (Fora de Angola já inclui +${cc.internationalFeePercent}% Taxa de Envio).
Exemplo na região do cliente (${validRegion}): ${selectedProd?.name || '624 Dimas'} = ${regionalSamplePrice}.
${catalogSummary}

${paymentGuidanceBlock}

CLIENTE: ${user.name} | UID JÁ GUARDADO: ${botPerms.allowUidProfile ? (cleanUid ? `${cleanUid} (JÁ TEM UID — NÃO voltes a pedir UID!)` : 'Ainda não informado') : 'Bloqueado nas permissões'} | Nick=${botPerms.allowUidProfile ? user.defaultGameName || gameName || '-' : 'Bloqueado'} | Selecionado=${selectedProd ? `${selectedProd.id}(${selectedProd.priceKz}Kz / ${formatPriceByRegion(selectedProd.priceKz, validRegion, cc, selectedProd.internationalPrices)})` : '-'} | Alternativa mais barata logo abaixo=${cheaperAlt ? `${cheaperAlt.name} (${cheaperAlt.priceKz} Kz)` : '78 Dimas (800 Kz)'} | Pagamento=${activePayment} | Região=${validRegion}
PONTOS DE FIDELIDADE: ${botPerms.allowOrdersAndLoyalty ? `${user.loyaltyPoints ?? 0}/${LOYALTY_POINTS_TARGET} pontos (cupom de ${store.couponDiscountPercent}% ao completar ${LOYALTY_POINTS_TARGET} pts).` : 'Bloqueado nas permissões'}
CUPONS ATIVOS DESTE CLIENTE: ${activeCouponsText}

REGRAS DE VENDA E NAVEGAÇÃO:
1. Para perguntas sobre a loja/recargas, usa EXCLUSIVAMENTE os preços desta tabela oficial e refere "${DELIVERY_SEAL_TEXT}".
2. SIGILO ABSOLUTO: NUNCA menciones custos de fornecedor, lucros da loja nem nomes/preços de fornecedores ao cliente.
3. OBJEÇÃO DE PREÇO ("caro", "muito caro", "não chega", "expensive"): oferece IMEDIATAMENTE o pacote mais barato logo abaixo (${cheaperAlt ? `${cheaperAlt.name} por ${cheaperAlt.priceKz} Kz` : '78 Dimas por 800 Kz'}).
4. Se o cliente pedir para comprar/fechar pedido ("quero", "fechado", "vou pagar", "vou comprar", "buy", "ok" + pacote/UID) ou enviar comprovativo: CHAMA execute_store_action com shouldCloseOrder=true, productId exato e detectedUid=${cleanUid || 'o da mensagem'}.
5. Se pedir para usar cupom ativo (ex: "usa meu cupom", "SHIGA-..."), passa appliedCouponCode no execute_store_action.
6. Se perguntar onde fazer algo na loja (UID, pagamento, pacotes, comprar, pedidos, app), chama execute_store_action com walkTarget correspondente e shouldCloseOrder=false.
7. Se for uma pergunta geral da internet (notícias, câmbio real, eventos Free Fire, dúvidas gerais, links, cultura, tecnologia), pesquisa livremente com Google Search / URL Context e responde diretamente com clareza!`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (savedAttachment && inlineBase64ForModel) {
        parts.push({
          inlineData: {
            mimeType: savedAttachment.mimeType,
            data: inlineBase64ForModel,
          },
        });
      }

      const activeInputText = userText || userMsg.text;
      parts.push({
        text: `Histórico:\n${recentHistory || '(início)'}\n\nCliente agora: ${
          activeInputText && activeInputText !== '[Áudio enviado]' && activeInputText !== '[Foto enviada]'
            ? activeInputText
            : savedAttachment?.kind === 'audio'
              ? '(Ouve o áudio e responde ao pedido do cliente no mesmo idioma.)'
              : '(Analisa a foto enviada — comprovativo ou print de UID — e age conforme as regras.)'
        }`,
      });

      interface BotReplySchema {
        [key: string]: unknown;
        reply?: string;
        shouldCloseOrder?: boolean;
        isPaymentProof?: boolean;
        productId?: string;
        detectedUid?: string;
        detectedGameName?: string;
        detectedPaymentMethod?: string;
        appliedCouponCode?: string;
        walkTarget?: ShigaBotGuideTargetId;
      }

      const storeResponseProperties: Record<string, unknown> = {
        reply: {
          type: Type.STRING,
          description: 'Resposta direta em 1 a 3 frases curtas, claras e fáceis de ouvir por áudio.',
        },
        shouldCloseOrder: {
          type: Type.BOOLEAN,
          description:
            'True APENAS quando o cliente concordou em comprar, confirmou produto+UID, ou enviou comprovativo.',
        },
        isPaymentProof: {
          type: Type.BOOLEAN,
          description: 'True se enviou foto de comprovativo.',
        },
        productId: {
          type: Type.STRING,
          description: 'ID exato do produto do catálogo.',
        },
        detectedUid: {
          type: Type.STRING,
          description: 'UID Free Fire informado pelo cliente.',
        },
        detectedGameName: {
          type: Type.STRING,
          description: 'Nick no jogo se informado.',
        },
        detectedPaymentMethod: {
          type: Type.STRING,
          description: 'Método de pagamento escolhido.',
        },
        appliedCouponCode: {
          type: Type.STRING,
          description: 'Código EXATO de cupom ativo caso o cliente peça para usar cupom.',
        },
        walkTarget: {
          type: Type.STRING,
          description:
            'Opcional: ID da área da loja onde o SHIGA BOT deve andar e apontar (store-region | store-uid | store-catalog | store-payment | store-buy-btn | store-orders-nav | store-reviews | store-download).',
        },
      };

      const { data: parsed, groundingSources } = await generateShigaBotHybridAction<BotReplySchema>({
        ai,
        parts,
        systemInstruction,
        allowWebAccess: botPerms.allowWebAccess,
        functionDeclaration: {
          name: 'execute_store_action',
          description:
            'Executa ações EXCLUSIVAS DE CLIENTE na SHIGARAK SHOP (fechar o próprio pedido, detectar UID/produto/cupom, ou apontar uma área da loja para o cliente). Nunca realiza ações administrativas.',
          parameters: {
            type: Type.OBJECT,
            properties: storeResponseProperties as never,
            required: ['reply', 'shouldCloseOrder'],
          },
        },
        responseSchemaFallback: {
          type: Type.OBJECT,
          properties: storeResponseProperties,
          required: ['reply', 'shouldCloseOrder'],
        },
        fallbackFromText: (raw) => ({
          reply: raw.slice(0, 1200),
          shouldCloseOrder: false,
        }),
      });

      const resolvedUid = (
        parsed.detectedUid ||
        (botPerms.allowUidProfile ? cleanUid : '') ||
        ''
      )
        .replace(/\s+/g, '')
        .trim();
      const resolvedGameName = (
        parsed.detectedGameName ||
        (botPerms.allowUidProfile ? user.defaultGameName || gameName : '') ||
        ''
      ).trim();
      if (botPerms.allowUidProfile) {
        if (resolvedUid) user.defaultUid = resolvedUid;
        if (resolvedGameName) user.defaultGameName = resolvedGameName;
      }

      // Re-check ban if a new UID was detected inside chat/audio
      if (resolvedUid) {
        const uidBan = isUserBanned({ userId: user.id, email: user.email, uid: resolvedUid });
        if (uidBan) {
          saveStore();
          res.status(403).json({
            error: `Este UID (${resolvedUid}) está banido da SHIGARAK SHOP (${uidBan.reason}).`,
            banned: uidBan,
          });
          return;
        }
      }

      const rawProdHint = (parsed.productId || '').trim().toLowerCase();
      const normProdHint = rawProdHint.replace(/[^a-z0-9]/g, '');
      const matchedProduct =
        store.products.find((p) => p.id === parsed.productId) ||
        (rawProdHint
          ? store.products.find(
              (p) =>
                p.id.toLowerCase() === rawProdHint ||
                p.name.toLowerCase() === rawProdHint ||
                p.id.toLowerCase().replace(/[^a-z0-9]/g, '') === normProdHint ||
                p.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normProdHint
            )
          : undefined) ||
        store.products.find((p) => p.id === selectedProductId) ||
        store.products.find((p) => p.id === 'dimas-372') ||
        store.products[0];

      const resolvedPayment: PaymentMethod = PAYMENT_METHODS.includes(
        parsed.detectedPaymentMethod as PaymentMethod
      )
        ? (parsed.detectedPaymentMethod as PaymentMethod)
        : activePayment;

      let botText = parsed.reply || 'Como posso ajudar-te com a tua recarga hoje?';
      let whatsappCheckout: ChatMessageRecord['whatsappCheckout'] | undefined;
      let createdOrder: OrderRecord | undefined;

      if (parsed.shouldCloseOrder && matchedProduct && !botPerms.allowOrderCreation) {
        botText = `${botText}\n\n(Permissão "Criar pedidos pelo chat" está desativada — ativa nas Permissões do bot ou toca em "Comprar agora".)`;
      }

      if (parsed.shouldCloseOrder && matchedProduct && botPerms.allowOrderCreation) {
        let couponToApply = botPerms.allowOrdersAndLoyalty
          ? findRedeemableCoupon(user, parsed.appliedCouponCode)
          : undefined;
        if (!couponToApply && botPerms.allowOrdersAndLoyalty && userText) {
          const codeMatch = /\bSHIGA-[A-Z0-9]{4,10}\b/i.exec(userText);
          if (codeMatch) {
            couponToApply = findRedeemableCoupon(user, codeMatch[0]);
          }
        }

        const { finalPriceKz, discountKz } = couponToApply
          ? calculateCouponDiscount(matchedProduct.priceKz, couponToApply.discountPercent)
          : { finalPriceKz: matchedProduct.priceKz, discountKz: 0 };

        const orderId = getNextOrderId();
        const savingsKz = Math.max(0, matchedProduct.achigamePriceKz - finalPriceKz);
        const nowIso = new Date().toISOString();

        if (couponToApply) {
          couponToApply.status = 'USED';
          couponToApply.usedAt = nowIso;
          couponToApply.usedOrderId = orderId;
          couponToApply.usedProductName = matchedProduct.name;
          couponToApply.discountKzApplied = discountKz;
        }

        createdOrder = {
          id: orderId,
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          productId: matchedProduct.id,
          productName: matchedProduct.name,
          priceKz: finalPriceKz,
          originalPriceKz: couponToApply ? matchedProduct.priceKz : undefined,
          couponCodeUsed: couponToApply ? couponToApply.code : undefined,
          discountKz: couponToApply ? discountKz : undefined,
          priceDisplay: formatPriceByRegion(
            finalPriceKz,
            validRegion,
            store.currencyConfig,
            couponToApply ? undefined : matchedProduct.internationalPrices
          ),
          region: validRegion,
          uid: resolvedUid || 'A confirmar',
          gameName: resolvedGameName || 'Não informado',
          paymentMethod: resolvedPayment,
          status: 'PENDENTE',
          createdAt: nowIso,
          proofMediaUrl: savedAttachment?.kind === 'image' ? savedAttachment.url : undefined,
          source: 'bot',
        };
        store.orders.unshift(createdOrder);

        const cfg = getEffectiveOwnerConfig();
        const isBank = isBankTransferMethod(resolvedPayment);
        const whatsappMessage = buildWhatsappOrderMessage({
          productName: matchedProduct.name,
          priceKz: finalPriceKz,
          region: validRegion,
          uid: resolvedUid || 'A confirmar',
          gameName: resolvedGameName || 'Não informado',
          paymentMethod: resolvedPayment,
          orderId,
          iban: isBank ? cfg.iban : undefined,
          bankName: isBank ? cfg.bankName : undefined,
          bankAccountNumber: isBank ? cfg.bankAccountNumber : undefined,
          couponCode: createdOrder.couponCodeUsed,
          discountKz: createdOrder.discountKz,
          currencyConfig: store.currencyConfig,
          internationalPrices: couponToApply ? undefined : matchedProduct.internationalPrices,
        });
        const whatsappUrl = buildWhatsappUrl(cfg.whatsappNumber, whatsappMessage);

        const localizedReply = (parsed.reply || '').trim();
        const regionPriceStr = formatPriceByRegion(
          finalPriceKz,
          validRegion,
          store.currencyConfig,
          couponToApply ? undefined : matchedProduct.internationalPrices
        );
        if (isAutoLang || isPortugueseSpeechLang(requestedLang)) {
          const couponLine = couponToApply
            ? `\n🎟️ Cupom ${couponToApply.code} aplicado (-${discountKz} Kz · uso único consumido)`
            : '';
          botText = `${localizedReply ? `${localizedReply}\n\n` : ''}✅ ${orderId} · ${matchedProduct.name}
${regionPriceStr}${validRegion !== 'Angola' ? ` (Base ${finalPriceKz} Kz)` : ''} (${STORE_COMPARISON_TITLE} · -${savingsKz} Kz)${couponLine}
UID: ${resolvedUid || '-'} | ${resolvedPayment}`;
        } else {
          const couponBadge = couponToApply ? `\n🎟️ ${couponToApply.code} (-${discountKz} Kz)` : '';
          botText = `${localizedReply ? `${localizedReply}\n\n` : ''}✅ ${orderId} · ${matchedProduct.name} · ${regionPriceStr}${couponBadge}\nUID: ${resolvedUid || '-'} | ${resolvedPayment}`;
        }

        whatsappCheckout = {
          orderId,
          productName: matchedProduct.name,
          priceKz: finalPriceKz,
          achigamePriceKz: matchedProduct.achigamePriceKz,
          savingsKz,
          uid: resolvedUid || 'A confirmar',
          gameName: resolvedGameName || 'Não informado',
          paymentMethod: resolvedPayment,
          whatsappMessage,
          whatsappUrl,
          ibanIncluded: isBank ? cfg.iban : undefined,
          bankName: isBank ? cfg.bankName : undefined,
          bankAccountNumber: isBank ? cfg.bankAccountNumber : undefined,
          couponCodeUsed: createdOrder.couponCodeUsed,
          discountKz: createdOrder.discountKz,
        };
      }

      const validWalkTargets = new Set<ShigaBotGuideTargetId>([
        'store-region',
        'store-uid',
        'store-catalog',
        'store-payment',
        'store-buy-btn',
        'store-orders-nav',
        'store-reviews',
        'store-download',
      ]);
      const resolvedWalkTarget =
        botPerms.allowScreenRoam && parsed.walkTarget && validWalkTargets.has(parsed.walkTarget)
          ? parsed.walkTarget
          : undefined;

      const botMsg: ChatMessageRecord = {
        id: `bot_${crypto.randomUUID().slice(0, 10)}`,
        userId: user.id,
        role: 'bot',
        text: botText,
        whatsappCheckout,
        groundingSources: groundingSources.length > 0 ? groundingSources : undefined,
        walkTarget: resolvedWalkTarget,
        createdAt: new Date().toISOString(),
      };

      store.messages[user.id].push(botMsg);
      saveStore();

      let audioBase64: string | undefined;
      if (wantAudio && botPerms.allowVoiceAndMic && Date.now() >= ttsQuotaCooldownUntil) {
        const spokenText = prepareTextForSpeech(botText, requestedLang);
        if (spokenText) {
          const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
          const chosenVoice = allowedVoices.has(String(reqVoiceName || '')) ? String(reqVoiceName) : 'Puck';
          try {
            audioBase64 = await withTimeoutPromise(
              generateSpeechWavCached({
                spokenText,
                voiceName: chosenVoice,
                chosenLang: requestedLang,
                tonePrefix: 'Crisp, intelligent, warm human assistant',
              }),
              2400,
              'inline-bot-tts'
            );
          } catch {
            // client seamlessly streams or falls back cleanly with zero stall
          }
        }
      }

      res.json({
        userMessage: userMsg,
        botMessage: botMsg,
        createdOrder: createdOrder || null,
        user: sanitizeClientUser(user),
        coupons: getUserCoupons(user.id, user.email),
        audioBase64,
        audioMimeType: audioBase64 ? 'audio/wav' : undefined,
      });
    } catch (err) {
      console.error('SHIGA BOT error:', err);
      res.status(502).json({ error: formatGeminiErrorMessage(err), userMessage: userMsg });
    }
  });

  app.post('/api/bot/tts', requireUser, async (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    if (ban) {
      res.status(403).json({ error: 'Conta banida.' });
      return;
    }
    const { text, language, voiceName } = req.body || {};
    const chosenLang = String(language || 'Automático (Detetar idioma)').slice(0, 80);
    const spokenText = prepareTextForSpeech(String(text || ''), chosenLang);
    if (!spokenText) {
      res.status(400).json({ error: 'Texto vazio para falar.' });
      return;
    }
    const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
    const chosenVoice = allowedVoices.has(String(voiceName || '')) ? String(voiceName) : 'Puck';

    try {
      const base64Audio = await generateSpeechWavCached({
        spokenText,
        voiceName: chosenVoice,
        chosenLang,
        tonePrefix: 'Crisp, intelligent, warm human assistant',
      });
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      res.status(502).json({ error: formatGeminiErrorMessage(err) });
    }
  });

  app.post('/api/bot/tts/stream', requireUser, async (req, res) => {
    const user = (req as Request & { currentUser: StoredUser }).currentUser;
    const ban = isUserBanned({ userId: user.id, email: user.email, uid: user.defaultUid });
    if (ban) {
      res.status(403).json({ error: 'Conta banida.' });
      return;
    }
    const { text, language, voiceName } = req.body || {};
    const chosenLang = String(language || 'Automático (Detetar idioma)').slice(0, 80);
    const spokenText = prepareTextForSpeech(String(text || ''), chosenLang);
    if (!spokenText) {
      res.status(400).json({ error: 'Texto vazio para falar.' });
      return;
    }
    const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
    const chosenVoice = allowedVoices.has(String(voiceName || '')) ? String(voiceName) : 'Puck';

    try {
      await streamSpeechPcmResponse({
        res,
        spokenText,
        voiceName: chosenVoice,
        chosenLang,
        tonePrefix: 'Crisp, intelligent, warm human assistant',
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: formatGeminiErrorMessage(err) });
      } else {
        res.end();
      }
    }
  });

  // ============================================
  // ADMIN CORNER (/admin - MODO DONO)
  // ============================================
  app.get('/api/admin/status', (req, res) => {
    const lockState = checkOwnerAuthLock(req);
    const envPassSet = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim());
    const needsSetup = !envPassSet && !store.adminCredential.hash;

    res.json({
      needsSetup,
      passwordManagedByEnv: envPassSet,
      locked: lockState.locked,
      lockedUntil: lockState.lockedUntil,
      attemptsRemaining: lockState.attemptsRemaining,
      secretQuestion: 'Qual é o nome da loja?',
    });
  });

  // First-run admin password claim (when ADMIN_PASSWORD env var is not configured yet)
  app.post('/api/admin/claim', (req, res) => {
    const envPassSet = Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim());
    if (envPassSet || store.adminCredential.hash) {
      res.status(409).json({ error: 'A senha de administrador já foi configurada.' });
      return;
    }

    const { password, secretAnswer, whatsappNumber, multicaixaNumber, iban } = req.body || {};
    const cleanPass = normalizeOwnerPassword(password);
    const rawAnswer = String(secretAnswer || '').trim();

    if (rawAnswer && rawAnswer.toUpperCase() !== 'SHIGARAK SHOP') {
      res.status(401).json({ error: 'Resposta à pergunta secreta incorreta.' });
      return;
    }
    if (cleanPass.length < 4 || cleanPass.length > 128) {
      res.status(400).json({ error: 'A senha de administrador deve ter entre 4 e 128 caracteres.' });
      return;
    }

    store.adminCredential = {
      hash: hashPassword(cleanPass),
      updatedAt: new Date().toISOString(),
    };
    store.adminLockouts = {};
    if (typeof whatsappNumber === 'string' && whatsappNumber.trim()) {
      store.ownerConfig.whatsappNumber = whatsappNumber.trim();
    }
    if (typeof multicaixaNumber === 'string' && multicaixaNumber.trim()) {
      store.ownerConfig.multicaixaNumber = multicaixaNumber.trim();
    }
    if (typeof iban === 'string' && iban.trim()) {
      store.ownerConfig.iban = iban.trim();
    }
    saveStore();

    const token = createPersistedSession('owner', 'admin', ADMIN_SESSION_TTL_MS);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);

    res.json({ token });
  });

  app.post('/api/admin/login', (req, res) => {
    const lockState = checkOwnerAuthLock(req);
    if (lockState.locked) {
      res.status(429).json({
        error: 'Demasiadas tentativas erradas. Cantinho bloqueado por 10 minutos.',
        locked: true,
        lockedUntil: lockState.lockedUntil,
      });
      return;
    }

    const { password, secretAnswer } = req.body || {};
    const rawAnswer = String(secretAnswer || '').trim();

    const passwordOk = isOwnerPasswordValid(password);
    const answerOk = !rawAnswer || rawAnswer.toUpperCase() === 'SHIGARAK SHOP';

    if (!passwordOk || !answerOk) {
      const { nextAttempts, shouldLock, lockedUntil } = recordOwnerAuthFailure(req);
      recordSecurityAlert(req, {
        type: shouldLock ? 'ADMIN_LOCKOUT' : 'ADMIN_LOGIN_FAILED',
        severity: shouldLock ? 'CRÍTICO' : 'ALTO',
        title: shouldLock
          ? 'Tentativa de invasão bloqueada (3 erros no /admin)'
          : `Tentativa de entrada falhada no /admin (${nextAttempts}/3)`,
        details: `${
          !answerOk ? 'Pergunta secreta errada' : 'Palavra-passe secreta do dono errada'
        }. Tentativa ${nextAttempts} de 3.`,
      });

      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock
          ? '3 erros seguidos! Acesso bloqueado por 10 minutos.'
          : `Palavra-passe secreta incorreta. Tentativas restantes: ${Math.max(0, 3 - nextAttempts)}.`,
        locked: shouldLock,
        lockedUntil,
        attemptsRemaining: Math.max(0, 3 - nextAttempts),
      });
      return;
    }

    store.adminLockouts = {};
    saveStore(false);

    const token = createPersistedSession('owner', 'admin', ADMIN_SESSION_TTL_MS);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);

    res.json({ token });
  });

  app.post('/api/admin/google-login', async (req, res) => {
    const lockState = checkOwnerAuthLock(req);
    if (lockState.locked) {
      res.status(429).json({
        error: 'Demasiadas tentativas erradas. Cantinho bloqueado por 10 minutos.',
        locked: true,
        lockedUntil: lockState.lockedUntil,
      });
      return;
    }

    const { idToken, password } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Token Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string; iat: number; authTime?: number };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - verified.iat > 180) {
      res.status(401).json({
        error: 'Verificação Google expirada. Volta a clicar para autenticar novamente.',
      });
      return;
    }

    if (verified.email.toLowerCase() !== OWNER_EMAIL) {
      recordSecurityAlert(req, {
        type: 'ADMIN_WRONG_GOOGLE',
        severity: 'CRÍTICO',
        title: `Conta Google não autorizada tentou invadir o /admin`,
        details: `O utilizador ${verified.name || 'Desconhecido'} (${verified.email}) tentou entrar no MODO DONO.`,
        attemptedEmail: verified.email,
      });
      res.status(403).json({
        error: `Acesso negado: o MODO DONO só aceita a conta Google oficial (${OWNER_EMAIL}). Tentaste entrar com ${verified.email}.`,
      });
      return;
    }

    const envPass = process.env.ADMIN_PASSWORD?.trim();
    const needsSetup = !envPass && !store.adminCredential.hash;
    const normalizedPass = normalizeOwnerPassword(password);

    if (needsSetup) {
      if (normalizedPass.length < 4 || normalizedPass.length > 128) {
        res.status(400).json({
          error: 'Define uma Senha Privada do Dono (4 a 128 caracteres) para proteger o acesso com a tua conta Google.',
        });
        return;
      }
      store.adminCredential = {
        hash: hashPassword(normalizedPass),
        updatedAt: new Date().toISOString(),
      };
    } else {
      const passwordOk = isOwnerPasswordValid(password);

      if (!passwordOk) {
        const { nextAttempts, shouldLock, lockedUntil } = recordOwnerAuthFailure(req);
        recordSecurityAlert(req, {
          type: shouldLock ? 'ADMIN_LOCKOUT' : 'ADMIN_LOGIN_FAILED',
          severity: shouldLock ? 'CRÍTICO' : 'ALTO',
          title: shouldLock
            ? 'Invasão bloqueada no /admin (3 erros seguidos de senha)'
            : `Senha errada no login Google do /admin (${nextAttempts}/3)`,
          details: `Tentativa com senha incorreta na entrada do painel do dono.`,
          attemptedEmail: verified.email,
        });

        res.status(shouldLock ? 429 : 401).json({
          error: shouldLock
            ? '3 erros seguidos! Acesso bloqueado por 10 minutos.'
            : `Conta Google confirmada, mas a Senha Privada do Dono está incorreta (esta é a senha da loja, não a do Gmail). Tentativas restantes: ${Math.max(0, 3 - nextAttempts)}.`,
          locked: shouldLock,
          lockedUntil,
          attemptsRemaining: Math.max(0, 3 - nextAttempts),
        });
        return;
      }
    }

    store.adminLockouts = {};
    saveStore(false);

    const token = createPersistedSession('owner', 'admin', ADMIN_SESSION_TTL_MS);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);

    res.json({ token, ownerEmail: verified.email });
  });

  // Step 1 of Email+Password Owner Auth: ONLY confirms official Google email (NEVER issues admin token without password)
  app.post('/api/admin/google-verify-email', async (req, res) => {
    const lockState = checkOwnerAuthLock(req);
    if (lockState.locked) {
      res.status(429).json({
        error: 'Demasiadas tentativas erradas. Cantinho bloqueado por 10 minutos.',
        locked: true,
        lockedUntil: lockState.lockedUntil,
      });
      return;
    }

    const { idToken } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Token Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string; iat: number; authTime?: number };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    if (verified.email.toLowerCase() !== OWNER_EMAIL) {
      recordSecurityAlert(req, {
        type: 'ADMIN_WRONG_GOOGLE',
        severity: 'CRÍTICO',
        title: `Conta Google não autorizada tentou aceder ao /admin`,
        details: `O utilizador ${verified.name || 'Desconhecido'} (${verified.email}) tentou entrar no MODO DONO.`,
        attemptedEmail: verified.email,
      });
      res.status(403).json({
        error: `Acesso negado: só a conta oficial do dono (${OWNER_EMAIL}) pode entrar. Conta usada: ${verified.email}.`,
      });
      return;
    }

    res.json({
      emailVerified: true,
      ownerEmail: verified.email,
      requiresPassword: true,
    });
  });

  // Strict Google + Store Password verification (NO passwordless entry allowed)
  app.post('/api/admin/google-direct-login', async (req, res) => {
    const lockState = checkOwnerAuthLock(req);
    if (lockState.locked) {
      res.status(429).json({
        error: 'Demasiadas tentativas erradas. Cantinho bloqueado por 10 minutos.',
        locked: true,
        lockedUntil: lockState.lockedUntil,
      });
      return;
    }

    const { idToken, password } = req.body || {};
    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Token Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string; iat: number; authTime?: number };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - verified.iat > 180) {
      res.status(401).json({
        error: 'Verificação Google expirada. Clica novamente para confirmar o e-mail oficial.',
      });
      return;
    }

    if (verified.email.toLowerCase() !== OWNER_EMAIL) {
      recordSecurityAlert(req, {
        type: 'ADMIN_WRONG_GOOGLE',
        severity: 'CRÍTICO',
        title: `Conta Google não autorizada tentou aceder ao /admin`,
        details: `O utilizador ${verified.name || 'Desconhecido'} (${verified.email}) tentou entrar no MODO DONO.`,
        attemptedEmail: verified.email,
      });
      res.status(403).json({
        error: `Acesso negado: só a conta Google oficial do dono (${OWNER_EMAIL}) pode entrar. Conta usada: ${verified.email}.`,
      });
      return;
    }

    if (!isOwnerPasswordValid(password)) {
      const { nextAttempts, shouldLock, lockedUntil } = recordOwnerAuthFailure(req);
      recordSecurityAlert(req, {
        type: shouldLock ? 'ADMIN_LOCKOUT' : 'ADMIN_LOGIN_FAILED',
        severity: shouldLock ? 'CRÍTICO' : 'ALTO',
        title: shouldLock
          ? 'Invasão bloqueada no /admin (3 erros seguidos de senha)'
          : `Palavra-passe incorreta após confirmar e-mail (${nextAttempts}/3)`,
        details: `Tentativa sem a palavra-passe secreta correta do dono.`,
        attemptedEmail: verified.email,
      });

      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock
          ? '3 erros seguidos! Acesso bloqueado por 10 minutos.'
          : !password
            ? `E-mail confirmado (${verified.email}). Agora digita a palavra-passe secreta da loja para entrar.`
            : `E-mail confirmado, mas a palavra-passe secreta da loja está incorreta. Tentativas restantes: ${Math.max(0, 3 - nextAttempts)}.`,
        locked: shouldLock,
        lockedUntil,
        attemptsRemaining: Math.max(0, 3 - nextAttempts),
      });
      return;
    }

    store.adminLockouts = {};
    saveStore(false);

    const token = createPersistedSession('owner', 'admin', ADMIN_SESSION_TTL_MS);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);

    res.json({
      token,
      ownerEmail: verified.email,
    });
  });

  app.post('/api/admin/reset-password/request-code', async (req, res) => {
    const ipKey = getClientIpKey(req);

    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (envPass) {
      res.status(409).json({
        error: 'A senha de dono está fixada nas variáveis do servidor (ADMIN_PASSWORD).',
      });
      return;
    }

    const gmailAccessToken = extractBearer(req);
    if (!gmailAccessToken) {
      res.status(401).json({
        error: 'Permissão do Gmail em falta. Autoriza o acesso ao Gmail para receber o código.',
      });
      return;
    }

    const { idToken, secretAnswer } = req.body || {};
    const cleanAnswer = String(secretAnswer || '').trim().toUpperCase();

    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Verificação da conta Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string; iat: number; authTime?: number };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - verified.iat > 180) {
      res.status(401).json({
        error: 'Verificação Google expirada. Clica novamente para confirmar.',
      });
      return;
    }

    if (verified.email.toLowerCase() !== OWNER_EMAIL) {
      recordSecurityAlert(req, {
        type: 'ADMIN_RESET_ABUSE',
        severity: 'CRÍTICO',
        title: 'Intruso tentou pedir código de redefinição de senha do dono',
        details: `Conta ${verified.email} tentou acionar redefinição de senha do /admin.`,
        attemptedEmail: verified.email,
      });
      res.status(403).json({
        error: `Acesso negado: só a conta oficial (${OWNER_EMAIL}) pode pedir código de redefinição.`,
      });
      return;
    }

    if (cleanAnswer && cleanAnswer !== 'SHIGARAK SHOP') {
      res.status(401).json({
        error: 'Resposta à pergunta secreta incorreta. Deixa em branco ou escreve SHIGARAK SHOP.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const bodyText = [
      'Olá Dono da SHIGARAK SHOP,',
      '',
      'Recebemos um pedido para redefinir a Senha Privada do Dono no painel /admin.',
      '',
      `O teu código de confirmação é: ${code}`,
      '',
      'Este código é válido por 10 minutos. Se não pediste esta alteração, ignora este email.',
    ].join('\r\n');

    try {
      const gmailSend = await sendEmailViaGmailOAuth({
        gmailAccessToken,
        toEmail: verified.email,
        subjectText: 'SHIGARAK SHOP — Código de Confirmação para Redefinir Senha',
        bodyText,
      });
      if (!gmailSend.ok) {
        console.error('Gmail send failed:', gmailSend.status);
        res.status(gmailSend.status === 401 || gmailSend.status === 403 ? 401 : 502).json({
          error:
            gmailSend.status === 401 || gmailSend.status === 403
              ? 'Permissão de envio no Gmail recusada ou expirada. Aceita a permissão do Gmail ao entrar com Google.'
              : 'Não foi possível enviar o código para o teu Gmail. Tenta novamente.',
        });
        return;
      }
    } catch (err) {
      console.error('Gmail send exception:', err);
      res.status(502).json({ error: 'Falha de rede ao enviar código pelo Gmail.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
    store.adminResetCode = {
      hash: codeHash,
      salt,
      expiresAt: Date.now() + 10 * 60 * 1000,
      attempts: 0,
    };
    store.adminLockouts[ipKey] = { attempts: 0, lockedUntil: 0 };
    saveStore(false);

    res.json({ ok: true, sentTo: verified.email, expiresInMinutes: 10 });
  });

  app.post('/api/admin/reset-password', async (req, res) => {
    const ipKey = getClientIpKey(req);
    const now = Date.now();
    const lock = store.adminLockouts[ipKey] || { attempts: 0, lockedUntil: 0 };

    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (envPass) {
      res.status(409).json({
        error: 'A senha de dono está fixada nas variáveis do servidor (ADMIN_PASSWORD).',
      });
      return;
    }

    const { idToken, code, newPassword } = req.body || {};
    const cleanCode = String(code || '').replace(/\s+/g, '');
    const cleanNewPass = normalizeOwnerPassword(newPassword);

    if (!/^\d{6}$/.test(cleanCode)) {
      res.status(400).json({ error: 'Digita o código de confirmação de 6 dígitos enviado para o teu Gmail.' });
      return;
    }

    if (cleanNewPass.length < 4 || cleanNewPass.length > 128) {
      res.status(400).json({ error: 'A nova senha do dono deve ter entre 4 e 128 caracteres.' });
      return;
    }

    if (!idToken || typeof idToken !== 'string') {
      res.status(400).json({ error: 'Verificação da conta Google em falta.' });
      return;
    }

    let verified: { uid: string; email: string; name: string; iat: number; authTime?: number };
    try {
      verified = await verifyGoogleFirebaseIdToken(idToken);
    } catch (err) {
      res.status(401).json({ error: (err as Error).message || 'Falha ao verificar conta Google.' });
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (nowSec - verified.iat > 600) {
      res.status(401).json({
        error: 'Sessão de redefinição expirada. Pede um novo código para o teu Gmail.',
      });
      return;
    }

    if (verified.email.toLowerCase() !== OWNER_EMAIL) {
      recordSecurityAlert(req, {
        type: 'ADMIN_RESET_ABUSE',
        severity: 'CRÍTICO',
        title: 'Intruso tentou concluir redefinição de senha do /admin',
        details: `Conta não autorizada ${verified.email} tentou redefinir a senha do dono.`,
        attemptedEmail: verified.email,
      });
      res.status(403).json({
        error: `Acesso negado: só a conta oficial (${OWNER_EMAIL}) pode redefinir a senha do dono.`,
      });
      return;
    }

    if (!store.adminResetCode || store.adminResetCode.expiresAt <= now) {
      delete store.adminResetCode;
      saveStore(false);
      res.status(400).json({
        error: 'Código expirado ou ainda não pedido. Pede um novo código para o teu Gmail.',
      });
      return;
    }

    const expectedBuf = Buffer.from(store.adminResetCode.hash, 'hex');
    const actualBuf = crypto
      .createHash('sha256')
      .update(`${store.adminResetCode.salt}:${cleanCode}`)
      .digest();
    const codeOk =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!codeOk) {
      store.adminResetCode.attempts += 1;
      if (store.adminResetCode.attempts >= 3) {
        delete store.adminResetCode;
      }
      const nextAttempts = (lock.lockedUntil > 0 && lock.lockedUntil <= now ? 0 : lock.attempts) + 1;
      const shouldLock = nextAttempts >= 3;
      const lockedUntil = shouldLock ? now + 10 * 60 * 1000 : 0;
      store.adminLockouts[ipKey] = {
        attempts: nextAttempts,
        lockedUntil,
      };
      saveStore(false);
      recordSecurityAlert(req, {
        type: shouldLock ? 'ADMIN_LOCKOUT' : 'ADMIN_RESET_ABUSE',
        severity: shouldLock ? 'CRÍTICO' : 'ALTO',
        title: shouldLock
          ? 'Bloqueio por erro no código de confirmação Gmail'
          : `Código de redefinição errado no /admin (${nextAttempts}/3)`,
        details: 'Tentativa falhada com código incorreto na redefinição de senha.',
        attemptedEmail: verified.email,
      });
      res.status(shouldLock ? 429 : 401).json({
        error: shouldLock
          ? '3 erros seguidos! Acesso bloqueado por 10 minutos.'
          : !store.adminResetCode
            ? 'Código errado 3 vezes e invalidado. Pede um novo código.'
            : `Código de confirmação incorreto. Tentativas restantes: ${3 - nextAttempts}.`,
        locked: shouldLock,
        lockedUntil,
        attemptsRemaining: Math.max(0, 3 - nextAttempts),
      });
      return;
    }

    store.adminCredential = {
      hash: hashPassword(cleanNewPass),
      updatedAt: new Date().toISOString(),
    };
    delete store.adminResetCode;
    store.adminLockouts = {};
    revokeAdminSessions();
    saveStore();

    const token = createPersistedSession('owner', 'admin', ADMIN_SESSION_TTL_MS);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);

    res.json({ token, ownerEmail: verified.email });
  });

  app.post('/api/admin/change-password', requireAdmin, (req, res) => {
    const adminToken = (req as Request & { adminToken: string }).adminToken;
    const envPass = process.env.ADMIN_PASSWORD?.trim();
    if (envPass) {
      res.status(409).json({
        error: 'A palavra-passe está fixada na variável ADMIN_PASSWORD do servidor.',
      });
      return;
    }

    const { newPassword } = req.body || {};
    const cleanNewPass = normalizeOwnerPassword(newPassword);
    if (cleanNewPass.length < 4 || cleanNewPass.length > 128) {
      res.status(400).json({
        error: 'A nova palavra-passe deve ter entre 4 e 128 caracteres.',
      });
      return;
    }

    store.adminCredential = {
      hash: hashPassword(cleanNewPass),
      updatedAt: new Date().toISOString(),
    };
    delete store.adminResetCode;
    store.adminLockouts = {};
    revokeAdminSessions(adminToken);
    saveStore();

    res.json({
      ok: true,
      message: 'Palavra-passe do dono alterada e sessões antigas encerradas!',
    });
  });

  app.post('/api/admin/sessions/revoke-others', requireAdmin, (req, res) => {
    const adminToken = (req as Request & { adminToken: string }).adminToken;
    const revokedCount = revokeAdminSessions(adminToken);
    res.json({
      ok: true,
      revokedCount,
      activeAdminSessionsCount: countActiveAdminSessions(),
    });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearer(req) || extractAuthToken(req, ADMIN_COOKIE_NAME).token;
    deletePersistedSession(token);
    clearSessionCookie(res, req, ADMIN_COOKIE_NAME);
    res.json({ ok: true });
  });

  app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
    const adminToken = (req as Request & { adminToken: string }).adminToken;
    const cfg = getEffectiveOwnerConfig();
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      token: adminToken,
      orders: store.orders,
      banned: store.banned,
      blockedIps: store.blockedIps,
      securityStats: {
        ...store.securityStats,
        activeAdminSessionsCount: countActiveAdminSessions(),
      },
      products: store.products,
      users: buildAllCustomersForDashboard(),
      customers: buildAdminCustomerOverviews(),
      customerMessages: buildCustomerMessagesMap(),
      coupons: store.coupons,
      couponDiscountPercent: store.couponDiscountPercent,
      raffleConfig: store.raffleConfig,
      raffleShowcase: getPublicRaffleShowcase(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      reviews,
      reviewStats,
      ownerConfig: cfg,
      currencyConfig: store.currencyConfig,
      usdtPriceWarning: isUsdtRateAlertActive(store.currencyConfig.usdRateKz)
        ? USDT_ALERT_MESSAGE
        : null,
      appPublishingConfig: store.appPublishingConfig,
      ownerMessages: store.ownerMessages,
      securityAlerts: store.securityAlerts,
      securityAlertConfig: getPublicSecurityAlertConfig(),
      bannerConfig: store.bannerConfig,
      storeBanner: store.storeBanner,
      storeBackgroundUrl: store.storeBackgroundUrl,
      passwordManagedByEnv: Boolean(process.env.ADMIN_PASSWORD && process.env.ADMIN_PASSWORD.trim()),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.get('/api/admin/export-backup', requireAdmin, (_req, res) => {
    const mergedUsers = buildAllCustomersForDashboard();
    const mergedMessages = buildCustomerMessagesMap();

    res.json({
      version: 8,
      exportedAt: new Date().toISOString(),
      storeUpdatedAt: store.storeUpdatedAt,
      products: store.products,
      orders: store.orders,
      banned: store.banned,
      coupons: store.coupons,
      couponDiscountPercent: store.couponDiscountPercent,
      raffleConfig: store.raffleConfig,
      reviews: store.reviews,
      ownerConfig: store.ownerConfig,
      currencyConfig: store.currencyConfig,
      appPublishingConfig: store.appPublishingConfig,
      ownerMessages: store.ownerMessages,
      securityAlerts: store.securityAlerts,
      bannerConfig: store.bannerConfig,
      storeBanner: store.storeBanner,
      storeBackgroundUrl: store.storeBackgroundUrl,
      orderSeq: store.orderSeq,
      users: mergedUsers,
      customers: buildAdminCustomerOverviews(),
      messages: mergedMessages,
    });
  });

  app.post('/api/admin/sync-restore', requireAdmin, (req, res) => {
    const {
      products,
      orders,
      banned,
      coupons: incomingCoupons,
      couponDiscountPercent: incomingCouponDiscount,
      raffleConfig: incomingRaffleConfig,
      reviews: incomingReviews,
      ownerConfig,
      currencyConfig: incomingCurrencyConfig,
      appPublishingConfig: incomingAppPubConfig,
      ownerMessages,
      securityAlerts: incomingAlerts,
      bannerConfig: incomingBanner,
      storeBanner: incomingShopBanner,
      users: incomingUsers,
      messages: incomingMessagesByUser,
      forceOverwrite,
    } = req.body || {};
    const shouldForce = Boolean(forceOverwrite);

    // Restore custom product prices, names, and added products safely
    if (Array.isArray(products)) {
      for (const incoming of products) {
        if (!incoming || typeof incoming !== 'object') continue;
        const target = store.products.find((p) => p.id === incoming.id);
        if (!target) {
          const cleanName = typeof incoming.name === 'string' ? incoming.name.trim().slice(0, 80) : '';
          const cleanId = typeof incoming.id === 'string' ? incoming.id.trim().slice(0, 50) : '';
          if (cleanId && cleanName && typeof incoming.priceKz === 'number' && incoming.priceKz > 0) {
            store.products.push({
              id: cleanId,
              name: cleanName,
              shortLabel:
                typeof incoming.shortLabel === 'string' && incoming.shortLabel.trim()
                  ? incoming.shortLabel.trim().slice(0, 80)
                  : cleanName,
              category:
                incoming.category === 'assinatura' || incoming.category === 'evento'
                  ? incoming.category
                  : 'diamantes',
              tab: incoming.tab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
              priceKz: Math.round(incoming.priceKz),
              achigamePriceKz:
                typeof incoming.achigamePriceKz === 'number' && incoming.achigamePriceKz > 0
                  ? Math.round(incoming.achigamePriceKz)
                  : Math.round(incoming.priceKz * 1.15),
              description:
                typeof incoming.description === 'string'
                  ? incoming.description.slice(0, 300)
                  : 'Pacote disponível na SHIGARAK SHOP.',
              imageType: incoming.imageType === 'pass' ? 'pass' : 'diamonds',
              bonusText:
                typeof incoming.bonusText === 'string' ? incoming.bonusText.slice(0, 60) : undefined,
              isBestSeller: Boolean(incoming.isBestSeller),
              customImageUrl:
                typeof incoming.customImageUrl === 'string'
                  ? sanitizeSafeMediaOrPresetUrl(incoming.customImageUrl) || undefined
                  : undefined,
            });
          }
          continue;
        }
        if (typeof incoming.priceKz === 'number' && incoming.priceKz > 0) {
          const defaultProd = DEFAULT_CATALOG.find((d) => d.id === target.id);
          if (shouldForce || (defaultProd && target.priceKz === defaultProd.priceKz)) {
            target.priceKz = Math.round(incoming.priceKz);
          }
        }
        if (typeof incoming.achigamePriceKz === 'number' && incoming.achigamePriceKz > 0) {
          const defaultProd = DEFAULT_CATALOG.find((d) => d.id === target.id);
          if (shouldForce || (defaultProd && target.achigamePriceKz === defaultProd.achigamePriceKz)) {
            target.achigamePriceKz = Math.round(incoming.achigamePriceKz);
          }
        }
        if (shouldForce && typeof incoming.name === 'string' && incoming.name.trim()) {
          target.name = incoming.name.trim().slice(0, 80);
        }
      }
    }

    if (incomingBanner && typeof incomingBanner === 'object') {
      const b = incomingBanner as Partial<StoreBannerConfig>;
      if (shouldForce || store.bannerConfig.updatedAt === DEFAULT_STORE_BANNER.updatedAt) {
        store.bannerConfig = {
          enabled: typeof b.enabled === 'boolean' ? b.enabled : store.bannerConfig.enabled,
          badge: typeof b.badge === 'string' && b.badge.trim() ? b.badge.trim().slice(0, 80) : store.bannerConfig.badge,
          title: typeof b.title === 'string' && b.title.trim() ? b.title.trim().slice(0, 140) : store.bannerConfig.title,
          subtitle:
            typeof b.subtitle === 'string' && b.subtitle.trim()
              ? b.subtitle.trim().slice(0, 320)
              : store.bannerConfig.subtitle,
          ctaText:
            typeof b.ctaText === 'string' && b.ctaText.trim()
              ? b.ctaText.trim().slice(0, 50)
              : store.bannerConfig.ctaText,
          targetTab: b.targetTab === 'COMPRAR' ? 'COMPRAR' : 'EVENTO',
          imageUrl:
            typeof b.imageUrl === 'string' && sanitizeSafeMediaOrPresetUrl(b.imageUrl)
              ? sanitizeSafeMediaOrPresetUrl(b.imageUrl)!
              : store.bannerConfig.imageUrl,
          eventTag:
            typeof b.eventTag === 'string' ? b.eventTag.trim().slice(0, 80) : store.bannerConfig.eventTag,
          updatedAt: typeof b.updatedAt === 'string' ? b.updatedAt.slice(0, 40) : new Date().toISOString(),
        };
      }
    }

    if (incomingShopBanner && typeof incomingShopBanner === 'object') {
      const sb = incomingShopBanner as Partial<StoreBannerConfig>;
      if (shouldForce || store.storeBanner.updatedAt === DEFAULT_SHOP_BANNER.updatedAt) {
        store.storeBanner = {
          enabled: typeof sb.enabled === 'boolean' ? sb.enabled : store.storeBanner.enabled,
          badge: typeof sb.badge === 'string' && sb.badge.trim() ? sb.badge.trim().slice(0, 80) : store.storeBanner.badge,
          title: typeof sb.title === 'string' && sb.title.trim() ? sb.title.trim().slice(0, 140) : store.storeBanner.title,
          subtitle:
            typeof sb.subtitle === 'string' && sb.subtitle.trim()
              ? sb.subtitle.trim().slice(0, 320)
              : store.storeBanner.subtitle,
          ctaText:
            typeof sb.ctaText === 'string' && sb.ctaText.trim()
              ? sb.ctaText.trim().slice(0, 50)
              : store.storeBanner.ctaText,
          targetTab: sb.targetTab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
          imageUrl:
            typeof sb.imageUrl === 'string' && sanitizeSafeMediaOrPresetUrl(sb.imageUrl)
              ? sanitizeSafeMediaOrPresetUrl(sb.imageUrl)!
              : store.storeBanner.imageUrl,
          eventTag:
            typeof sb.eventTag === 'string' ? sb.eventTag.trim().slice(0, 80) : store.storeBanner.eventTag,
          updatedAt: typeof sb.updatedAt === 'string' ? sb.updatedAt.slice(0, 40) : new Date().toISOString(),
        };
      }
    }

    // Restore orders (preserving VENDIDA / PENDENTE / CANCELADA because caller is requireAdmin)
    if (Array.isArray(orders)) {
      const sanitized = sanitizeRestoredOrders(
        orders,
        { id: 'owner_restore', email: '', name: '' },
        true
      );
      const existingById = new Map(store.orders.map((o) => [o.id, o]));
      for (const o of sanitized) {
        const existing = existingById.get(o.id);
        if (!existing) {
          store.orders.push(o);
          existingById.set(o.id, o);
        } else if (shouldForce) {
          existing.status = o.status;
          existing.approvedAt = o.approvedAt;
        }
      }
      store.orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      bumpOrderSeqFromOrders(store.orders);
    }

    // Restore banned list
    if (Array.isArray(banned)) {
      const existingKeys = new Set(
        store.banned.map((b) => `${b.id}|${b.identifier.toLowerCase()}`)
      );
      for (const item of banned.slice(0, 200)) {
        if (!item || typeof item !== 'object') continue;
        const identifier = typeof item.identifier === 'string' ? item.identifier.trim().slice(0, 120) : '';
        if (!identifier) continue;
        const key = `${String(item.id || '')}|${identifier.toLowerCase()}`;
        if (existingKeys.has(key) || store.banned.some((b) => b.identifier.toLowerCase() === identifier.toLowerCase())) {
          continue;
        }
        store.banned.push({
          id: typeof item.id === 'string' ? item.id.slice(0, 40) : `ban_${crypto.randomUUID().slice(0, 8)}`,
          identifier,
          uid: typeof item.uid === 'string' ? item.uid.slice(0, 40) : undefined,
          email: typeof item.email === 'string' ? item.email.slice(0, 120) : undefined,
          reason: typeof item.reason === 'string' ? item.reason.slice(0, 120) : 'Banido pelo dono',
          bannedAt: typeof item.bannedAt === 'string' ? item.bannedAt.slice(0, 40) : new Date().toISOString(),
        });
      }
    }

    // Restore owner contact & bank config if empty or forced
    if (ownerConfig && typeof ownerConfig === 'object') {
      if (typeof ownerConfig.whatsappNumber === 'string' && ownerConfig.whatsappNumber.trim()) {
        if (shouldForce || !store.ownerConfig.whatsappNumber) {
          store.ownerConfig.whatsappNumber = ownerConfig.whatsappNumber.trim().slice(0, 40);
        }
      }
      if (typeof ownerConfig.multicaixaNumber === 'string' && ownerConfig.multicaixaNumber.trim()) {
        if (shouldForce || !store.ownerConfig.multicaixaNumber) {
          store.ownerConfig.multicaixaNumber = ownerConfig.multicaixaNumber.trim().slice(0, 40);
        }
      }
      if (typeof ownerConfig.bankName === 'string' && ownerConfig.bankName.trim()) {
        if (shouldForce || !store.ownerConfig.bankName) {
          store.ownerConfig.bankName = ownerConfig.bankName.trim().slice(0, 40);
        }
      }
      if (typeof ownerConfig.bankAccountNumber === 'string' && ownerConfig.bankAccountNumber.trim()) {
        if (shouldForce || !store.ownerConfig.bankAccountNumber) {
          store.ownerConfig.bankAccountNumber = ownerConfig.bankAccountNumber.trim().slice(0, 40);
        }
      }
      if (typeof ownerConfig.iban === 'string' && ownerConfig.iban.trim()) {
        if (shouldForce || !store.ownerConfig.iban) {
          store.ownerConfig.iban = ownerConfig.iban.trim().slice(0, 60);
        }
      }
    }

    // Restore owner bot messages
    if (Array.isArray(ownerMessages)) {
      const byId = new Map<string, OwnerBotMessage>();
      for (const m of ownerMessages.slice(-200)) {
        if (!m || typeof m !== 'object') continue;
        const id = typeof m.id === 'string' ? m.id.slice(0, 64) : '';
        const role = m.role === 'owner' || m.role === 'bot' ? m.role : null;
        const text = typeof m.text === 'string' ? m.text.slice(0, 4000) : '';
        if (!id || !role || !text) continue;
        byId.set(id, {
          id,
          role,
          text,
          createdAt: typeof m.createdAt === 'string' ? m.createdAt.slice(0, 40) : new Date().toISOString(),
        });
      }
      for (const m of store.ownerMessages) {
        byId.set(m.id, m);
      }
      store.ownerMessages = Array.from(byId.values()).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt)
      );
    }

    // Restore non-sensitive customer profiles + customer SMS history (no passwordHashes)
    if (Array.isArray(incomingUsers)) {
      const msgMap =
        incomingMessagesByUser && typeof incomingMessagesByUser === 'object'
          ? (incomingMessagesByUser as Record<string, unknown>)
          : {};
      for (const rawU of incomingUsers.slice(0, 500)) {
        if (!rawU || typeof rawU !== 'object') continue;
        const u = rawU as Record<string, unknown>;
        const cleanEmail = typeof u.email === 'string' ? u.email.trim().toLowerCase().slice(0, 120) : '';
        const cleanId = typeof u.id === 'string' ? u.id.trim().slice(0, 40) : '';
        const cleanName = typeof u.name === 'string' ? u.name.trim().slice(0, 60) : '';
        if (!cleanEmail || !cleanId || !cleanName) continue;

        const existingUser = store.users.find((su) => su.email.toLowerCase() === cleanEmail);
        const sanitizedMsgs = sanitizeRestoredMessages(msgMap[cleanId], existingUser?.id || cleanId);
        const incomingTrustTag: CustomerTrustTag | undefined =
          u.trustTag === 'LEAL' || u.trustTag === 'BURLADOR' || u.trustTag === 'AUTO'
            ? (u.trustTag as CustomerTrustTag)
            : undefined;
        const incomingAuthMethod: 'google' | 'password' | undefined =
          u.authMethod === 'google' || u.authMethod === 'password'
            ? (u.authMethod as 'google' | 'password')
            : undefined;
        const incomingOwnerNote =
          typeof u.ownerNote === 'string' ? u.ownerNote.trim().slice(0, 300) : undefined;

        const incomingLoyaltyPoints =
          typeof u.loyaltyPoints === 'number' && u.loyaltyPoints >= 0 ? Math.round(u.loyaltyPoints) : undefined;
        const incomingTotalPoints =
          typeof u.totalPointsEarned === 'number' && u.totalPointsEarned >= 0
            ? Math.round(u.totalPointsEarned)
            : undefined;
        const incomingCouponsCount =
          typeof u.couponsEarnedCount === 'number' && u.couponsEarnedCount >= 0
            ? Math.round(u.couponsEarnedCount)
            : undefined;

        if (existingUser) {
          if (!existingUser.defaultUid && typeof u.defaultUid === 'string') {
            existingUser.defaultUid = u.defaultUid.trim().slice(0, 30);
          }
          if (!existingUser.defaultGameName && typeof u.defaultGameName === 'string') {
            existingUser.defaultGameName = u.defaultGameName.trim().slice(0, 40);
          }
          if (incomingAuthMethod && !existingUser.authMethod) {
            existingUser.authMethod = incomingAuthMethod;
          }
          if (incomingTrustTag && (shouldForce || !existingUser.trustTag || existingUser.trustTag === 'AUTO')) {
            existingUser.trustTag = incomingTrustTag;
          }
          if (incomingOwnerNote && (shouldForce || !existingUser.ownerNote)) {
            existingUser.ownerNote = incomingOwnerNote;
          }
          if (incomingLoyaltyPoints !== undefined && (shouldForce || !existingUser.loyaltyPoints)) {
            existingUser.loyaltyPoints = incomingLoyaltyPoints;
          }
          if (incomingTotalPoints !== undefined && (shouldForce || !existingUser.totalPointsEarned)) {
            existingUser.totalPointsEarned = incomingTotalPoints;
          }
          if (incomingCouponsCount !== undefined && (shouldForce || !existingUser.couponsEarnedCount)) {
            existingUser.couponsEarnedCount = incomingCouponsCount;
          }
          if (sanitizedMsgs.length > 0) {
            const byId = new Map<string, ChatMessageRecord>();
            for (const m of sanitizedMsgs) byId.set(m.id, m);
            for (const m of store.messages[existingUser.id] || []) byId.set(m.id, m);
            store.messages[existingUser.id] = Array.from(byId.values()).sort((a, b) =>
              a.createdAt.localeCompare(b.createdAt)
            );
          }
        } else {
          const prevBucket = store.restoredCustomerData[cleanEmail];
          const byId = new Map<string, ChatMessageRecord>();
          for (const m of prevBucket?.messages || []) byId.set(m.id, m);
          for (const m of sanitizedMsgs) byId.set(m.id, m);
          store.restoredCustomerData[cleanEmail] = {
            id: cleanId,
            name: cleanName,
            email: cleanEmail,
            defaultUid: typeof u.defaultUid === 'string' ? u.defaultUid.trim().slice(0, 30) : '',
            defaultGameName:
              typeof u.defaultGameName === 'string' ? u.defaultGameName.trim().slice(0, 40) : '',
            createdAt:
              typeof u.createdAt === 'string'
                ? u.createdAt.slice(0, 40)
                : new Date().toISOString(),
            authMethod: incomingAuthMethod || prevBucket?.authMethod || 'password',
            trustTag: incomingTrustTag || prevBucket?.trustTag || 'AUTO',
            ownerNote: incomingOwnerNote || prevBucket?.ownerNote || '',
            loyaltyPoints: incomingLoyaltyPoints ?? prevBucket?.loyaltyPoints ?? 0,
            totalPointsEarned: incomingTotalPoints ?? prevBucket?.totalPointsEarned ?? 0,
            couponsEarnedCount: incomingCouponsCount ?? prevBucket?.couponsEarnedCount ?? 0,
            messages: Array.from(byId.values()).sort((a, b) =>
              a.createdAt.localeCompare(b.createdAt)
            ),
          };
        }
      }
    }

    if (typeof incomingCouponDiscount === 'number' && incomingCouponDiscount >= 5 && incomingCouponDiscount <= 80) {
      store.couponDiscountPercent = Math.round(incomingCouponDiscount);
    }

    if (Array.isArray(incomingCoupons)) {
      const existingCouponIds = new Set(store.coupons.map((c) => c.code));
      for (const rawC of incomingCoupons.slice(0, 500)) {
        if (!rawC || typeof rawC !== 'object') continue;
        const c = rawC as Partial<CouponRecord>;
        const code = typeof c.code === 'string' ? c.code.trim().toUpperCase().slice(0, 32) : '';
        if (!code || existingCouponIds.has(code)) continue;
        store.coupons.push({
          id: typeof c.id === 'string' ? c.id.slice(0, 40) : `cpn_${crypto.randomUUID().slice(0, 10)}`,
          code,
          userId: typeof c.userId === 'string' ? c.userId.slice(0, 40) : '',
          userEmail: typeof c.userEmail === 'string' ? c.userEmail.slice(0, 120) : '',
          userName: typeof c.userName === 'string' ? c.userName.slice(0, 60) : 'Cliente',
          discountPercent:
            typeof c.discountPercent === 'number' && c.discountPercent > 0
              ? Math.round(c.discountPercent)
              : DEFAULT_COUPON_DISCOUNT_PERCENT,
          status: c.status === 'USED' ? 'USED' : 'ACTIVE',
          createdAt: typeof c.createdAt === 'string' ? c.createdAt.slice(0, 40) : new Date().toISOString(),
          awardedBy: c.awardedBy === 'bot' ? 'bot' : 'owner',
          usedAt: typeof c.usedAt === 'string' ? c.usedAt.slice(0, 40) : undefined,
          usedOrderId: typeof c.usedOrderId === 'string' ? c.usedOrderId.slice(0, 32) : undefined,
          usedProductName: typeof c.usedProductName === 'string' ? c.usedProductName.slice(0, 80) : undefined,
          discountKzApplied: typeof c.discountKzApplied === 'number' ? c.discountKzApplied : undefined,
        });
        existingCouponIds.add(code);
      }
    }

    if (incomingRaffleConfig && typeof incomingRaffleConfig === 'object') {
      const rc = incomingRaffleConfig as Partial<RaffleConfig>;
      if (shouldForce || store.raffleConfig.winners.length === 0) {
        store.raffleConfig = {
          enabled: typeof rc.enabled === 'boolean' ? rc.enabled : store.raffleConfig.enabled,
          year: typeof rc.year === 'number' ? Math.round(rc.year) : store.raffleConfig.year,
          prizeTitle:
            typeof rc.prizeTitle === 'string' && rc.prizeTitle.trim()
              ? rc.prizeTitle.trim().slice(0, 120)
              : store.raffleConfig.prizeTitle,
          prizeDescription:
            typeof rc.prizeDescription === 'string' && rc.prizeDescription.trim()
              ? rc.prizeDescription.trim().slice(0, 320)
              : store.raffleConfig.prizeDescription,
          topBuyersLimit:
            typeof rc.topBuyersLimit === 'number' && rc.topBuyersLimit >= 3 && rc.topBuyersLimit <= 50
              ? Math.round(rc.topBuyersLimit)
              : store.raffleConfig.topBuyersLimit,
          winners: Array.isArray(rc.winners) ? rc.winners.slice(0, 20) : store.raffleConfig.winners,
        };
      }
    }

    if (Array.isArray(incomingReviews)) {
      const existingReviewIds = new Set(store.reviews.map((r) => r.id));
      for (const rawR of incomingReviews.slice(0, 500)) {
        if (!rawR || typeof rawR !== 'object') continue;
        const r = rawR as Partial<StoreReviewRecord>;
        const id = typeof r.id === 'string' ? r.id.slice(0, 40) : '';
        const comment = typeof r.comment === 'string' ? r.comment.trim().slice(0, 500) : '';
        if (!id || !comment || existingReviewIds.has(id)) continue;
        store.reviews.push({
          id,
          userId: typeof r.userId === 'string' ? r.userId.slice(0, 40) : '',
          userName: typeof r.userName === 'string' ? r.userName.slice(0, 60) : 'Cliente',
          rating: Math.min(5, Math.max(1, Math.round(Number(r.rating || 5)))),
          comment,
          verifiedBuyer: Boolean(r.verifiedBuyer),
          createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 40) : new Date().toISOString(),
          updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt.slice(0, 40) : undefined,
        });
        existingReviewIds.add(id);
      }
    }

    if (Array.isArray(incomingAlerts)) {
      const byId = new Map<string, SecurityAlertRecord>();
      for (const a of incomingAlerts.slice(0, 200)) {
        if (!a || typeof a !== 'object') continue;
        const raw = a as Record<string, unknown>;
        const id = typeof raw.id === 'string' ? raw.id.slice(0, 48) : '';
        const title = typeof raw.title === 'string' ? raw.title.slice(0, 140) : '';
        if (!id || !title) continue;
        byId.set(id, {
          id,
          type:
            raw.type === 'ADMIN_WRONG_GOOGLE' ||
            raw.type === 'ADMIN_LOCKOUT' ||
            raw.type === 'ADMIN_RESET_ABUSE' ||
            raw.type === 'UNAUTHORIZED_ADMIN_PROBE'
              ? raw.type
              : 'ADMIN_LOGIN_FAILED',
          severity: raw.severity === 'CRÍTICO' ? 'CRÍTICO' : 'ALTO',
          title,
          details: typeof raw.details === 'string' ? raw.details.slice(0, 400) : '',
          ip: typeof raw.ip === 'string' ? raw.ip.slice(0, 64) : 'desconhecido',
          userAgent: typeof raw.userAgent === 'string' ? raw.userAgent.slice(0, 140) : '',
          attemptedEmail:
            typeof raw.attemptedEmail === 'string' ? raw.attemptedEmail.slice(0, 120) : undefined,
          endpoint: typeof raw.endpoint === 'string' ? raw.endpoint.slice(0, 120) : '/admin',
          createdAt:
            typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 40) : new Date().toISOString(),
          read: Boolean(raw.read),
          gmailSent: Boolean(raw.gmailSent),
        });
      }
      for (const existingAlert of store.securityAlerts) {
        byId.set(existingAlert.id, existingAlert);
      }
      store.securityAlerts = Array.from(byId.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 200);
    }

    if (incomingCurrencyConfig && typeof incomingCurrencyConfig === 'object') {
      store.currencyConfig = sanitizeCurrencyConfig({
        ...store.currencyConfig,
        ...(incomingCurrencyConfig as Record<string, unknown>),
      });
    }

    if (incomingAppPubConfig && typeof incomingAppPubConfig === 'object') {
      const pub = incomingAppPubConfig as Record<string, unknown>;
      if (typeof pub.androidPackageId === 'string' && /^[a-zA-Z0-9._-]{3,100}$/.test(pub.androidPackageId.trim())) {
        store.appPublishingConfig.androidPackageId = pub.androidPackageId.trim();
      }
      if (typeof pub.sha256Fingerprint === 'string' && (shouldForce || !store.appPublishingConfig.sha256Fingerprint)) {
        store.appPublishingConfig.sha256Fingerprint = pub.sha256Fingerprint.trim().slice(0, 600);
      }
      if (typeof pub.iosBundleId === 'string' && pub.iosBundleId.trim()) {
        store.appPublishingConfig.iosBundleId = pub.iosBundleId.trim().slice(0, 100);
      }
    }

    saveStore();
    const adminToken = (req as Request & { adminToken: string }).adminToken;
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      token: adminToken,
      orders: store.orders,
      banned: store.banned,
      products: store.products,
      users: buildAllCustomersForDashboard(),
      customers: buildAdminCustomerOverviews(),
      customerMessages: buildCustomerMessagesMap(),
      coupons: store.coupons,
      couponDiscountPercent: store.couponDiscountPercent,
      raffleConfig: store.raffleConfig,
      raffleShowcase: getPublicRaffleShowcase(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      reviews,
      reviewStats,
      ownerConfig: getEffectiveOwnerConfig(),
      currencyConfig: store.currencyConfig,
      appPublishingConfig: store.appPublishingConfig,
      ownerMessages: store.ownerMessages,
      securityAlerts: store.securityAlerts,
      securityAlertConfig: getPublicSecurityAlertConfig(),
      bannerConfig: store.bannerConfig,
      storeBanner: store.storeBanner,
      storeBackgroundUrl: store.storeBackgroundUrl,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/security-config', requireAdmin, (req, res) => {
    const { alertWhatsapp, alertEmail, callmebotApiKey, clearCallmebotKey, ntfyTopic } = req.body || {};
    if (typeof alertWhatsapp === 'string') {
      const digits = alertWhatsapp.replace(/\D/g, '').slice(0, 16);
      store.securityAlertConfig.alertWhatsapp = digits || OWNER_DEFAULT_WHATSAPP;
    }
    if (typeof alertEmail === 'string' && alertEmail.includes('@')) {
      store.securityAlertConfig.alertEmail = alertEmail.trim().toLowerCase().slice(0, 120);
    }
    if (clearCallmebotKey === true) {
      store.securityAlertConfig.callmebotApiKey = '';
    } else if (typeof callmebotApiKey === 'string' && callmebotApiKey.trim()) {
      store.securityAlertConfig.callmebotApiKey = callmebotApiKey.trim().slice(0, 80);
    }
    if (typeof ntfyTopic === 'string') {
      const cleanTopic = ntfyTopic.trim();
      if (cleanTopic && !/^[a-zA-Z0-9_-]{6,64}$/.test(cleanTopic)) {
        res.status(400).json({
          error: 'O canal ntfy deve ter 6 a 64 caracteres (apenas letras, números, _ ou -).',
        });
        return;
      }
      store.securityAlertConfig.ntfyTopic = cleanTopic;
    }
    saveStore();
    res.json({
      securityAlertConfig: getPublicSecurityAlertConfig(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.post('/api/admin/security-alerts/mark-read', requireAdmin, (req, res) => {
    const { alertId } = req.body || {};
    if (typeof alertId === 'string' && alertId) {
      const target = store.securityAlerts.find((a) => a.id === alertId);
      if (target) target.read = true;
    } else {
      for (const a of store.securityAlerts) a.read = true;
    }
    saveStore();
    res.json({ securityAlerts: store.securityAlerts, storeUpdatedAt: store.storeUpdatedAt });
  });

  app.post('/api/admin/security-alerts/test', requireAdmin, async (req, res) => {
    const alert = recordSecurityAlert(req, {
      type: 'ADMIN_LOGIN_FAILED',
      severity: 'ALTO',
      title: 'Teste de Alerta de Invasão — SHIGARAK SHOP',
      details:
        'Este é um teste manual do sistema de alertas automáticos de segurança do painel /admin.',
      forceDispatch: true,
    });
    await dispatchExternalSecurityAlert(alert);
    res.json({
      alert,
      securityAlerts: store.securityAlerts,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.post('/api/admin/security-alerts/send-gmail', requireAdmin, async (req, res) => {
    const gmailToken = String(req.headers['x-gmail-access-token'] || '').trim();
    if (!gmailToken) {
      res.status(401).json({
        error: 'Permissão do Gmail em falta. Autoriza o acesso Google/Gmail primeiro.',
      });
      return;
    }
    const { alertId } = req.body || {};
    const targetAlert =
      typeof alertId === 'string' && alertId
        ? store.securityAlerts.find((a) => a.id === alertId)
        : store.securityAlerts[0];
    if (!targetAlert) {
      res.status(404).json({ error: 'Alerta de segurança não encontrado.' });
      return;
    }
    const targetEmail = store.securityAlertConfig.alertEmail || OWNER_DEFAULT_EMAIL;
    const bodyText = [
      formatSecurityAlertBody(targetAlert),
      '',
      `WhatsApp do Dono: +${store.securityAlertConfig.alertWhatsapp || OWNER_DEFAULT_WHATSAPP}`,
      'Podes banir este invasor diretamente no separador "Segurança" ou "Banidos" do /SHIGARAK-SHOP/admin.',
    ].join('\n');

    try {
      const sent = await sendEmailViaGmailOAuth({
        gmailAccessToken: gmailToken,
        toEmail: targetEmail,
        subjectText: `🚨 ALERTA SHIGARAK SHOP: ${targetAlert.title}`,
        bodyText,
      });
      if (!sent.ok) {
        res.status(sent.status === 401 || sent.status === 403 ? 401 : 502).json({
          error:
            sent.status === 401 || sent.status === 403
              ? 'Sessão do Gmail expirada. Clica em "Ligar Google Drive / Gmail" para renovar.'
              : 'Falha ao enviar alerta pelo Gmail.',
        });
        return;
      }
      targetAlert.gmailSent = true;
      targetAlert.read = true;
      saveStore();
      res.json({
        ok: true,
        sentTo: targetEmail,
        securityAlerts: store.securityAlerts,
        storeUpdatedAt: store.storeUpdatedAt,
      });
    } catch {
      res.status(502).json({ error: 'Erro de rede ao contactar o Gmail.' });
    }
  });

  app.post('/api/admin/security-ips', requireAdmin, (req, res) => {
    const { ip, reason } = req.body || {};
    const cleanIp = normalizeClientIp(String(ip || ''));
    if (!cleanIp || cleanIp === 'unknown' || cleanIp.length > 64 || !/^[a-fA-F0-9.:-]+$/.test(cleanIp)) {
      res.status(400).json({ error: 'Indica um endereço IP válido para bloquear.' });
      return;
    }
    if (isLoopbackIp(cleanIp)) {
      res.status(400).json({ error: 'Não é permitido bloquear o IP local do servidor.' });
      return;
    }
    if (!store.blockedIps.some((b) => normalizeClientIp(b.ip) === cleanIp)) {
      store.blockedIps.unshift({
        id: `ipb_${crypto.randomUUID().slice(0, 8)}`,
        ip: cleanIp,
        reason: String(reason || 'Bloqueado manualmente pelo dono').trim().slice(0, 140),
        blockedAt: new Date().toISOString(),
        autoBlocked: false,
      });
      saveStore(false);
    }
    res.json({ blockedIps: store.blockedIps });
  });

  app.delete('/api/admin/security-ips/:ipId', requireAdmin, (req, res) => {
    const { ipId } = req.params;
    store.blockedIps = store.blockedIps.filter((b) => b.id !== ipId);
    saveStore(false);
    res.json({ blockedIps: store.blockedIps });
  });

  app.patch('/api/admin/config', requireAdmin, (req, res) => {
    const {
      whatsappNumber,
      multicaixaNumber,
      bankName,
      bankAccountNumber,
      iban,
      currencyConfig,
    } = req.body || {};
    if (typeof whatsappNumber === 'string') {
      store.ownerConfig.whatsappNumber = whatsappNumber.trim().slice(0, 40);
    }
    if (typeof multicaixaNumber === 'string') {
      store.ownerConfig.multicaixaNumber = multicaixaNumber.trim().slice(0, 40);
    }
    if (typeof bankName === 'string' && bankName.trim()) {
      store.ownerConfig.bankName = bankName.trim().slice(0, 40);
    }
    if (typeof bankAccountNumber === 'string' && bankAccountNumber.trim()) {
      store.ownerConfig.bankAccountNumber = bankAccountNumber.trim().slice(0, 40);
    }
    if (typeof iban === 'string') {
      store.ownerConfig.iban = iban.trim().slice(0, 60);
    }
    if (currencyConfig && typeof currencyConfig === 'object') {
      store.currencyConfig = sanitizeCurrencyConfig({
        ...store.currencyConfig,
        ...(currencyConfig as Record<string, unknown>),
      });
    }
    const alertActive = isUsdtRateAlertActive(store.currencyConfig.usdRateKz);
    if (alertActive) {
      const lastMsg = store.ownerMessages[store.ownerMessages.length - 1];
      const alreadyWarnedRecently =
        lastMsg?.role === 'bot' && lastMsg.text.includes(USDT_ALERT_MESSAGE);
      if (!alreadyWarnedRecently) {
        store.ownerMessages.push({
          id: `bot_fx_${crypto.randomUUID().slice(0, 8)}`,
          role: 'bot',
          text: `🚨 ALERTA P2P USDT (1 USD = ${store.currencyConfig.usdRateKz} Kz): ${USDT_ALERT_MESSAGE}!`,
          createdAt: new Date().toISOString(),
        });
      }
    }
    saveStore();
    res.json({
      ownerConfig: getEffectiveOwnerConfig(),
      currencyConfig: store.currencyConfig,
      usdtPriceWarning: alertActive ? USDT_ALERT_MESSAGE : null,
      ownerMessages: store.ownerMessages,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/publishing-config', requireAdmin, (req, res) => {
    const { androidPackageId, sha256Fingerprint, iosBundleId } = req.body || {};
    if (typeof androidPackageId === 'string') {
      const cleanPkg = androidPackageId.trim();
      if (!/^[a-zA-Z0-9._-]{3,100}$/.test(cleanPkg)) {
        res.status(400).json({
          error: 'ID de Pacote Android inválido (ex: com.shigarakshop.app).',
        });
        return;
      }
      store.appPublishingConfig.androidPackageId = cleanPkg;
    }
    if (typeof sha256Fingerprint === 'string') {
      store.appPublishingConfig.sha256Fingerprint = sha256Fingerprint.trim().slice(0, 600);
    }
    if (typeof iosBundleId === 'string' && iosBundleId.trim()) {
      store.appPublishingConfig.iosBundleId = iosBundleId.trim().slice(0, 100);
    }
    saveStore();
    res.json({
      appPublishingConfig: store.appPublishingConfig,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.get('/api/admin/twa-manifest', requireAdmin, (req, res) => {
    const appOrigin = resolveSafeAppOrigin(req);
    const hostOnly = appOrigin.replace(/^https?:\/\//i, '');
    const pkg = store.appPublishingConfig.androidPackageId || DEFAULT_APP_PUBLISHING_CONFIG.androidPackageId;
    const twa = {
      packageId: pkg,
      host: hostOnly,
      name: 'SHIGARAK SHOP — Recargas Free Fire',
      launcherName: 'SHIGARAK SHOP',
      display: 'standalone',
      themeColor: '#0284C7',
      navigationColor: '#070D19',
      navigationColorDark: '#070D19',
      navigationDividerColor: '#070D19',
      navigationDividerColorDark: '#070D19',
      backgroundColor: '#070D19',
      enableNotifications: true,
      startUrl: STORE_BRAND_PATH,
      iconUrl: `${appOrigin}/pwa-512x512.png`,
      maskableIconUrl: `${appOrigin}/pwa-512x512.png`,
      monochromeIconUrl: `${appOrigin}/pwa-192x192.png`,
      appVersionName: '1.0.0',
      appVersionCode: 1,
      shortcuts: [
        {
          name: 'Comprar Diamantes',
          shortName: 'Diamantes',
          url: STORE_BRAND_PATH,
          chosenIconUrl: `${appOrigin}/pwa-192x192.png`,
        },
      ],
      generatorApp: 'SHIGARAK SHOP Publishing Config',
      webManifestUrl: `${appOrigin}/manifest.webmanifest`,
      fallbackType: 'customtabs',
      enableSiteSettingsShortcut: true,
      isChromeOSOnly: false,
      orientation: 'portrait',
    };
    res.setHeader('Content-Disposition', 'attachment; filename="twa-manifest.json"');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.send(JSON.stringify(twa, null, 2));
  });

  app.patch('/api/admin/orders/:orderId', requireAdmin, (req, res) => {
    const { orderId } = req.params;
    const { status } = req.body || {};
    const order = store.orders.find((o) => o.id.toUpperCase() === orderId.toUpperCase());
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    if (status !== 'VENDIDA' && status !== 'PENDENTE' && status !== 'CANCELADA') {
      res.status(400).json({ error: 'Estado inválido.' });
      return;
    }
    order.status = status;
    if (status === 'VENDIDA') {
      order.approvedAt = order.approvedAt || new Date().toISOString();
    } else {
      order.approvedAt = undefined;
    }
    saveStore();
    res.json({
      order,
      orders: store.orders,
      customers: buildAdminCustomerOverviews(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      raffleShowcase: getPublicRaffleShowcase(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner can remove any order from Vendas/Vendidos list at any time
  app.delete('/api/admin/orders/:orderId', requireAdmin, (req, res) => {
    const { orderId } = req.params;
    const before = store.orders.length;
    store.orders = store.orders.filter((o) => o.id.toUpperCase() !== orderId.toUpperCase());
    if (store.orders.length === before) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    saveStore();
    res.json({
      orders: store.orders,
      customers: buildAdminCustomerOverviews(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      raffleShowcase: getPublicRaffleShowcase(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner confirms points (1-3 pts or custom) on a customer's order -> auto-issues coupon & bot DM at 10 pts
  app.post('/api/admin/orders/:orderId/confirm-points', requireAdmin, (req, res) => {
    const { orderId } = req.params;
    const { points } = req.body || {};
    const order = store.orders.find((o) => o.id.toUpperCase() === orderId.toUpperCase());
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }

    const result = confirmOrderPoints({
      order,
      customPoints: typeof points === 'number' ? points : Number(points),
      confirmedBy: 'owner',
      markSoldIfPending: true,
    });

    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    saveStore();
    res.json({
      order,
      orders: store.orders,
      pointsAwarded: result.pointsAwarded,
      newPoints: result.newPoints,
      issuedCoupons: result.newCouponsIssued || [],
      coupons: store.coupons,
      customers: buildAdminCustomerOverviews(),
      users: buildAllCustomersForDashboard(),
      customerMessages: buildCustomerMessagesMap(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      raffleShowcase: getPublicRaffleShowcase(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner grants/confirms loyalty points directly on a customer account
  app.post('/api/admin/users/:userId/points', requireAdmin, (req, res) => {
    const { userId } = req.params;
    const { points, reason } = req.body || {};
    const numPoints = Math.round(Number(points || 0));
    if (!Number.isFinite(numPoints) || numPoints < 1 || numPoints > 20) {
      res.status(400).json({ error: 'Indica entre 1 e 20 pontos para atribuir ao cliente.' });
      return;
    }

    const credit = creditCustomerPointsAndIssueCoupons({
      userId,
      pointsToAdd: numPoints,
      sourceLabel: String(reason || 'Confirmação direta do dono').trim().slice(0, 80),
      awardedBy: 'owner',
    });

    if (!credit.found) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }

    saveStore();
    res.json({
      pointsAwarded: numPoints,
      newPoints: credit.newPoints,
      issuedCoupons: credit.newCouponsIssued,
      coupons: store.coupons,
      customers: buildAdminCustomerOverviews(),
      users: buildAllCustomersForDashboard(),
      customerMessages: buildCustomerMessagesMap(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Loyalty discount % & Year-End Raffle settings
  app.patch('/api/admin/loyalty-config', requireAdmin, (req, res) => {
    const { couponDiscountPercent, raffleConfig } = req.body || {};
    if (couponDiscountPercent !== undefined) {
      const pct = Math.round(Number(couponDiscountPercent));
      if (!Number.isFinite(pct) || pct < 5 || pct > 80) {
        res.status(400).json({ error: 'A percentagem do cupom deve estar entre 5% e 80%.' });
        return;
      }
      store.couponDiscountPercent = pct;
    }

    if (raffleConfig && typeof raffleConfig === 'object') {
      if (typeof raffleConfig.enabled === 'boolean') {
        store.raffleConfig.enabled = raffleConfig.enabled;
      }
      if (raffleConfig.year !== undefined) {
        const y = Math.round(Number(raffleConfig.year));
        if (Number.isFinite(y) && y >= 2024 && y <= 2035) {
          store.raffleConfig.year = y;
        }
      }
      if (typeof raffleConfig.prizeTitle === 'string' && raffleConfig.prizeTitle.trim()) {
        store.raffleConfig.prizeTitle = raffleConfig.prizeTitle.trim().slice(0, 120);
      }
      if (typeof raffleConfig.prizeDescription === 'string' && raffleConfig.prizeDescription.trim()) {
        store.raffleConfig.prizeDescription = raffleConfig.prizeDescription.trim().slice(0, 320);
      }
      if (raffleConfig.topBuyersLimit !== undefined) {
        const lim = Math.round(Number(raffleConfig.topBuyersLimit));
        if (Number.isFinite(lim) && lim >= 3 && lim <= 50) {
          store.raffleConfig.topBuyersLimit = lim;
        }
      }
    }

    saveStore();
    res.json({
      couponDiscountPercent: store.couponDiscountPercent,
      raffleConfig: store.raffleConfig,
      raffleShowcase: getPublicRaffleShowcase(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Draw official Year-End Top-Buyers Raffle Winner
  app.post('/api/admin/raffle/draw', requireAdmin, (_req, res) => {
    const draw = drawYearEndRaffleWinner();
    if (!draw.ok || !draw.winner) {
      res.status(400).json({ error: draw.error || 'Não foi possível realizar o sorteio.' });
      return;
    }
    saveStore();
    res.json({
      winner: draw.winner,
      raffleConfig: store.raffleConfig,
      raffleShowcase: getPublicRaffleShowcase(),
      adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
      customerMessages: buildCustomerMessagesMap(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner moderates/deletes a review
  app.delete('/api/admin/reviews/:reviewId', requireAdmin, (req, res) => {
    const { reviewId } = req.params;
    const before = store.reviews.length;
    store.reviews = store.reviews.filter((r) => r.id !== reviewId);
    if (store.reviews.length === before) {
      res.status(404).json({ error: 'Avaliação não encontrada.' });
      return;
    }
    if (!Array.isArray(store.deletedReviewIds)) store.deletedReviewIds = [];
    store.deletedReviewIds.push(reviewId);
    saveStore();
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      reviews,
      reviewStats,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Trigger SHIGA BOT automatic offensive review moderation sweep
  app.post('/api/admin/reviews/moderate', requireAdmin, async (_req, res) => {
    const removedCount = await sweepOffensiveReviews();
    const { reviews, reviewStats } = getPublicReviewStatsAndList();
    res.json({
      removedCount,
      reviews,
      reviewStats,
      ownerMessages: store.ownerMessages,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/users/:userId/trust', requireAdmin, (req, res) => {
    const { userId } = req.params;
    const { trustTag, ownerNote } = req.body || {};
    const userTarget = store.users.find((u) => u.id === userId);
    const bucketTarget = !userTarget
      ? Object.values(store.restoredCustomerData).find((b) => b.id === userId)
      : undefined;

    if (!userTarget && !bucketTarget) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }

    if (trustTag !== undefined) {
      if (trustTag !== 'AUTO' && trustTag !== 'LEAL' && trustTag !== 'BURLADOR') {
        res.status(400).json({ error: 'Classificação inválida.' });
        return;
      }
      if (userTarget) userTarget.trustTag = trustTag;
      if (bucketTarget) bucketTarget.trustTag = trustTag;
    }

    if (typeof ownerNote === 'string') {
      const cleanNote = ownerNote.trim().slice(0, 300);
      if (userTarget) userTarget.ownerNote = cleanNote;
      if (bucketTarget) bucketTarget.ownerNote = cleanNote;
    }

    saveStore();
    res.json({
      users: buildAllCustomersForDashboard(),
      customers: buildAdminCustomerOverviews(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner removes a customer from the customer directory while keeping historical sales intact in Vendas
  app.delete('/api/admin/users/:userId', requireAdmin, (req, res) => {
    const { userId } = req.params;
    let removed = false;
    const matchedUser = store.users.find((u) => u.id === userId);
    if (matchedUser) {
      store.users = store.users.filter((u) => u.id !== userId);
      delete store.restoredCustomerData[matchedUser.email.toLowerCase()];
      removed = true;
    }
    for (const [emailKey, bucket] of Object.entries(store.restoredCustomerData)) {
      if (bucket.id === userId) {
        delete store.restoredCustomerData[emailKey];
        removed = true;
      }
    }
    if (!removed) {
      res.status(404).json({ error: 'Cliente não encontrado.' });
      return;
    }
    delete store.messages[userId];
    for (const [sessToken, sess] of Object.entries(store.sessions)) {
      if (sess.sub === userId && sess.role === 'user') {
        delete store.sessions[sessToken];
      }
    }
    saveStore();
    res.json({
      users: buildAllCustomersForDashboard(),
      customers: buildAdminCustomerOverviews(),
      customerMessages: buildCustomerMessagesMap(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner removes/revokes any loyalty coupon at any time
  app.delete('/api/admin/coupons/:couponId', requireAdmin, (req, res) => {
    const { couponId } = req.params;
    const before = store.coupons.length;
    store.coupons = store.coupons.filter((c) => c.id !== couponId);
    if (store.coupons.length === before) {
      res.status(404).json({ error: 'Cupom não encontrado.' });
      return;
    }
    saveStore();
    res.json({
      coupons: store.coupons,
      customers: buildAdminCustomerOverviews(),
      users: buildAllCustomersForDashboard(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.post('/api/admin/products', requireAdmin, (req, res) => {
    const {
      name,
      shortLabel,
      category,
      tab,
      priceKz,
      achigamePriceKz,
      bonusText,
      description,
      imageType,
      isBestSeller,
      imageBase64,
      imageMimeType,
    } = req.body || {};
    const cleanName = String(name || '').trim().slice(0, 80);
    const numPrice = Math.round(Number(priceKz || 0));
    if (!cleanName || !Number.isFinite(numPrice) || numPrice <= 0) {
      res.status(400).json({ error: 'Indica o nome do produto e um preço em Kz maior que zero.' });
      return;
    }
    const rawOld = Math.round(Number(achigamePriceKz || 0));
    const finalOldPrice = Number.isFinite(rawOld) && rawOld >= numPrice ? rawOld : Math.round(numPrice * 1.15);

    let customImageUrl: string | undefined;
    if (typeof imageBase64 === 'string' && imageBase64.trim()) {
      try {
        const saved = saveBase64Media({
          base64: imageBase64,
          mimeType: String(imageMimeType || 'image/jpeg'),
          kind: 'image',
          name: `${cleanName.slice(0, 30)}.jpg`,
        });
        customImageUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }

    const newProduct: ProductItem = {
      id: `prod_${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName,
      shortLabel: String(shortLabel || cleanName).trim().slice(0, 80),
      category: category === 'assinatura' || category === 'evento' ? category : 'diamantes',
      tab: tab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
      priceKz: numPrice,
      achigamePriceKz: finalOldPrice,
      isBestSeller: Boolean(isBestSeller),
      bonusText: typeof bonusText === 'string' && bonusText.trim() ? bonusText.trim().slice(0, 60) : undefined,
      description:
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 300)
          : `Entrega em 5 min via ID com pagamento Multicaixa Express / PayPay na SHIGARAK SHOP.`,
      imageType: imageType === 'pass' ? 'pass' : 'diamonds',
      customImageUrl,
    };

    store.products.unshift(newProduct);
    saveStore();
    res.json({
      product: newProduct,
      products: store.products,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/products/:productId', requireAdmin, (req, res) => {
    const { productId } = req.params;
    const {
      name,
      shortLabel,
      description,
      category,
      tab,
      priceKz,
      achigamePriceKz,
      bonusText,
      isBestSeller,
      imageType,
      imageBase64,
      imageMimeType,
      clearCustomImage,
    } = req.body || {};
    const product = store.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    if (typeof name === 'string' && name.trim()) {
      product.name = name.trim().slice(0, 80);
    }
    if (typeof shortLabel === 'string' && shortLabel.trim()) {
      product.shortLabel = shortLabel.trim().slice(0, 80);
    }
    if (typeof description === 'string' && description.trim()) {
      product.description = description.trim().slice(0, 300);
    }
    if (category === 'diamantes' || category === 'assinatura' || category === 'evento') {
      product.category = category;
    }
    if (tab === 'COMPRAR' || tab === 'EVENTO') {
      product.tab = tab;
    }
    if (typeof priceKz === 'number' && Number.isFinite(priceKz) && priceKz > 0) {
      product.priceKz = Math.round(priceKz);
    }
    if (typeof achigamePriceKz === 'number' && Number.isFinite(achigamePriceKz) && achigamePriceKz > 0) {
      product.achigamePriceKz = Math.round(achigamePriceKz);
    }
    if (typeof bonusText === 'string') {
      product.bonusText = bonusText.trim() ? bonusText.trim().slice(0, 60) : undefined;
    }
    if (typeof isBestSeller === 'boolean') {
      product.isBestSeller = isBestSeller;
    }
    if (imageType === 'diamonds' || imageType === 'pass') {
      product.imageType = imageType;
    }
    if (clearCustomImage === true) {
      product.customImageUrl = undefined;
    } else if (typeof imageBase64 === 'string' && imageBase64.trim()) {
      try {
        const saved = saveBase64Media({
          base64: imageBase64,
          mimeType: String(imageMimeType || 'image/jpeg'),
          kind: 'image',
          name: `${product.name.slice(0, 30)}.jpg`,
        });
        product.customImageUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }
    saveStore();
    res.json({ product, products: store.products, storeUpdatedAt: store.storeUpdatedAt });
  });

  app.delete('/api/admin/products/:productId', requireAdmin, (req, res) => {
    const { productId } = req.params;
    if (store.products.length <= 1) {
      res.status(400).json({ error: 'A loja precisa de manter pelo menos 1 produto ativo.' });
      return;
    }
    const before = store.products.length;
    store.products = store.products.filter((p) => p.id !== productId);
    if (store.products.length === before) {
      res.status(404).json({ error: 'Produto não encontrado.' });
      return;
    }
    saveStore();
    res.json({ products: store.products, storeUpdatedAt: store.storeUpdatedAt });
  });

  app.patch('/api/admin/banner', requireAdmin, (req, res) => {
    const {
      enabled,
      badge,
      title,
      subtitle,
      ctaText,
      targetTab,
      eventTag,
      imageUrl,
      imageBase64,
      imageMimeType,
    } = req.body || {};

    let nextImageUrl = store.bannerConfig.imageUrl;
    if (typeof imageBase64 === 'string' && imageBase64.trim()) {
      try {
        const saved = saveBase64Media({
          base64: imageBase64,
          mimeType: String(imageMimeType || 'image/jpeg'),
          kind: 'image',
          name: `banner-${Date.now()}.jpg`,
        });
        nextImageUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    } else if (typeof imageUrl === 'string' && imageUrl.trim()) {
      const safe = sanitizeSafeMediaOrPresetUrl(imageUrl);
      if (!safe) {
        res.status(400).json({ error: 'Imagem de banner inválida.' });
        return;
      }
      nextImageUrl = safe;
    }

    store.bannerConfig = {
      enabled: typeof enabled === 'boolean' ? enabled : store.bannerConfig.enabled,
      badge:
        typeof badge === 'string' && badge.trim()
          ? badge.trim().slice(0, 80)
          : store.bannerConfig.badge,
      title:
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 140)
          : store.bannerConfig.title,
      subtitle:
        typeof subtitle === 'string' && subtitle.trim()
          ? subtitle.trim().slice(0, 320)
          : store.bannerConfig.subtitle,
      ctaText:
        typeof ctaText === 'string' && ctaText.trim()
          ? ctaText.trim().slice(0, 50)
          : store.bannerConfig.ctaText,
      targetTab: targetTab === 'COMPRAR' ? 'COMPRAR' : targetTab === 'EVENTO' ? 'EVENTO' : store.bannerConfig.targetTab,
      eventTag:
        typeof eventTag === 'string' ? eventTag.trim().slice(0, 80) : store.bannerConfig.eventTag,
      imageUrl: nextImageUrl,
      updatedAt: new Date().toISOString(),
    };

    saveStore();
    res.json({
      bannerConfig: store.bannerConfig,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/store-banner', requireAdmin, (req, res) => {
    const {
      enabled,
      badge,
      title,
      subtitle,
      ctaText,
      targetTab,
      eventTag,
      imageUrl,
      imageBase64,
      imageMimeType,
    } = req.body || {};

    let nextImageUrl = store.storeBanner.imageUrl;
    if (typeof imageBase64 === 'string' && imageBase64.trim()) {
      try {
        const saved = saveBase64Media({
          base64: imageBase64,
          mimeType: String(imageMimeType || 'image/jpeg'),
          kind: 'image',
          name: `store-banner-${Date.now()}.jpg`,
        });
        nextImageUrl = saved.url;
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    } else if (typeof imageUrl === 'string' && imageUrl.trim()) {
      const safe = sanitizeSafeMediaOrPresetUrl(imageUrl);
      if (!safe) {
        res.status(400).json({ error: 'Imagem do banner da loja inválida.' });
        return;
      }
      nextImageUrl = safe;
    }

    store.storeBanner = {
      enabled: typeof enabled === 'boolean' ? enabled : store.storeBanner.enabled,
      badge:
        typeof badge === 'string' && badge.trim()
          ? badge.trim().slice(0, 80)
          : store.storeBanner.badge,
      title:
        typeof title === 'string' && title.trim()
          ? title.trim().slice(0, 140)
          : store.storeBanner.title,
      subtitle:
        typeof subtitle === 'string' && subtitle.trim()
          ? subtitle.trim().slice(0, 320)
          : store.storeBanner.subtitle,
      ctaText:
        typeof ctaText === 'string' && ctaText.trim()
          ? ctaText.trim().slice(0, 50)
          : store.storeBanner.ctaText,
      targetTab: targetTab === 'EVENTO' ? 'EVENTO' : targetTab === 'COMPRAR' ? 'COMPRAR' : store.storeBanner.targetTab,
      eventTag:
        typeof eventTag === 'string' ? eventTag.trim().slice(0, 80) : store.storeBanner.eventTag,
      imageUrl: nextImageUrl,
      updatedAt: new Date().toISOString(),
    };

    saveStore();
    res.json({
      storeBanner: store.storeBanner,
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.post('/api/admin/banner/generate-text', requireAdmin, async (req, res) => {
    const { eventPrompt, imageUrl, imageBase64, imageMimeType, target } = req.body || {};
    const promptText = String(eventPrompt || '').trim().slice(0, 260);
    const isStoreBannerTarget = target === 'store';
    try {
      const ai = getGeminiClient();
      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

      if (typeof imageBase64 === 'string' && imageBase64.trim()) {
        const cleanB64 = imageBase64.includes(',') ? imageBase64.split(',')[1] : imageBase64;
        parts.push({
          inlineData: {
            mimeType: String(imageMimeType || 'image/jpeg').split(';')[0],
            data: cleanB64,
          },
        });
      } else {
        const fallbackImg = isStoreBannerTarget ? store.storeBanner.imageUrl : store.bannerConfig.imageUrl;
        const inlinePart = readLocalImageInlinePart(
          typeof imageUrl === 'string' ? imageUrl : fallbackImg
        );
        if (inlinePart) parts.push(inlinePart);
      }

      const catalogSummary = store.products
        .slice(0, 10)
        .map((p) => `${p.name}: ${p.priceKz} Kz`)
        .join(', ');

      parts.push({
        text: isStoreBannerTarget
          ? `Cria o texto institucional de impacto para o Banner Principal da Loja SHIGARAK SHOP (${STORE_COMPARISON_TITLE} - Recargas Free Fire).\nTema pedido pelo dono: "${promptText || 'SHIGARAK SHOP — A Loja Mais Barata e Rápida de Angola'}".\nProdutos atuais: ${catalogSummary}.\nAnalisa a imagem anexa (se houver) e cria um título curto e elegante que encaixe perfeitamente em ecrãs móveis.`
          : `Cria o texto perfeito para o Banner de Evento no topo da loja SHIGARAK SHOP (${STORE_COMPARISON_TITLE} - Recargas Free Fire).\nEvento ou feriado pedido pelo dono: "${promptText || 'Promoção Especial Free Fire e Diamantes em Evento'}".\nProdutos atuais: ${catalogSummary}.\nAnalisa a imagem anexa (se houver) e combina as cores/clima da imagem com o evento em português natural de Angola, curto e atrativo para caber perfeitamente no banner.`,
      });

      interface GeneratedBannerCopy {
        badge?: string;
        title?: string;
        subtitle?: string;
        ctaText?: string;
        targetTab?: 'EVENTO' | 'COMPRAR';
        eventTag?: string;
      }

      const generated = await generateGeminiJsonWithRetry<GeneratedBannerCopy>({
        ai,
        parts,
        systemInstruction:
          'És o diretor criativo da SHIGARAK SHOP (Angola). Gera textos curtos, impactantes e reais que combinam com a imagem do banner e o evento de Free Fire, sem inventar preços falsos.',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            badge: { type: Type.STRING, description: 'Etiqueta curta em maiúsculas (máx 40 chars), ex: EVENTO ESPECIAL · SHIGARAK SHOP' },
            title: { type: Type.STRING, description: 'Título principal atrativo do banner (máx 75 chars)' },
            subtitle: { type: Type.STRING, description: 'Descrição curta de 1 a 2 frases combinando imagem e evento (máx 180 chars)' },
            ctaText: { type: Type.STRING, description: 'Texto do botão principal (máx 28 chars), ex: Ver Pacotes do Evento' },
            targetTab: { type: Type.STRING, description: 'EVENTO ou COMPRAR' },
            eventTag: { type: Type.STRING, description: 'Nome curto do evento (máx 40 chars)' },
          },
          required: ['badge', 'title', 'subtitle', 'ctaText', 'targetTab'],
        },
        fallback: () => ({
          badge: 'EVENTO ESPECIAL · SHIGARAK SHOP',
          title: promptText || 'Promoção Especial Free Fire na SHIGARAK SHOP',
          subtitle:
            'Aproveita os melhores pacotes de diamantes e passes de Angola com entrega rápida via UID e atendimento direto no WhatsApp.',
          ctaText: 'Ver Pacotes do Evento',
          targetTab: 'EVENTO',
        }),
      });

      res.json({
        badge: (generated.badge || 'EVENTO · SHIGARAK SHOP').slice(0, 80),
        title: (generated.title || 'Evento Especial SHIGARAK SHOP').slice(0, 140),
        subtitle: (generated.subtitle || '').slice(0, 320),
        ctaText: (generated.ctaText || 'Ver Pacotes do Evento').slice(0, 50),
        targetTab: generated.targetTab === 'COMPRAR' ? 'COMPRAR' : 'EVENTO',
        eventTag: (generated.eventTag || promptText || 'Evento Free Fire').slice(0, 80),
      });
    } catch (err) {
      res.status(502).json({ error: formatGeminiErrorMessage(err) });
    }
  });

  app.post('/api/admin/bot/analyze', requireAdmin, async (req, res) => {
    try {
      const { language, mode } = req.body || {};
      const ai = getGeminiClient();
      const soldOrders = store.orders.filter((o) => o.status === 'VENDIDA');
      const pendingOrders = store.orders.filter((o) => o.status === 'PENDENTE');
      const totalRevenue = soldOrders.reduce((sum, o) => sum + o.priceKz, 0);
      const customers = buildAdminCustomerOverviews();
      const productSalesCount: Record<string, number> = {};
      for (const o of soldOrders) {
        productSalesCount[o.productName] = (productSalesCount[o.productName] || 0) + 1;
      }

      const cc = store.currencyConfig;
      const summary = [
        `Total vendas confirmadas (VENDIDA): ${soldOrders.length} (${totalRevenue} Kz)`,
        `Pedidos pendentes: ${pendingOrders.length}`,
        `Clientes registados: ${customers.length} (Leais: ${customers.filter((c) => c.computedStatus === 'LEAL').length}, Burladores/Banidos: ${customers.filter((c) => c.computedStatus === 'BURLADOR' || c.isBanned).length})`,
        `Câmbios ativos com proteção (+${cc.internationalFeePercent}% depósito internacional): 1 USD=${cc.usdRateKz} Kz | 1 EUR=${cc.eurRateKz} Kz | 1 BRL=${cc.brlRateKz} Kz | 1 MZN=${cc.mznRateKz} Kz`,
        `Produtos da SHIGARAK SHOP: ${store.products.map((p) => `${p.name}: ${p.priceKz} Kz / ${formatPriceByRegion(p.priceKz, 'Outro', cc, p.internationalPrices)} (Mercado ${p.achigamePriceKz} Kz, vendas=${productSalesCount[p.name] || 0})`).join('; ')}`,
        `Banner atual: ${store.bannerConfig.title} (${store.bannerConfig.enabled ? 'Ativo' : 'Oculto'})`,
        mode === 'rivals' ? 'FOCO EXTRA: Comparar preços das lojas rivais de Free Fire (Angola, Brasil, Portugal, global) e dar estratégias para ganhar mais clientes.' : '',
      ]
        .filter(Boolean)
        .join('\n');

      const result = await analyzeRivalsAndBusinessWithGrounding({
        ai,
        summary,
        language: typeof language === 'string' ? language : undefined,
      });

      res.json(result);
    } catch (err) {
      res.status(502).json({ error: formatGeminiErrorMessage(err) });
    }
  });

  app.post('/api/admin/tts', requireAdmin, async (req, res) => {
    const { text, voiceName, language } = req.body || {};
    const chosenLang = String(language || 'Português (Angola)').slice(0, 80);
    const spokenText = prepareTextForSpeech(String(text || ''), chosenLang);
    if (!spokenText) {
      res.status(400).json({ error: 'Texto vazio para falar.' });
      return;
    }
    const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
    const chosenVoice = allowedVoices.has(String(voiceName || '')) ? String(voiceName) : 'Kore';

    try {
      const base64Audio = await generateSpeechWavCached({
        spokenText,
        voiceName: chosenVoice,
        chosenLang,
        tonePrefix: 'Crisp, intelligent, direct human assistant',
      });
      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      res.status(502).json({ error: formatGeminiErrorMessage(err) });
    }
  });

  app.post('/api/admin/tts/stream', requireAdmin, async (req, res) => {
    const { text, voiceName, language } = req.body || {};
    const chosenLang = String(language || 'Português (Angola)').slice(0, 80);
    const spokenText = prepareTextForSpeech(String(text || ''), chosenLang);
    if (!spokenText) {
      res.status(400).json({ error: 'Texto vazio para falar.' });
      return;
    }
    const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
    const chosenVoice = allowedVoices.has(String(voiceName || '')) ? String(voiceName) : 'Kore';

    try {
      await streamSpeechPcmResponse({
        res,
        spokenText,
        voiceName: chosenVoice,
        chosenLang,
        tonePrefix: 'Crisp, intelligent, direct human assistant',
      });
    } catch (err) {
      if (!res.headersSent) {
        res.status(502).json({ error: formatGeminiErrorMessage(err) });
      } else {
        res.end();
      }
    }
  });

  app.post('/api/admin/ban', requireAdmin, (req, res) => {
    const { identifier, uid, email, reason } = req.body || {};
    const cleanId = String(identifier || email || uid || '').trim();
    if (!cleanId) {
      res.status(400).json({ error: 'Indica o email, UID ou nome do cliente a banir.' });
      return;
    }
    const entry: BannedEntry = {
      id: `ban_${crypto.randomUUID().slice(0, 8)}`,
      identifier: cleanId,
      uid: uid ? String(uid).trim() : /^\d{5,}$/.test(cleanId) ? cleanId : undefined,
      email: email ? String(email).trim().toLowerCase() : cleanId.includes('@') ? cleanId.toLowerCase() : undefined,
      reason: String(reason || 'Banido pelo dono').trim().slice(0, 120),
      bannedAt: new Date().toISOString(),
    };
    store.banned.unshift(entry);
    saveStore();
    res.json({
      banned: store.banned,
      customers: buildAdminCustomerOverviews(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.patch('/api/admin/ban/:banId', requireAdmin, (req, res) => {
    const { banId } = req.params;
    const { identifier, uid, email, reason } = req.body || {};
    const entry = store.banned.find((b) => b.id === banId);
    if (!entry) {
      res.status(404).json({ error: 'Registo de banimento não encontrado.' });
      return;
    }
    if (typeof identifier === 'string' && identifier.trim()) {
      entry.identifier = identifier.trim().slice(0, 120);
    }
    if (typeof uid === 'string') {
      entry.uid = uid.trim() || undefined;
    }
    if (typeof email === 'string') {
      entry.email = email.trim().toLowerCase() || undefined;
    }
    if (typeof reason === 'string' && reason.trim()) {
      entry.reason = reason.trim().slice(0, 120);
    }
    saveStore();
    res.json({
      banned: store.banned,
      customers: buildAdminCustomerOverviews(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  app.delete('/api/admin/ban/:banId', requireAdmin, (req, res) => {
    const { banId } = req.params;
    store.banned = store.banned.filter((b) => b.id !== banId);
    saveStore();
    res.json({
      banned: store.banned,
      customers: buildAdminCustomerOverviews(),
      storeUpdatedAt: store.storeUpdatedAt,
    });
  });

  // Owner Bot (Text, Voice Command, Audio, Photo -> executes exclusive owner commands in ANY language + Open Web Intelligence)
  app.post('/api/admin/bot', requireAdmin, async (req, res) => {
    const { text, attachment, language, permissions, wantAudio, voiceName: reqVoiceName } = req.body || {};
    const ownerPerms = sanitizeOwnerBotPermissions(permissions);
    const ownerText = String(text || '').trim();
    if (!ownerText && !attachment?.base64) {
      res.status(400).json({ error: 'Envia uma ordem por texto, voz, áudio ou foto.' });
      return;
    }

    const requestedLang =
      typeof language === 'string' && language.trim()
        ? language.trim().slice(0, 80)
        : 'Automático (Detetar idioma)';
    const isAutoLang =
      requestedLang.toLowerCase().startsWith('automático') ||
      requestedLang.toLowerCase().startsWith('automatico') ||
      requestedLang.toLowerCase().startsWith('outro idioma');

    let savedAttachment: ChatAttachment | undefined;
    if (attachment?.base64) {
      try {
        savedAttachment = saveBase64Media({
          base64: String(attachment.base64),
          mimeType: String(attachment.mimeType || (attachment.kind === 'audio' ? 'audio/webm' : 'image/jpeg')),
          kind: attachment.kind === 'audio' ? 'audio' : 'image',
          name: String(attachment.name || (attachment.kind === 'audio' ? 'owner_audio.webm' : 'owner_foto.jpg')),
        });
      } catch (err) {
        res.status(400).json({ error: (err as Error).message });
        return;
      }
    }

    const ownerMsg: OwnerBotMessage = {
      id: `own_${crypto.randomUUID().slice(0, 8)}`,
      role: 'owner',
      text:
        ownerText ||
        (savedAttachment?.kind === 'audio' ? '[Áudio do dono]' : '[Foto do dono]'),
      attachments: savedAttachment ? [savedAttachment] : undefined,
      createdAt: new Date().toISOString(),
    };
    store.ownerMessages.push(ownerMsg);

    try {
      const ai = getGeminiClient();

      const ordersSnapshot = store.orders
        .slice(0, 30)
        .map(
          (o) =>
            `${o.id}: ${o.productName} (${o.priceKz} Kz) | UID ${o.uid} | Cliente ${o.userName} (${o.userEmail}) | ${o.paymentMethod} | Estado: ${o.status} | Pontos: ${o.pointsConfirmed ? `CONFIRMADO (+${o.pointsAwarded} pt)` : `POR CONFIRMAR (sugerido ${calculateSuggestedOrderPoints(o.priceKz)} pt)`}`
        )
        .join('\n');

      const bannedSnapshot = store.banned
        .map((b) => `${b.id}: ${b.identifier} (UID: ${b.uid || '-'}, Email: ${b.email || '-'}) - ${b.reason}`)
        .join('\n');

      const inventorySnapshot = store.products
        .map(
          (p) =>
            `${p.id}: ${p.name} = ${p.priceKz} Kz (${formatPriceByRegion(p.priceKz, 'Outro', store.currencyConfig, p.internationalPrices)} | ${formatPriceByRegion(p.priceKz, 'Brasil', store.currencyConfig, p.internationalPrices)} | ${formatPriceByRegion(p.priceKz, 'Portugal', store.currencyConfig, p.internationalPrices)} | Mercado ${p.achigamePriceKz} Kz)`
        )
        .join('\n');

      const cc = store.currencyConfig;
      const customersSnapshot = buildAdminCustomerOverviews()
        .slice(0, 40)
        .map(
          (c) =>
            `${c.name} (${c.email}) | UID: ${c.defaultUid || '-'} | Pontos: ${c.loyaltyPoints || 0}/${LOYALTY_POINTS_TARGET} (Total ${c.totalPointsEarned || 0} pts, Cupons ativos: ${c.activeCouponsCount || 0}) | Estado: ${c.computedStatus} | Vendidas: ${c.soldOrdersCount} (${c.totalSpentKz} Kz) | SMS: ${c.messagesCount}${c.ownerNote ? ` | Nota: ${c.ownerNote}` : ''}`
        )
        .join('\n');

      const ownerLanguageRule = isAutoLang
        ? 'IDIOMA: Deteta o idioma em que o dono falou/escreveu (qualquer idioma do mundo) e responde em replyText nesse mesmo idioma. Se não der para distinguir, usa Português de Angola.'
        : `IDIOMA OBRIGATÓRIO: Responde replyText EXCLUSIVAMENTE em "${requestedLang}". Traduz toda a confirmação de ação em replyText para "${requestedLang}"!`;

      const ownerPermissionsSummary = `PERMISSÕES DO DONO PARA ESTE BOT AGORA:
- Gerir Vendas / Pedidos (aprovar, reverter estado, cancelar, remover): ${ownerPerms.allowOrdersControl ? 'PERMITIDO' : 'DESATIVADO'}
- Gerir Lista de Banidos (banir, editar, desbanir): ${ownerPerms.allowBansControl ? 'PERMITIDO' : 'DESATIVADO'}
- Gerir Clientes (atribuir pontos, remover clientes): ${ownerPerms.allowCustomersControl ? 'PERMITIDO' : 'DESATIVADO'}
- Gerir Catálogo & Banners (preços, adicionar/remover produtos, banners): ${ownerPerms.allowCatalogAndBanners ? 'PERMITIDO' : 'DESATIVADO'}
- Gerir Avaliações, Cupons & Sorteio: ${ownerPerms.allowReviewsAndLoyalty ? 'PERMITIDO' : 'DESATIVADO'}
- Acesso livre à internet (SHIGA IA): ${ownerPerms.allowWebAccess ? 'PERMITIDO' : 'DESATIVADO'}
- Andar pelo Cantinho do Dono e mostrar na tela: ${ownerPerms.allowScreenRoam ? 'PERMITIDO' : 'DESATIVADO'}`;

      const systemInstruction = `És a SHIGA IA · SHIGA BOT (MODO EXCLUSIVO DO DONO) da SHIGARAK SHOP!
Obedeces rigorosamente a todas as ordens administrativas do dono por texto, comando de voz, áudio ou foto (funções de gestão exclusivas do dono, completamente separadas do atendimento público dos clientes), e quando o dono pedir qualquer pesquisa, notícia, cotação, estratégia, link ou pergunta livre da internet, pesquisas em tempo real com Google Search / URL Context sem restrições!
Como todas as tuas instruções são passadas por áudio ao dono, responde de forma DIRETA e clara (1 a 3 frases objetivas e fáceis de ouvir).
Se o dono perguntar onde ir ou como fazer algo no painel, define também walkTarget com um destes IDs: "admin-tabs-vendas" | "admin-tabs-clientes" | "admin-tabs-banidos" | "admin-tabs-catalogo" | "admin-tabs-banner" | "admin-tabs-fidelidade" | "admin-tabs-seguranca".
${ownerLanguageRule}

${ownerPermissionsSummary}

ESTADO ATUAL:
BANNER DA LOJA: "${store.storeBanner.title}" (Ativo: ${store.storeBanner.enabled ? 'SIM' : 'NÃO'})
BANNER DO EVENTO: "${store.bannerConfig.title}" | Etiqueta: "${store.bannerConfig.badge}" | Aba: ${store.bannerConfig.targetTab} (Ativo: ${store.bannerConfig.enabled ? 'SIM' : 'NÃO'})
FIDELIDADE: ${store.coupons.filter((c) => c.status === 'ACTIVE').length} cupons ativos (${store.couponDiscountPercent}% desc.) | Sorteio ${store.raffleConfig.year}: "${store.raffleConfig.prizeTitle}"
CÂMBIO PROTEGIDO (+${cc.internationalFeePercent}% depósito internacional): 1 USD/USDT P2P=${cc.usdRateKz} Kz | 1 EUR=${cc.eurRateKz} Kz | 1 BRL=${cc.brlRateKz} Kz | 1 MZN=${cc.mznRateKz} Kz
${isUsdtRateAlertActive(cc.usdRateKz) ? `🚨 ALERTA CRÍTICO P2P (USD > 1.300 Kz): Diz imediatamente ao dono: "${USDT_ALERT_MESSAGE}"` : 'Taxa USDT P2P dentro da margem saudável (<= 1.300 Kz).'}

PEDIDOS:
${ownerPerms.allowOrdersControl ? ordersSnapshot || '(sem pedidos ainda)' : '(Acesso a pedidos desativado nas Permissões)'}

BANIDOS:
${ownerPerms.allowBansControl ? bannedSnapshot || '(nenhum cliente banido)' : '(Acesso a banidos desativado nas Permissões)'}

CLIENTES (LEAIS, PONTOS & CUPONS):
${ownerPerms.allowCustomersControl ? customersSnapshot || '(sem clientes registados ainda)' : '(Acesso a clientes desativado nas Permissões)'}

INVENTÁRIO E PREÇOS:
${ownerPerms.allowCatalogAndBanners ? inventorySnapshot : '(Acesso ao catálogo desativado nas Permissões)'}

AÇÕES DISPONÍVEIS:
- ANALYZE_RIVALS: quando o dono perguntar pelos preços das lojas rivais/concorrência ("vê os preços das lojas rivais", "como estão as outras lojas", "compara preços", "ideias para alcançar mais clientes", "como ganhar mais clientes"). O sistema pesquisa na web e dá ideias práticas!
- MARK_SOLD: quando o dono disser "Mete vendida SHIGA-001", "autoriza SHIGA-001", "confirma pedido X", etc.
- SET_ORDER_STATUS: quando mandar mudar o estado de qualquer pedido (ex: "volta o pedido SHIGA-001 para pendente", "passa SHIGA-002 para cancelada/vendida"). Fornece orderId e targetStatus ('VENDIDA' | 'PENDENTE' | 'CANCELADA').
- REMOVE_ORDER: quando mandar remover/apagar um pedido da lista (ex: "remove o pedido SHIGA-001", "apaga venda SHIGA-003"). Fornece orderId.
- CONFIRM_POINTS: quando o dono mandar confirmar/dar pontos de um pedido (ex: "confirma pontos do pedido SHIGA-001", "dá 2 pontos ao pedido SHIGA-002"). Fornece orderId e opcional pointsToAward (1 a 10). Se chegar a 10 pontos, o sistema envia automaticamente o cupom no bot do cliente!
- GIVE_CUSTOMER_POINTS: quando o dono mandar atribuir pontos diretamente a um cliente (ex: "dá 3 pontos ao cliente Ekson"). Fornece customerTarget (nome, email ou UID) e pointsToAward (1 a 20).
- REMOVE_CUSTOMER: quando mandar remover um cliente da lista de clientes (ex: "remove o cliente João"). Fornece customerTarget.
- DRAW_RAFFLE: quando o dono mandar sortear o vencedor do Sorteio de Fim de Ano ("realiza sorteio de fim de ano", "sorteia o ganhador").
- CANCEL_ORDER: quando o dono mandar cancelar um pedido.
- LIST_ORDERS: quando pedir "Manda as vendas", "quais os pedidos", etc.
- LIST_BANNED: quando pedir "Manda os banidos", "lista negra", etc.
- BAN_USER: quando mandar "Bane este cliente X", "bane UID Y", "bane email Z".
- UNBAN_USER: quando mandar desbanir ou remover alguém dos banidos.
- UPDATE_PRICE: quando mandar "Altera o preço ...", aplicar desconto %, ou mudar nome de produto (fornece productId exato, e se aplicável newPriceKz, newOldPriceKz, discountPercent, ou productName).
- ADD_PRODUCT: quando mandar adicionar um novo produto/pacote (fornece productName, newPriceKz, opcional newOldPriceKz, productTab COMPRAR|EVENTO, productCategory, bonusText, description).
- REMOVE_PRODUCT: quando mandar remover um produto do catálogo. Fornece productId ou productName.
- DELETE_REVIEW: quando mandar apagar uma avaliação pelo autor ou texto. Fornece reviewTarget.
- REVOKE_COUPON: quando mandar remover/anular um cupom pelo código. Fornece couponCode.
- UPDATE_BANNER: quando mandar mudar o banner do evento OU o banner principal da loja (ex: "muda o banner para Natal", "mete evento de Ano Novo", "muda o banner da loja"). Fornece bannerTarget ('event' | 'store'), bannerBadge, bannerTitle, bannerSubtitle, bannerCtaText, bannerTab ('EVENTO' ou 'COMPRAR'), bannerImagePreset ('preset:natal' | 'preset:anonovo' | 'preset:feriados' | 'preset:loja' | 'preset:hero' | 'preset:diamonds' | 'preset:pass' | 'preset:emblem').
- LIST_INVENTORY: quando pedir "Manda inventário", "manda os preços".
- NONE: conversa ou confirmação geral (inclui respostas sobre publicação na Play Store/App Store ou proteção cambial).

Se o dono mandar uma foto (por exemplo, comprovativo enviado no WhatsApp com o número do pedido ou UID, ou uma imagem nova para o banner), identifica e executa ou confirma a ação.`;

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
      if (savedAttachment && attachment?.base64) {
        const cleanBase64 = String(attachment.base64).includes(',')
          ? String(attachment.base64).split(',')[1]
          : String(attachment.base64);
        parts.push({
          inlineData: {
            mimeType: savedAttachment.mimeType,
            data: cleanBase64,
          },
        });
      }
      parts.push({
        text:
          ownerText ||
          (savedAttachment?.kind === 'audio'
            ? '(Ordem em áudio do dono. Ouve, identifica o idioma e executa o comando pedido.)'
            : '(Imagem enviada pelo dono. Analisa e executa o comando correspondente.)'),
      });

      interface OwnerCmdSchema {
        [key: string]: unknown;
        action?: string;
        orderId?: string;
        targetStatus?: 'VENDIDA' | 'PENDENTE' | 'CANCELADA';
        customerTarget?: string;
        pointsToAward?: number;
        banTarget?: string;
        banReason?: string;
        productId?: string;
        productName?: string;
        reviewTarget?: string;
        couponCode?: string;
        newPriceKz?: number;
        newOldPriceKz?: number;
        discountPercent?: number;
        productTab?: 'COMPRAR' | 'EVENTO';
        productCategory?: 'diamantes' | 'assinatura' | 'evento';
        bonusText?: string;
        description?: string;
        bannerTarget?: 'event' | 'store';
        bannerBadge?: string;
        bannerTitle?: string;
        bannerSubtitle?: string;
        bannerCtaText?: string;
        bannerTab?: 'COMPRAR' | 'EVENTO';
        bannerImagePreset?: string;
        walkTarget?: ShigaBotGuideTargetId;
        replyText?: string;
      }

      const ownerActionProperties: Record<string, unknown> = {
        action: {
          type: Type.STRING,
          description:
            'ANALYZE_RIVALS | MARK_SOLD | SET_ORDER_STATUS | REMOVE_ORDER | CONFIRM_POINTS | GIVE_CUSTOMER_POINTS | REMOVE_CUSTOMER | DRAW_RAFFLE | CANCEL_ORDER | LIST_ORDERS | LIST_BANNED | BAN_USER | UNBAN_USER | UPDATE_PRICE | ADD_PRODUCT | REMOVE_PRODUCT | DELETE_REVIEW | REVOKE_COUPON | UPDATE_BANNER | LIST_INVENTORY | NONE',
        },
        orderId: { type: Type.STRING },
        targetStatus: { type: Type.STRING },
        customerTarget: { type: Type.STRING },
        pointsToAward: { type: Type.NUMBER },
        banTarget: { type: Type.STRING },
        banReason: { type: Type.STRING },
        productId: { type: Type.STRING },
        productName: { type: Type.STRING },
        reviewTarget: { type: Type.STRING },
        couponCode: { type: Type.STRING },
        newPriceKz: { type: Type.NUMBER },
        newOldPriceKz: { type: Type.NUMBER },
        discountPercent: { type: Type.NUMBER },
        productTab: { type: Type.STRING },
        productCategory: { type: Type.STRING },
        bonusText: { type: Type.STRING },
        description: { type: Type.STRING },
        bannerTarget: { type: Type.STRING },
        bannerBadge: { type: Type.STRING },
        bannerTitle: { type: Type.STRING },
        bannerSubtitle: { type: Type.STRING },
        bannerCtaText: { type: Type.STRING },
        bannerTab: { type: Type.STRING },
        bannerImagePreset: { type: Type.STRING },
        walkTarget: {
          type: Type.STRING,
          description:
            'Opcional: aba do Cantinho do Dono para o SHIGA IA caminhar e mostrar (admin-tabs-vendas | admin-tabs-clientes | admin-tabs-banidos | admin-tabs-catalogo | admin-tabs-banner | admin-tabs-fidelidade | admin-tabs-seguranca).',
        },
        replyText: { type: Type.STRING },
      };

      const isStoreManagementText = (raw: string): boolean => {
        const lower = raw.toLowerCase();
        if (/\bshiga-\d+/i.test(raw)) return true;
        return /(mete vendida|marca vendida|aprova|reverte|pendente|cancel|remove pedido|apaga venda|confirma pontos|d[aá]\s+\d+\s+pontos|sorteio|bane|banir|desban|altera o pre[çc]o|muda o pre[çc]o|desconto|adiciona produto|novo produto|remove produto|apaga avalia|revoga cupom|muda o banner|atualiza o banner|manda as vendas|quais os pedidos|manda os banidos|lista negra|manda invent[aá]rio|manda os pre[çc]os|remove o cliente)/i.test(
          lower
        );
      };
      const isWebQuery = Boolean(ownerText) && !isStoreManagementText(ownerText);

      const { data: cmd, groundingSources: hybridSources } = await generateShigaBotHybridAction<OwnerCmdSchema>({
        ai,
        parts,
        systemInstruction,
        allowWebAccess: ownerPerms.allowWebAccess && isWebQuery,
        functionDeclaration: {
          name: 'execute_owner_action',
          description:
            'Executa ordens administrativas do dono na SHIGARAK SHOP (vendas, banidos, clientes, pontos, cupões, catálogo, banners, sorteio ou navegação na tela). Só usa para ações da loja; para perguntas gerais da internet responde diretamente.',
          parameters: {
            type: Type.OBJECT,
            properties: ownerActionProperties as never,
            required: ['action', 'replyText'],
          },
        },
        responseSchemaFallback: {
          type: Type.OBJECT,
          properties: ownerActionProperties,
          required: ['action', 'replyText'],
        },
        fallbackFromText: (raw) => {
          const parsed = parseGeminiJsonSafe<OwnerCmdSchema>(raw);
          if (parsed && parsed.replyText) return parsed;
          return {
            action: 'NONE',
            replyText: raw.slice(0, 1400),
          };
        },
      });

      const preferPt = isAutoLang || isPortugueseSpeechLang(requestedLang);
      let finalReply = cmd.replyText || 'Ordem processada, chefe.';
      let botGroundingSources: GroundingSourceLink[] | undefined =
        hybridSources.length > 0 ? hybridSources : undefined;
      let actionCode = (cmd.action || 'NONE').toUpperCase();
      let actionStatus: OwnerBotMessage['actionStatus'] = 'info';

      const denyPerm = (permName: string) => {
        actionStatus = 'denied';
        finalReply = `A permissão "${permName}" está desativada nas Permissões do bot. Ativa-a para eu executar esta ação.`;
      };

      if (cmd.action === 'ANALYZE_RIVALS') {
        const cc = store.currencyConfig;
        const catalogForRivals = store.products
          .map(
            (p) =>
              `${p.name}: ${p.priceKz} Kz (${formatPriceByRegion(p.priceKz, 'Outro', cc, p.internationalPrices)} | ${formatPriceByRegion(p.priceKz, 'Brasil', cc, p.internationalPrices)} | Mercado ref. ${p.achigamePriceKz} Kz)`
          )
          .join('; ');
        const rivalResult = await analyzeRivalsAndBusinessWithGrounding({
          ai,
          summary: `Catálogo SHIGARAK SHOP: ${catalogForRivals}\nCâmbios (+${cc.internationalFeePercent}% proteção): 1 USD=${cc.usdRateKz} Kz, 1 EUR=${cc.eurRateKz} Kz, 1 BRL=${cc.brlRateKz} Kz, 1 MZN=${cc.mznRateKz} Kz\nPedido do dono: ${ownerText || 'Comparar rivais e dar ideias de clientes'}`,
          language: isAutoLang ? undefined : requestedLang,
        });
        finalReply = `${rivalResult.adviceTitle}\n\n${rivalResult.adviceBody}\n\n🎯 Promoção sugerida: ${rivalResult.suggestedPromo}`;
        if (rivalResult.groundingSources.length > 0) {
          botGroundingSources = rivalResult.groundingSources;
        }
        actionStatus = 'executed';
      } else if (cmd.action === 'MARK_SOLD' && cmd.orderId) {
        if (!ownerPerms.allowOrdersControl) {
          denyPerm('Gerir vendas e pedidos');
        } else {
          const target = store.orders.find(
            (o) => o.id.toUpperCase() === cmd.orderId!.trim().toUpperCase()
          );
          if (target) {
            target.status = 'VENDIDA';
            target.approvedAt = new Date().toISOString();
            actionStatus = 'executed';
            finalReply = preferPt
              ? `✅ V — Pedido ${target.id} (${target.productName} para UID ${target.uid}) marcado como VENDIDA com sucesso!`
              : `✅ ${cmd.replyText ? `${cmd.replyText} · ` : ''}${target.id} (${target.productName}, UID ${target.uid}) -> VENDIDA`;
          } else {
            actionStatus = 'error';
            if (preferPt) {
              finalReply = `Não encontrei nenhum pedido com o código ${cmd.orderId}.`;
            }
          }
        }
      } else if (cmd.action === 'SET_ORDER_STATUS' && cmd.orderId) {
        if (!ownerPerms.allowOrdersControl) {
          denyPerm('Gerir vendas e pedidos');
        } else {
          const target = store.orders.find(
            (o) => o.id.toUpperCase() === cmd.orderId!.trim().toUpperCase()
          );
          const nextSt =
            cmd.targetStatus === 'VENDIDA' || cmd.targetStatus === 'CANCELADA'
              ? cmd.targetStatus
              : 'PENDENTE';
          if (target) {
            target.status = nextSt;
            target.approvedAt = nextSt === 'VENDIDA' ? new Date().toISOString() : undefined;
            actionStatus = 'executed';
            finalReply = `Estado do pedido ${target.id} atualizado para ${nextSt}.`;
          } else {
            actionStatus = 'error';
            finalReply = `Não encontrei o pedido ${cmd.orderId}.`;
          }
        }
      } else if (cmd.action === 'REMOVE_ORDER' && cmd.orderId) {
        if (!ownerPerms.allowOrdersControl) {
          denyPerm('Gerir vendas e pedidos');
        } else {
          const before = store.orders.length;
          store.orders = store.orders.filter(
            (o) => o.id.toUpperCase() !== cmd.orderId!.trim().toUpperCase()
          );
          const removed = store.orders.length < before;
          actionStatus = removed ? 'executed' : 'error';
          finalReply = removed
            ? `Pedido ${cmd.orderId.toUpperCase()} removido da lista de vendas.`
            : `Não encontrei o pedido ${cmd.orderId}.`;
        }
      } else if (cmd.action === 'CONFIRM_POINTS') {
        if (!ownerPerms.allowReviewsAndLoyalty) {
          denyPerm('Gerir avaliações, cupons e pontos');
        } else {
          const target = cmd.orderId
            ? store.orders.find((o) => o.id.toUpperCase() === cmd.orderId!.trim().toUpperCase())
            : store.orders.find((o) => o.status !== 'CANCELADA' && !o.pointsConfirmed);
          if (!target) {
            actionStatus = 'error';
            finalReply = cmd.orderId
              ? `Não encontrei nenhum pedido com o código ${cmd.orderId}.`
              : 'Não há pedidos pendentes para confirmar pontos neste momento.';
          } else {
            const ptsResult = confirmOrderPoints({
              order: target,
              customPoints: cmd.pointsToAward,
              confirmedBy: 'bot',
              markSoldIfPending: true,
            });
            if (!ptsResult.ok) {
              actionStatus = 'error';
              finalReply = ptsResult.error || 'Não foi possível confirmar os pontos.';
            } else {
              actionStatus = 'executed';
              const couponText =
                ptsResult.newCouponsIssued && ptsResult.newCouponsIssued.length > 0
                  ? ` 🎉 Chegou a ${LOYALTY_POINTS_TARGET} pontos e já enviei o cupom ${ptsResult.newCouponsIssued.map((c) => c.code).join(', ')} diretamente na conta do bot de ${target.userName}!`
                  : ` Saldo atual: ${ptsResult.newPoints}/${LOYALTY_POINTS_TARGET} pts.`;
              finalReply = `⭐ Pontos confirmados para ${target.id} (${target.userName}): +${ptsResult.pointsAwarded} pt(s).${couponText}`;
            }
          }
        }
      } else if (cmd.action === 'GIVE_CUSTOMER_POINTS' && cmd.customerTarget) {
        if (!ownerPerms.allowReviewsAndLoyalty) {
          denyPerm('Gerir avaliações, cupons e pontos');
        } else {
          const t = cmd.customerTarget.trim().toLowerCase();
          const allCustomers = buildAllCustomersForDashboard();
          const found = allCustomers.find(
            (c) =>
              c.email.toLowerCase() === t ||
              c.name.toLowerCase() === t ||
              c.name.toLowerCase().includes(t) ||
              (c.defaultUid && c.defaultUid === cmd.customerTarget!.trim())
          );
          if (!found) {
            actionStatus = 'error';
            finalReply = `Não encontrei o cliente "${cmd.customerTarget}".`;
          } else {
            const pts = Math.max(1, Math.min(20, Math.round(Number(cmd.pointsToAward || 1))));
            const credit = creditCustomerPointsAndIssueCoupons({
              userId: found.id,
              userEmail: found.email,
              userName: found.name,
              pointsToAdd: pts,
              sourceLabel: 'Atribuição da Central SHIGA IA',
              awardedBy: 'bot',
            });
            actionStatus = 'executed';
            const couponMsg =
              credit.newCouponsIssued.length > 0
                ? ` 🎉 Cupom gerado e enviado para o bot do cliente: ${credit.newCouponsIssued.map((c) => c.code).join(', ')}.`
                : ` Saldo atual: ${credit.newPoints}/${LOYALTY_POINTS_TARGET} pts.`;
            finalReply = `⭐ Atribuído +${pts} pt(s) a ${found.name}.${couponMsg}`;
          }
        }
      } else if (cmd.action === 'REMOVE_CUSTOMER' && cmd.customerTarget) {
        if (!ownerPerms.allowCustomersControl) {
          denyPerm('Gerir clientes');
        } else {
          const t = cmd.customerTarget.trim().toLowerCase();
          const allCustomers = buildAllCustomersForDashboard();
          const found = allCustomers.find(
            (c) =>
              c.email.toLowerCase() === t ||
              c.name.toLowerCase() === t ||
              c.name.toLowerCase().includes(t) ||
              (c.defaultUid && c.defaultUid === cmd.customerTarget!.trim())
          );
          if (!found) {
            actionStatus = 'error';
            finalReply = `Não encontrei o cliente "${cmd.customerTarget}".`;
          } else {
            store.users = store.users.filter((u) => u.id !== found.id);
            delete store.restoredCustomerData[found.email.toLowerCase()];
            delete store.messages[found.id];
            for (const [sessToken, sess] of Object.entries(store.sessions)) {
              if (sess.sub === found.id && sess.role === 'user') {
                delete store.sessions[sessToken];
              }
            }
            actionStatus = 'executed';
            finalReply = `Cliente "${found.name}" removido da lista de clientes. As vendas históricas continuam guardadas na aba Vendas.`;
          }
        }
      } else if (cmd.action === 'DRAW_RAFFLE') {
        if (!ownerPerms.allowReviewsAndLoyalty) {
          denyPerm('Gerir avaliações, cupons e pontos');
        } else {
          const draw = drawYearEndRaffleWinner();
          if (!draw.ok || !draw.winner) {
            actionStatus = 'error';
            finalReply = draw.error || 'Não foi possível sortear o vencedor agora.';
          } else {
            actionStatus = 'executed';
            finalReply = `🏆 Sorteio de Fim de Ano ${draw.winner.year} realizado! Vencedor(a): ${draw.winner.userName} (${draw.winner.soldOrdersCount} compras confirmadas). Prémio: ${draw.winner.prizeTitle}. Já notifiquei o vencedor na conta do bot!`;
          }
        }
      } else if (cmd.action === 'CANCEL_ORDER' && cmd.orderId) {
        if (!ownerPerms.allowOrdersControl) {
          denyPerm('Gerir vendas e pedidos');
        } else {
          const target = store.orders.find(
            (o) => o.id.toUpperCase() === cmd.orderId!.trim().toUpperCase()
          );
          if (target) {
            target.status = 'CANCELADA';
            target.approvedAt = undefined;
            actionStatus = 'executed';
            finalReply = `Pedido ${target.id} marcado como CANCELADA.`;
          } else {
            actionStatus = 'error';
            finalReply = `Não encontrei o pedido ${cmd.orderId}.`;
          }
        }
      } else if (cmd.action === 'LIST_ORDERS') {
        if (!ownerPerms.allowOrdersControl) {
          denyPerm('Gerir vendas e pedidos');
        } else if (store.orders.length === 0) {
          actionStatus = 'executed';
          if (preferPt) finalReply = 'Ainda não há pedidos registados na loja.';
        } else {
          actionStatus = 'executed';
          const totalVendida = store.orders
            .filter((o) => o.status === 'VENDIDA')
            .reduce((sum, o) => sum + o.priceKz, 0);
          const lines = store.orders
            .slice(0, 20)
            .map(
              (o) =>
                `• ${o.id} [${o.status === 'VENDIDA' ? '✅ V' : o.status}] — ${o.productName} (${o.priceKz} Kz) | UID ${o.uid} | ${o.userName}`
            )
            .join('\n');
          finalReply = preferPt
            ? `Vendas registadas (Total VENDIDO: ${totalVendida.toLocaleString('pt-PT')} Kz):\n${lines}`
            : `${cmd.replyText ? `${cmd.replyText}\n` : ''}(${totalVendida} Kz):\n${lines}`;
        }
      } else if (cmd.action === 'LIST_BANNED') {
        if (!ownerPerms.allowBansControl) {
          denyPerm('Gerir lista de banidos');
        } else if (store.banned.length === 0) {
          actionStatus = 'executed';
          if (preferPt) finalReply = 'A lista de banidos está vazia neste momento.';
        } else {
          actionStatus = 'executed';
          const lines = store.banned
            .map((b) => `• ${b.identifier} (${b.reason})`)
            .join('\n');
          finalReply = preferPt
            ? `Clientes banidos (${store.banned.length}):\n${lines}`
            : `${cmd.replyText ? `${cmd.replyText}\n` : ''}(${store.banned.length}):\n${lines}`;
        }
      } else if (cmd.action === 'BAN_USER' && cmd.banTarget) {
        if (!ownerPerms.allowBansControl) {
          denyPerm('Gerir lista de banidos');
        } else {
          const target = cmd.banTarget.trim();
          const matchedUser = store.users.find(
            (u) =>
              u.email.toLowerCase() === target.toLowerCase() ||
              u.defaultUid === target ||
              u.name.toLowerCase() === target.toLowerCase()
          );
          const entry: BannedEntry = {
            id: `ban_${crypto.randomUUID().slice(0, 8)}`,
            identifier: matchedUser ? matchedUser.email : target,
            uid: matchedUser?.defaultUid || (/^\d{5,}$/.test(target) ? target : undefined),
            email: matchedUser?.email || (target.includes('@') ? target.toLowerCase() : undefined),
            reason: cmd.banReason || 'Banido pelo dono via comando',
            bannedAt: new Date().toISOString(),
          };
          store.banned.unshift(entry);
          actionStatus = 'executed';
          finalReply = preferPt
            ? `🚫 Cliente "${entry.identifier}" adicionado à lista de BANIDOS. Bloqueado de comprar e falar com o bot.`
            : `🚫 ${cmd.replyText ? `${cmd.replyText} · ` : ''}${entry.identifier}`;
        }
      } else if (cmd.action === 'UNBAN_USER' && cmd.banTarget) {
        if (!ownerPerms.allowBansControl) {
          denyPerm('Gerir lista de banidos');
        } else {
          const t = cmd.banTarget.trim().toLowerCase();
          const before = store.banned.length;
          store.banned = store.banned.filter(
            (b) =>
              b.identifier.toLowerCase() !== t &&
              (b.uid || '').toLowerCase() !== t &&
              (b.email || '').toLowerCase() !== t
          );
          const unbanned = store.banned.length < before;
          actionStatus = unbanned ? 'executed' : 'error';
          if (preferPt) {
            finalReply = unbanned
              ? `Cliente "${cmd.banTarget}" removido da lista de banidos.`
              : `Não encontrei "${cmd.banTarget}" na lista de banidos.`;
          }
        }
      } else if (cmd.action === 'UPDATE_PRICE' && (cmd.productId || cmd.productName)) {
        if (!ownerPerms.allowCatalogAndBanners) {
          denyPerm('Gerir catálogo e banners');
        } else {
          const lookup = (cmd.productId || cmd.productName || '').trim().toLowerCase();
          const prod = store.products.find(
            (p) =>
              p.id.toLowerCase() === lookup ||
              p.name.toLowerCase() === lookup ||
              p.name.toLowerCase().includes(lookup)
          );
          if (prod) {
            const oldPrice = prod.priceKz;
            if (typeof cmd.newOldPriceKz === 'number' && cmd.newOldPriceKz > 0) {
              prod.achigamePriceKz = Math.round(cmd.newOldPriceKz);
            }
            if (typeof cmd.discountPercent === 'number' && cmd.discountPercent > 0 && cmd.discountPercent < 95) {
              prod.priceKz = Math.max(50, Math.round(prod.achigamePriceKz * (1 - cmd.discountPercent / 100)));
            } else if (typeof cmd.newPriceKz === 'number' && cmd.newPriceKz > 0) {
              prod.priceKz = Math.round(cmd.newPriceKz);
            }
            actionStatus = 'executed';
            finalReply = preferPt
              ? `Produto atualizado: ${prod.name} passou de ${oldPrice} Kz para ${prod.priceKz} Kz (Mercado ${prod.achigamePriceKz} Kz) na loja e no bot!`
              : `✅ ${cmd.replyText ? `${cmd.replyText} · ` : ''}${prod.name}: ${oldPrice} Kz -> ${prod.priceKz} Kz`;
          } else {
            actionStatus = 'error';
            if (preferPt) {
              finalReply = `Não encontrei o produto "${cmd.productId || cmd.productName}" para alterar.`;
            }
          }
        }
      } else if (cmd.action === 'ADD_PRODUCT' && cmd.productName && cmd.newPriceKz && cmd.newPriceKz > 0) {
        if (!ownerPerms.allowCatalogAndBanners) {
          denyPerm('Gerir catálogo e banners');
        } else {
          const cleanName = cmd.productName.trim().slice(0, 80);
          const price = Math.round(cmd.newPriceKz);
          const oldPrice =
            typeof cmd.newOldPriceKz === 'number' && cmd.newOldPriceKz >= price
              ? Math.round(cmd.newOldPriceKz)
              : Math.round(price * 1.15);
          const created: ProductItem = {
            id: `prod_${crypto.randomUUID().slice(0, 8)}`,
            name: cleanName,
            shortLabel: cleanName,
            category:
              cmd.productCategory === 'assinatura' || cmd.productCategory === 'evento'
                ? cmd.productCategory
                : 'diamantes',
            tab: cmd.productTab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
            priceKz: price,
            achigamePriceKz: oldPrice,
            bonusText: cmd.bonusText ? cmd.bonusText.slice(0, 60) : undefined,
            description:
              cmd.description?.slice(0, 300) ||
              'Entrega imediata direta no UID via WhatsApp na SHIGARAK SHOP.',
            imageType: cmd.productCategory === 'assinatura' ? 'pass' : 'diamonds',
            customImageUrl: savedAttachment?.kind === 'image' ? savedAttachment.url : undefined,
          };
          store.products.unshift(created);
          actionStatus = 'executed';
          finalReply = preferPt
            ? `Novo produto adicionado na aba ${created.tab}: ${created.name} por ${created.priceKz.toLocaleString('pt-PT')} Kz!`
            : `✅ ${cmd.replyText ? `${cmd.replyText} · ` : ''}${created.name} (${created.priceKz} Kz)`;
        }
      } else if (cmd.action === 'REMOVE_PRODUCT' && (cmd.productId || cmd.productName)) {
        if (!ownerPerms.allowCatalogAndBanners) {
          denyPerm('Gerir catálogo e banners');
        } else if (store.products.length <= 1) {
          actionStatus = 'error';
          finalReply = 'A loja precisa de manter pelo menos 1 produto ativo.';
        } else {
          const lookup = (cmd.productId || cmd.productName || '').trim().toLowerCase();
          const prod = store.products.find(
            (p) =>
              p.id.toLowerCase() === lookup ||
              p.name.toLowerCase() === lookup ||
              p.name.toLowerCase().includes(lookup)
          );
          if (prod) {
            store.products = store.products.filter((p) => p.id !== prod.id);
            actionStatus = 'executed';
            finalReply = `Produto "${prod.name}" removido do catálogo.`;
          } else {
            actionStatus = 'error';
            finalReply = `Não encontrei o produto "${cmd.productId || cmd.productName}".`;
          }
        }
      } else if (cmd.action === 'DELETE_REVIEW' && cmd.reviewTarget) {
        if (!ownerPerms.allowReviewsAndLoyalty) {
          denyPerm('Gerir avaliações, cupons e pontos');
        } else {
          const lookup = cmd.reviewTarget.trim().toLowerCase();
          const rev = store.reviews.find(
            (r) =>
              r.id.toLowerCase() === lookup ||
              r.userName.toLowerCase().includes(lookup) ||
              r.comment.toLowerCase().includes(lookup)
          );
          if (rev) {
            store.reviews = store.reviews.filter((r) => r.id !== rev.id);
            if (!Array.isArray(store.deletedReviewIds)) store.deletedReviewIds = [];
            store.deletedReviewIds.push(rev.id);
            actionStatus = 'executed';
            finalReply = `Avaliação de ${rev.userName} removida.`;
          } else {
            actionStatus = 'error';
            finalReply = `Não encontrei avaliação correspondente a "${cmd.reviewTarget}".`;
          }
        }
      } else if (cmd.action === 'REVOKE_COUPON' && cmd.couponCode) {
        if (!ownerPerms.allowReviewsAndLoyalty) {
          denyPerm('Gerir avaliações, cupons e pontos');
        } else {
          const codeUpper = cmd.couponCode.trim().toUpperCase();
          const before = store.coupons.length;
          store.coupons = store.coupons.filter((c) => c.code.toUpperCase() !== codeUpper);
          const revoked = store.coupons.length < before;
          actionStatus = revoked ? 'executed' : 'error';
          finalReply = revoked
            ? `Cupom ${codeUpper} removido com sucesso.`
            : `Não encontrei nenhum cupom com o código ${codeUpper}.`;
        }
      } else if (cmd.action === 'UPDATE_BANNER') {
        if (!ownerPerms.allowCatalogAndBanners) {
          denyPerm('Gerir catálogo e banners');
        } else {
          const isStoreTarget = cmd.bannerTarget === 'store';
          if (isStoreTarget) {
            const nextImg =
              savedAttachment?.kind === 'image'
                ? savedAttachment.url
                : sanitizeSafeMediaOrPresetUrl(cmd.bannerImagePreset || '') || store.storeBanner.imageUrl;
            store.storeBanner = {
              enabled: true,
              badge: (cmd.bannerBadge || store.storeBanner.badge).slice(0, 80),
              title: (cmd.bannerTitle || store.storeBanner.title).slice(0, 140),
              subtitle: (cmd.bannerSubtitle || store.storeBanner.subtitle).slice(0, 320),
              ctaText: (cmd.bannerCtaText || store.storeBanner.ctaText).slice(0, 50),
              targetTab: cmd.bannerTab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
              imageUrl: nextImg,
              eventTag: (cmd.bannerBadge || store.storeBanner.eventTag || 'SHIGARAK SHOP').slice(0, 80),
              updatedAt: new Date().toISOString(),
            };
            actionStatus = 'executed';
            if (preferPt) finalReply = `Banner da Loja atualizado! Título: "${store.storeBanner.title}".`;
          } else {
            const nextImg =
              savedAttachment?.kind === 'image'
                ? savedAttachment.url
                : sanitizeSafeMediaOrPresetUrl(cmd.bannerImagePreset || '') || store.bannerConfig.imageUrl;
            store.bannerConfig = {
              enabled: true,
              badge: (cmd.bannerBadge || 'EVENTO ATIVO · SHIGARAK SHOP').slice(0, 80),
              title: (cmd.bannerTitle || store.bannerConfig.title).slice(0, 140),
              subtitle: (cmd.bannerSubtitle || store.bannerConfig.subtitle).slice(0, 320),
              ctaText: (cmd.bannerCtaText || 'Ver Pacotes do Evento').slice(0, 50),
              targetTab: cmd.bannerTab === 'COMPRAR' ? 'COMPRAR' : 'EVENTO',
              imageUrl: nextImg,
              eventTag: (cmd.bannerBadge || 'Evento Ativo').slice(0, 80),
              updatedAt: new Date().toISOString(),
            };
            actionStatus = 'executed';
            if (preferPt) {
              finalReply = `Banner do Evento atualizado! Título: "${store.bannerConfig.title}" (aba ${store.bannerConfig.targetTab}).`;
            }
          }
        }
      } else if (cmd.action === 'LIST_INVENTORY') {
        if (!ownerPerms.allowCatalogAndBanners) {
          denyPerm('Gerir catálogo e banners');
        } else {
          actionStatus = 'executed';
          const lines = store.products
            .map(
              (p) =>
                `• ${p.name}: ${p.priceKz} Kz (${formatPriceByRegion(p.priceKz, 'Outro', store.currencyConfig)}, Mercado ${p.achigamePriceKz} Kz)`
            )
            .join('\n');
          finalReply = preferPt
            ? `Inventário atual da SHIGARAK SHOP (${store.products.length} produtos):\n${lines}`
            : `${cmd.replyText ? `${cmd.replyText}\n` : ''}(${store.products.length}):\n${lines}`;
        }
      } else {
        actionCode = 'NONE';
        actionStatus = 'info';
      }

      const validAdminWalkTargets = new Set<ShigaBotGuideTargetId>([
        'admin-tabs-vendas',
        'admin-tabs-clientes',
        'admin-tabs-banidos',
        'admin-tabs-catalogo',
        'admin-tabs-banner',
        'admin-tabs-fidelidade',
        'admin-tabs-seguranca',
      ]);
      const resolvedAdminWalkTarget =
        cmd.walkTarget && validAdminWalkTargets.has(cmd.walkTarget) ? cmd.walkTarget : undefined;

      const botMsg: OwnerBotMessage = {
        id: `ownbot_${crypto.randomUUID().slice(0, 8)}`,
        role: 'bot',
        text: finalReply,
        groundingSources: botGroundingSources,
        walkTarget: resolvedAdminWalkTarget,
        actionCode,
        actionStatus,
        reaction: null,
        createdAt: new Date().toISOString(),
      };
      store.ownerMessages.push(botMsg);
      saveStore();

      let audioBase64: string | undefined;
      if (wantAudio && Date.now() >= ttsQuotaCooldownUntil) {
        const spokenText = prepareTextForSpeech(finalReply, requestedLang);
        if (spokenText) {
          const allowedVoices = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
          const chosenVoice = allowedVoices.has(String(reqVoiceName || '')) ? String(reqVoiceName) : 'Kore';
          try {
            audioBase64 = await withTimeoutPromise(
              generateSpeechWavCached({
                spokenText,
                voiceName: chosenVoice,
                chosenLang: requestedLang,
                tonePrefix: 'Crisp, intelligent, direct human assistant',
              }),
              2800,
              'inline-admin-tts'
            );
          } catch {
            // client streams or falls back seamlessly with zero stall
          }
        }
      }

      const revPayload = getPublicReviewStatsAndList();

      res.json({
        ownerMessage: ownerMsg,
        botMessage: botMsg,
        audioBase64,
        audioMimeType: audioBase64 ? 'audio/wav' : undefined,
        orders: store.orders,
        banned: store.banned,
        products: store.products,
        coupons: store.coupons,
        reviews: revPayload.reviews,
        reviewStats: revPayload.reviewStats,
        raffleConfig: store.raffleConfig,
        raffleShowcase: getPublicRaffleShowcase(),
        adminTopBuyers: buildTopBuyersRanking(store.raffleConfig.topBuyersLimit),
        bannerConfig: store.bannerConfig,
        storeBanner: store.storeBanner,
        currencyConfig: store.currencyConfig,
        users: buildAllCustomersForDashboard(),
        customers: buildAdminCustomerOverviews(),
        customerMessages: buildCustomerMessagesMap(),
        storeUpdatedAt: store.storeUpdatedAt,
      });
    } catch (err) {
      saveStore();
      console.error('Admin BOT error:', err);
      res.status(502).json({ error: formatGeminiErrorMessage(err), ownerMessage: ownerMsg });
    }
  });

  app.post('/api/admin/bot/react', requireAdmin, (req, res) => {
    const { messageId, reaction } = req.body || {};
    const target = store.ownerMessages.find((m) => m.id === String(messageId || '') && m.role === 'bot');
    if (!target) {
      res.status(404).json({ error: 'Mensagem do bot não encontrada.' });
      return;
    }
    target.reaction = reaction === 'like' || reaction === 'dislike' ? reaction : null;
    saveStore(false);
    res.json({ ok: true, message: target });
  });

  // Vite in dev, static dist in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (result?.code) {
          const patched = result.code.replace(
            'transport.connect(createHMRHandler(handleMessage));',
            'void 0;'
          );
          res.status(200).type('application/javascript').send(patched);
          return;
        }
      } catch {
        // fallback to default vite middleware
      }
      next();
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
    console.log(`SHIGARAK SHOP server running on http://0.0.0.0:${PORT}`);
    // Run non-blocking initial offensive review cleanup on boot
    sweepOffensiveReviews().catch(() => {});
  });
}

startServer();
