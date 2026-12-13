export type StoreTab = 'COMPRAR' | 'EVENTO';

export type RegionOption =
  | 'Angola'
  | 'Brasil'
  | 'Portugal'
  | 'Moçambique'
  | 'Europa'
  | 'USA'
  | 'Outro';

export type PaymentMethod =
  | 'Multicaixa Express / PayPay'
  | 'Multicaixa Express'
  | 'Transferência / Banco BAI (Conta: 28769595210001)'
  | 'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)'
  | 'Pix / Visa (Binance P2P ou PayPal)'
  | 'MB Way / Visa / SEPA (Payoneer ou PayPal)'
  | 'e-Mola / m-Pesa / Visa (Binance P2P)'
  | 'Visa (Link PayPal ou Payoneer)'
  | 'Cartão Visa RedotPay'
  | 'USDT TRC20'
  | 'WhatsApp';

export type OrderStatus = 'PENDENTE' | 'VENDIDA' | 'CANCELADA';

export const STORE_COMPARISON_TITLE = 'A Loja Mais Barato De Angola';
export const DEFAULT_BANK_NAME = 'Banco BAI';
export const DEFAULT_BANK_ACCOUNT = '28769595210001';
export const STORE_BRAND_PATH = '/recargasfreefire';
export const ADMIN_BRAND_PATH = '/recargasfreefire/admin';
export const LEGACY_STORE_BRAND_PATH = '/SHIGARAK-SHOP';
export const OFFICIAL_BRANDED_URL = 'https://shigarakshop.shop/recargasfreefire';
export const OFFICIAL_ADMIN_BRANDED_URL = 'https://shigarakshop.shop/recargasfreefire/admin';
export const OWNER_OFFICIAL_PHONE_LOCAL = '930548984';
export const OWNER_OFFICIAL_PHONE_DISPLAY = '930 548 984';
export const DELIVERY_SEAL_TEXT = 'Entrega em 5 min via ID';
export const PAYMENT_SEAL_TEXT = 'Pagamento Multicaixa Express / PayPay';
export const INTERNATIONAL_FEE_NOTE = 'Taxa de envio incluída (6%)';
export const USDT_ALERT_THRESHOLD_KZ = 1300;
export const USDT_ALERT_MESSAGE = 'Chefe, tens de subir os preços 10% senão vais perder';
export const STORE_BACKGROUND_IMAGE = '/assets/aistudio/IMG_20261207_152050_867_120511fc.webp';

export interface StoreBannerConfig {
  enabled: boolean;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  targetTab: StoreTab;
  imageUrl: string;
  eventTag?: string;
  updatedAt: string;
}

