import type { TrackingPoint } from '@/types';
import { displayToViewport } from '@/utils/coordinates';

export interface PointerInputCallbacks {
  onPoint: (point: TrackingPoint) => void;
  onLeave: () => void;
  onUserGesture: () => void;
}

/**
 * Unified Pointer Events input manager for mouse and touch.
 * Produces normalized TrackingPoints completely independent of camera/MediaPipe.
 */
export class PointerInputManager {
  private element: HTMLElement | null = null;
  private enabled = true;
  private activePointerId: number | null = null;

  constructor(private readonly callbacks: PointerInputCallbacks) {}

  attach(element: HTMLElement): void {
    this.detach();
    this.element = element;
    element.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    element.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    element.addEventListener('pointerup', this.handlePointerUp, { passive: true });
    element.addEventListener('pointercancel', this.handlePointerCancel, { passive: true });
    element.addEventListener('pointerleave', this.handlePointerLeave, { passive: true });
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.activePointerId = null;
      this.callbacks.onLeave();
    }
  }

  private emitFromEvent(event: PointerEvent): void {
    if (!this.element || !this.enabled) return;
    const rect = this.element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const normalized = displayToViewport(
      { x: event.clientX - rect.left, y: event.clientY - rect.top },
      rect.width,
      rect.height,
    );

    const source = event.pointerType === 'touch' ? 'touch' : 'mouse';
    this.callbacks.onPoint({
      x: normalized.x,
      y: normalized.y,
      timestamp: performance.now(),
      source,
      trackingId: `${source}-${event.pointerId}`,
    });
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.callbacks.onUserGesture();
    if (!this.enabled) return;
    this.activePointerId = event.pointerId;
    this.emitFromEvent(event);
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (event.pointerType === 'touch' && this.activePointerId !== null && event.pointerId !== this.activePointerId) {
      return;
    }
    this.emitFromEvent(event);
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' && this.activePointerId === event.pointerId) {
      this.activePointerId = null;
      this.callbacks.onLeave();
    }
  };

  private handlePointerCancel = (): void => {
    this.activePointerId = null;
    this.callbacks.onLeave();
  };

  private handlePointerLeave = (): void => {
    this.activePointerId = null;
    this.callbacks.onLeave();
  };

  detach(): void {
    if (!this.element) return;
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerUp);
    this.element.removeEventListener('pointercancel', this.handlePointerCancel);
    this.element.removeEventListener('pointerleave', this.handlePointerLeave);
    this.element = null;
  }

  dispose(): void {
    this.detach();
  }
}
