import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  Lock,
  Send,
  Mic,
  Square,
  ImagePlus,
  CheckCircle2,
  Ban,
  Trash2,
  Save,
  ArrowLeft,
  Loader2,
  LogOut,
  Paperclip,
  Download,
  Upload,
  KeyRound,
  Cloud,
  CloudUpload,
  CloudDownload,
  Users,
  Star,
  AlertTriangle,
  MessageSquare,
  Search,
  RefreshCw,
  ShieldCheck,
  Eye,
  EyeOff,
  X,
  Link2,
  Copy,
  Check,
  Share2,
  BellRing,
  Mail,
  MessageCircle,
  Smartphone,
  CheckCheck,
  Radio,
  Sparkles,
  Volume2,
  VolumeX,
  Plus,
  Pencil,
  Image as ImageIcon,
  TrendingUp,
  Megaphone,
  Play,
  Globe,
  Ticket,
  Trophy,
  ExternalLink,
  Store,
  Percent,
  Coins,
  Pause,
  ThumbsUp,
  ThumbsDown,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch, compressImageFile, copyTextReliable, fileToBase64 } from '../lib/api.ts';
import {
  getPlaybackToken,
  getTtsPlaybackSnapshot,
  playStreamingTtsPcm,
  playTtsAudioBase64,
  resolveBcp47Locale,
  speakWithBrowserSynthesis,
  stopAllTtsPlayback,
  subscribeTtsPlayback,
  togglePauseResumeTts,
  unlockAudioPlayback,
  type TtsPlaybackSnapshot,
} from '../lib/ttsAudioPlayer.ts';
import { resolveBannerImageUrl, resolveProductImageUrl } from '../assetsMap.ts';
import {
  DRIVE_BACKUP_FILENAME,
  getMemoryDriveAccessToken,
  initGoogleAuthListener,
  readDriveBackupFile,
  signInWithGoogleForDrive,
  signOutGoogle,
  writeDriveBackupFile,
} from '../lib/googleDriveSync.ts';
import { getOwnerVault, saveOwnerVault, type OwnerVaultSnapshot } from '../lib/localVault.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';
import {
  ADMIN_BRAND_PATH,
  BANNER_PRESET_CAMPAIGNS,
  BOT_VOICES,
  buildPersonalizedStoreUrl,
  buildSharedStoreUrl,
  calculateSuggestedOrderPoints,
  DEFAULT_APP_PUBLISHING_CONFIG,
  DEFAULT_COUPON_DISCOUNT_PERCENT,
  DEFAULT_CURRENCY_CONFIG,
  DEFAULT_OWNER_BOT_PERMISSIONS,
  DEFAULT_SHOP_BANNER,
  DEFAULT_STORE_BANNER,
  formatPriceByRegion,
  isUsdtRateAlertActive,
  LOYALTY_POINTS_TARGET,
  normalizeOwnerPassword,
  OWNER_DEFAULT_EMAIL,
  OWNER_DEFAULT_WHATSAPP,
  sanitizeCurrencyConfig,
  sanitizeOwnerBotPermissions,
  STORE_BRAND_PATH,
  USDT_ALERT_MESSAGE,
  WORLD_LANGUAGES,
  type AdminCustomerOverview,
  type AppPublishingConfig,
  type BannedEntry,
  type BannerCampaignPreset,
  type BlockedIpEntry,
  type BotVoiceId,
  type ChatAttachment,
  type ChatMessageRecord,
  type ClientUser,
  type CouponRecord,
  type CurrencyRateConfig,
  type CustomerTrustTag,
  type ShigaBotGuideTargetId,
  type OrderRecord,
  type OwnerBotMessage,
  type OwnerBotPermissions,
  type ProductItem,
  type RaffleConfig,
  type SecurityAlertConfig,
  type SecurityAlertRecord,
  type SecurityShieldStats,
  type StoreBannerConfig,
  type StoreReviewRecord,
} from '../shared/catalog.ts';

interface OwnerSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const ADMIN_RESET_SESSION_KEY = 'shigarak_admin_reset_state';

const OWNER_TARGET_TO_TAB: Partial<
  Record<
    ShigaBotGuideTargetId,
    'vendas' | 'clientes' | 'banidos' | 'produtos' | 'banner' | 'fidelidade' | 'seguranca'
  >
> = {
  'admin-tabs-vendas': 'vendas',
  'admin-tabs-clientes': 'clientes',
  'admin-tabs-banidos': 'banidos',
  'admin-tabs-catalogo': 'produtos',
  'admin-tabs-banner': 'banner',
  'admin-tabs-fidelidade': 'fidelidade',
  'admin-tabs-seguranca': 'seguranca',
};

const OWNER_TARGET_LABELS: Partial<Record<ShigaBotGuideTargetId, string>> = {
  'admin-tabs-vendas': 'Vendas',
  'admin-tabs-clientes': 'Clientes',
  'admin-tabs-banidos': 'Banidos',
  'admin-tabs-catalogo': 'Produtos & Preços',
  'admin-tabs-banner': 'Capas & Banners',
  'admin-tabs-fidelidade': 'Pontos & Sorteio',
  'admin-tabs-seguranca': 'Segurança',
};

type OwnerBotMsg = OwnerBotMessage;

interface AdminCornerProps {
  onBackToStore: () => void;
  onCatalogUpdated: () => void;
}