export const DEFAULT_SHOP_BANNER: StoreBannerConfig = {
  enabled: true,
  badge: 'SHIGARAK SHOP · LOJA OFICIAL',
  title: 'SHIGARAK SHOP — A Loja Mais Barato De Angola',
  subtitle:
    'Recargas Free Fire diretas no UID com entrega em 5 min via ID, pagamento Multicaixa Express / PayPay e WhatsApp 930 548 984.',
  ctaText: 'Ver Pacotes Agora',
  targetTab: 'COMPRAR',
  imageUrl: STORE_BACKGROUND_IMAGE,
  eventTag: 'A Loja Mais Barato De Angola',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

export const DEFAULT_STORE_BANNER: StoreBannerConfig = {
  enabled: true,
  badge: 'EVENTO DIAMANTES · DESDE 800 KZ',
  title: 'EVENTO DIAMANTES - Desde 800 Kz - SHIGARAK SHOP',
  subtitle:
    'Passe Booyah Normal só 1.450 Kz (sem nível, sem combo, direto no teu ID) e diamantes a partir de 800 Kz! Entrega em 5 min via ID.',
  ctaText: 'Ver Pacotes do Evento',
  targetTab: 'EVENTO',
  imageUrl: 'preset:diamonds',
  eventTag: 'EVENTO DIAMANTES · Desde 800 Kz',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

export interface BannerCampaignPreset {
  id: string;
  category: 'feriado' | 'evento' | 'loja';
  label: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  targetTab: StoreTab;
  imageUrl: string;
  eventTag: string;
}

export const BANNER_PRESET_CAMPAIGNS: BannerCampaignPreset[] = [
  {
    id: 'preset-natal',
    category: 'feriado',
    label: '🎄 Natal Free Fire (Dezembro)',
    badge: 'EVENTO DE NATAL · DEZEMBRO',
    title: 'Natal Free Fire · Diamantes com Preço Especial',
    subtitle:
      'Ofertas festivas de Natal na SHIGARAK SHOP com entrega rápida no UID e poupança garantida.',
    ctaText: 'Ver Pacotes de Natal',
    targetTab: 'EVENTO',
    imageUrl: 'preset:natal',
    eventTag: 'Natal SHIGARAK SHOP',
  },
  {
    id: 'preset-ano-novo',
    category: 'feriado',
    label: '🎆 Ano Novo & Réveillon',
    badge: 'ANO NOVO · RÉVEILLON SHIGARAK',
    title: 'Começa o Ano Novo Cheio de Diamantes no Free Fire',
    subtitle:
      'Entra no novo ano com skins e passes novos gastando menos kwanzas com entrega imediata.',
    ctaText: 'Ver Ofertas de Ano Novo',
    targetTab: 'EVENTO',
    imageUrl: 'preset:anonovo',
    eventTag: 'Especial Ano Novo',
  },
  {
    id: 'preset-independencia',
    category: 'feriado',
    label: '🇦🇴 Dia da Independência (11 Novembro)',
    badge: '11 DE NOVEMBRO · INDEPENDÊNCIA DE ANGOLA',
    title: 'Especial 11 de Novembro · Descontos para Toda Angola',
    subtitle:
      'Celebra o Dia da Independência com recargas rápidas por Multicaixa Express e Banco BAI.',
    ctaText: 'Aproveitar Feriado',
    targetTab: 'EVENTO',
    imageUrl: 'preset:feriados',
    eventTag: '11 de Novembro Angola',
  },
  {
    id: 'preset-paz',
    category: 'feriado',
    label: '🕊️ Dia da Paz (4 de Abril)',
    badge: '4 DE ABRIL · DIA DA PAZ EM ANGOLA',
    title: 'Feriado da Paz com Bónus nos Pacotes Free Fire',
    subtitle:
      'Recarrega o teu UID em segundos neste feriado nacional com o melhor preço do país.',
    ctaText: 'Ver Promoção da Paz',
    targetTab: 'EVENTO',
    imageUrl: 'preset:feriados',
    eventTag: '4 de Abril Dia da Paz',
  },
  {
    id: 'preset-herois',
    category: 'feriado',
    label: '⚔️ Dia dos Heróis Nacionais (17 Setembro)',
    badge: '17 DE SETEMBRO · HERÓIS NACIONAIS',
    title: 'Especial Heróis Nacionais · Combos Free Fire',
    subtitle:
      'Preços especiais nos packs mais procurados e Passe Booyah direto na tua conta.',
    ctaText: 'Ver Combos do Feriado',
    targetTab: 'EVENTO',
    imageUrl: 'preset:feriados',
    eventTag: '17 de Setembro',
  },
  {
    id: 'preset-mulher',
    category: 'feriado',
    label: '💐 Dia da Mulher & Dia da Mãe',
    badge: 'HOMENAGEM ESPECIAL · SHIGARAK SHOP',
    title: 'Especial Dia da Mulher · Presenteia com Diamantes',
    subtitle:
      'Surpreende quem joga contigo com diamantes e passes enviados em minutos via UID.',
    ctaText: 'Ver Pacotes Especiais',
    targetTab: 'EVENTO',
    imageUrl: 'preset:feriados',
    eventTag: 'Especial Dia da Mulher',
  },
  {
    id: 'preset-carnaval',
    category: 'feriado',
    label: '🎭 Carnaval de Angola',
    badge: 'CARNAVAL · FESTA DE DIAMANTES',
    title: 'Carnaval Free Fire com Descontos em Folia',
    subtitle:
      'Aproveita o Carnaval com packs promocionais para roletas, emotes e skins festivas.',
    ctaText: 'Ver Pacotes Carnaval',
    targetTab: 'EVENTO',
    imageUrl: 'preset:feriados',
    eventTag: 'Carnaval SHIGARAK',
  },
  {
    id: 'preset-pascoa',
    category: 'feriado',
    label: '🐣 Páscoa Gamer Free Fire',
    badge: 'PÁSCOA · SURPRESA DE DIAMANTES',
    title: 'Páscoa Free Fire · Mais Dimas por Menos Kwanzas',
    subtitle:
      'Comemora a Páscoa com recargas económicas e entrega imediata via WhatsApp do dono.',
    ctaText: 'Ver Ofertas de Páscoa',
    targetTab: 'EVENTO',
    imageUrl: 'preset:diamonds',
    eventTag: 'Páscoa Free Fire',
  },
  {
    id: 'preset-namorados',
    category: 'feriado',
    label: '❤️ Dia dos Namorados (14 Fev)',
    badge: '14 DE FEVEREIRO · ESPECIAL DUO',
    title: 'Dia dos Namorados · Recargas para o Teu Duo',
    subtitle:
      'Garante skins de casal e Passe Booyah para ti e para o teu duo com poupança real.',
    ctaText: 'Ver Combos Duo',
    targetTab: 'EVENTO',
    imageUrl: 'preset:pass',
    eventTag: 'Dia dos Namorados',
  },
  {
    id: 'preset-black-friday',
    category: 'feriado',
    label: '🖤 Black Friday & Mega Liquidação',
    badge: 'BLACK FRIDAY · PREÇOS NO CHÃO',
    title: 'Black Friday SHIGARAK · Maior Desconto do Ano',
    subtitle:
      'Todos os pacotes de diamantes e assinaturas com valores imbatíveis em Angola.',
    ctaText: 'Ver Black Friday',
    targetTab: 'EVENTO',
    imageUrl: 'preset:hero',
    eventTag: 'Black Friday Angola',
  },
  {
    id: 'preset-halloween',
    category: 'feriado',
    label: '🎃 Halloween Free Fire',
    badge: 'HALLOWEEN · NOITE DE DIAMANTES',
    title: 'Halloween Free Fire · Prepara-te para os Eventos',
    subtitle:
      'Garante já os teus diamantes para as skins raras de Halloween com entrega rápida.',
    ctaText: 'Ver Pacotes Halloween',
    targetTab: 'EVENTO',
    imageUrl: 'preset:hero',
    eventTag: 'Halloween Free Fire',
  },
  {
    id: 'preset-booyah-pass',
    category: 'evento',
    label: '🎫 Temporada Passe Booyah · Promoção',
    badge: 'TEMPORADA BOOYAH · EVENTO DE PASSE',
    title: 'Passe Booyah & Premium Plus com Desconto Real',
    subtitle:
      'Ativa o teu Passe Booyah ou combo com diamantes extras pagando menos que no mercado.',
    ctaText: 'Ver Passes & Combos',
    targetTab: 'EVENTO',
    imageUrl: 'preset:pass',
    eventTag: 'Passe Booyah da Temporada',
  },
  {
    id: 'preset-mega-packs',
    category: 'evento',
    label: '💎 Mega Recarga · Roletas & Incubadoras',
    badge: 'MEGA RECARGA · MAIS VENDIDOS',
    title: 'Packs de 624 a 6720 Dimas com Poupança Máxima',
    subtitle:
      'Prepara a conta para roletas e incubadoras gastando menos kwanzas via UID.',
    ctaText: 'Escolher Mega Pack',
    targetTab: 'COMPRAR',
    imageUrl: 'preset:diamonds',
    eventTag: 'Roleta & Incubadora',
  },
  {
    id: 'preset-loja-oficial',
    category: 'loja',
    label: '🛡️ Banner Oficial da Loja · SHIGARAK SHOP',
    badge: 'SHIGARAK SHOP · LOJA OFICIAL',
    title: 'SHIGARAK SHOP — A Loja Mais Barato De Angola',
    subtitle:
      'Recargas Free Fire diretas no UID com entrega imediata, histórico na conta e atendimento direto no WhatsApp.',
    ctaText: 'Ver Pacotes Agora',
    targetTab: 'COMPRAR',
    imageUrl: STORE_BACKGROUND_IMAGE,
    eventTag: 'A Loja Mais Barato De Angola',
  },
  {
    id: 'preset-loja-escudo',
    category: 'loja',
    label: '⚔️ Escudo Vermelho · SHIGARAK SHOP',
    badge: 'SHIGARAK SHOP · EDIÇÃO ESCUDO',
    title: 'SHIGARAK SHOP — A Loja Mais Barato De Angola',
    subtitle:
      'Recargas Free Fire diretas no UID com entrega imediata, histórico na conta e atendimento direto no WhatsApp.',
    ctaText: 'Ver Pacotes Agora',
    targetTab: 'COMPRAR',
    imageUrl: 'preset:loja',
    eventTag: 'A Loja Mais Barato De Angola',
  },
  {
    id: 'preset-emblem-oficial',
    category: 'loja',
    label: '💠 Emblema Clássico · SHIGARAK SHOP',
    badge: 'EDIÇÃO OFICIAL · MELHOR PREÇO DE ANGOLA',
    title: 'SHIGARAK SHOP — Recargas Oficiais em Segundos',
    subtitle:
      'Paga por Multicaixa Express, Banco BAI ou WhatsApp com segurança total e histórico guardado.',
    ctaText: 'Explorar Pacotes',
    targetTab: 'COMPRAR',
    imageUrl: STORE_BACKGROUND_IMAGE,
    eventTag: 'Loja Oficial SHIGARAK',
  },
];

export const WORLD_LANGUAGES: string[] = [
  'Automático (Detetar idioma)',
  'Português (Angola)',
  'Português (Brasil)',
  'Português (Portugal)',
  'Umbundu',
  'Kimbundu',
  'Kikongo',
  'English (US / UK)',
  'Français',
  'Español',
  'العربية (Arabic)',
  '中文 (Mandarin)',
  '廣東話 (Cantonese)',
  'हिन्दी (Hindi)',
  'বাংলা (Bengali)',
  'اردو (Urdu)',
  '日本語 (Japanese)',
  '한국어 (Korean)',
  'Deutsch',
  'Italiano',
  'Русский (Russian)',
  'Türkçe',
  'Kiswahili',
  'Lingala',
  'Yorùbá',
  'Hausa',
  'Igbo',
  'isiZulu',
  'isiXhosa',
  'Afrikaans',
  'Amharic (አማርኛ)',
  'Somali',
  'Wolof',
  'Malagasy',
  'Nederlands',
  'Polski',
  'Українська',
  'Tiếng Việt',
  'ไทย (Thai)',
  'Bahasa Indonesia',
  'Bahasa Melayu',
  'Filipino / Tagalog',
  'فارسی (Persian)',
  'עברית (Hebrew)',
  'Ελληνικά (Greek)',
  'Svenska',
  'Norsk',
  'Dansk',
  'Suomi',
  'Čeština',
  'Română',
  'Magyar',
  'Català',
  'Galego',
  'Euskara',
  'Български',
  'Hrvatski',
  'Srpski',
  'Slovenčina',
  'Slovenščina',
  'Lietuvių',
  'Latviešu',
  'Eesti',
  'Íslenska',
  'Shqip',
  'Cymraeg',
  'Gaeilge',
  'मराठी (Marathi)',
  'தமிழ் (Tamil)',
  'తెలుగు (Telugu)',
  'ગુજરાતી (Gujarati)',
  'ಕನ್ನಡ (Kannada)',
  'മലയാളം (Malayalam)',
  'ਪੰਜਾਬੀ (Punjabi)',
  'नेपाली (Nepali)',
  'සිංහල (Sinhala)',
  'ខ្មែរ (Khmer)',
  'ລາວ (Lao)',
  'မြန်မာ (Burmese)',
  'Қазақ (Kazakh)',
  'Oʻzbek (Uzbek)',
  'Azərbaycan',
  'ქართული (Georgian)',
  'Հայերեն (Armenian)',
  'Монгол (Mongolian)',
  'Outro idioma (personalizado)',
];

export function isAdminPathname(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  return (
    clean === '/admin' ||
    clean === '/shigarak-shop/admin' ||
    clean === '/recargasfreefire/admin'
  );
}

export function isUsdtRateAlertActive(usdRateKz?: number | null): boolean {
  return typeof usdRateKz === 'number' && Number.isFinite(usdRateKz) && usdRateKz > USDT_ALERT_THRESHOLD_KZ;
}

export function buildDirectStoreUrl(origin: string, path: string = STORE_BRAND_PATH): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return cleanOrigin ? `${cleanOrigin}${cleanPath}` : cleanPath;
}

export function buildSharedStoreUrl(origin: string, path: string = STORE_BRAND_PATH): string {
  const cleanOrigin = (origin || '').replace(/\/+$/, '');
  const shareOrigin = cleanOrigin.includes('://ais-dev-')
    ? cleanOrigin.replace('://ais-dev-', '://ais-pre-')
    : cleanOrigin;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return shareOrigin ? `${shareOrigin}${cleanPath}` : cleanPath;
}

export function buildPersonalizedStoreUrl(origin: string, path: string = STORE_BRAND_PATH): string {
  return buildDirectStoreUrl(origin, path);
}

export interface ProductInternationalPrices {
  usd: number;
  eur: number;
  brl: number;
  mzn: number;
}

export interface ProductItem {
  id: string;
  name: string;
  shortLabel: string;
  category: 'diamantes' | 'assinatura' | 'evento';
  tab: StoreTab;
  priceKz: number;
  internationalPrices?: ProductInternationalPrices;
  costKz?: number;
  profitKz?: number;
  achigamePriceKz: number;
  topUpLiveUsd?: number;
  topUpLiveLabel?: string;
  isBestSeller?: boolean;
  bonusText?: string;
  description: string;
  highlights?: string[];
  bestFor?: string;
  imageType: 'diamonds' | 'pass';
  customImageUrl?: string;
}

export interface ProductRichDetails {
  badgeLabel: string;
  cardHook: string;
  fullDescription: string;
  bestFor: string;
  highlights: string[];
}

export const LOYALTY_POINTS_TARGET = 10;
export const DEFAULT_COUPON_DISCOUNT_PERCENT = 15;

export function calculateSuggestedOrderPoints(priceKz: number): 1 | 2 | 3 {
  if (priceKz >= 25000) return 3;
  if (priceKz >= 10000) return 2;
  return 1;
}

export interface CouponRecord {
  id: string;
  code: string;
  userId: string;
  userEmail: string;
  userName: string;
  discountPercent: number;
  status: 'ACTIVE' | 'USED';
  createdAt: string;
  awardedBy: 'owner' | 'bot';
  usedAt?: string;
  usedOrderId?: string;
  usedProductName?: string;
  discountKzApplied?: number;
}

export interface RaffleWinnerRecord {
  id: string;
  year: number;
  userId: string;
  userName: string;
  userEmail?: string;
  prizeTitle: string;
  soldOrdersCount: number;
  totalSpentKz: number;
  drawnAt: string;
}

export interface RaffleConfig {
  enabled: boolean;
  year: number;
  prizeTitle: string;
  prizeDescription: string;
  topBuyersLimit: number;
  winners: RaffleWinnerRecord[];
}

export interface PublicRaffleEntry {
  rank: number;
  displayName: string;
  soldOrdersCount: number;
  totalSpentKz: number;
  totalPointsEarned: number;
}

export interface PublicRaffleShowcase {
  enabled: boolean;
  year: number;
  prizeTitle: string;
  prizeDescription: string;
  topBuyersLimit: number;
  topBuyers: PublicRaffleEntry[];
  winners: Array<{
    id: string;
    year: number;
    displayName: string;
    prizeTitle: string;
    soldOrdersCount: number;
    totalSpentKz: number;
    drawnAt: string;
  }>;
}

export interface StoreReviewRecord {
  id: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  verifiedBuyer: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface PublicReviewStats {
  averageRating: number;
  totalReviews: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

export interface OrderRecord {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  productId: string;
  productName: string;
  priceKz: number;
  originalPriceKz?: number;
  couponCodeUsed?: string;
  discountKz?: number;
  priceDisplay: string;
  region: RegionOption;
  uid: string;
  gameName: string;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  createdAt: string;
  approvedAt?: string;
  proofMediaUrl?: string;
  source: 'loja' | 'bot';
  pointsAwarded?: number;
  pointsConfirmed?: boolean;
  pointsConfirmedAt?: string;
  pointsConfirmedBy?: 'owner' | 'bot';
}

export interface ChatAttachment {
  id: string;
  kind: 'image' | 'audio';
  mimeType: string;
  url: string;
  name: string;
}

export interface ChatMessageRecord {
  id: string;
  userId: string;
  role: 'user' | 'bot';
  text: string;
  attachments?: ChatAttachment[];
  whatsappCheckout?: {
    orderId: string;
    productName: string;
    priceKz: number;
    achigamePriceKz: number;
    savingsKz: number;
    uid: string;
    gameName: string;
    paymentMethod: PaymentMethod;
    whatsappMessage: string;
    whatsappUrl: string;
    ibanIncluded?: string;
    bankName?: string;
    bankAccountNumber?: string;
    couponCodeUsed?: string;
    discountKz?: number;
  };
  groundingSources?: Array<{ title: string; uri: string }>;
  walkTarget?: ShigaBotGuideTargetId;
  createdAt: string;
}

export interface BannedEntry {
  id: string;
  identifier: string;
  uid?: string;
  email?: string;
  reason: string;
  bannedAt: string;
}

export interface PublicOwnerConfig {
  whatsappConfigured: boolean;
  whatsappDisplay: string;
  multicaixaDisplay: string;
  bankName: string;
  bankAccountNumber: string;
  ibanConfigured: boolean;
}

export interface CheckoutOwnerConfig extends PublicOwnerConfig {
  whatsappNumber: string;
  multicaixaNumber: string;
  iban: string;
}

export type CustomerTrustTag = 'AUTO' | 'LEAL' | 'BURLADOR';

export const OWNER_DEFAULT_WHATSAPP = '244930548984';
export const OWNER_DEFAULT_EMAIL = 'pedroekson@gmail.com';

export type SecurityAlertType =
  | 'ADMIN_LOGIN_FAILED'
  | 'ADMIN_WRONG_GOOGLE'
  | 'ADMIN_LOCKOUT'
  | 'ADMIN_RESET_ABUSE'
  | 'UNAUTHORIZED_ADMIN_PROBE'
  | 'IP_AUTO_BLOCKED'
  | 'SUSPICIOUS_PAYLOAD'
  | 'RATE_LIMIT_ABUSE';

export interface BlockedIpEntry {
  id: string;
  ip: string;
  reason: string;
  blockedAt: string;
  autoBlocked?: boolean;
  expiresAt?: string;
}

export interface SecurityShieldStats {
  blockedRequestsCount: number;
  suspiciousPayloadsBlocked: number;
  rateLimitedCount: number;
  activeAdminSessionsCount: number;
  lastBlockedAt?: string;
}

export interface OwnerBotMessage {
  id: string;
  role: 'owner' | 'bot';
  text: string;
  attachments?: ChatAttachment[];
  groundingSources?: Array<{ title: string; uri: string }>;
  walkTarget?: ShigaBotGuideTargetId;
  actionCode?: string;
  actionStatus?: 'executed' | 'denied' | 'info' | 'error';
  reaction?: 'like' | 'dislike' | null;
  createdAt: string;
}

export interface SecurityAlertRecord {
  id: string;
  type: SecurityAlertType;
  severity: 'ALTO' | 'CRÍTICO';
  title: string;
  details: string;
  ip: string;
  userAgent: string;
  attemptedEmail?: string;
  endpoint: string;
  createdAt: string;
  read: boolean;
  gmailSent?: boolean;
  autoDispatch?: {
    whatsappApiSent?: boolean;
    whatsappApiNote?: string;
    ntfySent?: boolean;
    ntfyNote?: string;
    emailApiSent?: boolean;
    emailApiNote?: string;
  };
}

export interface SecurityAlertConfig {
  alertWhatsapp: string;
  alertEmail: string;
  callmebotApiKeySet: boolean;
  ntfyTopic: string;
  resendConfigured: boolean;
}

export interface ClientUser {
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
}

export interface AdminCustomerOverview extends ClientUser {
  soldOrdersCount: number;
  pendingOrdersCount: number;
  cancelledOrdersCount: number;
  totalSpentKz: number;
  messagesCount: number;
  lastActivityAt?: string;
  computedStatus: 'LEAL' | 'BURLADOR' | 'VERIFICADO' | 'NOVO';
  isBanned: boolean;
  activeCouponsCount?: number;
  usedCouponsCount?: number;
  pendingPointsOrdersCount?: number;
  unconfirmedSuggestedPoints?: number;
}

export const EXCHANGE_RATE_KZ_PER_USD = 920;

export interface CurrencyRateConfig {
  usdRateKz: number;
  eurRateKz: number;
  brlRateKz: number;
  mznRateKz: number;
  internationalFeePercent: number;
}

export const DEFAULT_CURRENCY_CONFIG: CurrencyRateConfig = {
  usdRateKz: 920,
  eurRateKz: 1000,
  brlRateKz: 167,
  mznRateKz: 14.4,
  internationalFeePercent: 6,
};

export interface AppPublishingConfig {
  androidPackageId: string;
  sha256Fingerprint: string;
  iosBundleId: string;
}

export const DEFAULT_APP_PUBLISHING_CONFIG: AppPublishingConfig = {
  androidPackageId: 'com.shigarakshop.app',
  sha256Fingerprint: '',
  iosBundleId: 'com.shigarakshop.ios',
};

export type BotVoiceId = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export const BOT_VOICES: ReadonlyArray<{ id: BotVoiceId; label: string }> = [
  { id: 'Puck', label: 'Puck · Masculina Direta' },
  { id: 'Kore', label: 'Kore · Feminina Clara' },
  { id: 'Charon', label: 'Charon · Grave Corporativa' },
  { id: 'Fenrir', label: 'Fenrir · Dinâmica' },
  { id: 'Zephyr', label: 'Zephyr · Suave' },
];

export function normalizeOwnerPassword(raw: unknown): string {
  return String(raw ?? '')
    .normalize('NFKC')
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();
}

export const REGIONS: RegionOption[] = [
  'Angola',
  'Brasil',
  'Portugal',
  'Moçambique',
  'Europa',
  'USA',
  'Outro',
];

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Multicaixa Express / PayPay',
  'Multicaixa Express',
  'Transferência / Banco BAI (Conta: 28769595210001)',
  'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)',
  'Pix / Visa (Binance P2P ou PayPal)',
  'MB Way / Visa / SEPA (Payoneer ou PayPal)',
  'e-Mola / m-Pesa / Visa (Binance P2P)',
  'Visa (Link PayPal ou Payoneer)',
  'WhatsApp',
];

export const CRYPTO_ALLOWED_NETWORKS = [
  'BEP20',
  'TRC20',
  'Solana',
  'Arbitrum One',
  'TON',
] as const;

export interface RegionPaymentGuide {
  title: string;
  methods: PaymentMethod[];
  cryptoOptionTitle?: string;
  cryptoOptionBody?: string;
  nonCryptoOptionTitle?: string;
  nonCryptoOptionBody?: string;
  warnings: string[];
}

export function getPaymentOptionsForRegion(region: RegionOption): PaymentMethod[] {
  if (region === 'Angola') {
    return [
      'Multicaixa Express / PayPay',
      'Multicaixa Express',
      'Transferência / Banco BAI (Conta: 28769595210001)',
      'WhatsApp',
    ];
  }
  if (region === 'Brasil') {
    return [
      'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)',
      'Pix / Visa (Binance P2P ou PayPal)',
      'WhatsApp',
    ];
  }
  if (region === 'Portugal' || region === 'Europa') {
    return [
      'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)',
      'MB Way / Visa / SEPA (Payoneer ou PayPal)',
      'WhatsApp',
    ];
  }
  if (region === 'Moçambique') {
    return [
      'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)',
      'e-Mola / m-Pesa / Visa (Binance P2P)',
      'WhatsApp',
    ];
  }
  return [
    'USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)',
    'Visa (Link PayPal ou Payoneer)',
    'WhatsApp',
  ];
}

export function getRegionPaymentGuide(region: RegionOption): RegionPaymentGuide {
  if (region === 'Angola') {
    return {
      title: 'Pagamento em Angola (Sem taxa extra)',
      methods: getPaymentOptionsForRegion(region),
      nonCryptoOptionTitle: 'Multicaixa Express / PayPay / Banco BAI',
      nonCryptoOptionBody: `Envia por Multicaixa Express (${OWNER_OFFICIAL_PHONE_DISPLAY}) ou transferência Banco BAI (Conta ${DEFAULT_BANK_ACCOUNT}) e manda o comprovativo no WhatsApp ${OWNER_OFFICIAL_PHONE_DISPLAY}.`,
      warnings: [
        `Depois do pagamento, manda o comprovativo no WhatsApp (${OWNER_OFFICIAL_PHONE_DISPLAY}).`,
      ],
    };
  }

  let nonCryptoLabel = 'Visa via link PayPal (não precisa ter conta PayPal, só mete o cartão) ou Payoneer';
  if (region === 'Brasil') {
    nonCryptoLabel = 'Pix / Visa via Binance P2P ou PayPal';
  } else if (region === 'Portugal' || region === 'Europa') {
    nonCryptoLabel = 'MB Way / Visa / SEPA via Payoneer ou PayPal';
  } else if (region === 'Moçambique') {
    nonCryptoLabel = 'e-Mola / m-Pesa / Visa via Binance P2P';
  }

  return {
    title: `Pagamento Internacional — ${region} (${INTERNATIONAL_FEE_NOTE})`,
    methods: getPaymentOptionsForRegion(region),
    cryptoOptionTitle: 'Opção 1 — COM CRIPTO (mais barato e rápido)',
    cryptoOptionBody:
      'Manda USDT para RedotPay ou Binance. Escolhe a rede: BEP20, TRC20, Solana, Arbitrum One, TON. NÃO usar ERC20 (taxa alta). A rede que escolheres tem de ser IGUAL ao endereço que te mandarmos no WhatsApp. Se mandares rede errada, perdes o dinheiro. Mínimo 1 USDT.',
    nonCryptoOptionTitle: `Opção 2 — SEM CRIPTO (${region})`,
    nonCryptoOptionBody: nonCryptoLabel,
    warnings: [
      'NÃO usar Wise para receber em Angola, Wise em Angola só deixa enviar, não deixa receber.',
      'Visa e App de Banco NÃO mandam USDT por BEP20 / TRC20. Essas redes são só para app de cripto.',
      `Depois do pagamento, manda comprovativo no WhatsApp (${OWNER_OFFICIAL_PHONE_DISPLAY}).`,
    ],
  };
}

export const DEFAULT_CATALOG: ProductItem[] = [
  {
    id: 'dimas-78',
    name: '78 Dimas',
    shortLabel: '78 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 800,
    internationalPrices: { usd: 0.92, eur: 0.85, brl: 5.1, mzn: 59 },
    achigamePriceKz: 1100,
    description:
      '78 Dimas diretos no teu UID — perfeito para completar o saldo que falta, trocar nick ou dar o primeiro giro rápido com entrega em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-110',
    name: '110 Dimas',
    shortLabel: '110 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 1000,
    internationalPrices: { usd: 1.15, eur: 1.06, brl: 6.36, mzn: 74 },
    achigamePriceKz: 1350,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! 110 diamantes oficiais no teu UID — passa da meta de 100 dimas para bónus de recarga acumulada em apenas 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-120',
    name: '120 Dimas',
    shortLabel: '120 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 1250,
    internationalPrices: { usd: 1.44, eur: 1.33, brl: 7.95, mzn: 92 },
    achigamePriceKz: 1600,
    description:
      '120 Dimas completos com margem extra acima dos 100 dimas — ideal para cartão de sala, emotes ou 2 giros rápidos com entrega em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-341',
    name: '341 Dimas',
    shortLabel: '341 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 2900,
    internationalPrices: { usd: 3.34, eur: 3.07, brl: 18.44, mzn: 214 },
    achigamePriceKz: 3500,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! 341 diamantes diretos no UID — atinge metas de recarga de 300 dimas e aproveita descontos na Loja Misteriosa em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-372',
    name: '372 Dimas',
    shortLabel: '372 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 3600,
    internationalPrices: { usd: 4.15, eur: 3.82, brl: 22.9, mzn: 265 },
    achigamePriceKz: 4200,
    description:
      '372 Dimas — favorito da loja para montar skins, garantir parede de gelo ou desbloquear prémios de 300 dimas com entrega em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-572',
    name: '572 Dimas',
    shortLabel: '572 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 4800,
    internationalPrices: { usd: 5.53, eur: 5.09, brl: 30.53, mzn: 354 },
    achigamePriceKz: 5600,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! 572 diamantes — rompe a barreira dos 500 dimas para Escolha Royale, Torre de Tokens e skins temáticas em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-624',
    name: '624 Dimas',
    shortLabel: '624 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 5400,
    internationalPrices: { usd: 6.22, eur: 5.72, brl: 34.34, mzn: 397 },
    achigamePriceKz: 6400,
    description:
      '624 Dimas — equilíbrio campeão para garantir conjuntos completos na loja, armas com atributos e metas de 500 dimas em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-1166',
    name: '1166 Dimas',
    shortLabel: '1166 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 8900,
    internationalPrices: { usd: 10.25, eur: 9.43, brl: 56.6, mzn: 655 },
    achigamePriceKz: 10600,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! 1.166 diamantes direto no UID — supera os 1.000 dimas para Incubadora, Passe + skin extra e eventos VIP em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-1272',
    name: '1272 Dimas',
    shortLabel: '1272 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 11400,
    internationalPrices: { usd: 13.13, eur: 12.08, brl: 72.5, mzn: 839 },
    achigamePriceKz: 13200,
    isBestSeller: true,
    bonusText: 'MAIS VENDIDO',
    description:
      'MAIS VENDIDO! 1.272 diamantes — o pacote campeão para tentar armas evolutivas, Incubadoras e Sorte Royale com entrega em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-2398',
    name: '2398 Dimas',
    shortLabel: '2398 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 17500,
    internationalPrices: { usd: 20.16, eur: 18.55, brl: 111.3, mzn: 1289 },
    achigamePriceKz: 20500,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! 2.398 diamantes — carga pesada com preço de atacado para concluir eventos de 2.000 dimas e armas evolutivas em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-2616',
    name: '2616 Dimas',
    shortLabel: '2616 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 21400,
    internationalPrices: { usd: 24.65, eur: 22.68, brl: 135.3, mzn: 1575 },
    achigamePriceKz: 24800,
    description:
      '2.616 Dimas — mega saldo com ótimo rendimento por Kwanza para zerar roletas grandes e evoluir armas sem faltar diamante em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-6160',
    name: '6160 Dimas',
    shortLabel: '6160 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 44000,
    internationalPrices: { usd: 50.7, eur: 46.64, brl: 279.84, mzn: 3239 },
    achigamePriceKz: 51000,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! Mega recarga de 6.160 diamantes para Pro Players, squads competitivos e evolução máxima de armas em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'dimas-6720',
    name: '6720 Dimas',
    shortLabel: '6720 Diamantes',
    category: 'diamantes',
    tab: 'COMPRAR',
    priceKz: 51900,
    internationalPrices: { usd: 59.79, eur: 55.01, brl: 330.08, mzn: 3821 },
    achigamePriceKz: 60000,
    bonusText: 'MEGA RECARGA',
    description:
      'MEGA RECARGA! 6.720 diamantes — o pacote máximo da loja para colecionadores zerarem a temporada inteira e enviarem presentes em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'weekly-lite',
    name: 'Weekly Lite',
    shortLabel: 'Semanal Lite',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 1000,
    internationalPrices: { usd: 1.15, eur: 1.06, brl: 6.36, mzn: 74 },
    achigamePriceKz: 1350,
    bonusText: 'NOVO TopUp Live',
    description:
      'NOVO TopUp Live! Assinatura leve de 7 dias para acumular diamantes todos os dias pagando o menor valor com ativação em 5 min via ID.',
    imageType: 'pass',
  },
  {
    id: 'semanal',
    name: 'Assinatura Semanal',
    shortLabel: 'Assinatura Semanal',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 2500,
    internationalPrices: { usd: 2.88, eur: 2.65, brl: 15.9, mzn: 184 },
    achigamePriceKz: 3200,
    description:
      '7 dias de diamantes + recompensas diárias: rende muito mais diamantes totais do que recarga avulsa, ativada em 5 min via ID.',
    imageType: 'pass',
  },
  {
    id: 'mensal',
    name: 'Assinatura Mensal',
    shortLabel: 'Assinatura Mensal',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 10900,
    internationalPrices: { usd: 12.56, eur: 11.55, brl: 69.32, mzn: 803 },
    achigamePriceKz: 13500,
    description:
      '30 dias completos com diamantes na ativação + resgate diário — o melhor custo-benefício do mês inteiro direto no teu ID em 5 min.',
    imageType: 'pass',
  },
  {
    id: 'booyah',
    name: 'Passe Booyah',
    shortLabel: 'Passe Booyah',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 1750,
    internationalPrices: { usd: 2.02, eur: 1.86, brl: 11.13, mzn: 129 },
    achigamePriceKz: 2300,
    description:
      'Passe Booyah oficial da temporada — desbloqueia skins temáticas, pranchas, emotes e prémios da trilha paga direto no teu ID em 5 min.',
    imageType: 'pass',
  },
  {
    id: 'passe-200',
    name: 'Passe de Nivel 200 Dimas',
    shortLabel: 'Passe de Nível 200',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 1450,
    internationalPrices: { usd: 1.67, eur: 1.54, brl: 10.27, mzn: 107 },
    achigamePriceKz: 1950,
    description:
      'Passe de Nível com até 200 Dimas desbloqueáveis conforme sobes de nível na conta — ótimo multiplicador em 5 min via ID.',
    imageType: 'pass',
  },
  {
    id: 'passe-350',
    name: 'Passe de Nivel 350 Dimas',
    shortLabel: 'Passe de Nível 350',
    category: 'assinatura',
    tab: 'COMPRAR',
    priceKz: 1950,
    internationalPrices: { usd: 2.25, eur: 2.07, brl: 12.4, mzn: 144 },
    achigamePriceKz: 2600,
    description:
      'Passe de Nível com até 350 Dimas progressivos — retorno gigante para quem joga partidas e sobe de nível na SHIGARAK SHOP em 5 min via ID.',
    imageType: 'pass',
  },
  {
    id: 'evento-passe-booyah-normal',
    name: 'Passe Booyah Normal',
    shortLabel: 'EVENTO DIAMANTES · Direto no ID',
    category: 'evento',
    tab: 'EVENTO',
    priceKz: 1450,
    internationalPrices: { usd: 1.67, eur: 1.54, brl: 10.27, mzn: 107 },
    achigamePriceKz: 1950,
    isBestSeller: true,
    bonusText: 'EVENTO DIAMANTES',
    description:
      'Sem nível, sem combo, direto no teu ID! Ativa o Passe Booyah Normal por preço promocional com entrega em 5 min via ID.',
    imageType: 'pass',
  },
  {
    id: 'evento-pack-5000',
    name: '624 Dimas (Evento)',
    shortLabel: 'Pack Evento 624 Dimas',
    category: 'evento',
    tab: 'EVENTO',
    priceKz: 5400,
    internationalPrices: { usd: 6.22, eur: 5.72, brl: 34.34, mzn: 397 },
    achigamePriceKz: 6400,
    bonusText: 'EVENTO DIAMANTES',
    description:
      'Destaque do Evento Diamantes: 624 Dimas em tarifa especial para roletas limitadas e meta de 500 dimas com entrega em 5 min via ID.',
    imageType: 'diamonds',
  },
  {
    id: 'evento-2616',
    name: '2616 Dimas (Evento)',
    shortLabel: 'Pack Evento 2616 Dimas',
    category: 'evento',
    tab: 'EVENTO',
    priceKz: 21400,
    internationalPrices: { usd: 24.65, eur: 22.68, brl: 135.3, mzn: 1575 },
    achigamePriceKz: 24800,
    bonusText: 'MEGA EVENTO',
    description:
      'Mega Evento: 2.616 Dimas para dominar eventos de recarga acumulada e conjuntos lendários com envio prioritário em 5 min via ID.',
    imageType: 'diamonds',
  },
];

const PACKAGE_RICH_PROFILES: Record<string, ProductRichDetails> = {
  'dimas-78': {
    badgeLabel: 'RECARGA EXPRESSA · 78 DIMAS',
    cardHook: '78 Dimas na hora · Ideal para completar saldo ou trocar nick',
    fullDescription:
      'Recarga rápida e económica de 78 diamantes direto no teu UID. Perfeita quando faltam poucos diamantes para fechar uma compra na loja ou girar a primeira vez numa roleta.',
    bestFor: 'Completar saldo que falta, trocar nome ou 1º giro em roletas',
    highlights: [
      '78 diamantes creditados direto no teu UID do Free Fire',
      'Ideal para completar compras, caixas ou itens económicos',
      'Zero senha necessária — só precisas informar o teu ID',
      'Entrega em até 5 min via ID com Multicaixa Express / PayPay',
    ],
  },
  'dimas-110': {
    badgeLabel: 'NOVO TOPUP LIVE · 110 DIMAS',
    cardHook: '110 Dimas TopUp Live · Desbloqueia bónus de 100+ dimas',
    fullDescription:
      'Pacote TopUp Live com 110 diamantes oficiais. Ultrapassa a barreira dos 100 diamantes para contar nos eventos de recarga acumulada mantendo o preço baixo.',
    bestFor: 'Eventos de recarga de 100 dimas, emotes e caixas de armas',
    highlights: [
      '110 diamantes oficiais via TopUp Live direto na conta',
      'Passa da meta de 100 dimas nos eventos de recarga acumulada',
      'Ótimo custo por diamante para compras rápidas',
      'Ativação segura em 5 min sem pedir palavra-passe',
    ],
  },
  'dimas-120': {
    badgeLabel: 'PACOTE ECONÓMICO · 120 DIMAS',
    cardHook: '120 Dimas completos · Sobra saldo para salas ou 2 giros',
    fullDescription:
      '120 diamantes livres para usar em qualquer loja ou roleta do Free Fire, garantindo margem extra acima dos 100 diamantes para cartões de sala ou giros adicionais.',
    bestFor: 'Cartões de sala personalizada, emotes e eventos de 100 dimas',
    highlights: [
      '120 diamantes livres direto no teu UID do Free Fire',
      'Margem extra além dos 100 dimas para salas ou giros',
      'Poupança real face ao preço normal de mercado',
      'Entrega rápida em 5 min via ID com suporte direto',
    ],
  },
  'dimas-341': {
    badgeLabel: 'NOVO TOPUP LIVE · 341 DIMAS',
    cardHook: '341 Dimas TopUp Live · Força total na Loja Misteriosa',
    fullDescription:
      '341 diamantes via TopUp Live que colocam a tua conta acima da meta dos 300 diamantes — excelente para aproveitar descontos pesados na Loja Misteriosa e skins de gelo.',
    bestFor: 'Loja Misteriosa, paredes de gelo e metas de recarga de 300 dimas',
    highlights: [
      '341 diamantes via TopUp Live direto no teu UID',
      'Completa metas de recarga acumulada de 300 diamantes com sobra',
      'Excelente para skins com desconto na Loja Misteriosa',
      'Entrega direta pelo ID em até 5 minutos',
    ],
  },
  'dimas-372': {
    badgeLabel: 'FAVORITO DA SEMANA · 372 DIMAS',
    cardHook: '372 Dimas · Muito procurado para skins, mochilas e roletas',
    fullDescription:
      'Um dos pacotes preferidos dos jogadores na SHIGARAK SHOP: 372 diamantes que chegam para montar combinações, pegar skins semanais ou dar vários giros em eventos ativos.',
    bestFor: 'Conjuntos em promoção, paredes de gelo e múltiplos giros',
    highlights: [
      '372 diamantes completos creditados direto no teu UID',
      'Tamanho perfeito para skins de loja, mochilas e gelos',
      'Desbloqueia prémios de recarga de 300 dimas imediatamente',
      'Entrega garantida em 5 min via ID após pagamento',
    ],
  },
  'dimas-572': {
    badgeLabel: 'NOVO TOPUP LIVE · 572 DIMAS',
    cardHook: '572 Dimas TopUp Live · Rompe a meta dos 500 diamantes',
    fullDescription:
      'Pacote TopUp Live de 572 diamantes — supera com folga os 500 diamantes exigidos nos eventos de recarga e dá fôlego real para Escolha Royale e Torre de Tokens.',
    bestFor: 'Meta de recarga de 500 dimas, Escolha Royale e skins temáticas',
    highlights: [
      '572 diamantes oficiais via TopUp Live direto no teu UID',
      'Ultrapassa a meta de 500 diamantes dos eventos de recarga',
      'Saldo forte para Escolha Royale, Torre de Tokens e caixas',
      'Envio expresso em 5 min sem precisar da tua senha',
    ],
  },
  'dimas-624': {
    badgeLabel: 'EQUILÍBRIO PERFEITO · 624 DIMAS',
    cardHook: '624 Dimas · Ideal para conjuntos completos, katanas e passes',
    fullDescription:
      'Mais de 600 diamantes livres num único pacote equilibrado: garante conjuntos de roupa completos, katanas especiais, passes ou várias rodadas na roleta.',
    bestFor: 'Conjuntos completos, katanas, armas com atributos e metas de 500+',
    highlights: [
      '624 diamantes livres direto na tua conta Free Fire',
      'Garante metas de recarga de 500 diamantes com saldo de sobra',
      'Ótimo equilíbrio entre quantidade e economia em Kwanzas',
      'Entrega imediata em 5 min via ID',
    ],
  },
  'dimas-1166': {
    badgeLabel: 'NOVO TOPUP LIVE · 1.166 DIMAS',
    cardHook: '1.166 Dimas TopUp Live · Passa de 1.000 dimas para Incubadora',
    fullDescription:
      'Carga robusta de 1.166 diamantes via TopUp Live! Passa a marca dos 1.000 diamantes para disputar Incubadoras, pegar skins raras e ainda guardar reserva na conta.',
    bestFor: 'Incubadora, evento de 1.000 dimas e combos de skin + passe',
    highlights: [
      '1.166 diamantes via TopUp Live direto no teu UID',
      'Completa faixas de recarga acumulada de 1.000 diamantes',
      'Saldo robusto para Incubadoras e eventos semanais grandes',
      'Entrega segura em 5 min sem senha — só o teu ID',
    ],
  },
  'dimas-1272': {
    badgeLabel: 'CAMPEÃO DE VENDAS · 1.272 DIMAS',
    cardHook: '1.272 Dimas · Mais vendido para armas evolutivas e roletas',
    fullDescription:
      'O pacote número 1 da SHIGARAK SHOP! Com 1.272 diamantes tens poder real para ir atrás de armas evolutivas, skins principais do Sorte Royale e eventos especiais pagando muito menos.',
    bestFor: 'Armas Evolutivas, Incubadoras, Torre de Tokens e skins raras',
    highlights: [
      '1.272 diamantes — o pacote mais vendido de toda a loja',
      'Saldo ideal para tentar armas evolutivas e conjuntos principais',
      'Custo por diamante muito abaixo das lojas concorrentes',
      'Crédito expresso em 5 min direto no teu UID',
    ],
  },
  'dimas-2398': {
    badgeLabel: 'NOVO TOPUP LIVE · 2.398 DIMAS',
    cardHook: '2.398 Dimas TopUp Live · Carga pesada para zerar eventos',
    fullDescription:
      '2.398 diamantes via TopUp Live com tarifa de atacado. Pensado para quem quer concluir eventos de recarga de 2.000 dimas de uma só vez e garantir itens lendários.',
    bestFor: 'Zerar eventos principais, armas evolutivas e coleções completas',
    highlights: [
      '2.398 diamantes via TopUp Live direto no teu UID',
      'Desbloqueia metas de recarga de 2.000 diamantes de uma só vez',
      'Excelente margem para roletas difíceis e evolução de armas',
      'Entrega direta pelo ID em até 5 minutos',
    ],
  },
  'dimas-2616': {
    badgeLabel: 'PACOTE GRANDE · 2.616 DIMAS',
    cardHook: '2.616 Dimas · Mega saldo com alto rendimento por Kwanza',
    fullDescription:
      'Mais de 2.600 diamantes numa única recarga para jogar tranquilo nos eventos grandes, evoluir armas e montar várias skins raras com economia máxima.',
    bestFor: 'Upar arma evolutiva, eventos lendários e múltiplos conjuntos',
    highlights: [
      '2.616 diamantes disponíveis na hora na tua conta',
      'Um dos melhores custos por diamante do catálogo oficial',
      'Saldo de sobra para roletas principais e passes futuros',
      'Ativação rápida em 5 min via ID com suporte no WhatsApp',
    ],
  },
  'dimas-6160': {
    badgeLabel: 'NOVO TOPUP LIVE · 6.160 DIMAS',
    cardHook: '6.160 Dimas TopUp Live · Nível Pro Player & Criadores',
    fullDescription:
      'Mega pacote TopUp Live de 6.160 diamantes para quem não quer limites no Free Fire: evolui armas ao nível máximo, fecha coleções inteiras e ainda envia presentes.',
    bestFor: 'Pro Players, criadores de conteúdo, armas nível 7 e colecionadores',
    highlights: [
      '6.160 diamantes oficiais via TopUp Live num único envio',
      'Suficiente para zerar eventos grandes e evoluir armas ao máximo',
      'Poupança gigante comparado a comprar vários pacotes pequenos',
      'Atendimento prioritário e entrega direta em 5 min via UID',
    ],
  },
  'dimas-6720': {
    badgeLabel: 'MEGA RECARGA MÁXIMA · 6.720 DIMAS',
    cardHook: '6.720 Dimas · Pacote máximo para zerar toda a temporada',
    fullDescription:
      'O maior pacote da SHIGARAK SHOP: 6.720 diamantes direto na tua conta! Cobre todas as roletas da temporada, armas evolutivas, passes e presentes para amigos.',
    bestFor: 'Colecionadores, zerar a temporada inteira e enviar presentes',
    highlights: [
      '6.720 diamantes — a maior recarga oficial disponível na loja',
      'Maior economia total em Kwanzas de todo o catálogo',
      'Potência máxima para conjuntos lendários e armas evolutivas',
      'Entrega VIP garantida em 5 min direto no teu UID',
    ],
  },
  'weekly-lite': {
    badgeLabel: 'ASSINATURA LEVE · WEEKLY LITE',
    cardHook: '7 dias de coleta leve · Diamantes todo dia pagando pouco',
    fullDescription:
      'A opção mais acessível para juntar diamantes diariamente durante 7 dias seguidos. Ideal para quem joga todos os dias e quer economizar ao máximo em cada diamante.',
    bestFor: 'Juntar diamantes diariamente durante a semana gastando o mínimo',
    highlights: [
      'Plano Weekly Lite de 7 dias com resgate diário dentro do jogo',
      'Rende mais diamantes por Kwanza do que pacotes pequenos avulsos',
      'Perfeito para ir acumulando saldo sem pesar no bolso',
      'Ativação segura em 5 min informando apenas o teu UID',
    ],
  },
  semanal: {
    badgeLabel: 'ASSINATURA 7 DIAS · SEMANAL',
    cardHook: 'Diamantes imediatos + 7 dias seguidos · Rende muito mais',
    fullDescription:
      'Assinatura Semanal oficial do Free Fire: recebes diamantes na hora da ativação e continuas a resgatar diamantes e bônus todos os dias durante a semana.',
    bestFor: 'Jogadores ativos diários que querem multiplicar diamantes por Kz',
    highlights: [
      'Crédito inicial imediato + resgates diários por 7 dias completos',
      'Rendimento total superior a uma recarga comum do mesmo preço',
      'Inclui benefícios e emblemas exclusivos da assinatura semanal',
      'Ativada em até 5 min direto pelo teu UID sem pedir senha',
    ],
  },
  mensal: {
    badgeLabel: 'ASSINATURA 30 DIAS · MENSAL',
    cardHook: '30 dias de diamantes · Melhor custo-benefício do mês inteiro',
    fullDescription:
      'O plano preferido de quem joga todos os dias: garante diamantes imediatos na ativação + coleta diária durante 30 dias completos com o menor custo por diamante.',
    bestFor: 'Quem joga o mês inteiro e quer milhares de dimas gastando menos',
    highlights: [
      'Duração completa de 30 dias com diamantes imediatos + coleta diária',
      'Custo por diamante imbatível a longo prazo na SHIGARAK SHOP',
      'Mantém a tua conta sempre com saldo para Passes e eventos do mês',
      'Ativação segura em 5 min via ID após confirmação',
    ],
  },
  booyah: {
    badgeLabel: 'TEMPORADA OFICIAL · PASSE BOOYAH',
    cardHook: 'Passe Booyah da Temporada · Desbloqueia todas as skins e extras',
    fullDescription:
      'Ativa o Passe Booyah da temporada diretamente na tua conta para desbloquear toda a trilha de recompensas premium: skins exclusivas, emotes, pranchas e caixas.',
    bestFor: 'Desbloquear as recompensas premium da temporada atual do Booyah',
    highlights: [
      'Passe Booyah oficial da temporada ativo direto no teu UID',
      'Desbloqueia skins exclusivas, pranchas, mochilas, emotes e caixas',
      'Economia garantida frente ao preço normal de mercado',
      'Entrega em até 5 min via ID sem precisar passar senha',
    ],
  },
  'passe-200': {
    badgeLabel: 'PASSE PROGRESSIVO · ATÉ 200 DIMAS',
    cardHook: 'Passe de Nível · Desbloqueia até 200 Dimas ao subir de nível',
    fullDescription:
      'Passe de Nível que recompensa a tua evolução dentro do jogo com até 200 diamantes desbloqueáveis conforme atinges os marcos de nível da conta.',
    bestFor: 'Contas que estão a subir de nível e querem retorno dobrado',
    highlights: [
      'Desbloqueia até 200 diamantes conforme os marcos de nível no jogo',
      'Excelente relação custo-retorno por um valor muito abaixo da recarga direta',
      'Ideal para contas em evolução e jogadores ativos de ranqueada',
      'Ativação direta no teu UID em até 5 min via Multicaixa / PayPay',
    ],
  },
  'passe-350': {
    badgeLabel: 'PASSE PROGRESSIVO · ATÉ 350 DIMAS',
    cardHook: 'Passe de Nível · Até 350 Dimas com retorno gigante por Kz',
    fullDescription:
      'Passe de Nível turbinado para desbloquear até 350 diamantes à medida que a tua conta sobe de nível — retorno enorme gastando menos de 2.000 Kz.',
    bestFor: 'Máximo retorno em diamantes para contas de nível médio e alto',
    highlights: [
      'Liberta até 350 diamantes progressivos pelos níveis da conta',
      'Retorno muito superior ao de uma recarga direta do mesmo valor',
      'Ótimo para preparar saldo para o Passe Booyah e skins da loja',
      'Entrega segura em 5 min via ID na SHIGARAK SHOP',
    ],
  },
  'evento-passe-booyah-normal': {
    badgeLabel: 'EVENTO DIAMANTES · DIRETO NO ID',
    cardHook: 'Preço especial de Evento · Sem nível, sem combo, direto no teu ID!',
    fullDescription:
      'Oferta especial do Evento Diamantes SHIGARAK SHOP: Passe Booyah Normal ativado direto no teu ID sem exigir nível mínimo e sem precisar comprar combo!',
    bestFor: 'Ativar o Passe Booyah Normal rápido sem restrição de nível ou combo',
    highlights: [
      'Sem nível mínimo e sem precisar de combo — vai direto no teu ID',
      'Preço promocional de evento na SHIGARAK SHOP',
      'Desbloqueia todas as recompensas da trilha normal da temporada',
      'Entrega em 5 min via ID · Pagamento Multicaixa Express / PayPay',
    ],
  },
  'evento-pack-5000': {
    badgeLabel: 'EVENTO DIAMANTES · 624 DIMAS',
    cardHook: 'Destaque Evento · 624 Dimas para roletas e metas de 500+',
    fullDescription:
      'Pacote promocional da aba Evento Diamantes com 624 diamantes livres — perfeito para aproveitar roletas de tempo limitado e bater a meta de 500 diamantes.',
    bestFor: 'Roletas ativas do Evento Diamantes e skins de tempo limitado',
    highlights: [
      '624 diamantes em condição promocional do Evento Diamantes',
      'Bate a meta de recarga de 500 dimas e garante prémios extras',
      'Ideal para pegar skins limitadas antes do evento terminar',
      'Entrega imediata em 5 min direto no teu UID',
    ],
  },
  'evento-2616': {
    badgeLabel: 'MEGA EVENTO · 2.616 DIMAS',
    cardHook: 'Mega Evento · 2.616 Dimas para zerar a recarga acumulada',
    fullDescription:
      'Pacote campeão do Evento Diamantes para quem quer completar todas as metas de recarga acumulada e garantir conjuntos lendários com envio prioritário.',
    bestFor: 'Zerar eventos de recarga acumulada e garantir conjuntos lendários',
    highlights: [
      '2.616 diamantes com preço promocional de Mega Evento',
      'Desbloqueia as principais metas de recarga acumulada do evento',
      'Saldo poderoso para combos de skin lendária + arma temática',
      'Envio prioritário em 5 min direto pelo teu UID',
    ],
  },
  'dimas-vip-2000': {
    badgeLabel: 'PACOTE VIP · 2.000 DIMAS',
    cardHook: '2.000 Dimas VIP · Saldo redondo para skins exclusivas e roletas',
    fullDescription:
      'Pacote VIP com 2.000 diamantes exatos direto na tua conta — feito para quem quer entrar em roletas principais ou completar eventos VIP com tranquilidade.',
    bestFor: 'Eventos VIP, roletas principais e múltiplos itens raros',
    highlights: [
      '2.000 diamantes exatos creditados direto no teu UID',
      'Alcança metas de recarga de 2.000 dimas com um único pedido',
      'Ótima economia frente a pacotes menores acumulados',
      'Ativação rápida em 5 min via ID sem precisar de senha',
    ],
  },
  'premium-plus': {
    badgeLabel: 'BOOYAH VIP · PREMIUM PLUS',
    cardHook: 'Passe Premium Plus · Salto de níveis + prémios exclusivos',
    fullDescription:
      'Versão Premium Plus do Passe Booyah: inclui salto inicial de níveis e acesso acelerado às recompensas VIP mais desejadas da temporada.',
    bestFor: 'Desbloquear recompensas VIP e níveis avançados do Passe na hora',
    highlights: [
      'Ativação completa do Passe Booyah Premium Plus na tua conta',
      'Avanço instantâneo de níveis para pegar skins principais mais rápido',
      'Inclui prémios extras exclusivos da edição Premium Plus',
      'Entrega segura em 5 min direto no teu ID',
    ],
  },
  'evento-booyah-372': {
    badgeLabel: 'COMBO DUPLO · BOOYAH + 372 DIMAS',
    cardHook: 'Combo Duplo · Passe Booyah ativado + 372 Dimas livres no ID',
    fullDescription:
      'Combo oficial da SHIGARAK SHOP que une o Passe Booyah completo + 372 diamantes livres na mesma encomenda — pagando menos do que nos dois separados.',
    bestFor: 'Começar a temporada já com o Passe ativo e 372 dimas extras',
    highlights: [
      'Passe Booyah da temporada + 372 diamantes livres num único pedido',
      'Mais económico do que comprar o Passe e os diamantes separados',
      'Permite ativar o passe e ainda girar roletas ou comprar caixas',
      'Tudo creditado no teu UID em até 5 min',
    ],
  },
};

export function getProductRichDetails(product: ProductItem): ProductRichDetails {
  const mapped = PACKAGE_RICH_PROFILES[product.id];
  if (mapped) {
    const desc = (product.description || '').trim();
    const isLegacyShortDesc =
      desc.length < 115 ||
      desc.includes('Entrega em 5 min via ID') && desc.length < 130;
    return {
      ...mapped,
      fullDescription:
        desc && !isLegacyShortDesc
          ? desc
          : mapped.fullDescription,
      bestFor: product.bestFor || mapped.bestFor,
      highlights:
        Array.isArray(product.highlights) && product.highlights.length > 0
          ? product.highlights
          : mapped.highlights,
    };
  }

  const nameLower = product.name.toLowerCase();
  const dimaMatch = product.name.match(/(\d+)\s*dim/i);
  const dimaCount = dimaMatch ? Number(dimaMatch[1]) : 0;
  const isPass =
    product.imageType === 'pass' ||
    nameLower.includes('passe') ||
    nameLower.includes('booyah') ||
    nameLower.includes('assinatura') ||
    nameLower.includes('weekly');

  const badgeLabel = product.bonusText
    ? `${product.bonusText} · ${product.shortLabel || product.name}`.toUpperCase()
    : `${product.tab === 'EVENTO' ? 'EVENTO DIAMANTES' : 'RECARGA OFICIAL'} · ${product.name}`.toUpperCase();

  const cardHook = isPass
    ? `${product.name} · Ativação oficial sem senha em 5 min via ID`
    : dimaCount >= 1000
      ? `${dimaCount.toLocaleString('pt-PT')} Dimas · Saldo forte para roletas e armas evolutivas`
      : dimaCount > 0
        ? `${dimaCount.toLocaleString('pt-PT')} Dimas diretos no UID · Entrega em 5 min`
        : `${product.shortLabel || product.name} · Entrega rápida em 5 min via ID`;

  const bestFor = isPass
    ? 'Desbloquear passes, assinaturas e prémios exclusivos sem pedir senha'
    : dimaCount >= 1000
      ? 'Eventos grandes, armas evolutivas, Incubadoras e Sorte Royale'
      : 'Skins, emotes, passes e eventos semanais do Free Fire';

  const highlights =
    Array.isArray(product.highlights) && product.highlights.length > 0
      ? product.highlights
      : [
          isPass
            ? `${product.name} ativado direto na tua conta Free Fire`
            : `${dimaCount > 0 ? `${dimaCount.toLocaleString('pt-PT')} diamantes` : product.name} creditados direto no teu UID`,
          'Zero palavra-passe necessária — envio 100% seguro apenas pelo ID',
          `Entrega expressa em 5 min via ID · ${PAYMENT_SEAL_TEXT}`,
          'Suporte direto com o dono no WhatsApp 930 548 984',
        ];

  return {
    badgeLabel,
    cardHook,
    fullDescription: product.description || cardHook,
    bestFor: product.bestFor || bestFor,
    highlights,
  };
}

export interface RegionCurrencyMeta {
  code: 'AOA' | 'USD' | 'EUR' | 'BRL' | 'MZN';
  symbol: string;
  rateKzPerUnit: number;
  feePercent: number;
  decimals: number;
  label: string;
}

export function sanitizeCurrencyConfig(
  cfg?: Partial<CurrencyRateConfig> | null
): CurrencyRateConfig {
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const n = Number(val);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
  };
  return {
    usdRateKz: num(cfg?.usdRateKz, DEFAULT_CURRENCY_CONFIG.usdRateKz, 100, 10000),
    eurRateKz: num(cfg?.eurRateKz, DEFAULT_CURRENCY_CONFIG.eurRateKz, 100, 10000),
    brlRateKz: num(cfg?.brlRateKz, DEFAULT_CURRENCY_CONFIG.brlRateKz, 20, 3000),
    mznRateKz: num(cfg?.mznRateKz, DEFAULT_CURRENCY_CONFIG.mznRateKz, 1, 500),
    internationalFeePercent:
      Math.round(
        num(cfg?.internationalFeePercent, DEFAULT_CURRENCY_CONFIG.internationalFeePercent, 0, 35) * 10
      ) / 10,
  };
}

export function getRegionCurrencyMeta(
  region: RegionOption,
  cfg?: Partial<CurrencyRateConfig> | null
): RegionCurrencyMeta {
  const safe = sanitizeCurrencyConfig(cfg);
  if (region === 'Angola') {
    return {
      code: 'AOA',
      symbol: 'Kz',
      rateKzPerUnit: 1,
      feePercent: 0,
      decimals: 0,
      label: 'Kz',
    };
  }
  if (region === 'Brasil') {
    return {
      code: 'BRL',
      symbol: 'R$',
      rateKzPerUnit: safe.brlRateKz,
      feePercent: safe.internationalFeePercent,
      decimals: 2,
      label: 'BRL',
    };
  }
  if (region === 'Portugal' || region === 'Europa') {
    return {
      code: 'EUR',
      symbol: '€',
      rateKzPerUnit: safe.eurRateKz,
      feePercent: safe.internationalFeePercent,
      decimals: 2,
      label: 'EUR',
    };
  }
  if (region === 'Moçambique') {
    return {
      code: 'MZN',
      symbol: 'MT',
      rateKzPerUnit: safe.mznRateKz,
      feePercent: safe.internationalFeePercent,
      decimals: 0,
      label: 'MZN',
    };
  }
  return {
    code: 'USD',
    symbol: '$',
    rateKzPerUnit: safe.usdRateKz,
    feePercent: safe.internationalFeePercent,
    decimals: 2,
    label: 'USD',
  };
}

export function convertKzToRegionAmount(
  priceKz: number,
  region: RegionOption,
  cfg?: Partial<CurrencyRateConfig> | null,
  internationalPrices?: ProductInternationalPrices
): {
  amount: number;
  grossKzEquivalent: number;
  meta: RegionCurrencyMeta;
} {
  const meta = getRegionCurrencyMeta(region, cfg);
  if (meta.code === 'AOA') {
    return {
      amount: Math.round(priceKz),
      grossKzEquivalent: Math.round(priceKz),
      meta,
    };
  }
  const safe = sanitizeCurrencyConfig(cfg);
  const usesDefaultRates =
    Math.abs(safe.usdRateKz - DEFAULT_CURRENCY_CONFIG.usdRateKz) < 0.01 &&
    Math.abs(safe.eurRateKz - DEFAULT_CURRENCY_CONFIG.eurRateKz) < 0.01 &&
    Math.abs(safe.brlRateKz - DEFAULT_CURRENCY_CONFIG.brlRateKz) < 0.01 &&
    Math.abs(safe.mznRateKz - DEFAULT_CURRENCY_CONFIG.mznRateKz) < 0.05 &&
    Math.abs(safe.internationalFeePercent - DEFAULT_CURRENCY_CONFIG.internationalFeePercent) < 0.01;

  if (internationalPrices && usesDefaultRates) {
    const exactVal =
      meta.code === 'USD'
        ? internationalPrices.usd
        : meta.code === 'EUR'
          ? internationalPrices.eur
          : meta.code === 'BRL'
            ? internationalPrices.brl
            : internationalPrices.mzn;
    return {
      amount: exactVal,
      grossKzEquivalent: Math.ceil(priceKz * (1 + meta.feePercent / 100)),
      meta,
    };
  }

  const grossKzEquivalent = Math.ceil(priceKz * (1 + meta.feePercent / 100));
  const raw = grossKzEquivalent / meta.rateKzPerUnit;
  const amount =
    meta.decimals === 0 ? Math.round(raw) : Math.ceil(raw * 100) / 100;
  return { amount, grossKzEquivalent, meta };
}

export function formatPriceByRegion(
  priceKz: number,
  region: RegionOption,
  cfg?: Partial<CurrencyRateConfig> | null,
  internationalPrices?: ProductInternationalPrices
): string {
  const { amount, meta } = convertKzToRegionAmount(priceKz, region, cfg, internationalPrices);
  if (meta.code === 'AOA') {
    return `${amount.toLocaleString('pt-PT')} Kz`;
  }
  if (meta.code === 'BRL') {
    return `R$${amount.toFixed(2)}`;
  }
  if (meta.code === 'EUR') {
    return `${amount.toFixed(2)}€`;
  }
  if (meta.code === 'MZN') {
    return `${Math.round(amount)} MT`;
  }
  return `$${amount.toFixed(2)}`;
}

export function formatPriceWithKzReference(
  priceKz: number,
  region: RegionOption,
  cfg?: Partial<CurrencyRateConfig> | null,
  internationalPrices?: ProductInternationalPrices
): string {
  const formatted = formatPriceByRegion(priceKz, region, cfg, internationalPrices);
  if (region === 'Angola') return formatted;
  return `${formatted} · ${INTERNATIONAL_FEE_NOTE}`;
}

export function formatKz(value: number): string {
  return `${value.toLocaleString('pt-PT')} Kz`;
}

export function isBankTransferMethod(method: string): boolean {
  return method.includes('Banco BAI') || method.includes('IBAN');
}

export function buildWhatsappOrderMessage(params: {
  productName: string;
  priceKz: number;
  region: RegionOption;
  uid: string;
  gameName: string;
  paymentMethod: PaymentMethod;
  orderId: string;
  iban?: string;
  bankName?: string;
  bankAccountNumber?: string;
  couponCode?: string;
  discountKz?: number;
  currencyConfig?: Partial<CurrencyRateConfig> | null;
  internationalPrices?: ProductInternationalPrices;
}): string {
  const priceText =
    params.region === 'Angola'
      ? `${params.priceKz.toLocaleString('pt-PT')} Kz`
      : `${formatPriceByRegion(params.priceKz, params.region, params.currencyConfig, params.internationalPrices)} (${INTERNATIONAL_FEE_NOTE} · Base: ${params.priceKz.toLocaleString('pt-PT')} Kz)`;

  const couponPart =
    params.couponCode && params.discountKz && params.discountKz > 0
      ? ` | Cupom aplicado: ${params.couponCode} (-${params.discountKz} Kz)`
      : '';

  const base = `Olá SHIGARAK SHOP, quero fechar a compra. Produto: ${params.productName} | Preço: ${priceText}${couponPart} | Região: ${params.region} | Meu UID: ${params.uid || 'A informar'} | Nome no jogo: ${params.gameName || 'Não informado'} | Pagamento: ${params.paymentMethod} | Pedido: ${params.orderId}. Vou pagar agora e mandar o comprovativo aqui.`;

  if (isBankTransferMethod(params.paymentMethod)) {
    const bank = params.bankName || DEFAULT_BANK_NAME;
    const acc = params.bankAccountNumber || DEFAULT_BANK_ACCOUNT;
    const ibanPart = params.iban ? ` | IBAN: ${params.iban}` : '';
    return `${base} (${bank} | Conta: ${acc}${ibanPart})`;
  }
  return base;
}

export function buildWhatsappUrl(whatsappNumber: string, message: string): string {
  const digits = (whatsappNumber || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, '');
  const encoded = encodeURIComponent(message);
  return `https://wa.me/${digits || OWNER_DEFAULT_WHATSAPP}?text=${encoded}`;
}

export type ShigaBotGuideTargetId =
  | 'store-region'
  | 'store-uid'
  | 'store-catalog'
  | 'store-payment'
  | 'store-buy-btn'
  | 'store-orders-nav'
  | 'store-reviews'
  | 'store-download'
  | 'admin-tabs-vendas'
  | 'admin-tabs-clientes'
  | 'admin-tabs-banidos'
  | 'admin-tabs-catalogo'
  | 'admin-tabs-banner'
  | 'admin-tabs-fidelidade'
  | 'admin-tabs-seguranca';

export interface CustomerBotPermissions {
  allowUidProfile: boolean;
  allowOrdersAndLoyalty: boolean;
  allowOrderCreation: boolean;
  allowVoiceAndMic: boolean;
  allowBackgroundAudio: boolean;
  allowWebAccess: boolean;
  allowScreenRoam: boolean;
}

export const DEFAULT_CUSTOMER_BOT_PERMISSIONS: CustomerBotPermissions = {
  allowUidProfile: true,
  allowOrdersAndLoyalty: true,
  allowOrderCreation: true,
  allowVoiceAndMic: true,
  allowBackgroundAudio: true,
  allowWebAccess: true,
  allowScreenRoam: true,
};

export function sanitizeCustomerBotPermissions(
  raw?: Partial<CustomerBotPermissions> | null
): CustomerBotPermissions {
  return {
    allowUidProfile:
      typeof raw?.allowUidProfile === 'boolean'
        ? raw.allowUidProfile
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowUidProfile,
    allowOrdersAndLoyalty:
      typeof raw?.allowOrdersAndLoyalty === 'boolean'
        ? raw.allowOrdersAndLoyalty
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowOrdersAndLoyalty,
    allowOrderCreation:
      typeof raw?.allowOrderCreation === 'boolean'
        ? raw.allowOrderCreation
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowOrderCreation,
    allowVoiceAndMic:
      typeof raw?.allowVoiceAndMic === 'boolean'
        ? raw.allowVoiceAndMic
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowVoiceAndMic,
    allowBackgroundAudio:
      typeof raw?.allowBackgroundAudio === 'boolean'
        ? raw.allowBackgroundAudio
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowBackgroundAudio,
    allowWebAccess:
      typeof raw?.allowWebAccess === 'boolean'
        ? raw.allowWebAccess
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowWebAccess,
    allowScreenRoam:
      typeof raw?.allowScreenRoam === 'boolean'
        ? raw.allowScreenRoam
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS.allowScreenRoam,
  };
}

export interface OwnerBotPermissions {
  allowOrdersControl: boolean;
  allowBansControl: boolean;
  allowCustomersControl: boolean;
  allowCatalogAndBanners: boolean;
  allowReviewsAndLoyalty: boolean;
  allowBackgroundAudio: boolean;
  allowWebAccess: boolean;
  allowScreenRoam: boolean;
}

export const DEFAULT_OWNER_BOT_PERMISSIONS: OwnerBotPermissions = {
  allowOrdersControl: true,
  allowBansControl: true,
  allowCustomersControl: true,
  allowCatalogAndBanners: true,
  allowReviewsAndLoyalty: true,
  allowBackgroundAudio: true,
  allowWebAccess: true,
  allowScreenRoam: true,
};

export function sanitizeOwnerBotPermissions(
  raw?: Partial<OwnerBotPermissions> | null
): OwnerBotPermissions {
  return {
    allowOrdersControl:
      typeof raw?.allowOrdersControl === 'boolean'
        ? raw.allowOrdersControl
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowOrdersControl,
    allowBansControl:
      typeof raw?.allowBansControl === 'boolean'
        ? raw.allowBansControl
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowBansControl,
    allowCustomersControl:
      typeof raw?.allowCustomersControl === 'boolean'
        ? raw.allowCustomersControl
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowCustomersControl,
    allowCatalogAndBanners:
      typeof raw?.allowCatalogAndBanners === 'boolean'
        ? raw.allowCatalogAndBanners
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowCatalogAndBanners,
    allowReviewsAndLoyalty:
      typeof raw?.allowReviewsAndLoyalty === 'boolean'
        ? raw.allowReviewsAndLoyalty
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowReviewsAndLoyalty,
    allowBackgroundAudio:
      typeof raw?.allowBackgroundAudio === 'boolean'
        ? raw.allowBackgroundAudio
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowBackgroundAudio,
    allowWebAccess:
      typeof raw?.allowWebAccess === 'boolean'
        ? raw.allowWebAccess
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowWebAccess,
    allowScreenRoam:
      typeof raw?.allowScreenRoam === 'boolean'
        ? raw.allowScreenRoam
        : DEFAULT_OWNER_BOT_PERMISSIONS.allowScreenRoam,
  };
}
