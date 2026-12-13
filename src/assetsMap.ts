import heroDiamonds from './assets/images/hero_freefire_diamonds_1796388308160.jpg';
import diamondPackTier from './assets/images/diamond_pack_tier_1796388308673.jpg';
import booyahPassEmblem from './assets/images/booyah_pass_emblem_1796388309276.jpg';
import shigaBotAvatar from './assets/images/shigabot_avatar_1796388309598.jpg';
import bannerNatal from './assets/images/banner_natal_shigarak_1796902631812.jpg';
import bannerLojaOficial from './assets/images/banner_loja_oficial_1796902632048.jpg';
import bannerAnoNovo from './assets/images/banner_ano_novo_1796902632842.jpg';
import bannerFeriados from './assets/images/banner_feriados_angola_1796902633050.jpg';
import { STORE_BACKGROUND_IMAGE, type ProductItem } from './shared/catalog.ts';

export const STORE_ASSETS = {
  heroDiamonds,
  diamondPackTier,
  booyahPassEmblem,
  shigaBotAvatar,
  bannerNatal,
  bannerLojaOficial,
  bannerAnoNovo,
  bannerFeriados,
  storeBackground: STORE_BACKGROUND_IMAGE,
};

export function resolveBannerImageUrl(imageUrl?: string | null): string {
  const val = (imageUrl || '').trim();
  if (!val || val === 'preset:hero') return heroDiamonds;
  if (val === 'preset:natal') return bannerNatal;
  if (val === 'preset:loja') return bannerLojaOficial;
  if (val === 'preset:anonovo') return bannerAnoNovo;
  if (val === 'preset:feriados') return bannerFeriados;
  if (val === 'preset:diamonds') return diamondPackTier;
  if (val === 'preset:pass') return booyahPassEmblem;
  if (val === 'preset:emblem') return STORE_BACKGROUND_IMAGE;
  return val;
}

export function resolveProductImageUrl(item: Pick<ProductItem, 'imageType' | 'customImageUrl'>): string {
  if (item.customImageUrl && item.customImageUrl.trim()) {
    return item.customImageUrl.trim();
  }
  return item.imageType === 'diamonds' ? diamondPackTier : booyahPassEmblem;
}

