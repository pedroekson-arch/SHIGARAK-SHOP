import React, { useEffect, useState } from 'react';
import { Lock, Mail, User, Gamepad2, X, Loader2, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { signInWithGoogleClient } from '../lib/googleDriveSync.ts';
import { getCustomerSnapshot, getLastCustomerEmail } from '../lib/localVault.ts';
import type { BannedEntry, ChatMessageRecord, ClientUser, OrderRecord } from '../shared/catalog.ts';
import { GoogleSignInButton } from './GoogleSignInButton.tsx';

interface AuthSuccessPayload {
  token: string;
  user: ClientUser;
  banned: BannedEntry | null;
  messages: ChatMessageRecord[];
  orders: OrderRecord[];
}

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (payload: AuthSuccessPayload) => void;
  initialEmail?: string;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onClose,
  onSuccess,
  initialEmail,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [defaultUid, setDefaultUid] = useState('');
  const [defaultGameName, setDefaultGameName] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState('');
  const [vaultHint, setVaultHint] = useState<{
    name: string;
    msgCount: number;
    orderCount: number;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      const remembered = initialEmail?.trim() || (await getLastCustomerEmail());
      if (cancelled) return;
      if (remembered) {
        setEmail((prev) => prev || remembered);
        setMode('login');
        const snap = await getCustomerSnapshot(remembered);
        if (!cancelled && snap) {
          setVaultHint({
            name: snap.user.name,
            msgCount: snap.messages.length,
            orderCount: snap.orders.length,
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, initialEmail]);

  useEffect(() => {
    if (!open || mode !== 'login') {
      setVaultHint(null);
      return;
    }
    const clean = email.trim().toLowerCase();
    if (!clean || !clean.includes('@')) {
      setVaultHint(null);
      return;
    }
    let cancelled = false;
    getCustomerSnapshot(clean).then((snap) => {
      if (cancelled) return;
      if (snap) {
        setVaultHint({
          name: snap.user.name,
          msgCount: snap.messages.length,
          orderCount: snap.orders.length,
        });
      } else {
        setVaultHint(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [email, mode, open]);

  if (!open) return null;

  const handleGoogleSignIn = async () => {
    setError('');
    setGoogleLoading(true);
    try {
      const { user: gUser, idToken } = await signInWithGoogleClient();
      const gEmail = (gUser.email || '').trim().toLowerCase();
      const snap = gEmail ? await getCustomerSnapshot(gEmail) : null;

      const res = await apiFetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idToken,
          restoreSnapshot: snap
            ? {
                id: snap.user.id,
                name: snap.user.name,
                defaultUid: snap.user.defaultUid,
                defaultGameName: snap.user.defaultGameName,
                createdAt: snap.user.createdAt,
                messages: snap.messages,
                orders: snap.orders,
              }
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao entrar com Google.');
        return;
      }
      onSuccess(data);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user')) {
        setError('Login Google cancelado.');
      } else {
        setError(msg || 'Falha ao autenticar com Google.');
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      let body: Record<string, unknown>;

      if (mode === 'login') {
        const snap = await getCustomerSnapshot(email);
        body = {
          email,
          password,
          restoreSnapshot: snap
            ? {
                id: snap.user.id,
                name: snap.user.name,
                defaultUid: snap.user.defaultUid,
                defaultGameName: snap.user.defaultGameName,
                createdAt: snap.user.createdAt,
                messages: snap.messages,
                orders: snap.orders,
              }
            : undefined,
        };
      } else {
        body = { name, email, password, defaultUid, defaultGameName };
      }

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro na autenticação.');
        return;
      }
      onSuccess(data);
      onClose();
    } catch {
      setError('Falha de ligação ao servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0D1729] border border-slate-700/60 shadow-2xl overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-white">
              {mode === 'login' ? 'Entrar na SHIGARAK SHOP' : 'Criar Conta de Cliente'}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Guarda conversas, áudios, fotos e pedidos para acederes sempre que voltares.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/70 transition-colors"
            aria-label="Fechar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-5 space-y-4">
          <GoogleSignInButton
            onClick={handleGoogleSignIn}
            loading={googleLoading}
            disabled={loading}
            label="Entrar com Google"
          />

          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <div className="h-px flex-1 bg-slate-800" />
            <span>ou usa email e senha</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#08101E] rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'login'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Já tenho conta
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 text-xs font-medium rounded-md transition-colors ${
                mode === 'register'
                  ? 'bg-sky-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Criar conta nova
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {mode === 'login' && vaultHint && (
            <div className="p-3 rounded-xl bg-sky-950/50 border border-sky-700/50 text-xs text-sky-200 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Conta de <strong>{vaultHint.name}</strong> encontrada neste dispositivo ({vaultHint.msgCount} SMS e {vaultHint.orderCount} pedidos guardados). Entra com a tua senha para restaurar tudo.
              </span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Teu Nome
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: João Silva"
                  className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#08101E] border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="teu@email.com"
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#08101E] border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Senha</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 4 caracteres"
                className="w-full pl-9 pr-10 py-2.5 text-sm bg-[#08101E] border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  UID Free Fire (opcional)
                </label>
                <div className="relative">
                  <Gamepad2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={defaultUid}
                    onChange={(e) => setDefaultUid(e.target.value)}
                    placeholder="123456789"
                    className="w-full pl-9 pr-3 py-2 text-sm bg-[#08101E] border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Nome no Jogo (opcional)
                </label>
                <input
                  type="text"
                  value={defaultGameName}
                  onChange={(e) => setDefaultGameName(e.target.value)}
                  placeholder="Nick FF"
                  className="w-full px-3 py-2 text-sm bg-[#08101E] border border-slate-700/80 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full py-2.5 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === 'login' ? 'Entrar e Restaurar Histórico' : 'Criar Conta'}
          </button>
        </form>
      </div>
    </div>
  );
};
