import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Mic,
  Square,
  ImagePlus,
  MessageCircle,
  Ban,
  X,
  Paperclip,
  UserCheck,
  RotateCcw,
  Globe,
  Volume2,
  VolumeX,
  Play,
  Radio,
  Star,
  Ticket,
  ExternalLink,
  Footprints,
} from 'lucide-react';
import { STORE_ASSETS } from '../assetsMap.ts';
import { apiFetch, compressImageFile, fileToBase64 } from '../lib/api.ts';
import {
  getPlaybackToken,
  playStreamingTtsPcm,
  playTtsAudioBase64,
  resolveBcp47Locale,
  speakWithBrowserSynthesis,
  stopAllTtsPlayback,
  subscribeTtsPlayback,
  unlockAudioPlayback,
} from '../lib/ttsAudioPlayer.ts';
import {
  ShigaBotBodyStage,
  type BotBodyGuideStep,
  type BotBodyPose,
} from './ShigaBotBodyStage.tsx';
import {
  BOT_VOICES,
  DEFAULT_CUSTOMER_BOT_PERMISSIONS,
  LOYALTY_POINTS_TARGET,
  WORLD_LANGUAGES,
  sanitizeCustomerBotPermissions,
  type BannedEntry,
  type BotVoiceId,
  type ChatMessageRecord,
  type ClientUser,
  type CouponRecord,
  type CustomerBotPermissions,
  type ShigaBotGuideTargetId,
  type OrderRecord,
  type PaymentMethod,
  type RegionOption,
} from '../shared/catalog.ts';

const CUSTOMER_BOT_GUIDES: BotBodyGuideStep[] = [
  {
    id: 'uid',
    label: 'Onde achar UID',
    pose: 'guide_uid',
    targetId: 'store-uid',
    title: 'Como copiar o teu UID',
    instruction:
      '1. Abre o Free Fire e toca no teu perfil no topo esquerdo. 2. Copia o número ID e cola no campo UID da loja.',
  },
  {
    id: 'buy',
    label: 'Como comprar',
    pose: 'guide_buy',
    targetId: 'store-catalog',
    title: 'Passo a passo para comprar',
    instruction:
      '1. Escolhe os Diamantes ou Passe Booyah. 2. Confirma o teu UID e toca em Comprar agora. 3. Entrega em 5 min.',
  },
  {
    id: 'pay',
    label: 'Como pagar',
    pose: 'guide_pay',
    targetId: 'store-payment',
    title: 'Formas de pagamento oficiais',
    instruction:
      'Angola: Multicaixa Express ou PayPay (930 548 984). Exterior: USDT RedotPay/Binance ou Visa/PayPal com comprovativo no WhatsApp.',
  },
  {
    id: 'points',
    label: 'Pontos & Cupom',
    pose: 'success',
    targetId: 'store-orders-nav',
    title: 'Ganhar cupões automáticos',
    instruction:
      'Cada compra aprovada soma pontos. Ao completares a meta, envio um cupão de desconto diretamente aqui no chat.',
  },
];

interface ShigaBotDrawerProps {
  open: boolean;
  onClose: () => void;
  user: ClientUser | null;
  token: string | null;
  banned: BannedEntry | null;
  messages: ChatMessageRecord[];
  coupons?: CouponRecord[];
  selectedProductId: string;
  uid: string;
  gameName: string;
  paymentMethod: PaymentMethod;
  region: RegionOption;
  onOpenAuth: () => void;
  onTriggerRoam?: (targetId?: ShigaBotGuideTargetId, guideInstruction?: string) => void;
  onPermissionsChanged?: (perms: CustomerBotPermissions) => void;
  savedAccountHint?: { name: string; msgCount: number; orderCount: number } | null;
  onMessageExchange: (payload: {
    userMessage?: ChatMessageRecord;
    botMessage?: ChatMessageRecord;
    createdOrder?: OrderRecord | null;
    user?: ClientUser;
    coupons?: CouponRecord[];
  }) => void;
}

