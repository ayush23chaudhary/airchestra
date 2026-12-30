import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/ui/AppShell';
import { ConfirmDialog, EmptyState, WorkspaceHeader } from '@/components/ui/StudioPrimitives';
import { midiToWesternLabel } from '@/instruments/harmonium/tuning/sargam';
import {
  clearPracticeHistory,
  listPracticeSessions,
  type PracticeSessionRecord,
} from '@/music/library/libraryStorage';

export function ProgressPage() {
  const [sessions, setSessions] = useState<PracticeSessionRecord[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    let active = true;
    void listPracticeSessions().then((rows) => {
      if (active) setSessions(rows);
    });
    return () => {
      active = false;
    };
  }, []);

  const scored = useMemo(() => sessions.filter((s) => s.countsTowardScore), [sessions]);

  const summary = useMemo(() => {
    const totalSec = scored.reduce((sum, s) => sum + s.durationSec, 0);
    const totalAttempted = scored.reduce((sum, s) => sum + s.notesAttempted, 0);
    const totalCorrect = scored.reduce((sum, s) => sum + s.notesCorrect, 0);
    const accuracy = totalAttempted > 0 ? Math.round((totalCorrect / totalAttempted) * 100) : 0;

    const missedCounts = new Map<number, number>();
    for (const s of scored) {
      for (const m of s.missedNotesMidi) {
        missedCounts.set(m, (missedCounts.get(m) ?? 0) + 1);
      }
    }
    const topMissed = [...missedCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);

    const byInput = new Map<string, number>();
    for (const s of sessions) {
      byInput.set(s.inputKind, (byInput.get(s.inputKind) ?? 0) + 1);
    }

    // Last 28-day activity calendar
    const dayCounts = new Map<string, number>();
    for (const s of scored) {
      const day = s.startedAt.slice(0, 10);
      dayCounts.set(day, (dayCounts.get(day) ?? 0) + Math.max(1, Math.round(s.durationSec / 60)));
    }
    const days: Array<{ key: string; mins: number }> = [];
    const now = new Date();
    for (let i = 27; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      days.push({ key, mins: dayCounts.get(key) ?? 0 });
    }

    return { totalSec, totalAttempted, totalCorrect, accuracy, topMissed, byInput, days };
  }, [sessions, scored]);

  const accuracySeries = useMemo(
    () =>
      [...scored]
        .slice(0, 12)
        .reverse()
        .map((s) =>
          s.notesAttempted > 0 ? Math.round((s.notesCorrect / s.notesAttempted) * 100) : 0,
        ),
    [scored],
  );

  const handleClear = async () => {
    await clearPracticeHistory();
    setSessions([]);
    setConfirmClear(false);
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-6xl space-y-6">
        <WorkspaceHeader
          eyebrow="Practice Analytics"
          title="Progress"
          description="Honest local metrics from completed active practice sessions. Passive listening sessions are never counted toward accuracy or streaks."
          actions={
            sessions.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E47878]/35 bg-[#E47878]/10 px-3.5 py-2 text-xs font-medium text-[#f3b6b6]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete History
              </button>
            )
          }
        />

        {scored.length === 0 ? (
          <EmptyState
            testId="progress-empty-state"
            icon={<Activity className="h-5 w-5" />}
            title="No recorded practice sessions yet"
            description="Complete a Wait for Me, Guided Play, or Sing Along session inside Riyaz Studio to see genuine accuracy, timing, and activity data here."
            action={
              <Link
                to="/riyaz/ex-alankar-straight"
                className="rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
              >
                Start a Riyaz Session
              </Link>
            }
          />
        ) : (
          <>
            {/* KPI Row */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-4">
                <p className="text-[11px] text-[#9599A5]">Scored Sessions</p>
                <p className="mt-1 font-mono text-3xl text-[#F3F0E9]">{scored.length}</p>
              </div>
              <div className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-4">
                <p className="text-[11px] text-[#9599A5]">Active Practice Time</p>
                <p className="mt-1 font-mono text-3xl text-[#DDB77A]">
                  {Math.round(summary.totalSec / 60)}m
                </p>
              </div>
              <div className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-4">
                <p className="text-[11px] text-[#9599A5]">Overall Accuracy</p>
                <p className="mt-1 font-mono text-3xl text-[#72D9C2]">{summary.accuracy}%</p>
              </div>
              <div className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-4">
                <p className="text-[11px] text-[#9599A5]">Notes Hit</p>
                <p className="mt-1 font-mono text-3xl text-[#F3F0E9]">
                  {summary.totalCorrect}/{summary.totalAttempted}
                </p>
              </div>
            </div>

            {/* Charts Row */}
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-5">
                <h2 className="text-sm font-semibold text-[#F3F0E9]">Accuracy Trend (Last 12)</h2>
                <svg
                  viewBox="0 0 360 120"
                  role="img"
                  aria-label="Line chart of accuracy percentage over recent practice sessions"
                  className="mt-3 h-32 w-full"
                >
                  <line x1="0" y1="20" x2="360" y2="20" stroke="rgba(243,240,233,0.08)" />
                  <line x1="0" y1="60" x2="360" y2="60" stroke="rgba(243,240,233,0.08)" />
                  <line x1="0" y1="100" x2="360" y2="100" stroke="rgba(243,240,233,0.08)" />
                  {accuracySeries.length > 0 && (
                    <polyline
                      fill="none"
                      stroke="#72D9C2"
                      strokeWidth="2.5"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={accuracySeries
                        .map((val, idx) => {
                          const x =
                            accuracySeries.length === 1
                              ? 180
                              : (idx / (accuracySeries.length - 1)) * 340 + 10;
                          const y = 105 - (val / 100) * 90;
                          return `${x},${y}`;
                        })
                        .join(' ')}
                    />
                  )}
                  {accuracySeries.map((val, idx) => {
                    const x =
                      accuracySeries.length === 1
                        ? 180
                        : (idx / (accuracySeries.length - 1)) * 340 + 10;
                    const y = 105 - (val / 100) * 90;
                    return <circle key={idx} cx={x} cy={y} r="3.5" fill="#DDB77A" />;
                  })}
                </svg>
              </section>

              <section className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-5">
                <h2 className="text-sm font-semibold text-[#F3F0E9]">28-Day Practice Activity</h2>
                <div className="mt-4 grid grid-cols-7 gap-2">
                  {summary.days.map((d) => (
                    <div
                      key={d.key}
                      title={`${d.key}: ${d.mins} min`}
                      className={`h-7 rounded-md border border-[rgba(243,240,233,0.05)] ${
                        d.mins === 0
                          ? 'bg-[#111319]'
                          : d.mins < 5
                            ? 'bg-[#72D9C2]/25'
                            : d.mins < 15
                              ? 'bg-[#72D9C2]/55'
                              : 'bg-[#72D9C2]'
                      }`}
                    />
                  ))}
                </div>
              </section>
            </div>

            {/* Breakdown & Recent Sessions */}
            <div className="grid gap-5 lg:grid-cols-3">
              <section className="rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] p-5">
                <h2 className="text-sm font-semibold text-[#F3F0E9]">Frequently Missed Notes</h2>
                {summary.topMissed.length === 0 ? (
                  <p className="mt-3 text-xs text-[#9599A5]">No missed notes recorded yet.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {summary.topMissed.map(([midi, count]) => (
                      <div key={midi} className="flex items-center justify-between text-xs">
                        <span className="font-mono text-[#F3F0E9]">{midiToWesternLabel(midi)}</span>
                        <span className="font-mono text-[#E9A36B]">{count} misses</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="overflow-hidden rounded-2xl border border-[rgba(243,240,233,0.08)] bg-[#17191F] lg:col-span-2">
                <div className="border-b border-[rgba(243,240,233,0.07)] px-5 py-3.5">
                  <h2 className="text-sm font-semibold text-[#F3F0E9]">Session History</h2>
                </div>
                <div className="divide-y divide-[rgba(243,240,233,0.06)]">
                  {sessions.slice(0, 10).map((s) => (
                    <div
                      key={s.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-medium text-[#F3F0E9]">{s.arrangementTitle}</p>
                        <p className="text-[10.5px] text-[#9599A5]">
                          {s.mode.replace('-', ' ')} · {s.inputKind} · {s.instrumentId}
                        </p>
                      </div>
                      <div className="font-mono text-[11px] text-[#9599A5]">
                        {s.countsTowardScore
                          ? `${s.notesCorrect}/${s.notesAttempted} hits · ${s.tempoBpm} BPM`
                          : 'Listening only'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmClear}
        title="Delete all practice history?"
        description="Every saved session record in local IndexedDB will be permanently erased."
        confirmLabel="Delete All"
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void handleClear()}
      />
    </AppShell>
  );
}
