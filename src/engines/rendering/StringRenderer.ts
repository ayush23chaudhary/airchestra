import { Application, Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { StringPhysicsEngine } from '@/engines/physics/StringPhysicsEngine';
import type { CreationPreview } from '@/studio/StringCreationController';
import { DEFAULT_DELETE_ZONE, type ActiveEditState } from '@/studio/StringEditController';
import type { StringDefinition, StudioMode, Vector2 } from '@/types';
import { viewportToDisplay } from '@/utils/coordinates';
import { clamp, hexStringToNumber } from '@/utils/math';

const STRING_SAMPLES = 56;
const TRAIL_CAPACITY = 16;
const PARTICLE_POOL_SIZE = 48;

const COLOR_ACTIVE = 0x5de4ff;
const COLOR_ACCENT = 0xa78bfa;
const COLOR_TEXT = 0xf2f5fa;
const COLOR_MUTED = 0x8c96a8;
const COLOR_INVALID = 0xfb7185;

interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
}

export interface RenderedHandCursor {
  id: string;
  indexTip: Vector2;
  thumbTip: Vector2;
  pinchPoint: Vector2;
  pinchProgress: number;
  pinched: boolean;
}

export interface MultiStringRenderState {
  strings: readonly StringDefinition[];
  physics: StringPhysicsEngine;
  cursor: Vector2 | null;
  handCursors?: readonly RenderedHandCursor[];
  showTrail: boolean;
  showNoteLabels: boolean;
  reducedMotion: boolean;
  dtSec: number;
  studioActive?: boolean;
  studioMode?: StudioMode;
  selectedStringId?: string | null;
  creationPreview?: CreationPreview | null;
  activeEdit?: ActiveEditState | null;
}

/**
 * Multi-string PixiJS v8 WebGL renderer with Canvas2D fallback.
 * Also renders Custom Studio creation previews, pinch rings, selection handles,
 * and deliberate deletion zone progress without per-frame object recreation.
 */
export class StringRenderer {
  private container: HTMLElement | null = null;
  private app: Application | null = null;
  private canvas2d: HTMLCanvasElement | null = null;
  private ctx2d: CanvasRenderingContext2D | null = null;
  private backend: 'webgl' | 'canvas2d' | 'none' = 'none';

  private glowGfx: Graphics | null = null;
  private impactGfx: Graphics | null = null;
  private stringGfx: Graphics | null = null;
  private anchorGfx: Graphics | null = null;
  private studioGfx: Graphics | null = null;
  private particleGfx: Graphics | null = null;
  private trailGfx: Graphics | null = null;
  private cursorGfx: Graphics | null = null;
  private labelLayer: Container | null = null;
  private readonly labelPool = new Map<string, Text>();
  private previewLabel: Text | null = null;

  private readonly labelStyle = new TextStyle({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 11,
    fontWeight: '600',
    fill: 0x8c96a8,
  });

  private readonly previewLabelStyle = new TextStyle({
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 12,
    fontWeight: '700',
    fill: 0xf2f5fa,
  });

  private readonly profileBuffer = new Float32Array(STRING_SAMPLES);
  private readonly trail: Vector2[] = [];
  private readonly particles: Particle[] = [];
  private width = 0;
  private height = 0;
  private disposed = false;

