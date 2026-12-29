import { Activity, Bot, ExternalLink, Mic2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAdminAction } from '@/hooks/useAdminAction';
import { AdminLoadState } from '@/components/Admin/AdminLoadState';

interface Usage {
  chat: { sent_30d: number; replies_30d: number };
  voice: { sessions_month: number; gemini_seconds_month: number; elevenlabs_seconds_month: number };
  elevenlabs: { used: number; limit: number } | null;
}

const n = (value: number) => value.toLocaleString('en');
const minutes = (seconds: number) => `${n(Math.round(seconds / 6) / 10)} min`;

/** Usage the app recorded itself. Costs live with each provider, so we link there instead of guessing. */
export const UsageTab = () => {
  const { data: usage, failed, reload } = useAdminAction<Usage>('usage_report');
  if (!usage) return <AdminLoadState failed={failed} onRetry={reload} />;

  const cards = [
    {
      name: 'Chat (OpenAI)', icon: Bot, color: 'text-emerald-400', billing: 'https://platform.openai.com/usage',
      rows: [
        ['Messages from users (30 days)', n(usage.chat.sent_30d)],
        ['Replies from Jood (30 days)', n(usage.chat.replies_30d)],
      ],
    },
    {
      name: 'Majlis voice (Google Gemini)', icon: Mic2, color: 'text-sky-400', billing: 'https://aistudio.google.com/usage',
      rows: [
        ['Voice sessions (this month, all engines)', n(usage.voice.sessions_month)],
        ['Gemini voice time (this month)', minutes(usage.voice.gemini_seconds_month)],
      ],
    },
    {
      name: 'ElevenLabs', icon: Activity, color: 'text-purple-400', billing: 'https://elevenlabs.io/app/usage',
      rows: [
        ['Characters used (this billing period)', usage.elevenlabs
          ? `${n(usage.elevenlabs.used)} of ${n(usage.elevenlabs.limit)}` : 'Not available to this key'],
        ['ElevenLabs voice time (this month)', minutes(usage.voice.elevenlabs_seconds_month)],
      ],
    },
  ];

  return (
    <div className="space-y-4">
      <p className="text-white/60 text-sm">Live counts from JOOD. Costs are not tracked here, so open each provider to see what you were charged.</p>
      {cards.map(({ name, icon: Icon, color, billing, rows }) => (
        <Card key={name} className="bg-white/5 border-white/10">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Icon className={`w-4 h-4 ${color}`} aria-hidden />
                <CardTitle className="text-white text-sm">{name}</CardTitle>
              </div>
              <a href={billing} target="_blank" rel="noreferrer"
                className="inline-flex items-center gap-1.5 min-h-11 md:min-h-0 text-teal-300 hover:text-teal-200 text-xs">
                See costs <ExternalLink className="w-3 h-3" aria-hidden />
              </a>
            </div>
          </CardHeader>
          <CardContent>
            <dl>
              {rows.map(([label, value]) => (
                <div key={label} className="flex flex-wrap items-center justify-between gap-x-3 py-1.5 border-b border-white/5 last:border-0">
                  <dt className="text-white/60 text-sm">{label}</dt>
                  <dd className="text-white text-sm font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      ))}
    </div>
  );
};
