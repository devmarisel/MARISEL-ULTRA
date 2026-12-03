import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

export interface CloudFileRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  folder: 'projects' | 'apps' | 'snippets' | 'backups' | 'docs';
  mimeType: string;
  content: string;
  bytes: number;
  version: number;
  shared: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommunityComment {
  id: string;
  authorEmail: string;
  body: string;
  createdAt: string;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorEmail: string;
  title: string;
  category: 'Showcase' | 'Q&A' | 'Tutorial' | 'News' | 'Discussion';
  body: string;
  likes: string[];
  comments: CommunityComment[];
  createdAt: string;
}

export interface AcademyUserProgress {
  completedLessons: string[];
  quizScores: Record<string, number>;
  updatedAt: string;
}

export interface MarketplaceItem {
  id: string;
  title: string;
  category: 'Website Template' | 'App Template' | 'Bot Script' | 'UI Component' | 'Dev Tool';
  creator: string;
  description: string;
  version: string;
  filename: string;
  code: string;
  downloads: number;
  ratings: Array<{ userId: string; stars: number }>;
}

export interface BusinessExpense {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  amount: number;
  currency: string;
  date: string;
  createdAt: string;
}

export interface BusinessTask {
  id: string;
  ownerId: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  status: 'todo' | 'in_progress' | 'done';
  dueDate: string;
  createdAt: string;
}

export interface GameScoreRecord {
  id: string;
  game: 'cyber-snake' | 'matrix-2048' | 'reflex-pulse';
  playerEmail: string;
  score: number;
  achievedAt: string;
}

export interface ApiKeyRecord {
  id: string;
  ownerId: string;
  ownerEmail: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  requestsCount: number;
  createdAt: string;
  lastUsedAt: string | null;
}

interface EcosystemData {
  cloudFiles: CloudFileRecord[];
  posts: CommunityPost[];
  academy: Record<string, AcademyUserProgress>;
  marketplace: MarketplaceItem[];
  expenses: BusinessExpense[];
  tasks: BusinessTask[];
  gameScores: GameScoreRecord[];
  apiKeys: ApiKeyRecord[];
}

