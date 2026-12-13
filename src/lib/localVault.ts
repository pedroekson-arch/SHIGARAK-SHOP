import type {
  AppPublishingConfig,
  BannedEntry,
  ChatMessageRecord,
  ClientUser,
  CouponRecord,
  CurrencyRateConfig,
  OrderRecord,
  ProductItem,
  RaffleConfig,
  SecurityAlertRecord,
  StoreBannerConfig,
  StoreReviewRecord,
} from '../shared/catalog.ts';

export interface CustomerSnapshot {
  user: ClientUser;
  messages: ChatMessageRecord[];
  orders: OrderRecord[];
  coupons?: CouponRecord[];
  updatedAt: string;
}

export interface OwnerBotMessageSnapshot {
  id: string;
  role: 'owner' | 'bot';
  text: string;
  createdAt: string;
}

export interface OwnerVaultSnapshot {
  hasSetupBefore: boolean;
  products: ProductItem[];
  orders: OrderRecord[];
  banned: BannedEntry[];
  ownerMessages: OwnerBotMessageSnapshot[];
  securityAlerts?: SecurityAlertRecord[];
  bannerConfig?: StoreBannerConfig;
  storeBanner?: StoreBannerConfig;
  coupons?: CouponRecord[];
  couponDiscountPercent?: number;
  raffleConfig?: RaffleConfig;
  reviews?: StoreReviewRecord[];
  currencyConfig?: CurrencyRateConfig;
  appPublishingConfig?: AppPublishingConfig;
  ownerConfig: {
    whatsappNumber: string;
    multicaixaNumber: string;
    bankName: string;
    bankAccountNumber: string;
    iban: string;
  };
  updatedAt: string;
}

const DB_NAME = 'shigarak_shop_vault';
const DB_VERSION = 1;
const STORE_NAME = 'kv';

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  const db = await openVaultDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  const db = await openVaultDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getLastCustomerEmail(): Promise<string> {
  const val = await idbGet<string>('last_customer_email');
  return typeof val === 'string' ? val : '';
}

export async function saveLastCustomerEmail(email: string): Promise<void> {
  if (!email) return;
  await idbSet('last_customer_email', email.trim().toLowerCase());
}

export async function getCustomerSnapshot(email: string): Promise<CustomerSnapshot | null> {
  const clean = email.trim().toLowerCase();
  if (!clean) return null;
  return idbGet<CustomerSnapshot>(`customer:${clean}`);
}

export async function saveCustomerSnapshot(snapshot: CustomerSnapshot): Promise<void> {
  const clean = snapshot.user?.email?.trim().toLowerCase();
  if (!clean) return;
  await saveLastCustomerEmail(clean);
  await idbSet(`customer:${clean}`, {
    ...snapshot,
    updatedAt: new Date().toISOString(),
  });
}

export async function getOwnerVault(): Promise<OwnerVaultSnapshot | null> {
  return idbGet<OwnerVaultSnapshot>('owner_vault');
}

export async function saveOwnerVault(snapshot: OwnerVaultSnapshot): Promise<void> {
  await idbSet('owner_vault', {
    ...snapshot,
    updatedAt: new Date().toISOString(),
  });
}