  constructor() {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.4,
        color: COLOR_ACTIVE,
        size: 2,
      });
    }
  }

  getBackend(): string {
    return this.backend;
  }

  async initialize(container: HTMLElement): Promise<void> {
    this.container = container;
    this.measureContainer();

    try {
      const app = new Application();
      await app.init({
        width: Math.max(1, this.width),
        height: Math.max(1, this.height),
        preference: 'webgl',
        antialias: true,
        backgroundAlpha: 0,
        autoDensity: true,
        resolution: Math.min(window.devicePixelRatio || 1, 2),
        autoStart: false,
      });

      if (this.disposed) {
        app.destroy(true, { children: true });
        return;
      }

      app.ticker.stop();

      const canvas = app.canvas;
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      container.appendChild(canvas);

      this.glowGfx = new Graphics();
      this.impactGfx = new Graphics();
      this.stringGfx = new Graphics();
      this.anchorGfx = new Graphics();
      this.studioGfx = new Graphics();
      this.particleGfx = new Graphics();
      this.labelLayer = new Container();
      this.trailGfx = new Graphics();
      this.cursorGfx = new Graphics();

      this.previewLabel = new Text({ text: '', style: this.previewLabelStyle });
      this.previewLabel.anchor.set(0.5, 1.3);
      this.previewLabel.visible = false;
      this.labelLayer.addChild(this.previewLabel);

      app.stage.addChild(
        this.glowGfx,
        this.impactGfx,
        this.stringGfx,
        this.anchorGfx,
        this.studioGfx,
        this.particleGfx,
        this.labelLayer,
        this.trailGfx,
        this.cursorGfx,
      );

      this.app = app;
      this.backend = 'webgl';
      return;
    } catch (err) {
      console.warn('[AirStrings Render] WebGL init failed, falling back to Canvas2D:', err);
    }

    if (this.disposed) return;

    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    container.appendChild(canvas);
    this.canvas2d = canvas;
    this.ctx2d = canvas.getContext('2d');
    this.resizeCanvas2D();
    this.backend = 'canvas2d';
  }

  resize(): void {
    this.measureContainer();
    if (this.app && this.width > 0 && this.height > 0) {
      this.app.renderer.resize(this.width, this.height);
    } else if (this.canvas2d) {
      this.resizeCanvas2D();
    }
  }

  spawnPluckBurst(
    viewportPos: Vector2,
    direction: -1 | 1,
    intensity: number,
    colorHex: string,
  ): void {
    if (this.width <= 1 || this.height <= 1) return;
    const origin = viewportToDisplay(viewportPos, this.width, this.height);
    const color = hexStringToNumber(colorHex, COLOR_ACTIVE);
    const count = Math.round(3 + intensity * 5);
    let spawned = 0;

    for (let i = 0; i < this.particles.length && spawned < count; i++) {
      const p = this.particles[i]!;
      if (p.active) continue;
      const spreadAngle = (Math.random() - 0.5) * 1.4;
      const speed = (65 + Math.random() * 145) * (0.6 + intensity * 0.6);
      p.active = true;
      p.x = origin.x;
      p.y = origin.y;
      p.vx = Math.cos(spreadAngle) * speed * direction;
      p.vy = Math.sin(spreadAngle) * speed;
      p.life = 0;
      p.maxLife = 0.24 + Math.random() * 0.22;
      p.color = color;
      p.size = 1.6 + intensity * 1.6;
      spawned += 1;
    }
  }

  private updateParticles(dtSec: number): void {
    const safeDt = clamp(dtSec, 0, 0.06);
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      if (!p.active) continue;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vx *= 0.94;
      p.vy *= 0.94;
    }
  }

  private measureContainer(): void {
    if (!this.container) return;
    const rect = this.container.getBoundingClientRect();
    this.width = Math.max(1, Math.round(rect.width));
    this.height = Math.max(1, Math.round(rect.height));
  }

  private resizeCanvas2D(): void {
    if (!this.canvas2d || !this.ctx2d) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas2d.width = Math.max(1, Math.round(this.width * dpr));
    this.canvas2d.height = Math.max(1, Math.round(this.height * dpr));
    this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  render(state: MultiStringRenderState): void {
    if (this.disposed || this.width <= 1 || this.height <= 1) return;

    if (state.showTrail && !state.reducedMotion && state.cursor) {
      this.trail.push({ x: state.cursor.x, y: state.cursor.y });
      if (this.trail.length > TRAIL_CAPACITY) this.trail.shift();
    } else {
      this.trail.length = 0;
    }

    if (!state.reducedMotion) {
      this.updateParticles(state.dtSec);
    }

    if (this.backend === 'webgl' && this.app) {
      this.renderPixi(state);
    } else if (this.backend === 'canvas2d' && this.ctx2d) {
      this.renderCanvas2D(state);
    }
  }

  private renderPixi(state: MultiStringRenderState): void {
    const {
      app,
      glowGfx,
      stringGfx,
      anchorGfx,
      impactGfx,
      studioGfx,
      particleGfx,
      labelLayer,
      trailGfx,
      cursorGfx,
      previewLabel,
    } = this;
    if (
      !app ||
      !glowGfx ||
      !stringGfx ||
      !anchorGfx ||
      !impactGfx ||
      !studioGfx ||
      !particleGfx ||
      !labelLayer ||
      !trailGfx ||
      !cursorGfx ||
      !previewLabel
    ) {
      return;
    }

    const w = this.width;
    const h = this.height;
    const minDim = Math.min(w, h);
    const stringCount = state.strings.length;
    const compact = stringCount >= 12 || w < 640;
    const isEdit = Boolean(state.studioActive && state.studioMode === 'edit');

    glowGfx.clear();
    impactGfx.clear();
    stringGfx.clear();
    anchorGfx.clear();
    studioGfx.clear();
    particleGfx.clear();
    previewLabel.visible = false;

    const activeIds = new Set<string>();
    let minCursorDist = Number.POSITIVE_INFINITY;

    for (let sIdx = 0; sIdx < stringCount; sIdx++) {
      const rawStr = state.strings[sIdx]!;
      if (!rawStr.enabled) continue;
      const isEditingThis = state.activeEdit?.stringId === rawStr.id;
      const str = isEditingThis && state.activeEdit ? state.activeEdit.current : rawStr;
      activeIds.add(rawStr.id);

      const startPx = viewportToDisplay(str.start, w, h);
      const endPx = viewportToDisplay(str.end, w, h);
      const dx = endPx.x - startPx.x;
      const dy = endPx.y - startPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;

      let proximity = 0;
      if (state.cursor) {
        const cx = state.cursor.x * w;
        const cy = state.cursor.y * h;
        const tProj = clamp(((cx - startPx.x) * dx + (cy - startPx.y) * dy) / (len * len), 0, 1);
        const distPx = Math.hypot(cx - (startPx.x + tProj * dx), cy - (startPx.y + tProj * dy));
        const distNorm = distPx / Math.max(1, w);
        if (distNorm < minCursorDist) minCursorDist = distNorm;
        proximity = clamp(1 - distPx / (compact ? 48 : 88), 0, 1);
      }

      const energy = state.reducedMotion ? 0 : state.physics.getEnergy(rawStr.id);
      const labelFlash = state.physics.getLabelFlash(rawStr.id);
      const selected = state.selectedStringId === rawStr.id;
      const baseColor =
        isEditingThis && state.activeEdit && !state.activeEdit.valid
          ? COLOR_INVALID
          : str.muted
            ? COLOR_MUTED
            : hexStringToNumber(str.color, 0xb9f4ff);
      const isExcited = energy > 0.1 || labelFlash > 0.1 || selected;

      const vibrating = !state.reducedMotion && !isEditingThis && state.physics.isActive(rawStr.id);
      if (vibrating) {
        state.physics.sampleProfile(rawStr.id, this.profileBuffer);
      }

      const trace = (g: Graphics) => {
        g.moveTo(startPx.x, startPx.y);
        if (!vibrating) {
          g.lineTo(endPx.x, endPx.y);
          return;
        }
        const denom = STRING_SAMPLES - 1;
        for (let i = 1; i < STRING_SAMPLES; i++) {
          const u = i / denom;
          const disp = (this.profileBuffer[i] ?? 0) * minDim;
          g.lineTo(startPx.x + dx * u + nx * disp, startPx.y + dy * u + ny * disp);
        }
      };

      if (!str.muted || selected) {
        if (!compact || isExcited || proximity > 0.25) {
          trace(glowGfx);
          glowGfx.stroke({
            width: selected ? 16 : 9 + energy * 14,
            color: selected ? COLOR_ACCENT : isExcited ? COLOR_ACTIVE : baseColor,
            alpha: selected ? 0.22 : 0.035 + energy * 0.14 + proximity * 0.06,
            cap: 'round',
            join: 'round',
          });
        }
        trace(glowGfx);
        glowGfx.stroke({
          width: 3.5 + energy * 4,
          color: baseColor,
          alpha: 0.1 + energy * 0.24 + proximity * 0.1,
          cap: 'round',
          join: 'round',
        });
      }

      trace(stringGfx);
      stringGfx.stroke({
        width: str.thickness + energy * 0.9 + (selected ? 0.8 : 0),
        color: str.muted && !selected ? COLOR_MUTED : isExcited ? 0xecfefe : baseColor,
        alpha: str.muted ? 0.35 : 0.78 + energy * 0.22 + proximity * 0.1,
        cap: 'round',
        join: 'round',
      });

      // Localized impact ring
      const impact = state.physics.getLastImpact(rawStr.id);
      if (impact && !state.reducedMotion) {
        const t = clamp(impact.ageSec / 0.48, 0, 1);
        const easeOut = 1 - Math.pow(1 - t, 3);
        const ix = startPx.x + dx * impact.position;
        const iy = startPx.y + dy * impact.position;
        const radius = 6 + easeOut * ((compact ? 26 : 38) + impact.intensity * 26);
        const alpha = (1 - t) * (0.42 + impact.intensity * 0.35);

        impactGfx.circle(ix, iy, radius);
        impactGfx.stroke({ width: 1.4, color: baseColor, alpha });
        impactGfx.circle(ix, iy, 3.5 + (1 - t) * 5.5);
        impactGfx.fill({ color: COLOR_TEXT, alpha: alpha * 0.65 });
      }

      // Anchors (larger draggable rings in Edit mode)
      const anchorR = isEdit ? (selected ? 7 : 5.5) : compact ? 3 : 4;
      for (const pt of [startPx, endPx]) {
        if (isEdit || !compact || isExcited) {
          anchorGfx.circle(pt.x, pt.y, anchorR + (isEdit ? 6 : 5.5));
          anchorGfx.stroke({
            width: selected ? 1.5 : 0.9,
            color: selected ? COLOR_ACCENT : baseColor,
            alpha: isEdit ? (selected ? 0.85 : 0.42) : 0.14 + energy * 0.25 + proximity * 0.14,
          });
        }
        anchorGfx.circle(pt.x, pt.y, anchorR);
        anchorGfx.fill({ color: selected ? COLOR_TEXT : baseColor, alpha: str.muted ? 0.35 : 0.9 });
      }

      if (state.showNoteLabels) {
        let label = this.labelPool.get(rawStr.id);
        if (!label) {
          label = new Text({ text: str.label, style: this.labelStyle });
          label.anchor.set(0.5, 0);
          this.labelPool.set(rawStr.id, label);
          labelLayer.addChild(label);
        }
        if (label.text !== str.label) label.text = str.label;
        label.visible = true;
        // For diagonal/horizontal strings, position label cleanly beneath the midpoint or end.
        const isMostlyHorizontal = Math.abs(dx) > Math.abs(dy) * 1.4;
        label.x = isMostlyHorizontal ? (startPx.x + endPx.x) * 0.5 : endPx.x;
        label.y = isMostlyHorizontal ? Math.max(startPx.y, endPx.y) + 10 : endPx.y + 10;
        label.alpha = str.muted ? 0.3 : 0.55 + Math.max(labelFlash, proximity * 0.7) * 0.45;
        label.scale.set(compact ? 0.85 : 1 + labelFlash * 0.14);
        label.tint = selected ? 0xa78bfa : isExcited ? 0xffffff : baseColor;
      }
    }

    for (const [id, label] of this.labelPool) {
      if (!state.showNoteLabels || !activeIds.has(id)) {
        label.visible = false;
      }
    }

    // Live Custom Studio creation preview
    const preview = state.creationPreview;
    if (preview) {
      const p0 = viewportToDisplay(preview.start, w, h);
      const p1 = viewportToDisplay(preview.end, w, h);
      const color =
        preview.state === 'WAITING_FOR_SECOND_HAND'
          ? COLOR_ACCENT
          : preview.validation.valid
            ? COLOR_ACTIVE
            : COLOR_INVALID;

      if (preview.state !== 'WAITING_FOR_SECOND_HAND') {
        studioGfx.moveTo(p0.x, p0.y);
        studioGfx.lineTo(p1.x, p1.y);
        studioGfx.stroke({ width: 10, color, alpha: 0.16, cap: 'round' });

        studioGfx.moveTo(p0.x, p0.y);
        studioGfx.lineTo(p1.x, p1.y);
        studioGfx.stroke({ width: 2.2, color, alpha: 0.92, cap: 'round' });

        previewLabel.visible = true;
        previewLabel.text = preview.validation.valid
          ? `${preview.label} · ${Math.round(preview.frequencyHz)} Hz`
          : preview.message;
        previewLabel.x = (p0.x + p1.x) * 0.5;
        previewLabel.y = (p0.y + p1.y) * 0.5 - 8;
        previewLabel.tint = preview.validation.valid ? COLOR_TEXT : COLOR_INVALID;
      }

      for (const [pt, frozen] of [
        [p0, preview.startFrozen],
        [p1, preview.endFrozen],
      ] as const) {
        studioGfx.circle(pt.x, pt.y, frozen ? 9 : 14);
        studioGfx.stroke({ width: 1.5, color, alpha: frozen ? 0.9 : 0.55 });
        studioGfx.circle(pt.x, pt.y, 4.5);
        studioGfx.fill({ color: COLOR_TEXT, alpha: 0.95 });
      }
    }

    // Deliberate deletion zone during whole-string edit drag
    if (state.activeEdit && state.activeEdit.kind === 'translate') {
      const z = DEFAULT_DELETE_ZONE;
      const zx = z.xMin * w;
      const zy = z.yMin * h;
      const zw = (z.xMax - z.xMin) * w;
      const zh = (z.yMax - z.yMin) * h;
      const inZone = state.activeEdit.inDeleteZone;
      const prog = state.activeEdit.deleteHoldProgress;

      studioGfx.roundRect(zx, zy, zw, zh, 12);
      studioGfx.fill({
        color: COLOR_INVALID,
        alpha: inZone ? 0.22 + prog * 0.25 : 0.08,
      });
      studioGfx.stroke({
        width: inZone ? 2 : 1,
        color: COLOR_INVALID,
        alpha: inZone ? 0.9 : 0.45,
      });
      if (inZone && prog > 0) {
        studioGfx.roundRect(zx, zy + zh - 4, zw * prog, 4, 2);
        studioGfx.fill({ color: COLOR_INVALID, alpha: 0.95 });
      }
    }

    // Particles
    if (!state.reducedMotion) {
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i]!;
        if (!p.active) continue;
        const alpha = (1 - p.life / p.maxLife) * 0.75;
        particleGfx.circle(p.x, p.y, p.size * (1 - (p.life / p.maxLife) * 0.4));
        particleGfx.fill({ color: p.color, alpha });
      }
    }

    // Trail
    trailGfx.clear();
    if (state.showTrail && !state.reducedMotion && this.trail.length > 1) {
      for (let i = 1; i < this.trail.length; i++) {
        const a = viewportToDisplay(this.trail[i - 1]!, w, h);
        const b = viewportToDisplay(this.trail[i]!, w, h);
        const frac = i / this.trail.length;
        trailGfx.moveTo(a.x, a.y);
        trailGfx.lineTo(b.x, b.y);
        trailGfx.stroke({
          width: 1 + frac * 2.2,
          color: COLOR_ACCENT,
          alpha: frac * 0.32,
          cap: 'round',
        });
      }
    }

    // Cursors: support both 2-hand cursors (with pinch rings) and pointer cursor
    cursorGfx.clear();
    if (state.handCursors && state.handCursors.length > 0) {
      for (let i = 0; i < state.handCursors.length; i++) {
        const hc = state.handCursors[i]!;
        const tip = viewportToDisplay(
          hc.pinched || state.studioMode !== 'play' ? hc.pinchPoint : hc.indexTip,
          w,
          h,
        );
        const color = hc.pinched ? COLOR_ACTIVE : COLOR_ACCENT;

        // Subtle thumb indicator during CREATE/EDIT modes
        if (state.studioActive && state.studioMode !== 'play' && !hc.pinched) {
          const th = viewportToDisplay(hc.thumbTip, w, h);
          cursorGfx.circle(th.x, th.y, 3.5);
          cursorGfx.fill({ color: 0xb9f4ff, alpha: 0.45 });
        }

        // Pinch closing ring indicator
        const ringR = 22 - hc.pinchProgress * 11;
        cursorGfx.circle(tip.x, tip.y, ringR);
        cursorGfx.stroke({
          width: hc.pinched ? 2.2 : 1.2,
          color,
          alpha: 0.35 + hc.pinchProgress * 0.6,
        });
        cursorGfx.circle(tip.x, tip.y, hc.pinched ? 5.5 : 3.8);
        cursorGfx.fill({ color: hc.pinched ? COLOR_ACTIVE : COLOR_TEXT, alpha: 0.95 });
      }
    } else if (state.cursor) {
      const c = viewportToDisplay(state.cursor, w, h);
      const prox = clamp(1 - minCursorDist / 0.1, 0, 1);
      cursorGfx.circle(c.x, c.y, 16 + prox * 12);
      cursorGfx.fill({
        color: prox > 0.35 ? COLOR_ACTIVE : COLOR_ACCENT,
        alpha: 0.07 + prox * 0.14,
      });
      cursorGfx.circle(c.x, c.y, 9 + prox * 3.5);
      cursorGfx.stroke({
        width: 1.2,
        color: prox > 0.35 ? COLOR_ACTIVE : 0xb9f4ff,
        alpha: 0.45 + prox * 0.4,
      });
      cursorGfx.circle(c.x, c.y, 3.8);
      cursorGfx.fill({ color: COLOR_TEXT, alpha: 0.95 });
    }

    app.renderer.render(app.stage);
  }

  private renderCanvas2D(state: MultiStringRenderState): void {
    const ctx = this.ctx2d;
    if (!ctx) return;

    const w = this.width;
    const h = this.height;
    const minDim = Math.min(w, h);
    ctx.clearRect(0, 0, w, h);

    for (let sIdx = 0; sIdx < state.strings.length; sIdx++) {
      const rawStr = state.strings[sIdx]!;
      if (!rawStr.enabled) continue;
      const str =
        state.activeEdit?.stringId === rawStr.id ? state.activeEdit.current : rawStr;

      const startPx = viewportToDisplay(str.start, w, h);
      const endPx = viewportToDisplay(str.end, w, h);
      const dx = endPx.x - startPx.x;
      const dy = endPx.y - startPx.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const energy = state.reducedMotion ? 0 : state.physics.getEnergy(rawStr.id);
      const vibrating = !state.reducedMotion && state.physics.isActive(rawStr.id);

      if (vibrating) {
        state.physics.sampleProfile(rawStr.id, this.profileBuffer);
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(startPx.x, startPx.y);
      if (!vibrating) {
        ctx.lineTo(endPx.x, endPx.y);
      } else {
        const denom = STRING_SAMPLES - 1;
        for (let i = 1; i < STRING_SAMPLES; i++) {
          const u = i / denom;
          const disp = (this.profileBuffer[i] ?? 0) * minDim;
          ctx.lineTo(startPx.x + dx * u + nx * disp, startPx.y + dy * u + ny * disp);
        }
      }
      ctx.strokeStyle = str.color;
      ctx.globalAlpha = str.muted ? 0.3 : 0.8 + energy * 0.2;
      ctx.lineWidth = str.thickness + energy * 0.9;
      ctx.stroke();

      for (const pt of [startPx, endPx]) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
        ctx.fillStyle = str.color;
        ctx.fill();
      }
      ctx.restore();
    }

    if (state.creationPreview && state.creationPreview.state !== 'WAITING_FOR_SECOND_HAND') {
      const p0 = viewportToDisplay(state.creationPreview.start, w, h);
      const p1 = viewportToDisplay(state.creationPreview.end, w, h);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.strokeStyle = state.creationPreview.validation.valid ? '#5DE4FF' : '#FB7185';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const label of this.labelPool.values()) {
      label.destroy();
    }
    this.labelPool.clear();
    if (this.previewLabel) {
      this.previewLabel.destroy();
      this.previewLabel = null;
    }
    if (this.app) {
      this.app.destroy(true, { children: true });
      this.app = null;
    }
    if (this.canvas2d) {
      this.canvas2d.remove();
      this.canvas2d = null;
      this.ctx2d = null;
    }
    this.glowGfx = null;
    this.impactGfx = null;
    this.stringGfx = null;
    this.anchorGfx = null;
    this.studioGfx = null;
    this.particleGfx = null;
    this.labelLayer = null;
    this.trailGfx = null;
    this.cursorGfx = null;
    this.container = null;
    this.backend = 'none';
  }
}
