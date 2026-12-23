import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Check } from 'lucide-react';
import {
  AlertTriangle, Bot, Database, Download, KeyRound, Loader2,
  LockKeyhole, Shield, ShieldCheck, Trash2,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/useLanguage';
import { supabase } from '@/integrations/supabase/client';
import { clearPrivateClientState } from '@/lib/privacy';
import { cn } from '@/lib/utils';

interface AccountExport {
  exported_at: string;
  user_id: string;
  data: Record<string, unknown[]>;
}

// ─── Compliance stack — layered, angled glass cards (one per safeguard) ───────
interface Safeguard { key: string; icon: React.ElementType; title: string; desc: string; badge?: string }

const ComplianceStack: React.FC<{ items: Safeguard[]; dir: string; activeLabel: string; statusLabel: string }> = ({
  items, dir, activeLabel, statusLabel,
}) => {
  const [active, setActive] = useState(0);
  const sign = dir === 'rtl' ? -1 : 1;
  const current = items[active];
  const CurrentIcon = current.icon;

  return (
    <div className="space-y-4">
      <div
        className="relative mx-auto h-[250px] w-full max-w-3xl"
        style={{ perspective: '1100px' }}
        role="tablist"
        aria-label={statusLabel}
      >
        {items.map((item, i) => {
          const offset = i - active;
          const isActive = offset === 0;
          const Icon = item.icon;
          return (
            <motion.button
              key={item.key}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActive(i)}
              initial={false}
              animate={{
                x: sign * offset * 78,
                y: isActive ? -10 : Math.abs(offset) * 6,
                z: isActive ? 70 : -Math.abs(offset) * 50,
                rotateY: sign * -offset * 20,
                rotateZ: sign * offset * 1.5,
                scale: isActive ? 1.04 : 1 - Math.abs(offset) * 0.04,
                opacity: Math.abs(offset) > 3 ? 0 : 1 - Math.abs(offset) * 0.14,
              }}
              whileHover={isActive ? undefined : { y: Math.abs(offset) * 6 - 8 }}
              transition={{ type: 'spring', stiffness: 220, damping: 26 }}
              style={{ zIndex: 20 - Math.abs(offset), transformStyle: 'preserve-3d' }}
              className={cn(
                'absolute start-1/2 top-4 -ms-[96px] h-[210px] w-[192px] overflow-hidden rounded-[22px] border p-4 text-start',
                'backdrop-blur-xl transition-colors',
                isActive
                  ? 'border-emerald-300/40 bg-gradient-to-br from-emerald-400/35 via-emerald-500/15 to-teal-900/30 shadow-[0_0_60px_-10px_rgb(16_185_129/0.7),inset_0_1px_0_rgb(255_255_255/0.25)]'
                  : 'glass border-white/10 hover:border-white/25',
              )}
            >
              {/* frosted sheen */}
              <span aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/15 via-transparent to-transparent" />
              <span className={cn(
                'relative flex h-10 w-10 items-center justify-center rounded-xl border',
                isActive ? 'border-emerald-200/40 bg-emerald-300/20 text-emerald-100' : 'border-foreground/10 bg-foreground/5 text-foreground/80',
              )}>
                <Icon className="h-5 w-5" />
              </span>
              <span className="relative mt-3 block font-arabic text-sm font-bold leading-snug text-foreground line-clamp-2">{item.title}</span>
              <span className="absolute inset-x-4 bottom-4 flex items-center justify-between">
                <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium font-arabic',
                  isActive ? 'border-emerald-200/40 bg-emerald-300/15 text-emerald-100' : 'border-foreground/10 bg-foreground/5 text-muted-foreground')}>
                  <span className={cn('h-1.5 w-1.5 rounded-full', isActive ? 'bg-emerald-300 shadow-[0_0_8px_rgb(110_231_183)]' : 'bg-emerald-400/70')} />
                  {activeLabel}
                </span>
                <span className="text-[10px] tabular text-muted-foreground">{i + 1}/{items.length}</span>
              </span>
            </motion.button>
          );
        })}
      </div>

      {/* Detail panel for the card in front */}
      <motion.div
        key={current.key}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="glass-panel mx-auto max-w-3xl p-5"
      >
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-600 shadow-[0_0_28px_-6px_rgb(16_185_129/0.6)] dark:text-emerald-300">
            <CurrentIcon className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h3 className="font-arabic text-base font-bold text-foreground">{current.title}</h3>
              {current.badge && <Badge variant="secondary" className="font-arabic text-[10px]">{current.badge}</Badge>}
            </div>
            <p className="font-arabic text-xs leading-relaxed text-foreground/75">{current.desc}</p>
          </div>
          <span className="hidden shrink-0 items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 font-arabic sm:inline-flex">
            <Check className="h-3 w-3" /> {activeLabel}
          </span>
        </div>
      </motion.div>
    </div>
  );
};

