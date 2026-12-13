import React, { useState } from 'react';
import {
  Download,
  Monitor,
  Smartphone,
  CheckCircle2,
  X,
  ExternalLink,
  Copy,
  Check,
  Link2,
} from 'lucide-react';
import { copyTextReliable } from '../lib/api.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import {
  buildPersonalizedStoreUrl,
  DEFAULT_BANK_ACCOUNT,
  DEFAULT_BANK_NAME,
  DEFAULT_CURRENCY_CONFIG,
  DELIVERY_SEAL_TEXT,
  INTERNATIONAL_FEE_NOTE,
  OWNER_DEFAULT_WHATSAPP,
  PAYMENT_SEAL_TEXT,
  STORE_BACKGROUND_IMAGE,
  STORE_BRAND_PATH,
  STORE_COMPARISON_TITLE,
  type ProductItem,
  type PublicOwnerConfig,
} from '../shared/catalog.ts';

interface AppDownloadModalProps {
  open: boolean;
  onClose: () => void;
  products: ProductItem[];
  ownerPublic: PublicOwnerConfig;
}

function triggerBlobDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function getTargetStoreUrl(): string {
  if (typeof window === 'undefined') return STORE_BRAND_PATH;
  return buildPersonalizedStoreUrl(window.location.origin, STORE_BRAND_PATH);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildStandaloneAppHtml(params: {
  deviceLabel: string;
  storeUrl: string;
  originUrl: string;
  products: ProductItem[];
  ownerPublic: PublicOwnerConfig;
}): string {
  const safeUrl = escapeHtml(params.storeUrl);
  const safeOrigin = escapeHtml(params.originUrl);
  const safeCoverUrl = escapeHtml(`${params.originUrl}${STORE_BACKGROUND_IMAGE}`);
  const waDigits =
    (params.ownerPublic.whatsappConfigured
      ? params.ownerPublic.whatsappDisplay.replace(/\D/g, '')
      : '') || OWNER_DEFAULT_WHATSAPP;
  const bankName = escapeHtml(params.ownerPublic.bankName || DEFAULT_BANK_NAME);
  const bankAcc = escapeHtml(params.ownerPublic.bankAccountNumber || DEFAULT_BANK_ACCOUNT);

  const productsJson = JSON.stringify(
    params.products.map((p) => ({
      id: p.id,
      name: p.name,
      priceKz: p.priceKz,
      internationalPrices: p.internationalPrices || null,
      achigamePriceKz: p.achigamePriceKz,
    }))
  );

  return `<!doctype html>
<html lang="pt">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="theme-color" content="#070D19" />
  <link rel="icon" type="image/png" sizes="192x192" href="${safeOrigin}/pwa-192x192.png" />
  <link rel="apple-touch-icon" href="${safeOrigin}/apple-touch-icon.png" />
  <title>SHIGARAK SHOP — ${escapeHtml(params.deviceLabel)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #070D19;
      color: #F1F5F9;
      padding: 20px;
    }
    .wrap { max-width: 560px; margin: 0 auto; }
    .card {
      background: #0D1729;
      border: 1px solid #1E293B;
      border-radius: 18px;
      padding: 22px;
      margin-bottom: 16px;
    }
    .cover {
      width: 100%;
      aspect-ratio: 1 / 1;
      max-height: 260px;
      object-fit: cover;
      object-position: center;
      border-radius: 14px;
      border: 1px solid #1E293B;
      margin-bottom: 16px;
      display: block;
    }
    .kicker { font-size: 12px; font-weight: 700; color: #38BDF8; margin-bottom: 6px; }
    h1 { margin: 0 0 8px; font-size: 22px; font-weight: 800; color: #fff; }
    p { margin: 0 0 14px; font-size: 13px; line-height: 1.5; color: #94A3B8; }
    label { display: block; font-size: 12px; font-weight: 600; color: #CBD5E1; margin: 12px 0 6px; }
    input, select {
      width: 100%;
      padding: 11px 12px;
      border-radius: 10px;
      border: 1px solid #334155;
      background: #08101E;
      color: #fff;
      font-size: 14px;
    }
    .btn {
      display: block;
      width: 100%;
      text-align: center;
      padding: 13px 18px;
      border-radius: 12px;
      border: 0;
      font-weight: 700;
      font-size: 14px;
      text-decoration: none;
      cursor: pointer;
      margin-top: 12px;
    }
    .btn-wa { background: #059669; color: #fff; }
    .btn-web { background: #0284C7; color: #fff; }
    .bank { font-size: 12px; color: #7DD3FC; margin-top: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <img class="cover" src="${safeCoverUrl}" alt="SHIGARAK SHOP" onerror="this.style.display='none'" />
      <div class="kicker">${escapeHtml(STORE_COMPARISON_TITLE)} · ${escapeHtml(params.deviceLabel)}</div>
      <h1>SHIGARAK SHOP</h1>
      <p>${escapeHtml(DELIVERY_SEAL_TEXT)} · ${escapeHtml(PAYMENT_SEAL_TEXT)}. App offline pronta para encomendar no WhatsApp.</p>

      <label for="reg">Região / Moeda</label>
      <select id="reg">
        <option value="Angola">Angola (Kz)</option>
        <option value="Brasil">Brasil (BRL)</option>
        <option value="Portugal">Portugal (EUR)</option>
        <option value="Moçambique">Moçambique (MZN)</option>
        <option value="Europa">Europa (EUR)</option>
        <option value="USA">USA (USD)</option>
        <option value="Outro">Outro (USD)</option>
      </select>
      <div id="feeNote" class="bank">Angola: Preço normal · Multicaixa Express · Sem taxa</div>

      <label for="pkg">Escolher Pacote</label>
      <select id="pkg"></select>

      <label for="uid">Teu UID Free Fire</label>
      <input id="uid" type="text" placeholder="Ex: 123456789" />

      <label for="nick">Nome no Jogo (opcional)</label>
      <input id="nick" type="text" placeholder="Teu nick" />

      <label for="pay">Forma de Pagamento</label>
      <select id="pay"></select>

      <div id="payHelp" class="bank">${bankName} · Conta: ${bankAcc}</div>

      <a id="waBtn" class="btn btn-wa" href="#" target="_blank" rel="noopener noreferrer">
        IR PARA O WHATSAPP PARA PAGAR
      </a>
      <a class="btn btn-web" href="${safeUrl}" target="_blank" rel="noopener noreferrer">
        Abrir Loja Completa Online
      </a>
    </div>
  </div>
  <script>
    var products = ${productsJson};
    var waDigits = ${JSON.stringify(waDigits)};
    var fx = ${JSON.stringify(DEFAULT_CURRENCY_CONFIG)};
    var feeNoteLabel = ${JSON.stringify(INTERNATIONAL_FEE_NOTE)};
    var regEl = document.getElementById('reg');
    var feeNoteEl = document.getElementById('feeNote');
    var pkgEl = document.getElementById('pkg');
    var uidEl = document.getElementById('uid');
    var nickEl = document.getElementById('nick');
    var payEl = document.getElementById('pay');
    var payHelpEl = document.getElementById('payHelp');
    var waBtn = document.getElementById('waBtn');

    function formatRegionPrice(p, region) {
      if (region === 'Angola') return p.priceKz + ' Kz';
      if (p.internationalPrices) {
        if (region === 'Brasil') return 'R$' + Number(p.internationalPrices.brl).toFixed(2);
        if (region === 'Portugal' || region === 'Europa') return Number(p.internationalPrices.eur).toFixed(2) + '€';
        if (region === 'Moçambique') return Math.round(p.internationalPrices.mzn) + ' MT';
        return '$' + Number(p.internationalPrices.usd).toFixed(2);
      }
      var gross = Math.ceil(p.priceKz * (1 + fx.internationalFeePercent / 100));
      if (region === 'Brasil') return 'R$' + (Math.ceil((gross / fx.brlRateKz) * 100) / 100).toFixed(2);
      if (region === 'Portugal' || region === 'Europa') return (Math.ceil((gross / fx.eurRateKz) * 100) / 100).toFixed(2) + '€';
      if (region === 'Moçambique') return Math.round(gross / fx.mznRateKz) + ' MT';
      return '$' + (Math.ceil((gross / fx.usdRateKz) * 100) / 100).toFixed(2);
    }

    function renderPackages() {
      var prev = pkgEl.value;
      var region = regEl.value;
      pkgEl.innerHTML = '';
      products.forEach(function(p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name + ' — ' + formatRegionPrice(p, region);
        pkgEl.appendChild(opt);
      });
      if (prev) pkgEl.value = prev;
    }

    function renderPayments() {
      var region = regEl.value;
      var opts = ['WhatsApp'];
      if (region === 'Angola') {
        opts = ['Multicaixa Express / PayPay', 'Multicaixa Express', 'Transferência / ${bankName} (Conta: ${bankAcc})', 'WhatsApp'];
        feeNoteEl.textContent = 'Angola: Preço normal · Multicaixa Express · Sem taxa';
        payHelpEl.textContent = '${bankName} · Conta: ${bankAcc} · Multicaixa Express: 930 548 984';
      } else {
        var noCrypto = 'Visa (Link PayPal ou Payoneer)';
        if (region === 'Brasil') noCrypto = 'Pix / Visa (Binance P2P ou PayPal)';
        if (region === 'Portugal' || region === 'Europa') noCrypto = 'MB Way / Visa / SEPA (Payoneer ou PayPal)';
        if (region === 'Moçambique') noCrypto = 'e-Mola / m-Pesa / Visa (Binance P2P)';
        opts = ['USDT (RedotPay / Binance - BEP20/TRC20/Solana/Arbitrum/TON)', noCrypto, 'WhatsApp'];
        feeNoteEl.textContent = feeNoteLabel + ' · NÃO usar ERC20 nem Wise para receber em Angola';
        payHelpEl.textContent = 'COM CRIPTO: USDT (BEP20/TRC20/Solana/Arbitrum/TON, min 1 USDT) · Comprovativo WhatsApp 930 548 984';
      }
      payEl.innerHTML = '';
      opts.forEach(function(m) {
        var o = document.createElement('option');
        o.value = m;
        o.textContent = m;
        payEl.appendChild(o);
      });
    }

    function updateWaLink() {
      var region = regEl.value;
      var selected = products.find(function(p) { return p.id === pkgEl.value; }) || products[0];
      var uid = (uidEl.value || '').trim() || 'A informar';
      var nick = (nickEl.value || '').trim() || 'Não informado';
      var pay = payEl.value;
      var priceTxt = formatRegionPrice(selected, region) + (region !== 'Angola' ? ' (' + feeNoteLabel + ')' : '');
      var msg = 'Olá SHIGARAK SHOP, quero fechar a compra pelo App. Produto: ' + selected.name +
        ' | Preço: ' + priceTxt + ' | Região: ' + region + ' | Meu UID: ' + uid +
        ' | Nome no jogo: ' + nick + ' | Pagamento: ' + pay + '. Vou pagar agora e mandar o comprovativo aqui.';
      waBtn.href = 'https://wa.me/' + waDigits + '?text=' + encodeURIComponent(msg);
    }

    regEl.addEventListener('change', function() { renderPackages(); renderPayments(); updateWaLink(); });
    pkgEl.addEventListener('change', updateWaLink);
    uidEl.addEventListener('input', updateWaLink);
    nickEl.addEventListener('input', updateWaLink);
    payEl.addEventListener('change', updateWaLink);
    renderPackages();
    renderPayments();
    updateWaLink();
  </script>
</body>
</html>`;
}

export const AppDownloadModal: React.FC<AppDownloadModalProps> = ({
  open,
  onClose,
  products,
  ownerPublic,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [installedNow, setInstalledNow] = useState(false);
  const [downloadedNotice, setDownloadedNotice] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [showManualCopy, setShowManualCopy] = useState(false);

  if (!open) return null;

  const targetStoreUrl = getTargetStoreUrl();
  const installStoreUrl = `${targetStoreUrl}?install=1`;

  const handleCopyLink = async () => {
    const ok = await copyTextReliable(targetStoreUrl);
    if (ok) {
      setCopiedLink(true);
      setShowManualCopy(false);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } else {
      setShowManualCopy(true);
    }
  };

  const handleNativeInstall = async () => {
    const ok = await install();
    if (ok) setInstalledNow(true);
  };

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleDownloadMobile = () => {
    const html = buildStandaloneAppHtml({
      deviceLabel: 'App Telefone',
      storeUrl: targetStoreUrl,
      originUrl,
      products,
      ownerPublic,
    });
    triggerBlobDownload('SHIGARAK-SHOP-Telefone.html', html, 'text/html;charset=utf-8');
    setDownloadedNotice('SHIGARAK-SHOP-Telefone.html descarregado com sucesso!');
  };

  const handleDownloadPcHtml = () => {
    const html = buildStandaloneAppHtml({
      deviceLabel: 'App PC',
      storeUrl: targetStoreUrl,
      originUrl,
      products,
      ownerPublic,
    });
    triggerBlobDownload('SHIGARAK-SHOP-PC.html', html, 'text/html;charset=utf-8');
    setDownloadedNotice('SHIGARAK-SHOP-PC.html descarregado com sucesso!');
  };

  const handleDownloadWindowsUrl = () => {
    const shortcut = `[InternetShortcut]\r\nURL=${targetStoreUrl}\r\nIconFile=${originUrl}/favicon.ico\r\nIconIndex=0\r\n`;
    triggerBlobDownload('SHIGARAK-SHOP.url', shortcut, 'text/plain;charset=utf-8');
    setDownloadedNotice('Atalho SHIGARAK-SHOP.url descarregado com sucesso!');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl bg-[#0D1729] border border-slate-700/70 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-[#0A1322]">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={STORE_BACKGROUND_IMAGE}
              alt="Ícone Oficial SHIGARAK SHOP"
              className="w-11 h-11 rounded-xl object-cover object-center border border-sky-400/40 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-white truncate">
                Baixar App SHIGARAK SHOP
              </h2>
              <p className="text-xs text-slate-400 mt-0.5 truncate">
                Disponível para PC (Windows, Mac, Linux) e Telefone (Android &amp; iPhone)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Fechar janela de download"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {(isInstalled || installedNow) && (
            <div className="p-3.5 rounded-xl bg-emerald-950/50 border border-emerald-600/40 text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>A aplicação SHIGARAK SHOP já está instalada neste dispositivo.</span>
            </div>
          )}

          {downloadedNotice && (
            <div className="p-3.5 rounded-xl bg-sky-950/60 border border-sky-600/40 text-xs text-sky-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
              <span>{downloadedNotice}</span>
            </div>
          )}

          <div className="rounded-xl bg-[#08101E] border border-slate-800 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex items-center gap-2.5 flex-1">
                <Link2 className="w-4 h-4 text-sky-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-slate-400 font-medium">
                    Link Oficial Direto da Loja
                  </div>
                  <a
                    href={targetStoreUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-mono-tabular text-sky-300 hover:text-sky-200 underline truncate block"
                  >
                    {targetStoreUrl}
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyLink}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar Link
                  </>
                )}
              </button>
            </div>
            {showManualCopy && (
              <input
                type="text"
                readOnly
                value={targetStoreUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="w-full px-3 py-1.5 rounded-lg bg-[#060C17] border border-sky-700/60 text-xs font-mono-tabular text-sky-200 focus:outline-none"
              />
            )}
          </div>

          {isInstallable && !isInstalled && (
            <button
              type="button"
              onClick={handleNativeInstall}
              className="w-full py-3.5 px-5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-sm flex items-center justify-center gap-2.5 shadow-lg transition-colors"
            >
              <Download className="w-5 h-5" />
              <span>Instalar App Diretamente Agora (1 Clique)</span>
            </button>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Telefone */}
            <div className="rounded-xl bg-[#08101E] border border-slate-800 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-lg bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center">
                  <Smartphone className="w-5 h-5 text-emerald-400" />
                </div>
                <h3 className="text-sm font-bold text-white">Para Telefone (Android & iOS)</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  {isIOS
                    ? 'No iPhone/iPad: toca em Partilhar e "Adicionar ao Ecrã Principal", ou baixa o App offline direto abaixo.'
                    : 'Baixa o App offline da SHIGARAK SHOP direto no telefone (funciona sem bloqueio de cookies!) ou abre em nova aba para instalar no ecrã inicial.'}
                </p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadMobile}
                  className="w-full py-2.5 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Baixar App Telefone
                </button>
                <a
                  href={installStoreUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir no Chrome (Instalar App)
                </a>
              </div>
            </div>

            {/* PC */}
            <div className="rounded-xl bg-[#08101E] border border-slate-800 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="w-10 h-10 rounded-lg bg-sky-600/20 border border-sky-500/30 flex items-center justify-center">
                  <Monitor className="w-5 h-5 text-sky-400" />
                </div>
                <h3 className="text-sm font-bold text-white">Para PC (Windows, Mac, Linux)</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Baixa a versão offline/desktop da loja ou o atalho do ambiente de trabalho diretamente para o teu computador.
                </p>
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={handleDownloadPcHtml}
                  className="w-full py-2.5 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Baixar App PC (.html)
                </button>
                <button
                  type="button"
                  onClick={handleDownloadWindowsUrl}
                  className="w-full py-2 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Atalho Windows (.url)
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
