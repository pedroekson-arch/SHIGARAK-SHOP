import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  CreditCard,
  Download,
  Globe,
  LogOut,
  MessageCircle,
  PackageCheck,
  ShoppingBag,
  User as UserIcon,
  Ban,
  WifiOff,
  Copy,
  Sparkles,
  X,
  Star,
  Ticket,
  Trophy,
  Send,
  Loader2,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import {
  resolveBannerImageUrl,
  resolveProductImageUrl,
  STORE_ASSETS,
} from './assetsMap.ts';
import { AdminCorner } from './components/AdminCorner.tsx';
import { AppDownloadModal } from './components/AppDownloadModal.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { CheckoutModal } from './components/CheckoutModal.tsx';
import { ProductDetailView } from './components/ProductDetailView.tsx';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';
import { apiFetch, copyTextReliable } from './lib/api.ts';
import {
  getCustomerSnapshot,
  getLastCustomerEmail,
  saveCustomerSnapshot,
  type CustomerSnapshot,
} from './lib/localVault.ts';
import {
  ADMIN_BRAND_PATH,
  buildPersonalizedStoreUrl,
  buildWhatsappOrderMessage,
  buildWhatsappUrl,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_BANK_NAME,
  DEFAULT_CATALOG,
  DEFAULT_COUPON_DISCOUNT_PERCENT,
  DEFAULT_CURRENCY_CONFIG,
  DEFAULT_SHOP_BANNER,
  DEFAULT_STORE_BANNER,
  DELIVERY_SEAL_TEXT,
  formatPriceByRegion,
  getPaymentOptionsForRegion,
  getRegionCurrencyMeta,
  getRegionPaymentGuide,
  INTERNATIONAL_FEE_NOTE,
  isAdminPathname,
  isBankTransferMethod,
  LOYALTY_POINTS_TARGET,
  OWNER_OFFICIAL_PHONE_DISPLAY,
  PAYMENT_SEAL_TEXT,
  REGIONS,
  sanitizeCurrencyConfig,
  STORE_BACKGROUND_IMAGE,
  STORE_BRAND_PATH,
  STORE_COMPARISON_TITLE,
  type BannedEntry,
  type ChatMessageRecord,
  type ClientUser,
  type CouponRecord,
  type CurrencyRateConfig,
  type OrderRecord,
  type PaymentMethod,
  type ProductItem,
  type PublicOwnerConfig,
  type PublicRaffleShowcase,
  type PublicReviewStats,
  type RegionOption,
  type StoreBannerConfig,
  type StoreReviewRecord,
  type StoreTab,
} from './shared/catalog.ts';

const PUBLIC_REVIEWS_CACHE_KEY = 'shigarak_public_reviews_cache';

function readCachedPublicReviews(): {
  reviews: StoreReviewRecord[];
  reviewStats: PublicReviewStats | null;
} {
  try {
    const raw = window.localStorage.getItem(PUBLIC_REVIEWS_CACHE_KEY);
    if (!raw) return { reviews: [], reviewStats: null };
    const parsed = JSON.parse(raw);
    return {
      reviews: Array.isArray(parsed?.reviews) ? parsed.reviews : [],
      reviewStats:
        parsed?.reviewStats && typeof parsed.reviewStats === 'object'
          ? parsed.reviewStats
          : null,
    };
  } catch {
    return { reviews: [], reviewStats: null };
  }
}

function writeCachedPublicReviews(
  reviews: StoreReviewRecord[],
  reviewStats?: PublicReviewStats | null
) {
  try {
    window.localStorage.setItem(
      PUBLIC_REVIEWS_CACHE_KEY,
      JSON.stringify({ reviews, reviewStats: reviewStats || null, savedAt: Date.now() })
    );
  } catch {
    // ignore storage quota errors
  }
}

type RouteView = 'store' | 'product' | 'orders' | 'admin';

