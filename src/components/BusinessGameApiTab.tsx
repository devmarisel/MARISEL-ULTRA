import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Briefcase,
  Check,
  CheckSquare,
  Code2,
  Copy,
  Download,
  Gamepad2,
  Key,
  Play,
  Plus,
  Receipt,
  Send,
  Trash2,
  Trophy,
  Zap,
} from 'lucide-react';

interface BusinessGameApiTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface Expense {
  id: string;
  title: string;
  category: string;
  amount: number;
  currency: string;
  date: string;
}

interface Task {
  id: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  dueDate: string;
}

interface GameScore {
  id: string;
  game: 'cyber-snake' | 'matrix-2048' | 'reflex-pulse';
  playerEmail: string;
  score: number;
  achievedAt: string;
}

interface ApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  requestsCount: number;
  createdAt: string;
  lastUsedAt: string | null;
}

const SNAKE_SIZE = 14;

export function BusinessGameApiTab({ apiFetch }: BusinessGameApiTabProps) {
  const [section, setSection] = useState<'business' | 'gamezone' | 'api'>('business');

  // Business state
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expTitle, setExpTitle] = useState('');
  const [expCat, setExpCat] = useState('Cloud & Servers');
  const [expAmt, setExpAmt] = useState('');

  const [tasks, setTasks] = useState<Task[]>([]);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');

  // Invoice generator state
  const [invClient, setInvClient] = useState('Acme Digital Ltd');
  const [invTaxPct, setInvTaxPct] = useState(0);
  const [invRows, setInvRows] = useState([
    { desc: 'WhatsApp Bot & AI Integration', qty: 1, rate: 250 },
    { desc: 'Cloud Hosting & Support', qty: 1, rate: 50 },
  ]);

  // GameZone state
  const [activeGame, setActiveGame] = useState<'cyber-snake' | 'reflex-pulse'>('cyber-snake');
  const [scores, setScores] = useState<GameScore[]>([]);
  // Snake
  const [snakeRunning, setSnakeRunning] = useState(false);
  const [snake, setSnake] = useState<Array<{ x: number; y: number }>>([{ x: 6, y: 7 }, { x: 5, y: 7 }]);
  const [food, setFood] = useState<{ x: number; y: number }>({ x: 10, y: 7 });
  const [snakeScore, setSnakeScore] = useState(0);
  const [snakeOver, setSnakeOver] = useState(false);
  const dirRef = useRef<{ dx: number; dy: number }>({ dx: 1, dy: 0 });
  // Reflex
  const [reflexPhase, setReflexPhase] = useState<'idle' | 'waiting' | 'go' | 'result'>('idle');
  const [reflexMs, setReflexMs] = useState<number | null>(null);
  const reflexStartRef = useRef<number>(0);
  const reflexTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // API Ecosystem state
  const [apiKeys, setApiKeys] = useState<ApiKeyItem[]>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [freshPlainKey, setFreshPlainKey] = useState<string | null>(null);
  const [copiedPlain, setCopiedPlain] = useState(false);
  const [testApiKey, setTestApiKey] = useState('');
  const [testEndpoint, setTestEndpoint] = useState<'/api/v1/status' | '/api/v1/cyber/hash' | '/api/v1/tools/encode'>('/api/v1/status');
  const [testPayload, setTestPayload] = useState('{"text":"MARISEL-X ULTRA"}');
  const [testResponse, setTestResponse] = useState<string>('');

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [biz, sc, keys] = await Promise.all([
        apiFetch<{ expenses: Expense[]; tasks: Task[] }>('/api/ecosystem/business'),
        apiFetch<{ scores: GameScore[] }>('/api/ecosystem/games/scores'),
        apiFetch<{ keys: ApiKeyItem[] }>('/api/ecosystem/apikeys'),
      ]);
      setExpenses(biz.expenses || []);
      setTasks(biz.tasks || []);
      setScores(sc.scores || []);
      setApiKeys(keys.keys || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace data.');
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Snake tick loop
  useEffect(() => {
    if (!snakeRunning) return;
    const id = setInterval(() => {
      setSnake((prev) => {
        const head = prev[0];
        const next = { x: head.x + dirRef.current.dx, y: head.y + dirRef.current.dy };
        if (
          next.x < 0 ||
          next.x >= SNAKE_SIZE ||
          next.y < 0 ||
          next.y >= SNAKE_SIZE ||
          prev.some((s) => s.x === next.x && s.y === next.y)
        ) {
          setSnakeRunning(false);
          setSnakeOver(true);
          return prev;
        }
        const ate = next.x === food.x && next.y === food.y;
        const grown = ate ? [next, ...prev] : [next, ...prev.slice(0, -1)];
        if (ate) {
          setSnakeScore((s) => s + 10);
          setFood({
            x: Math.floor(Math.random() * SNAKE_SIZE),
            y: Math.floor(Math.random() * SNAKE_SIZE),
          });
        }
        return grown;
      });
    }, 145);
    return () => clearInterval(id);
  }, [snakeRunning, food]);

  useEffect(() => {
    if (section !== 'gamezone' || activeGame !== 'cyber-snake') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' && dirRef.current.dy !== 1) dirRef.current = { dx: 0, dy: -1 };
      if (e.key === 'ArrowDown' && dirRef.current.dy !== -1) dirRef.current = { dx: 0, dy: 1 };
      if (e.key === 'ArrowLeft' && dirRef.current.dx !== 1) dirRef.current = { dx: -1, dy: 0 };
      if (e.key === 'ArrowRight' && dirRef.current.dx !== -1) dirRef.current = { dx: 1, dy: 0 };
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [section, activeGame]);

  const startSnake = () => {
    dirRef.current = { dx: 1, dy: 0 };
    setSnake([{ x: 6, y: 7 }, { x: 5, y: 7 }]);
    setFood({ x: 10, y: 7 });
    setSnakeScore(0);
    setSnakeOver(false);
    setSnakeRunning(true);
  };

  const submitScore = async (game: GameScore['game'], score: number) => {
    if (score <= 0) return;
    try {
      const res = await apiFetch<{ scores: GameScore[] }>('/api/ecosystem/games/scores', {
        method: 'POST',
        body: JSON.stringify({ game, score }),
      });
      setScores(res.scores);
      setNotice(`Recorded ${game} score (${score}) on leaderboard.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save score.');
    }
  };

  const startReflex = () => {
    if (reflexTimerRef.current) clearTimeout(reflexTimerRef.current);
    setReflexMs(null);
    setReflexPhase('waiting');
    const delay = 1200 + Math.floor(Math.random() * 2200);
    reflexTimerRef.current = setTimeout(() => {
      reflexStartRef.current = performance.now();
      setReflexPhase('go');
    }, delay);
  };

  const triggerReflexTap = () => {
    if (reflexPhase === 'waiting') {
      if (reflexTimerRef.current) clearTimeout(reflexTimerRef.current);
      setReflexPhase('idle');
      setNotice('Too early! Wait for green before tapping.');
      return;
    }
    if (reflexPhase === 'go') {
      const elapsed = Math.round(performance.now() - reflexStartRef.current);
      setReflexMs(elapsed);
      setReflexPhase('result');
    }
  };

  // Business Handlers
  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ expenses: Expense[] }>('/api/ecosystem/business/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: expTitle,
          category: expCat,
          amount: Number(expAmt),
          currency: 'USD',
        }),
      });
      setExpenses(res.expenses);
      setExpTitle('');
      setExpAmt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Expense failed.');
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const res = await apiFetch<{ expenses: Expense[] }>(
      `/api/ecosystem/business/expenses/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    setExpenses(res.expenses);
  };

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ tasks: Task[] }>('/api/ecosystem/business/tasks', {
        method: 'POST',
        body: JSON.stringify({ title: taskTitle, priority: taskPriority }),
      });
      setTasks(res.tasks);
      setTaskTitle('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Task failed.');
    }
  };

  const handleCycleTask = async (t: Task) => {
    const next = t.status === 'todo' ? 'in_progress' : t.status === 'in_progress' ? 'done' : 'todo';
    const res = await apiFetch<{ tasks: Task[] }>(
      `/api/ecosystem/business/tasks/${encodeURIComponent(t.id)}`,
      { method: 'PATCH', body: JSON.stringify({ status: next }) }
    );
    setTasks(res.tasks);
  };

  const handleDeleteTask = async (id: string) => {
    const res = await apiFetch<{ tasks: Task[] }>(
      `/api/ecosystem/business/tasks/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    );
    setTasks(res.tasks);
  };

  const invSubtotal = invRows.reduce((s, r) => s + r.qty * r.rate, 0);
  const invTax = (invSubtotal * invTaxPct) / 100;
  const invTotal = invSubtotal + invTax;

  const handleExportInvoice = () => {
    const rowsHtml = invRows
      .map(
        (r) =>
          `<tr><td style="padding:10px;border-bottom:1px solid #e2e8f0">${r.desc}</td><td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right">${r.qty}</td><td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right">$${r.rate.toFixed(2)}</td><td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right">$${(r.qty * r.rate).toFixed(2)}</td></tr>`
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Invoice - ${invClient}</title></head><body style="font-family:sans-serif;max-width:720px;margin:40px auto;color:#0f172a">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #10b981;padding-bottom:16px">
        <div><h1 style="margin:0;font-size:24px">MARISEL-X ULTRA</h1><p style="margin:4px 0 0;color:#64748b;font-size:13px">Prepared by MARISEL DEV</p></div>
        <div style="text-align:right"><strong>INVOICE</strong><br><span style="color:#64748b;font-size:13px">${new Date().toISOString().slice(0, 10)}</span></div>
      </div>
      <p style="margin-top:24px"><strong>Bill To:</strong> ${invClient}</p>
      <table style="width:100%;border-collapse:collapse;margin-top:16px;font-size:14px">
        <thead><tr style="background:#f8fafc"><th style="padding:10px;text-align:left">Description</th><th style="padding:10px;text-align:right">Qty</th><th style="padding:10px;text-align:right">Rate</th><th style="padding:10px;text-align:right">Amount</th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <div style="margin-top:24px;text-align:right;font-size:15px">
        <div>Subtotal: $${invSubtotal.toFixed(2)}</div>
        <div>Tax (${invTaxPct}%): $${invTax.toFixed(2)}</div>
        <div style="font-size:20px;font-weight:bold;color:#059669;margin-top:6px">Total: $${invTotal.toFixed(2)}</div>
      </div>
    </body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `invoice-${invClient.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // API Keys Handlers
  const handleCreateApiKey = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ plainKey: string; keys: ApiKeyItem[] }>('/api/ecosystem/apikeys', {
        method: 'POST',
        body: JSON.stringify({ name: newKeyName || 'Production App Key' }),
      });
      setFreshPlainKey(res.plainKey);
      setTestApiKey(res.plainKey);
      setApiKeys(res.keys);
      setNewKeyName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue API key.');
    }
  };

  const handleRevokeApiKey = async (id: string) => {
    await apiFetch(`/api/ecosystem/apikeys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setApiKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const handleRunApiExplorer = async () => {
    setError(null);
    setTestResponse('');
    try {
      const isGet = testEndpoint === '/api/v1/status';
      const r = await fetch(testEndpoint, {
        method: isGet ? 'GET' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': testApiKey.trim(),
        },
        ...(isGet ? {} : { body: testPayload }),
      });
      const json = await r.json();
      setTestResponse(`HTTP ${r.status}\n${JSON.stringify(json, null, 2)}`);
      void loadAll();
    } catch (err) {
      setTestResponse(err instanceof Error ? err.message : 'Request error.');
    }
  };

  const totalExpenses = expenses.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <section className="spatial-surface rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <Briefcase className="w-3.5 h-3.5" />
            <span>MARISEL Business, GameZone & Developer APIs</span>
          </p>
          <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
            Operations Suite, Playable Arcade & API Explorer
          </h1>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {[
            { id: 'business', label: 'Business Suite', icon: Receipt },
            { id: 'gamezone', label: 'GameZone', icon: Gamepad2 },
            { id: 'api', label: 'API Ecosystem', icon: Code2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id as typeof section)}
                className={`h-9 px-3.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-[#101622] border-white/[0.08] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/25 text-xs text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-300">
          {notice}
        </div>
      )}

      {section === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Invoice Generator */}
          <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Receipt className="w-4 h-4 text-emerald-400" />
                <span>Client Invoice Generator</span>
              </h2>
              <button
                type="button"
                onClick={handleExportInvoice}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Invoice</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <input
                type="text"
                value={invClient}
                onChange={(e) => setInvClient(e.target.value)}
                placeholder="Client Name"
                className="col-span-2 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
              />
              <input
                type="number"
                min={0}
                max={50}
                value={invTaxPct}
                onChange={(e) => setInvTaxPct(Number(e.target.value) || 0)}
                placeholder="Tax %"
                className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              />
            </div>

            <div className="space-y-2">
              {invRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={row.desc}
                    onChange={(e) => {
                      const next = [...invRows];
                      next[idx].desc = e.target.value;
                      setInvRows(next);
                    }}
                    className="col-span-6 h-8 bg-[#090D14] border border-white/[0.08] rounded-lg px-2.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={1}
                    value={row.qty}
                    onChange={(e) => {
                      const next = [...invRows];
                      next[idx].qty = Math.max(1, Number(e.target.value) || 1);
                      setInvRows(next);
                    }}
                    className="col-span-2 h-8 bg-[#090D14] border border-white/[0.08] rounded-lg px-2 text-xs font-mono text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={row.rate}
                    onChange={(e) => {
                      const next = [...invRows];
                      next[idx].rate = Number(e.target.value) || 0;
                      setInvRows(next);
                    }}
                    className="col-span-3 h-8 bg-[#090D14] border border-white/[0.08] rounded-lg px-2 text-xs font-mono text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setInvRows(invRows.filter((_, i) => i !== idx))}
                    className="col-span-1 text-slate-500 hover:text-rose-400 cursor-pointer flex items-center justify-center"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setInvRows([...invRows, { desc: 'Development Service', qty: 1, rate: 100 }])}
                className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Line Item</span>
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#090D14] border border-white/[0.07] text-xs font-mono flex items-center justify-between">
              <span className="text-slate-400">Subtotal ${invSubtotal.toFixed(2)} + Tax ${invTax.toFixed(2)}</span>
              <span className="text-base font-semibold text-emerald-400">Total: ${invTotal.toFixed(2)}</span>
            </div>
          </div>

          {/* Persisted Expense Tracker & Tasks */}
          <div className="lg:col-span-6 space-y-6">
            <div className="spatial-surface rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Expense Tracker</h2>
                <span className="text-xs font-mono text-emerald-400">
                  Total: ${totalExpenses.toFixed(2)}
                </span>
              </div>
              <form onSubmit={handleAddExpense} className="grid grid-cols-12 gap-2">
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="Expense item..."
                  className="col-span-5 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-2.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={expCat}
                  onChange={(e) => setExpCat(e.target.value)}
                  className="col-span-3 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-2.5 text-xs text-white"
                />
                <input
                  type="number"
                  step="0.01"
                  required
                  value={expAmt}
                  onChange={(e) => setExpAmt(e.target.value)}
                  placeholder="$"
                  className="col-span-2 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-2 text-xs font-mono text-white"
                />
                <button
                  type="submit"
                  className="col-span-2 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
                >
                  Add
                </button>
              </form>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {expenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="p-2.5 rounded-lg bg-[#090D14] border border-white/[0.06] flex items-center justify-between text-xs"
                  >
                    <span className="text-slate-200 truncate">
                      {ex.title} <span className="text-slate-500">· {ex.category}</span>
                    </span>
                    <div className="flex items-center gap-2 shrink-0 font-mono">
                      <span className="text-emerald-400">${ex.amount.toFixed(2)}</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteExpense(ex.id)}
                        className="text-slate-500 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="spatial-surface rounded-2xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-sky-400" />
                <span>Project Task Manager</span>
              </h2>
              <form onSubmit={handleAddTask} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="New deliverable or milestone..."
                  className="flex-1 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                />
                <select
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value as Task['priority'])}
                  className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-2 text-xs text-white"
                >
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                </select>
                <button
                  type="submit"
                  className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
                >
                  Add
                </button>
              </form>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {tasks.map((t) => (
                  <div
                    key={t.id}
                    className="p-2.5 rounded-lg bg-[#090D14] border border-white/[0.06] flex items-center justify-between gap-2 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => void handleCycleTask(t)}
                      className="text-left flex-1 truncate cursor-pointer flex items-center gap-2"
                    >
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                          t.status === 'done'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : t.status === 'in_progress'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-slate-700/40 text-slate-300'
                        }`}
                      >
                        {t.status}
                      </span>
                      <span className={t.status === 'done' ? 'line-through text-slate-500' : 'text-slate-200'}>
                        {t.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(t.id)}
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'gamezone' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 spatial-surface rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setActiveGame('cyber-snake')}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    activeGame === 'cyber-snake'
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#090D14] border-white/[0.07] text-slate-400'
                  }`}
                >
                  Cyber Snake
                </button>
                <button
                  type="button"
                  onClick={() => setActiveGame('reflex-pulse')}
                  className={`h-8 px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    activeGame === 'reflex-pulse'
                      ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#090D14] border-white/[0.07] text-slate-400'
                  }`}
                >
                  Reflex Pulse (ms)
                </button>
              </div>
              {activeGame === 'cyber-snake' && (
                <span className="font-mono text-sm text-emerald-400">Score: {snakeScore}</span>
              )}
            </div>

            {activeGame === 'cyber-snake' ? (
              <div className="space-y-4 flex flex-col items-center">
                <div
                  className="grid gap-0.5 p-2 rounded-xl bg-[#05080F] border border-white/[0.09]"
                  style={{ gridTemplateColumns: `repeat(${SNAKE_SIZE}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: SNAKE_SIZE * SNAKE_SIZE }).map((_, idx) => {
                    const x = idx % SNAKE_SIZE;
                    const y = Math.floor(idx / SNAKE_SIZE);
                    const isHead = snake[0]?.x === x && snake[0]?.y === y;
                    const isBody = snake.some((s) => s.x === x && s.y === y);
                    const isFood = food.x === x && food.y === y;
                    return (
                      <div
                        key={idx}
                        className={`w-4 h-4 sm:w-5 sm:h-5 rounded-[3px] ${
                          isHead
                            ? 'bg-emerald-400'
                            : isBody
                              ? 'bg-emerald-600/75'
                              : isFood
                                ? 'bg-sky-400'
                                : 'bg-[#0B111C]'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Touch D-Pad for Mobile / Android + Play Controls */}
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <div className="grid grid-cols-3 gap-1 w-28">
                    <div />
                    <button
                      type="button"
                      onClick={() => { if (dirRef.current.dy !== 1) dirRef.current = { dx: 0, dy: -1 }; }}
                      className="h-8 rounded bg-[#151D2C] text-xs text-white cursor-pointer"
                    >
                      ▲
                    </button>
                    <div />
                    <button
                      type="button"
                      onClick={() => { if (dirRef.current.dx !== 1) dirRef.current = { dx: -1, dy: 0 }; }}
                      className="h-8 rounded bg-[#151D2C] text-xs text-white cursor-pointer"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (dirRef.current.dy !== -1) dirRef.current = { dx: 0, dy: 1 }; }}
                      className="h-8 rounded bg-[#151D2C] text-xs text-white cursor-pointer"
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      onClick={() => { if (dirRef.current.dx !== -1) dirRef.current = { dx: 1, dy: 0 }; }}
                      className="h-8 rounded bg-[#151D2C] text-xs text-white cursor-pointer"
                    >
                      ▶
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={startSnake}
                      className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{snakeRunning ? 'Restart' : 'Start Game'}</span>
                    </button>
                    {snakeScore > 0 && snakeOver && (
                      <button
                        type="button"
                        onClick={() => void submitScore('cyber-snake', snakeScore)}
                        className="h-9 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-medium text-white cursor-pointer"
                      >
                        Save High Score
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    if (reflexPhase === 'idle' || reflexPhase === 'result') startReflex();
                    else triggerReflexTap();
                  }}
                  className={`w-full h-56 rounded-2xl border text-center flex flex-col items-center justify-center gap-2 transition cursor-pointer ${
                    reflexPhase === 'go'
                      ? 'bg-emerald-600 border-emerald-400 text-white'
                      : reflexPhase === 'waiting'
                        ? 'bg-amber-500/20 border-amber-500/40 text-amber-200'
                        : 'bg-[#090D14] border-white/[0.08] text-slate-200'
                  }`}
                >
                  <Zap className="w-8 h-8" />
                  <span className="text-lg font-semibold">
                    {reflexPhase === 'idle' && 'Click to Start Reflex Test'}
                    {reflexPhase === 'waiting' && 'Wait for Green...'}
                    {reflexPhase === 'go' && 'TAP NOW!'}
                    {reflexPhase === 'result' && `${reflexMs} ms — Tap to Retry`}
                  </span>
                </button>
                {reflexMs !== null && (
                  <button
                    type="button"
                    onClick={() => void submitScore('reflex-pulse', reflexMs)}
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
                  >
                    Submit {reflexMs}ms to Leaderboard
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Global Arcade Leaderboard</span>
            </h2>
            {scores.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                Play Cyber Snake or Reflex Pulse and submit a score to top the leaderboard.
              </p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {scores.map((s, idx) => (
                  <div
                    key={s.id}
                    className="p-3 rounded-xl bg-[#090D14] border border-white/[0.06] flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0">
                      <p className="text-white font-mono truncate">
                        #{idx + 1} {s.playerEmail}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">{s.game}</p>
                    </div>
                    <span className="font-mono text-emerald-400 shrink-0">
                      {s.game === 'reflex-pulse' ? `${s.score} ms` : `${s.score} pts`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'api' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Key className="w-4 h-4 text-emerald-400" />
              <span>Developer API Keys ({apiKeys.length})</span>
            </h2>
            <form onSubmit={handleCreateApiKey} className="flex gap-2">
              <input
                type="text"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="Key name (e.g. Mobile Client)"
                className="flex-1 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
              />
              <button
                type="submit"
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer shrink-0"
              >
                Issue Key
              </button>
            </form>

            {freshPlainKey && (
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-1.5 text-xs">
                <p className="text-emerald-300 font-medium">Copy your new API key now (shown once):</p>
                <div className="flex items-center justify-between gap-2 font-mono text-white bg-[#05080F] p-2 rounded-lg">
                  <span className="truncate">{freshPlainKey}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(freshPlainKey);
                      setCopiedPlain(true);
                      setTimeout(() => setCopiedPlain(false), 1800);
                    }}
                    className="text-emerald-400 shrink-0 cursor-pointer"
                  >
                    {copiedPlain ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              {apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="p-3 rounded-xl bg-[#090D14] border border-white/[0.07] flex items-center justify-between text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-white truncate">{k.name}</p>
                    <p className="text-[11px] font-mono text-slate-400">
                      {k.keyPrefix} · {k.requestsCount} calls
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevokeApiKey(k.id)}
                    className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    title="Revoke key"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 spatial-surface rounded-2xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Code2 className="w-4 h-4 text-sky-400" />
              <span>Live API v1 Explorer</span>
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={testEndpoint}
                onChange={(e) => setTestEndpoint(e.target.value as typeof testEndpoint)}
                className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              >
                <option value="/api/v1/status">GET /api/v1/status</option>
                <option value="/api/v1/cyber/hash">POST /api/v1/cyber/hash</option>
                <option value="/api/v1/tools/encode">POST /api/v1/tools/encode</option>
              </select>
              <input
                type="text"
                value={testApiKey}
                onChange={(e) => setTestApiKey(e.target.value)}
                placeholder="Paste X-API-Key (mx_live_...)"
                className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
              />
            </div>

            {testEndpoint !== '/api/v1/status' && (
              <textarea
                rows={3}
                value={testPayload}
                onChange={(e) => setTestPayload(e.target.value)}
                className="w-full bg-[#070B12] border border-white/[0.08] rounded-xl p-3 text-xs font-mono text-slate-200"
              />
            )}

            <button
              type="button"
              onClick={() => void handleRunApiExplorer()}
              className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Live Request</span>
            </button>

            <pre className="p-3.5 rounded-xl bg-[#070B12] border border-white/[0.08] text-xs font-mono text-emerald-300 min-h-[140px] whitespace-pre-wrap">
              {testResponse || '// Issue a key on the left, paste it above, and send a live /api/v1 request.'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
