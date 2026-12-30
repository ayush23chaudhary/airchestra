import { lazy, Suspense, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AirStringsStage } from '@/components/instruments/AirStringsStage';
import { AppShell } from '@/components/ui/AppShell';
import { recordRecentInstrument } from '@/instruments/registry';
import { saveLibraryPrefs } from '@/music/library/libraryStorage';
import type { InstrumentType } from '@/instruments/InstrumentModel';

// Lazy-load Checkpoint 6 instruments so heavy engines only load when opened.
const PianoView = lazy(() =>
  import('@/instruments/piano/PianoView').then((m) => ({ default: m.PianoView })),
);
const DrumKitView = lazy(() =>
  import('@/instruments/drums/DrumKitView').then((m) => ({ default: m.DrumKitView })),
);
const TablaView = lazy(() =>
  import('@/instruments/tabla/TablaView').then((m) => ({ default: m.TablaView })),
);
const KalimbaView = lazy(() =>
  import('@/instruments/kalimba/KalimbaView').then((m) => ({ default: m.KalimbaView })),
);
const XylophoneView = lazy(() =>
  import('@/instruments/xylophone/XylophoneView').then((m) => ({ default: m.XylophoneView })),
);
const UkuleleView = lazy(() =>
  import('@/instruments/ukulele/UkuleleView').then((m) => ({ default: m.UkuleleView })),
);

const CHECKPOINT_6_IDS = new Set([
  'piano',
  'drums',
  'tabla',
  'kalimba',
  'xylophone',
  'ukulele',
]);

function resolveLegacyInstrumentId(raw: string | undefined, forceCustom: boolean): InstrumentType {
  if (forceCustom) return 'custom';
  if (raw === 'single' || raw === 'harp' || raw === 'custom' || raw === 'harmonium') {
    return raw;
  }
  return 'harp';
}

export function InstrumentPlayPage({ forceCustom = false }: { forceCustom?: boolean }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const isNewInstrument = !forceCustom && id !== undefined && CHECKPOINT_6_IDS.has(id);
  const legacyId = resolveLegacyInstrumentId(id, forceCustom);
  const activeId = isNewInstrument ? id! : legacyId;

  useEffect(() => {
    recordRecentInstrument(activeId);
    saveLibraryPrefs({
      lastInstrumentId: activeId,
      lastRoute: activeId === 'custom' ? '/create' : `/play/${activeId}`,
    });
  }, [activeId]);

  const handleLegacySwitch = (nextId: InstrumentType) => {
    if (nextId === 'custom') {
      navigate('/create');
    } else {
      navigate(`/play/${nextId}`);
    }
  };

  if (isNewInstrument) {
    return (
      <AppShell fullBleed defaultCollapsed>
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-[#0D0E12] text-xs text-[#9599A5]">
              Loading instrument…
            </div>
          }
        >
          {id === 'piano' && <PianoView />}
          {id === 'drums' && <DrumKitView />}
          {id === 'tabla' && <TablaView />}
          {id === 'kalimba' && <KalimbaView />}
          {id === 'xylophone' && <XylophoneView />}
          {id === 'ukulele' && <UkuleleView />}
        </Suspense>
      </AppShell>
    );
  }

  return (
    <AppShell fullBleed defaultCollapsed>
      <AirStringsStage
        routeInstrument={legacyId}
        onNavigateInstrument={handleLegacySwitch}
      />
    </AppShell>
  );
}
