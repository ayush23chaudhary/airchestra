import type { CameraInfo, CameraStatus } from '@/types';

export interface CameraStateChange {
  status: CameraStatus;
  error: string | null;
  info: CameraInfo | null;
}

/**
 * Webcam acquisition engine using navigator.mediaDevices.getUserMedia().
 * Never requests microphone access (audio: false).
 * Handles permission denial, missing hardware, busy devices, visibility changes, and clean restarts.
 */
export class CameraEngine {
  private stream: MediaStream | null = null;
  private videoElement: HTMLVideoElement | null = null;
  private status: CameraStatus = 'idle';
  private error: string | null = null;
  private info: CameraInfo | null = null;
  private readonly listeners = new Set<(state: CameraStateChange) => void>();
  private generation = 0;

  onStateChange(listener: (state: CameraStateChange) => void): () => void {
    this.listeners.add(listener);
    listener({ status: this.status, error: this.error, info: this.info });
    return () => {
      this.listeners.delete(listener);
    };
  }

  getStatus(): CameraStatus {
    return this.status;
  }

  getInfo(): CameraInfo | null {
    return this.info;
  }

  getVideoElement(): HTMLVideoElement | null {
    return this.videoElement;
  }

  attachVideoElement(video: HTMLVideoElement | null): void {
    this.videoElement = video;
    if (video && this.stream) {
      video.srcObject = this.stream;
      void video.play().catch(() => undefined);
    }
  }

  async start(): Promise<boolean> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.setState(
        'unavailable',
        'Camera access is not available in this browser or context (HTTPS or localhost required).',
        null,
      );
      return false;
    }

    // Stop any previous stream cleanly before starting a new one.
    this.stop(false);
    const currentGen = ++this.generation;
    this.setState('requesting', null, null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 60 },
        },
      });

      // Guard against stop() or unmount while permission dialog was open.
      if (currentGen !== this.generation) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return false;
      }

      this.stream = stream;
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings() ?? {};

      const info: CameraInfo = {
        width: settings.width ?? 0,
        height: settings.height ?? 0,
        frameRate: settings.frameRate ?? 0,
        facingMode: settings.facingMode ?? 'unknown',
        label: track?.label ?? 'Webcam',
      };

      if (track) {
        track.addEventListener('ended', this.handleTrackEnded);
      }

      if (this.videoElement) {
        this.videoElement.srcObject = stream;
        this.videoElement.playsInline = true;
        this.videoElement.muted = true;
        await this.videoElement.play();

        // Update dimensions once metadata is loaded if settings reported 0.
        if (info.width === 0 && this.videoElement.videoWidth > 0) {
          info.width = this.videoElement.videoWidth;
          info.height = this.videoElement.videoHeight;
        }
      }

      this.setState('active', null, info);
      return true;
    } catch (err) {
      if (currentGen !== this.generation) {
        return false;
      }
      const { status, message } = this.classifyError(err);
      this.setState(status, message, null);
      return false;
    }
  }

  private handleTrackEnded = (): void => {
    this.stop(false);
    this.setState('error', 'Camera stream ended unexpectedly. You can restart it or continue in pointer mode.', null);
  };

  private classifyError(err: unknown): { status: CameraStatus; message: string } {
    if (err instanceof DOMException) {
      switch (err.name) {
        case 'NotAllowedError':
        case 'PermissionDeniedError':
          return {
            status: 'denied',
            message: 'Camera permission was denied. Allow access in your browser settings to use hand tracking, or continue with mouse/touch.',
          };
        case 'NotFoundError':
        case 'DevicesNotFoundError':
          return {
            status: 'unavailable',
            message: 'No camera was detected on this device. You can play AirStrings with mouse or touch.',
          };
        case 'NotReadableError':
        case 'TrackStartError':
          return {
            status: 'in-use',
            message: 'Your camera appears to be in use by another application. Close it and try again, or use pointer mode.',
          };
        case 'OverconstrainedError':
          return {
            status: 'error',
            message: 'Camera does not support the requested constraints. Try restarting or use pointer mode.',
          };
        default:
          return {
            status: 'error',
            message: `Camera error (${err.name}): ${err.message || 'Unable to start camera.'}`,
          };
      }
    }
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'Unable to start camera.',
    };
  }

  stop(emitIdle = true): void {
    this.generation += 1;
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.removeEventListener('ended', this.handleTrackEnded);
        track.stop();
      }
      this.stream = null;
    }
    if (this.videoElement) {
      this.videoElement.pause();
      this.videoElement.srcObject = null;
    }
    if (emitIdle) {
      this.setState('idle', null, null);
    }
  }

  private setState(status: CameraStatus, error: string | null, info: CameraInfo | null): void {
    this.status = status;
    this.error = error;
    this.info = info;
    const payload: CameraStateChange = { status, error, info };
    for (const listener of this.listeners) {
      listener(payload);
    }
  }

  dispose(): void {
    this.stop(false);
    this.listeners.clear();
    this.videoElement = null;
  }
}