export default function App() {
  const [route, setRoute] = useState<RouteView>(() =>
    isAdminPathname(window.location.pathname) ? 'admin' : 'store'
  );
  const [linkCopied, setLinkCopied] = useState(false);
  const [products, setProducts] = useState<ProductItem[]>(DEFAULT_CATALOG);
  const [bannerConfig, setBannerConfig] = useState<StoreBannerConfig>(DEFAULT_STORE_BANNER);
  const [storeBanner, setStoreBanner] = useState<StoreBannerConfig>(DEFAULT_SHOP_BANNER);
  const [storeBackgroundUrl, setStoreBackgroundUrl] = useState<string>(STORE_BACKGROUND_IMAGE);
  const [currencyConfig, setCurrencyConfig] = useState<CurrencyRateConfig>(DEFAULT_CURRENCY_CONFIG);
  const [eventStripDismissed, setEventStripDismissed] = useState(false);
  const [ownerPublic, setOwnerPublic] = useState<PublicOwnerConfig>({
    whatsappConfigured: false,
    whatsappDisplay: '',
    multicaixaDisplay: '',
    bankName: DEFAULT_BANK_NAME,
    bankAccountNumber: DEFAULT_BANK_ACCOUNT,
    ibanConfigured: false,
  });

  // Store selection state
  const [activeTab, setActiveTab] = useState<StoreTab>('COMPRAR');
  const [selectedProductId, setSelectedProductId] = useState<string>('dimas-372');
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [region, setRegion] = useState<RegionOption>('Angola');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Multicaixa Express / PayPay');
  const [uid, setUid] = useState('');
  const [gameName, setGameName] = useState('');

  // Account & persisted session state (in memory; restored on login / IndexedDB vault)
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<ClientUser | null>(null);
  const [banned, setBanned] = useState<BannedEntry | null>(null);
  const [messages, setMessages] = useState<ChatMessageRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [savedLocalSnap, setSavedLocalSnap] = useState<CustomerSnapshot | null>(null);

  // Loyalty showcase, Year-End Raffle & Cloud-Persisted Site Reviews (visible pre- & post-login)
  const initialReviewsCache = useMemo(() => readCachedPublicReviews(), []);
  const [couponDiscountPercent, setCouponDiscountPercent] = useState<number>(
    DEFAULT_COUPON_DISCOUNT_PERCENT
  );
  const [raffleShowcase, setRaffleShowcase] = useState<PublicRaffleShowcase | null>(null);
  const [reviews, setReviews] = useState<StoreReviewRecord[]>(initialReviewsCache.reviews);
  const [reviewStats, setReviewStats] = useState<PublicReviewStats | null>(
    initialReviewsCache.reviewStats
  );
  const [reviewRatingInput, setReviewRatingInput] = useState<number>(5);
  const [reviewCommentInput, setReviewCommentInput] = useState<string>('');
  const [reviewSubmitting, setReviewSubmitting] = useState<boolean>(false);
  const [reviewError, setReviewError] = useState<string>('');
  const [reviewSavedMsg, setReviewSavedMsg] = useState<string>('');
  const [copiedCouponCode, setCopiedCouponCode] = useState<string | null>(null);

  // Drawers / Modals
  const [authOpen, setAuthOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);

  const isOnline = useOnlineStatus();

  const loadPublicReviews = async () => {
    try {
      const res = await fetch('/api/reviews');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.reviews)) {
        setReviews(data.reviews);
        const nextStats =
          data.reviewStats && typeof data.reviewStats === 'object' ? data.reviewStats : null;
        if (nextStats) setReviewStats(nextStats);
        writeCachedPublicReviews(data.reviews, nextStats);
      }
    } catch {
      // keep cached public reviews
    }
  };

  const loadStoreCatalog = async () => {
    try {
      const res = await fetch('/api/store');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.products) && data.products.length > 0) {
        setProducts(data.products);
      }
      if (data.ownerPublic) {
        setOwnerPublic(data.ownerPublic);
      }
      if (data.bannerConfig && typeof data.bannerConfig === 'object') {
        setBannerConfig(data.bannerConfig);
      }
      if (data.storeBanner && typeof data.storeBanner === 'object') {
        setStoreBanner(data.storeBanner);
      }
      if (typeof data.storeBackgroundUrl === 'string' && data.storeBackgroundUrl.trim()) {
        setStoreBackgroundUrl(data.storeBackgroundUrl.trim());
      }
      if (data.currencyConfig && typeof data.currencyConfig === 'object') {
        setCurrencyConfig(sanitizeCurrencyConfig(data.currencyConfig));
      }
      if (typeof data.couponDiscountPercent === 'number') {
        setCouponDiscountPercent(data.couponDiscountPercent);
      }
      if (data.raffleShowcase && typeof data.raffleShowcase === 'object') {
        setRaffleShowcase(data.raffleShowcase);
      }
      if (Array.isArray(data.reviews)) {
        setReviews(data.reviews);
        const nextStats =
          data.reviewStats && typeof data.reviewStats === 'object' ? data.reviewStats : null;
        if (nextStats) setReviewStats(nextStats);
        writeCachedPublicReviews(data.reviews, nextStats);
      }
    } catch {
      // keep fallback catalog & cached reviews
    }
  };

  const restoreCustomerSession = async () => {
    try {
      const res = await apiFetch('/api/auth/me');
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          const nextMessages = Array.isArray(data.messages) ? data.messages : [];
          const nextOrders = Array.isArray(data.orders) ? data.orders : [];
          const nextCoupons = Array.isArray(data.coupons) ? data.coupons : [];
          setToken(data.token || 'cookie-session');
          setUser(data.user);
          setBanned(data.banned || null);
          setMessages(nextMessages);
          setOrders(nextOrders);
          setCoupons(nextCoupons);
          setSavedLocalSnap(null);
          setUid((prev) => prev || data.user.defaultUid || '');
          setGameName((prev) => prev || data.user.defaultGameName || '');
          saveCustomerSnapshot({
            user: data.user,
            messages: nextMessages,
            orders: nextOrders,
            coupons: nextCoupons,
            updatedAt: new Date().toISOString(),
          }).catch(() => {});
          return;
        }
      }
    } catch {
      // fall through to local snapshot hint
    }
    try {
      const lastEmail = await getLastCustomerEmail();
      if (lastEmail) {
        const snap = await getCustomerSnapshot(lastEmail);
        if (snap) {
          setSavedLocalSnap(snap);
          setUid((prev) => prev || snap.user.defaultUid || '');
          setGameName((prev) => prev || snap.user.defaultGameName || '');
        }
      }
    } catch {
      // ignore IndexedDB unavailability
    }
  };

  useEffect(() => {
    const pathname = window.location.pathname;
    if (!pathname.startsWith('/__/')) {
      const suffix = `${window.location.search}${window.location.hash}`;
      if (isAdminPathname(pathname)) {
        if (pathname !== ADMIN_BRAND_PATH) {
          window.history.replaceState({}, '', `${ADMIN_BRAND_PATH}${suffix}`);
        }
      } else {
        const clean = pathname.replace(/\/+$/, '').toLowerCase();
        if (
          clean === '' ||
          clean === '/shigarak-shop' ||
          clean === '/shigarak_shop' ||
          clean === '/shigarak%20shop' ||
          clean === '/shigarak' ||
          clean === '/loja' ||
          clean === '/shop' ||
          clean === '/recargas' ||
          clean === '/freefire' ||
          pathname === `${STORE_BRAND_PATH}/`
        ) {
          if (pathname !== STORE_BRAND_PATH) {
            window.history.replaceState({}, '', `${STORE_BRAND_PATH}${suffix}`);
          }
        }
      }
    }

    const canonicalUrl = `${window.location.origin}${STORE_BRAND_PATH}`;
    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.href = canonicalUrl;

    let ogUrlMeta = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrlMeta) {
      ogUrlMeta = document.createElement('meta');
      ogUrlMeta.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlMeta);
    }
    ogUrlMeta.content = canonicalUrl;

    loadStoreCatalog();
    restoreCustomerSession();
    if (!isAdminPathname(pathname) && new URLSearchParams(window.location.search).get('install') === '1') {
      setDownloadOpen(true);
    }
    const onPopState = () => {
      if (isAdminPathname(window.location.pathname)) {
        setRoute('admin');
      } else {
        setRoute('store');
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadPublicReviews();
      }
    };
    const reviewsPollId = window.setInterval(() => {
      void loadPublicReviews();
    }, 20000);
    window.addEventListener('popstate', onPopState);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(reviewsPollId);
      window.removeEventListener('popstate', onPopState);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const syncAccount = async () => {
      try {
        const res = await apiFetch('/api/auth/me', { token });
        if (res.status === 401) {
          setToken(null);
          setUser(null);
          setBanned(null);
          setMessages([]);
          setOrders([]);
          setCoupons([]);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        if (data.user) setUser(data.user);
        setOrders(data.orders || []);
        setBanned(data.banned || null);
        if (Array.isArray(data.coupons)) setCoupons(data.coupons);
        if (Array.isArray(data.messages)) {
          setMessages((prev) => {
            if (data.messages.length >= prev.length) return data.messages;
            const byId = new Map(prev.map((m) => [m.id, m]));
            for (const m of data.messages) byId.set(m.id, m);
            return Array.from(byId.values());
          });
        }
      } catch {
        // ignore transient network errors
      }
    };
    const id = window.setInterval(syncAccount, 10000);
    return () => window.clearInterval(id);
  }, [user?.id, token]);

  useEffect(() => {
    if (!user) return;
    saveCustomerSnapshot({
      user,
      messages,
      orders,
      coupons,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }, [user, messages, orders, coupons]);

  const navigateTo = (next: RouteView, path = STORE_BRAND_PATH) => {
    setRoute(next);
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const tabProducts = useMemo(
    () => products.filter((p) => p.tab === activeTab),
    [products, activeTab]
  );

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0],
    [products, selectedProductId]
  );

  const detailProduct = useMemo(
    () => products.find((p) => p.id === detailProductId) || null,
    [products, detailProductId]
  );

  const regionCurrencyMeta = useMemo(
    () => getRegionCurrencyMeta(region, currencyConfig),
    [region, currencyConfig]
  );

  const regionPaymentGuide = useMemo(
    () => getRegionPaymentGuide(region),
    [region]
  );

  useEffect(() => {
    const allowed = getPaymentOptionsForRegion(region);
    if (!allowed.includes(paymentMethod)) {
      setPaymentMethod(allowed[0]);
    }
  }, [region, paymentMethod]);

  const handleAuthSuccess = (payload: {
    token: string;
    user: ClientUser;
    banned: BannedEntry | null;
    messages: ChatMessageRecord[];
    orders: OrderRecord[];
    coupons?: CouponRecord[];
  }) => {
    const nextMessages = payload.messages || [];
    const nextOrders = payload.orders || [];
    const nextCoupons = payload.coupons || [];
    setToken(payload.token);
    setUser(payload.user);
    setBanned(payload.banned);
    setMessages(nextMessages);
    setOrders(nextOrders);
    setCoupons(nextCoupons);
    setSavedLocalSnap(null);
    if (!uid && payload.user.defaultUid) setUid(payload.user.defaultUid);
    if (!gameName && payload.user.defaultGameName) setGameName(payload.user.defaultGameName);
    saveCustomerSnapshot({
      user: payload.user,
      messages: nextMessages,
      orders: nextOrders,
      coupons: nextCoupons,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', token });
    } catch {
      // ignore
    }
    setToken(null);
    setUser(null);
    setBanned(null);
    setMessages([]);
    setOrders([]);
    setCoupons([]);
  };

  const handleCopyCouponCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCouponCode(code);
      window.setTimeout(() => setCopiedCouponCode(null), 2000);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      setAuthOpen(true);
      return;
    }
    if (banned) return;
    setReviewSubmitting(true);
    setReviewError('');
    setReviewSavedMsg('');
    try {
      const res = await apiFetch('/api/reviews', {
        method: 'POST',
        token,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: reviewRatingInput,
          comment: reviewCommentInput.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewError(data.error || 'Não foi possível guardar a tua avaliação.');
        return;
      }
      if (Array.isArray(data.reviews)) {
        setReviews(data.reviews);
        const nextStats = data.reviewStats || null;
        if (nextStats) setReviewStats(nextStats);
        writeCachedPublicReviews(data.reviews, nextStats);
      }
      setReviewCommentInput('');
      setReviewSavedMsg('Avaliação guardada na nuvem! Já está visível para toda a loja.');
      window.setTimeout(() => setReviewSavedMsg(''), 4000);
    } catch {
      setReviewError('Erro de ligação ao enviar avaliação.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  if (route === 'admin') {
    return (
      <AdminCorner
        onBackToStore={() => navigateTo('store', STORE_BRAND_PATH)}
        onCatalogUpdated={loadStoreCatalog}
      />
    );
  }

  const directStoreUrl =
    typeof window !== 'undefined'
      ? buildPersonalizedStoreUrl(window.location.origin, STORE_BRAND_PATH)
      : STORE_BRAND_PATH;

  const handleCopyStoreLink = async () => {
    const copied = await copyTextReliable(directStoreUrl);
    if (copied) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } else {
      setDownloadOpen(true);
    }
  };

  const scrollToEventSection = () => {
    setActiveTab(bannerConfig.targetTab || 'EVENTO');
    window.setTimeout(() => {
      document.getElementById('denominacao-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  };

  const scrollToReviewsSection = () => {
    navigateTo('store', STORE_BRAND_PATH);
    window.setTimeout(() => {
      document.getElementById('avaliacoes-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const scrollToCatalogSection = (tab: StoreTab = 'COMPRAR') => {
    setActiveTab(tab);
    navigateTo('store', STORE_BRAND_PATH);
    window.setTimeout(() => {
      document.getElementById('denominacao-section')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div className="min-h-screen relative bg-[#050A14] text-slate-100 flex flex-col">
      {/* Storefront Atmospheric Background (SHIGARAK SHOP Emblem) */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <img
          src={storeBackgroundUrl || STORE_ASSETS.storeBackground}
          alt=""
          className="w-full h-full object-cover object-center opacity-50 scale-[1.02]"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#040914]/70 via-[#050B18]/80 to-[#040914]/92" />
      </div>

      {/* Slim Top Event Strip (when active) */}
      {route === 'store' && bannerConfig.enabled && !eventStripDismissed && (
        <div className="relative z-30 bg-[#0A1830]/95 border-b border-sky-700/40 px-4 py-1.5 flex items-center justify-center gap-3 text-xs">
          <button
            type="button"
            onClick={scrollToEventSection}
            className="flex items-center gap-2 text-sky-200 hover:text-white transition-colors truncate cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-semibold text-white truncate">
              {bannerConfig.eventTag || bannerConfig.badge}
            </span>
            <span className="hidden sm:inline text-slate-300 truncate">
              — {bannerConfig.title}
            </span>
            <span className="text-sky-300 font-semibold underline shrink-0">
              {bannerConfig.ctaText}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setEventStripDismissed(true)}
            className="p-0.5 text-slate-400 hover:text-white shrink-0"
            aria-label="Fechar aviso de evento"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Bar Contract: 3 exact zones */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#071020]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigateTo('store', STORE_BRAND_PATH)}
            className="text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            SHIGARAK SHOP
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <button
              type="button"
              onClick={() => {
                setActiveTab('COMPRAR');
                navigateTo('store', STORE_BRAND_PATH);
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Comprar
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('EVENTO');
                navigateTo('store', STORE_BRAND_PATH);
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Evento
            </button>
            <button
              type="button"
              onClick={scrollToReviewsSection}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Avaliações
            </button>
            <button
              type="button"
              onClick={() => navigateTo('orders', STORE_BRAND_PATH)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Meus Pedidos
            </button>
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Baixar App
            </button>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            {user ? (
              <button
                type="button"
                onClick={() => navigateTo('orders', STORE_BRAND_PATH)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 flex items-center gap-2"
              >
                <UserIcon className="w-3.5 h-3.5 text-sky-400" />
                <span className="max-w-[120px] truncate">{user.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                {savedLocalSnap
                  ? `Entrar (${savedLocalSnap.user.name.split(' ')[0]})`
                  : 'Entrar / Conta'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="bg-amber-950/80 border-b border-amber-700/70 px-4 py-2 text-center text-xs text-amber-200 flex items-center justify-center gap-2">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Sem ligação à internet — a mostrar catálogo em cache da app.</span>
        </div>
      )}

      {/* Banned Alert Banner */}
      {banned && (
        <div className="bg-red-950/80 border-b border-red-800/70 px-4 py-2.5 text-center text-xs text-red-200 flex items-center justify-center gap-2">
          <Ban className="w-4 h-4 text-red-400 shrink-0" />
          <span>
            Conta banida ({banned.reason}). Não é possível fazer compras nesta loja.
          </span>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 relative z-10">
        {route === 'product' && detailProduct ? (
          <ProductDetailView
            product={detailProduct}
            region={region}
            currencyConfig={currencyConfig}
            uid={uid}
            gameName={gameName}
            paymentMethod={paymentMethod}
            onChangeUid={setUid}
            onChangeGameName={setGameName}
            onChangePaymentMethod={setPaymentMethod}
            onBack={() => navigateTo('store', STORE_BRAND_PATH)}
            user={user}
            token={token}
            banned={banned}
            coupons={coupons}
            onOpenAuth={() => setAuthOpen(true)}
            onOrderCreated={(order) => setOrders((prev) => [order, ...prev])}
            onLoyaltyUpdated={(payload) => {
              if (payload.user) setUser(payload.user);
              if (payload.coupons) setCoupons(payload.coupons);
            }}
          />
        ) : route === 'orders' ? (
          <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10 pb-28 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
              <div>
                <h1 className="text-2xl font-bold text-white">Minha Conta & Pedidos</h1>
                <p className="text-sm text-slate-400 mt-1">
                  {user
                    ? `${user.name} · ${user.email} · UID guardado: ${user.defaultUid || 'Nenhum'}`
                    : 'Entra na tua conta para veres todos os pedidos, pontos e cupons guardados.'}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigateTo('store', STORE_BRAND_PATH)}
                  className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white flex items-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Voltar à Loja
                </button>
                {user ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sair
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
                  >
                    Entrar Agora
                  </button>
                )}
              </div>
            </div>

            {user && (
              <div className="rounded-2xl bg-[#0D1729] border border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                      <Star className="w-4 h-4" />
                      Fidelidade &amp; Pontos de Compra
                    </div>
                    <div className="text-xl font-extrabold text-white font-mono-tabular">
                      {user.loyaltyPoints ?? 0} / {LOYALTY_POINTS_TARGET} pontos
                    </div>
                    <p className="text-xs text-slate-400">
                      +1 pt (padrão) · +2 pts (compras &ge; 10.000 Kz) · +3 pts (compras &ge; 25.000 Kz) · Confirmados pelo dono · Aos {LOYALTY_POINTS_TARGET} pts ganhas cupom de {couponDiscountPercent}% na tua conta.
                    </p>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <div className="text-xs text-slate-400">Total acumulado</div>
                    <div className="text-base font-bold text-sky-400">
                      {user.totalPointsEarned ?? 0} pts
                    </div>
                  </div>
                </div>

                <div className="h-2.5 rounded-full bg-[#070E1C] border border-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-amber-400 transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round(((user.loyaltyPoints ?? 0) / LOYALTY_POINTS_TARGET) * 100)
                      )}%`,
                    }}
                  />
                </div>

                {coupons.length > 0 && (
                  <div className="pt-3 border-t border-slate-800 space-y-2">
                    <div className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5 text-amber-400" />
                      Meus Cupons (Uso Único)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {coupons.map((cp) => (
                        <div
                          key={cp.id}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                            cp.status === 'ACTIVE'
                              ? 'bg-[#08101E] border-amber-500/40'
                              : 'bg-[#08101E]/60 border-slate-800 opacity-65'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white font-mono-tabular">
                              {cp.code}
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono-tabular">
                              {cp.discountPercent}% desconto ·{' '}
                              {cp.status === 'ACTIVE'
                                ? 'Ativo (1 uso)'
                                : `Usado no pedido ${cp.usedOrderId || ''}`}
                            </div>
                          </div>
                          {cp.status === 'ACTIVE' && (
                            <button
                              type="button"
                              onClick={() => handleCopyCouponCode(cp.code)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
                            >
                              {copiedCouponCode === cp.code ? 'Copiado' : 'Copiar'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!user ? (
              <div className="rounded-2xl bg-[#0D1729] border border-slate-800 p-10 text-center space-y-4">
                <PackageCheck className="w-10 h-10 text-sky-400 mx-auto" />
                <h2 className="text-lg font-semibold text-white">
                  {savedLocalSnap
                    ? `Sessão guardada de ${savedLocalSnap.user.name}`
                    : 'Histórico guardado por conta'}
                </h2>
                <p className="text-sm text-slate-400 max-w-md mx-auto">
                  {savedLocalSnap
                    ? `Tens ${savedLocalSnap.messages.length} mensagens e ${savedLocalSnap.orders.length} pedidos guardados neste dispositivo. Entra com a tua senha para restaurar todo o histórico.`
                    : 'Ao iniciares sessão pela 2ª vez, encontras todas as tuas conversas, áudios, fotos enviadas e estado dos pedidos (PENDENTE ou VENDIDA ✅ V).'}
                </p>
                <button
                  type="button"
                  onClick={() => setAuthOpen(true)}
                  className="px-6 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold"
                >
                  {savedLocalSnap ? 'Entrar e Restaurar Tudo' : 'Entrar / Criar Conta'}
                </button>
              </div>
            ) : orders.length === 0 ? (
              <div className="rounded-2xl bg-[#0D1729] border border-slate-800 p-10 text-center space-y-3">
                <p className="text-sm text-slate-300">
                  Ainda não tens pedidos registados nesta conta.
                </p>
                <button
                  type="button"
                  onClick={() => navigateTo('store', STORE_BRAND_PATH)}
                  className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold"
                >
                  Escolher Pacote de Diamantes
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((order) => {
                  const isBank = isBankTransferMethod(order.paymentMethod);
                  const matchingProd = products.find((p) => p.id === order.productId);
                  const msg = buildWhatsappOrderMessage({
                    productName: order.productName,
                    priceKz: order.priceKz,
                    region: order.region,
                    uid: order.uid,
                    gameName: order.gameName,
                    paymentMethod: order.paymentMethod,
                    orderId: order.id,
                    bankName: isBank ? ownerPublic.bankName : undefined,
                    bankAccountNumber: isBank ? ownerPublic.bankAccountNumber : undefined,
                    couponCode: order.couponCodeUsed,
                    discountKz: order.discountKz,
                    currencyConfig,
                    internationalPrices: !order.couponCodeUsed ? matchingProd?.internationalPrices : undefined,
                  });
                  const waUrl = buildWhatsappUrl(
                    ownerPublic.whatsappConfigured ? ownerPublic.whatsappDisplay : '',
                    msg
                  );

                  return (
                    <div
                      key={order.id}
                      className="rounded-xl bg-[#0D1729] border border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-3">
                          <span className="text-sm font-bold text-white font-mono-tabular">
                            {order.id}
                          </span>
                          <span className="text-slate-500">·</span>
                          <span className="text-sm font-semibold text-sky-400">
                            {order.productName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2 font-mono-tabular">
                          <span>UID: {order.uid}</span>
                          <span>·</span>
                          <span>{order.paymentMethod}</span>
                          <span>·</span>
                          <span>{order.priceDisplay}</span>
                          {order.couponCodeUsed && (
                            <>
                              <span>·</span>
                              <span className="text-amber-300">
                                Cupom {order.couponCodeUsed} (-{(order.discountKz || 0).toLocaleString('pt-PT')} Kz)
                              </span>
                            </>
                          )}
                        </div>
                        <div className="text-[11px] font-mono-tabular">
                          {order.pointsConfirmed ? (
                            <span className="text-emerald-400">
                              ⭐ +{order.pointsAwarded || 1} pt(s) confirmados na fidelidade
                            </span>
                          ) : order.status !== 'CANCELADA' ? (
                            <span className="text-slate-500">
                              ⏳ Pontos aguardando confirmação do dono/bot
                            </span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {order.status === 'VENDIDA' ? (
                          <span className="text-sm font-bold text-emerald-400 font-mono-tabular">
                            ✅ V · VENDIDA
                          </span>
                        ) : order.status === 'PENDENTE' ? (
                          <>
                            <span className="text-xs font-semibold text-amber-300 font-mono-tabular">
                              PENDENTE
                            </span>
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp
                            </a>
                          </>
                        ) : (
                          <span className="text-xs text-red-400 font-mono-tabular">
                            CANCELADA
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        ) : (
          /* STOREFRONT HOMEPAGE */
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 pb-28 space-y-8">
            {/* Dual Focal Showcase: Store Banner + Official Event Banner */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {storeBanner.enabled && (() => {
                const resolvedCoverUrl = resolveBannerImageUrl(storeBanner.imageUrl);
                return (
                  <div
                    className={`${
                      bannerConfig.enabled ? 'lg:col-span-7' : 'lg:col-span-12'
                    } relative rounded-2xl overflow-hidden border border-sky-400/35 bg-[#030509] min-h-[430px] sm:min-h-[460px] flex flex-col justify-end shadow-[0_24px_60px_-20px_rgba(14,165,233,0.3)]`}
                  >
                    <img
                      src={resolvedCoverUrl}
                      alt={storeBanner.title || 'Capa Oficial SHIGARAK SHOP'}
                      className="absolute inset-0 w-full h-full object-cover object-center"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#03060E]/95 via-[#03060E]/55 via-45% to-transparent" />

                    <div className="relative z-10 p-5 sm:p-7 flex flex-col justify-end gap-3.5">
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-sky-400">
                          {storeBanner.badge || `SHIGARAK SHOP · ${STORE_COMPARISON_TITLE}`}
                        </div>
                        <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-extrabold text-white tracking-tight leading-tight text-balance max-w-xl">
                          {storeBanner.title || `SHIGARAK SHOP — ${STORE_COMPARISON_TITLE}`}
                        </h1>
                        <p className="text-xs sm:text-sm text-slate-200/95 max-w-lg leading-relaxed line-clamp-2">
                          {storeBanner.subtitle}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => scrollToCatalogSection(storeBanner.targetTab || 'COMPRAR')}
                          className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-2 shadow-lg shadow-sky-900/40 cursor-pointer"
                        >
                          <ShoppingBag className="w-4 h-4 shrink-0" />
                          <span>
                            {storeBanner.ctaText && !/shiga\s*bot/i.test(storeBanner.ctaText)
                              ? storeBanner.ctaText
                              : 'Ver Pacotes Agora'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDownloadOpen(true)}
                          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-2 shadow-lg shadow-emerald-900/40 cursor-pointer"
                        >
                          <Download className="w-4 h-4 shrink-0" />
                          <span>Baixar App (PC &amp; Telefone)</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {bannerConfig.enabled && (
                <div
                  className={`${
                    storeBanner.enabled ? 'lg:col-span-5' : 'lg:col-span-12'
                  } relative rounded-2xl overflow-hidden border border-amber-400/40 bg-[#070F1F] min-h-[260px] sm:min-h-[300px] lg:min-h-[460px] flex flex-col justify-end shadow-[0_24px_60px_-20px_rgba(245,158,11,0.2)]`}
                >
                  <img
                    src={resolveBannerImageUrl(bannerConfig.imageUrl)}
                    alt={bannerConfig.title || 'Evento SHIGARAK SHOP'}
                    className="absolute inset-0 w-full h-full object-cover object-center"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#050B18]/96 via-[#060C1C]/78 to-[#050B18]/20" />

                  <div className="relative z-10 p-5 sm:p-6 space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300 truncate">
                      {bannerConfig.badge || 'EVENTO DIAMANTES · DESDE 800 KZ'}
                    </div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-snug text-balance">
                      {bannerConfig.title}
                    </h2>
                    <p className="text-xs text-slate-200/95 leading-relaxed line-clamp-2">
                      {bannerConfig.subtitle}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={scrollToEventSection}
                        className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold transition-colors inline-flex items-center gap-2 cursor-pointer"
                      >
                        <Sparkles className="w-4 h-4 shrink-0" />
                        <span>{bannerConfig.ctaText || 'Ver Pacotes do Evento'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Official Personalized Link & Trust Seals Strip */}
            <section className="rounded-2xl bg-[#091326]/90 backdrop-blur-md border border-slate-700/70 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-medium">
                <span className="text-emerald-300 flex items-center gap-1.5 whitespace-nowrap">
                  <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  {DELIVERY_SEAL_TEXT}
                </span>
                <span className="text-sky-200 flex items-center gap-1.5 whitespace-nowrap">
                  <CreditCard className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  {PAYMENT_SEAL_TEXT}
                </span>
              </div>

              <div className="flex items-center gap-2.5 min-w-0 max-w-full">
                <a
                  href={directStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] font-mono-tabular text-sky-300 hover:text-sky-200 underline truncate max-w-[260px] sm:max-w-[360px] inline-flex items-center gap-1"
                  title={`Abrir loja diretamente: ${directStoreUrl}`}
                >
                  <ExternalLink className="w-3 h-3 shrink-0" />
                  <span className="truncate">{directStoreUrl}</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyStoreLink}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-[11px] font-semibold text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {linkCopied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
                      Copiado!
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-sky-400" />
                      Copiar Link
                    </>
                  )}
                </button>
              </div>
            </section>

            {/* Recarregar Conta com UID + Região + Pagamento */}
            <section className="rounded-2xl bg-[#0B1528]/90 backdrop-blur-md border border-slate-700/70 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    01. Recarregar conta com UID
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Seleciona a tua região (
                    {region === 'Angola'
                      ? 'Preços principais em Kwanzas · sem taxa'
                      : `1 ${regionCurrencyMeta.code} = ${regionCurrencyMeta.rateKzPerUnit} Kz · ${INTERNATIONAL_FEE_NOTE}`}
                    ) e a forma de pagamento ({ownerPublic.bankName} · Conta {ownerPublic.bankAccountNumber})
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                  <select
                    value={region}
                    onChange={(e) => setRegion(e.target.value as RegionOption)}
                    aria-label="Região"
                    className="px-3 py-2 rounded-lg bg-[#08101E] border border-slate-700 text-xs font-medium text-white focus:outline-none focus:border-sky-500"
                  >
                    {REGIONS.map((r) => {
                      const rMeta = getRegionCurrencyMeta(r, currencyConfig);
                      return (
                        <option key={r} value={r}>
                          {r} ({rMeta.label})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    UID Free Fire
                  </label>
                  <input
                    type="text"
                    value={uid}
                    onChange={(e) => setUid(e.target.value)}
                    placeholder="Ex: 123456789"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white font-mono-tabular placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nome no Jogo
                  </label>
                  <input
                    type="text"
                    value={gameName}
                    onChange={(e) => setGameName(e.target.value)}
                    placeholder="Teu nick no Free Fire"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Pagamento
                  </label>
                  <div className="relative">
                    <CreditCard className="w-4 h-4 text-sky-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      aria-label="Forma de pagamento"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
                    >
                      {getPaymentOptionsForRegion(region).map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#08101E] border border-slate-800/90 p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-sky-300">{regionPaymentGuide.title}</div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {regionPaymentGuide.cryptoOptionTitle && regionPaymentGuide.cryptoOptionBody && (
                    <div className="rounded-lg bg-[#0B1528] border border-sky-800/50 p-2.5 space-y-1">
                      <div className="font-semibold text-emerald-300">{regionPaymentGuide.cryptoOptionTitle}</div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{regionPaymentGuide.cryptoOptionBody}</p>
                    </div>
                  )}
                  {regionPaymentGuide.nonCryptoOptionTitle && regionPaymentGuide.nonCryptoOptionBody && (
                    <div className="rounded-lg bg-[#0B1528] border border-slate-700/70 p-2.5 space-y-1">
                      <div className="font-semibold text-sky-200">{regionPaymentGuide.nonCryptoOptionTitle}</div>
                      <p className="text-[11px] text-slate-300 leading-relaxed">{regionPaymentGuide.nonCryptoOptionBody}</p>
                    </div>
                  )}
                </div>
                <div className="space-y-0.5 text-[11px] text-amber-200/90 leading-relaxed">
                  {regionPaymentGuide.warnings.map((w) => (
                    <div key={w}>• {w}</div>
                  ))}
                </div>
              </div>
            </section>

            {/* Tabs COMPRAR / EVENTO + Denominação Grid */}
            <section id="denominacao-section" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-white">02. Denominação</h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {STORE_COMPARISON_TITLE} · {DELIVERY_SEAL_TEXT} · {PAYMENT_SEAL_TEXT}
                  </p>
                </div>

                {/* COMPRAR / EVENTO Tabs */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0D1729] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setActiveTab('COMPRAR')}
                    className={`px-5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'COMPRAR'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    COMPRAR
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('EVENTO')}
                    className={`px-5 py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      activeTab === 'EVENTO'
                        ? 'bg-sky-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    EVENTO
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {tabProducts.map((item) => {
                  const isSelected = selectedProduct.id === item.id;
                  const savingsKz = Math.max(0, item.achigamePriceKz - item.priceKz);

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedProductId(item.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedProductId(item.id);
                        }
                      }}
                      className={`group rounded-2xl p-4 border backdrop-blur-md transition-all cursor-pointer flex flex-col justify-between gap-3.5 ${
                        isSelected
                          ? 'bg-[#112242]/95 border-sky-400 shadow-[0_16px_40px_-16px_rgba(56,189,248,0.35)]'
                          : 'bg-[#0A1529]/90 border-slate-700/70 hover:border-sky-500/45 hover:-translate-y-0.5'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <img
                          src={resolveProductImageUrl(item)}
                          alt={item.name}
                          className="w-15 h-15 rounded-xl object-cover border border-slate-700/70 shrink-0 bg-[#060E1D]"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-white truncate">
                              {item.name}
                            </h3>
                            {isSelected && (
                              <Check className="w-4 h-4 text-sky-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5 truncate">
                            {item.bonusText ? (
                              <span className="text-amber-300 font-bold tracking-wide">
                                {item.bonusText}
                              </span>
                            ) : (
                              <span>{item.shortLabel}</span>
                            )}
                          </div>
                          <div className="text-[11px] text-emerald-300/90 mt-1 truncate">
                            ⚡ {DELIVERY_SEAL_TEXT}
                          </div>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80 flex items-end justify-between gap-2">
                        <div>
                          <div className="text-xl font-extrabold text-sky-400 font-condensed tracking-wide tabular-nums">
                            {formatPriceByRegion(item.priceKz, region, currencyConfig, item.internationalPrices)}
                          </div>
                          {region !== 'Angola' && (
                            <div className="text-[11px] text-sky-300/80 font-mono-tabular">
                              {INTERNATIONAL_FEE_NOTE} · {item.priceKz.toLocaleString('pt-PT')} Kz
                            </div>
                          )}
                          <div className="text-[11px] text-slate-400 font-mono-tabular">
                            Mercado: {item.achigamePriceKz.toLocaleString('pt-PT')} Kz ·{' '}
                            <span className="text-emerald-400">
                              Poupas {savingsKz.toLocaleString('pt-PT')} Kz
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedProductId(item.id);
                            setDetailProductId(item.id);
                            navigateTo('product', STORE_BRAND_PATH);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                        >
                          Detalhes
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Loyalty Points & Coupons Strip */}
            <section className="rounded-2xl bg-[#0B1528]/90 backdrop-blur-md border border-slate-700/70 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Star className="w-4 h-4" />
                    Pontos de Fidelidade &amp; Cupons de Desconto
                  </div>
                  <h2 className="text-lg font-bold text-white">
                    {user
                      ? `${user.loyaltyPoints ?? 0} / ${LOYALTY_POINTS_TARGET} pontos acumulados`
                      : `Ganha 1 a 3 pontos por compra — aos ${LOYALTY_POINTS_TARGET} pts ganhas Cupom (${couponDiscountPercent}% desc.)`}
                  </h2>
                  <p className="text-xs text-slate-400">
                    Cada compra confirmada pelo dono soma 1 pt (padrão), 2 pts (&ge; 10.000 Kz) ou 3 pts (&ge; 25.000 Kz). Ao completar {LOYALTY_POINTS_TARGET} pontos, ganhas automaticamente um cupom de uso único na tua conta!
                  </p>
                </div>

                {user ? (
                  <button
                    type="button"
                    onClick={() => navigateTo('orders', STORE_BRAND_PATH)}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Ticket className="w-4 h-4" />
                    {coupons.filter((c) => c.status === 'ACTIVE').length > 0
                      ? `Ver Cupons Ativos (${coupons.filter((c) => c.status === 'ACTIVE').length})`
                      : 'Ver Meus Pontos'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAuthOpen(true)}
                    className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors shrink-0 cursor-pointer"
                  >
                    Entrar para Juntar Pontos
                  </button>
                )}
              </div>

              {user && (
                <div className="space-y-3">
                  <div className="h-2.5 rounded-full bg-[#070E1C] border border-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(((user.loyaltyPoints ?? 0) / LOYALTY_POINTS_TARGET) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  {coupons.filter((c) => c.status === 'ACTIVE').length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-xs text-slate-400">Cupons ativos (1 uso):</span>
                      {coupons
                        .filter((c) => c.status === 'ACTIVE')
                        .map((cp) => (
                          <button
                            key={cp.id}
                            type="button"
                            onClick={() => handleCopyCouponCode(cp.code)}
                            className="px-3 py-1.5 rounded-lg bg-[#08101E] border border-amber-500/45 hover:border-amber-400 text-xs font-mono-tabular text-amber-300 flex items-center gap-1.5 cursor-pointer"
                          >
                            <Ticket className="w-3.5 h-3.5" />
                            <span>
                              {cp.code} (-{cp.discountPercent}%)
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {copiedCouponCode === cp.code ? '· Copiado!' : '· Copiar'}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Year-End Raffle Showcase (Top Buyers) */}
            {raffleShowcase?.enabled && (
              <section className="rounded-2xl bg-[#0B1528]/90 backdrop-blur-md border border-slate-700/70 p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                  <div className="space-y-1">
                    <div className="text-xs font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1.5">
                      <Trophy className="w-4 h-4 text-amber-400" />
                      03. Sorteio de Fim de Ano {raffleShowcase.year}
                    </div>
                    <h2 className="text-lg sm:text-xl font-extrabold text-white">
                      {raffleShowcase.prizeTitle}
                    </h2>
                    <p className="text-xs text-slate-400 max-w-2xl">
                      {raffleShowcase.prizeDescription}
                    </p>
                  </div>
                  <div className="text-right font-mono-tabular text-xs text-slate-400">
                    Top {raffleShowcase.topBuyersLimit} Compradores de {raffleShowcase.year}
                  </div>
                </div>

                {raffleShowcase.winners.length > 0 && (
                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                        <Trophy className="w-4 h-4" />
                        Vencedor Oficial do Sorteio {raffleShowcase.winners[0].year}
                      </div>
                      <div className="text-base font-extrabold text-white">
                        {raffleShowcase.winners[0].displayName} — {raffleShowcase.winners[0].prizeTitle}
                      </div>
                    </div>
                    <div className="text-xs text-amber-200 font-mono-tabular">
                      {raffleShowcase.winners[0].soldOrdersCount} compras confirmadas
                    </div>
                  </div>
                )}

                {raffleShowcase.topBuyers.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">
                    O ranking de {raffleShowcase.year} será preenchido automaticamente conforme os clientes confirmarem as primeiras compras na loja.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 rounded-xl bg-[#08101E] border border-slate-800">
                    {raffleShowcase.topBuyers.map((entry) => (
                      <div
                        key={`${entry.rank}-${entry.displayName}`}
                        className="px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center font-bold font-mono-tabular shrink-0 ${
                              entry.rank === 1
                                ? 'bg-amber-500 text-slate-950'
                                : entry.rank === 2
                                  ? 'bg-slate-300 text-slate-950'
                                  : entry.rank === 3
                                    ? 'bg-amber-700 text-white'
                                    : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            #{entry.rank}
                          </span>
                          <span className="font-semibold text-white truncate">
                            {entry.displayName}
                          </span>
                        </div>
                        <div className="text-right font-mono-tabular text-xs shrink-0">
                          <span className="text-sky-400 font-bold">
                            {entry.soldOrdersCount} compra{entry.soldOrdersCount === 1 ? '' : 's'}
                          </span>
                          <span className="text-slate-500 mx-1.5">·</span>
                          <span className="text-slate-300">
                            {entry.totalSpentKz.toLocaleString('pt-PT')} Kz
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Cloud-Persisted Public Site / App Reviews & Comments (Always Visible Before & After Login) */}
            <section
              id="avaliacoes-section"
              className="rounded-2xl bg-[#0A1428]/95 backdrop-blur-md border border-sky-500/25 p-5 sm:p-7 space-y-6 shadow-[0_24px_60px_-24px_rgba(14,165,233,0.18)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/90 pb-5">
                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-sky-400">
                    Avaliações Públicas na Nuvem · Visíveis para Todos
                  </div>
                  <h2 className="text-xl font-extrabold text-white">
                    04. Avaliações do Site &amp; Comentários
                  </h2>
                  <p className="text-xs text-slate-400">
                    Comentários guardados permanentemente na nuvem e moderados pelo dono da loja.
                  </p>
                </div>

                <div className="flex items-center gap-4 font-mono-tabular bg-[#070E1C] border border-slate-800 rounded-xl px-4 py-2.5">
                  <div className="flex items-center gap-1.5 text-amber-400">
                    <Star className="w-5 h-5 fill-amber-400" />
                    <span className="text-2xl font-extrabold text-white">
                      {reviewStats && reviewStats.totalReviews > 0
                        ? reviewStats.averageRating.toFixed(1)
                        : '5.0'}
                    </span>
                    <span className="text-xs text-slate-400">/ 5.0</span>
                  </div>
                  <span className="text-xs text-slate-300 border-l border-slate-800 pl-3">
                    {reviewStats?.totalReviews ?? reviews.length}{' '}
                    {(reviewStats?.totalReviews ?? reviews.length) === 1
                      ? 'avaliação'
                      : 'avaliações'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Summary Distribution + Submit Rating Form */}
                <div className="lg:col-span-5 space-y-4">
                  {/* Star Breakdown Bars */}
                  <div className="rounded-xl bg-[#070F1E] border border-slate-800/90 p-4 space-y-2">
                    {([5, 4, 3, 2, 1] as const).map((starLevel) => {
                      const count = reviewStats?.distribution?.[starLevel] ?? 0;
                      const total = reviewStats?.totalReviews || reviews.length || 0;
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                      return (
                        <div key={starLevel} className="flex items-center gap-2.5 text-xs font-mono-tabular">
                          <span className="w-9 text-amber-300 font-semibold shrink-0">
                            {starLevel}★
                          </span>
                          <div className="flex-1 h-2 rounded-full bg-slate-800/90 overflow-hidden">
                            <div
                              className="h-full bg-amber-400 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-8 text-right text-slate-400 shrink-0">
                            {count}
                          </span>
                        </div>
                      );
                    })}
                    <div className="pt-2 border-t border-slate-800/80 text-[11px] text-sky-300/90 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                      <span>Moderação ativa contra comentários ofensivos.</span>
                    </div>
                  </div>

                  {/* Submit Rating Form */}
                  <form
                    onSubmit={handleSubmitReview}
                    className="rounded-xl bg-[#08101E] border border-slate-800 p-4 space-y-3.5"
                  >
                    <div className="text-xs font-semibold text-white">
                      {user ? `Avaliar como ${user.name}` : 'Deixar a tua avaliação pública'}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((starVal) => (
                        <button
                          key={starVal}
                          type="button"
                          onClick={() => setReviewRatingInput(starVal)}
                          aria-label={`Nota ${starVal} estrelas`}
                          className="p-1 cursor-pointer transition-transform hover:scale-110"
                        >
                          <Star
                            className={`w-6 h-6 ${
                              starVal <= reviewRatingInput
                                ? 'text-amber-400 fill-amber-400'
                                : 'text-slate-600'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 text-xs font-mono-tabular text-amber-300">
                        {reviewRatingInput}/5
                      </span>
                    </div>

                    <textarea
                      rows={3}
                      value={reviewCommentInput}
                      onChange={(e) => setReviewCommentInput(e.target.value)}
                      placeholder="Escreve o que achaste do atendimento, preços e entrega em 5 min na SHIGARAK SHOP..."
                      className="w-full px-3 py-2.5 rounded-lg bg-[#050A14] border border-slate-700 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500 resize-none"
                    />

                    {reviewError && (
                      <div className="text-xs text-red-300 bg-red-950/60 border border-red-800/60 rounded-lg px-3 py-2">
                        {reviewError}
                      </div>
                    )}
                    {reviewSavedMsg && (
                      <div className="text-xs text-emerald-300 bg-emerald-950/50 border border-emerald-700/50 rounded-lg px-3 py-2">
                        {reviewSavedMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={reviewSubmitting || Boolean(banned)}
                      className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {reviewSubmitting ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      <span>{user ? 'Publicar Avaliação' : 'Entrar para Avaliar'}</span>
                    </button>
                  </form>
                </div>

                {/* Public Comments List */}
                <div className="lg:col-span-7 space-y-3 max-h-[460px] overflow-y-auto pr-1">
                  {reviews.length === 0 ? (
                    <div className="rounded-xl bg-[#08101E] border border-slate-800 p-8 text-center text-xs text-slate-400">
                      Ainda não há comentários publicados. Sê o primeiro a avaliar a SHIGARAK SHOP!
                    </div>
                  ) : (
                    reviews.map((rev) => {
                      const initials = (rev.userName || 'C')
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() || '')
                        .join('');
                      return (
                        <div
                          key={rev.id}
                          className="rounded-xl bg-[#070F1E] border border-slate-800/90 hover:border-sky-500/35 transition-colors p-4 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 text-xs min-w-0">
                              <span className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 font-bold flex items-center justify-center shrink-0">
                                {initials}
                              </span>
                              <div className="min-w-0">
                                <div className="font-bold text-white truncate">{rev.userName}</div>
                                {rev.verifiedBuyer && (
                                  <div className="text-[11px] text-emerald-400 font-medium">
                                    Comprador Verificado
                                  </div>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`w-3.5 h-3.5 ${
                                    s <= rev.rating
                                      ? 'text-amber-400 fill-amber-400'
                                      : 'text-slate-700'
                                  }`}
                                />
                              ))}
                              <span className="text-[11px] text-slate-500 font-mono-tabular ml-1.5">
                                {new Date(rev.updatedAt || rev.createdAt).toLocaleDateString('pt-PT')}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                            {rev.comment}
                          </p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Quiet Footer with Link Oficial https://shigarakshop.shop/recargasfreefire + Admin link -> /recargasfreefire/admin */}
      <footer className="relative z-10 border-t border-slate-800/80 bg-[#060B15]/95 backdrop-blur-md px-4 sm:px-6 py-6 mb-16">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            SHIGARAK SHOP · {STORE_COMPARISON_TITLE} · WhatsApp {OWNER_OFFICIAL_PHONE_DISPLAY} · {DELIVERY_SEAL_TEXT} | Pagamento Multicaixa Express / RedotPay USDT / Binance P2P / Payoneer / PayPal
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href={directStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:text-sky-200 underline transition-colors inline-flex items-center gap-1.5 max-w-[260px] sm:max-w-[340px]"
              title={`Abrir diretamente a loja: ${directStoreUrl}`}
            >
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate font-mono-tabular">{directStoreUrl}</span>
            </a>
            <button
              type="button"
              onClick={handleCopyStoreLink}
              className="hover:text-sky-300 transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              {linkCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Link copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copiar Link</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setDownloadOpen(true)}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Baixar App (PC / Telefone)
            </button>
            <button
              type="button"
              onClick={() => navigateTo('orders', STORE_BRAND_PATH)}
              className="hover:text-slate-300 transition-colors cursor-pointer"
            >
              Meus Pedidos
            </button>
            <a
              href={ADMIN_BRAND_PATH}
              onClick={(e) => {
                e.preventDefault();
                navigateTo('admin', ADMIN_BRAND_PATH);
              }}
              className="text-slate-600 hover:text-slate-400 transition-colors"
            >
              Admin
            </a>
          </div>
        </div>
      </footer>

      {/* Fixed Bottom Checkout Bar (Total + Comprar agora) */}
      {route === 'store' && selectedProduct && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-800 bg-[#0A1326]/95 backdrop-blur-md">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-xs text-slate-400 truncate">
                {selectedProduct.name}
                {uid ? ` · UID ${uid}` : ' · Insere o UID'}
              </div>
              <div className="text-base sm:text-lg font-extrabold text-white font-mono-tabular truncate">
                Total: {formatPriceByRegion(selectedProduct.priceKz, region, currencyConfig, selectedProduct.internationalPrices)}
                {region !== 'Angola' && (
                  <span className="ml-2 text-xs font-normal text-slate-400">
                    ({INTERNATIONAL_FEE_NOTE})
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(banned)}
                onClick={() => setCheckoutOpen(true)}
                className="px-5 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-xs sm:text-sm font-bold text-white transition-colors flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                Comprar agora
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals & Drawers */}
      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onSuccess={handleAuthSuccess}
        initialEmail={savedLocalSnap?.user.email}
      />

      <AppDownloadModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        products={products}
        ownerPublic={ownerPublic}
      />

      <CheckoutModal
        open={checkoutOpen}
        onClose={() => setCheckoutOpen(false)}
        product={selectedProduct}
        uid={uid}
        gameName={gameName}
        region={region}
        currencyConfig={currencyConfig}
        paymentMethod={paymentMethod}
        onChangeUid={setUid}
        onChangeGameName={setGameName}
        onChangePaymentMethod={setPaymentMethod}
        user={user}
        token={token}
        banned={banned}
        coupons={coupons}
        onOpenAuth={() => {
          setCheckoutOpen(false);
          setAuthOpen(true);
        }}
        onOrderCreated={(order) => setOrders((prev) => [order, ...prev])}
        onLoyaltyUpdated={(payload) => {
          if (payload.user) setUser(payload.user);
          if (payload.coupons) setCoupons(payload.coupons);
        }}
      />
    </div>
  );
}