interface PendingAttachment {
  kind: 'image' | 'audio';
  mimeType: string;
  base64: string;
  name: string;
  previewUrl?: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ShigaBotDrawer: React.FC<ShigaBotDrawerProps> = ({
  open,
  onClose,
  user,
  token,
  banned,
  messages,
  coupons = [],
  selectedProductId,
  uid,
  gameName,
  paymentMethod,
  region,
  onOpenAuth,
  onTriggerRoam,
  onPermissionsChanged,
  savedAccountHint,
  onMessageExchange,
}) => {
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [optimisticMsg, setOptimisticMsg] = useState<ChatMessageRecord | null>(null);
  const [failedRetry, setFailedRetry] = useState<{
    text: string;
    attachment?: PendingAttachment | null;
    retryMessageId?: string;
  } | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment | null>(null);

  // World Languages, Voice Selection & Voice Chat / Voice Command (persisted per device)
  const [selectedLang, setSelectedLang] = useState<string>(() => {
    try {
      return window.localStorage.getItem('shigarak_bot_lang') || 'Automático (Detetar idioma)';
    } catch {
      return 'Automático (Detetar idioma)';
    }
  });
  const [customLang, setCustomLang] = useState<string>(() => {
    try {
      return window.localStorage.getItem('shigarak_bot_custom_lang') || '';
    } catch {
      return '';
    }
  });
  const [voiceName, setVoiceName] = useState<BotVoiceId>(() => {
    try {
      const saved = window.localStorage.getItem('shigarak_bot_voice') as BotVoiceId | null;
      return BOT_VOICES.some((v) => v.id === saved) ? (saved as BotVoiceId) : 'Puck';
    } catch {
      return 'Puck';
    }
  });
  const [voiceChatEnabled, setVoiceChatEnabled] = useState<boolean>(true);
  const [voiceCmdListening, setVoiceCmdListening] = useState<boolean>(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [audioHint, setAudioHint] = useState<string>('');
  const [permissionsOpen, setPermissionsOpen] = useState<boolean>(false);
  const [activeGuideId, setActiveGuideId] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<CustomerBotPermissions>(() => {
    try {
      const raw = window.localStorage.getItem('shigarak_customer_bot_perms');
      return raw
        ? sanitizeCustomerBotPermissions(JSON.parse(raw))
        : DEFAULT_CUSTOMER_BOT_PERMISSIONS;
    } catch {
      return DEFAULT_CUSTOMER_BOT_PERMISSIONS;
    }
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const playbackSeqRef = useRef<number>(0);

  useEffect(() => {
    try {
      window.localStorage.setItem('shigarak_bot_lang', selectedLang);
      window.localStorage.setItem('shigarak_bot_custom_lang', customLang);
      window.localStorage.setItem('shigarak_bot_voice', voiceName);
    } catch {
      // ignore storage unavailability
    }
  }, [selectedLang, customLang, voiceName]);

  useEffect(() => {
    try {
      window.localStorage.setItem('shigarak_customer_bot_perms', JSON.stringify(permissions));
    } catch {
      // ignore storage unavailability
    }
    onPermissionsChanged?.(permissions);
  }, [permissions, onPermissionsChanged]);

  useEffect(() => {
    return subscribeTtsPlayback((snap) => {
      if (!snap.isPlaying) {
        setSpeakingMsgId(null);
      }
    });
  }, []);

  const effectiveLanguage =
    selectedLang === 'Outro idioma (personalizado)'
      ? customLang.trim() || 'Automático (Detetar idioma)'
      : selectedLang;

  const stopActiveMicResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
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
    setRecording(false);
  };

  const stopVoicePlayback = () => {
    playbackSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    stopAllTtsPlayback();
    setSpeakingMsgId(null);
  };

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      // Keep audio playing in background when user minimizes/leaves the drawer if permitted
      if (!permissions.allowBackgroundAudio) {
        stopVoicePlayback();
      }
      stopActiveMicResources();
      speechRecRef.current?.stop();
      setVoiceCmdListening(false);
    }
  }, [open, messages.length, optimisticMsg, sending, permissions.allowBackgroundAudio]);

  useEffect(() => {
    return () => {
      stopActiveMicResources();
      speechRecRef.current?.stop();
    };
  }, []);

  if (!open) return null;

