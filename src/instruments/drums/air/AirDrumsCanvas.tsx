import { useEffect, useRef, type MutableRefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { refreshPadGeometry } from '@/instruments/drums/air/drumLayout';
import type {
  AirDrumsTheme,
  DrumPad,
  GhostBeatStep,
  TrackedStick,
} from '@/instruments/drums/air/types';
import type { Vector2 } from '@/types';

export interface PadImpactAnim {
  ageSec: number;
  intensity: number;
  localX: number;
}

export interface AirDrumsRenderState {
  pads: readonly DrumPad[];
  impacts: Map<string, PadImpactAnim>;
  sticks: readonly TrackedStick[];
  trails: Record<string, Vector2[]>;
  heatmapPoints: readonly { padId: string; x: number; y: number }[];
  ghostTargets: readonly GhostBeatStep[];
  ghostActiveBeat: number | null;
  reducedMotion: boolean;
}

interface AirDrumsCanvasProps {
  renderStateRef: MutableRefObject<AirDrumsRenderState>;
  kitOpacity: number;
  theme: AirDrumsTheme;
  showStrikeLines: boolean;
  showDebugOverlay?: boolean;
  recoveryZoneScale?: number;
  showHeatmap: boolean;
  customizeMode: boolean;
  selectedPadId: string | null;
  leftColorHex: string;
  rightColorHex: string;
  calibrationRing?: { x: number; y: number; radiusNorm: number; color: string } | null;
  onRenderTick?: (nowMs: number) => void;
  onPadPointerHit?: (pad: DrumPad, localX: number, localRadius: number) => void;
  onSelectPad?: (padId: string | null) => void;
  onMovePad?: (padId: string, center: Vector2) => void;
}

/**
 * High-FPS HTML5 Canvas overlay rendering the spatial semi-transparent drum kit,
 * perspective shells, tension lugs, brushed brass cymbals, impact wobble animations,
 * tracked stick tips (badged MEASURED / ESTIMATED / VIRTUAL), Ghost Drummer sticks,
 * and optional impact heatmap. Zero React re-renders per frame!
 */
export function AirDrumsCanvas({
  renderStateRef,
  kitOpacity,
  theme,
  showStrikeLines,
  showDebugOverlay = false,
  recoveryZoneScale = 1.0,
  showHeatmap,
  customizeMode,
  selectedPadId,
  leftColorHex,
  rightColorHex,
  calibrationRing,
  onRenderTick,
  onPadPointerHit,
  onSelectPad,
  onMovePad,
}: AirDrumsCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingPadRef = useRef<string | null>(null);
  const onRenderTickRef = useRef(onRenderTick);
  useEffect(() => {
    onRenderTickRef.current = onRenderTick;
  }, [onRenderTick]);

  useEffect(() => {
    let rafId = 0;
    let lastMs = performance.now();

    const draw = (nowMs: number) => {
      onRenderTickRef.current?.(nowMs);
      const dtSec = Math.min(0.06, Math.max(0.001, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      const canvas = canvasRef.current;
      if (canvas) {
        const w = Math.max(10, canvas.clientWidth);
        const h = Math.max(10, canvas.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          const st = renderStateRef.current;

          // Advance elapsed-time impact animations
          for (const [id, anim] of st.impacts) {
            anim.ageSec += dtSec;
            if (anim.ageSec > 0.65) st.impacts.delete(id);
          }

          // Subtle heatmap layer
          if (showHeatmap && st.heatmapPoints.length > 0) {
            ctx.save();
            for (const hp of st.heatmapPoints) {
              ctx.fillStyle = 'rgba(114, 217, 194, 0.22)';
              ctx.beginPath();
              ctx.arc(hp.x * w, hp.y * h, 10, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }

          // Draw drum pads
          for (let i = 0; i < st.pads.length; i++) {
            const pad = st.pads[i]!;
            if (!pad.enabled) continue;
            const cx = pad.center.x * w;
            const cy = pad.center.y * h;
            const rx = pad.radiusX * w;
            const isCymbal =
              pad.pieceId === 'crash' ||
              pad.pieceId === 'ride' ||
              pad.pieceId === 'hihat-closed' ||
              pad.pieceId === 'hihat-open';
            // Preserve believable perspective ellipse ratio on tall portrait/mobile viewports
            const ry = Math.min(pad.radiusY * h, rx * (isCymbal ? 0.54 : 0.72));
            const impact = st.impacts.get(pad.id);
            const isSelected = customizeMode && selectedPadId === pad.id;
            const isGhostTarget = st.ghostTargets.some((g) => g.padId === pad.id || g.pieceId === pad.pieceId);

            // Physical impact displacement / cymbal wobble
            let scale = 1;
            let wobble = 0;
            let flash = 0;
            if (impact && !st.reducedMotion) {
              const decay = Math.exp(-impact.ageSec * 9.5);
              if (isCymbal) {
                wobble = Math.sin(impact.ageSec * 36) * 0.1 * impact.intensity * decay;
              } else {
                scale = 1 + Math.sin(impact.ageSec * 45) * 0.045 * impact.intensity * decay;
              }
              flash = decay * impact.intensity;
            }

            ctx.save();
            ctx.globalAlpha = kitOpacity;
            ctx.translate(cx, cy);
            ctx.rotate(pad.rotation + wobble);
            ctx.scale(scale, scale);

            // Contact shadow
            ctx.fillStyle = 'rgba(0,0,0,0.36)';
            ctx.beginPath();
            ctx.ellipse(0, ry * 0.24, rx * 1.02, ry * 1.02, 0, 0, Math.PI * 2);
            ctx.fill();

            if (theme === 'minimal' || theme === 'focus') {
              ctx.fillStyle = flash > 0.05 ? 'rgba(114,217,194,0.35)' : 'rgba(23,25,31,0.52)';
              ctx.strokeStyle = isSelected ? '#72D9C2' : isGhostTarget ? '#DDB77A' : pad.color;
              ctx.lineWidth = isSelected || isGhostTarget ? 2.5 : 1.5;
              ctx.beginPath();
              ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            } else if (isCymbal) {
              // Brushed brass cymbal with radial grooves & raised bell
              const grad = ctx.createRadialGradient(-rx * 0.2, -ry * 0.2, rx * 0.08, 0, 0, rx);
              grad.addColorStop(0, flash > 0.1 ? '#f5dca4' : '#c9a662');
              grad.addColorStop(0.55, '#8f7239');
              grad.addColorStop(1, '#4c3c1b');
              ctx.fillStyle = grad;
              ctx.beginPath();
              ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
              ctx.fill();

              // Concentric lathe grooves
              ctx.strokeStyle = 'rgba(255,245,215,0.14)';
              ctx.lineWidth = 1;
              for (const g of [0.82, 0.65, 0.48]) {
                ctx.beginPath();
                ctx.ellipse(0, 0, rx * g, ry * g, 0, 0, Math.PI * 2);
                ctx.stroke();
              }
              // Bell
              ctx.fillStyle = '#e2c17e';
              ctx.beginPath();
              ctx.ellipse(0, 0, rx * 0.24, ry * 0.28, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#141519';
              ctx.beginPath();
              ctx.arc(0, 0, 3.5, 0, Math.PI * 2);
              ctx.fill();

              if (theme === 'neon' || isGhostTarget || isSelected) {
                ctx.strokeStyle = isSelected ? '#72D9C2' : isGhostTarget ? '#72D9C2' : '#DDB77A';
                ctx.lineWidth = isSelected || isGhostTarget ? 2.6 : 1.5;
                ctx.beginPath();
                ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
                ctx.stroke();
              }
            } else {
              // Perspective acoustic drum shell depth + hoop + lugs + drumhead
              const shellDepth = Math.max(10, ry * 0.55);
              ctx.fillStyle = theme === 'neon' ? '#171925' : '#2a2d36';
              ctx.beginPath();
              ctx.ellipse(0, shellDepth, rx * 0.99, ry * 0.95, 0, 0, Math.PI);
              ctx.lineTo(-rx * 0.99, 0);
              ctx.ellipse(0, 0, rx * 0.99, ry * 0.95, 0, Math.PI, 0, true);
              ctx.closePath();
              ctx.fill();

              // Tension lugs along rim
              ctx.fillStyle = '#c5cad4';
              for (let l = 0; l < 6; l++) {
                const ang = (l / 5) * Math.PI;
                const lx = Math.cos(ang) * rx * 0.94;
                const ly = Math.sin(ang) * ry * 0.96 + shellDepth * 0.45;
                ctx.fillRect(lx - 2.2, ly - 3, 4.4, 6);
              }

              // Drumhead
              const headGrad = ctx.createRadialGradient(0, 0, rx * 0.08, 0, 0, rx);
              if (pad.pieceId === 'kick') {
                headGrad.addColorStop(0, '#2a2e38');
                headGrad.addColorStop(1, '#12141a');
              } else if (pad.pieceId === 'snare') {
                headGrad.addColorStop(0, flash > 0.1 ? '#b8f4e6' : '#f1ebe0');
                headGrad.addColorStop(1, '#c9c1b2');
              } else {
                headGrad.addColorStop(0, flash > 0.1 ? '#9cead9' : '#3a3f4d');
                headGrad.addColorStop(1, '#1f232c');
              }
              ctx.fillStyle = headGrad;
              ctx.beginPath();
              ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
              ctx.fill();

              // Metallic hoop
              ctx.strokeStyle = isSelected
                ? '#72D9C2'
                : isGhostTarget
                  ? '#DDB77A'
                  : theme === 'neon'
                    ? pad.color
                    : '#b7bcc7';
              ctx.lineWidth = isSelected || isGhostTarget ? 3 : 2.2;
              ctx.stroke();

              // Impact ripple ring inside drumhead
              if (impact && !st.reducedMotion) {
                const rT = Math.min(1, impact.ageSec / 0.35);
                ctx.strokeStyle = `rgba(114, 217, 194, ${(1 - rT) * 0.9})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.ellipse(impact.localX * rx * 0.45, 0, rx * (0.18 + rT * 0.65), ry * (0.18 + rT * 0.65), 0, 0, Math.PI * 2);
                ctx.stroke();
              }
            }

            // Exact mathematical strike boundary + recovery band (when debug / calibration / beginner)
            if (showStrikeLines || showDebugOverlay || customizeMode) {
              const p0x = (pad.strikeSurface.start.x - pad.center.x) * w;
              const p0y = (pad.strikeSurface.start.y - pad.center.y) * h;
              const p1x = (pad.strikeSurface.end.x - pad.center.x) * w;
              const p1y = (pad.strikeSurface.end.y - pad.center.y) * h;
              if (showDebugOverlay) {
                const bandH = (pad.recoveryDepth ?? pad.radiusY * 1.15) * recoveryZoneScale * h;
                ctx.fillStyle = 'rgba(56, 242, 230, 0.12)';
                ctx.strokeStyle = 'rgba(56, 242, 230, 0.5)';
                ctx.lineWidth = 1;
                ctx.fillRect(p0x, p0y - bandH, p1x - p0x, bandH + ry * 0.45);
                ctx.strokeRect(p0x, p0y - bandH, p1x - p0x, bandH + ry * 0.45);
              }
              ctx.strokeStyle = 'rgba(114, 217, 194, 0.9)';
              ctx.lineWidth = 1.8;
              ctx.setLineDash([5, 4]);
              ctx.beginPath();
              ctx.moveTo(p0x, p0y);
              ctx.lineTo(p1x, p1y);
              ctx.stroke();
              ctx.setLineDash([]);
            }

            // Label (with clean subtle pill backing when strike guides are active)
            ctx.globalAlpha = Math.max(0.88, kitOpacity);
            ctx.font = '600 11px "Manrope", sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const labelY = isCymbal ? ry * 0.56 : 0;
            if (showStrikeLines || customizeMode) {
              const textW = ctx.measureText(pad.name).width;
              ctx.fillStyle = 'rgba(13, 14, 18, 0.78)';
              ctx.beginPath();
              ctx.roundRect(-textW * 0.5 - 6, labelY - 9, textW + 12, 18, 5);
              ctx.fill();
              ctx.fillStyle = '#F3F0E9';
            } else {
              ctx.fillStyle =
                pad.pieceId === 'snare' && theme === 'studio' ? '#17191F' : '#F3F0E9';
            }
            ctx.fillText(pad.name, 0, labelY);

            ctx.restore();
          }

          // Ghost Drummer translucent instructor sticks
          if (st.ghostTargets.length > 0) {
            for (const gt of st.ghostTargets) {
              const pad = st.pads.find((p) => p.id === gt.padId || p.pieceId === gt.pieceId);
              if (!pad) continue;
              const tx = pad.center.x * w;
              const ty = pad.center.y * h - pad.radiusY * h * 0.4;
              const side = gt.hand === 'left' ? -1 : 1;
              ctx.save();
              ctx.strokeStyle = 'rgba(221, 183, 122, 0.65)';
              ctx.lineWidth = 5;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(tx + side * 62, ty + 68);
              ctx.lineTo(tx, ty);
              ctx.stroke();
              ctx.fillStyle = '#DDB77A';
              ctx.beginPath();
              ctx.arc(tx, ty, 7, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          }

          // Calibration sampling ring
          if (calibrationRing) {
            ctx.save();
            ctx.strokeStyle = calibrationRing.color;
            ctx.lineWidth = 2.5;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(
              calibrationRing.x * w,
              calibrationRing.y * h,
              calibrationRing.radiusNorm * Math.min(w, h),
              0,
              Math.PI * 2,
            );
            ctx.stroke();
            ctx.restore();
          }

          // Stick trails & tracked tips rendered ABOVE drum kit
          for (const stick of st.sticks) {
            const color = stick.id === 'left' ? leftColorHex : rightColorHex;
            const trail = st.trails[stick.id];
            if (trail && trail.length > 1 && !st.reducedMotion) {
              ctx.save();
              ctx.strokeStyle = color;
              ctx.lineCap = 'round';
              for (let j = 1; j < trail.length; j++) {
                ctx.globalAlpha = (j / trail.length) * 0.4;
                ctx.lineWidth = 1.5 + (j / trail.length) * 3;
                ctx.beginPath();
                ctx.moveTo(trail[j - 1]!.x * w, trail[j - 1]!.y * h);
                ctx.lineTo(trail[j]!.x * w, trail[j]!.y * h);
                ctx.stroke();
              }
              ctx.restore();
            }

            // Virtual stick shaft if grip exists
            if (stick.grip) {
              ctx.save();
              ctx.strokeStyle = stick.measured ? color : 'rgba(243,240,233,0.55)';
              ctx.lineWidth = 4;
              ctx.lineCap = 'round';
              if (!stick.measured) ctx.setLineDash([5, 5]);
              ctx.beginPath();
              ctx.moveTo(stick.grip.x * w, stick.grip.y * h);
              ctx.lineTo(stick.smoothedTip.x * w, stick.smoothedTip.y * h);
              ctx.stroke();
              ctx.restore();
            }

            const sx = stick.smoothedTip.x * w;
            const sy = stick.smoothedTip.y * h;
            ctx.save();
            ctx.globalAlpha = stick.occluded ? 0.42 : 0.95;
            ctx.strokeStyle = color;
            ctx.lineWidth = stick.measured ? 2.5 : 1.6;
            ctx.beginPath();
            ctx.arc(sx, sy, 12 + (1 - stick.confidence) * 8, 0, Math.PI * 2);
            ctx.stroke();
            ctx.fillStyle = stick.measured ? '#F3F0E9' : color;
            ctx.beginPath();
            ctx.arc(sx, sy, 5, 0, Math.PI * 2);
            ctx.fill();

            // Honest badge: distinguish physical measured tips from virtual/estimated
            ctx.font = '600 9px "IBM Plex Mono", monospace';
            ctx.fillStyle = '#F3F0E9';
            ctx.textAlign = 'center';
            const badge = stick.occluded
              ? 'OCCL'
              : stick.measured
                ? `${stick.id.toUpperCase()} MEAS`
                : stick.trackingMode === 'markerless'
                  ? `${stick.id.toUpperCase()} EST`
                  : `${stick.id.toUpperCase()} VIRT`;
            ctx.fillText(badge, sx, sy - 18);

            // Color-coded diagnostics overlay: raw, strike, rendered, predicted, trajectory
            if (showDebugOverlay) {
              if (stick.trajectory && stick.trajectory.length > 1) {
                ctx.strokeStyle = '#A995EF';
                ctx.lineWidth = 1.8;
                ctx.beginPath();
                ctx.moveTo(stick.trajectory[0]!.x * w, stick.trajectory[0]!.y * h);
                for (let k = 1; k < stick.trajectory.length; k++) {
                  ctx.lineTo(stick.trajectory[k]!.x * w, stick.trajectory[k]!.y * h);
                }
                ctx.stroke();
              }
              if (stick.rawTip) {
                ctx.fillStyle = '#ff5c5c';
                ctx.beginPath();
                ctx.arc(stick.rawTip.x * w, stick.rawTip.y * h, 4, 0, Math.PI * 2);
                ctx.fill();
              }
              // Cyan diamond: low-latency strike detection channel
              const tx = stick.tip.x * w;
              const ty = stick.tip.y * h;
              ctx.fillStyle = '#38f2e6';
              ctx.beginPath();
              ctx.moveTo(tx, ty - 5);
              ctx.lineTo(tx + 5, ty);
              ctx.lineTo(tx, ty + 5);
              ctx.lineTo(tx - 5, ty);
              ctx.closePath();
              ctx.fill();
              if (stick.predictedTip) {
                const px = stick.predictedTip.x * w;
                const py = stick.predictedTip.y * h;
                ctx.strokeStyle = '#DDB77A';
                ctx.lineWidth = 1.4;
                ctx.setLineDash([3, 3]);
                ctx.beginPath();
                ctx.moveTo(tx, ty);
                ctx.lineTo(px, py);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(px, py, 6, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
              }
              ctx.fillStyle = '#72D9C2';
              ctx.fillText(
                `${stick.strokeState ?? ''} vy=${stick.velocity.y.toFixed(1)}`,
                sx,
                sy + 24,
              );
            }
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    renderStateRef,
    kitOpacity,
    theme,
    showStrikeLines,
    showDebugOverlay,
    recoveryZoneScale,
    showHeatmap,
    customizeMode,
    selectedPadId,
    leftColorHex,
    rightColorHex,
    calibrationRing,
  ]);

  const findPadAt = (clientX: number, clientY: number): { pad: DrumPad; localX: number; localRadius: number } | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const pads = renderStateRef.current.pads;
    for (let i = pads.length - 1; i >= 0; i--) {
      const p = pads[i]!;
      if (!p.enabled) continue;
      const isCymbal =
        p.pieceId === 'crash' ||
        p.pieceId === 'ride' ||
        p.pieceId === 'hihat-closed' ||
        p.pieceId === 'hihat-open';
      const rxPx = p.radiusX * rect.width;
      const ryNorm = Math.min(p.radiusY * rect.height, rxPx * (isCymbal ? 0.54 : 0.72)) / rect.height;
      const dx = (nx - p.center.x) / p.radiusX;
      const dy = (ny - p.center.y) / ryNorm;
      const r = Math.hypot(dx, dy);
      if (r <= 1.05) {
        return { pad: p, localX: Math.max(-1, Math.min(1, dx)), localRadius: Math.min(1, r) };
      }
    }
    return null;
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const found = findPadAt(e.clientX, e.clientY);
    if (customizeMode) {
      if (found) {
        e.currentTarget.setPointerCapture?.(e.pointerId);
        draggingPadRef.current = found.pad.id;
        onSelectPad?.(found.pad.id);
      } else {
        onSelectPad?.(null);
      }
      return;
    }
    if (found && onPadPointerHit) {
      onPadPointerHit(found.pad, found.localX, found.localRadius);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!customizeMode || !draggingPadRef.current || !onMovePad) return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.16, Math.min(0.88, (e.clientY - rect.top) / rect.height));
    const padId = draggingPadRef.current;
    // Update geometry immediately for smooth dragging
    const st = renderStateRef.current;
    st.pads = st.pads.map((p) => (p.id === padId ? refreshPadGeometry({ ...p, center: { x: nx, y: ny } }) : p));
    onMovePad(padId, { x: nx, y: ny });
  };

  const handlePointerUp = () => {
    draggingPadRef.current = null;
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="airdrums-canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className={`absolute inset-0 h-full w-full touch-none ${
        customizeMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'
      }`}
    />
  );
}
