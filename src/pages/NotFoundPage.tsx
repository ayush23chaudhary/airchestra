import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { AppShell } from '@/components/ui/AppShell';
import { EmptyState } from '@/components/ui/StudioPrimitives';

export function NotFoundPage() {
  return (
    <AppShell>
      <div className="mx-auto flex h-full max-w-lg items-center justify-center py-20">
        <EmptyState
          icon={<Compass className="h-6 w-6" />}
          title="Page not found"
          description="This studio route does not exist. Return home or open an instrument workspace."
          action={
            <Link
              to="/"
              className="rounded-xl bg-[#DDB77A] px-4 py-2 text-xs font-semibold text-[#0D0E12]"
            >
              Back to Home
            </Link>
          }
        />
      </div>
    </AppShell>
  );
}
