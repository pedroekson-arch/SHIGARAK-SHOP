import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Footprints,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Volume2,
} from 'lucide-react';
import shigaBotHumanImg from '../assets/images/shiga_bot_human_1797066304231.jpg';
import shigaIaHumanImg from '../assets/images/shiga_ia_human_1797066304127.jpg';
import type { ShigaBotGuideTargetId } from '../shared/catalog.ts';

export type BotBodyPose =
  | 'idle'
  | 'greeting'
  | 'walking'
  | 'thinking'
  | 'speaking'
  | 'listening'
  | 'guide_uid'
  | 'guide_buy'
  | 'guide_pay'
  | 'point_left'
  | 'point_right'
  | 'success'
  | 'guard';

export interface BotBodyGuideStep {
  id: string;
  label: string;
  pose: BotBodyPose;
  title: string;
  instruction: string;
  targetId?: ShigaBotGuideTargetId;
}

interface HumanHologramFigureProps {
  theme: 'store' | 'owner';
  pose: BotBodyPose;
  facing?: 'left' | 'right';
  compact?: boolean;
  uidSuffix?: string;
}

export const HumanHologramFigure: React.FC<HumanHologramFigureProps> = ({
  theme,
  pose,
  facing = 'right',
  compact = false,
  uidSuffix = 'stage',
}) => {
  const isOwner = theme === 'owner';
  const heroImage = isOwner ? shigaIaHumanImg : shigaBotHumanImg;

  const isWalking = pose === 'walking';
  const isSpeaking = pose === 'speaking';
  const isListening = pose === 'listening';
  const isThinking = pose === 'thinking';
  const isGuard = pose === 'guard';
  const isSuccess = pose === 'success' || pose === 'greeting';
  const isPointLeft = pose === 'point_left';
  const isPointRight =
    pose === 'point_right' ||
    pose === 'guide_uid' ||
    pose === 'guide_buy' ||
    pose === 'guide_pay';

  const accentColor = isGuard
    ? '#EF4444'
    : isOwner
      ? '#F59E0B'
      : '#38BDF8';
  const secondaryColor = isGuard
    ? '#FCA5A5'
    : isOwner
      ? '#FDE68A'
      : '#BAE6FD';

  const flipScaleX = facing === 'left' ? -1 : 1;
  const poseMotionClass = isWalking
    ? 'shiga-holo-walk'
    : isSpeaking
      ? 'shiga-holo-speak'
      : 'shiga-holo-hover';

  return (
    <div
      className="relative w-full h-full flex items-center justify-center overflow-hidden select-none"
      data-holo-id={`shiga-holo-${theme}-${uidSuffix}`}
      aria-hidden="true"
    >
      <style>{`
        @keyframes shigaHoloHover {
          0%, 100% { transform: translateY(0px) scale(1); }
          50% { transform: translateY(-2.5px) scale(1.012); }
        }
        @keyframes shigaHoloWalk {
          0%, 100% { transform: translateY(0px) rotate(-1.6deg); }
          50% { transform: translateY(-3.5px) rotate(1.6deg); }
        }
        @keyframes shigaHoloSpeak {
          0%, 100% { transform: translateY(0px) scale(1.01); }
          50% { transform: translateY(-1.5px) scale(1.03); }
        }
        @keyframes shigaScanSweep {
          0% { transform: translateY(-110%); opacity: 0; }
          15% { opacity: 0.72; }
          85% { opacity: 0.72; }
          100% { transform: translateY(115%); opacity: 0; }
        }
        @keyframes shigaRingSpin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
        @keyframes shigaWavePulse {
          0%, 100% { transform: scale(0.92); opacity: 0.35; }
          50% { transform: scale(1.08); opacity: 0.85; }
        }
        @media (prefers-reduced-motion: reduce) {
          .shiga-holo-hover, .shiga-holo-walk, .shiga-holo-speak, .shiga-scan-sweep, .shiga-reticle-spin, .shiga-wave-pulse {
            animation: none !important;
          }
        }
      `}</style>

      {/* Ambient volumetric projection backdrop glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background: isOwner
            ? 'radial-gradient(circle at 50% 48%, rgba(245,158,11,0.24) 0%, rgba(185,28,28,0.12) 48%, transparent 78%)'
            : 'radial-gradient(circle at 50% 48%, rgba(56,189,248,0.26) 0%, rgba(14,165,233,0.12) 48%, transparent 78%)',
        }}
      />

      {/* Thin cinematic HUD projection reticle rings behind human figure */}
      <svg
        viewBox="0 0 120 120"
        className={`shiga-reticle-spin absolute ${
          compact ? 'w-[90px] h-[90px]' : 'w-[106px] h-[106px]'
        } opacity-60 pointer-events-none`}
        style={{
          animation: isThinking
            ? 'shigaRingSpin 4.5s linear infinite'
            : 'shigaRingSpin 18s linear infinite',
        }}
      >
        <circle
          cx="60"
          cy="60"
          r="53"
          fill="none"
          stroke={accentColor}
          strokeWidth="0.9"
          strokeDasharray="16 8 4 8"
          strokeOpacity="0.65"
        />
        <circle
          cx="60"
          cy="60"
          r="43"
          fill="none"
          stroke={secondaryColor}
          strokeWidth="0.7"
          strokeDasharray="22 10 3 10"
          strokeOpacity="0.45"
        />
      </svg>

      {/* Bottom holographic floor emitter cone & ring */}
      <div
        className="absolute bottom-1 left-1/2 -translate-x-1/2 w-[78%] h-3 rounded-full pointer-events-none"
        style={{
          background: `radial-gradient(ellipse at center, ${accentColor}88 0%, ${accentColor}22 58%, transparent 78%)`,
          boxShadow: `0 0 16px ${accentColor}66`,
        }}
      />

      {/* Photorealistic Full-Body Human Hologram */}
      <div
        className={`relative z-10 w-full h-full flex items-end justify-center ${poseMotionClass}`}
        style={{
          animation: isWalking
            ? 'shigaHoloWalk 0.56s ease-in-out infinite'
            : isSpeaking
              ? 'shigaHoloSpeak 0.45s ease-in-out infinite'
              : 'shigaHoloHover 3.8s ease-in-out infinite',
        }}
      >
        <img
          src={heroImage}
          alt={isOwner ? 'SHIGA IA Holograma Humano' : 'SHIGA BOT Holograma Humano'}
          referrerPolicy="no-referrer"
          draggable={false}
          className="w-full h-full object-contain object-bottom mix-blend-screen pointer-events-none"
          style={{
            transform: `scaleX(${flipScaleX})`,
            filter: isSpeaking
              ? `drop-shadow(0 0 12px ${accentColor}99) brightness(1.12) contrast(1.06)`
              : isSuccess
                ? `drop-shadow(0 0 10px #34D39988) brightness(1.08)`
                : `drop-shadow(0 0 9px ${accentColor}66) contrast(1.05)`,
            maskImage:
              'radial-gradient(ellipse 84% 92% at 50% 48%, #000 72%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 84% 92% at 50% 48%, #000 72%, transparent 100%)',
          }}
        />
      </div>

      {/* Volumetric Cinema Scanlines Overlay (Ironheart / Vision Quest texture) */}
      <div
        className="absolute inset-0 z-20 pointer-events-none opacity-30"
        style={{
          backgroundImage:
            'repeating-linear-gradient(to bottom, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 1px, transparent 1px, transparent 3.5px)',
        }}
      />

      {/* Travelling vertical volumetric scanner sweep */}
      <div
        className="shiga-scan-sweep absolute inset-x-0 top-0 h-8 z-20 pointer-events-none"
        style={{
          background: `linear-gradient(to bottom, transparent, ${accentColor}44, transparent)`,
          animation: 'shigaScanSweep 3.4s linear infinite',
        }}
      />

      {/* Acoustic Wave Ring when speaking or listening */}
      {(isSpeaking || isListening) && (
        <div
          className="shiga-wave-pulse absolute bottom-2 right-2 z-30 flex items-center justify-center w-6 h-6 rounded-full border"
          style={{
            borderColor: accentColor,
            backgroundColor: 'rgba(3, 10, 24, 0.78)',
            animation: 'shigaWavePulse 0.75s ease-in-out infinite',
          }}
        >
          <Volume2 className="w-3.5 h-3.5" style={{ color: secondaryColor }} />
        </div>
      )}

      {/* Directional Hologram Pointer Indicator when guiding left/right */}
      {isPointLeft && !isWalking && (
        <div
          className="shiga-wave-pulse absolute left-1 top-1/2 -translate-y-1/2 z-30 flex items-center justify-center w-5 h-5 rounded-full border"
          style={{
            borderColor: accentColor,
            backgroundColor: 'rgba(4, 12, 28, 0.85)',
            animation: 'shigaWavePulse 0.9s ease-in-out infinite',
          }}
        >
          <ChevronLeft className="w-3.5 h-3.5" style={{ color: secondaryColor }} />
        </div>
      )}
      {isPointRight && !isWalking && (
        <div
          className="shiga-wave-pulse absolute right-1 top-1/2 -translate-y-1/2 z-30 flex items-center justify-center w-5 h-5 rounded-full border"
          style={{
            borderColor: accentColor,
            backgroundColor: 'rgba(4, 12, 28, 0.85)',
            animation: 'shigaWavePulse 0.9s ease-in-out infinite',
          }}
        >
          <ChevronRight className="w-3.5 h-3.5" style={{ color: secondaryColor }} />
        </div>
      )}
    </div>
  );
};

