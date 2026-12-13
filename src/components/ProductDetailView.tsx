import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  MessageCircle,
  CreditCard,
  ShieldCheck,
  Loader2,
  Copy,
  Check,
  Ticket,
} from 'lucide-react';
import { resolveProductImageUrl } from '../assetsMap.ts';
import { apiFetch } from '../lib/api.ts';
import {
  buildWhatsappOrderMessage,
  buildWhatsappUrl,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_BANK_NAME,
  DELIVERY_SEAL_TEXT,
  formatPriceByRegion,
  getPaymentOptionsForRegion,
  getRegionPaymentGuide,
  INTERNATIONAL_FEE_NOTE,
  isBankTransferMethod,
  PAYMENT_SEAL_TEXT,
  STORE_COMPARISON_TITLE,
  type BannedEntry,
  type CheckoutOwnerConfig,
  type ClientUser,
  type CouponRecord,
  type CurrencyRateConfig,
  type OrderRecord,
  type PaymentMethod,
  type ProductItem,
  type RegionOption,
} from '../shared/catalog.ts';

interface ProductDetailViewProps {
  product: ProductItem;
  region: RegionOption;
  currencyConfig?: CurrencyRateConfig;
  uid: string;
  gameName: string;
  paymentMethod: PaymentMethod;
  onChangeUid: (v: string) => void;
  onChangeGameName: (v: string) => void;
  onChangePaymentMethod: (v: PaymentMethod) => void;
  onBack: () => void;
  user: ClientUser | null;
  token: string | null;
  banned: BannedEntry | null;
  coupons?: CouponRecord[];
  onOpenAuth: () => void;
  onOrderCreated: (order: OrderRecord) => void;
  onLoyaltyUpdated?: (payload: { user?: ClientUser; coupons?: CouponRecord[] }) => void;
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  product,
  region,
  currencyConfig,
  uid,
  gameName,
  paymentMethod,
  onChangeUid,
  onChangeGameName,
  onChangePaymentMethod,
  onBack,
  user,
  token,
  banned,
  coupons = [],
  onOpenAuth,
  onOrderCreated,
  onLoyaltyUpdated,
}) => {
  const [checkoutInfo, setCheckoutInfo] = useState<
    (CheckoutOwnerConfig & { currencyConfig?: CurrencyRateConfig }) | null
  >(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<OrderRecord | null>(null);
  const [copiedAcc, setCopiedAcc] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setCreatedOrder(null);
    setCouponInput('');
    setError('');
    fetch('/api/checkout-info')
      .then((r) => r.json())
      .then((d) => setCheckoutInfo(d))
      .catch(() => {});
  }, [product.id]);

  const activeCoupons = coupons.filter((c) => c.status === 'ACTIVE');
  const trimmedCoupon = couponInput.trim().toUpperCase();
  const matchedActiveCoupon = trimmedCoupon
    ? activeCoupons.find((c) => c.code.toUpperCase() === trimmedCoupon) || null
    : null;
  const couponDiscountKz =
    matchedActiveCoupon && product.priceKz > 100
      ? Math.max(
          0,
          Math.min(
            product.priceKz - 100,
            Math.round(product.priceKz * (matchedActiveCoupon.discountPercent / 100))
          )
        )
      : 0;
  const effectivePriceKz = Math.max(100, product.priceKz - couponDiscountKz);

  const displayPriceKz = createdOrder ? createdOrder.priceKz : effectivePriceKz;
  const savingsKz = Math.max(0, product.achigamePriceKz - displayPriceKz);
  const bankName = checkoutInfo?.bankName || DEFAULT_BANK_NAME;
  const bankAccount = checkoutInfo?.bankAccountNumber || DEFAULT_BANK_ACCOUNT;
  const isBankSelected = isBankTransferMethod(paymentMethod);

  const activeCurrencyConfig = checkoutInfo?.currencyConfig || currencyConfig;
  const appliedInternationalPrices =
    !(matchedActiveCoupon || createdOrder?.couponCodeUsed) ? product.internationalPrices : undefined;
  const regionPaymentGuide = getRegionPaymentGuide(region);

  const whatsappMsg = buildWhatsappOrderMessage({
    productName: product.name,
    priceKz: displayPriceKz,
    region,
    uid: uid || 'A informar',
    gameName: gameName || 'Não informado',
    paymentMethod,
    orderId: createdOrder?.id || 'CONSULTA-DIRETA',
    iban: isBankSelected ? checkoutInfo?.iban : undefined,
    bankName: isBankSelected ? bankName : undefined,
    bankAccountNumber: isBankSelected ? bankAccount : undefined,
    couponCode: createdOrder?.couponCodeUsed || matchedActiveCoupon?.code,
    discountKz: createdOrder?.discountKz ?? couponDiscountKz,
    currencyConfig: activeCurrencyConfig,
    internationalPrices: appliedInternationalPrices,
  });

  const whatsappUrl = buildWhatsappUrl(checkoutInfo?.whatsappNumber || '', whatsappMsg);

  const handleOrder = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (banned) return;
    if (!uid.trim() || uid.trim().length < 5) {
      setError('Insere o teu UID do Free Fire para registar o pedido.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch('/api/orders', {
        method: 'POST',
        token,
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          productId: product.id,
          uid: uid.trim(),
          gameName: gameName.trim(),
          paymentMethod,
          region,
          couponCode: trimmedCoupon || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erro ao registar pedido.');
        return;
      }
      setCreatedOrder(data.order);
      setCouponInput('');
      onOrderCreated(data.order);
      if (onLoyaltyUpdated && (data.user || data.coupons)) {
        onLoyaltyUpdated({ user: data.user, coupons: data.coupons });
      }
    } catch {
      setError('Erro de ligação ao servidor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Voltar à loja
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 rounded-2xl bg-[#0D1729] border border-slate-800 overflow-hidden">
          <div className="aspect-square bg-[#08101E] relative overflow-hidden">
            <img
              src={resolveProductImageUrl(product)}
              alt={product.name}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0D1729] via-transparent to-transparent" />
            <div className="absolute bottom-4 left-5 right-5">
              <div className="text-xs text-sky-300 font-medium">
                {product.shortLabel}
              </div>
              <h1 className="text-2xl font-bold text-white mt-0.5">{product.name}</h1>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <p className="text-sm text-slate-300 leading-relaxed">{product.description}</p>

            <div className="pt-3 border-t border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">SHIGARAK ({STORE_COMPARISON_TITLE})</span>
                <span className="text-base font-bold text-sky-400 font-mono-tabular">
                  {formatPriceByRegion(displayPriceKz, region, activeCurrencyConfig, appliedInternationalPrices)}
                </span>
              </div>
              {region !== 'Angola' && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">{INTERNATIONAL_FEE_NOTE}</span>
                  <span className="text-sky-300/90 font-mono-tabular">
                    Base: {displayPriceKz.toLocaleString('pt-PT')} Kz
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Preço normal mercado</span>
                <span className="text-slate-400 line-through font-mono-tabular">
                  {product.achigamePriceKz.toLocaleString('pt-PT')} Kz
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-emerald-400 font-medium">Tua poupança</span>
                <span className="text-emerald-400 font-bold font-mono-tabular">
                  +{savingsKz.toLocaleString('pt-PT')} Kz
                </span>
              </div>
              <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-emerald-300 font-medium">
                <span>⚡ {DELIVERY_SEAL_TEXT}</span>
                <span className="text-slate-600">·</span>
                <span className="text-sky-300">💳 {PAYMENT_SEAL_TEXT}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl bg-[#0D1729] border border-slate-800 p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-lg font-bold text-white">Recarregar Conta com UID</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {DELIVERY_SEAL_TEXT} · {PAYMENT_SEAL_TEXT}
              </p>
            </div>
            <div className="text-right">
              {(matchedActiveCoupon || createdOrder?.couponCodeUsed) && (
                <div className="text-xs text-slate-500 line-through font-mono-tabular">
                  {formatPriceByRegion(product.priceKz, region, activeCurrencyConfig, product.internationalPrices)}
                </div>
              )}
              <div className="text-xl font-bold text-white font-mono-tabular">
                {formatPriceByRegion(displayPriceKz, region, activeCurrencyConfig, appliedInternationalPrices)}
              </div>
              {region !== 'Angola' && (
                <div className="text-[11px] text-sky-300/80 font-mono-tabular">
                  {INTERNATIONAL_FEE_NOTE}
                </div>
              )}
              <div className="text-xs text-slate-400">{region}</div>
            </div>
          </div>

          {user && !createdOrder && (
            <div className="p-3.5 rounded-xl bg-[#08101E] border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-200 flex items-center gap-1.5">
                  <Ticket className="w-3.5 h-3.5 text-amber-400" />
                  Cupom de Desconto (Uso Único)
                </label>
                <span className="text-[11px] text-slate-400 font-mono-tabular">
                  {activeCoupons.length} ativo(s)
                </span>
              </div>
              {activeCoupons.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {activeCoupons.map((cp) => {
                    const isPicked = trimmedCoupon === cp.code.toUpperCase();
                    return (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => setCouponInput(isPicked ? '' : cp.code)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-tabular border transition-colors ${
                          isPicked
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                            : 'bg-[#0D1729] border-amber-500/40 text-amber-300 hover:border-amber-400'
                        }`}
                      >
                        {cp.code} (-{cp.discountPercent}%)
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="Insere código de cupom (ex: SHIGA-ABC123)"
                className="w-full px-3 py-2 rounded-lg bg-[#050A14] border border-slate-700 text-xs text-white font-mono-tabular placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                UID Free Fire
              </label>
              <input
                type="text"
                value={uid}
                onChange={(e) => onChangeUid(e.target.value)}
                placeholder="Ex: 123456789"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white font-mono-tabular focus:outline-none focus:border-sky-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nome no Jogo
              </label>
              <input
                type="text"
                value={gameName}
                onChange={(e) => onChangeGameName(e.target.value)}
                placeholder="Nick do jogador"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Método de Pagamento
            </label>
            <div className="grid grid-cols-1 gap-2">
              {getPaymentOptionsForRegion(region).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => onChangePaymentMethod(pm)}
                  className={`px-3 py-2.5 rounded-lg border text-left text-xs font-medium transition-colors flex items-center gap-2 ${
                    paymentMethod === pm
                      ? 'bg-sky-600/20 border-sky-500 text-white'
                      : 'bg-[#08101E] border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <CreditCard className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="truncate">{pm}</span>
                </button>
              ))}
            </div>
            <div className="mt-3 p-3 rounded-xl bg-[#08101E] border border-slate-800 space-y-2 text-[11px] text-slate-300">
              <div className="font-semibold text-sky-300">{regionPaymentGuide.title}</div>
              {regionPaymentGuide.cryptoOptionTitle && regionPaymentGuide.cryptoOptionBody && (
                <div>
                  <span className="font-semibold text-emerald-300">{regionPaymentGuide.cryptoOptionTitle}: </span>
                  <span>{regionPaymentGuide.cryptoOptionBody}</span>
                </div>
              )}
              {regionPaymentGuide.nonCryptoOptionTitle && regionPaymentGuide.nonCryptoOptionBody && (
                <div>
                  <span className="font-semibold text-sky-200">{regionPaymentGuide.nonCryptoOptionTitle}: </span>
                  <span>{regionPaymentGuide.nonCryptoOptionBody}</span>
                </div>
              )}
              <div className="text-amber-200/90 space-y-0.5">
                {regionPaymentGuide.warnings.map((w) => (
                  <div key={w}>• {w}</div>
                ))}
              </div>
            </div>
          </div>

          {isBankSelected && (
            <div className="p-3.5 rounded-xl bg-[#08101E] border border-sky-700/40 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                <ShieldCheck className="w-4 h-4" />
                <span>Dados de Transferência — {bankName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-slate-400">Número de Conta ({bankName})</div>
                  <code className="text-sm font-mono-tabular text-white">{bankAccount}</code>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(bankAccount);
                    setCopiedAcc(true);
                    setTimeout(() => setCopiedAcc(false), 2000);
                  }}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                >
                  {copiedAcc ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" /> Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" /> Copiar
                    </>
                  )}
                </button>
              </div>
              {checkoutInfo?.iban && (
                <div className="pt-2 border-t border-slate-800">
                  <div className="text-[11px] text-slate-400">IBAN ({bankName})</div>
                  <code className="text-xs sm:text-sm font-mono-tabular text-white break-all">
                    {checkoutInfo.iban}
                  </code>
                </div>
              )}
            </div>
          )}

          {createdOrder && (
            <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-600/40 text-xs text-emerald-200 space-y-1">
              <div>
                Pedido <strong>{createdOrder.id}</strong> registado como <strong>PENDENTE</strong>. Clica no botão verde abaixo para enviar o pedido ao dono no WhatsApp.
              </div>
              {createdOrder.couponCodeUsed && (
                <div className="text-amber-300 font-mono-tabular">
                  Cupom {createdOrder.couponCodeUsed} aplicado (-
                  {(createdOrder.discountKz || 0).toLocaleString('pt-PT')} Kz · uso único consumido).
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-xs text-red-200">
              {error}
            </div>
          )}

          <div className="space-y-3 pt-2">
            <button
              type="button"
              onClick={handleOrder}
              disabled={submitting || Boolean(banned)}
              className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {user ? 'Registar Pedido Pendente' : 'Entrar para Registar Pedido'}
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg transition-colors"
            >
              <MessageCircle className="w-5 h-5" />
              <span>💬 IR PARA O WHATSAPP PARA PAGAR</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

