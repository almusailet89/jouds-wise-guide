import { AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminAction } from '@/hooks/useAdminAction';
import { AdminLoadState } from '@/components/Admin/AdminLoadState';
import { methodName } from '@/lib/adminPayments';

interface StripeSetup {
  test_mode: boolean;
  methods: { key: string; enabled: boolean }[] | null;
  portal: boolean | null;
  currency: string | null;
}

/** What Stripe itself reports. Payment methods are switched on and off in Stripe, not here. */
export const PaymentsTab = () => {
  const { data: setup, failed, reload } = useAdminAction<StripeSetup>('payments');
  if (!setup) return <AdminLoadState failed={failed} onRetry={reload} />;

  const on = setup.methods?.filter(m => m.enabled) ?? [];
  const unknown = 'Could not read from Stripe';
  const rows: { label: string; value: string; ok: boolean }[] = [
    { label: 'Mode', value: setup.test_mode ? 'Test: no real payments' : 'Live', ok: !setup.test_mode },
    { label: 'Customer portal', value: setup.portal === null ? unknown : setup.portal ? 'Set up' : 'Not set up', ok: !!setup.portal },
    { label: 'Currency', value: setup.currency ?? unknown, ok: setup.currency === 'SAR' },
    { label: 'Trial period', value: '7 days', ok: true },
  ];
  const settings = `https://dashboard.stripe.com/${setup.test_mode ? 'test/' : ''}settings/payment_methods`;

  return (
    <div className="space-y-6">
      <Card className="bg-white/5 border-white/10">
        <CardHeader><CardTitle className="text-white text-sm">Payment Methods Switched On</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {setup.methods === null ? (
            <p className="text-white/60 text-sm">Could not read the payment methods from Stripe.</p>
          ) : on.length === 0 ? (
            <p className="text-white/60 text-sm">No payment methods are switched on.</p>
          ) : (
            <ul>
              {on.map(m => (
                <li key={m.key} className="flex items-center gap-2 py-2 border-b border-white/5 last:border-0 text-white/80 text-sm">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden />{methodName(m.key)}
                </li>
              ))}
            </ul>
          )}
          <p className="text-white/50 text-xs">Customers see only the methods that work for their country, currency and device.</p>
          <a href={settings} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-1.5 min-h-11 text-teal-300 hover:text-teal-200 text-sm">
            Change them in Stripe <ExternalLink className="w-3.5 h-3.5" aria-hidden />
          </a>
        </CardContent>
      </Card>

      <Card className="bg-white/5 border-white/10">
        <CardHeader><CardTitle className="text-white text-sm">Stripe Setup</CardTitle></CardHeader>
        <CardContent>
          <dl className="space-y-3">
            {rows.map(({ label, value, ok }) => {
              const Icon = ok ? CheckCircle2 : AlertCircle;
              return (
                <div key={label} className="flex justify-between items-center gap-3 text-sm">
                  <dt className="text-white/60">{label}</dt>
                  <dd className="flex items-center gap-1.5 text-white/80 text-right">
                    <Icon className={`w-3.5 h-3.5 flex-shrink-0 ${ok ? 'text-emerald-400' : 'text-amber-400'}`} aria-hidden />{value}
                  </dd>
                </div>
              );
            })}
          </dl>
        </CardContent>
      </Card>
    </div>
  );
};
