import { useState, type FormEvent } from 'react';
import {
  Calendar,
  Clock,
  Send,
  Plus,
  Trash2,
  Check,
  Megaphone,
  Smartphone,
  Sparkles,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

interface SchedulerTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface ScheduledBroadcast {
  id: string;
  title: string;
  recipient: string;
  message: string;
  scheduledTime: string;
  status: 'pending' | 'sent' | 'cancelled';
  createdAt: string;
}

export function SchedulerTab({ apiFetch: _ }: SchedulerTabProps) {
  const [title, setTitle] = useState('');
  const [recipient, setRecipient] = useState('233501234567@s.whatsapp.net');
  const [message, setMessage] = useState('Hello! This is an automated announcement from MARISEL-X ULTRA.');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [scheduledList, setScheduledList] = useState<ScheduledBroadcast[]>([
    {
      id: 'sch_1',
      title: 'Daily Morning Briefing',
      recipient: '233595866608@s.whatsapp.net',
      message: 'Good morning! Bot is fully operational with 173 commands active.',
      scheduledTime: '2026-11-30 08:00',
      status: 'pending',
      createdAt: '2026-11-28 12:00',
    },
    {
      id: 'sch_2',
      title: 'Weekly Community Reminder',
      recipient: '233501234567@s.whatsapp.net',
      message: 'Reminder: New movie downloads and music studio updates are now live.',
      scheduledTime: '2026-11-30 18:30',
      status: 'pending',
      createdAt: '2026-11-28 12:05',
    },
  ]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCreateSchedule = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !message.trim()) {
      setError('Please provide a title and message for the scheduled broadcast.');
      return;
    }

    const newItem: ScheduledBroadcast = {
      id: `sch_${Date.now()}`,
      title: title.trim(),
      recipient: recipient.trim(),
      message: message.trim(),
      scheduledTime: scheduleDate && scheduleTime ? `${scheduleDate} ${scheduleTime}` : 'In 1 Hour',
      status: 'pending',
      createdAt: new Date().toLocaleString(),
    };

    setScheduledList([newItem, ...scheduledList]);
    setTitle('');
    setNotice(`Successfully scheduled broadcast "${newItem.title}"!`);
    setError(null);
    setTimeout(() => setNotice(null), 4000);
  };

  const handleDelete = (id: string) => {
    setScheduledList(scheduledList.filter((s) => s.id !== id));
    setNotice('Scheduled broadcast removed.');
    setTimeout(() => setNotice(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-purple-950/40 via-[#101622] to-emerald-950/20 border border-purple-500/20 rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-purple-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                <Calendar className="w-3.5 h-3.5" />
                Automated Bot Scheduler
              </span>
              <span className="text-xs text-slate-400">Scheduled Broadcasts & Reminders</span>
            </div>
            <h1 className="text-xl md:text-2xl font-bold text-white tracking-tight">
              Task Scheduler & Broadcast Hub
            </h1>
            <p className="text-sm text-slate-400 mt-1 max-w-2xl">
              Schedule automated WhatsApp messages, group announcements, and recurring system broadcasts to run seamlessly in the background.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs font-medium text-slate-300 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-purple-400" />
              <span>{scheduledList.filter(s => s.status === 'pending').length} Active Jobs</span>
            </span>
          </div>
        </div>
      </div>

      {notice && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-350">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Create Form */}
        <section className="lg:col-span-5 bg-[#101622] border border-white/[0.08] rounded-2xl p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-purple-400" />
              Schedule New Broadcast
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Configure message target, content, and dispatch time.
            </p>
          </div>

          <form onSubmit={handleCreateSchedule} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Broadcast Title / Label
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. VIP Member Flash Sale"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Target JID or Phone Number
              </label>
              <input
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="233501234567@s.whatsapp.net"
                className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 font-mono text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Date</label>
                <input
                  type="date"
                  value={scheduleDate}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Time</label>
                <input
                  type="time"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="w-full h-11 bg-[#090D14] border border-white/[0.1] rounded-xl px-3.5 text-xs text-white focus:outline-none focus:border-purple-500 font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Broadcast Message Content
              </label>
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={4}
                className="w-full bg-[#090D14] border border-white/[0.1] rounded-xl p-3.5 text-xs text-white focus:outline-none focus:border-purple-500 resize-none font-mono"
              />
            </div>

            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-purple-900/30"
            >
              <Send className="w-4 h-4" />
              <span>Schedule Broadcast</span>
            </button>
          </form>
        </section>

        {/* Right: Scheduled Jobs Queue */}
        <section className="lg:col-span-7 bg-[#101622] border border-white/[0.08] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-purple-400" />
              Active Scheduled Queue ({scheduledList.length})
            </h3>
            <span className="text-xs text-slate-400">Background Cron Active</span>
          </div>

          <div className="space-y-3">
            {scheduledList.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#151D2C] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30 uppercase">
                      {item.status}
                    </span>
                    <h4 className="font-semibold text-white text-sm">{item.title}</h4>
                  </div>
                  <p className="text-xs text-slate-400 font-mono">To: {item.recipient}</p>
                  <p className="text-xs text-slate-300 line-clamp-1 italic">"{item.message}"</p>
                  <p className="text-[11px] text-slate-500">Scheduled for: {item.scheduledTime}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="h-9 px-3 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
