import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  MessageSquare,
  Pause,
  Play,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { ShigaBotGuideTargetId } from '../shared/catalog.ts';
import { HumanHologramFigure, type BotBodyPose } from './ShigaBotBodyStage.tsx';

export interface ShigaBotRoamStep {
  id: string;
  targetId: ShigaBotGuideTargetId;
  title: string;
  instruction: string;
  pose: BotBodyPose;
}

interface ShigaBotWalkerProps {
  active: boolean;
  allowed: boolean;
  theme: 'store' | 'owner';
  steps: ShigaBotRoamStep[];
  currentStepIndex: number;
  freeRoamMode: boolean;
  isSpeaking?: boolean;
  onSelectStepIndex: (index: number) => void;
  onToggleFreeRoam: () => void;
  onSpeakStep: (step: ShigaBotRoamStep, forcePlay?: boolean) => void;
  onOpenChat: () => void;
  onClose: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const AVATAR_W = 94;
const AVATAR_H = 126;
const DOCK_TOTAL_H = 158;

export const ShigaBotWalker: React.FC<ShigaBotWalkerProps> = ({
  active,
  allowed,
  theme,
  steps,
  currentStepIndex,
  freeRoamMode,
  isSpeaking = false,
  onSelectStepIndex,
  onToggleFreeRoam,
  onSpeakStep,
  onOpenChat,
  onClose,
}) => {
  const safeIndex = Math.max(0, Math.min(currentStepIndex, Math.max(0, steps.length - 1)));
  const activeStep = steps[safeIndex];

  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 24, y: 180 };
    return {
      x: Math.max(10, window.innerWidth - AVATAR_W - 14),
      y: Math.max(72, Math.min(window.innerHeight - DOCK_TOTAL_H - 86, 180)),
    };
  });
  const [facing, setFacing] = useState<'left' | 'right'>('left');
  const [pointSide, setPointSide] = useState<'point_left' | 'point_right'>('point_left');
  const [isWalking, setIsWalking] = useState(false);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [manualDragPos, setManualDragPos] = useState<{ x: number; y: number } | null>(null);

  const posRef = useRef(pos);
  posRef.current = pos;
  const walkTimerRef = useRef<number | null>(null);
  const lastSpokenKeyRef = useRef<string | null>(null);
  const onSpeakStepRef = useRef(onSpeakStep);
  onSpeakStepRef.current = onSpeakStep;

  const dragStateRef = useRef<{
    dragging: boolean;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const clampPos = useCallback((x: number, y: number) => {
    if (typeof window === 'undefined') return { x, y };
    const maxX = Math.max(8, window.innerWidth - AVATAR_W - 8);
    const maxY = Math.max(68, window.innerHeight - DOCK_TOTAL_H - 12);
    return {
      x: Math.max(8, Math.min(maxX, x)),
      y: Math.max(68, Math.min(maxY, y)),
    };
  }, []);

  const syncTargetPosition = useCallback(
    (shouldWalkAnim: boolean) => {
      if (!active || !allowed || !activeStep || typeof document === 'undefined') return;
      const el = document.querySelector(`[data-shiga-target="${activeStep.targetId}"]`);
      if (!el) {
        setSpotlight(null);
        return;
      }

      const rect = el.getBoundingClientRect();
      setSpotlight({
        top: Math.max(4, rect.top - 4),
        left: Math.max(4, rect.left - 4),
        width: Math.max(40, rect.width + 8),
        height: Math.max(36, rect.height + 8),
      });

      if (manualDragPos) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const spaceRight = vw - rect.right;
      const spaceLeft = rect.left;

      let nextX = posRef.current.x;
      let nextY = rect.top + rect.height / 2 - AVATAR_H / 2;
      let nextPoint: 'point_left' | 'point_right' = 'point_left';

      if (spaceRight >= AVATAR_W + 16) {
        nextX = rect.right + 10;
        nextPoint = 'point_left';
      } else if (spaceLeft >= AVATAR_W + 16) {
        nextX = rect.left - AVATAR_W - 10;
        nextPoint = 'point_right';
      } else {
        // Mobile / narrow screens: place cleanly beside the right edge BELOW or ABOVE the target so inputs & text stay clear
        nextX = vw - AVATAR_W - 10;
        const bottomSpace = vh - rect.bottom - 80;
        const topSpace = rect.top - 72;
        if (bottomSpace >= DOCK_TOTAL_H + 6) {
          nextY = rect.bottom + 6;
        } else if (topSpace >= DOCK_TOTAL_H + 6) {
          nextY = rect.top - DOCK_TOTAL_H - 6;
        } else {
          nextY = Math.max(72, Math.min(vh - DOCK_TOTAL_H - 84, rect.top - 12));
        }
        nextPoint = rect.left + rect.width / 2 < nextX + AVATAR_W / 2 ? 'point_left' : 'point_right';
      }

      const clamped = clampPos(nextX, Math.min(vh - DOCK_TOTAL_H - 76, Math.max(72, nextY)));
      const deltaDist = Math.hypot(clamped.x - posRef.current.x, clamped.y - posRef.current.y);
      setFacing(clamped.x >= posRef.current.x ? 'right' : 'left');
      setPointSide(nextPoint);
      setPos(clamped);

      if (shouldWalkAnim && deltaDist > 24) {
        setIsWalking(true);
        if (walkTimerRef.current !== null) {
          window.clearTimeout(walkTimerRef.current);
        }
        walkTimerRef.current = window.setTimeout(() => {
          setIsWalking(false);
        }, 640);
      }
    },
    [active, allowed, activeStep, clampPos, manualDragPos]
  );

  // Scroll target smoothly into view whenever active step changes
  useEffect(() => {
    if (!active || !allowed || !activeStep) return;
    setManualDragPos(null);
    const el = document.querySelector(`[data-shiga-target="${activeStep.targetId}"]`);
    if (el) {
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch {
        // ignore older browser scrollIntoView options
      }
    }
    const settleTimer = window.setTimeout(() => syncTargetPosition(true), 220);
    const lateTimer = window.setTimeout(() => syncTargetPosition(false), 580);
    return () => {
      window.clearTimeout(settleTimer);
      window.clearTimeout(lateTimer);
    };
  }, [active, allowed, activeStep?.targetId, safeIndex, syncTargetPosition]);

  // Automatically speak every instruction cleanly by audio without showing any text card
  useEffect(() => {
    if (!active || !allowed || !activeStep) {
      lastSpokenKeyRef.current = null;
      return;
    }
    const key = `${safeIndex}:${activeStep.id}`;
    if (lastSpokenKeyRef.current === key) return;
    lastSpokenKeyRef.current = key;
    const speakTimer = window.setTimeout(() => {
      onSpeakStepRef.current(activeStep, true);
    }, 120);
    return () => window.clearTimeout(speakTimer);
  }, [active, allowed, activeStep, safeIndex]);

  // Keep spotlight & guide anchored while scrolling or resizing
  useEffect(() => {
    if (!active || !allowed) return;
    const onReflow = () => syncTargetPosition(false);
    window.addEventListener('scroll', onReflow, { passive: true });
    window.addEventListener('resize', onReflow, { passive: true });
    return () => {
      window.removeEventListener('scroll', onReflow);
      window.removeEventListener('resize', onReflow);
    };
  }, [active, allowed, syncTargetPosition]);

  // Free Roam automatic patrol across every corner/target of the store
  useEffect(() => {
    if (!active || !allowed || !freeRoamMode || steps.length <= 1) return;
    const interval = window.setInterval(() => {
      onSelectStepIndex((safeIndex + 1) % steps.length);
    }, 5200);
    return () => window.clearInterval(interval);
  }, [active, allowed, freeRoamMode, steps.length, safeIndex, onSelectStepIndex]);

  useEffect(() => {
    return () => {
      if (walkTimerRef.current !== null) {
        window.clearTimeout(walkTimerRef.current);
      }
    };
  }, []);

  if (!active || !allowed || !activeStep) return null;

  const activePos = manualDragPos || pos;
  const isOwner = theme === 'owner';
  const botTitle = isOwner ? 'SHIGA IA' : 'SHIGA BOT';

  const effectivePose: BotBodyPose = isWalking
    ? 'walking'
    : isSpeaking
      ? 'speaking'
      : pointSide;

  const ringColor = isOwner
    ? 'border-amber-400/80 shadow-[0_0_20px_rgba(245,158,11,0.38)]'
    : 'border-sky-400/80 shadow-[0_0_20px_rgba(56,189,248,0.38)]';

  const iconBtnBase = isOwner
    ? 'bg-[#1D060A]/85 hover:bg-red-900 border-amber-500/40 text-amber-200'
    : 'bg-[#071428]/85 hover:bg-sky-900 border-sky-400/40 text-sky-200';

  return (
    <>
      {/* Clean Border-Only Target Spotlight (zero text overlay covering the store) */}
      {spotlight && (
        <div
          aria-hidden="true"
          className={`fixed z-40 pointer-events-none rounded-2xl border-2 ${ringColor} transition-all duration-300`}
          style={{
            top: spotlight.top,
            left: spotlight.left,
            width: spotlight.width,
            height: spotlight.height,
          }}
        />
      )}

      {/* Pure Translucent Human Hologram Only (Zero Text Box) + Compact Icon Controls */}
      <div
        className="fixed top-0 left-0 z-50 select-none flex flex-col items-center pointer-events-none"
        style={{
          transform: `translate3d(${Math.round(activePos.x)}px, ${Math.round(activePos.y)}px, 0)`,
          transition: dragStateRef.current?.dragging
            ? 'none'
            : 'transform 640ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        {/* Draggable Human Hologram Figure — zero opaque card background */}
        <div
          role="region"
          aria-label={`${botTitle} guia por áudio`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            dragStateRef.current = {
              dragging: true,
              offsetX: e.clientX - activePos.x,
              offsetY: e.clientY - activePos.y,
            };
          }}
          onPointerMove={(e) => {
            if (!dragStateRef.current?.dragging) return;
            const clamped = clampPos(
              e.clientX - dragStateRef.current.offsetX,
              e.clientY - dragStateRef.current.offsetY
            );
            setFacing(clamped.x >= activePos.x ? 'right' : 'left');
            setManualDragPos(clamped);
          }}
          onPointerUp={(e) => {
            if (dragStateRef.current?.dragging) {
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              dragStateRef.current = null;
            }
          }}
          className="pointer-events-auto w-[94px] h-[126px] cursor-grab active:cursor-grabbing bg-transparent"
          title={`Arrasta o ${botTitle}`}
        >
          <HumanHologramFigure
            theme={theme}
            pose={effectivePose}
            facing={facing}
            compact
            uidSuffix={`walker-${theme}`}
          />
        </div>

        {/* Minimal Icon-Only Controls Tucked Under Hologram Feet (No Text) */}
        <div className="pointer-events-auto mt-0.5 flex items-center gap-1 rounded-full bg-[#040B1A]/80 backdrop-blur-sm border border-white/10 px-1.5 py-1 shadow-lg">
          <button
            type="button"
            onClick={() => onSpeakStep(activeStep, false)}
            aria-label={isSpeaking ? 'Parar áudio' : 'Repetir instrução por áudio'}
            className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
              isSpeaking
                ? 'bg-sky-500 border-sky-300 text-slate-950'
                : iconBtnBase
            }`}
          >
            {isSpeaking ? <Square className="w-2.5 h-2.5" /> : <Volume2 className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setManualDragPos(null);
              onSelectStepIndex((safeIndex + 1) % steps.length);
            }}
            aria-label="Próximo ponto da loja"
            className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${iconBtnBase}`}
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleFreeRoam}
            aria-label={freeRoamMode ? 'Pausar passeio automático' : 'Iniciar passeio automático'}
            className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
              freeRoamMode
                ? 'bg-amber-500 border-amber-300 text-slate-950'
                : iconBtnBase
            }`}
          >
            {freeRoamMode ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
          </button>

          <button
            type="button"
            onClick={onOpenChat}
            aria-label={`Abrir chat ${botTitle}`}
            className={`w-6 h-6 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${iconBtnBase}`}
          >
            <MessageSquare className="w-2.5 h-2.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Fechar guia ${botTitle}`}
            className="w-6 h-6 rounded-full border border-white/15 bg-slate-900/90 hover:bg-red-600 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>
    </>
  );
};