export const AdminCorner: React.FC<AdminCornerProps> = ({
  onBackToStore,
  onCatalogUpdated,
}) => {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [passwordManagedByEnv, setPasswordManagedByEnv] = useState(false);
  const [lockedUntil, setLockedUntil] = useState(0);
  const [attemptsRemaining, setAttemptsRemaining] = useState(3);
  const [countdownText, setCountdownText] = useState('');

  // Login / Setup fields
  const readResetSession = (): {
    resetMode?: boolean;
    resetStep?: 'request' | 'verify';
    resetIdToken?: string | null;
    resetInfoMessage?: string;
    savedAt?: number;
  } => {
    try {
      const raw = window.sessionStorage.getItem(ADMIN_RESET_SESSION_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed.savedAt !== 'number' || Date.now() - parsed.savedAt > 10 * 60 * 1000) {
        window.sessionStorage.removeItem(ADMIN_RESET_SESSION_KEY);
        return {};
      }
      return parsed;
    } catch {
      return {};
    }
  };
  const initialResetSession = typeof window !== 'undefined' ? readResetSession() : {};

  const [password, setPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetMode, setResetMode] = useState(() => {
    if (typeof window === 'undefined') return false;
    const urlReset =
      new URLSearchParams(window.location.search).get('reset') === '1' ||
      window.location.hash.toLowerCase().includes('reset');
    return urlReset || Boolean(initialResetSession.resetMode);
  });
  const [resetStep, setResetStep] = useState<'request' | 'verify'>(
    () => (initialResetSession.resetStep === 'verify' ? 'verify' : 'request')
  );
  const [resetCode, setResetCode] = useState('');
  const [resetIdToken, setResetIdToken] = useState<string | null>(
    () => initialResetSession.resetIdToken || null
  );
  const [resetInfoMessage, setResetInfoMessage] = useState(
    () => initialResetSession.resetInfoMessage || ''
  );
  const [verifiedEmailIdToken, setVerifiedEmailIdToken] = useState<string | null>(null);
  const [verifiedEmailAddress, setVerifiedEmailAddress] = useState<string | null>(null);
  const [verifiedEmailDriveToken, setVerifiedEmailDriveToken] = useState<string | null>(null);
  const [emailStepPassword, setEmailStepPassword] = useState('');
  const [emailVerifyLoading, setEmailVerifyLoading] = useState(false);
  const [twaDownloading, setTwaDownloading] = useState(false);
  const [secretAnswer, setSecretAnswer] = useState('');
  const [setupWhatsapp, setSetupWhatsapp] = useState('');
  const [setupMulticaixa, setSetupMulticaixa] = useState('');
  const [setupIban, setSetupIban] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // In-panel owner password change fields
  const [changePassNew, setChangePassNew] = useState('');
  const [changePassConfirm, setChangePassConfirm] = useState('');
  const [changePassShow, setChangePassShow] = useState(false);
  const [changePassSaving, setChangePassSaving] = useState(false);
  const [changePassStatus, setChangePassStatus] = useState('');
  const [changePassError, setChangePassError] = useState('');

  // Dashboard state
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [banned, setBanned] = useState<BannedEntry[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [users, setUsers] = useState<ClientUser[]>([]);
  const [customers, setCustomers] = useState<AdminCustomerOverview[]>([]);
  const [customerMessages, setCustomerMessages] = useState<Record<string, ChatMessageRecord[]>>({});
  const [ownerMessages, setOwnerMessages] = useState<OwnerBotMsg[]>([]);
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [multicaixaNumber, setMulticaixaNumber] = useState('');
  const [bankName, setBankName] = useState('Banco BAI');
  const [bankAccountNumber, setBankAccountNumber] = useState('28769595210001');
  const [iban, setIban] = useState('');
  const [activeTab, setActiveTab] = useState<
    | 'bot'
    | 'produtos'
    | 'banner'
    | 'clientes'
    | 'vendas'
    | 'fidelidade'
    | 'banidos'
    | 'seguranca'
    | 'config'
    | 'publicar'
  >('bot');

  // Loyalty points, coupons, Year-End Raffle & site reviews state
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [couponDiscountPercent, setCouponDiscountPercent] = useState<number>(
    DEFAULT_COUPON_DISCOUNT_PERCENT
  );
  const [raffleConfig, setRaffleConfig] = useState<RaffleConfig | null>(null);
  const [reviews, setReviews] = useState<StoreReviewRecord[]>([]);
  const [adminTopBuyers, setAdminTopBuyers] = useState<
    Array<{
      rank: number;
      userId: string;
      userName: string;
      userEmail: string;
      displayName: string;
      soldOrdersCount: number;
      totalSpentKz: number;
      totalPointsEarned: number;
    }>
  >([]);
  const [orderPointsDrafts, setOrderPointsDrafts] = useState<Record<string, number>>({});
  const [customerPointsDrafts, setCustomerPointsDrafts] = useState<Record<string, number>>({});
  const [confirmingOrderPtsId, setConfirmingOrderPtsId] = useState<string | null>(null);
  const [confirmingCustomerPtsId, setConfirmingCustomerPtsId] = useState<string | null>(null);
  const [loyaltyFeedback, setLoyaltyFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [raffleForm, setRaffleForm] = useState({
    enabled: true,
    year: new Date().getFullYear(),
    prizeTitle: 'Mega Prémio Fim de Ano · 2180 Diamantes + Passe Booyah',
    prizeDescription:
      'Sorteio anual exclusivo entre os maiores compradores confirmados da SHIGARAK SHOP.',
    topBuyersLimit: 10,
    couponDiscountPercent: DEFAULT_COUPON_DISCOUNT_PERCENT,
  });
  const [savingLoyaltyCfg, setSavingLoyaltyCfg] = useState(false);
  const [drawingRaffle, setDrawingRaffle] = useState(false);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);
  const [moderatingReviews, setModeratingReviews] = useState(false);
  const [reviewModerationNotice, setReviewModerationNotice] = useState('');
  const [usdtPriceWarning, setUsdtPriceWarning] = useState<string | null>(null);

  // Banner & Events studio state (Event Banner + Main Store Banner)
  const [bannerStudioTarget, setBannerStudioTarget] = useState<'event' | 'store'>('event');
  const [bannerConfig, setBannerConfig] = useState<StoreBannerConfig>(DEFAULT_STORE_BANNER);
  const [bannerDraft, setBannerDraft] = useState<StoreBannerConfig>(DEFAULT_STORE_BANNER);
  const [bannerUploadImage, setBannerUploadImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [bannerEventPrompt, setBannerEventPrompt] = useState('');
  const [bannerAiLoading, setBannerAiLoading] = useState(false);
  const [bannerSaving, setBannerSaving] = useState(false);
  const [bannerStatus, setBannerStatus] = useState('');

  const [storeBanner, setStoreBanner] = useState<StoreBannerConfig>(DEFAULT_SHOP_BANNER);
  const [storeBannerDraft, setStoreBannerDraft] = useState<StoreBannerConfig>(DEFAULT_SHOP_BANNER);
  const [storeBannerUploadImage, setStoreBannerUploadImage] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [storeBannerPrompt, setStoreBannerPrompt] = useState('');
  const [storeBannerAiLoading, setStoreBannerAiLoading] = useState(false);
  const [storeBannerSaving, setStoreBannerSaving] = useState(false);
  const [storeBannerStatus, setStoreBannerStatus] = useState('');

  // Produtos CRUD & pricing state
  const [oldPriceDrafts, setOldPriceDrafts] = useState<Record<string, number>>({});
  const [discountDrafts, setDiscountDrafts] = useState<Record<string, number>>({});
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>({});
  const [renamingProductId, setRenamingProductId] = useState<string | null>(null);
  const [productSaving, setProductSaving] = useState(false);
  const [productStatus, setProductStatus] = useState('');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdPrice, setNewProdPrice] = useState('');
  const [newProdOldPrice, setNewProdOldPrice] = useState('');
  const [newProdTab, setNewProdTab] = useState<'COMPRAR' | 'EVENTO'>('COMPRAR');
  const [newProdCategory, setNewProdCategory] = useState<'diamantes' | 'assinatura' | 'evento'>('diamantes');
  const [newProdBonus, setNewProdBonus] = useState('');
  const [newProdDesc, setNewProdDesc] = useState('');
  const [newProdImageType, setNewProdImageType] = useState<'diamonds' | 'pass'>('diamonds');
  const [newProdUpload, setNewProdUpload] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [editProdUpload, setEditProdUpload] = useState<{
    base64: string;
    mimeType: string;
    previewUrl: string;
  } | null>(null);
  const [editClearCustomImage, setEditClearCustomImage] = useState(false);

  // Security alerts & multi-channel notification config
  const [securityAlerts, setSecurityAlerts] = useState<SecurityAlertRecord[]>([]);
  const [securityAlertConfig, setSecurityAlertConfig] = useState<SecurityAlertConfig>({
    alertWhatsapp: OWNER_DEFAULT_WHATSAPP,
    alertEmail: OWNER_DEFAULT_EMAIL,
    callmebotApiKeySet: false,
    ntfyTopic: '',
    resendConfigured: false,
  });
  const [alertWhatsappDraft, setAlertWhatsappDraft] = useState(OWNER_DEFAULT_WHATSAPP);
  const [alertEmailDraft, setAlertEmailDraft] = useState(OWNER_DEFAULT_EMAIL);
  const [callmebotApiKeyDraft, setCallmebotApiKeyDraft] = useState('');
  const [ntfyTopicDraft, setNtfyTopicDraft] = useState('');
  const [securitySaving, setSecuritySaving] = useState(false);
  const [securityStatus, setSecurityStatus] = useState('');
  const [blockedIps, setBlockedIps] = useState<BlockedIpEntry[]>([]);
  const [securityStats, setSecurityStats] = useState<SecurityShieldStats | null>(null);
  const [manualBlockIpDraft, setManualBlockIpDraft] = useState('');
  const [manualBlockReasonDraft, setManualBlockReasonDraft] = useState('');
  const [revokingSessions, setRevokingSessions] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? window.Notification.permission : 'default'
  );

  // Clientes tab filters & notes
  const [customerFilter, setCustomerFilter] = useState<'ALL' | 'LEAL' | 'BURLADOR' | 'BANIDO'>('ALL');
  const [customerSearch, setCustomerSearch] = useState('');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingCustomerId, setSavingCustomerId] = useState<string | null>(null);
  const [smsViewerCustomer, setSmsViewerCustomer] = useState<AdminCustomerOverview | null>(null);

  // Owner Bot input, Voice TTS & Business Advisor
  const [botInput, setBotInput] = useState('');
  const [botSending, setBotSending] = useState(false);
  const [botError, setBotError] = useState('');
  const [lastFailedBotRequest, setLastFailedBotRequest] = useState<{
    text: string;
    attachment?: {
      kind: 'image' | 'audio';
      mimeType: string;
      base64: string;
      name: string;
    } | null;
  } | null>(null);
  const [copiedBotMsgId, setCopiedBotMsgId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingAttachment, setPendingAttachment] = useState<{
    kind: 'image' | 'audio';
    mimeType: string;
    base64: string;
    name: string;
  } | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [voiceLang, setVoiceLang] = useState<string>(() => {
    try {
      return window.localStorage.getItem('shigarak_owner_bot_lang') || 'Automático (Detetar idioma)';
    } catch {
      return 'Automático (Detetar idioma)';
    }
  });
  const [customVoiceLang, setCustomVoiceLang] = useState<string>(() => {
    try {
      return window.localStorage.getItem('shigarak_owner_bot_custom_lang') || '';
    } catch {
      return '';
    }
  });
  const [voiceCmdListening, setVoiceCmdListening] = useState(false);
  const [voiceName, setVoiceName] = useState<BotVoiceId>(() => {
    try {
      const saved = window.localStorage.getItem('shigarak_owner_bot_voice') as BotVoiceId | null;
      return BOT_VOICES.some((v) => v.id === saved) ? (saved as BotVoiceId) : 'Kore';
    } catch {
      return 'Kore';
    }
  });
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [ownerAudioHint, setOwnerAudioHint] = useState('');
  const [adviceLoading, setAdviceLoading] = useState(false);
  const [adviceError, setAdviceError] = useState('');
  const [adviceData, setAdviceData] = useState<{
    adviceTitle?: string;
    adviceBody?: string;
    suggestedPromo?: string;
    groundingSources?: Array<{ title: string; uri: string }>;
  } | null>(null);

  // Manual ban form & edit + order filters
  const [banIdentifier, setBanIdentifier] = useState('');
  const [banReason, setBanReason] = useState('');
  const [editingBanId, setEditingBanId] = useState<string | null>(null);
  const [editBanIdentifier, setEditBanIdentifier] = useState('');
  const [editBanReason, setEditBanReason] = useState('');
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'PENDENTE' | 'VENDIDA' | 'CANCELADA'>('ALL');
  const [orderSearch, setOrderSearch] = useState('');

  // Owner bot permissions & background TTS snapshot
  const [ownerPermissionsOpen, setOwnerPermissionsOpen] = useState(false);
  const [ownerPermissions, setOwnerPermissions] = useState<OwnerBotPermissions>(() => {
    try {
      const raw = window.localStorage.getItem('shigarak_owner_bot_perms');
      return raw ? sanitizeOwnerBotPermissions(JSON.parse(raw)) : DEFAULT_OWNER_BOT_PERMISSIONS;
    } catch {
      return DEFAULT_OWNER_BOT_PERMISSIONS;
    }
  });
  const [ttsSnap, setTtsSnap] = useState<TtsPlaybackSnapshot>(() => getTtsPlaybackSnapshot());

  useEffect(() => {
    try {
      window.localStorage.setItem('shigarak_owner_bot_perms', JSON.stringify(ownerPermissions));
    } catch {
      // ignore storage errors
    }
  }, [ownerPermissions]);

  useEffect(() => {
    return subscribeTtsPlayback((snap) => {
      setTtsSnap(snap);
      if (!snap.isPlaying) {
        setSpeakingMsgId(null);
      }
    });
  }, []);

  // Config, currency FX protection & publishing state
  const [configSaved, setConfigSaved] = useState(false);
  const [currencyConfig, setCurrencyConfig] = useState<CurrencyRateConfig>(DEFAULT_CURRENCY_CONFIG);
  const [usdRateDraft, setUsdRateDraft] = useState(String(DEFAULT_CURRENCY_CONFIG.usdRateKz));
  const [eurRateDraft, setEurRateDraft] = useState(String(DEFAULT_CURRENCY_CONFIG.eurRateKz));
  const [brlRateDraft, setBrlRateDraft] = useState(String(DEFAULT_CURRENCY_CONFIG.brlRateKz));
  const [mznRateDraft, setMznRateDraft] = useState(String(DEFAULT_CURRENCY_CONFIG.mznRateKz));
  const [intlFeeDraft, setIntlFeeDraft] = useState(String(DEFAULT_CURRENCY_CONFIG.internationalFeePercent));
  const [appPublishingConfig, setAppPublishingConfig] = useState<AppPublishingConfig>(
    DEFAULT_APP_PUBLISHING_CONFIG
  );
  const [androidPkgDraft, setAndroidPkgDraft] = useState(DEFAULT_APP_PUBLISHING_CONFIG.androidPackageId);
  const [sha256Draft, setSha256Draft] = useState(DEFAULT_APP_PUBLISHING_CONFIG.sha256Fingerprint);
  const [iosBundleDraft, setIosBundleDraft] = useState(DEFAULT_APP_PUBLISHING_CONFIG.iosBundleId);
  const [savingPubConfig, setSavingPubConfig] = useState(false);
  const [pubConfigStatus, setPubConfigStatus] = useState('');
  const [copiedPromoScript, setCopiedPromoScript] = useState(false);

  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>({});
  const [ownerVault, setOwnerVault] = useState<OwnerVaultSnapshot | null>(null);
  const [backupStatus, setBackupStatus] = useState('');

  // Google Drive cloud sync state (token kept strictly in memory)
  const [driveAccessToken, setDriveAccessToken] = useState<string | null>(() =>
    getMemoryDriveAccessToken()
  );
  const [googleOwnerEmail, setGoogleOwnerEmail] = useState<string | null>(null);
  const [googleLoginLoading, setGoogleLoginLoading] = useState(false);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [driveStatus, setDriveStatus] = useState('');
  const [autoCloudSync, setAutoCloudSync] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('shigarak_auto_cloud_sync') === '1';
    } catch {
      return false;
    }
  });
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [copiedLinkType, setCopiedLinkType] = useState<'store' | 'admin' | 'public' | null>(null);
  const [manualCopyLink, setManualCopyLink] = useState<string | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const backupImportRef = useRef<HTMLInputElement | null>(null);
  const bannerImgInputRef = useRef<HTMLInputElement | null>(null);
  const storeBannerImgInputRef = useRef<HTMLInputElement | null>(null);
  const newProdImgInputRef = useRef<HTMLInputElement | null>(null);
  const editProdImgInputRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<OwnerSpeechRecognition | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const emailPasswordInputRef = useRef<HTMLInputElement | null>(null);
  const storeUpdatedAtRef = useRef<number>(0);
  const lastSyncedStoreUpdatedAtRef = useRef<number>(0);
  const autoSyncInFlightRef = useRef<boolean>(false);
  const botSendingRef = useRef<boolean>(false);
  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (activeStreamRef.current) {
        activeStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
        activeStreamRef.current = null;
      }
      speechRecRef.current?.stop();
    };
  }, []);

  const effectiveVoiceLang =
    voiceLang === 'Outro idioma (personalizado)'
      ? customVoiceLang.trim() || 'Automático (Detetar idioma)'
      : voiceLang;

  const playSecurityAlertChime = () => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(660, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // ignore audio autoplay restriction
    }
  };

  const fireDeviceNotification = async (alert: SecurityAlertRecord) => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    const body = `${alert.title} — ${alert.details}${alert.attemptedEmail ? ` (${alert.attemptedEmail})` : ''} | IP: ${alert.ip}`;
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          await reg.showNotification('🚨 SHIGARAK SHOP — Alerta de Invasão', {
            body,
            icon: '/pwa-192x192.png',
            tag: alert.id,
          });
          return;
        }
      }
      new window.Notification('🚨 SHIGARAK SHOP — Alerta de Invasão', {
        body,
        icon: '/pwa-192x192.png',
        tag: alert.id,
      });
    } catch {
      // ignore notification error
    }
  };

  const loadStatus = async () => {
    try {
      const res = await apiFetch('/api/admin/status');
      const data = await res.json();
      setNeedsSetup(Boolean(data.needsSetup));
      setPasswordManagedByEnv(Boolean(data.passwordManagedByEnv));
      setLockedUntil(data.lockedUntil || 0);
      setAttemptsRemaining(data.attemptsRemaining ?? 3);
    } catch {
      // ignore
    }
  };

  const fetchDashboard = async (tok?: string | null, isBackgroundPoll = false): Promise<number | null> => {
    if (!tok) return null;
    const res = await apiFetch('/api/admin/dashboard', { token: tok });
    if (!res.ok) {
      setAdminToken(null);
      return null;
    }
    const data = await res.json();
    if (data.token) setAdminToken(data.token);
    if (typeof data.passwordManagedByEnv === 'boolean') {
      setPasswordManagedByEnv(data.passwordManagedByEnv);
    }
    setOrders(data.orders || []);
    setBanned(data.banned || []);
    setProducts(data.products || []);
    setUsers(data.users || []);
    setCustomers(data.customers || []);
    setCustomerMessages(data.customerMessages || {});
    setCoupons(data.coupons || []);
    if (typeof data.couponDiscountPercent === 'number') {
      setCouponDiscountPercent(data.couponDiscountPercent);
    }
    if (data.raffleConfig) {
      setRaffleConfig(data.raffleConfig);
    }
    setReviews(data.reviews || []);
    setAdminTopBuyers(data.adminTopBuyers || []);
    if (!isBackgroundPoll && (data.raffleConfig || typeof data.couponDiscountPercent === 'number')) {
      const rc: RaffleConfig | undefined = data.raffleConfig;
      setRaffleForm({
        enabled: rc ? rc.enabled : true,
        year: rc ? rc.year : new Date().getFullYear(),
        prizeTitle:
          rc?.prizeTitle || 'Mega Prémio Fim de Ano · 2180 Diamantes + Passe Booyah',
        prizeDescription:
          rc?.prizeDescription ||
          'Sorteio anual exclusivo entre os maiores compradores confirmados da SHIGARAK SHOP.',
        topBuyersLimit: rc?.topBuyersLimit || 10,
        couponDiscountPercent:
          typeof data.couponDiscountPercent === 'number'
            ? data.couponDiscountPercent
            : DEFAULT_COUPON_DISCOUNT_PERCENT,
      });
    }
    setOrderPointsDrafts((prev) => {
      const next = { ...prev };
      for (const o of (data.orders || []) as OrderRecord[]) {
        if (next[o.id] === undefined) {
          next[o.id] = calculateSuggestedOrderPoints(o.originalPriceKz ?? o.priceKz);
        }
      }
      return next;
    });
    const incomingAlerts: SecurityAlertRecord[] = Array.isArray(data.securityAlerts)
      ? data.securityAlerts
      : [];
    setSecurityAlerts(incomingAlerts);

    const freshUnread = incomingAlerts.filter(
      (a) => !a.read && !seenAlertIdsRef.current.has(a.id)
    );
    for (const a of incomingAlerts) seenAlertIdsRef.current.add(a.id);
    if (freshUnread.length > 0) {
      playSecurityAlertChime();
      void fireDeviceNotification(freshUnread[0]);
    }

    if (data.securityAlertConfig) {
      setSecurityAlertConfig(data.securityAlertConfig);
      if (!isBackgroundPoll) {
        setAlertWhatsappDraft(data.securityAlertConfig.alertWhatsapp || OWNER_DEFAULT_WHATSAPP);
        setAlertEmailDraft(data.securityAlertConfig.alertEmail || OWNER_DEFAULT_EMAIL);
        setNtfyTopicDraft(data.securityAlertConfig.ntfyTopic || '');
      }
    }
    if (Array.isArray(data.blockedIps)) {
      setBlockedIps(data.blockedIps);
    }
    if (data.securityStats) {
      setSecurityStats(data.securityStats);
    }

    const syncProductDrafts = (list: ProductItem[], overwriteAll: boolean) => {
      const nextPrices: Record<string, number> = {};
      const nextOld: Record<string, number> = {};
      const nextDisc: Record<string, number> = {};
      const nextNames: Record<string, string> = {};
      list.forEach((p) => {
        nextPrices[p.id] = p.priceKz;
        nextOld[p.id] = p.achigamePriceKz;
        const pct =
          p.achigamePriceKz > p.priceKz
            ? Math.round(((p.achigamePriceKz - p.priceKz) / p.achigamePriceKz) * 100)
            : 0;
        nextDisc[p.id] = pct;
        nextNames[p.id] = p.name;
      });
      if (overwriteAll) {
        setPriceDrafts(nextPrices);
        setOldPriceDrafts(nextOld);
        setDiscountDrafts(nextDisc);
        setRenameDrafts(nextNames);
      } else {
        setPriceDrafts((prev) => ({ ...nextPrices, ...prev }));
        setOldPriceDrafts((prev) => ({ ...nextOld, ...prev }));
        setDiscountDrafts((prev) => ({ ...nextDisc, ...prev }));
        setRenameDrafts((prev) => ({ ...nextNames, ...prev }));
      }
    };

    if (data.bannerConfig) {
      setBannerConfig(data.bannerConfig);
      if (!isBackgroundPoll) {
        setBannerDraft(data.bannerConfig);
      }
    }
    if (data.storeBanner) {
      setStoreBanner(data.storeBanner);
      if (!isBackgroundPoll) {
        setStoreBannerDraft(data.storeBanner);
      }
    }
    if (data.currencyConfig) {
      const sanitizedFx = sanitizeCurrencyConfig(data.currencyConfig);
      setCurrencyConfig(sanitizedFx);
      if (!isBackgroundPoll) {
        setUsdRateDraft(String(sanitizedFx.usdRateKz));
        setEurRateDraft(String(sanitizedFx.eurRateKz));
        setBrlRateDraft(String(sanitizedFx.brlRateKz));
        setMznRateDraft(String(sanitizedFx.mznRateKz));
        setIntlFeeDraft(String(sanitizedFx.internationalFeePercent));
      }
      setUsdtPriceWarning(
        typeof data.usdtPriceWarning === 'string'
          ? data.usdtPriceWarning
          : isUsdtRateAlertActive(sanitizedFx.usdRateKz)
            ? USDT_ALERT_MESSAGE
            : null
      );
    } else if (typeof data.usdtPriceWarning === 'string' || data.usdtPriceWarning === null) {
      setUsdtPriceWarning(data.usdtPriceWarning);
    }
    if (data.appPublishingConfig) {
      setAppPublishingConfig(data.appPublishingConfig);
      if (!isBackgroundPoll) {
        setAndroidPkgDraft(data.appPublishingConfig.androidPackageId || DEFAULT_APP_PUBLISHING_CONFIG.androidPackageId);
        setSha256Draft(data.appPublishingConfig.sha256Fingerprint || '');
        setIosBundleDraft(data.appPublishingConfig.iosBundleId || DEFAULT_APP_PUBLISHING_CONFIG.iosBundleId);
      }
    }

    if (!isBackgroundPoll) {
      setOwnerMessages(data.ownerMessages || []);
      setWhatsappNumber(data.ownerConfig?.whatsappNumber || '');
      setMulticaixaNumber(data.ownerConfig?.multicaixaNumber || '');
      setBankName(data.ownerConfig?.bankName || 'Banco BAI');
      setBankAccountNumber(data.ownerConfig?.bankAccountNumber || '28769595210001');
      setIban(data.ownerConfig?.iban || '');
      syncProductDrafts(data.products || [], true);
      const nextNoteDrafts: Record<string, string> = {};
      (data.customers || []).forEach((c: AdminCustomerOverview) => {
        nextNoteDrafts[c.id] = c.ownerNote || '';
      });
      setNoteDrafts(nextNoteDrafts);
    } else {
      setOwnerMessages((prev) =>
        (data.ownerMessages || []).length >= prev.length ? data.ownerMessages : prev
      );
      syncProductDrafts(data.products || [], false);
      setNoteDrafts((prev) => {
        const next = { ...prev };
        (data.customers || []).forEach((c: AdminCustomerOverview) => {
          if (next[c.id] === undefined) next[c.id] = c.ownerNote || '';
        });
        return next;
      });
    }
    const updatedAt = typeof data.storeUpdatedAt === 'number' ? data.storeUpdatedAt : Date.now();
    storeUpdatedAtRef.current = updatedAt;
    return updatedAt;
  };

  const performDriveCloudSync = async (
    tok: string,
    driveTok: string,
    silent = false
  ): Promise<boolean> => {
    if (!tok || !driveTok || autoSyncInFlightRef.current) return false;
    autoSyncInFlightRef.current = true;
    if (!silent) setDriveSyncing(true);
    try {
      const exportRes = await apiFetch('/api/admin/export-backup', { token: tok });
      if (!exportRes.ok) throw new Error('Erro ao preparar dados da loja.');
      const backupPayload = await exportRes.json();
      const saved = await writeDriveBackupFile(driveTok, backupPayload, DRIVE_BACKUP_FILENAME);
      const serverTs =
        typeof backupPayload.storeUpdatedAt === 'number'
          ? backupPayload.storeUpdatedAt
          : Date.now();
      lastSyncedStoreUpdatedAtRef.current = Math.max(
        lastSyncedStoreUpdatedAtRef.current,
        serverTs
      );
      const timeStr = new Date(saved.modifiedTime || Date.now()).toLocaleTimeString('pt-PT');
      setLastCloudSyncAt(timeStr);
      setDriveStatus(
        `Nuvem atualizada automaticamente (${googleOwnerEmail || 'pedroekson@gmail.com'}) às ${timeStr}.`
      );
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'DRIVE_TOKEN_EXPIRED') {
        setDriveAccessToken(null);
        setDriveStatus('Sessão do Google Drive expirou. Clica em "Ligar Google Drive" para retomar.');
      } else if (!silent) {
        setDriveStatus(msg || 'Erro ao guardar no Google Drive.');
      }
      return false;
    } finally {
      autoSyncInFlightRef.current = false;
      if (!silent) setDriveSyncing(false);
    }
  };

  const restoreOwnerVaultToServer = async (tok: string) => {
    try {
      const vault = ownerVault || (await getOwnerVault());
      if (!vault || !vault.hasSetupBefore) return;
      const res = await apiFetch('/api/admin/sync-restore', {
        method: 'POST',
        token: tok,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: vault.products,
          orders: vault.orders,
          banned: vault.banned,
          coupons: vault.coupons,
          couponDiscountPercent: vault.couponDiscountPercent,
          raffleConfig: vault.raffleConfig,
          reviews: vault.reviews,
          ownerConfig: vault.ownerConfig,
          ownerMessages: vault.ownerMessages,
          securityAlerts: vault.securityAlerts,
          bannerConfig: vault.bannerConfig,
          storeBanner: vault.storeBanner,
          currencyConfig: vault.currencyConfig,
          appPublishingConfig: vault.appPublishingConfig,
          forceOverwrite: false,
        }),
      });
      if (res.ok) {
        onCatalogUpdated();
      }
    } catch {
      // ignore non-fatal restore error
    }
  };

  useEffect(() => {
    // Strictly NEVER auto-unlock /admin on mount — always force fresh owner authentication
    loadStatus();
    const unsubAuth = initGoogleAuthListener(
      (gUser, tok) => {
        if (gUser.email?.toLowerCase() === 'pedroekson@gmail.com') {
          setGoogleOwnerEmail(gUser.email);
          if (tok) setDriveAccessToken(tok);
        }
      },
      () => {
        setGoogleOwnerEmail(null);
        setDriveAccessToken(null);
      }
    );
    getOwnerVault()
      .then((v) => {
        if (v) {
          setOwnerVault(v);
          if (v.ownerConfig) {
            setSetupWhatsapp((prev) => prev || v.ownerConfig.whatsappNumber || '');
            setSetupMulticaixa((prev) => prev || v.ownerConfig.multicaixaNumber || '');
            setSetupIban((prev) => prev || v.ownerConfig.iban || '');
          }
        }
      })
      .catch(() => {});
    return () => {
      unsubAuth();
      speechRecRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    botSendingRef.current = botSending;
  }, [botSending]);

  useEffect(() => {
    if (!adminToken) return;
    const pollId = window.setInterval(async () => {
      if (botSendingRef.current) return;
      try {
        const latestTs = await fetchDashboard(adminToken, true);
        if (
          latestTs &&
          autoCloudSync &&
          driveAccessToken &&
          latestTs > lastSyncedStoreUpdatedAtRef.current
        ) {
          await performDriveCloudSync(adminToken, driveAccessToken, true);
        }
      } catch {
        // ignore background poll error
      }
    }, 8000);
    return () => window.clearInterval(pollId);
  }, [adminToken, autoCloudSync, driveAccessToken]);

  useEffect(() => {
    if (!adminToken || products.length === 0) return;
    const nextVault: OwnerVaultSnapshot = {
      hasSetupBefore: true,
      products,
      orders,
      banned,
      coupons,
      couponDiscountPercent,
      raffleConfig: raffleConfig || undefined,
      reviews,
      ownerMessages: ownerMessages.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        createdAt: m.createdAt,
      })),
      securityAlerts,
      bannerConfig,
      storeBanner,
      currencyConfig,
      appPublishingConfig,
      ownerConfig: {
        whatsappNumber,
        multicaixaNumber,
        bankName,
        bankAccountNumber,
        iban,
      },
      updatedAt: new Date().toISOString(),
    };
    setOwnerVault(nextVault);
    saveOwnerVault(nextVault).catch(() => {});
  }, [
    adminToken,
    products,
    orders,
    banned,
    coupons,
    couponDiscountPercent,
    raffleConfig,
    reviews,
    ownerMessages,
    securityAlerts,
    bannerConfig,
    storeBanner,
    currencyConfig,
    appPublishingConfig,
    whatsappNumber,
    multicaixaNumber,
    bankName,
    bankAccountNumber,
    iban,
  ]);

  useEffect(() => {
    try {
      window.localStorage.setItem('shigarak_owner_bot_lang', voiceLang);
      window.localStorage.setItem('shigarak_owner_bot_custom_lang', customVoiceLang);
      window.localStorage.setItem('shigarak_owner_bot_voice', voiceName);
    } catch {
      // ignore storage unavailability
    }
  }, [voiceLang, customVoiceLang, voiceName]);

  useEffect(() => {
    try {
      if (resetMode) {
        window.sessionStorage.setItem(
          ADMIN_RESET_SESSION_KEY,
          JSON.stringify({
            resetMode,
            resetStep,
            resetIdToken,
            resetInfoMessage,
            savedAt: Date.now(),
          })
        );
      } else {
        window.sessionStorage.removeItem(ADMIN_RESET_SESSION_KEY);
      }
    } catch {
      // ignore sessionStorage error
    }
  }, [resetMode, resetStep, resetIdToken, resetInfoMessage]);

  useEffect(() => {
    if (!lockedUntil || lockedUntil <= Date.now()) {
      setCountdownText('');
      return;
    }
    const tick = () => {
      const diff = lockedUntil - Date.now();
      if (diff <= 0) {
        setLockedUntil(0);
        setAttemptsRemaining(3);
        setCountdownText('');
        return;
      }
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdownText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  useEffect(() => {
    if (activeTab === 'bot') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [ownerMessages.length, activeTab]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const normalizedPass = normalizeOwnerPassword(password);
    if (normalizedPass.length < 4) {
      setAuthError('A palavra-passe secreta deve ter pelo menos 4 caracteres.');
      passwordInputRef.current?.focus();
      return;
    }
    setAuthLoading(true);
    try {
      const endpoint = needsSetup ? '/api/admin/claim' : '/api/admin/login';
      const body = needsSetup
        ? {
            password: normalizedPass,
            secretAnswer,
            whatsappNumber: setupWhatsapp,
            multicaixaNumber: setupMulticaixa,
            iban: setupIban,
          }
        : { password: normalizedPass, secretAnswer };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Acesso negado.');
        if (data.lockedUntil) setLockedUntil(data.lockedUntil);
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        return;
      }
      setAdminToken(data.token);
      setLockedUntil(0);
      setAttemptsRemaining(3);
      setPassword('');
      setSecretAnswer('');
      await restoreOwnerVaultToServer(data.token);
      await fetchDashboard(data.token);
    } catch {
      setAuthError('Erro de ligação ao servidor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCancelEmailStep = async () => {
    setVerifiedEmailIdToken(null);
    setVerifiedEmailAddress(null);
    setVerifiedEmailDriveToken(null);
    setEmailStepPassword('');
    setAuthError('');
    await signOutGoogle();
  };

  const handleVerifyOwnerEmailStep1 = async () => {
    setAuthError('');
    setEmailVerifyLoading(true);
    try {
      const { user: gUser, idToken, accessToken } = await signInWithGoogleForDrive('pedroekson@gmail.com');
      const res = await apiFetch('/api/admin/google-verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        await signOutGoogle();
        setAuthError(data.error || 'Acesso negado pela verificação Google.');
        if (data.lockedUntil) setLockedUntil(data.lockedUntil);
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        return;
      }

      setVerifiedEmailIdToken(idToken);
      setVerifiedEmailAddress(data.email || gUser.email || 'pedroekson@gmail.com');
      setVerifiedEmailDriveToken(accessToken || null);
      setEmailStepPassword('');
      setAuthError('');
      window.setTimeout(() => emailPasswordInputRef.current?.focus(), 60);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Verificação do e-mail cancelada.');
      } else {
        setAuthError(msg || 'Falha ao confirmar o e-mail do dono com Google.');
      }
    } finally {
      setEmailVerifyLoading(false);
    }
  };

  const handleCompleteEmailStep2Login = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuthError('');
    if (!verifiedEmailIdToken) {
      setAuthError('Confirma primeiro o e-mail oficial do dono (pedroekson@gmail.com).');
      return;
    }
    const normalizedPass = normalizeOwnerPassword(emailStepPassword);
    if (normalizedPass.length < 4) {
      setAuthError('Digita a palavra-passe do e-mail vinculado à loja (mínimo 4 caracteres).');
      emailPasswordInputRef.current?.focus();
      return;
    }

    setGoogleLoginLoading(true);
    try {
      const res = await apiFetch('/api/admin/google-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: verifiedEmailIdToken, password: normalizedPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        const errMsg = String(data.error || 'Palavra-passe incorreta.');
        setAuthError(errMsg);
        if (data.lockedUntil) setLockedUntil(data.lockedUntil);
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        if (errMsg.includes('Token Google') || errMsg.includes('expirada')) {
          await signOutGoogle();
          setVerifiedEmailIdToken(null);
          setVerifiedEmailAddress(null);
          setVerifiedEmailDriveToken(null);
          setEmailStepPassword('');
        }
        return;
      }

      const confirmedEmail = verifiedEmailAddress || 'pedroekson@gmail.com';
      const driveTok = verifiedEmailDriveToken;
      setPassword('');
      setConfirmNewPassword('');
      setEmailStepPassword('');
      setVerifiedEmailIdToken(null);
      setVerifiedEmailAddress(null);
      setVerifiedEmailDriveToken(null);
      setSecretAnswer('');
      setResetCode('');
      setResetIdToken(null);
      setResetInfoMessage('');
      setResetMode(false);
      setResetStep('request');
      setLockedUntil(0);
      setAttemptsRemaining(3);
      setAdminToken(data.token);
      setGoogleOwnerEmail(confirmedEmail);
      setDriveAccessToken(driveTok);

      await restoreOwnerVaultToServer(data.token);

      if (driveTok) {
        try {
          const cloud = await readDriveBackupFile<Record<string, unknown>>(
            driveTok,
            DRIVE_BACKUP_FILENAME
          );
          if (cloud?.data) {
            const syncRes = await apiFetch('/api/admin/sync-restore', {
              method: 'POST',
              token: data.token,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                products: cloud.data.products,
                orders: cloud.data.orders,
                banned: cloud.data.banned,
                coupons: cloud.data.coupons,
                couponDiscountPercent: cloud.data.couponDiscountPercent,
                raffleConfig: cloud.data.raffleConfig,
                reviews: cloud.data.reviews,
                ownerConfig: cloud.data.ownerConfig,
                ownerMessages: cloud.data.ownerMessages,
                securityAlerts: cloud.data.securityAlerts,
                users: cloud.data.users,
                messages: cloud.data.messages,
                bannerConfig: cloud.data.bannerConfig,
                storeBanner: cloud.data.storeBanner,
                currencyConfig: cloud.data.currencyConfig,
                appPublishingConfig: cloud.data.appPublishingConfig,
                forceOverwrite: false,
              }),
            });
            if (syncRes.ok) {
              onCatalogUpdated();
              setDriveStatus(
                `Google Drive ligado (${confirmedEmail}) — clientes, SMS e pedidos sincronizados da tua nuvem.`
              );
            }
          } else {
            setDriveStatus(
              `Google Drive ligado (${confirmedEmail}). Ativa o Auto-Sync ou clica em "Guardar na Nuvem Drive".`
            );
          }
        } catch {
          setDriveStatus(`Conta Google confirmada (${confirmedEmail}).`);
        }
      }

      const latestTs = await fetchDashboard(data.token);
      if (autoCloudSync && driveTok && latestTs) {
        await performDriveCloudSync(data.token, driveTok, true);
      }
    } catch {
      setAuthError('Erro de ligação ao servidor.');
    } finally {
      setGoogleLoginLoading(false);
    }
  };

  const sendResetCodeViaGmail = async () => {
    setAuthError('');
    setResetInfoMessage('');
    setGoogleLoginLoading(true);
    try {
      const { user: gUser, idToken, accessToken } = await signInWithGoogleForDrive('pedroekson@gmail.com');
      if (!accessToken) {
        setAuthError('Permissão para enviar email pelo Gmail em falta. Tenta novamente e aceita o envio de email.');
        return;
      }

      const res = await apiFetch('/api/admin/reset-password/request-code', {
        method: 'POST',
        token: accessToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          secretAnswer: '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await signOutGoogle();
        setAuthError(data.error || 'Não foi possível enviar o código de confirmação.');
        if (data.lockedUntil) setLockedUntil(data.lockedUntil);
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        return;
      }

      setLockedUntil(0);
      setAttemptsRemaining(3);
      setResetIdToken(idToken);
      setDriveAccessToken(accessToken);
      setGoogleOwnerEmail(gUser.email || 'pedroekson@gmail.com');
      setResetStep('verify');
      setResetCode('');
      setPassword('');
      setConfirmNewPassword('');
      setResetInfoMessage(
        `Código de 6 dígitos enviado para ${data.sentTo || 'pedroekson@gmail.com'}! Abre o teu Gmail e introduz o código abaixo (válido por ${data.expiresInMinutes || 10} minutos).`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Verificação Google cancelada.');
      } else {
        setAuthError(msg || 'Falha ao enviar código de confirmação pelo Gmail.');
      }
    } finally {
      setGoogleLoginLoading(false);
    }
  };

  const handleRequestResetCode = () => {
    void sendResetCodeViaGmail();
  };

  const handleConfirmResetWithCode = async () => {
    setAuthError('');
    const cleanCode = resetCode.replace(/\s+/g, '');
    const normalizedPass = normalizeOwnerPassword(password);
    const normalizedConfirm = normalizeOwnerPassword(confirmNewPassword);
    if (!/^\d{6}$/.test(cleanCode)) {
      setAuthError('Digita os 6 dígitos do código enviado para o teu Gmail.');
      return;
    }
    if (normalizedPass.length < 4) {
      setAuthError('Escreve uma Nova Senha Privada do Dono com pelo menos 4 caracteres.');
      passwordInputRef.current?.focus();
      return;
    }
    if (normalizedPass !== normalizedConfirm) {
      setAuthError('As duas senhas não coincidem. Confirma a nova senha.');
      return;
    }
    if (!resetIdToken) {
      setAuthError('Sessão de confirmação expirada. Usa "Entrar Direto com Google Oficial" abaixo ou pede um novo código.');
      setResetStep('request');
      return;
    }

    setAuthLoading(true);
    try {
      const res = await apiFetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken: resetIdToken,
          code: cleanCode,
          newPassword: normalizedPass,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Código incorreto ou expirado.');
        if (data.lockedUntil) setLockedUntil(data.lockedUntil);
        if (typeof data.attemptsRemaining === 'number') {
          setAttemptsRemaining(data.attemptsRemaining);
        }
        return;
      }

      setPassword('');
      setConfirmNewPassword('');
      setSecretAnswer('');
      setResetCode('');
      setResetIdToken(null);
      setResetInfoMessage('');
      setResetStep('request');
      setResetMode(false);
      try {
        window.sessionStorage.removeItem(ADMIN_RESET_SESSION_KEY);
      } catch {
        // ignore
      }
      setLockedUntil(0);
      setAttemptsRemaining(3);
      setAdminToken(data.token);
      setDriveStatus('Código confirmado! Nova Senha Privada do Dono guardada.');

      await restoreOwnerVaultToServer(data.token);
      const latestTs = await fetchDashboard(data.token);
      if (autoCloudSync && driveAccessToken && latestTs) {
        await performDriveCloudSync(data.token, driveAccessToken, true);
      }
    } catch {
      setAuthError('Erro de ligação ao servidor.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleChangeOwnerPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePassError('');
    setChangePassStatus('');
    const cleanNew = normalizeOwnerPassword(changePassNew);
    const cleanConfirm = normalizeOwnerPassword(changePassConfirm);
    if (cleanNew.length < 4 || cleanNew.length > 128) {
      setChangePassError('A nova palavra-passe deve ter entre 4 e 128 caracteres.');
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setChangePassError('As duas palavras-passe não coincidem. Escreve exatamente igual nos dois campos.');
      return;
    }

    setChangePassSaving(true);
    try {
      const res = await apiFetch('/api/admin/change-password', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword: cleanNew }),
      });
      const data = await res.json();
      if (!res.ok) {
        setChangePassError(data.error || 'Não foi possível alterar a palavra-passe.');
        return;
      }
      setChangePassNew('');
      setChangePassConfirm('');
      setLockedUntil(0);
      setAttemptsRemaining(3);
      setChangePassStatus(
        data.message || 'Palavra-passe do dono alterada e guardada definitivamente!'
      );
    } catch {
      setChangePassError('Erro de ligação ao servidor ao alterar a palavra-passe.');
    } finally {
      setChangePassSaving(false);
    }
  };

  const handleAdminLogout = async () => {
    stopBotVoice();
    speechRecRef.current?.stop();
    setVoiceCmdListening(false);
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => t.stop());
      activeStreamRef.current = null;
    }
    try {
      await apiFetch('/api/admin/logout', { method: 'POST', token: adminToken });
    } catch {
      // ignore
    }
    await signOutGoogle();
    setDriveAccessToken(null);
    setGoogleOwnerEmail(null);
    setAdminToken(null);
    setPassword('');
    setConfirmNewPassword('');
    setVerifiedEmailIdToken(null);
    setVerifiedEmailAddress(null);
    setVerifiedEmailDriveToken(null);
    setEmailStepPassword('');
    setSecretAnswer('');
    setResetMode(false);
    setResetStep('request');
    setResetCode('');
    setResetIdToken(null);
    setResetInfoMessage('');
    try {
      window.sessionStorage.removeItem(ADMIN_RESET_SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const handleExitToStore = async () => {
    await handleAdminLogout();
    onBackToStore();
  };

  const sendOwnerBot = async (overrideAtt?: typeof pendingAttachment, overrideText?: string) => {
    if (!adminToken || botSending) return;
    const txt = (overrideText ?? botInput).trim();
    const att = overrideAtt ?? pendingAttachment;
    if (!txt && !att) return;

    if (voiceEnabled) {
      unlockAudioPlayback();
    }

    setBotSending(true);
    setBotError('');
    setLastFailedBotRequest(null);
    setOwnerAudioHint('');
    setBotInput('');
    setPendingAttachment(null);
    try {
      const res = await apiFetch('/api/admin/bot', {
        method: 'POST',
        token: adminToken,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: txt,
          language: effectiveVoiceLang,
          permissions: ownerPermissions,
          wantAudio: voiceEnabled,
          voiceName,
          attachment: att || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBotError(data.error || 'Erro ao executar comando.');
        setLastFailedBotRequest({ text: txt, attachment: att || null });
        if (data.ownerMessage) {
          setOwnerMessages((prev) => [...prev, data.ownerMessage]);
        } else {
          if (!overrideText) setBotInput(txt);
          if (!overrideAtt && att) setPendingAttachment(att);
        }
        return;
      }
      setOwnerMessages((prev) => [...prev, data.ownerMessage, data.botMessage]);
      if (data.orders) setOrders(data.orders);
      if (data.banned) setBanned(data.banned);
      if (data.users) setUsers(data.users);
      if (data.customers) setCustomers(data.customers);
      if (data.coupons) setCoupons(data.coupons);
      if (Array.isArray(data.reviews)) setReviews(data.reviews);
      if (data.raffleConfig) {
        setRaffleConfig(data.raffleConfig);
        onCatalogUpdated();
      }
      if (data.adminTopBuyers) setAdminTopBuyers(data.adminTopBuyers);
      if (data.customerMessages) setCustomerMessages(data.customerMessages);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      if (data.bannerConfig) {
        setBannerConfig(data.bannerConfig);
        setBannerDraft(data.bannerConfig);
        onCatalogUpdated();
      }
      if (data.storeBanner) {
        setStoreBanner(data.storeBanner);
        setStoreBannerDraft(data.storeBanner);
        onCatalogUpdated();
      }
      if (data.products) {
        setProducts(data.products);
        const drafts: Record<string, number> = {};
        const oldDrafts: Record<string, number> = {};
        const discDrafts: Record<string, number> = {};
        const nameDrafts: Record<string, string> = {};
        data.products.forEach((p: ProductItem) => {
          drafts[p.id] = p.priceKz;
          oldDrafts[p.id] = p.achigamePriceKz;
          discDrafts[p.id] =
            p.achigamePriceKz > p.priceKz
              ? Math.round(((p.achigamePriceKz - p.priceKz) / p.achigamePriceKz) * 100)
              : 0;
          nameDrafts[p.id] = p.name;
        });
        setPriceDrafts(drafts);
        setOldPriceDrafts(oldDrafts);
        setDiscountDrafts(discDrafts);
        setRenameDrafts(nameDrafts);
        onCatalogUpdated();
      }
      if (voiceEnabled && data.botMessage?.text) {
        if (data.audioBase64) {
          stopBotVoice();
          const mySeq = ++playbackSeqRef.current;
          const playbackToken = getPlaybackToken();
          setSpeakingMsgId(data.botMessage.id);
          void playTtsAudioBase64({
            base64: data.audioBase64,
            mimeType: data.audioMimeType || 'audio/wav',
            language: effectiveVoiceLang,
            fallbackText: data.botMessage.text,
            label: data.botMessage.text.slice(0, 64),
            token: playbackToken,
            preferBackgroundMedia: ownerPermissions.allowBackgroundAudio,
            onEnded: () => {
              if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
            },
          });
        } else {
          void speakBotMessage(data.botMessage.id, data.botMessage.text, true);
        }
      }
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setBotError('Falha ao contactar o bot do dono.');
      setLastFailedBotRequest({ text: txt, attachment: att || null });
      if (!overrideText) setBotInput(txt);
      if (!overrideAtt && att) setPendingAttachment(att);
    } finally {
      setBotSending(false);
    }
  };

  const toggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }
    try {
      stopBotVoice();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      activeStreamRef.current = stream;
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (activeStreamRef.current === stream) activeStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setOwnerAudioHint('Áudio muito curto ou vazio. Grava pelo menos 1 segundo.');
          return;
        }
        const base64 = await fileToBase64(blob);
        await sendOwnerBot(
          {
            kind: 'audio',
            mimeType: blob.type || 'audio/webm',
            base64,
            name: `dono-${Date.now()}.webm`,
          },
          botInput
        );
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setBotError('Microfone indisponível. Podes enviar um ficheiro de áudio.');
    }
  };

  const handleOwnerVoiceCommand = async () => {
    if (!adminToken || botSending) return;
    if (voiceCmdListening) {
      speechRecRef.current?.stop();
      setVoiceCmdListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => OwnerSpeechRecognition;
      webkitSpeechRecognition?: new () => OwnerSpeechRecognition;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      await toggleRecording();
      return;
    }

    try {
      stopBotVoice();
      setOwnerAudioHint('');
      const rec = new SpeechRecCtor();
      rec.lang = resolveBcp47Locale(effectiveVoiceLang);
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        setVoiceCmdListening(false);
        if (transcript) {
          void sendOwnerBot(null, transcript);
        }
      };
      rec.onerror = (ev) => {
        setVoiceCmdListening(false);
        const errCode = ev?.error || '';
        if (errCode === 'aborted') return;
        if (errCode === 'no-speech') {
          setOwnerAudioHint('Não ouvi nada. Toca em Comando de Voz e fala perto do microfone.');
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'audio-capture') {
          setBotError('Permissão de microfone recusada ou indisponível.');
          return;
        }
        if (
          errCode === 'service-not-allowed' ||
          errCode === 'language-not-supported' ||
          errCode === 'network'
        ) {
          void toggleRecording();
        }
      };
      rec.onend = () => {
        setVoiceCmdListening(false);
      };
      speechRecRef.current = rec;
      setVoiceCmdListening(true);
      rec.start();
    } catch {
      setVoiceCmdListening(false);
      await toggleRecording();
    }
  };

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'image' | 'audio') => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (kind === 'image') {
      const compressed = await compressImageFile(f);
      setPendingAttachment({
        kind: 'image',
        mimeType: compressed.mimeType,
        base64: compressed.base64,
        name: f.name,
      });
    } else {
      const base64 = await fileToBase64(f);
      setPendingAttachment({
        kind: 'audio',
        mimeType: f.type || 'audio/mpeg',
        base64,
        name: f.name,
      });
    }
  };

  const handleOrderStatus = async (orderId: string, status: 'VENDIDA' | 'PENDENTE' | 'CANCELADA') => {
    if (!adminToken) return;
    const res = await apiFetch(`/api/admin/orders/${orderId}`, {
      method: 'PATCH',
      token: adminToken,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ status }),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.orders)) setOrders(data.orders);
      else setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      if (data.customers) setCustomers(data.customers);
      if (Array.isArray(data.adminTopBuyers)) setAdminTopBuyers(data.adminTopBuyers);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    }
  };

  const handleDeleteOrder = (order: OrderRecord) => {
    if (!adminToken) return;
    setConfirmDialog({
      title: `Remover Pedido ${order.id}`,
      message: `Queres remover permanentemente o pedido ${order.id} (${order.productName} · ${order.userName}) da lista de vendas?`,
      confirmLabel: 'Remover Pedido',
      onConfirm: async () => {
        const res = await apiFetch(`/api/admin/orders/${order.id}`, {
          method: 'DELETE',
          token: adminToken,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.orders)) setOrders(data.orders);
          if (data.customers) setCustomers(data.customers);
          if (Array.isArray(data.adminTopBuyers)) setAdminTopBuyers(data.adminTopBuyers);
          if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
          onCatalogUpdated();
          if (autoCloudSync && driveAccessToken) {
            performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
          }
        }
      },
    });
  };

  const handleRemoveCustomer = (customer: AdminCustomerOverview) => {
    if (!adminToken) return;
    setConfirmDialog({
      title: `Remover Cliente ${customer.name}`,
      message: `Queres remover "${customer.name}" (${customer.email}) da lista de clientes? O histórico completo das vendas já registadas continua guardado na aba Vendas.`,
      confirmLabel: 'Remover Cliente',
      onConfirm: async () => {
        const res = await apiFetch(`/api/admin/users/${customer.id}`, {
          method: 'DELETE',
          token: adminToken,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.users)) setUsers(data.users);
          if (Array.isArray(data.customers)) setCustomers(data.customers);
          if (data.customerMessages) setCustomerMessages(data.customerMessages);
          if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
          if (smsViewerCustomer?.id === customer.id) setSmsViewerCustomer(null);
          if (autoCloudSync && driveAccessToken) {
            performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
          }
        }
      },
    });
  };

  const handleRevokeCoupon = (cp: CouponRecord) => {
    if (!adminToken) return;
    setConfirmDialog({
      title: `Remover Cupom ${cp.code}`,
      message: `Queres remover o cupom ${cp.code} de ${cp.userName}?`,
      confirmLabel: 'Remover Cupom',
      onConfirm: async () => {
        const res = await apiFetch(`/api/admin/coupons/${cp.id}`, {
          method: 'DELETE',
          token: adminToken,
        });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.coupons)) setCoupons(data.coupons);
          if (Array.isArray(data.customers)) setCustomers(data.customers);
          if (Array.isArray(data.users)) setUsers(data.users);
          if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
          if (autoCloudSync && driveAccessToken) {
            performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
          }
        }
      },
    });
  };

  const handleConfirmOrderPoints = async (order: OrderRecord, customPoints?: number) => {
    if (!adminToken || confirmingOrderPtsId) return;
    const pts =
      customPoints ??
      orderPointsDrafts[order.id] ??
      calculateSuggestedOrderPoints(order.originalPriceKz ?? order.priceKz);
    setConfirmingOrderPtsId(order.id);
    setLoyaltyFeedback(null);
    try {
      const res = await apiFetch(`/api/admin/orders/${order.id}/confirm-points`, {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ points: pts }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoyaltyFeedback({ ok: false, text: data.error || 'Erro ao confirmar pontos do pedido.' });
        return;
      }
      if (Array.isArray(data.orders)) setOrders(data.orders);
      if (Array.isArray(data.coupons)) setCoupons(data.coupons);
      if (Array.isArray(data.customers)) setCustomers(data.customers);
      if (Array.isArray(data.users)) setUsers(data.users);
      if (data.customerMessages) setCustomerMessages(data.customerMessages);
      if (Array.isArray(data.adminTopBuyers)) setAdminTopBuyers(data.adminTopBuyers);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();

      const issued = Array.isArray(data.issuedCoupons) ? (data.issuedCoupons as CouponRecord[]) : [];
      if (issued.length > 0) {
        setLoyaltyFeedback({
          ok: true,
          text: `+${data.pointsAwarded} pts confirmados para ${order.userName}! Cupom único ${issued
            .map((c) => c.code)
            .join(', ')} enviado automaticamente no SHIGA BOT do cliente.`,
        });
      } else {
        setLoyaltyFeedback({
          ok: true,
          text: `+${data.pointsAwarded} pts confirmados no pedido ${order.id}! Saldo atual de ${order.userName}: ${data.newPoints}/${LOYALTY_POINTS_TARGET} pts.`,
        });
      }
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setLoyaltyFeedback({ ok: false, text: 'Erro de ligação ao confirmar pontos.' });
    } finally {
      setConfirmingOrderPtsId(null);
    }
  };

  const handleGiveCustomerPoints = async (customer: AdminCustomerOverview, points: number) => {
    if (!adminToken || confirmingCustomerPtsId) return;
    setConfirmingCustomerPtsId(customer.id);
    setLoyaltyFeedback(null);
    try {
      const res = await apiFetch(`/api/admin/users/${customer.id}/points`, {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          points,
          reason: 'Confirmação direta pelo Cantinho do Dono',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoyaltyFeedback({ ok: false, text: data.error || 'Erro ao atribuir pontos.' });
        return;
      }
      if (Array.isArray(data.coupons)) setCoupons(data.coupons);
      if (Array.isArray(data.customers)) setCustomers(data.customers);
      if (Array.isArray(data.users)) setUsers(data.users);
      if (data.customerMessages) setCustomerMessages(data.customerMessages);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;

      const issued = Array.isArray(data.issuedCoupons) ? (data.issuedCoupons as CouponRecord[]) : [];
      if (issued.length > 0) {
        setLoyaltyFeedback({
          ok: true,
          text: `+${data.pointsAwarded} pts atribuídos a ${customer.name}! Cupom único ${issued
            .map((c) => c.code)
            .join(', ')} enviado automaticamente no chat do cliente.`,
        });
      } else {
        setLoyaltyFeedback({
          ok: true,
          text: `+${data.pointsAwarded} pts confirmados para ${customer.name} (${data.newPoints}/${LOYALTY_POINTS_TARGET} pts).`,
        });
      }
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setLoyaltyFeedback({ ok: false, text: 'Erro de ligação ao atribuir pontos.' });
    } finally {
      setConfirmingCustomerPtsId(null);
    }
  };

  const handleSaveLoyaltyConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingLoyaltyCfg) return;
    setSavingLoyaltyCfg(true);
    setLoyaltyFeedback(null);
    try {
      const res = await apiFetch('/api/admin/loyalty-config', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          couponDiscountPercent: raffleForm.couponDiscountPercent,
          raffleConfig: {
            enabled: raffleForm.enabled,
            year: raffleForm.year,
            prizeTitle: raffleForm.prizeTitle,
            prizeDescription: raffleForm.prizeDescription,
            topBuyersLimit: raffleForm.topBuyersLimit,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoyaltyFeedback({ ok: false, text: data.error || 'Erro ao guardar regras.' });
        return;
      }
      if (typeof data.couponDiscountPercent === 'number') {
        setCouponDiscountPercent(data.couponDiscountPercent);
      }
      if (data.raffleConfig) setRaffleConfig(data.raffleConfig);
      if (Array.isArray(data.adminTopBuyers)) setAdminTopBuyers(data.adminTopBuyers);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();
      setLoyaltyFeedback({
        ok: true,
        text: 'Configurações de cupons e sorteio de fim de ano guardadas!',
      });
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setLoyaltyFeedback({ ok: false, text: 'Erro de ligação ao guardar configurações.' });
    } finally {
      setSavingLoyaltyCfg(false);
    }
  };

  const handleDrawRaffle = () => {
    if (!adminToken || drawingRaffle) return;
    setConfirmDialog({
      title: `Sortear Ganhador de Fim de Ano (${raffleConfig?.year || raffleForm.year})`,
      message: `Confirmas sortear agora o ganhador oficial entre os Top ${raffleConfig?.topBuyersLimit || raffleForm.topBuyersLimit} compradores da loja? O vencedor será notificado automaticamente no SHIGA BOT e publicado na loja.`,
      confirmLabel: 'Confirmar e Sortear Agora',
      onConfirm: async () => {
        setDrawingRaffle(true);
        setLoyaltyFeedback(null);
        try {
          const res = await apiFetch('/api/admin/raffle/draw', {
            method: 'POST',
            token: adminToken,
          });
          const data = await res.json();
          if (!res.ok) {
            setLoyaltyFeedback({ ok: false, text: data.error || 'Erro ao realizar sorteio.' });
            return;
          }
          if (data.raffleConfig) setRaffleConfig(data.raffleConfig);
          if (Array.isArray(data.adminTopBuyers)) setAdminTopBuyers(data.adminTopBuyers);
          if (data.customerMessages) setCustomerMessages(data.customerMessages);
          if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
          onCatalogUpdated();
          setLoyaltyFeedback({
            ok: true,
            text: `Parabéns! Ganhador oficial sorteado: ${data.winner.userName} (${data.winner.soldOrdersCount} compras) — prémio "${data.winner.prizeTitle}". Notificado no SHIGA BOT!`,
          });
          if (autoCloudSync && driveAccessToken) {
            performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
          }
        } catch {
          setLoyaltyFeedback({ ok: false, text: 'Erro de ligação ao executar sorteio.' });
        } finally {
          setDrawingRaffle(false);
        }
      },
    });
  };

  const handleDeleteReview = async (reviewId: string) => {
    if (!adminToken || deletingReviewId) return;
    setDeletingReviewId(reviewId);
    try {
      const res = await apiFetch(`/api/admin/reviews/${reviewId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.reviews)) setReviews(data.reviews);
        if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
        onCatalogUpdated();
        if (autoCloudSync && driveAccessToken) {
          performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
        }
      }
    } finally {
      setDeletingReviewId(null);
    }
  };

  const handleModerateReviewsWithBot = async () => {
    if (!adminToken || moderatingReviews) return;
    setModeratingReviews(true);
    setReviewModerationNotice('');
    try {
      const res = await apiFetch('/api/admin/reviews/moderate', {
        method: 'POST',
        token: adminToken,
      });
      const data = await res.json();
      if (!res.ok) {
        setReviewModerationNotice(data.error || 'Falha ao executar moderação do SHIGA BOT.');
        return;
      }
      if (Array.isArray(data.reviews)) setReviews(data.reviews);
      if (Array.isArray(data.ownerMessages)) setOwnerMessages(data.ownerMessages);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();
      const removed = Number(data.removedCount || 0);
      setReviewModerationNotice(
        removed > 0
          ? `SHIGA BOT removeu ${removed} comentário(s) ofensivo(s) da nuvem.`
          : 'Nenhum comentário ofensivo encontrado. Tudo limpo!'
      );
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setReviewModerationNotice('Erro de ligação ao moderar avaliações.');
    } finally {
      setModeratingReviews(false);
    }
  };

  const handleUpdateCustomerTrust = async (
    userId: string,
    payload: { trustTag?: CustomerTrustTag; ownerNote?: string }
  ) => {
    if (!adminToken) return;
    setSavingCustomerId(userId);
    try {
      const res = await apiFetch(`/api/admin/users/${userId}/trust`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.users) setUsers(data.users);
        if (data.customers) setCustomers(data.customers);
        if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
        if (autoCloudSync && driveAccessToken) {
          performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
        }
      }
    } finally {
      setSavingCustomerId(null);
    }
  };

  const handleBanCustomerDirect = async (c: AdminCustomerOverview) => {
    if (!adminToken) return;
    setSavingCustomerId(c.id);
    try {
      if (c.isBanned) {
        const entry = banned.find(
          (b) =>
            b.identifier === c.id ||
            (b.email && b.email.toLowerCase() === c.email.toLowerCase()) ||
            b.identifier.toLowerCase() === c.email.toLowerCase() ||
            (c.defaultUid && (b.uid === c.defaultUid || b.identifier === c.defaultUid))
        );
        if (entry) {
          await handleUnban(entry.id);
        }
      } else {
        const res = await apiFetch('/api/admin/ban', {
          method: 'POST',
          token: adminToken,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: c.email,
            email: c.email,
            uid: c.defaultUid || undefined,
            reason: c.ownerNote || 'Marcado como burlador pelo dono',
          }),
        });
        if (res.ok) {
          const data = await res.json();
          setBanned(data.banned);
          if (data.customers) setCustomers(data.customers);
          if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
          if (autoCloudSync && driveAccessToken) {
            performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
          }
        }
      }
    } finally {
      setSavingCustomerId(null);
    }
  };

  const handleBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !banIdentifier.trim()) return;
    const res = await apiFetch('/api/admin/ban', {
      method: 'POST',
      token: adminToken,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ identifier: banIdentifier.trim(), reason: banReason.trim() || 'Banido pelo dono' }),
    });
    if (res.ok) {
      const data = await res.json();
      setBanned(data.banned);
      if (data.customers) setCustomers(data.customers);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      setBanIdentifier('');
      setBanReason('');
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    }
  };

  const handleUnban = async (banId: string) => {
    if (!adminToken) return;
    const res = await apiFetch(`/api/admin/ban/${banId}`, {
      method: 'DELETE',
      token: adminToken,
    });
    if (res.ok) {
      const data = await res.json();
      setBanned(data.banned);
      if (data.customers) setCustomers(data.customers);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    }
  };

  const handleSaveBanEdit = async (banId: string) => {
    if (!adminToken || !editBanIdentifier.trim()) return;
    const res = await apiFetch(`/api/admin/ban/${banId}`, {
      method: 'PATCH',
      token: adminToken,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: editBanIdentifier.trim(),
        reason: editBanReason.trim() || 'Banido pelo dono',
      }),
    });
    if (res.ok) {
      const data = await res.json();
      setBanned(data.banned);
      if (data.customers) setCustomers(data.customers);
      setEditingBanId(null);
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    }
  };

  const stopBotVoice = () => {
    playbackSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    stopAllTtsPlayback();
    setSpeakingMsgId(null);
  };

  const handleReactBotMessage = async (
    messageId: string,
    targetReaction: 'like' | 'dislike'
  ) => {
    if (!adminToken) return;
    const current = ownerMessages.find((m) => m.id === messageId)?.reaction || null;
    const nextReaction: 'like' | 'dislike' | null =
      current === targetReaction ? null : targetReaction;
    setOwnerMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, reaction: nextReaction } : m))
    );
    try {
      const res = await apiFetch('/api/admin/bot/react', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, reaction: nextReaction }),
      });
      if (!res.ok) {
        setOwnerMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reaction: current } : m))
        );
      }
    } catch {
      setOwnerMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reaction: current } : m))
      );
    }
  };

  const handleCopyBotMessage = async (messageId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedBotMsgId(messageId);
      window.setTimeout(() => {
        setCopiedBotMsgId((prev) => (prev === messageId ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const speakBotMessage = async (msgId: string, text: string, forcePlay = false) => {
    const clean = text.replace(/[*_`#]/g, '').trim();
    if (!clean) return;
    if (!forcePlay && speakingMsgId === msgId) {
      stopBotVoice();
      return;
    }
    stopBotVoice();
    unlockAudioPlayback();
    const mySeq = ++playbackSeqRef.current;
    const playbackToken = getPlaybackToken();
    setSpeakingMsgId(msgId);
    setOwnerAudioHint('');

    if (adminToken) {
      const streamedOk = await playStreamingTtsPcm({
        url: '/api/admin/tts/stream',
        token: adminToken,
        body: {
          text: clean,
          voiceName,
          language: effectiveVoiceLang,
        },
        language: effectiveVoiceLang,
        fallbackText: clean,
        label: clean.slice(0, 64),
        playbackToken,
        preferBackgroundMedia: ownerPermissions.allowBackgroundAudio,
        onEnded: () => {
          if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
        },
      });
      if (streamedOk || playbackSeqRef.current !== mySeq) return;
    }

    if (playbackSeqRef.current !== mySeq) return;
    const ok = speakWithBrowserSynthesis(
      clean,
      effectiveVoiceLang,
      () => {
        if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
      },
      playbackToken
    );
    if (!ok && playbackSeqRef.current === mySeq) {
      setSpeakingMsgId(null);
      setOwnerAudioHint('Não foi possível reproduzir o áudio neste navegador. Verifica o som do telemóvel.');
    }
  };

  const handleAnalyzeStore = async (mode: 'general' | 'rivals' = 'general') => {
    if (!adminToken || adviceLoading) return;
    setAdviceLoading(true);
    setAdviceError('');
    try {
      const res = await apiFetch('/api/admin/bot/analyze', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          language: effectiveVoiceLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAdviceError(data.error || 'Erro ao analisar a loja.');
        return;
      }
      setAdviceData(data);
    } catch {
      setAdviceError('Falha ao contactar a SHIGA IA.');
    } finally {
      setAdviceLoading(false);
    }
  };

  const applyCatalogUpdate = (updatedProducts: ProductItem[], storeTs?: number) => {
    setProducts(updatedProducts);
    const drafts: Record<string, number> = {};
    const oldDrafts: Record<string, number> = {};
    const discDrafts: Record<string, number> = {};
    const nameDrafts: Record<string, string> = {};
    updatedProducts.forEach((p) => {
      drafts[p.id] = p.priceKz;
      oldDrafts[p.id] = p.achigamePriceKz;
      discDrafts[p.id] =
        p.achigamePriceKz > p.priceKz
          ? Math.round(((p.achigamePriceKz - p.priceKz) / p.achigamePriceKz) * 100)
          : 0;
      nameDrafts[p.id] = p.name;
    });
    setPriceDrafts(drafts);
    setOldPriceDrafts(oldDrafts);
    setDiscountDrafts(discDrafts);
    setRenameDrafts(nameDrafts);
    if (typeof storeTs === 'number') storeUpdatedAtRef.current = storeTs;
    onCatalogUpdated();
    if (autoCloudSync && driveAccessToken && adminToken) {
      performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
    }
  };

  const handleSaveProductPrices = async (
    productId: string,
    overrideNewPrice?: number,
    overrideOldPrice?: number
  ) => {
    if (!adminToken) return;
    const nextPrice = overrideNewPrice ?? priceDrafts[productId];
    const nextOldPrice = overrideOldPrice ?? oldPriceDrafts[productId];
    if (!nextPrice || nextPrice <= 0) return;
    setProductSaving(true);
    setProductStatus('');
    try {
      const res = await apiFetch(`/api/admin/products/${productId}`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          priceKz: Math.round(nextPrice),
          achigamePriceKz: nextOldPrice && nextOldPrice > 0 ? Math.round(nextOldPrice) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProductStatus(data.error || 'Erro ao guardar preço.');
        return;
      }
      if (Array.isArray(data.products)) {
        applyCatalogUpdate(data.products, data.storeUpdatedAt);
      }
      setProductStatus('Preços atualizados na loja!');
    } finally {
      setProductSaving(false);
    }
  };

  const handleApplyDiscountPercent = async (productId: string) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return;
    const pct = Math.max(0, Math.min(90, Number(discountDrafts[productId] ?? 0)));
    const baseOld = Math.max(
      product.priceKz,
      Number(oldPriceDrafts[productId] || product.achigamePriceKz || product.priceKz)
    );
    const computedNew = Math.max(100, Math.round((baseOld * (100 - pct)) / 100));
    setPriceDrafts((prev) => ({ ...prev, [productId]: computedNew }));
    setOldPriceDrafts((prev) => ({ ...prev, [productId]: baseOld }));
    await handleSaveProductPrices(productId, computedNew, baseOld);
  };

  const handleRenameProduct = async (productId: string) => {
    if (!adminToken) return;
    const nextName = (renameDrafts[productId] || '').trim();
    if (!nextName) return;
    setProductSaving(true);
    setProductStatus('');
    try {
      const res = await apiFetch(`/api/admin/products/${productId}`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nextName, shortLabel: nextName }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.products)) {
        applyCatalogUpdate(data.products, data.storeUpdatedAt);
        setRenamingProductId(null);
        setProductStatus(`Nome alterado para "${nextName}".`);
      }
    } finally {
      setProductSaving(false);
    }
  };

  const handleUpdateProductTab = async (productId: string, tab: 'COMPRAR' | 'EVENTO') => {
    if (!adminToken) return;
    setProductSaving(true);
    try {
      const res = await apiFetch(`/api/admin/products/${productId}`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tab }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.products)) {
        applyCatalogUpdate(data.products, data.storeUpdatedAt);
      }
    } finally {
      setProductSaving(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const cleanName = newProdName.trim();
    const numPrice = Math.round(Number(newProdPrice || 0));
    if (!cleanName || numPrice <= 0) {
      setProductStatus('Preenche o nome e um preço em Kz válido.');
      return;
    }
    setProductSaving(true);
    setProductStatus('');
    try {
      const res = await apiFetch('/api/admin/products', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanName,
          shortLabel: cleanName,
          priceKz: numPrice,
          achigamePriceKz: Number(newProdOldPrice || 0) || Math.round(numPrice * 1.18),
          tab: newProdTab,
          category: newProdCategory,
          bonusText: newProdBonus.trim() || undefined,
          description: newProdDesc.trim() || undefined,
          imageType: newProdImageType,
          imageBase64: newProdUpload?.base64,
          imageMimeType: newProdUpload?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProductStatus(data.error || 'Erro ao adicionar produto.');
        return;
      }
      if (Array.isArray(data.products)) {
        applyCatalogUpdate(data.products, data.storeUpdatedAt);
      }
      setNewProdName('');
      setNewProdPrice('');
      setNewProdOldPrice('');
      setNewProdBonus('');
      setNewProdDesc('');
      setNewProdUpload(null);
      setShowAddProduct(false);
      setProductStatus(`Produto "${cleanName}" adicionado à loja!`);
    } finally {
      setProductSaving(false);
    }
  };

  const handleSaveEditedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editingProduct) return;
    setProductSaving(true);
    setProductStatus('');
    try {
      const res = await apiFetch(`/api/admin/products/${editingProduct.id}`, {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editingProduct.name,
          shortLabel: editingProduct.shortLabel,
          description: editingProduct.description,
          category: editingProduct.category,
          tab: editingProduct.tab,
          priceKz: editingProduct.priceKz,
          achigamePriceKz: editingProduct.achigamePriceKz,
          bonusText: editingProduct.bonusText || '',
          isBestSeller: Boolean(editingProduct.isBestSeller),
          imageType: editingProduct.imageType,
          imageBase64: editProdUpload?.base64,
          imageMimeType: editProdUpload?.mimeType,
          clearCustomImage: editClearCustomImage,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProductStatus(data.error || 'Erro ao guardar alterações.');
        return;
      }
      if (Array.isArray(data.products)) {
        applyCatalogUpdate(data.products, data.storeUpdatedAt);
      }
      setEditingProduct(null);
      setEditProdUpload(null);
      setEditClearCustomImage(false);
      setProductStatus('Produto atualizado com sucesso!');
    } finally {
      setProductSaving(false);
    }
  };

  const handleDeleteProduct = (p: ProductItem) => {
    if (!adminToken) return;
    setConfirmDialog({
      title: 'Apagar Produto da Loja',
      message: `Tens a certeza que queres remover "${p.name}" do catálogo da SHIGARAK SHOP?`,
      confirmLabel: 'Confirmar e Apagar',
      onConfirm: async () => {
        setProductSaving(true);
        try {
          const res = await apiFetch(`/api/admin/products/${p.id}`, {
            method: 'DELETE',
            token: adminToken,
          });
          const data = await res.json();
          if (!res.ok) {
            setProductStatus(data.error || 'Não foi possível remover o produto.');
            return;
          }
          if (Array.isArray(data.products)) {
            applyCatalogUpdate(data.products, data.storeUpdatedAt);
            setProductStatus(`"${p.name}" removido da loja.`);
          }
        } finally {
          setProductSaving(false);
        }
      },
    });
  };

  const handleProductImagePick = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: 'new' | 'edit'
  ) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const compressed = await compressImageFile(f);
    const payload = {
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      previewUrl: `data:${compressed.mimeType};base64,${compressed.base64}`,
    };
    if (target === 'new') {
      setNewProdUpload(payload);
    } else {
      setEditProdUpload(payload);
      setEditClearCustomImage(false);
    }
  };

  const handleBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const compressed = await compressImageFile(f);
    setBannerUploadImage({
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      previewUrl: `data:${compressed.mimeType};base64,${compressed.base64}`,
    });
    setBannerStatus('Imagem carregada da galeria! Clica em "Gerar Texto com IA" ou "Guardar Banner na Loja".');
  };

  const handleStoreBannerFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const compressed = await compressImageFile(f);
    setStoreBannerUploadImage({
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      previewUrl: `data:${compressed.mimeType};base64,${compressed.base64}`,
    });
    setStoreBannerStatus('Imagem carregada da galeria! Clica em "Gerar Texto com IA" ou "Guardar Banner da Loja".');
  };

  const handleGenerateBannerText = async () => {
    if (!adminToken || bannerAiLoading) return;
    setBannerAiLoading(true);
    setBannerStatus('');
    try {
      const res = await apiFetch('/api/admin/banner/generate-text', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'event',
          eventPrompt: bannerEventPrompt.trim() || bannerDraft.eventTag || bannerDraft.title,
          imageUrl: bannerDraft.imageUrl,
          imageBase64: bannerUploadImage?.base64,
          imageMimeType: bannerUploadImage?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerStatus(data.error || 'Erro ao gerar texto com IA.');
        return;
      }
      setBannerDraft((prev) => ({
        ...prev,
        enabled: true,
        badge: data.badge || prev.badge,
        title: data.title || prev.title,
        subtitle: data.subtitle || prev.subtitle,
        ctaText: data.ctaText || prev.ctaText,
        targetTab: data.targetTab === 'COMPRAR' ? 'COMPRAR' : 'EVENTO',
        eventTag: data.eventTag || prev.eventTag,
      }));
      setBannerStatus('Texto do evento gerado pela IA! Clica em "Guardar Banner de Evento".');
    } catch {
      setBannerStatus('Falha ao contactar a IA para gerar o texto.');
    } finally {
      setBannerAiLoading(false);
    }
  };

  const handleGenerateStoreBannerText = async () => {
    if (!adminToken || storeBannerAiLoading) return;
    setStoreBannerAiLoading(true);
    setStoreBannerStatus('');
    try {
      const res = await apiFetch('/api/admin/banner/generate-text', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target: 'store',
          eventPrompt: storeBannerPrompt.trim() || storeBannerDraft.eventTag || storeBannerDraft.title,
          imageUrl: storeBannerDraft.imageUrl,
          imageBase64: storeBannerUploadImage?.base64,
          imageMimeType: storeBannerUploadImage?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStoreBannerStatus(data.error || 'Erro ao gerar texto com IA.');
        return;
      }
      setStoreBannerDraft((prev) => ({
        ...prev,
        enabled: true,
        badge: data.badge || prev.badge,
        title: data.title || prev.title,
        subtitle: data.subtitle || prev.subtitle,
        ctaText: data.ctaText || prev.ctaText,
        targetTab: data.targetTab === 'EVENTO' ? 'EVENTO' : 'COMPRAR',
        eventTag: data.eventTag || prev.eventTag,
      }));
      setStoreBannerStatus('Texto do banner da loja gerado pela IA! Clica em "Guardar Banner da Loja".');
    } catch {
      setStoreBannerStatus('Falha ao contactar a IA para gerar o texto.');
    } finally {
      setStoreBannerAiLoading(false);
    }
  };

  const saveBannerPayload = async (
    nextDraft: StoreBannerConfig,
    upload?: { base64: string; mimeType: string } | null
  ) => {
    if (!adminToken) return;
    setBannerSaving(true);
    setBannerStatus('');
    try {
      const res = await apiFetch('/api/admin/banner', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextDraft.enabled,
          badge: nextDraft.badge,
          title: nextDraft.title,
          subtitle: nextDraft.subtitle,
          ctaText: nextDraft.ctaText,
          targetTab: nextDraft.targetTab,
          eventTag: nextDraft.eventTag,
          imageUrl: nextDraft.imageUrl,
          imageBase64: upload?.base64,
          imageMimeType: upload?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerStatus(data.error || 'Erro ao guardar o banner de evento.');
        return;
      }
      if (data.bannerConfig) {
        setBannerConfig(data.bannerConfig);
        setBannerDraft(data.bannerConfig);
        setBannerUploadImage(null);
      }
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();
      setBannerStatus('Banner de evento publicado no topo da SHIGARAK SHOP!');
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } finally {
      setBannerSaving(false);
    }
  };

  const saveStoreBannerPayload = async (
    nextDraft: StoreBannerConfig,
    upload?: { base64: string; mimeType: string } | null
  ) => {
    if (!adminToken) return;
    setStoreBannerSaving(true);
    setStoreBannerStatus('');
    try {
      const res = await apiFetch('/api/admin/store-banner', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: nextDraft.enabled,
          badge: nextDraft.badge,
          title: nextDraft.title,
          subtitle: nextDraft.subtitle,
          ctaText: nextDraft.ctaText,
          targetTab: nextDraft.targetTab,
          eventTag: nextDraft.eventTag,
          imageUrl: nextDraft.imageUrl,
          imageBase64: upload?.base64,
          imageMimeType: upload?.mimeType,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStoreBannerStatus(data.error || 'Erro ao guardar o banner principal da loja.');
        return;
      }
      if (data.storeBanner) {
        setStoreBanner(data.storeBanner);
        setStoreBannerDraft(data.storeBanner);
        setStoreBannerUploadImage(null);
      }
      if (typeof data.storeUpdatedAt === 'number') storeUpdatedAtRef.current = data.storeUpdatedAt;
      onCatalogUpdated();
      setStoreBannerStatus('Banner principal da loja atualizado na SHIGARAK SHOP!');
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } finally {
      setStoreBannerSaving(false);
    }
  };

  const handleApplyBannerPreset = async (preset: BannerCampaignPreset) => {
    const nextDraft: StoreBannerConfig = {
      enabled: true,
      badge: preset.badge,
      title: preset.title,
      subtitle: preset.subtitle,
      ctaText: preset.ctaText,
      targetTab: preset.targetTab,
      eventTag: preset.eventTag,
      imageUrl: preset.imageUrl,
      updatedAt: new Date().toISOString(),
    };
    if (preset.category === 'loja' || bannerStudioTarget === 'store') {
      setBannerStudioTarget('store');
      setStoreBannerDraft(nextDraft);
      setStoreBannerUploadImage(null);
      await saveStoreBannerPayload(nextDraft, null);
    } else {
      setBannerStudioTarget('event');
      setBannerDraft(nextDraft);
      setBannerUploadImage(null);
      await saveBannerPayload(nextDraft, null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const nextCurrency = sanitizeCurrencyConfig({
      usdRateKz: Number(usdRateDraft.replace(',', '.')),
      eurRateKz: Number(eurRateDraft.replace(',', '.')),
      brlRateKz: Number(brlRateDraft.replace(',', '.')),
      mznRateKz: Number(mznRateDraft.replace(',', '.')),
      internationalFeePercent: Number(intlFeeDraft.replace(',', '.')),
    });
    const res = await apiFetch('/api/admin/config', {
      method: 'PATCH',
      token: adminToken,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        whatsappNumber,
        multicaixaNumber,
        bankName,
        bankAccountNumber,
        iban,
        currencyConfig: nextCurrency,
      }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (data.currencyConfig) {
        const sanitized = sanitizeCurrencyConfig(data.currencyConfig);
        setCurrencyConfig(sanitized);
        setUsdRateDraft(String(sanitized.usdRateKz));
        setEurRateDraft(String(sanitized.eurRateKz));
        setBrlRateDraft(String(sanitized.brlRateKz));
        setMznRateDraft(String(sanitized.mznRateKz));
        setIntlFeeDraft(String(sanitized.internationalFeePercent));
        setUsdtPriceWarning(
          typeof data.usdtPriceWarning === 'string'
            ? data.usdtPriceWarning
            : isUsdtRateAlertActive(sanitized.usdRateKz)
              ? USDT_ALERT_MESSAGE
              : null
        );
      } else {
        setCurrencyConfig(nextCurrency);
        setUsdtPriceWarning(
          isUsdtRateAlertActive(nextCurrency.usdRateKz) ? USDT_ALERT_MESSAGE : null
        );
      }
      if (Array.isArray(data.ownerMessages)) {
        setOwnerMessages(data.ownerMessages);
      }
      setConfigSaved(true);
      onCatalogUpdated();
      setTimeout(() => setConfigSaved(false), 3000);
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    }
  };

  const handleSavePublishingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || savingPubConfig) return;
    setSavingPubConfig(true);
    setPubConfigStatus('');
    try {
      const res = await apiFetch('/api/admin/publishing-config', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          androidPackageId: androidPkgDraft.trim(),
          sha256Fingerprint: sha256Draft.trim(),
          iosBundleId: iosBundleDraft.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPubConfigStatus(data.error || 'Erro ao guardar configuração das lojas.');
        return;
      }
      if (data.appPublishingConfig) {
        setAppPublishingConfig(data.appPublishingConfig);
        setAndroidPkgDraft(data.appPublishingConfig.androidPackageId);
        setSha256Draft(data.appPublishingConfig.sha256Fingerprint || '');
        setIosBundleDraft(data.appPublishingConfig.iosBundleId);
      }
      setPubConfigStatus('Configuração de publicação e /.well-known/assetlinks.json atualizada!');
      if (autoCloudSync && driveAccessToken) {
        performDriveCloudSync(adminToken, driveAccessToken, true).catch(() => {});
      }
    } catch {
      setPubConfigStatus('Erro de ligação ao guardar configuração.');
    } finally {
      setSavingPubConfig(false);
    }
  };

  const handleDownloadTwaManifest = async () => {
    if (!adminToken || twaDownloading) return;
    setTwaDownloading(true);
    setPubConfigStatus('');
    try {
      const res = await apiFetch('/api/admin/twa-manifest', { token: adminToken });
      if (!res.ok) {
        setPubConfigStatus('Não foi possível gerar o twa-manifest.json.');
        return;
      }
      const text = await res.text();
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'twa-manifest.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      setPubConfigStatus('twa-manifest.json descarregado com sucesso!');
    } catch {
      setPubConfigStatus('Erro de ligação ao descarregar twa-manifest.json.');
    } finally {
      setTwaDownloading(false);
    }
  };

  const handleExportBackup = async () => {
    if (!adminToken) return;
    setBackupStatus('');
    try {
      const res = await apiFetch('/api/admin/export-backup', { token: adminToken });
      if (!res.ok) {
        setBackupStatus('Erro ao exportar backup.');
        return;
      }
      const data = await res.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `shigarak-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setBackupStatus('Backup .json exportado com sucesso!');
    } catch {
      setBackupStatus('Falha ao exportar backup.');
    }
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !adminToken) return;
    setBackupStatus('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch('/api/admin/sync-restore', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: parsed.products,
          orders: parsed.orders,
          banned: parsed.banned,
          coupons: parsed.coupons,
          couponDiscountPercent: parsed.couponDiscountPercent,
          raffleConfig: parsed.raffleConfig,
          reviews: parsed.reviews,
          ownerConfig: parsed.ownerConfig,
          ownerMessages: parsed.ownerMessages,
          securityAlerts: parsed.securityAlerts,
          users: parsed.users,
          messages: parsed.messages,
          bannerConfig: parsed.bannerConfig,
          storeBanner: parsed.storeBanner,
          currencyConfig: parsed.currencyConfig,
          appPublishingConfig: parsed.appPublishingConfig,
          forceOverwrite: true,
        }),
      });
      if (!res.ok) {
        setBackupStatus('Ficheiro de backup inválido.');
        return;
      }
      await fetchDashboard(adminToken);
      onCatalogUpdated();
      setBackupStatus('Inventário, banner, vendas, banidos e dados restaurados do backup!');
    } catch {
      setBackupStatus('Erro ao ler o ficheiro de backup.');
    }
  };

  const ensureDriveToken = async (): Promise<string | null> => {
    if (driveAccessToken) return driveAccessToken;
    const { user: gUser, accessToken } = await signInWithGoogleForDrive('pedroekson@gmail.com');
    setGoogleOwnerEmail(gUser.email || 'pedroekson@gmail.com');
    setDriveAccessToken(accessToken);
    return accessToken;
  };

  const handleLinkDriveOnly = async () => {
    setDriveStatus('');
    setDriveSyncing(true);
    try {
      const { user: gUser, accessToken } = await signInWithGoogleForDrive('pedroekson@gmail.com');
      setGoogleOwnerEmail(gUser.email || 'pedroekson@gmail.com');
      setDriveAccessToken(accessToken);
      if (accessToken) {
        const existing = await readDriveBackupFile<Record<string, unknown>>(
          accessToken,
          DRIVE_BACKUP_FILENAME
        );
        if (existing?.file) {
          setDriveStatus(
            `Google Drive ligado (${gUser.email}). Último backup na nuvem: ${new Date(
              existing.file.modifiedTime || Date.now()
            ).toLocaleString('pt-PT')}.`
          );
        } else {
          setDriveStatus(
            `Google Drive ligado (${gUser.email}). Clica em "Guardar na Nuvem Drive" para guardar os teus dados.`
          );
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setDriveStatus(
        msg.includes('popup-closed-by-user')
          ? 'Ligação ao Google Drive cancelada.'
          : msg || 'Não foi possível ligar ao Google Drive.'
      );
    } finally {
      setDriveSyncing(false);
    }
  };

  const requestToggleAutoCloudSync = async () => {
    if (!adminToken) return;
    if (autoCloudSync) {
      setAutoCloudSync(false);
      try {
        window.localStorage.removeItem('shigarak_auto_cloud_sync');
      } catch {
        // ignore
      }
      setDriveStatus('Auto-Sync automático desativado.');
      return;
    }

    setDriveStatus('');
    setDriveSyncing(true);
    try {
      const tok = await ensureDriveToken();
      if (!tok) {
        setDriveStatus('Precisas de autorizar a tua conta Google Drive primeiro.');
        setDriveSyncing(false);
        return;
      }
      setConfirmDialog({
        title: 'Ativar Auto-Sync Automático na Nuvem',
        message: `Confirmas ativar o envio automático para "${DRIVE_BACKUP_FILENAME}" na tua conta Google (${googleOwnerEmail || 'pedroekson@gmail.com'})? Sempre que um cliente criar conta, enviar SMS, fizer pedido, ou quando aprovares vendas/banires/alterares preços enquanto o painel estiver aberto, tudo será guardado automaticamente na tua nuvem.`,
        confirmLabel: 'Confirmar e Ativar Auto-Sync',
        onConfirm: async () => {
          setAutoCloudSync(true);
          try {
            window.localStorage.setItem('shigarak_auto_cloud_sync', '1');
          } catch {
            // ignore
          }
          await performDriveCloudSync(adminToken, tok, false);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setDriveStatus(msg || 'Ligação ao Google Drive cancelada.');
    } finally {
      setDriveSyncing(false);
    }
  };

  const requestSaveToDrive = async () => {
    if (!adminToken) return;
    setDriveStatus('');
    setDriveSyncing(true);
    try {
      const tok = await ensureDriveToken();
      if (!tok) {
        setDriveStatus('Precisas de autorizar o Google Drive primeiro.');
        setDriveSyncing(false);
        return;
      }
      setConfirmDialog({
        title: 'Guardar Backup no Google Drive',
        message: `Confirmas guardar e atualizar o ficheiro "${DRIVE_BACKUP_FILENAME}" na tua conta Google (${googleOwnerEmail || 'pedroekson@gmail.com'}) com ${products.length} produtos, ${orders.length} vendas, ${banned.length} banidos e ${customers.length} clientes (classificações Leal/Burlador e histórico de SMS)?`,
        confirmLabel: 'Confirmar e Guardar na Nuvem',
        onConfirm: async () => {
          await performDriveCloudSync(adminToken, tok, false);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setDriveStatus(msg || 'Ligação ao Google Drive cancelada.');
    } finally {
      setDriveSyncing(false);
    }
  };

  const requestRestoreFromDrive = async () => {
    if (!adminToken) return;
    setDriveStatus('');
    setDriveSyncing(true);
    try {
      const tok = await ensureDriveToken();
      if (!tok) {
        setDriveStatus('Precisas de autorizar o Google Drive primeiro.');
        setDriveSyncing(false);
        return;
      }
      const cloud = await readDriveBackupFile<Record<string, unknown>>(tok, DRIVE_BACKUP_FILENAME);
      if (!cloud?.data) {
        setDriveStatus(
          `Ainda não existe nenhum ficheiro "${DRIVE_BACKUP_FILENAME}" no Google Drive de ${googleOwnerEmail || 'pedroekson@gmail.com'}.`
        );
        setDriveSyncing(false);
        return;
      }
      const cOrders = Array.isArray(cloud.data.orders) ? cloud.data.orders.length : 0;
      const cUsers = Array.isArray(cloud.data.users) ? cloud.data.users.length : 0;
      const cBanned = Array.isArray(cloud.data.banned) ? cloud.data.banned.length : 0;
      setConfirmDialog({
        title: 'Restaurar Loja do Google Drive',
        message: `Encontrado backup de ${new Date(
          cloud.file.modifiedTime || Date.now()
        ).toLocaleString('pt-PT')} no Google Drive (${cOrders} vendas, ${cUsers} clientes e SMS, ${cBanned} banidos e preços). Queres restaurar e substituir os dados atuais da loja por esta cópia da nuvem?`,
        confirmLabel: 'Confirmar e Restaurar Tudo',
        onConfirm: async () => {
          setDriveSyncing(true);
          try {
            const syncRes = await apiFetch('/api/admin/sync-restore', {
              method: 'POST',
              token: adminToken,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                products: cloud.data.products,
                orders: cloud.data.orders,
                banned: cloud.data.banned,
                coupons: cloud.data.coupons,
                couponDiscountPercent: cloud.data.couponDiscountPercent,
                raffleConfig: cloud.data.raffleConfig,
                reviews: cloud.data.reviews,
                ownerConfig: cloud.data.ownerConfig,
                ownerMessages: cloud.data.ownerMessages,
                securityAlerts: cloud.data.securityAlerts,
                users: cloud.data.users,
                messages: cloud.data.messages,
                bannerConfig: cloud.data.bannerConfig,
                storeBanner: cloud.data.storeBanner,
                currencyConfig: cloud.data.currencyConfig,
                appPublishingConfig: cloud.data.appPublishingConfig,
                forceOverwrite: true,
              }),
            });
            if (!syncRes.ok) throw new Error('Falha ao restaurar dados.');
            await fetchDashboard(adminToken);
            onCatalogUpdated();
            setDriveStatus(
              `Loja restaurada com sucesso a partir do Google Drive (${cOrders} vendas e ${cUsers} clientes)!`
            );
          } catch (err) {
            setDriveStatus((err as Error).message || 'Erro ao restaurar do Google Drive.');
          } finally {
            setDriveSyncing(false);
          }
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'DRIVE_TOKEN_EXPIRED') {
        setDriveAccessToken(null);
        setDriveStatus('Sessão do Google Drive expirou. Clica novamente para autorizar.');
      } else {
        setDriveStatus(msg || 'Erro ao ler do Google Drive.');
      }
    } finally {
      setDriveSyncing(false);
    }
  };

  const buildAlertShareText = (alert: SecurityAlertRecord): string =>
    [
      `🚨 ALERTA SHIGARAK SHOP (${alert.severity})`,
      alert.title,
      alert.details,
      `IP: ${alert.ip}${alert.attemptedEmail ? ` | Conta: ${alert.attemptedEmail}` : ''}`,
      `Rota: ${alert.endpoint}`,
      `Data: ${new Date(alert.createdAt).toLocaleString('pt-PT')}`,
    ].join('\n');

  const handleRequestDeviceNotifications = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setSecurityStatus('Este navegador não suporta notificações nativas. Usa o botão WhatsApp ou SMS Offline.');
      return;
    }
    try {
      const permission = await window.Notification.requestPermission();
      setNotifPermission(permission);
      if (permission === 'granted') {
        setSecurityStatus('Notificações nativas ativadas neste dispositivo!');
      } else {
        setSecurityStatus('Notificações não autorizadas no navegador. Verifica as definições do browser.');
      }
    } catch {
      setSecurityStatus('Não foi possível pedir permissão de notificações.');
    }
  };

  const handleSaveSecurityConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSecuritySaving(true);
    setSecurityStatus('');
    try {
      const res = await apiFetch('/api/admin/security-config', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alertWhatsapp: alertWhatsappDraft,
          alertEmail: alertEmailDraft,
          callmebotApiKey: callmebotApiKeyDraft,
          ntfyTopic: ntfyTopicDraft,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityStatus(data.error || 'Erro ao guardar configurações de alertas.');
        return;
      }
      if (data.securityAlertConfig) {
        setSecurityAlertConfig(data.securityAlertConfig);
        setAlertWhatsappDraft(data.securityAlertConfig.alertWhatsapp || OWNER_DEFAULT_WHATSAPP);
        setAlertEmailDraft(data.securityAlertConfig.alertEmail || OWNER_DEFAULT_EMAIL);
        setNtfyTopicDraft(data.securityAlertConfig.ntfyTopic || '');
      }
      setCallmebotApiKeyDraft('');
      setSecurityStatus('Configurações de alertas de invasão guardadas com sucesso!');
    } catch {
      setSecurityStatus('Erro ao comunicar com o servidor.');
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleClearCallmebotKey = async () => {
    if (!adminToken) return;
    setSecuritySaving(true);
    setSecurityStatus('');
    try {
      const res = await apiFetch('/api/admin/security-config', {
        method: 'PATCH',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearCallmebotKey: true }),
      });
      const data = await res.json();
      if (res.ok && data.securityAlertConfig) {
        setSecurityAlertConfig(data.securityAlertConfig);
        setCallmebotApiKeyDraft('');
        setSecurityStatus('Chave CallMeBot removida.');
      }
    } catch {
      setSecurityStatus('Erro ao remover chave CallMeBot.');
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleMarkAlertsRead = async (alertId?: string) => {
    if (!adminToken) return;
    try {
      const res = await apiFetch('/api/admin/security-alerts/mark-read', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.securityAlerts)) {
        setSecurityAlerts(data.securityAlerts);
      }
    } catch {
      // ignore
    }
  };

  const handleTriggerTestAlert = async () => {
    if (!adminToken) return;
    setSecuritySaving(true);
    setSecurityStatus('');
    try {
      const res = await apiFetch('/api/admin/security-alerts/test', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityStatus(data.error || 'Erro ao disparar alerta de teste.');
        return;
      }
      if (Array.isArray(data.securityAlerts)) {
        setSecurityAlerts(data.securityAlerts);
        for (const a of data.securityAlerts as SecurityAlertRecord[]) {
          seenAlertIdsRef.current.add(a.id);
        }
      }
      if (data.alert) {
        playSecurityAlertChime();
        void fireDeviceNotification(data.alert);
      }
      const notes = [
        data.alert?.autoDispatch?.whatsappApiNote,
        data.alert?.autoDispatch?.ntfyNote,
        data.alert?.autoDispatch?.emailApiNote,
      ].filter(Boolean);
      setSecurityStatus(
        notes.length > 0
          ? `Teste registado! Canais automáticos: ${notes.join(' · ')}`
          : 'Alerta de teste criado no registo e dispositivo! Para envio 24h com o site fechado, configura CallMeBot ou ntfy ao lado.'
      );
    } catch {
      setSecurityStatus('Erro ao criar alerta de teste.');
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    if (!adminToken || revokingSessions) return;
    setRevokingSessions(true);
    setSecurityStatus('');
    try {
      const res = await apiFetch('/api/admin/sessions/revoke-others', {
        method: 'POST',
        token: adminToken,
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityStatus(data.error || 'Erro ao encerrar outras sessões.');
        return;
      }
      setSecurityStats((prev) =>
        prev
          ? {
              ...prev,
              activeAdminSessionsCount: Number(data.activeAdminSessionsCount ?? 1),
            }
          : prev
      );
      setSecurityStatus(
        data.revokedCount > 0
          ? `${data.revokedCount} outra(s) sessão(ões) do painel foram encerradas.`
          : 'Só a tua sessão atual está ativa no painel.'
      );
    } catch {
      setSecurityStatus('Erro ao encerrar outras sessões.');
    } finally {
      setRevokingSessions(false);
    }
  };

  const handleManualBlockIp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !manualBlockIpDraft.trim()) return;
    setSecuritySaving(true);
    setSecurityStatus('');
    try {
      const res = await apiFetch('/api/admin/security-ips', {
        method: 'POST',
        token: adminToken,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: manualBlockIpDraft.trim(),
          reason: manualBlockReasonDraft.trim() || 'Bloqueado manualmente pelo dono',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSecurityStatus(data.error || 'Não foi possível bloquear esse IP.');
        return;
      }
      if (Array.isArray(data.blockedIps)) setBlockedIps(data.blockedIps);
      setManualBlockIpDraft('');
      setManualBlockReasonDraft('');
      setSecurityStatus('Endereço IP bloqueado no firewall da loja.');
    } catch {
      setSecurityStatus('Erro ao comunicar com o firewall.');
    } finally {
      setSecuritySaving(false);
    }
  };

  const handleUnblockIp = async (ipId: string) => {
    if (!adminToken) return;
    setSecuritySaving(true);
    try {
      const res = await apiFetch(`/api/admin/security-ips/${ipId}`, {
        method: 'DELETE',
        token: adminToken,
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.blockedIps)) {
        setBlockedIps(data.blockedIps);
        setSecurityStatus('IP removido da lista de bloqueio.');
      }
    } finally {
      setSecuritySaving(false);
    }
  };

  const requestSendAlertViaGmail = async (alert: SecurityAlertRecord) => {
    if (!adminToken) return;
    setSecurityStatus('');
    try {
      const tok = await ensureDriveToken();
      if (!tok) {
        setSecurityStatus('Autoriza a tua conta Google/Gmail primeiro para enviar este alerta.');
        return;
      }
      const targetEmail = securityAlertConfig.alertEmail || OWNER_DEFAULT_EMAIL;
      setConfirmDialog({
        title: 'Enviar Alerta de Invasão por Gmail',
        message: `Confirmas enviar um email urgente com os dados desta tentativa ("${alert.title}", IP ${alert.ip}) para ${targetEmail} usando a tua conta Gmail?`,
        confirmLabel: 'Confirmar e Enviar Gmail',
        onConfirm: async () => {
          setSecuritySaving(true);
          try {
            const res = await apiFetch('/api/admin/security-alerts/send-gmail', {
              method: 'POST',
              token: adminToken,
              headers: {
                'Content-Type': 'application/json',
                'X-Gmail-Access-Token': tok,
              },
              body: JSON.stringify({ alertId: alert.id }),
            });
            const data = await res.json();
            if (res.status === 401) {
              setDriveAccessToken(null);
              setSecurityStatus(data.error || 'Sessão do Gmail expirou. Clica novamente para autorizar.');
              return;
            }
            if (!res.ok) {
              setSecurityStatus(data.error || 'Falha ao enviar alerta pelo Gmail.');
              return;
            }
            if (Array.isArray(data.securityAlerts)) {
              setSecurityAlerts(data.securityAlerts);
            }
            setSecurityStatus(`Alerta de invasão enviado por Gmail para ${data.sentTo || targetEmail}!`);
          } catch {
            setSecurityStatus('Erro de rede ao enviar alerta pelo Gmail.');
          } finally {
            setSecuritySaving(false);
          }
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      setSecurityStatus(msg || 'Autorização Google/Gmail cancelada.');
    }
  };

  const handleBanFromSecurityAlert = (alert: SecurityAlertRecord) => {
    if (!adminToken) return;
    const targetIdentifier = alert.attemptedEmail || alert.ip;
    if (!targetIdentifier) return;
    setConfirmDialog({
      title: 'Banir Invasor Detetado',
      message: `Queres adicionar "${targetIdentifier}" à lista permanente de banidos da SHIGARAK SHOP?`,
      confirmLabel: 'Confirmar e Banir',
      onConfirm: async () => {
        setSecuritySaving(true);
        try {
          const res = await apiFetch('/api/admin/ban', {
            method: 'POST',
            token: adminToken,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              identifier: targetIdentifier,
              email: alert.attemptedEmail,
              reason: `Invasão detetada (${alert.title})`,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            setSecurityStatus(data.error || 'Não foi possível banir o invasor.');
            return;
          }
          if (Array.isArray(data.banned)) setBanned(data.banned);
          if (Array.isArray(data.customers)) setCustomers(data.customers);
          await handleMarkAlertsRead(alert.id);
          setSecurityStatus(`"${targetIdentifier}" foi banido com sucesso.`);
        } catch {
          setSecurityStatus('Erro ao banir invasor.');
        } finally {
          setSecuritySaving(false);
        }
      },
    });
  };

  const confirmDialogModal = confirmDialog ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#24070C] border border-red-700/70 shadow-2xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-white">{confirmDialog.title}</h3>
          <button
            type="button"
            onClick={() => setConfirmDialog(null)}
            className="p-1 text-red-300 hover:text-white rounded-lg"
            aria-label="Cancelar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-red-100/90 leading-relaxed">{confirmDialog.message}</p>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => setConfirmDialog(null)}
            className="px-4 py-2 rounded-lg bg-red-950 hover:bg-red-900 text-xs font-medium text-red-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={async () => {
              const fn = confirmDialog.onConfirm;
              setConfirmDialog(null);
              await fn();
            }}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white cursor-pointer"
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // ============================================
  // LOCKED / LOGIN SCREEN (PASSWORD-FIRST CARD)
  // ============================================
  if (!adminToken) {
    const isLocked = lockedUntil > Date.now();
    return (
      <div className="min-h-screen bg-[#0D0305] text-red-50 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-[#1C060A] border border-red-900/60 shadow-2xl p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-red-400" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white leading-tight">Cantinho do Dono</h1>
                <p className="text-xs text-red-200/70">Área privada exclusiva do proprietário</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToStore}
              className="p-2 rounded-lg text-red-300 hover:text-white hover:bg-red-950/60 transition-colors cursor-pointer"
              aria-label="Voltar à loja"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {resetMode ? (
            <div className="space-y-4">
              {passwordManagedByEnv ? (
                <div className="p-4 rounded-xl bg-amber-950/60 border border-amber-700/70 text-xs text-amber-100 leading-relaxed space-y-2">
                  <div className="font-bold text-white">Senha gerida pelas variáveis do servidor</div>
                  <p>
                    A variável <strong>ADMIN_PASSWORD</strong> está ativa nas definições do servidor. Remove-a ou altera-a diretamente em <strong>Settings &gt; Secrets</strong>.
                  </p>
                </div>
              ) : (
                <>
                  {resetStep === 'request' ? (
                    <div className="space-y-3">
                      <div className="p-3 rounded-xl bg-amber-950/40 border border-amber-700/50 text-xs text-amber-100 leading-relaxed">
                        Para redefinir a palavra-passe, vamos confirmar o teu Gmail oficial (<strong>pedroekson@gmail.com</strong>) e enviar um <strong>código de 6 dígitos</strong>.
                      </div>

                      {authError && (
                        <div className="p-3 rounded-lg bg-red-950 border border-red-500 text-xs text-red-100 leading-relaxed">
                          {authError}
                        </div>
                      )}

                      <GoogleSignInButton
                        onClick={handleRequestResetCode}
                        loading={googleLoginLoading}
                        disabled={authLoading || emailVerifyLoading}
                        label="Enviar Código de 6 Dígitos no Gmail"
                      />
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1 border-t border-red-900/50">
                      {resetInfoMessage && (
                        <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-600/70 text-xs text-emerald-100 leading-relaxed">
                          {resetInfoMessage}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-red-200 mb-1.5">
                          Código de Confirmação (6 dígitos do Gmail)
                        </label>
                        <input
                          type="text"
                          name="shiga-gmail-code"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={8}
                          value={resetCode}
                          onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                          placeholder="123456"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#120305] border border-red-800/70 text-base text-white font-mono-tabular tracking-widest text-center focus:outline-none focus:border-red-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-red-200 mb-1.5">
                          Nova Palavra-passe Secreta (mín. 4 caracteres)
                        </label>
                        <div className="relative">
                          <input
                            ref={passwordInputRef}
                            type={showPassword ? 'text' : 'password'}
                            name="shiga-reset-new-pin"
                            minLength={4}
                            autoComplete="new-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            data-lpignore="true"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#120305] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-red-300/70 hover:text-white"
                            aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-red-200 mb-1.5">
                          Confirmar Nova Palavra-passe
                        </label>
                        <input
                          type={showPassword ? 'text' : 'password'}
                          name="shiga-reset-confirm-pin"
                          minLength={4}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          data-lpignore="true"
                          value={confirmNewPassword}
                          onChange={(e) => setConfirmNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#120305] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                        />
                      </div>

                      {authError && (
                        <div className="p-3 rounded-lg bg-red-950 border border-red-500 text-xs text-red-100 leading-relaxed">
                          {authError}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleConfirmResetWithCode}
                        disabled={authLoading || googleLoginLoading || emailVerifyLoading}
                        className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                        Confirmar Código e Guardar Nova Senha
                      </button>

                      <button
                        type="button"
                        disabled={googleLoginLoading}
                        onClick={handleRequestResetCode}
                        className="w-full text-xs text-amber-300 hover:text-amber-200 underline cursor-pointer"
                      >
                        Reenviar novo código para pedroekson@gmail.com
                      </button>
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setResetStep('request');
                  setResetCode('');
                  setResetIdToken(null);
                  setResetInfoMessage('');
                  setConfirmNewPassword('');
                  setAuthError('');
                }}
                className="w-full text-xs text-red-300 hover:text-white underline pt-1 cursor-pointer"
              >
                Voltar ao login normal
              </button>
            </div>
          ) : isLocked ? (
            <div className="p-5 rounded-xl bg-red-950/80 border border-red-600/60 text-center space-y-3">
              <Lock className="w-8 h-8 text-red-400 mx-auto" />
              <div className="text-sm font-bold text-red-100">
                Acesso bloqueado por 10 minutos
              </div>
              <p className="text-xs text-red-300">
                Foram detetados 3 erros seguidos. Aguarda o fim da contagem ou confirma o teu Gmail oficial para redefinir a senha.
              </p>
              <div className="text-2xl font-bold font-mono-tabular text-white pt-1">
                {countdownText}
              </div>
              {!needsSetup && !passwordManagedByEnv && (
                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setResetStep('request');
                      setResetCode('');
                      setResetInfoMessage('');
                      setConfirmNewPassword('');
                      setAuthError('');
                    }}
                    className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Redefinir senha definitivamente agora (via pedroekson@gmail.com)
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                {needsSetup && ownerVault?.hasSetupBefore ? (
                  <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-700/60 text-xs text-amber-100 leading-relaxed">
                    Cofre do dono encontrado neste dispositivo ({ownerVault.orders.length} pedidos, {ownerVault.banned.length} banidos e preços guardados). Confirma a tua palavra-passe para restaurar tudo.
                  </div>
                ) : needsSetup ? (
                  <div className="p-3.5 rounded-xl bg-red-950/60 border border-red-700/60 text-xs text-red-200 leading-relaxed">
                    Primeira entrada do dono: define a tua Palavra-passe Secreta (mín. 4 caracteres) para proteger o Cantinho do Dono.
                  </div>
                ) : null}

                <div>
                  <label className="block text-xs font-medium text-red-100/90 mb-2">
                    Palavra-passe Secreta
                  </label>
                  <div className="relative">
                    <input
                      ref={passwordInputRef}
                      type={showPassword ? 'text' : 'password'}
                      name="shiga-owner-pin"
                      required
                      minLength={4}
                      autoComplete="off"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      data-lpignore="true"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-4 pr-11 py-3 rounded-xl bg-[#120305] border border-red-800/70 text-sm text-white placeholder:text-red-300/40 focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-red-300/70 hover:text-white"
                      aria-label={showPassword ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {needsSetup && !ownerVault?.hasSetupBefore && (
                  <div className="pt-2 border-t border-red-900/60 space-y-2.5">
                    <div className="text-[11px] font-semibold text-red-300">
                      Dados do Dono (opcional agora, editável depois)
                    </div>
                    <input
                      type="text"
                      value={setupWhatsapp}
                      onChange={(e) => setSetupWhatsapp(e.target.value)}
                      placeholder="WhatsApp (ex: 2449XXXXXXXX)"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#120305] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      value={setupMulticaixa}
                      onChange={(e) => setSetupMulticaixa(e.target.value)}
                      placeholder="Multicaixa Express (ex: 9XXXXXXXX)"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#120305] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                    />
                    <input
                      type="text"
                      value={setupIban}
                      onChange={(e) => setSetupIban(e.target.value)}
                      placeholder="IBAN (só mostrado no checkout e WhatsApp)"
                      className="w-full px-3.5 py-2 rounded-xl bg-[#120305] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                )}

                {authError && (
                  <div className="p-3 rounded-xl bg-red-950 border border-red-500 text-xs text-red-100 leading-relaxed">
                    {authError}
                  </div>
                )}

                {!needsSetup && attemptsRemaining < 3 && (
                  <div className="text-xs text-amber-300/90 font-mono-tabular">
                    Tentativas restantes antes do bloqueio de 10 min: {attemptsRemaining}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={authLoading || googleLoginLoading || emailVerifyLoading}
                  className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {authLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {needsSetup && ownerVault?.hasSetupBefore
                    ? 'Entrar e Restaurar Cantinho do Dono'
                    : 'Entrar no Cantinho do Dono'}
                </button>
              </form>

              {!needsSetup && !passwordManagedByEnv && (
                <div className="space-y-3 pt-2 border-t border-red-900/50">
                  {!verifiedEmailIdToken ? (
                    <GoogleSignInButton
                      onClick={handleVerifyOwnerEmailStep1}
                      loading={emailVerifyLoading}
                      disabled={authLoading || googleLoginLoading}
                      label="Entrar com E-mail do Dono (pedroekson@gmail.com)"
                    />
                  ) : (
                    <form
                      onSubmit={handleCompleteEmailStep2Login}
                      className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-700/60 space-y-2.5"
                    >
                      <div className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>
                          E-mail confirmado ({verifiedEmailAddress || 'pedroekson@gmail.com'}) — Agora digita a palavra-passe do e-mail / loja
                        </span>
                      </div>
                      <div className="relative">
                        <input
                          ref={emailPasswordInputRef}
                          type={showPassword ? 'text' : 'password'}
                          name="shiga-email-step2-pin"
                          required
                          minLength={4}
                          autoComplete="off"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          data-lpignore="true"
                          value={emailStepPassword}
                          onChange={(e) => setEmailStepPassword(e.target.value)}
                          placeholder="Palavra-passe do e-mail vinculado à loja"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-[#120305] border border-emerald-700/70 text-sm text-white placeholder:text-red-200/40 focus:outline-none focus:border-emerald-400"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-red-300/70 hover:text-white"
                          aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      <button
                        type="submit"
                        disabled={googleLoginLoading || authLoading}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        {googleLoginLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        Confirmar Senha e Entrar
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelEmailStep}
                        className="w-full text-[11px] text-red-300 hover:text-white underline cursor-pointer"
                      >
                        Usar outro e-mail / cancelar
                      </button>
                    </form>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setResetStep('request');
                      setResetCode('');
                      setResetInfoMessage('');
                      setConfirmNewPassword('');
                      setAuthError('');
                    }}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-950/50 hover:bg-amber-900/60 border border-amber-700/60 text-xs font-semibold text-amber-200 transition-colors cursor-pointer"
                  >
                    Esqueci ou senha a falhar? Redefinir senha definitivamente
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
        {confirmDialogModal}
      </div>
    );
  }

  const pendingCount = orders.filter((o) => o.status === 'PENDENTE').length;
  const soldCount = orders.filter((o) => o.status === 'VENDIDA').length;
  const soldTotalKz = orders
    .filter((o) => o.status === 'VENDIDA')
    .reduce((acc, o) => acc + o.priceKz, 0);

  return (
    <div className="min-h-screen bg-[#160407] text-red-50 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-red-900/70 bg-[#22060B] px-4 sm:px-8 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-6">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-6 h-6 text-red-400 shrink-0" />
            <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap">
              MODO DONO · SHIGARAK SHOP
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveTab('seguranca');
                setChangePassStatus('');
                setChangePassError('');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="px-3 py-2 rounded-lg bg-amber-950/80 hover:bg-amber-900 border border-amber-700/60 text-xs font-semibold text-amber-200 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Alterar Senha
            </button>
            <button
              type="button"
              onClick={handleExitToStore}
              className="px-3.5 py-2 rounded-lg bg-red-950/80 hover:bg-red-900 text-xs font-medium text-red-100 transition-colors whitespace-nowrap"
            >
              Bloquear e Ver Loja
            </button>
            <button
              type="button"
              onClick={handleAdminLogout}
              className="px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair
            </button>
          </div>
        </div>
      </header>

      {/* KPI Strip */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-6 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#24070C] border border-red-900/60">
          <div className="text-xs text-red-300/80">Pedidos Pendentes</div>
          <div className="text-2xl font-bold text-amber-300 font-mono-tabular mt-1">
            {pendingCount}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#24070C] border border-red-900/60">
          <div className="text-xs text-red-300/80">Vendas Autorizadas (✅ V)</div>
          <div className="text-2xl font-bold text-emerald-400 font-mono-tabular mt-1">
            {soldCount}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#24070C] border border-red-900/60">
          <div className="text-xs text-red-300/80">Total Faturado (VENDIDA)</div>
          <div className="text-2xl font-bold text-white font-mono-tabular mt-1">
            {soldTotalKz.toLocaleString('pt-PT')} Kz
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#24070C] border border-red-900/60">
          <div className="text-xs text-red-300/80">Clientes (Leais / Banidos)</div>
          <div className="text-2xl font-bold text-white font-mono-tabular mt-1">
            {customers.filter((c) => c.computedStatus === 'LEAL').length}{' '}
            <span className="text-sm font-normal text-emerald-400">⭐</span>{' '}
            <span className="text-sm text-red-400">/ {banned.length} 🚫</span>
          </div>
        </div>
      </div>

      {/* Google Drive Cloud Sync Bar */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-4">
        <div className="rounded-xl bg-[#24070C] border border-red-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-red-950 border border-red-800/70 flex items-center justify-center shrink-0">
              <Cloud className="w-4 h-4 text-red-300" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate flex flex-wrap items-center gap-2">
                <span>
                  Nuvem Google Drive:{' '}
                  {driveAccessToken ? (
                    <span className="text-emerald-400">
                      Ligada ({googleOwnerEmail || 'pedroekson@gmail.com'})
                    </span>
                  ) : (
                    <span className="text-amber-300">Clica para ligar (pedroekson@gmail.com)</span>
                  )}
                </span>
                {autoCloudSync && driveAccessToken && (
                  <span className="px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-700/70 text-[10px] text-emerald-300 font-semibold">
                    AUTO-SYNC ATIVO {lastCloudSyncAt ? `· ${lastCloudSyncAt}` : ''}
                  </span>
                )}
              </div>
              {driveStatus && (
                <div className="text-[11px] text-red-200/80 truncate mt-0.5">{driveStatus}</div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={driveSyncing}
              onClick={requestToggleAutoCloudSync}
              className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer border ${
                autoCloudSync && driveAccessToken
                  ? 'bg-emerald-950/90 hover:bg-emerald-900 border-emerald-600 text-emerald-200'
                  : 'bg-amber-600 hover:bg-amber-500 border-amber-500 text-white'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${driveSyncing ? 'animate-spin' : ''}`} />
              {autoCloudSync && driveAccessToken
                ? 'Auto-Sync Ativo (Desativar)'
                : 'Ativar Auto-Sync Automático'}
            </button>

            {!driveAccessToken ? (
              <GoogleSignInButton
                onClick={handleLinkDriveOnly}
                loading={driveSyncing}
                label="Ligar Google Drive"
                className="!w-auto !h-9 !px-3.5 !text-xs !rounded-lg"
              />
            ) : (
              <>
                <button
                  type="button"
                  disabled={driveSyncing}
                  onClick={requestSaveToDrive}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {driveSyncing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="w-3.5 h-3.5" />
                  )}
                  Guardar Agora
                </button>
                <button
                  type="button"
                  disabled={driveSyncing}
                  onClick={requestRestoreFromDrive}
                  className="px-3.5 py-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-700/70 disabled:opacity-60 text-red-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <CloudDownload className="w-3.5 h-3.5" />
                  Restaurar do Drive
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Personalized Store Link Bar */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-3 space-y-3">
        {(() => {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          const storeShareUrl = buildPersonalizedStoreUrl(origin, STORE_BRAND_PATH);
          const sharedPublicUrl = buildSharedStoreUrl(origin, STORE_BRAND_PATH);
          const hasDistinctPublicUrl = Boolean(sharedPublicUrl && sharedPublicUrl !== storeShareUrl);
          const adminShareUrl = buildPersonalizedStoreUrl(origin, ADMIN_BRAND_PATH);
          const shareWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(
            `Entrem na SHIGARAK SHOP — A Loja Mais Barato De Angola (Recargas Free Fire): ${storeShareUrl}`
          )}`;
          const copyUrl = async (type: 'store' | 'admin' | 'public', value: string) => {
            const ok = await copyTextReliable(value);
            if (ok) {
              setCopiedLinkType(type);
              setManualCopyLink(null);
              window.setTimeout(() => setCopiedLinkType(null), 2500);
            } else {
              setManualCopyLink(value);
            }
          };
          return (
            <div className="rounded-xl bg-[#24070C] border border-red-800/60 px-4 py-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-lg bg-red-950 border border-red-800/70 flex items-center justify-center shrink-0">
                    <Link2 className="w-4 h-4 text-sky-300" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white">
                      Link Oficial Direto da Loja:
                    </div>
                    <a
                      href={storeShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-sky-300 hover:text-sky-200 underline font-mono-tabular truncate block"
                    >
                      {storeShareUrl}
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyUrl('store', storeShareUrl)}
                    className="px-3 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLinkType === 'store' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        Link Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Link da Loja
                      </>
                    )}
                  </button>
                  {hasDistinctPublicUrl && (
                    <button
                      type="button"
                      onClick={() => copyUrl('public', sharedPublicUrl)}
                      className="px-3 py-2 rounded-lg bg-indigo-900/80 hover:bg-indigo-800 border border-indigo-600/60 text-indigo-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedLinkType === 'public' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                          Partilha Copiada!
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar Link Público
                        </>
                      )}
                    </button>
                  )}
                  <a
                    href={shareWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Partilhar no WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => copyUrl('admin', adminShareUrl)}
                    className="px-3 py-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-red-100 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLinkType === 'admin' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-300" />
                        Admin Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Link Dono
                      </>
                    )}
                  </button>
                </div>
              </div>
              {manualCopyLink && (
                <input
                  type="text"
                  readOnly
                  value={manualCopyLink}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full px-3 py-1.5 rounded-lg bg-[#140406] border border-sky-700/70 text-xs font-mono-tabular text-sky-200 focus:outline-none"
                />
              )}
            </div>
          );
        })()}

        {(usdtPriceWarning || isUsdtRateAlertActive(currencyConfig.usdRateKz)) && (
          <div className="rounded-xl bg-amber-950/90 border border-amber-500/80 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
            <div className="flex items-start gap-3 min-w-0">
              <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-xs font-bold text-amber-200">
                  ALERTA CÂMBIO P2P USDT (1 USD = {currencyConfig.usdRateKz.toLocaleString('pt-PT')} Kz &gt; 1.300 Kz)
                </div>
                <div className="text-xs text-white font-semibold mt-0.5">
                  {usdtPriceWarning || USDT_ALERT_MESSAGE}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('produtos')}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Ajustar Preços (+10%)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('config')}
                className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 border border-red-700/70 text-xs text-amber-100 cursor-pointer"
              >
                Ver Câmbio
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Urgent Security Alert Banner */}
      {(() => {
        const unreadAlerts = securityAlerts.filter((a) => !a.read);
        if (unreadAlerts.length === 0) return null;
        const latest = unreadAlerts[0];
        const waDigits = (securityAlertConfig.alertWhatsapp || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, '');
        const msgText = buildAlertShareText(latest);
        return (
          <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-3">
            <div className="rounded-xl bg-red-950/90 border border-red-500 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-lg">
              <div className="flex items-start gap-3 min-w-0">
                <BellRing className="w-5 h-5 text-amber-300 shrink-0 mt-0.5 animate-pulse" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white">
                    {unreadAlerts.length === 1
                      ? '1 Tentativa de Invasão Detetada!'
                      : `${unreadAlerts.length} Tentativas de Invasão Detetadas!`}
                  </div>
                  <div className="text-[11px] text-red-100/90 truncate mt-0.5">
                    {latest.title} · IP {latest.ip}
                    {latest.attemptedEmail ? ` · ${latest.attemptedEmail}` : ''}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('seguranca')}
                  className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Ver Segurança
                </button>
                <button
                  type="button"
                  onClick={() => requestSendAlertViaGmail(latest)}
                  className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Enviar Gmail
                </button>
                <a
                  href={`https://wa.me/${waDigits}?text=${encodeURIComponent(msgText)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp
                </a>
                <a
                  href={`sms:+${waDigits}?body=${encodeURIComponent(msgText)}`}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  SMS Offline
                </a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Navigation Tabs */}
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 pt-6">
        <div className="flex items-center gap-1 p-1 bg-[#24070C] border border-red-900/60 rounded-xl overflow-x-auto">
          {(
            [
              ['bot', 'SHIGA IA & Vendas'],
              ['produtos', `Produtos (${products.length})`],
              ['banner', 'Banner & Eventos'],
              ['clientes', `Clientes (${customers.length})`],
              ['vendas', `Vendas (${orders.length})`],
              ['fidelidade', `Pontos & Sorteio (${coupons.filter((c) => c.status === 'ACTIVE').length})`],
              ['banidos', `Banidos (${banned.length})`],
              [
                'seguranca',
                securityAlerts.some((a) => !a.read)
                  ? `Segurança (${securityAlerts.filter((a) => !a.read).length} 🚨)`
                  : `Segurança (${securityAlerts.length})`,
              ],
              ['config', 'Câmbio / Dados'],
              ['publicar', 'Publicar App'],
            ] as const
          ).map(([key, label]) => {
            const targetAttr =
              key === 'produtos'
                ? 'admin-tabs-catalogo'
                : key === 'banner'
                  ? 'admin-tabs-banner'
                  : key === 'clientes'
                    ? 'admin-tabs-clientes'
                    : key === 'vendas'
                      ? 'admin-tabs-vendas'
                      : key === 'fidelidade'
                        ? 'admin-tabs-fidelidade'
                        : key === 'banidos'
                          ? 'admin-tabs-banidos'
                          : key === 'seguranca'
                            ? 'admin-tabs-seguranca'
                            : undefined;
            return (
              <button
                key={key}
                type="button"
                data-shiga-target={targetAttr}
                onClick={() => setActiveTab(key)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  activeTab === key
                    ? 'bg-red-600 text-white'
                    : key === 'seguranca' && securityAlerts.some((a) => !a.read)
                      ? 'text-amber-300 hover:text-white bg-red-950/80'
                      : 'text-red-200/80 hover:text-white hover:bg-red-950/60'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Workspace */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 flex-1">
        {activeTab === 'bot' && (() => {
          const ownerPermEntries: Array<{ key: keyof OwnerBotPermissions; label: string }> = [
            { key: 'allowOrdersControl', label: 'Gerir vendas e pedidos (aprovar, reverter, remover)' },
            { key: 'allowBansControl', label: 'Gerir lista de banidos (banir, editar, desbanir)' },
            { key: 'allowCustomersControl', label: 'Gerir clientes (notas, pontos, remover)' },
            { key: 'allowCatalogAndBanners', label: 'Alterar catálogo, preços e banners' },
            { key: 'allowReviewsAndLoyalty', label: 'Moderar avaliações, cupões e sorteio' },
            { key: 'allowBackgroundAudio', label: 'Ouvir áudios em segundo plano (App/APK)' },
            { key: 'allowWebAccess', label: 'Pesquisa livre na internet (SHIGA IA)' },
          ];
          const grantedOwnerCount = ownerPermEntries.filter((p) => ownerPermissions[p.key]).length;

          return (
          <div className="space-y-5">
            <div className="rounded-2xl bg-[#24070C] border border-red-900/60 flex flex-col min-h-[660px] max-h-[82vh] overflow-hidden">
              <div className="px-4 sm:px-5 py-3 border-b border-red-900/60 space-y-2.5 bg-[#1B0509]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="text-sm font-bold text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-red-400 shrink-0" />
                    <span>Central SHIGA IA (Modo Dono · Internet Aberta &amp; Voz)</span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setOwnerPermissionsOpen((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border cursor-pointer whitespace-nowrap shrink-0 ${
                        ownerPermissionsOpen
                          ? 'bg-amber-600/30 border-amber-500 text-amber-200'
                          : 'bg-[#24070C] hover:bg-red-950 border-red-800/70 text-red-100'
                      }`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Permissões ({grantedOwnerCount}/{ownerPermEntries.length})
                    </button>
                    <button
                      type="button"
                      onClick={handleOwnerVoiceCommand}
                      disabled={botSending}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border cursor-pointer whitespace-nowrap shrink-0 ${
                        voiceCmdListening
                          ? 'bg-amber-500 border-amber-400 text-slate-950 animate-pulse'
                          : 'bg-sky-900/70 hover:bg-sky-800 border-sky-600/70 text-sky-100'
                      }`}
                    >
                      <Radio className="w-3.5 h-3.5" />
                      {voiceCmdListening ? 'A ouvir comando...' : 'Comando de Voz'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (voiceEnabled) stopBotVoice();
                        setVoiceEnabled((v) => !v);
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border cursor-pointer whitespace-nowrap shrink-0 ${
                        voiceEnabled
                          ? 'bg-emerald-950/90 border-emerald-600 text-emerald-300'
                          : 'bg-red-950 border-red-800/70 text-red-300'
                      }`}
                    >
                      {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                      {voiceEnabled ? 'Chat de Voz ON' : 'Voz OFF'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#140406] border border-red-900/60 text-[11px] text-red-200">
                    <span className="whitespace-nowrap shrink-0 flex items-center gap-1.5">
                      <Globe className="w-3.5 h-3.5 text-sky-400" />
                      Idioma IA:
                    </span>
                    <select
                      value={voiceLang}
                      onChange={(e) => setVoiceLang(e.target.value)}
                      className="bg-transparent text-white font-medium focus:outline-none truncate max-w-[195px]"
                    >
                      {WORLD_LANGUAGES.map((lang) => (
                        <option key={lang} value={lang} className="bg-[#1C060A]">
                          {lang}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#140406] border border-red-900/60 text-[11px] text-red-200">
                    <span className="whitespace-nowrap shrink-0">Voz:</span>
                    <select
                      value={voiceName}
                      onChange={(e) => setVoiceName(e.target.value as BotVoiceId)}
                      className="bg-transparent text-white font-medium focus:outline-none truncate max-w-[190px]"
                    >
                      {BOT_VOICES.map((v) => (
                        <option key={v.id} value={v.id} className="bg-[#1C060A]">
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {voiceLang === 'Outro idioma (personalizado)' && (
                  <input
                    type="text"
                    value={customVoiceLang}
                    onChange={(e) => setCustomVoiceLang(e.target.value)}
                    placeholder="Escreve qualquer idioma do mundo (ex: Umbundu, Kimbundu, Italiano, Mandarim...)"
                    className="w-full px-3 py-1.5 rounded-lg bg-[#140406] border border-sky-600/60 text-xs text-white placeholder:text-red-300/40 focus:outline-none"
                  />
                )}

                <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                  {[
                    'Vê os preços das lojas rivais e dá ideias de clientes',
                    'Confirmar pontos do último pedido',
                    'Realizar sorteio de fim de ano',
                    'Muda o banner para Evento Diamantes',
                    'Adiciona produto Pacote VIP 2000 Dimas por 14500 Kz',
                    'Manda as vendas',
                    'Manda inventário',
                  ].map((cmd) => (
                    <button
                      key={cmd}
                      type="button"
                      onClick={() => sendOwnerBot(undefined, cmd)}
                      className="px-2.5 py-1 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/60 text-[11px] text-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {cmd}
                    </button>
                  ))}
                </div>
              </div>

              {ownerPermissionsOpen && (
                <div className="mx-4 mt-2 p-3 rounded-xl bg-[#160407] border border-red-700/60 space-y-2">
                  <div className="text-xs font-bold text-white">
                    Permissões do Dono para a Central SHIGA IA
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {ownerPermEntries.map((item) => (
                      <label
                        key={item.key}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#24070C] border border-red-900/60 text-[11px] text-red-100 cursor-pointer"
                      >
                        <span>{item.label}</span>
                        <input
                          type="checkbox"
                          checked={ownerPermissions[item.key]}
                          onChange={() =>
                            setOwnerPermissions((prev) => ({
                              ...prev,
                              [item.key]: !prev[item.key],
                            }))
                          }
                          className="accent-amber-400 w-4 h-4 shrink-0 cursor-pointer"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {ttsSnap.isPlaying && (
                <div className="mx-4 mt-2 px-3 py-1.5 rounded-xl bg-[#160407] border border-amber-600/50 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-red-100 truncate">{ttsSnap.label || 'Áudio ativo'}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {ttsSnap.canPauseResume && (
                      <button
                        type="button"
                        onClick={togglePauseResumeTts}
                        className="p-1.5 rounded bg-red-950 hover:bg-red-900 text-amber-300 cursor-pointer"
                        aria-label={ttsSnap.isPaused ? 'Retomar' : 'Pausar'}
                      >
                        {ttsSnap.isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={stopBotVoice}
                      className="p-1.5 rounded bg-red-950 hover:bg-red-900 text-red-200 cursor-pointer"
                      aria-label="Parar"
                    >
                      <Square className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {ownerMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.role === 'owner' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap leading-relaxed ${
                        m.role === 'owner'
                          ? 'bg-red-600 text-white rounded-br-sm'
                          : 'bg-[#170508] border border-red-900/70 text-red-50 rounded-bl-sm'
                      }`}
                    >
                      {m.attachments?.map((att) => (
                        <div key={att.id} className="mb-2">
                          {att.kind === 'image' ? (
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-48 rounded-lg border border-white/15"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <audio controls src={att.url} className="w-56 h-9" />
                          )}
                        </div>
                      ))}
                      {m.role === 'bot' && m.actionStatus && m.actionStatus !== 'info' && (
                        <div className="mb-1.5 flex items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide ${
                              m.actionStatus === 'executed'
                                ? 'bg-emerald-950/90 border border-emerald-600/70 text-emerald-300'
                                : m.actionStatus === 'denied'
                                  ? 'bg-amber-950/90 border border-amber-600/70 text-amber-300'
                                  : 'bg-red-950 border border-red-600/70 text-red-200'
                            }`}
                          >
                            {m.actionStatus === 'executed'
                              ? 'Ação executada no painel'
                              : m.actionStatus === 'denied'
                                ? 'Permissão desativada'
                                : 'Não executado'}
                          </span>
                        </div>
                      )}
                      <div>{m.text}</div>
                      {m.groundingSources && m.groundingSources.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-red-900/40 space-y-1">
                          <div className="text-[10px] font-semibold text-sky-300 uppercase tracking-wide">
                            Fontes pesquisadas ao vivo:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {m.groundingSources.map((src, i) => (
                              <a
                                key={`${m.id}-src-${i}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-0.5 rounded bg-sky-950/70 border border-sky-700/50 text-[10px] text-sky-200 hover:text-white inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                                {src.title}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                      {m.walkTarget && OWNER_TARGET_TO_TAB[m.walkTarget] && (
                        <div className="mt-2 pt-2 border-t border-red-900/40">
                          <button
                            type="button"
                            onClick={() => {
                              const nextTab = m.walkTarget ? OWNER_TARGET_TO_TAB[m.walkTarget] : undefined;
                              if (nextTab) setActiveTab(nextTab);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-[11px] font-semibold text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>
                              Ir para {OWNER_TARGET_LABELS[m.walkTarget] || 'Secção'}
                            </span>
                          </button>
                        </div>
                      )}
                      {m.role === 'bot' && (
                        <div className="mt-2.5 pt-2 border-t border-red-900/40 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => speakBotMessage(m.id, m.text)}
                            className="px-2.5 py-1 rounded-lg bg-red-950/90 hover:bg-red-900 border border-red-800/70 text-[11px] font-semibold text-red-100 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {speakingMsgId === m.id ? (
                              <>
                                <Square className="w-3 h-3 text-amber-300" />
                                Parar Áudio
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 text-sky-300" />
                                Ouvir Resposta
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReactBotMessage(m.id, 'like')}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              m.reaction === 'like'
                                ? 'bg-emerald-900/90 border-emerald-500 text-emerald-200'
                                : 'bg-red-950/80 hover:bg-red-900 border-red-800/70 text-red-200'
                            }`}
                            title="Resposta útil"
                          >
                            <ThumbsUp className="w-3 h-3" />
                            <span>Útil</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReactBotMessage(m.id, 'dislike')}
                            className={`px-2 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              m.reaction === 'dislike'
                                ? 'bg-amber-900/90 border-amber-500 text-amber-200'
                                : 'bg-red-950/80 hover:bg-red-900 border-red-800/70 text-red-200'
                            }`}
                            title="Precisa melhorar"
                          >
                            <ThumbsDown className="w-3 h-3" />
                            <span>Corrigir</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCopyBotMessage(m.id, m.text)}
                            className="px-2 py-1 rounded-lg bg-red-950/80 hover:bg-red-900 border border-red-800/70 text-[11px] font-semibold text-red-200 inline-flex items-center gap-1 cursor-pointer"
                            title="Copiar resposta"
                          >
                            {copiedBotMsgId === m.id ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-300" />
                                <span className="text-emerald-200">Copiado</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copiar</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {botSending && (
                  <div className="text-xs text-red-300 flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" /> A executar ordem...
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {ownerAudioHint && (
                <div className="mx-5 mb-2 px-3 py-2 rounded bg-amber-950/70 border border-amber-600/70 text-xs text-amber-100">
                  {ownerAudioHint}
                </div>
              )}

              {botError && (
                <div className="mx-5 mb-2 px-3 py-2 rounded bg-red-950 border border-red-600 text-xs text-red-200 flex items-center justify-between gap-2 flex-wrap">
                  <span>{botError}</span>
                  {lastFailedBotRequest && (
                    <button
                      type="button"
                      onClick={() =>
                        sendOwnerBot(
                          lastFailedBotRequest.attachment || undefined,
                          lastFailedBotRequest.text
                        )
                      }
                      className="px-2.5 py-1 rounded bg-red-700 hover:bg-red-600 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Tentar novamente
                    </button>
                  )}
                </div>
              )}

              {pendingAttachment && (
                <div className="mx-5 mb-2 px-3 py-2 rounded bg-[#160407] border border-red-800 text-xs text-red-100 flex items-center justify-between">
                  <span>Anexo: {pendingAttachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    className="text-red-400 hover:text-white"
                  >
                    Remover
                  </button>
                </div>
              )}

              <div className="p-4 border-t border-red-900/60 bg-[#1B0509]">
                <input
                  ref={imgInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleFile(e, 'image')}
                />
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => handleFile(e, 'audio')}
                />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendOwnerBot();
                  }}
                  className="flex items-center gap-2"
                >
                  <button
                    type="button"
                    onClick={() => imgInputRef.current?.click()}
                    className="p-2.5 rounded-xl bg-red-950 hover:bg-red-900 text-red-200 cursor-pointer"
                    title="Enviar foto"
                  >
                    <ImagePlus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={toggleRecording}
                    className={`p-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer ${
                      recording
                        ? 'bg-white text-red-700 font-bold'
                        : 'bg-red-950 hover:bg-red-900 text-red-200'
                    }`}
                    title="Gravar áudio"
                  >
                    {recording ? (
                      <>
                        <Square className="w-4 h-4" />
                        <span className="text-xs font-mono-tabular">{recordSeconds}s</span>
                      </>
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => audioInputRef.current?.click()}
                    className="p-2.5 rounded-xl bg-red-950 hover:bg-red-900 text-red-200 hidden sm:flex cursor-pointer"
                    title="Anexar áudio"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <input
                    type="text"
                    value={botInput}
                    onChange={(e) => setBotInput(e.target.value)}
                    placeholder='Ex: "Muda o banner...", "Altera preço...", "Mete vendida SHIGA-001"'
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#120305] border border-red-800/70 text-sm text-white placeholder:text-red-300/40 focus:outline-none focus:border-red-500"
                  />
                  <button
                    type="submit"
                    disabled={botSending || (!botInput.trim() && !pendingAttachment)}
                    className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>

            {/* Conselhos da SHIGA IA & Análise de Lojas Rivais */}
            <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    Conselhos da SHIGA IA & Preços das Lojas Rivais
                  </h3>
                  <p className="text-xs text-red-200/75 mt-0.5">
                    Pesquisa ao vivo de concorrentes, margem em Kwanzas e ideias para ganhar mais clientes
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={adviceLoading}
                    onClick={() => handleAnalyzeStore('rivals')}
                    className="px-3.5 py-2 rounded-xl bg-sky-700 hover:bg-sky-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Search className={`w-3.5 h-3.5 ${adviceLoading ? 'animate-spin' : ''}`} />
                    Comparar Lojas Rivais
                  </button>
                  <button
                    type="button"
                    disabled={adviceLoading}
                    onClick={() => handleAnalyzeStore('general')}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${adviceLoading ? 'animate-spin' : ''}`} />
                    {adviceLoading ? 'A analisar...' : 'Analisar Loja'}
                  </button>
                </div>
              </div>

              {adviceError && (
                <div className="p-3 rounded-xl bg-red-950 border border-red-600 text-xs text-red-100">
                  {adviceError}
                </div>
              )}

              {adviceData ? (
                <div className="p-4 rounded-xl bg-[#160407] border border-red-800/60 space-y-2.5">
                  <div className="text-sm font-bold text-white">{adviceData.adviceTitle}</div>
                  <p className="text-xs text-red-100/90 leading-relaxed whitespace-pre-wrap">
                    {adviceData.adviceBody}
                  </p>
                  {adviceData.groundingSources && adviceData.groundingSources.length > 0 && (
                    <div className="pt-2 border-t border-red-900/50 space-y-1">
                      <div className="text-[10px] font-semibold text-sky-300 uppercase tracking-wide">
                        Referências encontradas:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {adviceData.groundingSources.map((src, i) => (
                          <a
                            key={`adv-src-${i}`}
                            href={src.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-0.5 rounded bg-sky-950/70 border border-sky-700/50 text-[10px] text-sky-200 hover:text-white inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-2.5 h-2.5" />
                            {src.title}
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                  {adviceData.suggestedPromo && (
                    <div className="pt-2 border-t border-red-900/60 flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-xs text-amber-300">
                        Sugestão de Evento: {adviceData.suggestedPromo}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setBannerEventPrompt(adviceData.suggestedPromo || '');
                          setActiveTab('banner');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-semibold cursor-pointer"
                      >
                        Usar no Banner
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#160407] border border-red-900/50 text-xs text-red-200/80 leading-relaxed">
                  Clica em <strong>Comparar Lojas Rivais</strong> ou <strong>Analisar Loja</strong> para a SHIGA IA comparar os teus preços com outras lojas Free Fire e sugerir ideias práticas para atrair mais clientes.
                </div>
              )}
            </div>
          </div>
          );
        })()}

        {activeTab === 'clientes' && (() => {
          const q = customerSearch.trim().toLowerCase();
          const filteredCustomers = customers.filter((c) => {
            if (customerFilter === 'LEAL' && c.computedStatus !== 'LEAL') return false;
            if (customerFilter === 'BURLADOR' && c.computedStatus !== 'BURLADOR') return false;
            if (customerFilter === 'BANIDO' && !c.isBanned) return false;
            if (!q) return true;
            return (
              c.name.toLowerCase().includes(q) ||
              c.email.toLowerCase().includes(q) ||
              c.defaultUid.toLowerCase().includes(q) ||
              c.defaultGameName.toLowerCase().includes(q)
            );
          });

          const totalLeais = customers.filter((c) => c.computedStatus === 'LEAL').length;
          const totalBurladores = customers.filter(
            (c) => c.computedStatus === 'BURLADOR' || c.isBanned
          ).length;
          const totalCompradores = customers.filter((c) => c.soldOrdersCount > 0).length;

          return (
            <div className="space-y-4">
              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-[#24070C] border border-red-900/60">
                  <div className="text-[11px] text-red-300/80 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" /> Total Contas
                  </div>
                  <div className="text-xl font-bold text-white font-mono-tabular mt-1">
                    {customers.length}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#24070C] border border-emerald-800/60">
                  <div className="text-[11px] text-emerald-300 flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5" /> Clientes Leais
                  </div>
                  <div className="text-xl font-bold text-emerald-400 font-mono-tabular mt-1">
                    {totalLeais}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#24070C] border border-red-700/70">
                  <div className="text-[11px] text-red-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Burladores / Banidos
                  </div>
                  <div className="text-xl font-bold text-red-400 font-mono-tabular mt-1">
                    {totalBurladores}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#24070C] border border-sky-800/60">
                  <div className="text-[11px] text-sky-300 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Com Compras (✅ V)
                  </div>
                  <div className="text-xl font-bold text-sky-300 font-mono-tabular mt-1">
                    {totalCompradores}
                  </div>
                </div>
              </div>

              {/* Filter & Search Bar */}
              <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['ALL', `Todos (${customers.length})`],
                      ['LEAL', `Leais ⭐ (${totalLeais})`],
                      ['BURLADOR', `Burladores 🚨 (${totalBurladores})`],
                      ['BANIDO', `Banidos (${customers.filter((c) => c.isBanned).length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCustomerFilter(key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        customerFilter === key
                          ? 'bg-red-600 text-white'
                          : 'bg-[#160407] text-red-200/80 hover:text-white border border-red-900/50'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-red-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Procurar nome, email ou UID..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              {/* Customers List */}
              {filteredCustomers.length === 0 ? (
                <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-8 text-center text-sm text-red-300/70">
                  Nenhum cliente encontrado com este filtro.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredCustomers.map((c) => {
                    const statusStyles: Record<AdminCustomerOverview['computedStatus'], string> = {
                      LEAL: 'bg-emerald-950/90 border-emerald-600 text-emerald-300',
                      BURLADOR: 'bg-red-950 border-red-500 text-red-200',
                      VERIFICADO: 'bg-sky-950/90 border-sky-600 text-sky-200',
                      NOVO: 'bg-[#160407] border-red-800/60 text-red-200/80',
                    };
                    const statusLabel: Record<AdminCustomerOverview['computedStatus'], string> = {
                      LEAL: 'LEAL ⭐',
                      BURLADOR: 'BURLADOR 🚨',
                      VERIFICADO: 'VERIFICADO ✓',
                      NOVO: 'NOVO',
                    };
                    const noteVal = noteDrafts[c.id] ?? c.ownerNote ?? '';
                    const isBusy = savingCustomerId === c.id;

                    return (
                      <div
                        key={c.id}
                        className="rounded-2xl bg-[#24070C] border border-red-900/60 p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-bold text-white">{c.name}</span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                  statusStyles[c.computedStatus]
                                }`}
                              >
                                {statusLabel[c.computedStatus]}
                              </span>
                              {c.isBanned && (
                                <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                                  BANIDO
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded bg-[#160407] border border-red-900/60 text-[10px] text-red-200/80">
                                {c.authMethod === 'google' ? 'Conta Google' : 'Email & Senha'}
                              </span>
                            </div>
                            <div className="text-xs text-red-200/80 font-mono-tabular break-all">
                              {c.email}
                              {c.defaultUid ? ` · UID FF: ${c.defaultUid}` : ''}
                              {c.defaultGameName ? ` (${c.defaultGameName})` : ''}
                            </div>
                            <div className="text-[11px] text-red-300/70 flex flex-wrap gap-x-4 gap-y-1 pt-0.5 font-mono-tabular">
                              <span className="text-emerald-300">
                                Vendidas: {c.soldOrdersCount} ({c.totalSpentKz.toLocaleString('pt-PT')} Kz)
                              </span>
                              <span className="text-amber-300">
                                Pontos: {c.loyaltyPoints ?? 0}/{LOYALTY_POINTS_TARGET} (Total: {c.totalPointsEarned ?? 0})
                              </span>
                              <span className="text-sky-300">
                                Cupons: {c.activeCouponsCount ?? 0} ativos / {c.usedCouponsCount ?? 0} usados
                              </span>
                              <span className="text-red-300">Canceladas: {c.cancelledOrdersCount}</span>
                              <span>SMS no Bot: {c.messagesCount}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleUpdateCustomerTrust(c.id, {
                                  trustTag: c.trustTag === 'LEAL' ? 'AUTO' : 'LEAL',
                                })
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border cursor-pointer ${
                                c.trustTag === 'LEAL'
                                  ? 'bg-emerald-600 border-emerald-500 text-white'
                                  : 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-700/70 text-emerald-200'
                              }`}
                            >
                              <Star className="w-3.5 h-3.5" />
                              {c.trustTag === 'LEAL' ? 'Leal (Remover)' : 'Marcar Leal'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleUpdateCustomerTrust(c.id, {
                                  trustTag: c.trustTag === 'BURLADOR' ? 'AUTO' : 'BURLADOR',
                                })
                              }
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 border cursor-pointer ${
                                c.trustTag === 'BURLADOR'
                                  ? 'bg-red-600 border-red-500 text-white'
                                  : 'bg-red-950 hover:bg-red-900 border-red-700/70 text-red-200'
                              }`}
                            >
                              <AlertTriangle className="w-3.5 h-3.5" />
                              {c.trustTag === 'BURLADOR' ? 'Burlador (Remover)' : 'Marcar Burlador'}
                            </button>

                            <button
                              type="button"
                              onClick={() => setSmsViewerCustomer(c)}
                              className="px-3 py-1.5 rounded-lg bg-[#160407] hover:bg-red-950 border border-red-800/70 text-xs font-semibold text-red-100 flex items-center gap-1 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Ver SMS ({c.messagesCount})
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleBanCustomerDirect(c)}
                              className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                                c.isBanned
                                  ? 'bg-red-950 hover:bg-red-900 border border-red-700 text-red-200'
                                  : 'bg-red-700 hover:bg-red-600 text-white'
                              }`}
                            >
                              <Ban className="w-3.5 h-3.5" />
                              {c.isBanned ? 'Desbanir' : 'Banir'}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleRemoveCustomer(c)}
                              className="px-3 py-1.5 rounded-lg bg-[#160407] hover:bg-red-950 border border-red-800/70 text-xs font-semibold text-red-300 hover:text-white flex items-center gap-1 cursor-pointer"
                              title="Remover cliente da lista (mantém histórico das vendas)"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remover
                            </button>
                          </div>
                        </div>

                        {/* Confirmar Pontos Diretamente + Nota Privada */}
                        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-red-900/40">
                          <div className="flex items-center gap-1.5 bg-[#160407] border border-amber-700/50 rounded-lg px-2 py-1">
                            <select
                              value={customerPointsDrafts[c.id] ?? 1}
                              onChange={(e) =>
                                setCustomerPointsDrafts((prev) => ({
                                  ...prev,
                                  [c.id]: Number(e.target.value),
                                }))
                              }
                              className="bg-transparent text-xs text-amber-200 font-semibold focus:outline-none"
                            >
                              <option value={1} className="bg-[#1C060A]">+1 pt</option>
                              <option value={2} className="bg-[#1C060A]">+2 pts</option>
                              <option value={3} className="bg-[#1C060A]">+3 pts</option>
                              <option value={5} className="bg-[#1C060A]">+5 pts</option>
                              <option value={10} className="bg-[#1C060A]">+10 pts (Cupom)</option>
                            </select>
                            <button
                              type="button"
                              disabled={confirmingCustomerPtsId === c.id}
                              onClick={() =>
                                handleGiveCustomerPoints(c, customerPointsDrafts[c.id] ?? 1)
                              }
                              className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                            >
                              {confirmingCustomerPtsId === c.id ? 'A enviar...' : 'Confirmar Pontos'}
                            </button>
                          </div>

                          <input
                            type="text"
                            value={noteVal}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder="Nota privada do dono sobre este cliente (ex: paga rápido / enviou comprovativo falso)..."
                            className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#140406] border border-red-900/60 text-xs text-white placeholder:text-red-300/40 focus:outline-none focus:border-red-500"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              handleUpdateCustomerTrust(c.id, { ownerNote: noteVal })
                            }
                            className="px-3.5 py-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-xs font-semibold text-red-100 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                          >
                            <Save className="w-3.5 h-3.5" />
                            Guardar Nota
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {activeTab === 'vendas' && (() => {
          const q = orderSearch.trim().toLowerCase();
          const filteredOrders = orders.filter((o) => {
            if (orderFilter !== 'ALL' && o.status !== orderFilter) return false;
            if (!q) return true;
            return (
              o.id.toLowerCase().includes(q) ||
              o.userName.toLowerCase().includes(q) ||
              o.userEmail.toLowerCase().includes(q) ||
              o.uid.toLowerCase().includes(q) ||
              o.productName.toLowerCase().includes(q)
            );
          });
          const pendingCount = orders.filter((o) => o.status === 'PENDENTE').length;
          const soldCount = orders.filter((o) => o.status === 'VENDIDA').length;
          const cancelledCount = orders.filter((o) => o.status === 'CANCELADA').length;

          return (
            <div className="space-y-4">
              {loyaltyFeedback && (
                <div
                  className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
                    loyaltyFeedback.ok
                      ? 'bg-emerald-950/70 border-emerald-600 text-emerald-100'
                      : 'bg-red-950 border-red-500 text-red-100'
                  }`}
                >
                  {loyaltyFeedback.text}
                </div>
              )}
              <div className="rounded-2xl bg-[#24070C] border border-red-900/60 overflow-hidden">
                <div className="px-5 py-4 border-b border-red-900/60 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <h2 className="text-base font-bold text-white">
                      Pedidos da Loja (Controlo Completo de Vendas &amp; Pontos)
                    </h2>
                    <span className="text-xs text-amber-300">
                      1 pt (&lt;10.000 Kz) · 2 pts (10k–24.9k Kz) · 3 pts (≥25.000 Kz) · 10 pts = Cupom no Bot
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          ['ALL', `Todos (${orders.length})`],
                          ['PENDENTE', `Pendentes (${pendingCount})`],
                          ['VENDIDA', `Vendidas ✅ V (${soldCount})`],
                          ['CANCELADA', `Canceladas (${cancelledCount})`],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setOrderFilter(key)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            orderFilter === key
                              ? 'bg-red-600 text-white'
                              : 'bg-[#160407] text-red-200/80 hover:text-white border border-red-900/50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="relative w-full sm:w-72">
                      <Search className="w-3.5 h-3.5 text-red-300/60 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={orderSearch}
                        onChange={(e) => setOrderSearch(e.target.value)}
                        placeholder="Procurar pedido, cliente, UID ou produto..."
                        className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                  </div>
                </div>
                {orders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-red-300/70">
                    Ainda não há pedidos registados.
                  </div>
                ) : filteredOrders.length === 0 ? (
                  <div className="p-8 text-center text-sm text-red-300/70">
                    Nenhum pedido encontrado com este filtro.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#1B0509] text-red-300 border-b border-red-900/60">
                        <tr>
                          <th className="px-4 py-3">Pedido</th>
                          <th className="px-4 py-3">Cliente</th>
                          <th className="px-4 py-3">Produto</th>
                          <th className="px-4 py-3">UID</th>
                          <th className="px-4 py-3">Pagamento</th>
                          <th className="px-4 py-3">Valor</th>
                          <th className="px-4 py-3">Estado &amp; Pontos</th>
                          <th className="px-4 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-red-900/40">
                        {filteredOrders.map((o) => {
                          const suggested =
                            orderPointsDrafts[o.id] ??
                            calculateSuggestedOrderPoints(o.originalPriceKz ?? o.priceKz);
                          return (
                            <tr key={o.id} className="hover:bg-red-950/30">
                              <td className="px-4 py-3 font-mono-tabular font-bold text-white">
                                <div>{o.id}</div>
                                <div className="text-[10px] font-normal text-red-300/60">
                                  {new Date(o.createdAt).toLocaleDateString('pt-PT')}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="text-white font-medium">{o.userName}</div>
                                <div className="text-red-300/70">{o.userEmail}</div>
                              </td>
                              <td className="px-4 py-3 text-white">{o.productName}</td>
                              <td className="px-4 py-3 font-mono-tabular text-red-100">{o.uid}</td>
                              <td className="px-4 py-3 text-red-200">{o.paymentMethod}</td>
                              <td className="px-4 py-3 font-mono-tabular text-white">
                                <div>{o.priceKz.toLocaleString('pt-PT')} Kz</div>
                                {o.couponCodeUsed && (
                                  <div className="text-[10px] text-emerald-300 mt-0.5">
                                    Cupom {o.couponCodeUsed} (-{(o.discountKz || 0).toLocaleString('pt-PT')} Kz)
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 font-mono-tabular">
                                {o.status === 'VENDIDA' ? (
                                  <span className="text-emerald-400 font-bold">✅ V (VENDIDA)</span>
                                ) : o.status === 'PENDENTE' ? (
                                  <span className="text-amber-300 font-semibold">PENDENTE</span>
                                ) : (
                                  <span className="text-red-400">CANCELADA</span>
                                )}
                                {o.pointsConfirmed && (
                                  <div className="text-[11px] text-amber-300 font-semibold mt-0.5">
                                    +{o.pointsAwarded ?? 1} pts ({o.pointsConfirmedBy === 'bot' ? 'Bot' : 'Dono'})
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                                <select
                                  value={o.status}
                                  onChange={(e) =>
                                    handleOrderStatus(
                                      o.id,
                                      e.target.value as 'VENDIDA' | 'PENDENTE' | 'CANCELADA'
                                    )
                                  }
                                  className="px-2 py-1.5 rounded-lg bg-[#160407] border border-red-800/70 text-[11px] font-semibold text-white focus:outline-none focus:border-red-500 cursor-pointer"
                                  title="Alterar estado da venda"
                                >
                                  <option value="PENDENTE" className="bg-[#1C060A]">PENDENTE</option>
                                  <option value="VENDIDA" className="bg-[#1C060A]">VENDIDA ✅ V</option>
                                  <option value="CANCELADA" className="bg-[#1C060A]">CANCELADA</option>
                                </select>
                                {o.status !== 'VENDIDA' && (
                                  <button
                                    type="button"
                                    onClick={() => handleOrderStatus(o.id, 'VENDIDA')}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Autorizar ✅ V
                                  </button>
                                )}
                                {o.status !== 'CANCELADA' && !o.pointsConfirmed && (
                                  <div className="inline-flex items-center gap-1 bg-[#160407] border border-amber-700/60 rounded-lg px-1.5 py-1 align-middle">
                                    <select
                                      value={suggested}
                                      onChange={(e) =>
                                        setOrderPointsDrafts((prev) => ({
                                          ...prev,
                                          [o.id]: Number(e.target.value),
                                        }))
                                      }
                                      className="bg-transparent text-[11px] text-amber-200 font-semibold focus:outline-none"
                                    >
                                      <option value={1} className="bg-[#1C060A]">1 pt</option>
                                      <option value={2} className="bg-[#1C060A]">2 pts</option>
                                      <option value={3} className="bg-[#1C060A]">3 pts</option>
                                    </select>
                                    <button
                                      type="button"
                                      disabled={confirmingOrderPtsId === o.id}
                                      onClick={() => handleConfirmOrderPoints(o, suggested)}
                                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-[11px] font-semibold cursor-pointer"
                                    >
                                      {confirmingOrderPtsId === o.id ? '...' : 'Confirmar Pts'}
                                    </button>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOrder(o)}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/60 text-red-200 hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                  title="Remover pedido da lista"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  Remover
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {activeTab === 'fidelidade' && (
          <div className="space-y-6">
            {loyaltyFeedback && (
              <div
                className={`p-4 rounded-xl border text-xs leading-relaxed ${
                  loyaltyFeedback.ok
                    ? 'bg-emerald-950/70 border-emerald-600 text-emerald-100'
                    : 'bg-red-950 border-red-500 text-red-100'
                }`}
              >
                {loyaltyFeedback.text}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Coupon Discount + Year-End Raffle Rules & Draw */}
              <div className="lg:col-span-5 space-y-5">
                <form
                  onSubmit={handleSaveLoyaltyConfig}
                  className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4"
                >
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Ticket className="w-4 h-4 text-amber-400" />
                      Regras de Cupons & Sorteio Anual
                    </h2>
                    <p className="text-xs text-red-200/75 mt-1 leading-relaxed">
                      Quando o cliente atinge {LOYALTY_POINTS_TARGET} pontos confirmados por ti ou pela SHIGA IA, recebe automaticamente um cupom único na conversa com o bot.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">
                        Desconto do Cupom (%)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={80}
                        value={raffleForm.couponDiscountPercent}
                        onChange={(e) =>
                          setRaffleForm((prev) => ({
                            ...prev,
                            couponDiscountPercent: Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">
                        Ano do Sorteio
                      </label>
                      <input
                        type="number"
                        min={2024}
                        max={2035}
                        value={raffleForm.year}
                        onChange={(e) =>
                          setRaffleForm((prev) => ({
                            ...prev,
                            year: Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">
                        Top Compradores Elegíveis
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={50}
                        value={raffleForm.topBuyersLimit}
                        onChange={(e) =>
                          setRaffleForm((prev) => ({
                            ...prev,
                            topBuyersLimit: Number(e.target.value),
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-white pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={raffleForm.enabled}
                        onChange={(e) =>
                          setRaffleForm((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                      />
                      Sorteio Visível na Loja
                    </label>
                  </div>

                  <div>
                    <label className="block text-[11px] text-red-200 mb-1">
                      Prémio do Sorteio de Fim de Ano
                    </label>
                    <input
                      type="text"
                      required
                      value={raffleForm.prizeTitle}
                      onChange={(e) =>
                        setRaffleForm((prev) => ({ ...prev, prizeTitle: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-red-200 mb-1">
                      Descrição do Sorteio
                    </label>
                    <textarea
                      rows={2}
                      value={raffleForm.prizeDescription}
                      onChange={(e) =>
                        setRaffleForm((prev) => ({ ...prev, prizeDescription: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={savingLoyaltyCfg}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {savingLoyaltyCfg ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Guardar Regras
                    </button>
                    <button
                      type="button"
                      disabled={drawingRaffle || adminTopBuyers.length === 0}
                      onClick={handleDrawRaffle}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trophy className="w-3.5 h-3.5" />
                      {drawingRaffle ? 'A sortear...' : 'Sortear Ganhador do Ano'}
                    </button>
                  </div>
                </form>

                {/* Past Winners */}
                <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-400" />
                    Histórico de Vencedores ({raffleConfig?.winners.length || 0})
                  </h3>
                  {!raffleConfig || raffleConfig.winners.length === 0 ? (
                    <div className="text-xs text-red-300/75 py-4">
                      Ainda não foi realizado nenhum sorteio neste ano. Quando clicares em &quot;Sortear Ganhador do Ano&quot;, o vencedor aparece aqui e recebe notificação no SHIGA BOT.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {raffleConfig.winners.map((w) => (
                        <div
                          key={w.id}
                          className="p-3 rounded-xl bg-[#160407] border border-amber-700/50 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">
                              {w.userName} · {w.year}
                            </span>
                            <span className="text-[11px] font-mono-tabular text-amber-300">
                              {new Date(w.drawnAt).toLocaleDateString('pt-PT')}
                            </span>
                          </div>
                          <div className="text-[11px] text-emerald-300">{w.prizeTitle}</div>
                          <div className="text-[11px] text-red-300/75 font-mono-tabular">
                            {w.soldOrdersCount} compras · {w.totalSpentKz.toLocaleString('pt-PT')} Kz
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Top Buyers Table, Coupons Ledger & Site Reviews Moderation */}
              <div className="lg:col-span-7 space-y-5">
                <div className="rounded-2xl bg-[#24070C] border border-red-900/60 overflow-hidden">
                  <div className="px-5 py-4 border-b border-red-900/60 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      Ranking de Top Compradores ({raffleConfig?.year || raffleForm.year})
                    </h3>
                    <span className="text-xs text-red-300/80 font-mono-tabular">
                      Desconto Cupom Atual: {couponDiscountPercent}%
                    </span>
                  </div>
                  {adminTopBuyers.length === 0 ? (
                    <div className="p-6 text-center text-xs text-red-300/75">
                      Ainda não existem compras confirmadas (✅ V) neste ano para o ranking.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#1B0509] text-red-300 border-b border-red-900/60">
                          <tr>
                            <th className="px-4 py-2.5">#</th>
                            <th className="px-4 py-2.5">Cliente</th>
                            <th className="px-4 py-2.5">Compras ✅ V</th>
                            <th className="px-4 py-2.5">Total Gasto</th>
                            <th className="px-4 py-2.5">Pontos Totais</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-red-900/40">
                          {adminTopBuyers.map((entry) => (
                            <tr key={entry.userId} className="hover:bg-red-950/30">
                              <td className="px-4 py-2.5 font-mono-tabular font-bold text-amber-300">
                                #{entry.rank}
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="text-white font-semibold">{entry.userName}</div>
                                <div className="text-[11px] text-red-300/70">{entry.userEmail}</div>
                              </td>
                              <td className="px-4 py-2.5 font-mono-tabular text-emerald-300">
                                {entry.soldOrdersCount}
                              </td>
                              <td className="px-4 py-2.5 font-mono-tabular text-white">
                                {entry.totalSpentKz.toLocaleString('pt-PT')} Kz
                              </td>
                              <td className="px-4 py-2.5 font-mono-tabular text-amber-200">
                                {entry.totalPointsEarned} pts
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Coupons Ledger */}
                <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      Cupons de Uso Único Emitidos ({coupons.length})
                    </h3>
                    <span className="text-[11px] text-red-300/80 font-mono-tabular">
                      Ativos: {coupons.filter((c) => c.status === 'ACTIVE').length} · Usados:{' '}
                      {coupons.filter((c) => c.status === 'USED').length}
                    </span>
                  </div>
                  {coupons.length === 0 ? (
                    <div className="text-xs text-red-300/75 py-4">
                      Nenhum cupom emitido ainda. Quando um cliente completar 10 pontos confirmados, o bot gera e entrega o código aqui.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                      {coupons.map((cp) => (
                        <div
                          key={cp.id}
                          className="p-3 rounded-xl bg-[#160407] border border-red-900/60 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="font-mono-tabular font-bold text-white">
                              {cp.code} <span className="text-amber-300">(-{cp.discountPercent}%)</span>
                            </div>
                            <div className="text-[11px] text-red-300/75">
                              {cp.userName} ({cp.userEmail}) · Emitido por{' '}
                              {cp.awardedBy === 'bot' ? 'SHIGA IA' : 'Dono'}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="text-right font-mono-tabular">
                              {cp.status === 'ACTIVE' ? (
                                <span className="text-emerald-400 font-bold">ATIVO (1 uso)</span>
                              ) : (
                                <div className="text-red-300/80">
                                  USADO {cp.usedOrderId ? `· ${cp.usedOrderId}` : ''}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRevokeCoupon(cp)}
                              className="p-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-red-300 hover:text-white cursor-pointer"
                              title="Remover cupom"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Site / App Reviews Moderation */}
                <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">
                      Avaliações do Site &amp; Comentários ({reviews.length})
                    </h3>
                    <button
                      type="button"
                      disabled={moderatingReviews || reviews.length === 0}
                      onClick={handleModerateReviewsWithBot}
                      className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {moderatingReviews ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      Limpar Ofensivos (SHIGA BOT)
                    </button>
                  </div>
                  {reviewModerationNotice && (
                    <div className="p-2.5 rounded-lg bg-sky-950/70 border border-sky-700/60 text-xs text-sky-100">
                      {reviewModerationNotice}
                    </div>
                  )}
                  {reviews.length === 0 ? (
                    <div className="text-xs text-red-300/75 py-4">
                      Ainda não existem avaliações publicadas pelos clientes.
                    </div>
                  ) : (
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-3.5 rounded-xl bg-[#160407] border border-red-900/60 flex items-start justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-white">{rev.userName}</span>
                              <span className="text-amber-300 font-mono-tabular">
                                {'★'.repeat(rev.rating)}{'☆'.repeat(5 - rev.rating)} ({rev.rating}/5)
                              </span>
                              {rev.verifiedBuyer && (
                                <span className="text-[11px] text-emerald-400 font-semibold">
                                  Comprador Verificado
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-red-100/90 leading-relaxed">{rev.comment}</p>
                            <div className="text-[10px] text-red-300/60 font-mono-tabular">
                              {new Date(rev.createdAt).toLocaleString('pt-PT')}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={deletingReviewId === rev.id}
                            onClick={() => handleDeleteReview(rev.id)}
                            className="p-2 rounded-lg bg-red-950 hover:bg-red-900 text-red-300 hover:text-white shrink-0 cursor-pointer"
                            title="Apagar comentário"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'banidos' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Ban className="w-4 h-4 text-red-400" />
                Banir Cliente
              </h2>
              <p className="text-xs text-red-300/80">
                Clientes banidos não conseguem comprar nem falar com o SHIGA BOT. Lista visível só aqui no cantinho.
              </p>
              <form onSubmit={handleBanSubmit} className="space-y-3">
                <input
                  type="text"
                  required
                  value={banIdentifier}
                  onChange={(e) => setBanIdentifier(e.target.value)}
                  placeholder="Email ou UID Free Fire"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                />
                <input
                  type="text"
                  value={banReason}
                  onChange={(e) => setBanReason(e.target.value)}
                  placeholder="Motivo (ex: Comprovativo falso)"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold"
                >
                  Banir Agora
                </button>
              </form>

              {users.length > 0 && (
                <div className="pt-3 border-t border-red-900/60">
                  <div className="text-xs font-semibold text-red-300 mb-2">
                    Clientes registados ({users.length})
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                    {users.map((u) => (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 p-2 rounded bg-[#160407]"
                      >
                        <div className="truncate">
                          <span className="text-white font-medium">{u.name}</span>{' '}
                          <span className="text-red-300/70">({u.email})</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBanIdentifier(u.email)}
                          className="text-red-400 hover:text-red-200 shrink-0"
                        >
                          Selecionar
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 rounded-2xl bg-[#24070C] border border-red-900/60 p-5">
              <h2 className="text-base font-bold text-white mb-4">
                Lista Privada de Banidos ({banned.length})
              </h2>
              {banned.length === 0 ? (
                <div className="text-sm text-red-300/70 py-8 text-center">
                  Nenhum cliente banido.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {banned.map((b) => {
                    const isEditing = editingBanId === b.id;
                    return (
                      <div
                        key={b.id}
                        className="p-3.5 rounded-xl bg-[#160407] border border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        {isEditing ? (
                          <div className="flex-1 space-y-2">
                            <input
                              type="text"
                              value={editBanIdentifier}
                              onChange={(e) => setEditBanIdentifier(e.target.value)}
                              placeholder="Email ou UID Free Fire"
                              className="w-full px-3 py-1.5 rounded-lg bg-[#140406] border border-red-700/70 text-xs text-white focus:outline-none"
                            />
                            <input
                              type="text"
                              value={editBanReason}
                              onChange={(e) => setEditBanReason(e.target.value)}
                              placeholder="Motivo do banimento"
                              className="w-full px-3 py-1.5 rounded-lg bg-[#140406] border border-red-700/70 text-xs text-white focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="text-sm font-bold text-white font-mono-tabular">
                              {b.identifier}
                            </div>
                            <div className="text-xs text-red-300/80">
                              Motivo: {b.reason} · {new Date(b.bannedAt).toLocaleDateString('pt-PT')}
                            </div>
                          </div>
                        )}
                        <div className="flex items-center gap-2 shrink-0">
                          {isEditing ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSaveBanEdit(b.id)}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBanId(null)}
                                className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-xs text-red-200 cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBanId(b.id);
                                  setEditBanIdentifier(b.identifier);
                                  setEditBanReason(b.reason);
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#24070C] hover:bg-red-950 border border-red-800/70 text-xs text-red-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUnban(b.id)}
                                className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-xs text-red-200 flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Desbanir
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'seguranca' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-5">
              {/* Escudo Anti-Invasão & Firewall Ativo */}
              <div className="rounded-2xl bg-[#24070C] border border-emerald-700/60 p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      Escudo Anti-Invasão &amp; Firewall Ativo
                    </h2>
                    <p className="text-xs text-red-200/80 mt-1 leading-relaxed">
                      Proteção ativa contra invasores, ataques automáticos, força bruta e ficheiros falsos.
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-600/70 text-[10px] font-bold text-emerald-300 shrink-0">
                    ATIVO 24H
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-[#160407] border border-red-900/60">
                    <div className="text-[11px] text-red-300/80">Pedidos bloqueados</div>
                    <div className="text-lg font-bold text-white font-mono-tabular mt-0.5">
                      {securityStats?.blockedRequestsCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#160407] border border-red-900/60">
                    <div className="text-[11px] text-red-300/80">Ataques suspeitos</div>
                    <div className="text-lg font-bold text-amber-300 font-mono-tabular mt-0.5">
                      {securityStats?.suspiciousPayloadsBlocked ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#160407] border border-red-900/60">
                    <div className="text-[11px] text-red-300/80">Excessos de tráfego</div>
                    <div className="text-lg font-bold text-sky-300 font-mono-tabular mt-0.5">
                      {securityStats?.rateLimitedCount ?? 0}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#160407] border border-red-900/60">
                    <div className="text-[11px] text-red-300/80">Sessões do dono ativas</div>
                    <div className="text-lg font-bold text-emerald-300 font-mono-tabular mt-0.5">
                      {securityStats?.activeAdminSessionsCount ?? 1}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={revokingSessions}
                  onClick={handleRevokeOtherSessions}
                  className="w-full py-2.5 px-3 rounded-xl bg-red-900/80 hover:bg-red-800 border border-red-700/70 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  {revokingSessions ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4" />
                  )}
                  Encerrar Outras Sessões do Dono
                </button>

                <div className="pt-2 border-t border-red-900/50 space-y-2.5">
                  <div className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Ban className="w-3.5 h-3.5 text-red-400" />
                    IPs Bloqueados pelo Firewall ({blockedIps.length})
                  </div>
                  <form onSubmit={handleManualBlockIp} className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={manualBlockIpDraft}
                        onChange={(e) => setManualBlockIpDraft(e.target.value)}
                        placeholder="IP do invasor (ex: 192.168.1.50)"
                        className="px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-red-500"
                      />
                      <input
                        type="text"
                        value={manualBlockReasonDraft}
                        onChange={(e) => setManualBlockReasonDraft(e.target.value)}
                        placeholder="Motivo (opcional)"
                        className="px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={securitySaving || !manualBlockIpDraft.trim()}
                      className="w-full py-2 rounded-lg bg-red-700 hover:bg-red-600 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      Bloquear IP Agora
                    </button>
                  </form>

                  {blockedIps.length === 0 ? (
                    <div className="text-[11px] text-red-300/70">
                      Nenhum IP bloqueado neste momento. Invasores automáticos são bloqueados na hora.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {blockedIps.map((entry) => (
                        <div
                          key={entry.id}
                          className="p-2.5 rounded-lg bg-[#160407] border border-red-900/60 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white font-mono-tabular truncate">
                              {entry.ip}{' '}
                              {entry.autoBlocked && (
                                <span className="text-[10px] font-semibold text-amber-300">
                                  · Automático
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-red-300/80 truncate">{entry.reason}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleUnblockIp(entry.id)}
                            className="px-2 py-1 rounded bg-red-950 hover:bg-red-900 border border-red-800/70 text-[11px] text-red-100 shrink-0 cursor-pointer"
                          >
                            Desbloquear
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Alterar Palavra-passe / Senha do Dono */}
              <div className="rounded-2xl bg-[#24070C] border border-amber-700/60 p-5 space-y-4">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-amber-400" />
                    Alterar Palavra-passe / Senha do Dono
                  </h2>
                  <p className="text-xs text-red-200/80 mt-1 leading-relaxed">
                    Define uma nova palavra-passe definitiva para entrar no Cantinho do Dono. Fica guardada imediatamente no servidor.
                  </p>
                </div>

                {passwordManagedByEnv ? (
                  <div className="p-3.5 rounded-xl bg-amber-950/60 border border-amber-700/60 text-xs text-amber-100 leading-relaxed">
                    A palavra-passe está fixada na variável <strong>ADMIN_PASSWORD</strong> do servidor. Altera-a em Settings &gt; Secrets ou remove-a para gerir por aqui.
                  </div>
                ) : (
                  <form onSubmit={handleChangeOwnerPassword} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-red-200 mb-1">
                        Nova Palavra-passe / Senha (mín. 4 caracteres)
                      </label>
                      <div className="relative">
                        <input
                          type={changePassShow ? 'text' : 'password'}
                          name="shiga-admin-change-new"
                          required
                          minLength={4}
                          maxLength={128}
                          autoComplete="new-password"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          data-lpignore="true"
                          value={changePassNew}
                          onChange={(e) => setChangePassNew(e.target.value)}
                          placeholder="Escreve a nova palavra-passe"
                          className="w-full pl-3.5 pr-10 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setChangePassShow((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-red-300/70 hover:text-white cursor-pointer"
                          aria-label={changePassShow ? 'Ocultar senha' : 'Mostrar senha'}
                        >
                          {changePassShow ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-red-200 mb-1">
                        Confirmar Nova Palavra-passe
                      </label>
                      <input
                        type={changePassShow ? 'text' : 'password'}
                        name="shiga-admin-change-confirm"
                        required
                        minLength={4}
                        maxLength={128}
                        autoComplete="new-password"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        data-lpignore="true"
                        value={changePassConfirm}
                        onChange={(e) => setChangePassConfirm(e.target.value)}
                        placeholder="Repete exatamente a nova palavra-passe"
                        className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {changePassError && (
                      <div className="p-3 rounded-lg bg-red-950 border border-red-500 text-xs text-red-100 leading-relaxed">
                        {changePassError}
                      </div>
                    )}

                    {changePassStatus && (
                      <div className="p-3 rounded-lg bg-emerald-950/70 border border-emerald-600 text-xs text-emerald-100 leading-relaxed">
                        {changePassStatus}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={changePassSaving}
                      className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {changePassSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      Guardar Nova Palavra-passe
                    </button>
                  </form>
                )}
              </div>

              <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <BellRing className="w-4 h-4 text-amber-400" />
                      Alertas Automáticos de Invasão
                    </h2>
                    <p className="text-xs text-red-300/80 mt-1 leading-relaxed">
                      Toda a tentativa de entrada não autorizada no /admin é registada com IP, conta e hora.
                    </p>
                  </div>
                </div>

              <div className="p-3.5 rounded-xl bg-[#160407] border border-red-900/60 space-y-2.5">
                <div className="text-xs font-semibold text-white">
                  Notificações no Dispositivo (PC / Telefone & PWA)
                </div>
                <p className="text-[11px] text-red-200/80 leading-relaxed">
                  Estado atual:{' '}
                  <strong className={notifPermission === 'granted' ? 'text-emerald-400' : 'text-amber-300'}>
                    {notifPermission === 'granted'
                      ? 'Ativadas'
                      : notifPermission === 'denied'
                        ? 'Bloqueadas no navegador'
                        : 'Aguardando ativação'}
                  </strong>
                  . Todos os alertas ficam guardados offline no cofre local e na tua nuvem Google Drive.
                </p>
                <div className="flex flex-wrap gap-2">
                  {notifPermission !== 'granted' && (
                    <button
                      type="button"
                      onClick={handleRequestDeviceNotifications}
                      className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      Ativar Notificações no Dispositivo
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={securitySaving}
                    onClick={handleTriggerTestAlert}
                    className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Radio className="w-3.5 h-3.5" />
                    Testar Alerta Agora
                  </button>
                </div>
              </div>

              <form onSubmit={handleSaveSecurityConfig} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-red-200 mb-1">
                    WhatsApp / SMS do Dono
                  </label>
                  <input
                    type="text"
                    value={alertWhatsappDraft}
                    onChange={(e) => setAlertWhatsappDraft(e.target.value)}
                    placeholder="244930548984"
                    className="w-full px-3.5 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular focus:outline-none focus:border-red-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-red-200 mb-1">
                    Gmail para Alertas de Segurança
                  </label>
                  <input
                    type="email"
                    value={alertEmailDraft}
                    onChange={(e) => setAlertEmailDraft(e.target.value)}
                    placeholder="pedroekson@gmail.com"
                    className="w-full px-3.5 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#160407] border border-emerald-900/60 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-300">
                      WhatsApp Automático 24h (CallMeBot)
                    </span>
                    <span className="text-[10px] font-semibold text-white">
                      {securityAlertConfig.callmebotApiKeySet ? 'ATIVO' : 'OPCIONAL'}
                    </span>
                  </div>
                  <p className="text-[11px] text-red-200/80 leading-relaxed">
                    Para o servidor enviar WhatsApp automático para <strong>+{alertWhatsappDraft || OWNER_DEFAULT_WHATSAPP}</strong> mesmo com o site fechado: envia <em>"I allow callmebot to send me messages"</em> no WhatsApp oficial do CallMeBot (+34 644 71 98 39) e cola abaixo a chave (apikey) recebida.
                  </p>
                  <input
                    type="password"
                    value={callmebotApiKeyDraft}
                    onChange={(e) => setCallmebotApiKeyDraft(e.target.value)}
                    placeholder={
                      securityAlertConfig.callmebotApiKeySet
                        ? 'Chave guardada (escreve nova para substituir)'
                        : 'Cola aqui o apikey do CallMeBot'
                    }
                    className="w-full px-3 py-2 rounded-lg bg-[#120305] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-emerald-500"
                  />
                  {securityAlertConfig.callmebotApiKeySet && (
                    <button
                      type="button"
                      onClick={handleClearCallmebotKey}
                      className="text-[11px] text-red-300 hover:text-white underline cursor-pointer"
                    >
                      Remover chave WhatsApp automática
                    </button>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[#160407] border border-sky-900/60 space-y-2">
                  <div className="text-xs font-semibold text-sky-300">
                    Push Instantâneo no Telefone / Offline (ntfy.sh)
                  </div>
                  <p className="text-[11px] text-red-200/80 leading-relaxed">
                    Instala a app gratuita <strong>ntfy</strong> no telefone, cria um canal privado (ex: <em>shigarak-pedro-930</em>) e guarda aqui para receber alerta imediato mesmo com a loja fechada.
                  </p>
                  <input
                    type="text"
                    value={ntfyTopicDraft}
                    onChange={(e) => setNtfyTopicDraft(e.target.value)}
                    placeholder="Ex: shigarak-alerta-pedro930"
                    className="w-full px-3 py-2 rounded-lg bg-[#120305] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-sky-500"
                  />
                </div>

                {securityStatus && (
                  <div className="p-3 rounded-lg bg-emerald-950/70 border border-emerald-700 text-xs text-emerald-100 leading-relaxed">
                    {securityStatus}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={securitySaving}
                  className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Guardar Alertas de Segurança
                </button>
              </form>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Registo de Tentativas de Invasão ({securityAlerts.length})
                  </h2>
                  <p className="text-xs text-red-300/80 mt-0.5">
                    Histórico permanente sincronizado na nuvem e no cofre offline.
                  </p>
                </div>
                {securityAlerts.some((a) => !a.read) && (
                  <button
                    type="button"
                    onClick={() => handleMarkAlertsRead()}
                    className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-xs text-red-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Marcar todos como lidos
                  </button>
                )}
              </div>

              {securityAlerts.length === 0 ? (
                <div className="p-10 rounded-xl bg-[#160407] border border-red-900/50 text-center space-y-2">
                  <ShieldCheck className="w-8 h-8 text-emerald-400 mx-auto" />
                  <div className="text-sm font-semibold text-white">
                    Nenhuma tentativa de invasão detetada até agora
                  </div>
                  <p className="text-xs text-red-300/80">
                    Sempre que alguém errar a senha do dono, tentar entrar com outro Google ou testar rotas restritas, aparece aqui imediatamente.
                  </p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[680px] overflow-y-auto pr-1">
                  {securityAlerts.map((alert) => {
                    const waDigits = (securityAlertConfig.alertWhatsapp || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, '');
                    const shareText = buildAlertShareText(alert);
                    return (
                      <div
                        key={alert.id}
                        className={`rounded-xl p-4 border space-y-3 ${
                          !alert.read
                            ? 'bg-[#2E080F] border-red-500/80'
                            : 'bg-[#160407] border-red-900/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  alert.severity === 'CRÍTICO'
                                    ? 'bg-red-600 text-white'
                                    : 'bg-amber-700 text-white'
                                }`}
                              >
                                {alert.severity}
                              </span>
                              <span className="text-sm font-bold text-white">{alert.title}</span>
                              {!alert.read && (
                                <span className="text-[10px] font-bold text-amber-300">NOVO</span>
                              )}
                            </div>
                            <p className="text-xs text-red-100/90 leading-relaxed">
                              {alert.details}
                            </p>
                          </div>
                          <span className="text-[11px] text-red-300/70 font-mono-tabular shrink-0">
                            {new Date(alert.createdAt).toLocaleString('pt-PT')}
                          </span>
                        </div>

                        <div className="text-[11px] text-red-300/80 font-mono-tabular flex flex-wrap gap-x-4 gap-y-1">
                          <span>IP: {alert.ip}</span>
                          {alert.attemptedEmail && <span>Email: {alert.attemptedEmail}</span>}
                          <span>Rota: {alert.endpoint}</span>
                        </div>

                        {alert.autoDispatch && (
                          <div className="text-[11px] text-emerald-300/90 flex flex-wrap gap-x-3 gap-y-1">
                            {alert.autoDispatch.whatsappApiNote && (
                              <span>WhatsApp API: {alert.autoDispatch.whatsappApiNote}</span>
                            )}
                            {alert.autoDispatch.ntfyNote && (
                              <span>Push ntfy: {alert.autoDispatch.ntfyNote}</span>
                            )}
                            {alert.autoDispatch.emailApiNote && (
                              <span>Email API: {alert.autoDispatch.emailApiNote}</span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => requestSendAlertViaGmail(alert)}
                            className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            {alert.gmailSent ? 'Reenviar Gmail' : 'Enviar Gmail'}
                          </button>
                          <a
                            href={`https://wa.me/${waDigits}?text=${encodeURIComponent(shareText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            WhatsApp (+{waDigits})
                          </a>
                          <a
                            href={`sms:+${waDigits}?body=${encodeURIComponent(shareText)}`}
                            className="px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white text-xs font-semibold flex items-center gap-1.5"
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            SMS Offline
                          </a>
                          <button
                            type="button"
                            onClick={() => handleBanFromSecurityAlert(alert)}
                            className="px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Banir Invasor
                          </button>
                          {!alert.read && (
                            <button
                              type="button"
                              onClick={() => handleMarkAlertsRead(alert.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 text-xs text-red-200 cursor-pointer"
                            >
                              Marcar lido
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'produtos' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Gestão de Produtos & Preços
                  </h2>
                  <p className="text-xs text-red-200/75 mt-0.5">
                    Adiciona pacotes, muda o nome, ajusta preço antigo/novo ou aplica desconto em %
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddProduct((v) => !v)}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  {showAddProduct ? 'Fechar Formulário' : 'Adicionar Produto'}
                </button>
              </div>

              {productStatus && (
                <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-700 text-xs text-emerald-100">
                  {productStatus}
                </div>
              )}

              {showAddProduct && (
                <form
                  onSubmit={handleCreateProduct}
                  className="p-4 rounded-xl bg-[#160407] border border-red-800/70 space-y-3"
                >
                  <div className="text-sm font-bold text-white">Novo Produto na SHIGARAK SHOP</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Nome do Produto</label>
                      <input
                        type="text"
                        required
                        value={newProdName}
                        onChange={(e) => setNewProdName(e.target.value)}
                        placeholder="Ex: 1060 Diamantes Free Fire"
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Preço Novo (Kz)</label>
                      <input
                        type="number"
                        required
                        min={100}
                        value={newProdPrice}
                        onChange={(e) => setNewProdPrice(e.target.value)}
                        placeholder="8500"
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Preço Antigo / Mercado (Kz)</label>
                      <input
                        type="number"
                        min={100}
                        value={newProdOldPrice}
                        onChange={(e) => setNewProdOldPrice(e.target.value)}
                        placeholder="10000"
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Separador da Loja</label>
                      <select
                        value={newProdTab}
                        onChange={(e) => setNewProdTab(e.target.value as 'COMPRAR' | 'EVENTO')}
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      >
                        <option value="COMPRAR">COMPRAR</option>
                        <option value="EVENTO">EVENTO</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Categoria</label>
                      <select
                        value={newProdCategory}
                        onChange={(e) =>
                          setNewProdCategory(e.target.value as 'diamantes' | 'assinatura' | 'evento')
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      >
                        <option value="diamantes">Diamantes</option>
                        <option value="assinatura">Assinatura / Passe</option>
                        <option value="evento">Evento</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Etiqueta Bónus (opcional)</label>
                      <input
                        type="text"
                        value={newProdBonus}
                        onChange={(e) => setNewProdBonus(e.target.value)}
                        placeholder="Ex: + 106 bónus"
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Descrição curta</label>
                      <input
                        type="text"
                        value={newProdDesc}
                        onChange={(e) => setNewProdDesc(e.target.value)}
                        placeholder="Entrega rápida direta no UID via WhatsApp."
                        className="w-full px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-3 sm:pt-4">
                      <select
                        value={newProdImageType}
                        onChange={(e) => setNewProdImageType(e.target.value as 'diamonds' | 'pass')}
                        className="px-3 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white"
                      >
                        <option value="diamonds">Ícone: Diamantes</option>
                        <option value="pass">Ícone: Passe / Cartão</option>
                      </select>
                      <input
                        ref={newProdImgInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleProductImagePick(e, 'new')}
                      />
                      <button
                        type="button"
                        onClick={() => newProdImgInputRef.current?.click()}
                        className="px-3 py-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-xs text-red-100 flex items-center gap-1.5 cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        {newProdUpload ? 'Trocar Foto' : 'Enviar Foto'}
                      </button>
                      {newProdUpload && (
                        <img
                          src={newProdUpload.previewUrl}
                          alt="Pré-visualização"
                          className="w-9 h-9 rounded-lg object-cover border border-white/20"
                        />
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowAddProduct(false)}
                      className="px-4 py-2 rounded-lg bg-red-950 hover:bg-red-900 text-xs text-red-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={productSaving}
                      className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      {productSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      Publicar Produto
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {products.map((p) => {
                  const soldQty = orders.filter(
                    (o) => o.productId === p.id && o.status === 'VENDIDA'
                  ).length;
                  const pct =
                    p.achigamePriceKz > p.priceKz
                      ? Math.round(((p.achigamePriceKz - p.priceKz) / p.achigamePriceKz) * 100)
                      : 0;
                  const isRenaming = renamingProductId === p.id;

                  return (
                    <div
                      key={p.id}
                      className="p-4 rounded-xl bg-[#160407] border border-red-900/60 space-y-3"
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={resolveProductImageUrl(p)}
                          alt={p.name}
                          className="w-14 h-14 rounded-xl object-cover border border-red-800/50 bg-[#24070C] shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            {isRenaming ? (
                              <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                <input
                                  type="text"
                                  value={renameDrafts[p.id] ?? p.name}
                                  onChange={(e) =>
                                    setRenameDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                                  }
                                  className="flex-1 min-w-0 px-2.5 py-1 rounded-lg bg-[#24070C] border border-red-600 text-xs text-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRenameProduct(p.id)}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  OK
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRenamingProductId(null)}
                                  className="px-2 py-1 rounded-lg bg-red-950 text-red-200 text-[11px] cursor-pointer"
                                >
                                  X
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="text-sm font-bold text-white truncate">{p.name}</div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenameDrafts((prev) => ({ ...prev, [p.id]: p.name }));
                                    setRenamingProductId(p.id);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-[11px] font-semibold text-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Mudar Nome
                                </button>
                              </>
                            )}
                          </div>

                          <div className="text-xs text-red-200/80 font-mono-tabular flex flex-wrap items-center gap-1.5">
                            <span className="text-sky-300 font-bold">
                              {p.priceKz.toLocaleString('pt-PT')} Kz
                            </span>
                            {p.achigamePriceKz > p.priceKz && (
                              <span className="line-through text-red-300/60">
                                {p.achigamePriceKz.toLocaleString('pt-PT')} Kz
                              </span>
                            )}
                            {pct > 0 && <span className="text-emerald-400">(-{pct}%)</span>}
                            <span className="text-red-300/60">· {soldQty} vendas</span>
                          </div>
                        </div>
                      </div>

                      <div className="p-3 rounded-xl bg-[#1F060A] border border-red-900/50 space-y-2.5">
                        <div className="grid grid-cols-2 gap-2">
                          <label className="flex items-center gap-2 bg-[#140406] border border-red-900/60 rounded-lg px-2.5 py-1.5">
                            <span className="text-[11px] text-red-300/80 whitespace-nowrap shrink-0">Antigo</span>
                            <input
                              type="number"
                              min={100}
                              value={oldPriceDrafts[p.id] ?? p.achigamePriceKz}
                              onChange={(e) =>
                                setOldPriceDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: Number(e.target.value),
                                }))
                              }
                              className="w-full bg-transparent text-xs text-white font-mono-tabular focus:outline-none"
                            />
                          </label>
                          <label className="flex items-center gap-2 bg-[#140406] border border-red-900/60 rounded-lg px-2.5 py-1.5">
                            <span className="text-[11px] text-sky-300 font-semibold whitespace-nowrap shrink-0">Novo Kz</span>
                            <input
                              type="number"
                              min={100}
                              value={priceDrafts[p.id] ?? p.priceKz}
                              onChange={(e) =>
                                setPriceDrafts((prev) => ({
                                  ...prev,
                                  [p.id]: Number(e.target.value),
                                }))
                              }
                              className="w-full bg-transparent text-xs text-white font-mono-tabular focus:outline-none"
                            />
                          </label>
                        </div>

                        <button
                          type="button"
                          disabled={productSaving}
                          onClick={() => handleSaveProductPrices(p.id)}
                          className="w-full sm:w-auto px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          Guardar Preços
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 bg-[#1F060A] border border-red-900/60 rounded-lg p-1">
                          <span className="text-[11px] text-red-300 px-1.5">-%</span>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            value={discountDrafts[p.id] ?? pct}
                            onChange={(e) =>
                              setDiscountDrafts((prev) => ({
                                ...prev,
                                [p.id]: Number(e.target.value),
                              }))
                            }
                            className="w-12 bg-[#140406] rounded px-2 py-1 text-xs text-white font-mono-tabular text-center focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={productSaving}
                            onClick={() => handleApplyDiscountPercent(p.id)}
                            className="px-2.5 py-1 rounded-md bg-red-950 hover:bg-red-900 border border-red-700/70 text-[11px] font-semibold text-red-100 whitespace-nowrap cursor-pointer"
                          >
                            Aplicar %
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            value={p.tab}
                            onChange={(e) =>
                              handleUpdateProductTab(p.id, e.target.value as 'COMPRAR' | 'EVENTO')
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#1F060A] border border-red-900/60 text-xs text-white focus:outline-none"
                          >
                            <option value="COMPRAR">Aba: COMPRAR</option>
                            <option value="EVENTO">Aba: EVENTO</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProduct({ ...p });
                              setEditProdUpload(null);
                              setEditClearCustomImage(false);
                            }}
                            className="p-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-red-100 cursor-pointer"
                            title="Editar detalhes e foto"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProduct(p)}
                            className="p-2 rounded-lg bg-red-950 hover:bg-red-800 border border-red-700/70 text-red-300 hover:text-white cursor-pointer"
                            title="Apagar produto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {editingProduct && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
                <form
                  onSubmit={handleSaveEditedProduct}
                  className="w-full max-w-lg rounded-2xl bg-[#24070C] border border-red-700/70 shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-bold text-white">Editar Produto</h3>
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className="p-1 text-red-300 hover:text-white rounded-lg"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs text-red-200 mb-1">Nome Completo</label>
                      <input
                        type="text"
                        required
                        value={editingProduct.name}
                        onChange={(e) =>
                          setEditingProduct((prev) =>
                            prev ? { ...prev, name: e.target.value, shortLabel: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-red-200 mb-1">Descrição</label>
                      <textarea
                        rows={2}
                        value={editingProduct.description}
                        onChange={(e) =>
                          setEditingProduct((prev) =>
                            prev ? { ...prev, description: e.target.value } : prev
                          )
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-red-200 mb-1">Etiqueta Bónus</label>
                        <input
                          type="text"
                          value={editingProduct.bonusText || ''}
                          onChange={(e) =>
                            setEditingProduct((prev) =>
                              prev ? { ...prev, bonusText: e.target.value } : prev
                            )
                          }
                          placeholder="+ bónus"
                          className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-red-200 mb-1">Categoria</label>
                        <select
                          value={editingProduct.category}
                          onChange={(e) =>
                            setEditingProduct((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    category: e.target.value as 'diamantes' | 'assinatura' | 'evento',
                                  }
                                : prev
                            )
                          }
                          className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                        >
                          <option value="diamantes">Diamantes</option>
                          <option value="assinatura">Assinatura</option>
                          <option value="evento">Evento</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-2 text-xs text-red-100 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingProduct.isBestSeller)}
                          onChange={(e) =>
                            setEditingProduct((prev) =>
                              prev ? { ...prev, isBestSeller: e.target.checked } : prev
                            )
                          }
                        />
                        Destacar como Mais Vendido
                      </label>
                    </div>

                    <div className="p-3 rounded-xl bg-[#160407] border border-red-900/60 flex flex-wrap items-center gap-3">
                      <img
                        src={editProdUpload?.previewUrl || resolveProductImageUrl(editingProduct)}
                        alt={editingProduct.name}
                        className="w-12 h-12 rounded-lg object-cover border border-white/15"
                      />
                      <input
                        ref={editProdImgInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleProductImagePick(e, 'edit')}
                      />
                      <button
                        type="button"
                        onClick={() => editProdImgInputRef.current?.click()}
                        className="px-3 py-1.5 rounded-lg bg-red-950 hover:bg-red-900 border border-red-800/70 text-xs text-red-100 cursor-pointer"
                      >
                        Trocar Imagem
                      </button>
                      {editingProduct.customImageUrl && !editClearCustomImage && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditClearCustomImage(true);
                            setEditProdUpload(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-red-950/60 hover:bg-red-900 text-xs text-amber-300 cursor-pointer"
                        >
                          Usar Imagem Padrão
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingProduct(null)}
                      className="px-4 py-2 rounded-lg bg-red-950 hover:bg-red-900 text-xs text-red-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      disabled={productSaving}
                      className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                    >
                      Guardar Alterações
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'banner' && (() => {
          const isEditingStore = bannerStudioTarget === 'store';
          const activeDraft = isEditingStore ? storeBannerDraft : bannerDraft;
          const activeUpload = isEditingStore ? storeBannerUploadImage : bannerUploadImage;
          const activePrompt = isEditingStore ? storeBannerPrompt : bannerEventPrompt;
          const activeAiLoading = isEditingStore ? storeBannerAiLoading : bannerAiLoading;
          const activeSaving = isEditingStore ? storeBannerSaving : bannerSaving;
          const activeStatus = isEditingStore ? storeBannerStatus : bannerStatus;
          const previewImageSrc =
            activeUpload?.previewUrl || resolveBannerImageUrl(activeDraft.imageUrl);

          const updateActiveDraft = (updater: (prev: StoreBannerConfig) => StoreBannerConfig) => {
            if (isEditingStore) {
              setStoreBannerDraft(updater);
            } else {
              setBannerDraft(updater);
            }
          };

          const holidayPresets = BANNER_PRESET_CAMPAIGNS.filter((p) => p.category === 'feriado');
          const eventPresets = BANNER_PRESET_CAMPAIGNS.filter((p) => p.category === 'evento');
          const storePresets = BANNER_PRESET_CAMPAIGNS.filter((p) => p.category === 'loja');

          return (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-5">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-red-400" />
                      Banners da Loja & Eventos (Feriados + Galeria)
                    </h2>
                    <p className="text-xs text-red-200/75 mt-0.5">
                      Personaliza os 2 banners no topo da loja: Imagem da Loja + Banner de Eventos e Feriados
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeDraft.enabled}
                      onChange={(e) =>
                        updateActiveDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                    />
                    Banner Visível
                  </label>
                </div>

                {/* Switch between Banner da Loja vs Banner de Evento */}
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#140406] border border-red-900/70">
                  <button
                    type="button"
                    onClick={() => setBannerStudioTarget('event')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      !isEditingStore
                        ? 'bg-red-600 text-white shadow'
                        : 'text-red-200/80 hover:text-white'
                    }`}
                  >
                    🎄 Banner do Evento (Natal / Feriados)
                  </button>
                  <button
                    type="button"
                    onClick={() => setBannerStudioTarget('store')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      isEditingStore
                        ? 'bg-sky-600 text-white shadow'
                        : 'text-red-200/80 hover:text-white'
                    }`}
                  >
                    🛡️ Banner Principal da Loja
                  </button>
                </div>

                {/* Live Hero Banner Preview */}
                <div className="relative rounded-2xl overflow-hidden border border-red-800/70 bg-[#120305] min-h-[210px] flex items-end">
                  <img
                    src={previewImageSrc}
                    alt={activeDraft.title}
                    className="absolute inset-0 w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="absolute inset-0"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(14,3,5,0.22) 0%, rgba(14,3,5,0.68) 45%, rgba(12,3,5,0.94) 100%)',
                    }}
                  />
                  <div className="relative z-10 p-5 max-w-lg space-y-2">
                    <span className="inline-block px-2.5 py-1 rounded bg-red-600/90 text-[10px] font-bold tracking-wider text-white uppercase">
                      {activeDraft.badge || 'SHIGARAK SHOP'}
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold text-white leading-snug text-balance">
                      {activeDraft.title}
                    </h3>
                    <p className="text-xs text-red-100/85 leading-relaxed line-clamp-3">
                      {activeDraft.subtitle}
                    </p>
                    <div className="pt-1">
                      <span className="inline-block px-3.5 py-1.5 rounded-lg bg-red-600 text-xs font-semibold text-white">
                        {activeDraft.ctaText || 'Ver Ofertas'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Gallery Upload + AI Copy Generator */}
                <div className="p-4 rounded-xl bg-[#160407] border border-red-800/60 space-y-3">
                  <input
                    ref={bannerImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleBannerFileChange}
                  />
                  <input
                    ref={storeBannerImgInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleStoreBannerFileChange}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        isEditingStore
                          ? storeBannerImgInputRef.current?.click()
                          : bannerImgInputRef.current?.click()
                      }
                      className="px-3.5 py-2 rounded-lg bg-red-950 hover:bg-red-900 border border-red-700/70 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 text-sky-300" />
                      {activeUpload
                        ? 'Trocar Foto da Galeria'
                        : 'Adicionar Banner da Galeria / Telefone'}
                    </button>
                    {activeUpload && (
                      <button
                        type="button"
                        onClick={() =>
                          isEditingStore
                            ? setStoreBannerUploadImage(null)
                            : setBannerUploadImage(null)
                        }
                        className="px-3 py-2 rounded-lg bg-red-950/60 text-xs text-amber-300 cursor-pointer"
                      >
                        Cancelar Upload
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={activePrompt}
                      onChange={(e) =>
                        isEditingStore
                          ? setStoreBannerPrompt(e.target.value)
                          : setBannerEventPrompt(e.target.value)
                      }
                      placeholder={
                        isEditingStore
                          ? 'Tema da loja (ex: Entrega em segundos via UID)'
                          : 'Tema ou feriado (ex: Natal Free Fire, Ano Novo, Dia da Independência)'
                      }
                      className="flex-1 px-3.5 py-2 rounded-lg bg-[#24070C] border border-red-800/70 text-xs text-white placeholder:text-red-300/40 focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="button"
                      disabled={activeAiLoading}
                      onClick={() =>
                        isEditingStore
                          ? void handleGenerateStoreBannerText()
                          : void handleGenerateBannerText()
                      }
                      className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {activeAiLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      Gerar Texto com IA
                    </button>
                  </div>
                </div>

                {/* Editable Banner Fields */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (isEditingStore) {
                      void saveStoreBannerPayload(storeBannerDraft, storeBannerUploadImage);
                    } else {
                      void saveBannerPayload(bannerDraft, bannerUploadImage);
                    }
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Etiqueta Superior</label>
                      <input
                        type="text"
                        value={activeDraft.badge}
                        onChange={(e) =>
                          updateActiveDraft((prev) => ({ ...prev, badge: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Nome Curto (Etiqueta)</label>
                      <input
                        type="text"
                        value={activeDraft.eventTag || ''}
                        onChange={(e) =>
                          updateActiveDraft((prev) => ({ ...prev, eventTag: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-red-200 mb-1">Título Principal do Banner</label>
                    <input
                      type="text"
                      required
                      value={activeDraft.title}
                      onChange={(e) =>
                        updateActiveDraft((prev) => ({ ...prev, title: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-red-200 mb-1">Descrição</label>
                    <textarea
                      rows={2}
                      value={activeDraft.subtitle}
                      onChange={(e) =>
                        updateActiveDraft((prev) => ({ ...prev, subtitle: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Texto do Botão</label>
                      <input
                        type="text"
                        value={activeDraft.ctaText}
                        onChange={(e) =>
                          updateActiveDraft((prev) => ({ ...prev, ctaText: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-red-200 mb-1">Ao clicar abrir aba:</label>
                      <select
                        value={activeDraft.targetTab}
                        onChange={(e) =>
                          updateActiveDraft((prev) => ({
                            ...prev,
                            targetTab: e.target.value as 'COMPRAR' | 'EVENTO',
                          }))
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white"
                      >
                        <option value="EVENTO">EVENTO</option>
                        <option value="COMPRAR">COMPRAR</option>
                      </select>
                    </div>
                  </div>

                  {activeStatus && (
                    <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-700 text-xs text-emerald-100">
                      {activeStatus}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={activeSaving}
                    className={`w-full py-2.5 rounded-xl disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                      isEditingStore
                        ? 'bg-sky-600 hover:bg-sky-500'
                        : 'bg-red-600 hover:bg-red-500'
                    }`}
                  >
                    {activeSaving ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Save className="w-4 h-4" />
                    )}
                    {isEditingStore ? 'Guardar Banner da Loja' : 'Guardar Banner de Evento'}
                  </button>
                </form>
              </div>

              {/* Categorized Holiday, Event, Store & Custom Presets */}
              <div className="lg:col-span-5 rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4 max-h-[880px] overflow-y-auto">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Todos os Feriados, Eventos & Banners da Loja
                  </h3>
                  <p className="text-xs text-red-200/75 mt-0.5">
                    Clica num feriado ou campanha para aplicar na hora, ou cria outro banner com foto da tua galeria
                  </p>
                </div>

                {/* Custom / Gallery Shortcut */}
                <button
                  type="button"
                  onClick={() => {
                    updateActiveDraft((prev) => ({
                      ...prev,
                      badge: isEditingStore ? 'SHIGARAK SHOP · PERSONALIZADO' : 'EVENTO ESPECIAL · SHIGARAK',
                      eventTag: 'Personalizado',
                    }));
                    if (isEditingStore) {
                      storeBannerImgInputRef.current?.click();
                    } else {
                      bannerImgInputRef.current?.click();
                    }
                  }}
                  className="w-full p-3.5 rounded-xl bg-sky-950/70 hover:bg-sky-900/80 border border-sky-600/70 text-left flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <ImagePlus className="w-4 h-4 text-sky-300" />
                      Outro Banner Personalizado (Galeria + IA)
                    </div>
                    <div className="text-[11px] text-sky-200/80 mt-0.5">
                      Escolhe qualquer foto do teu telefone e cria um banner único
                    </div>
                  </div>
                </button>

                {/* Holidays Section */}
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Todos os Feriados (Natal, Ano Novo & Datas Festivas)
                  </div>
                  <div className="space-y-2">
                    {holidayPresets.map((preset) => {
                      const active =
                        !isEditingStore &&
                        bannerDraft.imageUrl === preset.imageUrl &&
                        bannerDraft.title === preset.title;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={bannerSaving}
                          onClick={() => handleApplyBannerPreset(preset)}
                          className={`w-full text-left rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                            active
                              ? 'border-red-500 ring-2 ring-red-500/40'
                              : 'border-red-900/70 hover:border-red-500/70'
                          }`}
                        >
                          <div className="relative h-20 w-full bg-[#120305] flex items-end">
                            <img
                              src={resolveBannerImageUrl(preset.imageUrl)}
                              alt={preset.label}
                              className="absolute inset-0 w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(90deg, rgba(15,3,5,0.92) 0%, rgba(15,3,5,0.45) 100%)',
                              }}
                            />
                            <div className="relative z-10 p-2.5">
                              <div className="text-xs font-bold text-white">{preset.label}</div>
                              <div className="text-[11px] text-red-200/80 line-clamp-1">{preset.title}</div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Store Events */}
                <div className="space-y-2 pt-2 border-t border-red-900/50">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-red-300">
                    Eventos de Free Fire & Roletas
                  </div>
                  <div className="space-y-2">
                    {eventPresets.map((preset) => {
                      const active =
                        !isEditingStore &&
                        bannerDraft.imageUrl === preset.imageUrl &&
                        bannerDraft.title === preset.title;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={bannerSaving}
                          onClick={() => handleApplyBannerPreset(preset)}
                          className={`w-full text-left rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                            active
                              ? 'border-red-500 ring-2 ring-red-500/40'
                              : 'border-red-900/70 hover:border-red-500/70'
                          }`}
                        >
                          <div className="relative h-20 w-full bg-[#120305] flex items-end">
                            <img
                              src={resolveBannerImageUrl(preset.imageUrl)}
                              alt={preset.label}
                              className="absolute inset-0 w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(90deg, rgba(15,3,5,0.92) 0%, rgba(15,3,5,0.45) 100%)',
                              }}
                            />
                            <div className="relative z-10 p-2.5">
                              <div className="text-xs font-bold text-white">{preset.label}</div>
                              <div className="text-[11px] text-red-200/80 line-clamp-1">{preset.title}</div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Main Store Banners */}
                <div className="space-y-2 pt-2 border-t border-red-900/50">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    Banners da Loja (SHIGARAK SHOP)
                  </div>
                  <div className="space-y-2">
                    {storePresets.map((preset) => {
                      const active =
                        isEditingStore &&
                        storeBannerDraft.imageUrl === preset.imageUrl &&
                        storeBannerDraft.title === preset.title;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          disabled={storeBannerSaving}
                          onClick={() => handleApplyBannerPreset(preset)}
                          className={`w-full text-left rounded-xl overflow-hidden border transition-colors cursor-pointer ${
                            active
                              ? 'border-sky-500 ring-2 ring-sky-500/40'
                              : 'border-red-900/70 hover:border-sky-500/70'
                          }`}
                        >
                          <div className="relative h-20 w-full bg-[#120305] flex items-end">
                            <img
                              src={resolveBannerImageUrl(preset.imageUrl)}
                              alt={preset.label}
                              className="absolute inset-0 w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(90deg, rgba(10,16,32,0.92) 0%, rgba(10,16,32,0.45) 100%)',
                              }}
                            />
                            <div className="relative z-10 p-2.5">
                              <div className="text-xs font-bold text-white">{preset.label}</div>
                              <div className="text-[11px] text-sky-200/80 line-clamp-1">{preset.title}</div>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {activeTab === 'config' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-2xl bg-[#24070C] border border-red-900/60 p-6 space-y-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  Dados do Dono (WhatsApp, Multicaixa Express & IBAN)
                </h2>
                <p className="text-xs text-red-300/80 mt-1">
                  O IBAN só é exibido aos clientes dentro do checkout e na mensagem automática de WhatsApp — nunca na página inicial.
                </p>
              </div>
              <form onSubmit={handleSaveConfig} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-red-200 mb-1.5">
                    WhatsApp do Dono (com código do país, ex: 2449XXXXXXXX)
                  </label>
                  <input
                    type="text"
                    value={whatsappNumber}
                    onChange={(e) => setWhatsappNumber(e.target.value)}
                    placeholder="2449XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-red-200 mb-1.5">
                    Multicaixa Express
                  </label>
                  <input
                    type="text"
                    value={multicaixaNumber}
                    onChange={(e) => setMulticaixaNumber(e.target.value)}
                    placeholder="9XXXXXXXX"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular focus:outline-none focus:border-red-500"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-red-200 mb-1.5">
                      Banco
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Banco BAI"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-red-200 mb-1.5">
                      Número de Conta Bancária
                    </label>
                    <input
                      type="text"
                      value={bankAccountNumber}
                      onChange={(e) => setBankAccountNumber(e.target.value)}
                      placeholder="28769595210001"
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular focus:outline-none focus:border-red-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-red-200 mb-1.5">
                    IBAN Banco BAI (mostrado apenas no checkout e WhatsApp)
                  </label>
                  <input
                    type="text"
                    value={iban}
                    onChange={(e) => setIban(e.target.value)}
                    placeholder="AO06 ..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#140406] border border-red-800/70 text-sm text-white font-mono-tabular focus:outline-none focus:border-red-500"
                  />
                </div>

                {/* Câmbio & Proteção contra Taxas Bancárias Internacionais */}
                {(() => {
                  const previewFx = sanitizeCurrencyConfig({
                    usdRateKz: Number(usdRateDraft.replace(',', '.')),
                    eurRateKz: Number(eurRateDraft.replace(',', '.')),
                    brlRateKz: Number(brlRateDraft.replace(',', '.')),
                    mznRateKz: Number(mznRateDraft.replace(',', '.')),
                    internationalFeePercent: Number(intlFeeDraft.replace(',', '.')),
                  });
                  return (
                    <div className="pt-4 border-t border-red-900/60 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-white flex items-center gap-2">
                            <Coins className="w-4 h-4 text-amber-400" />
                            Câmbio & Proteção de Taxas Bancárias (Principal em Kz)
                          </div>
                          <p className="text-[11px] text-red-200/80 mt-0.5 leading-relaxed">
                            Evita ficar a dever ao banco nos depósitos internacionais: cada moeda estrangeira converte pelo câmbio real mais uma margem automática de proteção.
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-red-200 mb-1">
                            1 USD em Kz
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={100}
                            max={10000}
                            value={usdRateDraft}
                            onChange={(e) => setUsdRateDraft(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-red-200 mb-1">
                            1 EUR (€) em Kz
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={100}
                            max={10000}
                            value={eurRateDraft}
                            onChange={(e) => setEurRateDraft(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-red-200 mb-1">
                            1 BRL (R$) em Kz
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={20}
                            max={3000}
                            value={brlRateDraft}
                            onChange={(e) => setBrlRateDraft(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-red-200 mb-1">
                            1 MZN (MT) em Kz
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={1}
                            max={500}
                            value={mznRateDraft}
                            onChange={(e) => setMznRateDraft(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-2">
                          <label className="block text-[11px] font-medium text-amber-200 mb-1 flex items-center gap-1">
                            <Percent className="w-3 h-3" />
                            Margem de Taxa Internacional (%) — garante lucro líquido ≥ Kz
                          </label>
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={35}
                            value={intlFeeDraft}
                            onChange={(e) => setIntlFeeDraft(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-amber-700/70 text-xs text-amber-200 font-mono-tabular focus:outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>

                      {isUsdtRateAlertActive(previewFx.usdRateKz) && (
                        <div className="p-3 rounded-xl bg-amber-950/90 border border-amber-500 text-xs text-amber-100 font-semibold flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                          <span>{USDT_ALERT_MESSAGE} (USD acima de 1.300 Kz)</span>
                        </div>
                      )}

                      <div className="p-3 rounded-xl bg-[#140406] border border-red-900/60 space-y-1.5">
                        <div className="text-[11px] font-semibold text-emerald-300">
                          Simulação em tempo real · Exemplo de pacote de 20.000 Kz (+{previewFx.internationalFeePercent}% proteção):
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono-tabular text-white">
                          <div className="p-2 rounded bg-[#1E060B] border border-red-900/50">
                            <div className="text-[10px] text-red-300">USA / Outro</div>
                            <div className="font-bold">{formatPriceByRegion(20000, 'USA', previewFx)}</div>
                          </div>
                          <div className="p-2 rounded bg-[#1E060B] border border-red-900/50">
                            <div className="text-[10px] text-red-300">Europa / PT</div>
                            <div className="font-bold">{formatPriceByRegion(20000, 'Europa', previewFx)}</div>
                          </div>
                          <div className="p-2 rounded bg-[#1E060B] border border-red-900/50">
                            <div className="text-[10px] text-red-300">Brasil</div>
                            <div className="font-bold">{formatPriceByRegion(20000, 'Brasil', previewFx)}</div>
                          </div>
                          <div className="p-2 rounded bg-[#1E060B] border border-red-900/50">
                            <div className="text-[10px] text-red-300">Moçambique</div>
                            <div className="font-bold">{formatPriceByRegion(20000, 'Moçambique', previewFx)}</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {configSaved && (
                  <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700 text-xs text-emerald-200">
                    Dados do dono e taxas de câmbio guardados com sucesso!
                  </div>
                )}

                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  Guardar Dados & Câmbio
                </button>
              </form>
            </div>

            <div className="lg:col-span-5 rounded-2xl bg-[#24070C] border border-red-900/60 p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-red-400" />
                  Backup & Segurança Permanente
                </h3>
                <p className="text-xs text-red-300/80 mt-1 leading-relaxed">
                  O teu dispositivo guarda automaticamente preços, vendas, banidos e dados do dono. Podes também guardar uma cópia em ficheiro .json para restaurar em qualquer telefone ou PC.
                </p>
              </div>

              <input
                ref={backupImportRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={handleImportBackup}
              />

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Exportar Backup (.json)
                </button>
                <button
                  type="button"
                  onClick={() => backupImportRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-red-950 hover:bg-red-900 border border-red-700/70 text-red-100 text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Importar Backup (.json)
                </button>
              </div>

              {backupStatus && (
                <div className="p-3 rounded-lg bg-emerald-950/60 border border-emerald-700 text-xs text-emerald-200">
                  {backupStatus}
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-[#160407] border border-red-900/60 space-y-1.5 text-xs text-red-200/90 leading-relaxed">
                <div className="font-semibold text-white">
                  Fixar senha e dados no servidor (Settings &gt; Secrets):
                </div>
                <div>
                  Para que a senha e os contactos fiquem sempre fixos mesmo ao reiniciar ou publicar, adiciona em <strong>Settings &gt; Secrets</strong>:
                </div>
                <div className="font-mono-tabular text-[11px] text-amber-300 pt-1">
                  ADMIN_PASSWORD · OWNER_WHATSAPP · OWNER_MULTICAIXA · OWNER_IBAN
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'publicar' && (() => {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          const storeShareUrl = buildPersonalizedStoreUrl(origin, STORE_BRAND_PATH);
          const sharedPublicUrl = buildSharedStoreUrl(origin, STORE_BRAND_PATH);
          const assetLinksUrl = `${origin}/.well-known/assetlinks.json`;
          const promoText = [
            `🔥 SHIGARAK SHOP — A Loja Mais Barato De Angola (Recargas Free Fire)!`,
            `💎 Entrega em 5 min via ID · Pagamento Multicaixa Express / PayPay.`,
            `📲 Link Oficial da Loja: ${storeShareUrl}`,
            ...(sharedPublicUrl !== storeShareUrl ? [`🌐 Link Público de Partilha: ${sharedPublicUrl}`] : []),
            `📞 WhatsApp oficial: +${(whatsappNumber || OWNER_DEFAULT_WHATSAPP).replace(/\D/g, '')}`,
          ].join('\n');

          return (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Asset Links & Package ID Configuration */}
                <div className="lg:col-span-5 rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-4">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Store className="w-4 h-4 text-emerald-400" />
                      Configuração para Lojas de Apps
                    </h2>
                    <p className="text-xs text-red-200/80 mt-1 leading-relaxed">
                      O site já é uma <strong>PWA instalável</strong>. Configura aqui o Package ID e SHA-256 para publicar na Google Play Store (TWA) sem barra do navegador.
                    </p>
                  </div>

                  <form onSubmit={handleSavePublishingConfig} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-red-200 mb-1">
                        Android Package ID (Google Play)
                      </label>
                      <input
                        type="text"
                        value={androidPkgDraft}
                        onChange={(e) => setAndroidPkgDraft(e.target.value)}
                        placeholder="com.shigarakshop.app"
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-200 mb-1">
                        SHA-256 Fingerprint (do Play Console / PWABuilder)
                      </label>
                      <input
                        type="text"
                        value={sha256Draft}
                        onChange={(e) => setSha256Draft(e.target.value)}
                        placeholder="AB:CD:EF:12:34:..."
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-red-200 mb-1">
                        iOS Bundle ID (Apple App Store)
                      </label>
                      <input
                        type="text"
                        value={iosBundleDraft}
                        onChange={(e) => setIosBundleDraft(e.target.value)}
                        placeholder="com.shigarakshop.ios"
                        className="w-full px-3 py-2 rounded-lg bg-[#140406] border border-red-800/70 text-xs text-white font-mono-tabular focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {pubConfigStatus && (
                      <div className="p-3 rounded-lg bg-emerald-950/70 border border-emerald-600 text-xs text-emerald-100">
                        {pubConfigStatus}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingPubConfig}
                      className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {savingPubConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      Guardar & Atualizar Asset Links
                    </button>
                  </form>

                  <div className="p-3 rounded-xl bg-[#140406] border border-red-900/60 space-y-2.5 text-xs">
                    <div className="font-semibold text-white">Verificação automática ativa:</div>
                    <a
                      href={assetLinksUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-300 hover:text-sky-200 underline font-mono-tabular text-[11px] flex items-center gap-1 break-all"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      {assetLinksUrl}
                    </a>
                    <button
                      type="button"
                      onClick={handleDownloadTwaManifest}
                      disabled={twaDownloading}
                      className="w-full py-2 px-3 rounded-lg bg-sky-700 hover:bg-sky-600 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {twaDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                      Descarregar twa-manifest.json (Play Store)
                    </button>
                  </div>
                </div>

                {/* Store Step-by-step Guides & Social Marketing */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-emerald-400" />
                      1. Google Play Store (Android APK / AAB em minutos)
                    </h3>
                    <ol className="list-decimal list-inside text-xs text-red-100/90 space-y-1.5 leading-relaxed">
                      <li>
                        Copia o teu link oficial da loja: <span className="font-mono-tabular text-sky-300">{storeShareUrl}</span>
                      </li>
                      <li>
                        Abre{' '}
                        <a
                          href="https://www.pwabuilder.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-300 underline font-semibold"
                        >
                          PWABuilder.com
                        </a>{' '}
                        e cola o link da loja para gerar o pacote <strong>Android (.aab e .apk)</strong>.
                      </li>
                      <li>
                        Copia a assinatura <strong>SHA-256</strong> que o PWABuilder ou Google Play Console gerar e cola aqui ao lado em <em>SHA-256 Fingerprint</em> e guarda.
                      </li>
                      <li>
                        Faz upload do <strong>.aab</strong> na conta Google Play Console (custa $25 uma única vez) ou partilha o <strong>.apk</strong> direto no WhatsApp e Uptodown.
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-sky-400" />
                      2. Apple App Store (iPhone / iPad)
                    </h3>
                    <ol className="list-decimal list-inside text-xs text-red-100/90 space-y-1.5 leading-relaxed">
                      <li>
                        <strong>Grátis imediato no iPhone:</strong> Qualquer cliente em Safari toca em <em>Partilhar &gt; Adicionar ao Ecrã Principal</em> e a SHIGARAK SHOP fica como App nativa no iPhone.
                      </li>
                      <li>
                        <strong>Para publicar na App Store oficial:</strong> No{' '}
                        <a
                          href="https://www.pwabuilder.com/"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-300 underline font-semibold"
                        >
                          PWABuilder.com
                        </a>{' '}
                        escolhe a opção <strong>iOS / Xcode</strong> usando o Bundle ID{' '}
                        <span className="font-mono-tabular text-amber-300">{appPublishingConfig.iosBundleId}</span> e envia pela conta Apple Developer.
                      </li>
                    </ol>
                  </div>

                  <div className="rounded-2xl bg-[#24070C] border border-red-900/60 p-5 space-y-3">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <Share2 className="w-4 h-4 text-amber-400" />
                      3. Outras Lojas (Samsung, Huawei, Uptodown) & Divulgação
                    </h3>
                    <p className="text-xs text-red-200/85 leading-relaxed">
                      Com o mesmo <strong>.apk</strong> gerado no passo 1 podes publicar gratuitamente na <strong>Samsung Galaxy Store</strong>, <strong>Huawei AppGallery</strong>, <strong>Uptodown</strong> e <strong>APKPure</strong> sem precisar de cartão internacional.
                    </p>
                    <div className="p-3 rounded-xl bg-[#140406] border border-red-900/60 space-y-2">
                      <div className="text-[11px] font-semibold text-amber-300">
                        Texto pronto para divulgar no TikTok, WhatsApp, Facebook e Instagram:
                      </div>
                      <pre className="text-xs text-red-100/90 whitespace-pre-wrap font-sans leading-relaxed">
                        {promoText}
                      </pre>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(promoText);
                            setCopiedPromoScript(true);
                            window.setTimeout(() => setCopiedPromoScript(false), 2500);
                          } catch {
                            // ignore
                          }
                        }}
                        className="px-3.5 py-2 rounded-lg bg-sky-700 hover:bg-sky-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {copiedPromoScript ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedPromoScript ? 'Texto de Divulgação Copiado!' : 'Copiar Texto + Link da Loja'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </main>

      {smsViewerCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#24070C] border border-red-700/70 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
            <div className="px-5 py-4 border-b border-red-900/70 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  Histórico SMS — {smsViewerCustomer.name}
                </h3>
                <p className="text-[11px] text-red-300/80 truncate font-mono-tabular">
                  {smsViewerCustomer.email}
                  {smsViewerCustomer.defaultUid ? ` · UID ${smsViewerCustomer.defaultUid}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSmsViewerCustomer(null)}
                className="p-1.5 text-red-300 hover:text-white rounded-lg"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {(() => {
                const customerOrders = orders.filter(
                  (o) =>
                    o.userId === smsViewerCustomer.id ||
                    o.userEmail.toLowerCase() === smsViewerCustomer.email.toLowerCase()
                );
                return (
                  <div className="rounded-xl bg-[#160407] border border-red-900/60 p-3 space-y-2">
                    <div className="text-[11px] font-bold text-amber-300 uppercase tracking-wide">
                      Histórico Completo de Compras deste Cliente ({customerOrders.length})
                    </div>
                    {customerOrders.length === 0 ? (
                      <div className="text-[11px] text-red-300/70">
                        Ainda sem pedidos registados para este cliente.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                        {customerOrders.map((co) => (
                          <div
                            key={co.id}
                            className="flex flex-wrap items-center justify-between gap-2 text-[11px] p-2 rounded-lg bg-[#24070C] border border-red-900/50"
                          >
                            <div>
                              <span className="font-mono-tabular font-bold text-white">{co.id}</span>{' '}
                              <span className="text-red-100">· {co.productName}</span>{' '}
                              <span className="text-red-300/70 font-mono-tabular">
                                ({co.priceKz.toLocaleString('pt-PT')} Kz)
                              </span>
                            </div>
                            <div className="flex items-center gap-2 font-mono-tabular">
                              <span
                                className={
                                  co.status === 'VENDIDA'
                                    ? 'text-emerald-400 font-bold'
                                    : co.status === 'PENDENTE'
                                      ? 'text-amber-300 font-semibold'
                                      : 'text-red-400'
                                }
                              >
                                {co.status === 'VENDIDA' ? '✅ V (VENDIDA)' : co.status}
                              </span>
                              <span className="text-red-300/60">
                                {new Date(co.createdAt).toLocaleDateString('pt-PT')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
              {(customerMessages[smsViewerCustomer.id] || []).length === 0 ? (
                <div className="text-xs text-red-300/70 text-center py-8">
                  Este cliente ainda não enviou mensagens no SHIGA BOT.
                </div>
              ) : (
                (customerMessages[smsViewerCustomer.id] || []).map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-red-600 text-white rounded-br-sm'
                          : 'bg-[#160407] border border-red-900/70 text-red-100 rounded-bl-sm'
                      }`}
                    >
                      {m.attachments?.map((att) => (
                        <div key={att.id} className="mb-1.5">
                          {att.kind === 'image' ? (
                            <img
                              src={att.url}
                              alt={att.name}
                              className="max-h-40 rounded-lg border border-white/15"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <audio controls src={att.url} className="w-48 h-8" />
                          )}
                        </div>
                      ))}
                      <div>{m.text}</div>
                      <div className="text-[10px] opacity-60 mt-1 font-mono-tabular">
                        {new Date(m.createdAt).toLocaleString('pt-PT')}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {confirmDialogModal}
    </div>
  );
};
