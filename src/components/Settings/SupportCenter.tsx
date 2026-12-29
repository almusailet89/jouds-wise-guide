import React, { useCallback, useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, LifeBuoy, Loader2, RefreshCw, Send } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/hooks/useLanguage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

type Ticket = Database['public']['Tables']['support_tickets']['Row'];
type Message = Database['public']['Tables']['support_messages']['Row'];

// Same limits as the database.
const SUBJECT_MAX = 250;
const MESSAGE_MAX = 10000;

const STATUS: Record<Ticket['status'], { ar: string; en: string; className: string }> = {
  open:        { ar: 'مفتوحة',      en: 'Open',        className: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  in_progress: { ar: 'قيد المتابعة', en: 'In progress', className: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' },
  resolved:    { ar: 'تم الحل',      en: 'Resolved',    className: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
};

/** Lets a user write to the team and read the replies. */
const SupportCenter: React.FC = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { lang } = useLanguage();
  const say = (ar: string, en: string) => (lang === 'ar' ? ar : en);

  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Ticket | null>(null);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!user?.id) return;
    setFailed(false);
    // Admins may read every ticket, so ask only for this person's own.
    const { data, error } = await supabase.from('support_tickets').select('*')
      .eq('user_id', user.id).order('updated_at', { ascending: false });
    if (error) setFailed(true);
    else setTickets(data);
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || !subject.trim() || !message.trim()) return;
    setSending(true);
    const { error } = await supabase.rpc('create_support_ticket', { p_subject: subject, p_message: message });
    setSending(false);
    if (error) {
      toast({
        title: say('لم تُرسل الرسالة', 'Your message was not sent'),
        description: say('نصّك ما زال هنا. الرجاء المحاولة مرة أخرى.', 'Your text is still here. Please try again.'),
        variant: 'destructive',
      });
      return;
    }
    setSubject('');
    setMessage('');
    toast({
      title: say('وصلتنا رسالتك', 'We got your message'),
      description: say('سيظهر ردّنا هنا في صفحة المساعدة.', 'Our reply will appear here on the Help page.'),
    });
    load();
  };

  if (open) return <Conversation ticket={open} lang={lang} onBack={() => { setOpen(null); load(); }} />;

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4 p-4 rounded-2xl glass">
        <div className="flex items-center gap-2">
          <LifeBuoy className="w-5 h-5 text-jood-teal-500" aria-hidden />
          <h3 className="font-semibold text-base">{say('كيف نقدر نساعدك؟', 'How can we help?')}</h3>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="support-subject">{say('الموضوع', 'Subject')}</Label>
          <Input id="support-subject" dir="auto" required maxLength={SUBJECT_MAX} value={subject}
            onChange={e => setSubject(e.target.value)} className="h-11 text-base md:text-sm" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="support-message">{say('الرسالة', 'Message')}</Label>
          <Textarea id="support-message" dir="auto" required rows={5} maxLength={MESSAGE_MAX} value={message}
            onChange={e => setMessage(e.target.value)} className="text-base md:text-sm" />
          <p className="text-xs text-muted-foreground">
            {say('لا تكتب كلمات مرور أو أرقام بطاقات.', 'Do not include passwords or card numbers.')}
          </p>
        </div>
        <Button type="submit" disabled={sending || !subject.trim() || !message.trim()} className="h-11 w-full sm:w-auto">
          {sending ? <Loader2 className="w-4 h-4 me-2 animate-spin motion-reduce:animate-none" aria-hidden />
            : <Send className="w-4 h-4 me-2 rtl:-scale-x-100" aria-hidden />}
          {sending ? say('جارٍ الإرسال…', 'Sending…') : say('إرسال', 'Send')}
        </Button>
      </form>

      <section aria-labelledby="support-list" className="space-y-3 p-4 rounded-2xl glass">
        <h3 id="support-list" className="font-semibold text-base">{say('رسائلك السابقة', 'Your messages')}</h3>
        {failed ? (
          <LoadFailed lang={lang} onRetry={load} />
        ) : tickets === null ? (
          <p className="text-sm text-muted-foreground">{say('جارٍ التحميل…', 'Loading…')}</p>
        ) : tickets.length === 0 ? (
          <p className="text-sm text-muted-foreground">{say('لا توجد رسائل بعد.', 'No messages yet.')}</p>
        ) : (
          <ul className="space-y-2">
            {tickets.map(ticket => (
              <li key={ticket.id}>
                <button type="button" onClick={() => setOpen(ticket)}
                  className="w-full min-h-11 flex items-center gap-3 rounded-xl border border-border/40 px-3 py-2.5 text-start transition-colors hover:bg-muted/40">
                  <span className="min-w-0 flex-1">
                    <bdi className="block truncate text-sm font-medium">{ticket.subject}</bdi>
                    <span className="text-xs text-muted-foreground">
                      {new Date(ticket.updated_at).toLocaleDateString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB')}
                    </span>
                  </span>
                  <StatusPill status={ticket.status} lang={lang} />
                  <ChevronRight className="w-4 h-4 text-muted-foreground rtl:rotate-180" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};

const StatusPill = ({ status, lang }: { status: Ticket['status']; lang: 'ar' | 'en' }) => (
  <span className={cn('rounded-full px-2 py-0.5 text-xs whitespace-nowrap', STATUS[status].className)}>
    {STATUS[status][lang]}
  </span>
);

const LoadFailed = ({ lang, onRetry }: { lang: 'ar' | 'en'; onRetry: () => void }) => (
  <div role="alert" className="flex flex-wrap items-center gap-3">
    <p className="text-sm">{lang === 'ar' ? 'تعذّر تحميل الرسائل.' : 'Could not load your messages.'}</p>
    <Button type="button" variant="outline" onClick={onRetry} className="h-11">
      <RefreshCw className="w-4 h-4 me-2" aria-hidden />{lang === 'ar' ? 'إعادة المحاولة' : 'Try again'}
    </Button>
  </div>
);

const Conversation = ({ ticket, lang, onBack }: { ticket: Ticket; lang: 'ar' | 'en'; onBack: () => void }) => {
  const { toast } = useToast();
  const say = (ar: string, en: string) => (lang === 'ar' ? ar : en);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [status, setStatus] = useState(ticket.status);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const { data, error } = await supabase.from('support_messages').select('*')
      .eq('ticket_id', ticket.id).order('created_at', { ascending: true });
    if (error) setFailed(true);
    else setMessages(data);
  }, [ticket.id]);

  useEffect(() => { load(); }, [load]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending || !reply.trim()) return;
    setSending(true);
    const { data, error } = await supabase.from('support_messages')
      .insert({ ticket_id: ticket.id, sender_role: 'user', content: reply.trim() }).select().single();
    setSending(false);
    if (error) {
      toast({
        title: say('لم يُرسل الرد', 'Your reply was not sent'),
        description: say('نصّك ما زال هنا. الرجاء المحاولة مرة أخرى.', 'Your text is still here. Please try again.'),
        variant: 'destructive',
      });
      return;
    }
    setMessages(prev => [...(prev ?? []), data]);
    setReply('');
    // The database reopens a resolved ticket when its owner writes again.
    if (status === 'resolved') setStatus('open');
  };

  return (
    <section className="space-y-4 p-4 rounded-2xl glass">
      <div className="flex items-center gap-2">
        <Button type="button" size="icon" variant="ghost" onClick={onBack} className="h-11 w-11 flex-shrink-0"
          aria-label={say('رجوع إلى الرسائل', 'Back to messages')}>
          <ArrowRight className="w-4 h-4 ltr:rotate-180" aria-hidden />
        </Button>
        <h3 className="min-w-0 flex-1 font-semibold text-base break-words"><bdi>{ticket.subject}</bdi></h3>
        <StatusPill status={status} lang={lang} />
      </div>

      {failed ? (
        <LoadFailed lang={lang} onRetry={load} />
      ) : messages === null ? (
        <p className="text-sm text-muted-foreground">{say('جارٍ التحميل…', 'Loading…')}</p>
      ) : (
        <ol className="space-y-3">
          {messages.map(m => {
            const mine = m.sender_role === 'user';
            return (
              <li key={m.id} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[85%] rounded-2xl px-3 py-2', mine ? 'bg-jood-teal-500/15' : 'bg-muted/60')}>
                  <p className="text-xs text-muted-foreground mb-1">
                    {mine ? say('أنت', 'You') : say('فريق جود', 'Jood team')}
                    {' · '}
                    {new Date(m.created_at).toLocaleString(lang === 'ar' ? 'ar-SA-u-ca-gregory' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                  <p dir="auto" className="text-sm leading-relaxed whitespace-pre-wrap break-words">{m.content}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <form onSubmit={send} className="space-y-2">
        <Label htmlFor="support-reply">{say('إضافة رد', 'Add a reply')}</Label>
        <Textarea id="support-reply" dir="auto" rows={3} maxLength={MESSAGE_MAX} value={reply}
          onChange={e => setReply(e.target.value)} className="text-base md:text-sm" />
        <Button type="submit" disabled={sending || !reply.trim()} className="h-11 w-full sm:w-auto">
          {sending ? say('جارٍ الإرسال…', 'Sending…') : say('إرسال', 'Send')}
        </Button>
      </form>
    </section>
  );
};

export default SupportCenter;
