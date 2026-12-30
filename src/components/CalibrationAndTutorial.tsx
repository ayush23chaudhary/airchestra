import { useState } from 'react';
import type { CalibrationResult } from '@/engines/gesture/GestureCalibration';
import type { AirStringsRuntime } from '@/engines/runtime/AirStringsRuntime';

interface CalibrationPanelProps {
  runtime: AirStringsRuntime | null;
  onClose: () => void;
}

export function CalibrationPanel({ runtime, onClose }: CalibrationPanelProps) {
  const [step, setStep] = useState<'intro' | 'open' | 'closed' | 'done'>('intro');
  const [result, setResult] = useState<CalibrationResult | null>(null);

  const startOpen = () => {
    runtime?.startCalibrationPhase('open');
    setStep('open');
  };

  const startClosed = () => {
    runtime?.startCalibrationPhase('closed');
    setStep('closed');
  };

  const finish = () => {
    if (!runtime) return;
    const res = runtime.finishCalibration();
    setResult(res);
    setStep('done');
  };

  const reset = () => {
    runtime?.resetCalibration();
    setResult(null);
    setStep('intro');
  };

  return (
    <div
      role="dialog"
      aria-label="Gesture calibration"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-[#080A0F]/65 p-4 backdrop-blur-sm"
    >
      <div className="w-[min(92vw,24rem)] rounded-2xl border border-[#8C96A8]/25 bg-[#11151D] p-5 text-xs text-[#F2F5FA] shadow-2xl">
        <div className="mb-3 flex items-center justify-between border-b border-[#8C96A8]/15 pb-2">
          <h2 className="text-sm font-semibold">Pinch Calibration</h2>
          <button type="button" onClick={onClose} className="text-[#8C96A8] hover:text-[#F2F5FA]">
            Skip
          </button>
        </div>

        {step === 'intro' && (
          <div className="space-y-3">
            <p className="text-[#8C96A8]">
              Optionally tune pinch sensitivity to your hand proportions. Only scalar thresholds are kept locally.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={startOpen}
                className="flex-1 rounded-full bg-[#5DE4FF] py-1.5 font-semibold text-[#080A0F]"
              >
                Begin
              </button>
              <button
                type="button"
                onClick={reset}
                className="rounded-full border border-[#8C96A8]/25 px-3 py-1.5 text-[#8C96A8]"
              >
                Reset Defaults
              </button>
            </div>
          </div>
        )}

        {step === 'open' && (
          <div className="space-y-3">
            <p className="text-[#F2F5FA]">Step 1: Hold one hand open and relaxed in view of the camera.</p>
            <button
              type="button"
              onClick={startClosed}
              className="w-full rounded-full bg-[#5DE4FF] py-1.5 font-semibold text-[#080A0F]"
            >
              Capture Pinch Next
            </button>
          </div>
        )}

        {step === 'closed' && (
          <div className="space-y-3">
            <p className="text-[#F2F5FA]">Step 2: Pinch thumb and index finger together firmly and hold.</p>
            <button
              type="button"
              onClick={finish}
              className="w-full rounded-full bg-[#5DE4FF] py-1.5 font-semibold text-[#080A0F]"
            >
              Finish &amp; Apply
            </button>
          </div>
        )}

        {step === 'done' && result && (
          <div className="space-y-3">
            <p className={result.success ? 'text-emerald-300' : 'text-amber-300'}>
              {result.success
                ? `Calibrated: act ${result.activationRatio} / rel ${result.releaseRatio}`
                : result.reason}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={startOpen}
                className="flex-1 rounded-full border border-[#8C96A8]/25 py-1.5 text-[#F2F5FA]"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-full bg-[#5DE4FF] py-1.5 font-semibold text-[#080A0F]"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

const TUTORIAL_STEPS = [
  'Show your hand (or use your mouse).',
  'Pinch thumb & index finger (or press mouse down).',
  'Stretch to shape your string.',
  'Release to place your string.',
  'Switch to Play mode (P).',
  'Swipe across your string to hear it!',
] as const;

interface StudioTutorialBannerProps {
  step: number;
  onSkip: () => void;
  onRestart: () => void;
}

export function StudioTutorialBanner({ step, onSkip, onRestart }: StudioTutorialBannerProps) {
  const done = step >= TUTORIAL_STEPS.length;
  return (
    <div
      data-testid="studio-tutorial-banner"
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed top-16 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#5DE4FF]/30 bg-[#11151D]/90 px-4 py-1.5 text-[11px] text-[#F2F5FA] shadow-lg backdrop-blur-md"
    >
      <span className="font-mono text-[#5DE4FF]">
        {done ? 'Done' : `${step + 1}/${TUTORIAL_STEPS.length}`}
      </span>
      <span>{done ? 'You built & played your custom instrument!' : TUTORIAL_STEPS[step]}</span>
      {done ? (
        <button type="button" onClick={onRestart} className="text-[#8C96A8] hover:text-[#F2F5FA]">
          Restart
        </button>
      ) : null}
      <button type="button" onClick={onSkip} className="text-[#8C96A8] hover:text-[#F2F5FA]">
        {done ? 'Close' : 'Skip'}
      </button>
    </div>
  );
}