const SEED_MARKETPLACE: MarketplaceItem[] = [
  {
    id: 'tpl-saas-landing',
    title: 'Obsidian SaaS Hero & Pricing Kit',
    category: 'Website Template',
    creator: 'MARISEL DEV',
    description: 'Responsive single-file HTML/Tailwind dark SaaS landing page with pricing toggle and CTA cards.',
    version: '2.1.0',
    filename: 'obsidian-saas-landing.html',
    downloads: 18,
    ratings: [{ userId: 'seed', stars: 5 }],
    code: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Nexus Cloud — Modern Developer Infrastructure</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen font-sans">
  <header class="max-w-6xl mx-auto px-6 py-6 flex items-center justify-between border-b border-white/10">
    <span class="font-bold text-lg tracking-tight text-emerald-400">NEXUS CLOUD</span>
    <nav class="flex gap-6 text-sm text-slate-300">
      <a href="#features" class="hover:text-white">Features</a>
      <a href="#pricing" class="hover:text-white">Pricing</a>
    </nav>
  </header>
  <main class="max-w-5xl mx-auto px-6 py-20 text-center space-y-6">
    <p class="text-xs font-mono uppercase tracking-widest text-emerald-400">Production Edge Runtime</p>
    <h1 class="text-4xl md:text-6xl font-bold tracking-tight">Ship globally in seconds.</h1>
    <p class="text-slate-400 max-w-2xl mx-auto text-lg">Zero-config deployments, instant PostgreSQL branches, and edge telemetry built for modern engineering teams.</p>
    <div id="features" class="grid md:grid-cols-3 gap-4 pt-12 text-left">
      <div class="p-6 rounded-2xl bg-slate-900 border border-white/10"><h3 class="font-semibold text-white">Edge Routing</h3><p class="text-sm text-slate-400 mt-2">Sub-30ms global routing with automatic TLS certificates.</p></div>
      <div class="p-6 rounded-2xl bg-slate-900 border border-white/10"><h3 class="font-semibold text-white">Realtime Metrics</h3><p class="text-sm text-slate-400 mt-2">Live request logs, P95 latency graphs, and alert webhooks.</p></div>
      <div class="p-6 rounded-2xl bg-slate-900 border border-white/10"><h3 class="font-semibold text-white">Team Workspaces</h3><p class="text-sm text-slate-400 mt-2">Role-based access controls and immutable audit trails.</p></div>
    </div>
  </main>
</body>
</html>`,
  },
  {
    id: 'tpl-baileys-plugin',
    title: 'Baileys Auto-Responder & Rate Guard Plugin',
    category: 'Bot Script',
    creator: 'MARISEL DEV',
    description: 'Drop-in TypeScript WhatsApp command handler with per-sender cooldown and clean error handling.',
    version: '1.4.0',
    filename: 'marisel-rate-guard-plugin.ts',
    downloads: 24,
    ratings: [{ userId: 'seed', stars: 5 }],
    code: `import type { WASocket } from '@whiskeysockets/baileys';

const cooldowns = new Map<string, number>();

export async function handleAutoResponder(
  sock: WASocket,
  jid: string,
  sender: string,
  text: string
): Promise<boolean> {
  if (!text.toLowerCase().startsWith('.status')) return false;
  const now = Date.now();
  const prev = cooldowns.get(sender) || 0;
  if (now - prev < 5000) return true;
  cooldowns.set(sender, now);

  await sock.sendMessage(jid, {
    text: \`MARISEL-X Node Online\\nTime: \${new Date().toISOString()}\\nLatency Guard: Active\`,
  });
  return true;
}`,
  },
  {
    id: 'tpl-kanban-widget',
    title: 'Interactive Task Board Micro-App',
    category: 'App Template',
    creator: 'MARISEL DEV',
    description: 'Self-contained HTML5 + LocalStorage task tracker ready to customize in AppForge.',
    version: '1.0.2',
    filename: 'interactive-task-app.html',
    downloads: 12,
    ratings: [{ userId: 'seed', stars: 4 }],
    code: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Sprint Board</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-white p-6 font-sans">
  <div class="max-w-xl mx-auto space-y-4">
    <h1 class="text-2xl font-bold text-emerald-400">Sprint Task Tracker</h1>
    <form id="f" class="flex gap-2">
      <input id="inp" class="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm" placeholder="New engineering task..." />
      <button class="bg-emerald-600 px-4 py-2 rounded-lg text-sm font-medium">Add</button>
    </form>
    <ul id="list" class="space-y-2"></ul>
  </div>
  <script>
    const list = document.getElementById('list');
    const f = document.getElementById('f');
    const inp = document.getElementById('inp');
    const items = JSON.parse(localStorage.getItem('mx_tasks') || '[]');
    const render = () => {
      list.innerHTML = items.map((t, i) => '<li class="p-3 bg-slate-900 border border-slate-800 rounded-lg flex justify-between text-sm"><span>' + t + '</span><button onclick="del(' + i + ')" class="text-rose-400">Remove</button></li>').join('');
      localStorage.setItem('mx_tasks', JSON.stringify(items));
    };
    window.del = (i) => { items.splice(i, 1); render(); };
    f.onsubmit = (e) => { e.preventDefault(); if (inp.value.trim()) { items.unshift(inp.value.trim()); inp.value = ''; render(); } };
    render();
  </script>
</body>
</html>`,
  },
  {
    id: 'tpl-webhook-verifier',
    title: 'HMAC-SHA256 Webhook Verifier Middleware',
    category: 'Dev Tool',
    creator: 'MARISEL DEV',
    description: 'Constant-time Express webhook signature verification utility preventing timing attacks.',
    version: '1.1.0',
    filename: 'hmac-webhook-guard.ts',
    downloads: 15,
    ratings: [{ userId: 'seed', stars: 5 }],
    code: `import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';

export function verifyWebhookSignature(secret: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const sig = String(req.headers['x-marisel-signature'] || '');
    const payload = JSON.stringify(req.body || {});
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }
    next();
  };
}`,
  },
];

const SEED_POSTS: CommunityPost[] = [
  {
    id: 'post-welcome-marisel',
    authorId: 'system-marisel',
    authorEmail: 'affulnana112@gmail.com',
    title: 'Welcome to MARISEL-X ULTRA Community & Developer Hub',
    category: 'News',
    body: 'Share your custom WhatsApp bot workflows, AppForge templates, CyberLab writeups, and engineering questions below. Everything posted here persists across sessions.',
    likes: ['affulnana112@gmail.com'],
    comments: [
      {
        id: 'cmt-1',
        authorEmail: 'affulnana112@gmail.com',
        body: 'Tip: You can generate full web apps in AppForge and save them straight to your Cloud workspace.',
        createdAt: new Date(Date.now() - 3600_000).toISOString(),
      },
    ],
    createdAt: new Date(Date.now() - 7200_000).toISOString(),
  },
];

class EcosystemStore {
  private filePath: string;
  private data: EcosystemData;

  constructor() {
    const dataDir = path.resolve(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.filePath = path.join(dataDir, 'ecosystem.json');
    this.data = this.load();
  }

  private load(): EcosystemData {
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8')) as Partial<EcosystemData>;
        return {
          cloudFiles: Array.isArray(parsed.cloudFiles) ? parsed.cloudFiles : [],
          posts: Array.isArray(parsed.posts) ? parsed.posts : [...SEED_POSTS],
          academy: parsed.academy && typeof parsed.academy === 'object' ? parsed.academy : {},
          marketplace:
            Array.isArray(parsed.marketplace) && parsed.marketplace.length > 0
              ? parsed.marketplace
              : [...SEED_MARKETPLACE],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          gameScores: Array.isArray(parsed.gameScores) ? parsed.gameScores : [],
          apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
        };
      }
    } catch {
      // Fall back to fresh ecosystem state if corrupt
    }
    const fresh: EcosystemData = {
      cloudFiles: [],
      posts: [...SEED_POSTS],
      academy: {},
      marketplace: [...SEED_MARKETPLACE],
      expenses: [],
      tasks: [],
      gameScores: [],
      apiKeys: [],
    };
    this.persist(fresh);
    return fresh;
  }

  private persist(target = this.data): void {
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  // ---------------- Cloud Storage ----------------
  listCloudFiles(ownerId: string, includeShared = true): CloudFileRecord[] {
    return this.data.cloudFiles
      .filter((f) => f.ownerId === ownerId || (includeShared && f.shared))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  saveCloudFile(params: {
    ownerId: string;
    ownerEmail: string;
    id?: string;
    name: string;
    folder?: CloudFileRecord['folder'];
    mimeType?: string;
    content: string;
    shared?: boolean;
  }): CloudFileRecord {
    const cleanName = params.name.trim().replace(/[\\/]+/g, '_').slice(0, 120);
    if (!cleanName) throw new Error('File name is required.');
    const content = String(params.content ?? '');
    const bytes = Buffer.byteLength(content, 'utf8');
    if (bytes > 512 * 1024) {
      throw new Error('File size exceeds 512 KB per-file limit.');
    }

    const now = new Date().toISOString();
    const folder = params.folder || 'projects';
    const existing = params.id
      ? this.data.cloudFiles.find((f) => f.id === params.id && f.ownerId === params.ownerId)
      : this.data.cloudFiles.find(
          (f) => f.ownerId === params.ownerId && f.name === cleanName && f.folder === folder
        );

    if (existing) {
      existing.name = cleanName;
      existing.folder = folder;
      existing.mimeType = params.mimeType || existing.mimeType;
      existing.content = content;
      existing.bytes = bytes;
      existing.version += 1;
      if (typeof params.shared === 'boolean') existing.shared = params.shared;
      existing.updatedAt = now;
      this.persist();
      return existing;
    }

    const record: CloudFileRecord = {
      id: `cf_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      ownerId: params.ownerId,
      ownerEmail: params.ownerEmail,
      name: cleanName,
      folder,
      mimeType: params.mimeType || (cleanName.endsWith('.html') ? 'text/html' : 'text/plain'),
      content,
      bytes,
      version: 1,
      shared: Boolean(params.shared),
      createdAt: now,
      updatedAt: now,
    };
    this.data.cloudFiles.unshift(record);
    this.persist();
    return record;
  }

  deleteCloudFile(ownerId: string, id: string, isAdmin: boolean): boolean {
    const idx = this.data.cloudFiles.findIndex(
      (f) => f.id === id && (f.ownerId === ownerId || isAdmin)
    );
    if (idx === -1) return false;
    this.data.cloudFiles.splice(idx, 1);
    this.persist();
    return true;
  }

  // ---------------- Community ----------------
  listPosts(): CommunityPost[] {
    return [...this.data.posts].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  createPost(params: {
    authorId: string;
    authorEmail: string;
    title: string;
    category: CommunityPost['category'];
    body: string;
  }): CommunityPost {
    const title = params.title.trim().slice(0, 140);
    const body = params.body.trim().slice(0, 4000);
    if (!title || !body) throw new Error('Title and message body are required.');
    const post: CommunityPost = {
      id: `post_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      authorId: params.authorId,
      authorEmail: params.authorEmail,
      title,
      category: params.category || 'Discussion',
      body,
      likes: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };
    this.data.posts.unshift(post);
    this.persist();
    return post;
  }

  toggleLikePost(postId: string, userEmail: string): CommunityPost {
    const post = this.data.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const idx = post.likes.indexOf(userEmail);
    if (idx === -1) post.likes.push(userEmail);
    else post.likes.splice(idx, 1);
    this.persist();
    return post;
  }

  addComment(postId: string, authorEmail: string, body: string): CommunityPost {
    const post = this.data.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const clean = body.trim().slice(0, 1200);
    if (!clean) throw new Error('Comment cannot be empty.');
    post.comments.push({
      id: `cmt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      authorEmail,
      body: clean,
      createdAt: new Date().toISOString(),
    });
    this.persist();
    return post;
  }

  deletePost(postId: string, userId: string, isAdmin: boolean): boolean {
    const idx = this.data.posts.findIndex(
      (p) => p.id === postId && (p.authorId === userId || isAdmin)
    );
    if (idx === -1) return false;
    this.data.posts.splice(idx, 1);
    this.persist();
    return true;
  }

  // ---------------- Academy ----------------
  getAcademyProgress(userId: string): AcademyUserProgress {
    return (
      this.data.academy[userId] || {
        completedLessons: [],
        quizScores: {},
        updatedAt: new Date().toISOString(),
      }
    );
  }

  markAcademyLesson(userId: string, lessonId: string, completed: boolean): AcademyUserProgress {
    const cur = this.getAcademyProgress(userId);
    const set = new Set(cur.completedLessons);
    if (completed) set.add(lessonId);
    else set.delete(lessonId);
    const updated: AcademyUserProgress = {
      completedLessons: Array.from(set),
      quizScores: cur.quizScores,
      updatedAt: new Date().toISOString(),
    };
    this.data.academy[userId] = updated;
    this.persist();
    return updated;
  }

  saveAcademyQuizScore(userId: string, trackId: string, scorePct: number): AcademyUserProgress {
    const cur = this.getAcademyProgress(userId);
    const prev = cur.quizScores[trackId] ?? 0;
    const updated: AcademyUserProgress = {
      completedLessons: cur.completedLessons,
      quizScores: { ...cur.quizScores, [trackId]: Math.max(prev, Math.round(scorePct)) },
      updatedAt: new Date().toISOString(),
    };
    this.data.academy[userId] = updated;
    this.persist();
    return updated;
  }

  // ---------------- Marketplace ----------------
  listMarketplace(): MarketplaceItem[] {
    return this.data.marketplace;
  }

  recordMarketplaceDownload(itemId: string): MarketplaceItem {
    const item = this.data.marketplace.find((m) => m.id === itemId);
    if (!item) throw new Error('Marketplace item not found.');
    item.downloads += 1;
    this.persist();
    return item;
  }

  rateMarketplaceItem(itemId: string, userId: string, stars: number): MarketplaceItem {
    const item = this.data.marketplace.find((m) => m.id === itemId);
    if (!item) throw new Error('Marketplace item not found.');
    const clamped = Math.min(5, Math.max(1, Math.round(stars)));
    const existing = item.ratings.find((r) => r.userId === userId);
    if (existing) existing.stars = clamped;
    else item.ratings.push({ userId, stars: clamped });
    this.persist();
    return item;
  }

  // ---------------- Business Tools ----------------
  listExpenses(ownerId: string): BusinessExpense[] {
    return this.data.expenses
      .filter((e) => e.ownerId === ownerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  addExpense(params: {
    ownerId: string;
    title: string;
    category: string;
    amount: number;
    currency: string;
    date: string;
  }): BusinessExpense {
    const title = params.title.trim().slice(0, 120);
    if (!title || !Number.isFinite(params.amount) || params.amount <= 0) {
      throw new Error('Valid title and positive amount are required.');
    }
    const item: BusinessExpense = {
      id: `exp_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      ownerId: params.ownerId,
      title,
      category: params.category.trim() || 'Operations',
      amount: Math.round(params.amount * 100) / 100,
      currency: params.currency || 'USD',
      date: params.date || new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    this.data.expenses.unshift(item);
    this.persist();
    return item;
  }

  deleteExpense(ownerId: string, id: string): boolean {
    const idx = this.data.expenses.findIndex((e) => e.id === id && e.ownerId === ownerId);
    if (idx === -1) return false;
    this.data.expenses.splice(idx, 1);
    this.persist();
    return true;
  }

  listTasks(ownerId: string): BusinessTask[] {
    return this.data.tasks
      .filter((t) => t.ownerId === ownerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  addTask(params: {
    ownerId: string;
    title: string;
    priority: BusinessTask['priority'];
    dueDate?: string;
  }): BusinessTask {
    const title = params.title.trim().slice(0, 160);
    if (!title) throw new Error('Task title is required.');
    const task: BusinessTask = {
      id: `tsk_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      ownerId: params.ownerId,
      title,
      priority: params.priority || 'medium',
      status: 'todo',
      dueDate: params.dueDate || new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    };
    this.data.tasks.unshift(task);
    this.persist();
    return task;
  }

  updateTaskStatus(ownerId: string, id: string, status: BusinessTask['status']): BusinessTask {
    const task = this.data.tasks.find((t) => t.id === id && t.ownerId === ownerId);
    if (!task) throw new Error('Task not found.');
    task.status = status;
    this.persist();
    return task;
  }

  deleteTask(ownerId: string, id: string): boolean {
    const idx = this.data.tasks.findIndex((t) => t.id === id && t.ownerId === ownerId);
    if (idx === -1) return false;
    this.data.tasks.splice(idx, 1);
    this.persist();
    return true;
  }

  // ---------------- GameZone ----------------
  listGameScores(game?: GameScoreRecord['game']): GameScoreRecord[] {
    const rows = game
      ? this.data.gameScores.filter((s) => s.game === game)
      : this.data.gameScores;
    return [...rows].sort((a, b) =>
      a.game === 'reflex-pulse' && b.game === 'reflex-pulse'
        ? a.score - b.score
        : b.score - a.score
    );
  }

  submitGameScore(
    game: GameScoreRecord['game'],
    playerEmail: string,
    score: number
  ): GameScoreRecord[] {
    if (!Number.isFinite(score) || score <= 0) {
      throw new Error('Score must be positive.');
    }
    this.data.gameScores.push({
      id: `gs_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      game,
      playerEmail,
      score: Math.round(score),
      achievedAt: new Date().toISOString(),
    });
    // Keep top 60 scores
    this.data.gameScores = this.data.gameScores.slice(-60);
    this.persist();
    return this.listGameScores(game).slice(0, 15);
  }

  // ---------------- Developer API Keys ----------------
  listApiKeys(ownerId: string): Array<Omit<ApiKeyRecord, 'keyHash'>> {
    return this.data.apiKeys
      .filter((k) => k.ownerId === ownerId)
      .map(({ keyHash: _ignored, ...rest }) => rest);
  }

  createApiKey(ownerId: string, ownerEmail: string, name: string): {
    record: Omit<ApiKeyRecord, 'keyHash'>;
    plainKey: string;
  } {
    const cleanName = name.trim().slice(0, 80) || 'Default Ecosystem Key';
    const rawSecret = crypto.randomBytes(24).toString('hex');
    const plainKey = `mx_live_${rawSecret}`;
    const keyHash = crypto.createHash('sha256').update(plainKey).digest('hex');
    const record: ApiKeyRecord = {
      id: `key_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      ownerId,
      ownerEmail,
      name: cleanName,
      keyPrefix: `${plainKey.slice(0, 15)}...`,
      keyHash,
      requestsCount: 0,
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
    };
    this.data.apiKeys.unshift(record);
    this.persist();
    const { keyHash: _ignored, ...publicRec } = record;
    return { record: publicRec, plainKey };
  }

  revokeApiKey(ownerId: string, id: string, isAdmin: boolean): boolean {
    const idx = this.data.apiKeys.findIndex(
      (k) => k.id === id && (k.ownerId === ownerId || isAdmin)
    );
    if (idx === -1) return false;
    this.data.apiKeys.splice(idx, 1);
    this.persist();
    return true;
  }

  verifyApiKey(plainKey: string): ApiKeyRecord | null {
    const trimmed = plainKey.trim();
    if (!trimmed.startsWith('mx_live_')) return null;
    const hash = crypto.createHash('sha256').update(trimmed).digest('hex');
    const found = this.data.apiKeys.find((k) => k.keyHash === hash);
    if (!found) return null;
    found.requestsCount += 1;
    found.lastUsedAt = new Date().toISOString();
    this.persist();
    return found;
  }

  getUserDashboardSummary(userId: string, userEmail: string) {
    const myFiles = this.data.cloudFiles.filter((f) => f.ownerId === userId);
    const cloudBytes = myFiles.reduce((acc, f) => acc + f.bytes, 0);
    const myPosts = this.data.posts.filter((p) => p.authorId === userId);
    const academy = this.getAcademyProgress(userId);
    const myKeys = this.data.apiKeys.filter((k) => k.ownerId === userId);
    const myTasks = this.data.tasks.filter((t) => t.ownerId === userId);
    const myScores = this.data.gameScores.filter((s) => s.playerEmail === userEmail);

    const achievements: Array<{ id: string; title: string; unlocked: boolean }> = [
      { id: 'cloud-creator', title: 'Cloud Architect (Saved 1+ File)', unlocked: myFiles.length >= 1 },
      { id: 'community-voice', title: 'Community Contributor (Published 1+ Post)', unlocked: myPosts.length >= 1 },
      { id: 'academy-scholar', title: 'Academy Scholar (3+ Lessons Completed)', unlocked: academy.completedLessons.length >= 3 },
      { id: 'api-builder', title: 'API Integrator (Issued API Key)', unlocked: myKeys.length >= 1 },
      { id: 'gamer', title: 'GameZone Challenger (Recorded High Score)', unlocked: myScores.length >= 1 },
    ];

    return {
      cloudFilesCount: myFiles.length,
      cloudBytes,
      postsCount: myPosts.length,
      completedLessonsCount: academy.completedLessons.length,
      apiKeysCount: myKeys.length,
      openTasksCount: myTasks.filter((t) => t.status !== 'done').length,
      achievements,
    };
  }
}

export const ecosystemStore = new EcosystemStore();
