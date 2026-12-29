import { Button } from '@/components/ui/button';

export const AdminLoadState = ({ failed, onRetry }: { failed: boolean; onRetry: () => void }) =>
  failed ? (
    <div role="alert" className="text-center py-8 space-y-3">
      <p className="text-white/70 text-sm">Could not load this section.</p>
      <Button variant="outline" className="h-11" onClick={onRetry}>Try again</Button>
    </div>
  ) : (
    <p role="status" className="text-white/60 text-sm text-center py-8">Loading…</p>
  );