  const speakMessage = async (msgId: string, text: string, forcePlay = false) => {
    if (!permissions.allowVoiceAndMic) {
      setAudioHint('Ativa a permissão de voz nas Permissões do bot para ouvir áudios.');
      return;
    }
    const clean = text.replace(/[*_`#]/g, '').trim();
    if (!clean) return;
    if (!forcePlay && speakingMsgId === msgId) {
      stopVoicePlayback();
      return;
    }
    stopVoicePlayback();
    unlockAudioPlayback();
    const mySeq = ++playbackSeqRef.current;
    const playbackToken = getPlaybackToken();
    setAudioHint('');
    setSpeakingMsgId(msgId);

    if (token) {
      const streamedOk = await playStreamingTtsPcm({
        url: '/api/bot/tts/stream',
        token,
        body: {
          text: clean,
          language: effectiveLanguage,
          voiceName,
        },
        language: effectiveLanguage,
        fallbackText: clean,
        label: clean.slice(0, 64),
        playbackToken,
        preferBackgroundMedia: permissions.allowBackgroundAudio,
        onEnded: () => {
          if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
        },
      });
      if (streamedOk || playbackSeqRef.current !== mySeq) return;
    }

    if (playbackSeqRef.current !== mySeq) return;
    const synthOk = speakWithBrowserSynthesis(
      clean,
      effectiveLanguage,
      () => {
        if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
      },
      playbackToken
    );
    if (!synthOk && playbackSeqRef.current === mySeq) {
      setSpeakingMsgId(null);
      setAudioHint('Não foi possível reproduzir áudio neste dispositivo.');
    }
  };

  const sendToBot = async (
    overrideAttachment?: PendingAttachment | null,
    overrideText?: string,
    retryMessageId?: string
  ) => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (banned || sending) return;

    if (voiceChatEnabled) {
      unlockAudioPlayback();
    }

    const textToSend = (overrideText ?? inputText).trim();
    const attToSend = overrideAttachment !== undefined ? overrideAttachment : pendingAttachment;
    if (!retryMessageId && !textToSend && !attToSend) return;

    setSending(true);
    setError('');
    setFailedRetry(null);

    if (!retryMessageId) {
      setInputText('');
      setPendingAttachment(null);
      setOptimisticMsg({
        id: `temp_${Date.now()}`,
        userId: user.id,
        role: 'user',
        text:
          textToSend ||
          (attToSend?.kind === 'audio' ? '[Áudio enviado]' : '[Foto enviada]'),
        attachments: attToSend
          ? [
              {
                id: 'temp_att',
                kind: attToSend.kind,
                mimeType: attToSend.mimeType,
                url: attToSend.previewUrl || attToSend.base64,
                name: attToSend.name,
              },
            ]
          : undefined,
        createdAt: new Date().toISOString(),
      });
    }

    try {
      const res = await apiFetch('/api/bot/chat', {
        method: 'POST',
        token,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text: textToSend,
          selectedProductId,
          uid: permissions.allowUidProfile ? uid : '',
          gameName: permissions.allowUidProfile ? gameName : '',
          paymentMethod,
          region,
          language: effectiveLanguage,
          retryMessageId,
          permissions,
          wantAudio: voiceChatEnabled && permissions.allowVoiceAndMic,
          voiceName,
          attachment:
            !retryMessageId && attToSend
              ? {
                  kind: attToSend.kind,
                  mimeType: attToSend.mimeType,
                  base64: attToSend.base64,
                  name: attToSend.name,
                }
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao responder. Clica em tentar novamente.');
        if (data.userMessage) {
          onMessageExchange({ userMessage: data.userMessage });
          setOptimisticMsg(null);
          setFailedRetry({ text: textToSend, retryMessageId: data.userMessage.id });
        } else {
          setFailedRetry({ text: textToSend, attachment: attToSend });
        }
        return;
      }
      setOptimisticMsg(null);
      setFailedRetry(null);
      onMessageExchange({
        userMessage: data.userMessage,
        botMessage: data.botMessage,
        createdOrder: data.createdOrder,
        user: data.user,
        coupons: data.coupons,
      });
      const willRoam = Boolean(data.botMessage?.walkTarget && permissions.allowScreenRoam && onTriggerRoam);
      if (!willRoam && voiceChatEnabled && permissions.allowVoiceAndMic && data.botMessage?.text) {
        if (data.audioBase64) {
          stopVoicePlayback();
          const mySeq = ++playbackSeqRef.current;
          const playbackToken = getPlaybackToken();
          setSpeakingMsgId(data.botMessage.id);
          void playTtsAudioBase64({
            base64: data.audioBase64,
            mimeType: data.audioMimeType || 'audio/wav',
            language: effectiveLanguage,
            fallbackText: data.botMessage.text,
            label: data.botMessage.text.slice(0, 64),
            token: playbackToken,
            preferBackgroundMedia: permissions.allowBackgroundAudio,
            onEnded: () => {
              if (playbackSeqRef.current === mySeq) setSpeakingMsgId(null);
            },
          });
        } else {
          void speakMessage(data.botMessage.id, data.botMessage.text, true);
        }
      }
      if (willRoam && data.botMessage?.walkTarget && onTriggerRoam) {
        unlockAudioPlayback();
        onClose();
        onTriggerRoam(data.botMessage.walkTarget, data.botMessage.text);
      }
    } catch {
      setError('Falha temporária de ligação ao SHIGA BOT.');
      setFailedRetry({
        text: textToSend,
        attachment: attToSend,
        retryMessageId,
      });
    } finally {
      setSending(false);
    }
  };

  const handleToggleRecording = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!permissions.allowVoiceAndMic) {
      setAudioHint('Ativa a permissão "Voz, áudio & microfone" nas Permissões do bot.');
      return;
    }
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
      stopVoicePlayback();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      activeStreamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (activeStreamRef.current === stream) activeStreamRef.current = null;
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 400) {
          setAudioHint('Áudio muito curto ou vazio. Grava pelo menos 1 segundo.');
          return;
        }
        const base64 = await fileToBase64(blob);
        const att: PendingAttachment = {
          kind: 'audio',
          mimeType: blob.type || 'audio/webm',
          base64,
          name: `voz-${Date.now()}.webm`,
        };
        await sendToBot(att, inputText);
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setError('Permissão de microfone recusada ou indisponível. Podes enviar um ficheiro de áudio.');
    }
  };

  const handleVoiceCommand = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!permissions.allowVoiceAndMic) {
      setAudioHint('Ativa a permissão "Voz, áudio & microfone" nas Permissões do bot.');
      return;
    }
    if (banned || sending) return;
    if (voiceCmdListening) {
      speechRecRef.current?.stop();
      setVoiceCmdListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecCtor = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      // Fallback cleanly to native microphone audio capture (Gemini hears & answers directly)
      await handleToggleRecording();
      return;
    }

    try {
      stopVoicePlayback();
      setAudioHint('');
      const rec = new SpeechRecCtor();
      rec.lang = resolveBcp47Locale(effectiveLanguage);
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript?.trim() || '';
        setVoiceCmdListening(false);
        if (transcript) {
          setVoiceChatEnabled(true);
          void sendToBot(null, transcript);
        }
      };
      rec.onerror = (ev) => {
        setVoiceCmdListening(false);
        const errCode = ev?.error || '';
        if (errCode === 'aborted') return;
        if (errCode === 'no-speech') {
          setAudioHint('Não ouvi nada. Toca em Comando de Voz e fala perto do microfone.');
          return;
        }
        if (errCode === 'not-allowed' || errCode === 'audio-capture') {
          setError('Permissão de microfone recusada ou indisponível.');
          return;
        }
        if (
          errCode === 'service-not-allowed' ||
          errCode === 'language-not-supported' ||
          errCode === 'network'
        ) {
          void handleToggleRecording();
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
      await handleToggleRecording();
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'image' | 'audio') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!user) {
      onOpenAuth();
      return;
    }

    if (kind === 'image') {
      const compressed = await compressImageFile(file);
      setPendingAttachment({
        kind: 'image',
        mimeType: compressed.mimeType,
        base64: compressed.base64,
        name: file.name,
        previewUrl: compressed.base64,
      });
    } else {
      const base64 = await fileToBase64(file);
      setPendingAttachment({
        kind: 'audio',
        mimeType: file.type || 'audio/mpeg',
        base64,
        name: file.name,
      });
    }
  };

  const quickPrompts = [
    'Quanto custa 78 Dimas?',
    'Tenho 5.400 Kz, qual compensa mais?',
    'Quanto custa Passe Booyah Normal?',
    'Quero comprar 1272 Dimas (11.400 Kz)',
  ];

  const activeCoupons = coupons.filter((c) => c.status === 'ACTIVE');
  const currentPoints = user?.loyaltyPoints ?? 0;

  const displayedMessages = optimisticMsg
    ? [...messages, optimisticMsg]
    : messages;

  const activeGuide = CUSTOMER_BOT_GUIDES.find((g) => g.id === activeGuideId) || null;
  const lastBotMsg = [...displayedMessages].reverse().find((m) => m.role === 'bot');

  const botPose: BotBodyPose = banned
    ? 'guard'
    : sending
      ? 'thinking'
      : recording || voiceCmdListening
        ? 'listening'
        : speakingMsgId
          ? 'speaking'
          : activeGuide
            ? activeGuide.pose
            : lastBotMsg?.whatsappCheckout
              ? 'success'
              : 'idle';

  const permEntries: Array<{ key: keyof CustomerBotPermissions; label: string }> = [
    { key: 'allowUidProfile', label: 'Ler e guardar o meu UID / Nick' },
    { key: 'allowOrdersAndLoyalty', label: 'Aceder a pedidos, pontos e cupões' },
    { key: 'allowOrderCreation', label: 'Criar pedidos pelo chat' },
    { key: 'allowVoiceAndMic', label: 'Usar voz, áudio e microfone' },
    { key: 'allowBackgroundAudio', label: 'Ouvir áudios ao sair do site/app/APK' },
    { key: 'allowWebAccess', label: 'Pesquisa livre na internet (SHIGA BOT)' },
    { key: 'allowScreenRoam', label: 'Andar pela loja e mostrar onde clicar' },
  ];
  const grantedPermsCount = permEntries.filter((p) => permissions[p.key]).length;

  const togglePermission = (key: keyof CustomerBotPermissions) => {
    setPermissions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (key === 'allowVoiceAndMic' && !next.allowVoiceAndMic) {
        stopVoicePlayback();
        stopActiveMicResources();
        speechRecRef.current?.stop();
        setVoiceChatEnabled(false);
        setVoiceCmdListening(false);
      }
      if (key === 'allowBackgroundAudio' && !next.allowBackgroundAudio && !open) {
        stopVoicePlayback();
      }
      return next;
    });
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-xl h-full bg-[#091224] border-l border-slate-800 flex flex-col shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-[#0C172D]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={STORE_ASSETS.shigaBotAvatar}
              alt="SHIGA BOT"
              className="w-10 h-10 rounded-xl object-cover border border-sky-500/30 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white truncate">SHIGA BOT</h2>
              <p className="text-xs text-slate-400 truncate">
                Assistente de Clientes · Guia por áudio · WhatsApp 930 548 984
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            aria-label="Fechar SHIGA BOT"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Auth Gate or Banned Banner */}
        {!user ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <img
              src={STORE_ASSETS.shigaBotAvatar}
              alt="SHIGA BOT"
              className="w-20 h-20 rounded-2xl object-cover border border-sky-500/30 mb-5"
              referrerPolicy="no-referrer"
            />
            <h3 className="text-xl font-bold text-white mb-2">
              {savedAccountHint
                ? `Bem-vindo de volta, ${savedAccountHint.name}`
                : 'Inicia sessão para falar com o SHIGA BOT'}
            </h3>
            <p className="text-sm text-slate-400 max-w-sm mb-6 leading-relaxed">
              {savedAccountHint
                ? `As tuas ${savedAccountHint.msgCount} mensagens e ${savedAccountHint.orderCount} pedidos estão guardados neste dispositivo. Entra com a tua senha para abrir tudo.`
                : 'Todas as tuas conversas, áudios, fotos de comprovativo e pedidos ficam guardados na tua conta para encontrares tudo quando voltares.'}
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
            >
              <UserCheck className="w-4 h-4" />
              {savedAccountHint ? 'Entrar e Restaurar Conversa' : 'Entrar ou Criar Conta'}
            </button>
          </div>
        ) : banned ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-red-950 border border-red-700/60 flex items-center justify-center mb-4">
              <Ban className="w-7 h-7 text-red-400" />
            </div>
            <h3 className="text-lg font-bold text-red-200 mb-2">Acesso Bloqueado</h3>
            <p className="text-sm text-red-300/80 max-w-sm">
              A tua conta ou UID está na lista de banidos da SHIGARAK SHOP ({banned.reason}). Não podes falar com o bot nem realizar compras.
            </p>
          </div>
        ) : (
          <>
            {/* World Languages, Voice Choice & Voice Chat Controls */}
            <div className="px-4 py-2.5 border-b border-slate-800/80 bg-[#0A1426] space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex-1 min-w-[140px] flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#070E1C] border border-slate-700/80 text-xs text-slate-200">
                  <Globe className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <select
                    value={selectedLang}
                    onChange={(e) => setSelectedLang(e.target.value)}
                    aria-label="Selecionar idioma da IA"
                    className="w-full bg-transparent text-xs text-white focus:outline-none truncate"
                  >
                    {WORLD_LANGUAGES.map((lang) => (
                      <option key={lang} value={lang} className="bg-[#091224] text-white">
                        {lang}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#070E1C] border border-slate-700/80 text-xs text-slate-200 max-w-[155px]">
                  <Volume2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <select
                    value={voiceName}
                    onChange={(e) => setVoiceName(e.target.value as BotVoiceId)}
                    aria-label="Escolher voz do SHIGA BOT"
                    className="w-full bg-transparent text-xs text-white focus:outline-none truncate"
                  >
                    {BOT_VOICES.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#091224] text-white">
                        {v.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  disabled={!permissions.allowVoiceAndMic}
                  onClick={() => {
                    if (!permissions.allowVoiceAndMic) return;
                    if (voiceChatEnabled) {
                      stopVoicePlayback();
                      setVoiceChatEnabled(false);
                    } else {
                      unlockAudioPlayback();
                      setVoiceChatEnabled(true);
                    }
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    voiceChatEnabled && permissions.allowVoiceAndMic
                      ? 'bg-emerald-950/90 border-emerald-600 text-emerald-300'
                      : 'bg-slate-800/80 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  {voiceChatEnabled && permissions.allowVoiceAndMic ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  <span>{voiceChatEnabled && permissions.allowVoiceAndMic ? 'Chat de Voz ON' : 'Chat de Voz'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    unlockAudioPlayback();
                    void handleVoiceCommand();
                  }}
                  disabled={sending || !permissions.allowVoiceAndMic}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    voiceCmdListening
                      ? 'bg-amber-500 border-amber-400 text-slate-950 animate-pulse'
                      : 'bg-sky-600/20 hover:bg-sky-600/35 border-sky-500/50 text-sky-200'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{voiceCmdListening ? 'A ouvir...' : 'Comando de Voz'}</span>
                </button>
              </div>

              {selectedLang === 'Outro idioma (personalizado)' && (
                <input
                  type="text"
                  value={customLang}
                  onChange={(e) => setCustomLang(e.target.value)}
                  placeholder="Escreve qualquer idioma ou dialeto (ex: Chokwe, Ngangela, Esperanto)..."
                  className="w-full px-3 py-1.5 rounded-lg bg-[#070E1C] border border-sky-500/50 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
              )}

              {audioHint && (
                <div className="text-[11px] text-amber-300 px-2 py-1 rounded bg-amber-950/50 border border-amber-700/40">
                  {audioHint}
                </div>
              )}
            </div>

            {/* Interactive Human Hologram SHIGA BOT Companion + Screen-Roaming Launcher */}
            <ShigaBotBodyStage
              theme="store"
              pose={botPose}
              activeGuideTitle={activeGuide?.title}
              activeGuideText={activeGuide?.instruction}
              guides={CUSTOMER_BOT_GUIDES}
              activeGuideId={activeGuideId}
              onSelectGuide={(g) => {
                const nextId = activeGuideId === g.id ? null : g.id;
                setActiveGuideId(nextId);
                if (!nextId) return;
                unlockAudioPlayback();
                if (g.targetId && permissions.allowScreenRoam && onTriggerRoam) {
                  onClose();
                  onTriggerRoam(g.targetId, g.instruction);
                } else if (permissions.allowVoiceAndMic) {
                  void speakMessage(`guide_${g.id}`, g.instruction, true);
                }
              }}
              permissionsCount={{ granted: grantedPermsCount, total: permEntries.length }}
              permissionsOpen={permissionsOpen}
              onTogglePermissions={() => setPermissionsOpen((v) => !v)}
              roamAllowed={permissions.allowScreenRoam}
              onStartRoam={
                onTriggerRoam
                  ? () => {
                      unlockAudioPlayback();
                      onClose();
                      onTriggerRoam('store-uid');
                    }
                  : undefined
              }
            />

            {permissionsOpen && (
              <div className="mx-4 mt-2 p-3 rounded-xl bg-[#081225] border border-sky-500/40 space-y-2">
                <div className="text-xs font-bold text-white">
                  Permissões do Cliente para o SHIGA BOT
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {permEntries.map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#0C1932] border border-slate-700/70 text-[11px] text-slate-200 cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={permissions[item.key]}
                        onChange={() => togglePermission(item.key)}
                        className="accent-sky-400 w-4 h-4 shrink-0 cursor-pointer"
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}

            {/* Quick Suggestion Prompts */}
            <div className="mt-2 px-4 py-2 border-y border-slate-800/80 bg-[#0B1528] flex items-center gap-2 overflow-x-auto">
              {quickPrompts.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendToBot(null, q)}
                  disabled={sending}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Loyalty Points & Bot-Delivered Coupons Bar */}
            <div className="px-4 py-2 border-b border-slate-800/80 bg-[#081020] flex flex-wrap items-center justify-between gap-2 text-xs">
              {!permissions.allowOrdersAndLoyalty ? (
                <span className="text-[11px] text-slate-400">
                  Acesso do bot a pedidos, pontos e cupões está desativado nas Permissões.
                </span>
              ) : (
                <>
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-slate-300 font-mono-tabular">
                      Pontos: <strong className="text-white">{currentPoints}/{LOYALTY_POINTS_TARGET}</strong>
                    </span>
                    <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all"
                        style={{
                          width: `${Math.min(100, Math.round((currentPoints / LOYALTY_POINTS_TARGET) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {activeCoupons.length > 0 ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeCoupons.slice(0, 2).map((cp) => (
                        <button
                          key={cp.id}
                          type="button"
                          disabled={sending}
                          onClick={() =>
                            sendToBot(
                              null,
                              `Quero usar o meu cupom ${cp.code} (${cp.discountPercent}% desconto) na compra agora`
                            )
                          }
                          className="px-2 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-mono-tabular flex items-center gap-1 cursor-pointer"
                        >
                          <Ticket className="w-3 h-3" />
                          <span>
                            Usar {cp.code} (-{cp.discountPercent}%)
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Aos {LOYALTY_POINTS_TARGET} pts envio cupom aqui
                    </span>
                  )}
                </>
              )}
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {displayedMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-sky-600 text-white rounded-br-sm'
                        : 'bg-[#121F38] border border-slate-700/60 text-slate-100 rounded-bl-sm'
                    }`}
                  >
                    {msg.attachments?.map((att) => (
                      <div key={att.id} className="mb-2.5">
                        {att.kind === 'image' ? (
                          <img
                            src={att.url}
                            alt={att.name}
                            className="max-h-52 rounded-lg border border-white/15 object-contain"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <audio
                            controls
                            src={att.url}
                            className="w-56 sm:w-64 h-9"
                          />
                        )}
                      </div>
                    ))}

                    <div>{msg.text}</div>

                    {msg.groundingSources && msg.groundingSources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-slate-700/60 space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                          Fontes da Internet (SHIGA BOT):
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {msg.groundingSources.map((src, idx) => (
                            <a
                              key={`${msg.id}-src-${idx}`}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-0.5 rounded bg-sky-950/75 border border-sky-700/50 text-[10px] text-sky-200 hover:text-white inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate max-w-[180px]">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {msg.walkTarget && permissions.allowScreenRoam && onTriggerRoam && (
                      <div className="mt-2.5 pt-2 border-t border-slate-700/60">
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioPlayback();
                            onClose();
                            onTriggerRoam(msg.walkTarget, msg.text);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/50 text-[11px] font-semibold text-sky-200 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Footprints className="w-3.5 h-3.5" />
                          <span>Ver SHIGA BOT apontar na loja</span>
                        </button>
                      </div>
                    )}

                    {msg.whatsappCheckout && (
                      <div className="mt-4 pt-3 border-t border-slate-700/70 space-y-2.5">
                        <div className="text-xs text-slate-300 space-y-1 font-mono-tabular">
                          <div>Pedido: {msg.whatsappCheckout.orderId} (PENDENTE)</div>
                          <div>
                            Poupança garantida: {msg.whatsappCheckout.savingsKz.toLocaleString('pt-PT')} Kz
                          </div>
                          {msg.whatsappCheckout.couponCodeUsed && (
                            <div className="text-amber-300">
                              Cupom aplicado: {msg.whatsappCheckout.couponCodeUsed} (-
                              {(msg.whatsappCheckout.discountKz || 0).toLocaleString('pt-PT')} Kz)
                            </div>
                          )}
                          {msg.whatsappCheckout.bankAccountNumber && (
                            <div className="text-sky-300">
                              {msg.whatsappCheckout.bankName || 'Banco BAI'} · Conta: {msg.whatsappCheckout.bankAccountNumber}
                            </div>
                          )}
                          {msg.whatsappCheckout.ibanIncluded && (
                            <div className="text-sky-300">
                              IBAN Checkout: {msg.whatsappCheckout.ibanIncluded}
                            </div>
                          )}
                        </div>
                        <a
                          href={msg.whatsappCheckout.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg transition-colors"
                        >
                          <MessageCircle className="w-5 h-5 shrink-0" />
                          <span>💬 IR PARA O WHATSAPP PARA PAGAR</span>
                        </a>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-1 px-1">
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString('pt-PT', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.role === 'bot' && permissions.allowVoiceAndMic && (
                      <button
                        type="button"
                        onClick={() => speakMessage(msg.id, msg.text)}
                        className="px-2 py-0.5 rounded-md bg-slate-800/80 hover:bg-slate-700 text-[11px] text-sky-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        {speakingMsgId === msg.id ? (
                          <>
                            <Square className="w-2.5 h-2.5 text-amber-300" />
                            <span>Parar</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-2.5 h-2.5" />
                            <span>Ouvir</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {sending && (
                <div className="flex items-start">
                  <div className="px-4 py-3 rounded-2xl bg-[#121F38] border border-slate-700/60 text-xs text-slate-200 flex items-center gap-2.5 rounded-bl-sm">
                    <span className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:0ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:150ms]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-bounce [animation-delay:300ms]" />
                    </span>
                    <span>SHIGA BOT a responder...</span>
                  </div>
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Error Banner with Instant Retry */}
            {error && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-950/70 border border-red-700/60 text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{error}</span>
                {failedRetry && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => {
                      if (failedRetry.retryMessageId) {
                        sendToBot(null, failedRetry.text, failedRetry.retryMessageId);
                      } else {
                        setOptimisticMsg(null);
                        sendToBot(failedRetry.attachment ?? null, failedRetry.text);
                      }
                    }}
                    className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white font-semibold shrink-0 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Tentar
                  </button>
                )}
              </div>
            )}

            {/* Pending Attachment Preview */}
            {pendingAttachment && (
              <div className="mx-4 mb-2 p-2.5 rounded-xl bg-[#101C33] border border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {pendingAttachment.previewUrl ? (
                    <img
                      src={pendingAttachment.previewUrl}
                      alt={pendingAttachment.name}
                      className="w-10 h-10 rounded-lg object-cover"
                    />
                  ) : (
                    <Paperclip className="w-4 h-4 text-sky-400 shrink-0" />
                  )}
                  <span className="text-xs text-slate-200 truncate">{pendingAttachment.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Remover anexo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Input Bar */}
            <div className="p-3 border-t border-slate-800 bg-[#0C172D]">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileChange(e, 'image')}
              />
              <input
                ref={audioFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => handleFileChange(e, 'audio')}
              />

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendToBot();
                }}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={sending || recording}
                  title="Enviar foto / comprovativo"
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={handleToggleRecording}
                  disabled={sending || !permissions.allowVoiceAndMic}
                  title={recording ? 'Parar e enviar áudio' : 'Gravar áudio'}
                  className={`p-2.5 rounded-xl transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    recording
                      ? 'bg-red-600 hover:bg-red-500 text-white'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white'
                  }`}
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
                  onClick={() => audioFileInputRef.current?.click()}
                  disabled={sending || recording || !permissions.allowVoiceAndMic}
                  title="Anexar ficheiro de áudio"
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 hidden sm:flex cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <Paperclip className="w-4 h-4" />
                </button>

                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  disabled={sending || recording}
                  placeholder={
                    recording
                      ? 'A gravar áudio... clica no quadrado para enviar'
                      : voiceCmdListening
                        ? 'A ouvir comando de voz...'
                        : 'Escreve ou usa Comando de Voz em qualquer idioma...'
                  }
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#070E1C] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />

                <button
                  type="submit"
                  disabled={sending || recording || (!inputText.trim() && !pendingAttachment)}
                  className="p-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white transition-colors shrink-0 cursor-pointer"
                  aria-label="Enviar mensagem"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