interface ShigaBotBodyStageProps {
  theme: 'store' | 'owner';
  pose: BotBodyPose;
  activeGuideTitle?: string;
  activeGuideText?: string;
  guides: BotBodyGuideStep[];
  activeGuideId?: string | null;
  onSelectGuide: (guide: BotBodyGuideStep) => void;
  permissionsCount: { granted: number; total: number };
  permissionsOpen: boolean;
  onTogglePermissions: () => void;
  roamAllowed?: boolean;
  onStartRoam?: () => void;
}

export const ShigaBotBodyStage: React.FC<ShigaBotBodyStageProps> = ({
  theme,
  pose,
  activeGuideTitle,
  activeGuideText,
  guides,
  activeGuideId,
  onSelectGuide,
  permissionsCount,
  permissionsOpen,
  onTogglePermissions,
  roamAllowed = true,
  onStartRoam,
}) => {
  const isOwner = theme === 'owner';

  const palette = isOwner
    ? {
        bg: 'bg-gradient-to-br from-[#28080E] via-[#1B0509] to-[#120306]',
        border: 'border-red-800/70',
        textMuted: 'text-red-200/85',
        btnIdle: 'bg-red-950/90 hover:bg-red-900 border-red-800/70 text-red-100',
        btnActive: 'bg-amber-500 border-amber-400 text-slate-950 font-bold',
      }
    : {
        bg: 'bg-gradient-to-br from-[#0F203E] via-[#0B162C] to-[#070E1C]',
        border: 'border-sky-500/35',
        textMuted: 'text-slate-300',
        btnIdle: 'bg-slate-800/90 hover:bg-slate-700 border-slate-700 text-slate-200',
        btnActive: 'bg-sky-500 border-sky-400 text-slate-950 font-bold',
      };

  const assistantName = isOwner ? 'SHIGA IA' : 'SHIGA BOT';

  const statusHeadline =
    activeGuideTitle ||
    (pose === 'speaking'
      ? `${assistantName} a falar por áudio...`
      : pose === 'thinking'
        ? `${assistantName} a pesquisar e calcular...`
        : pose === 'listening'
          ? 'A ouvir-te agora...'
          : pose === 'success'
            ? 'Pronto e confirmado!'
            : pose === 'guard'
              ? 'Acesso restringido'
              : isOwner
                ? 'SHIGA IA · Modo Dono'
                : 'SHIGA BOT · Assistente da Loja');

  const defaultBodyHint =
    activeGuideText ||
    (pose === 'guide_uid'
      ? '1. Abre o Free Fire e copia o teu UID · 2. Cola no campo UID · 3. Escolhe o pacote.'
      : pose === 'guide_buy'
        ? 'Escolhe diamantes ou Passe Booyah e confirma com o teu UID — entrega em 5 min via ID.'
        : pose === 'guide_pay'
          ? isOwner
            ? 'Usa os filtros de Vendas e Banidos para aprovar, reverter ou remover a qualquer momento.'
            : 'Paga via Multicaixa Express (Angola) ou Cripto/Banco (Exterior) e envia o comprovativo.'
          : isOwner
            ? 'Holograma humano SHIGA IA com controlo exclusivo do dono, internet aberta e instruções por áudio.'
            : 'Holograma humano SHIGA BOT — toca nos guias ou em Andar na Tela para ouvir instruções por áudio.');

  return (
    <div className={`mx-4 mt-3 rounded-2xl border ${palette.border} ${palette.bg} p-3 sm:p-3.5 space-y-2.5 shadow-lg`}>
      <div className="flex items-center gap-3.5">
        {/* Realistic Cinema Human Hologram Projection Chamber */}
        <div
          className={`relative w-24 h-32 sm:w-28 sm:h-36 shrink-0 flex items-center justify-center rounded-xl border overflow-hidden select-none ${
            isOwner
              ? 'bg-[#090204] border-amber-500/35 shadow-[0_0_24px_-6px_rgba(245,158,11,0.38)]'
              : 'bg-[#020814] border-sky-400/35 shadow-[0_0_24px_-6px_rgba(56,189,248,0.4)]'
          }`}
          aria-hidden="true"
        >
          <HumanHologramFigure theme={theme} pose={pose} uidSuffix={`stage-${theme}`} />
        </div>

        {/* Live Signal & Step-by-Step Guidance Panel beside Human Hologram */}
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-xs font-bold text-white flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0 text-amber-300" />
              <span className="truncate">{statusHeadline}</span>
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              {onStartRoam && (
                <button
                  type="button"
                  disabled={!roamAllowed}
                  onClick={onStartRoam}
                  title={
                    roamAllowed
                      ? `Fazer ${assistantName} andar pela tela, apontar e falar instruções por áudio`
                      : 'Ativa a permissão de andar na tela nas Permissões'
                  }
                  className="px-2 py-1 rounded-lg border border-sky-500/50 bg-sky-600/25 hover:bg-sky-600/40 disabled:opacity-45 text-[10px] font-semibold text-sky-200 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  <Footprints className="w-3 h-3" />
                  <span>Andar na Tela</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTogglePermissions}
                className={`px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  permissionsOpen ? palette.btnActive : palette.btnIdle
                }`}
                title={`Definir permissões de ${assistantName}`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>
                  Permissões ({permissionsCount.granted}/{permissionsCount.total})
                </span>
              </button>
            </div>
          </div>

          <p className={`text-[11px] leading-snug ${palette.textMuted}`}>
            {defaultBodyHint}
          </p>

          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {guides.map((g) => {
              const active = activeGuideId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onSelectGuide(g)}
                  className={`px-2 py-1 rounded-md border text-[10px] transition-colors whitespace-nowrap cursor-pointer flex items-center gap-1 ${
                    active ? palette.btnActive : palette.btnIdle
                  }`}
                >
                  <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                  <span>{g.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
