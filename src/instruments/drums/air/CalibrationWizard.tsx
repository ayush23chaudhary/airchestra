import { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, X } from 'lucide-react';
import type { MarkerCalibrationReport, MarkerColorProfile } from '@/instruments/drums/air/types';

interface CalibrationWizardProps {
  open: boolean;
  cameraActive: boolean;
  leftProfile: MarkerColorProfile;
  rightProfile: MarkerColorProfile;
  lastLeftReport: MarkerCalibrationReport | null;
  lastRightReport: MarkerCalibrationReport | null;
  testStrikeCount: number;
  onStartCamera: () => void;
  onSampleMarker: (id: 'left' | 'right') => void;
  onFinish: () => void;
  onResetCalibration: () => void;
  onSkip: () => void;
  onClose: () => void;
}

const STEPS = [
  'Camera Position',
  'Stick Detection',
  'Resting Position',
  'Range of Motion',
  'Test Strikes',
  'Kit Placement',
  'Confirmation',
] as const;

/**
 * Friendly 7-step guided calibration wizard for AirDrums.
 * Keeps camera processing local and lets users sample custom tape colours or skip anytime.
 */
export function CalibrationWizard({
  open,
  cameraActive,
  leftProfile,
  rightProfile,
  lastLeftReport,
  lastRightReport,
  testStrikeCount,
  onStartCamera,
  onSampleMarker,
  onFinish,
  onResetCalibration,
  onSkip,
  onClose,
}: CalibrationWizardProps) {
  const [step, setStep] = useState(0);

  if (!open) return null;

  return (
    <div
      data-testid="airdrums-calibration-wizard"
      className="pointer-events-auto absolute right-4 bottom-20 z-30 w-[min(94vw,24rem)] rounded-2xl border border-[#DDB77A]/35 bg-[#15171D]/94 p-4 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[10px] font-semibold tracking-[0.16em] text-[#DDB77A] uppercase">
            Calibration · Step {step + 1}/{STEPS.length}
          </p>
          <h2 className="mt-0.5 font-display text-2xl leading-none text-[#F3F0E9]">
            {STEPS[step]}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close calibration wizard"
          className="rounded-lg p-1 text-[#9599A5] hover:bg-[#20232B] hover:text-[#F3F0E9]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex gap-1">
        {STEPS.map((s, idx) => (
          <div
            key={s}
            className={`h-1 flex-1 rounded-full ${idx <= step ? 'bg-[#DDB77A]' : 'bg-[#20232B]'}`}
          />
        ))}
      </div>

      <div className="mt-3.5 min-h-[108px] space-y-2.5 text-xs leading-relaxed text-[#9599A5]">
        {step === 0 && (
          <>
            <p>
              Sit comfortably about arm&apos;s length from your webcam with your video shown at full opacity. Both index fingertips act as your two drumsticks (or switch to coloured tape sticks in Settings).
            </p>
            {!cameraActive && (
              <button
                type="button"
                onClick={onStartCamera}
                className="rounded-lg bg-[#DDB77A] px-3 py-1.5 font-semibold text-[#0D0E12]"
              >
                Enable Camera
              </button>
            )}
          </>
        )}

        {step === 1 && (
          <>
            <p>
              In <strong>Hands-Only</strong> mode your two index fingertips are tracked automatically — click Next to continue. If using coloured tape sticks, hold each tip inside the ring and capture below.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                data-testid="cal-sample-left"
                disabled={!cameraActive}
                onClick={() => onSampleMarker('left')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-2 py-2 text-[11px] font-medium text-[#F3F0E9] disabled:opacity-40"
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: leftProfile.hexPreview }}
                />
                Sample Left
              </button>
              <button
                type="button"
                data-testid="cal-sample-right"
                disabled={!cameraActive}
                onClick={() => onSampleMarker('right')}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[rgba(243,240,233,0.14)] bg-[#20232B] px-2 py-2 text-[11px] font-medium text-[#F3F0E9] disabled:opacity-40"
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: rightProfile.hexPreview }}
                />
                Sample Right
              </button>
            </div>
            {(lastLeftReport?.warnings ?? []).concat(lastRightReport?.warnings ?? []).map((w, i) => (
              <p key={i} className="rounded-md bg-[#E9A36B]/12 px-2 py-1 text-[10.5px] text-[#f2cfa8]">
                {w}
              </p>
            ))}
          </>
        )}

        {step === 2 && (
          <p>
            Relax both sticks near waist height in your natural playing posture. This anchors your comfortable neutral height above the strike plane.
          </p>
        )}

        {step === 3 && (
          <p>
            Sweep gently left, right, and slightly upward. Keep the tips visible inside the camera frame without clipping near the screen edges.
          </p>
        )}

        {step === 4 && (
          <>
            <p>
              Perform 3–5 comfortable downward air strokes. AirDrums estimates your typical velocity curve without requiring desk or screen contact.
            </p>
            <p className="font-mono text-[11px] text-[#72D9C2]">
              Detected test strikes: {testStrikeCount}
            </p>
          </>
        )}

        {step === 5 && (
          <p>
            Your virtual kit is placed inside your comfortable reach zone. You can drag pads in <strong>Customize</strong> mode or use <strong>Place by Striking</strong> anytime.
          </p>
        )}

        {step === 6 && (
          <div className="flex items-start gap-2 text-[#b7efe2]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              Ready to play! Calibration stores only numeric parameters locally — zero camera frames are saved.
            </p>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[rgba(243,240,233,0.08)] pt-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSkip}
            className="text-[11px] text-[#9599A5] hover:text-[#F3F0E9]"
          >
            Skip
          </button>
          <button
            type="button"
            onClick={onResetCalibration}
            aria-label="Reset calibration"
            className="rounded p-1 text-[#9599A5] hover:text-[#F3F0E9]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 rounded-lg border border-[rgba(243,240,233,0.14)] px-2.5 py-1 text-xs text-[#F3F0E9] disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Back
          </button>
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              data-testid="cal-next-btn"
              onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
              className="inline-flex items-center gap-1 rounded-lg bg-[#DDB77A] px-3 py-1 text-xs font-semibold text-[#0D0E12]"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="cal-finish-btn"
              onClick={onFinish}
              className="rounded-lg bg-[#72D9C2] px-3 py-1 text-xs font-semibold text-[#0D0E12]"
            >
              Finish
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
