import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/ui/AppShell';
import { GuidePage } from '@/pages/GuidePage';
import { HomePage } from '@/pages/HomePage';
import { InstrumentPlayPage } from '@/pages/InstrumentPlayPage';
import { LibraryPage } from '@/pages/LibraryPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PlayHubPage } from '@/pages/PlayHubPage';
import { ProgressPage } from '@/pages/ProgressPage';
import { RiyazHubPage } from '@/pages/RiyazHubPage';
import { RiyazSessionPage } from '@/pages/RiyazSessionPage';
import { SettingsPage } from '@/pages/SettingsPage';

const AirDrumsView = lazy(() =>
  import('@/instruments/drums/air/AirDrumsView').then((m) => ({ default: m.AirDrumsView })),
);

/**
 * AirStrings Root Application.
 * Activity-based navigation preserving all instruments plus AirDrums (/play/drums/air).
 */
export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/play" element={<PlayHubPage />} />
        <Route
          path="/play/drums/air"
          element={
            <AppShell fullBleed defaultCollapsed>
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center bg-[#0D0E12] text-xs text-[#9599A5]">
                    Loading AirDrums…
                  </div>
                }
              >
                <AirDrumsView />
              </Suspense>
            </AppShell>
          }
        />
        <Route path="/play/:id" element={<InstrumentPlayPage />} />
        <Route path="/create" element={<InstrumentPlayPage forceCustom />} />
        <Route path="/riyaz" element={<RiyazHubPage />} />
        <Route path="/riyaz/:id" element={<RiyazSessionPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
