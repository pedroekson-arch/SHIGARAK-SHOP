import React, { useEffect, useState } from 'react';
import {
  X,
  MessageCircle,
  Copy,
  Check,
  Loader2,
  CreditCard,
  ShieldCheck,
  Ban,
  Ticket,
} from 'lucide-react';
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
  OWNER_OFFICIAL_PHONE_DISPLAY,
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

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductItem | null;
  uid: string;
  gameName: string;
  region: RegionOption;
  currencyConfig?: CurrencyRateConfig;
  paymentMethod: PaymentMethod;
  onChangeUid: (v: string) => void;
  onChangeGameName: (v: string) => void;
  onChangePaymentMethod: (v: PaymentMethod) => void;
  user: ClientUser | null;
  token: string | null;
  banned: BannedEntry | null;
  coupons?: CouponRecord[];
  onOpenAuth: () => void;
  onOrderCreated: (order: OrderRecord) => void;
  onLoyaltyUpdated?: (payload: { user?: ClientUser; coupons?: CouponRecord[] }) => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  open,
  onClose,
  product,
  uid,
  gameName,
  region,
  currencyConfig,
  paymentMethod,
  onChangeUid,
  onChangeGameName,
  onChangePaymentMethod,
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
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState<'account' | 'iban' | null>(null);
  const [couponInput, setCouponInput] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    order: OrderRecord;
    whatsappMessage: string;
    whatsappUrl: string;
    iban?: string;
    bankName?: string;
    bankAccountNumber?: string;
    multicaixaNumber?: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setCreatedResult(null);
      setError('');
      setCouponInput('');
      return;
    }
    fetch('/api/checkout-info')
      .then((r) => r.json())
      .then((d) => setCheckoutInfo(d))
      .catch(() => {});
  }, [open]);

  if (!open || !product) return null;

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
  const savingsKz = Math.max(0, product.achigamePriceKz - effectivePriceKz);
  const bankName = checkoutInfo?.bankName || DEFAULT_BANK_NAME;
  const bankAccount = checkoutInfo?.bankAccountNumber || DEFAULT_BANK_ACCOUNT;
  const isBankSelected = isBankTransferMethod(paymentMethod);

  const activeCurrencyConfig = checkoutInfo?.currencyConfig || currencyConfig;
  const appliedInternationalPrices = !matchedActiveCoupon ? product.internationalPrices : undefined;
  const regionPaymentGuide = getRegionPaymentGuide(region);

  const previewWhatsappMsg = buildWhatsappOrderMessage({
    productName: product.name,
    priceKz: effectivePriceKz,
    region,
    uid: uid || 'A informar',
    gameName: gameName || 'Não informado',
    paymentMethod,
    orderId: createdResult?.order.id || 'NOVO-PEDIDO',
    iban: isBankSelected ? checkoutInfo?.iban : undefined,
    bankName: isBankSelected ? bankName : undefined,
    bankAccountNumber: isBankSelected ? bankAccount : undefined,
    couponCode: matchedActiveCoupon?.code,
    discountKz: couponDiscountKz,
    currencyConfig: activeCurrencyConfig,
    internationalPrices: appliedInternationalPrices,
  });

  const previewWhatsappUrl = buildWhatsappUrl(
    checkoutInfo?.whatsappNumber || '',
    previewWhatsappMsg
  );

  const handleConfirmOrder = async () => {
    if (!user) {
      onOpenAuth();
      return;
    }
    if (banned) return;
    if (!uid.trim() || uid.trim().length < 5) {
      setError('Insere o teu UID do Free Fire (mínimo 5 dígitos).');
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
        setError(data.error || 'Erro ao criar pedido.');
        return;
      }
      setCreatedResult(data);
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

  const handleCopy = (val: string, key: 'account' | 'iban') => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-[#0D1729] border border-slate-700/70 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0A1322]">
          <div>
            <h2 className="text-lg font-bold text-white">Checkout SHIGARAK SHOP</h2>
            <p className="text-xs text-slate-400">
              {DELIVERY_SEAL_TEXT} · {PAYMENT_SEAL_TEXT}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Fechar checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {banned ? (
            <div className="p-4 rounded-xl bg-red-950/60 border border-red-700/60 flex items-start gap-3">
              <Ban className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="text-sm text-red-200">
                Estás banido da loja ({banned.reason}). Não é possível finalizar compras.
              </div>
            </div>
          ) : createdResult ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-600/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-emerald-300">
                    FECHADO! ✅ Pedido {createdResult.order.id}
                  </span>
                  <span className="text-xs font-mono-tabular text-amber-300">
                    PENDENTE
                  </span>
                </div>
                <div className="text-sm text-slate-200 space-y-1">
                  <div>Produto: {createdResult.order.productName}</div>
                  <div className="font-mono-tabular">
                    Preço: {createdResult.order.priceDisplay} (Mercado{' '}
                    {product.achigamePriceKz.toLocaleString('pt-PT')} Kz · poupas{' '}
                    {Math.max(0, product.achigamePriceKz - createdResult.order.priceKz).toLocaleString(
                      'pt-PT'
                    )}{' '}
                    Kz)
                  </div>
                  {createdResult.order.couponCodeUsed && (
                    <div className="text-xs text-amber-300 font-mono-tabular">
                      Cupom aplicado: {createdResult.order.couponCodeUsed} (-
                      {(createdResult.order.discountKz || 0).toLocaleString('pt-PT')} Kz · uso único)
                    </div>
                  )}
                  <div className="font-mono-tabular">UID: {createdResult.order.uid}</div>
                  <div>Pagamento: {createdResult.order.paymentMethod}</div>
                </div>
              </div>

              {isBankSelected && (
                <div className="p-4 rounded-xl bg-[#08101E] border border-sky-700/40 space-y-3">
                  <div className="text-xs font-semibold text-sky-300">
                    Dados Bancários — {bankName}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">Número de Conta ({bankName})</div>
                      <code className="text-sm font-mono-tabular text-white">{bankAccount}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(bankAccount, 'account')}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'account' ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Copiar Conta
                        </>
                      )}
                    </button>
                  </div>
                  {checkoutInfo?.iban && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">IBAN ({bankName})</div>
                        <code className="text-xs sm:text-sm font-mono-tabular text-white break-all">
                          {checkoutInfo.iban}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(checkoutInfo.iban, 'iban')}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                      >
                        {copiedKey === 'iban' ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copiar IBAN
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {paymentMethod.includes('Multicaixa Express') && (
                <div className="p-4 rounded-xl bg-[#08101E] border border-sky-700/40 space-y-1">
                  <div className="text-xs font-medium text-sky-300">
                    Multicaixa Express / PayPay do Dono
                  </div>
                  <div className="text-sm font-mono-tabular text-white">
                    {checkoutInfo?.multicaixaNumber || OWNER_OFFICIAL_PHONE_DISPLAY}
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-300 leading-relaxed">
                O teu pedido foi registado como <strong>PENDENTE</strong>. Clica no botão verde abaixo para enviares a mensagem automática ao dono no WhatsApp. Assim que ele confirmar o pagamento e os pontos, o pedido muda para <strong>VENDIDA (✅ V)</strong>.
              </p>

              <a
                href={createdResult.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg transition-colors"
              >
                <MessageCircle className="w-5 h-5" />
                <span>💬 IR PARA O WHATSAPP PARA PAGAR</span>
              </a>
            </div>
          ) : (
            <>
              <div className="p-4 rounded-xl bg-[#08101E] border border-slate-800 flex items-center justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-400">{STORE_COMPARISON_TITLE}</div>
                  <div className="text-base font-bold text-white mt-0.5">{product.name}</div>
                  <div className="text-xs text-emerald-400 mt-0.5 tabular-nums">
                    Preço normal: {product.achigamePriceKz.toLocaleString('pt-PT')} Kz · Poupas{' '}
                    {savingsKz.toLocaleString('pt-PT')} Kz
                  </div>
                  {matchedActiveCoupon && (
                    <div className="text-[11px] text-amber-300 mt-1 font-mono-tabular">
                      Cupom {matchedActiveCoupon.code} (-{matchedActiveCoupon.discountPercent}% · -
                      {couponDiscountKz.toLocaleString('pt-PT')} Kz)
                    </div>
                  )}
                </div>
                <div className="text-right shrink-0">
                  {matchedActiveCoupon && (
                    <div className="text-xs text-slate-500 line-through font-mono-tabular">
                      {formatPriceByRegion(product.priceKz, region, activeCurrencyConfig, product.internationalPrices)}
                    </div>
                  )}
                  <div className="text-lg font-bold text-sky-400 font-mono-tabular">
                    {formatPriceByRegion(effectivePriceKz, region, activeCurrencyConfig, appliedInternationalPrices)}
                  </div>
                  {region !== 'Angola' && (
                    <div className="text-[11px] text-sky-300/80 font-mono-tabular">
                      {INTERNATIONAL_FEE_NOTE} · Base: {effectivePriceKz.toLocaleString('pt-PT')} Kz
                    </div>
                  )}
                  <div className="text-xs text-slate-400">{region}</div>
                </div>
              </div>

              {user && (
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
                    placeholder="Insere código (ex: SHIGA-ABC123) se tiveres"
                    className="w-full px-3 py-2 rounded-lg bg-[#050A14] border border-slate-700 text-xs text-white font-mono-tabular placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    UID do Free Fire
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
                    placeholder="Opcional"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-[#08101E] border border-slate-700 text-sm text-white focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-2">
                  Forma de Pagamento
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
                <div className="mt-3 p-3 rounded-xl bg-[#08101E] border border-slate-800 space-y-1.5 text-[11px] text-slate-300">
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
                <div className="p-3.5 rounded-xl bg-[#08101E] border border-sky-700/40 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Transferência {bankName} (Conta & IBAN no Checkout)</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">Conta {bankName}</div>
                      <code className="text-sm font-mono-tabular text-white">{bankAccount}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(bankAccount, 'account')}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === 'account' ? (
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

                  {checkoutInfo?.iban ? (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                      <div className="min-w-0">
                        <div className="text-[11px] text-slate-400">IBAN ({bankName})</div>
                        <code className="text-xs sm:text-sm font-mono-tabular text-white break-all">
                          {checkoutInfo.iban}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(checkoutInfo.iban, 'iban')}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 flex items-center gap-1 shrink-0"
                      >
                        {copiedKey === 'iban' ? (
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
                  ) : (
                    <p className="text-[11px] text-slate-400">
                      Podes transferir para a conta {bankName} {bankAccount} ou pedir o IBAN ao dono no WhatsApp abaixo.
                    </p>
                  )}
                </div>
              )}

              {error && (
                <div className="p-3 rounded-lg bg-red-950/60 border border-red-700/60 text-xs text-red-200">
                  {error}
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmOrder}
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {user
                    ? 'Registar Pedido Pendente & Ir para WhatsApp'
                    : 'Entrar na Conta para Registar Pedido'}
                </button>

                <a
                  href={previewWhatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>💬 IR PARA O WHATSAPP PARA PAGAR</span>
                </a>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