export const SecurityCenter = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, dir, lang } = useLanguage();
  const [exporting, setExporting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const deleteWord = t('sec.delete.confirm.word');

  const exportAll = async () => {
    if (!user || exporting) return;
    setExporting(true);

    try {
      const { data, error } = await supabase.functions.invoke<AccountExport>('export-account-data');
      if (error) throw error;
      if (!data?.data) throw new Error(t('sec.export.invalid'));

      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `jood-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast({ title: t('sec.export.success'), description: t('sec.export.success.desc') });
    } catch (error) {
      toast({
        title: t('sec.export.fail'),
        description: error instanceof Error ? error.message : t('sec.export.fail.desc'),
        variant: 'destructive',
      });
    } finally {
      setExporting(false);
    }
  };

  const deleteAccount = async () => {
    if (!user || deleting || deleteConfirm !== deleteWord) return;
    setDeleting(true);

    try {
      const { error } = await supabase.functions.invoke('delete-account', {
        body: { confirmation: deleteWord },
      });
      if (error) throw error;

      await supabase.auth.signOut({ scope: 'local' });
      await clearPrivateClientState();
      window.location.assign('/');
    } catch (error) {
      toast({
        title: t('sec.delete.fail'),
        description: error instanceof Error ? error.message : t('sec.delete.fail.desc'),
        variant: 'destructive',
      });
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8" dir={dir}>
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-400/30 bg-teal-500/10 shadow-[0_0_28px_-6px_rgb(45_212_191/0.6)]">
          <Shield className="h-6 w-6 text-teal-600 dark:text-teal-300" />
        </div>
        <div>
          <h2 className="font-arabic text-xl font-bold text-foreground">{t('sec.title')}</h2>
          <p className="font-arabic text-xs text-muted-foreground">{t('sec.subtitle')}</p>
        </div>
      </div>

      <ComplianceStack
        dir={dir}
        activeLabel={lang === 'ar' ? 'مفعّل' : 'Active'}
        statusLabel={t('sec.title')}
        items={[
          { key: 'connection', icon: LockKeyhole, title: t('sec.connection.title'), desc: t('sec.connection.desc'), badge: t('sec.connection.badge') },
          { key: 'session',    icon: ShieldCheck, title: t('sec.session.title'),    desc: t('sec.session.desc') },
          { key: 'ai',         icon: Bot,         title: t('sec.ai.title'),         desc: t('sec.ai.desc') },
          { key: 'data',       icon: Database,    title: t('sec.data.title'),       desc: t('sec.data.subtitle') },
        ]}
      />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Card>
          <CardContent className="p-5">
            <div className="mb-2 flex items-center gap-2">
              <Download className="h-4 w-4 text-teal-600 dark:text-teal-300" />
              <h3 className="font-arabic text-sm font-bold">{t('sec.export.title')}</h3>
            </div>
            <p className="mb-3 font-arabic text-[11px] leading-relaxed text-muted-foreground">{t('sec.export.desc')}</p>
            <Button onClick={exportAll} variant="outline" size="sm" disabled={exporting} className="w-full gap-1.5 font-arabic text-xs">
              {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              {exporting ? t('sec.export.doing') : t('sec.export.btn')}
            </Button>
          </CardContent>
        </Card>

        <Card className="border-destructive/30">
          <CardContent className="p-5">
            <div className="mb-2 flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-destructive" />
              <h3 className="font-arabic text-sm font-bold text-destructive">{t('sec.delete.title')}</h3>
            </div>
            <p className="mb-3 font-arabic text-[11px] leading-relaxed text-muted-foreground">{t('sec.delete.desc')}</p>
            <Button variant="destructive" size="sm" className="w-full gap-1.5 font-arabic text-xs" onClick={() => setDeleteOpen(true)}>
              <Trash2 className="h-3.5 w-3.5" /> {t('sec.delete.btn')}
            </Button>
          </CardContent>
        </Card>
      </div>

      <Dialog open={deleteOpen} onOpenChange={open => {
        if (!deleting) {
          setDeleteOpen(open);
          if (!open) setDeleteConfirm('');
        }
      }}>
        <DialogContent className="max-w-md" dir={dir}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-arabic text-destructive">
              <AlertTriangle className="h-5 w-5" /> {t('sec.delete.dialog.title')}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 font-arabic text-xs text-muted-foreground">
            <p>{t('sec.delete.dialog.intro')}</p>
            <ul className="list-disc space-y-1 ps-5 text-foreground/80">
              <li>{t('sec.delete.item.chats')}</li>
              <li>{t('sec.delete.item.finance')}</li>
              <li>{t('sec.delete.item.tasks')}</li>
              <li>{t('sec.delete.item.calendar')}</li>
              <li>{t('sec.delete.item.profile')}</li>
            </ul>
            <p className="rounded-lg bg-destructive/5 p-2 text-[11px] text-destructive">{t('sec.delete.billing')}</p>
            <div className="pt-2">
              <Label className="font-arabic text-xs">
                {t('sec.delete.confirm.label')} <span className="font-bold text-destructive">“{deleteWord}”</span> {t('sec.delete.confirm.suffix')}
              </Label>
              <Input value={deleteConfirm} onChange={event => setDeleteConfirm(event.target.value)} placeholder={deleteWord} disabled={deleting} className="mt-1 font-arabic text-sm" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={deleting} onClick={() => setDeleteOpen(false)} className="font-arabic">{t('sec.delete.cancel')}</Button>
            <Button variant="destructive" disabled={deleteConfirm !== deleteWord || deleting} onClick={deleteAccount} className="gap-1.5 font-arabic">
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {deleting ? t('sec.delete.doing') : t('sec.delete.final')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="mt-4 text-center font-arabic text-[10px] leading-relaxed text-muted-foreground">
        <KeyRound className="me-1 inline h-3 w-3" /> {t('sec.footer')}
      </p>
    </div>
  );
};

export default SecurityCenter;
