import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  Download,
  Heart,
  MessageSquare,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';

interface CommunityAcademyTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
  currentUserEmail?: string;
  isAdmin?: boolean;
}

interface CommunityPost {
  id: string;
  authorId: string;
  authorEmail: string;
  title: string;
  category: 'Showcase' | 'Q&A' | 'Tutorial' | 'News' | 'Discussion';
  body: string;
  likes: string[];
  comments: Array<{ id: string; authorEmail: string; body: string; createdAt: string }>;
  createdAt: string;
}

interface AcademyProgress {
  completedLessons: string[];
  quizScores: Record<string, number>;
}

interface MarketplaceItem {
  id: string;
  title: string;
  category: string;
  creator: string;
  description: string;
  version: string;
  filename: string;
  code: string;
  downloads: number;
  ratings: Array<{ userId: string; stars: number }>;
}

const ACADEMY_TRACKS = [
  {
    id: 'web-eng',
    title: 'Modern Full-Stack Web Engineering',
    level: 'Beginner -> Pro',
    lessons: [
      {
        id: 'web-1',
        title: 'Semantic HTML5 & Responsive Tailwind Grids',
        summary:
          'Use mobile-first CSS Grid and Flexbox containers with clear landmark hierarchy (<header>, <main>, <nav>) and tabular numeric formatting for dashboards.',
      },
      {
        id: 'web-2',
        title: 'REST API Design & Atomic JSON Persistence',
        summary:
          'Design idempotent endpoints with strict input validation, proper HTTP status codes (400/401/404), and atomic temp-file writes to avoid partial file corruption.',
      },
      {
        id: 'web-3',
        title: 'Progressive Web Apps & Offline Service Workers',
        summary:
          'Configure manifest.webmanifest with 192x192 & 512x512 icons plus network-first caching strategies so mobile users can install and launch reliably.',
      },
    ],
    quiz: [
      {
        q: 'Which HTTP status code properly indicates missing or invalid authentication?',
        choices: ['200 OK', '401 Unauthorized', '302 Found'],
        answer: 1,
      },
      {
        q: 'What prevents partial file corruption during synchronous disk saves?',
        choices: ['Writing to a temp file and calling renameSync', 'Using console.log before write', 'Disabling UTF-8 encoding'],
        answer: 0,
      },
    ],
  },
  {
    id: 'cyber-sec',
    title: 'Ethical Cybersecurity & AppSec Defense',
    level: 'Intermediate',
    lessons: [
      {
        id: 'sec-1',
        title: 'Preventing SQL Injection & SSRF in Node.js',
        summary:
          'Never concatenate untrusted input into SQL queries. Always use parameterized bindings ($1, ?) and block loopback/private IP ranges (127.0.0.0/8, 169.254.169.254) in server URL fetchers.',
      },
      {
        id: 'sec-2',
        title: 'HTTP Security Headers & Email DNS Auth',
        summary:
          'Harden applications using HSTS, Content-Security-Policy, X-Content-Type-Options: nosniff, and configure SPF + DMARC DNS TXT records to prevent domain spoofing.',
      },
    ],
    quiz: [
      {
        q: 'Which defense stops attackers from forcing your backend to probe cloud metadata (169.254.169.254)?',
        choices: ['SSRF private-range hostname & IP allow/block validation', 'CSS minification', 'Increasing JSON limit'],
        answer: 0,
      },
      {
        q: 'Which header stops browsers from MIME-sniffing uploaded scripts?',
        choices: ['X-Content-Type-Options: nosniff', 'X-Powered-By', 'Accept-Language'],
        answer: 0,
      },
    ],
  },
  {
    id: 'ai-bot',
    title: 'Gemini AI & WhatsApp Multi-Device Automation',
    level: 'Applied Engineering',
    lessons: [
      {
        id: 'bot-1',
        title: 'Baileys Multi-Device Sessions & Rate Guards',
        summary:
          'Persist Signal keys cleanly with useMultiFileAuthState, implement reconnect backoff on transient drops, and guard commands with per-sender cooldown buckets.',
      },
      {
        id: 'bot-2',
        title: 'Grounded Gemini System Instructions & Context Windows',
        summary:
          'Bound conversation history arrays, separate user-facing system prompts from secret API keys on the backend, and match parameters cleanly per model family.',
      },
    ],
    quiz: [
      {
        q: 'Where should GEMINI_API_KEY always remain in a web application?',
        choices: ['On the server side inside environment variables', 'Inside frontend localStorage', 'Committed to public HTML comments'],
        answer: 0,
      },
    ],
  },
];

export function CommunityAcademyTab({
  apiFetch,
  currentUserEmail = '',
  isAdmin = false,
}: CommunityAcademyTabProps) {
  const [section, setSection] = useState<'academy' | 'community' | 'marketplace'>('academy');

  // Academy state
  const [activeTrackIdx, setActiveTrackIdx] = useState(0);
  const [progress, setProgress] = useState<AcademyProgress>({ completedLessons: [], quizScores: {} });
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});

  // Community state
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [postTitle, setPostTitle] = useState('');
  const [postCat, setPostCat] = useState<CommunityPost['category']>('Showcase');
  const [postBody, setPostBody] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  // Marketplace state
  const [marketItems, setMarketItems] = useState<MarketplaceItem[]>([]);
  const [previewItem, setPreviewItem] = useState<MarketplaceItem | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [acad, comm, mkt] = await Promise.all([
        apiFetch<{ progress: AcademyProgress }>('/api/ecosystem/academy'),
        apiFetch<{ posts: CommunityPost[] }>('/api/ecosystem/community'),
        apiFetch<{ items: MarketplaceItem[] }>('/api/ecosystem/marketplace'),
      ]);
      setProgress(acad.progress);
      setPosts(comm.posts || []);
      setMarketItems(mkt.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load ecosystem data.');
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const activeTrack = ACADEMY_TRACKS[activeTrackIdx];

  const handleToggleLesson = async (lessonId: string) => {
    const currentlyDone = progress.completedLessons.includes(lessonId);
    try {
      const res = await apiFetch<{ progress: AcademyProgress }>('/api/ecosystem/academy/lesson', {
        method: 'POST',
        body: JSON.stringify({ lessonId, completed: !currentlyDone }),
      });
      setProgress(res.progress);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save progress.');
    }
  };

  const handleSubmitQuiz = async (e: FormEvent) => {
    e.preventDefault();
    const total = activeTrack.quiz.length;
    const correct = activeTrack.quiz.reduce(
      (acc, q, idx) => acc + (quizAnswers[idx] === q.answer ? 1 : 0),
      0
    );
    const pct = Math.round((correct / total) * 100);
    try {
      const res = await apiFetch<{ progress: AcademyProgress }>('/api/ecosystem/academy/quiz', {
        method: 'POST',
        body: JSON.stringify({ trackId: activeTrack.id, scorePct: pct }),
      });
      setProgress(res.progress);
      setNotice(`Quiz submitted: ${correct}/${total} (${pct}%).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save quiz score.');
    }
  };

  const handleDownloadCertificate = () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="560" viewBox="0 0 900 560">
  <rect width="900" height="560" fill="#070B12"/>
  <rect x="24" y="24" width="852" height="512" rx="16" fill="none" stroke="#10B981" stroke-width="3"/>
  <text x="450" y="105" text-anchor="middle" fill="#10B981" font-family="sans-serif" font-size="18" font-weight="bold">MARISEL-X ULTRA ACADEMY</text>
  <text x="450" y="165" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="36" font-weight="bold">CERTIFICATE OF COMPLETION</text>
  <text x="450" y="240" text-anchor="middle" fill="#94A3B8" font-family="sans-serif" font-size="18">Awarded to</text>
  <text x="450" y="290" text-anchor="middle" fill="#38BDF8" font-family="monospace" font-size="24" font-weight="bold">${currentUserEmail || 'MARISEL Builder'}</text>
  <text x="450" y="355" text-anchor="middle" fill="#E2E8F0" font-family="sans-serif" font-size="20">For completing track: ${activeTrack.title}</text>
  <text x="450" y="455" text-anchor="middle" fill="#64748B" font-family="monospace" font-size="14">Issued by MARISEL DEV · ${new Date().toISOString().slice(0, 10)}</text>
</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `marisel-certificate-${activeTrack.id}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreatePost = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ posts: CommunityPost[] }>('/api/ecosystem/community', {
        method: 'POST',
        body: JSON.stringify({ title: postTitle, category: postCat, body: postBody }),
      });
      setPosts(res.posts);
      setPostTitle('');
      setPostBody('');
      setNotice('Published post to MARISEL Community.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to publish post.');
    }
  };

  const handleLikePost = async (id: string) => {
    try {
      const res = await apiFetch<{ posts: CommunityPost[] }>(
        `/api/ecosystem/community/${encodeURIComponent(id)}/like`,
        { method: 'POST' }
      );
      setPosts(res.posts);
    } catch {
      // Ignore transient
    }
  };

  const handleAddComment = async (id: string) => {
    const body = (commentDrafts[id] || '').trim();
    if (!body) return;
    try {
      const res = await apiFetch<{ posts: CommunityPost[] }>(
        `/api/ecosystem/community/${encodeURIComponent(id)}/comment`,
        { method: 'POST', body: JSON.stringify({ body }) }
      );
      setPosts(res.posts);
      setCommentDrafts((prev) => ({ ...prev, [id]: '' }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comment failed.');
    }
  };

  const handleDeletePost = async (id: string) => {
    try {
      const res = await apiFetch<{ posts: CommunityPost[] }>(
        `/api/ecosystem/community/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      setPosts(res.posts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleDownloadMarketItem = async (item: MarketplaceItem) => {
    try {
      const res = await apiFetch<{ items: MarketplaceItem[] }>(
        `/api/ecosystem/marketplace/${encodeURIComponent(item.id)}/download`,
        { method: 'POST' }
      );
      setMarketItems(res.items);
    } catch {
      // Proceed with local download
    }
    const blob = new Blob([item.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.filename;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${item.filename}.`);
  };

  const handleRateMarketItem = async (itemId: string, stars: number) => {
    try {
      const res = await apiFetch<{ items: MarketplaceItem[] }>(
        `/api/ecosystem/marketplace/${encodeURIComponent(itemId)}/rate`,
        { method: 'POST', body: JSON.stringify({ stars }) }
      );
      setMarketItems(res.items);
    } catch {
      // Ignore
    }
  };

  // Compute real contributor leaderboard from persisted posts & likes
  const contributorMap = new Map<string, number>();
  posts.forEach((p) => {
    contributorMap.set(
      p.authorEmail,
      (contributorMap.get(p.authorEmail) || 0) + 10 + p.likes.length * 3 + p.comments.length * 2
    );
  });
  const leaderboard = Array.from(contributorMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  const trackLessonsDone = activeTrack.lessons.filter((l) =>
    progress.completedLessons.includes(l.id)
  ).length;
  const trackQuizScore = progress.quizScores[activeTrack.id] ?? 0;
  const certificateUnlocked =
    trackLessonsDone === activeTrack.lessons.length && trackQuizScore >= 50;

  return (
    <div className="space-y-6">
      <section className="spatial-surface rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5" />
            <span>MARISEL Academy, Community & Marketplace</span>
          </p>
          <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
            Learn Engineering, Collaborate & Ship Reusable Templates
          </h1>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {[
            { id: 'academy', label: 'Academy', icon: Award },
            { id: 'community', label: `Community (${posts.length})`, icon: Users },
            { id: 'marketplace', label: `Marketplace (${marketItems.length})`, icon: ShoppingBag },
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

      {section === 'academy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 space-y-3">
            {ACADEMY_TRACKS.map((track, idx) => {
              const done = track.lessons.filter((l) =>
                progress.completedLessons.includes(l.id)
              ).length;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => {
                    setActiveTrackIdx(idx);
                    setQuizAnswers({});
                  }}
                  className={`w-full text-left p-4 rounded-xl border transition cursor-pointer ${
                    idx === activeTrackIdx
                      ? 'bg-emerald-600/15 border-emerald-500/45 text-white'
                      : 'bg-[#0B111C] border-white/[0.08] text-slate-300 hover:border-white/[0.16]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
                    <span>{track.level}</span>
                    <span>
                      {done}/{track.lessons.length} lessons
                    </span>
                  </div>
                  <p className="text-sm font-semibold mt-1">{track.title}</p>
                  {typeof progress.quizScores[track.id] === 'number' && (
                    <p className="text-[11px] font-mono text-sky-400 mt-1">
                      Best Quiz Score: {progress.quizScores[track.id]}%
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 spatial-surface rounded-2xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.07]">
              <div>
                <h2 className="text-lg font-semibold text-white">{activeTrack.title}</h2>
                <p className="text-xs text-slate-400 font-mono mt-0.5">
                  Progress: {trackLessonsDone}/{activeTrack.lessons.length} completed · Best Quiz {trackQuizScore}%
                </p>
              </div>
              {certificateUnlocked && (
                <button
                  type="button"
                  onClick={handleDownloadCertificate}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Award className="w-4 h-4" />
                  <span>Download SVG Certificate</span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              {activeTrack.lessons.map((lesson) => {
                const done = progress.completedLessons.includes(lesson.id);
                return (
                  <div
                    key={lesson.id}
                    className="p-4 rounded-xl bg-[#090D14] border border-white/[0.07] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold text-white">{lesson.title}</h3>
                      <button
                        type="button"
                        onClick={() => void handleToggleLesson(lesson.id)}
                        className={`px-3 py-1 rounded-lg text-xs font-medium border flex items-center gap-1.5 shrink-0 cursor-pointer ${
                          done
                            ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                            : 'bg-[#151D2C] border-white/[0.08] text-slate-300 hover:text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{done ? 'Completed' : 'Mark Complete'}</span>
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{lesson.summary}</p>
                  </div>
                );
              })}
            </div>

            <form onSubmit={handleSubmitQuiz} className="pt-4 border-t border-white/[0.07] space-y-4">
              <h3 className="text-sm font-semibold text-white">Track Certification Quiz</h3>
              {activeTrack.quiz.map((q, qIdx) => (
                <div key={q.q} className="space-y-2 text-xs">
                  <p className="font-medium text-slate-200">
                    {qIdx + 1}. {q.q}
                  </p>
                  <div className="space-y-1.5">
                    {q.choices.map((choice, cIdx) => (
                      <label
                        key={choice}
                        className="flex items-center gap-2 p-2.5 rounded-lg bg-[#090D14] border border-white/[0.06] cursor-pointer hover:border-white/[0.15]"
                      >
                        <input
                          type="radio"
                          name={`q-${activeTrack.id}-${qIdx}`}
                          checked={quizAnswers[qIdx] === cIdx}
                          onChange={() => setQuizAnswers((prev) => ({ ...prev, [qIdx]: cIdx }))}
                          className="accent-emerald-500"
                        />
                        <span className="text-slate-300">{choice}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white cursor-pointer"
              >
                Grade & Save Quiz Score
              </button>
            </form>
          </div>
        </div>
      )}

      {section === 'community' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-4">
            <form onSubmit={handleCreatePost} className="spatial-surface rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Publish to MARISEL Community</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={postTitle}
                  onChange={(e) => setPostTitle(e.target.value)}
                  placeholder="Post headline..."
                  className="sm:col-span-2 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                />
                <select
                  value={postCat}
                  onChange={(e) => setPostCat(e.target.value as CommunityPost['category'])}
                  className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                >
                  <option value="Showcase">Showcase</option>
                  <option value="Q&A">Q&A</option>
                  <option value="Tutorial">Tutorial</option>
                  <option value="News">News</option>
                  <option value="Discussion">Discussion</option>
                </select>
              </div>
              <textarea
                rows={3}
                required
                value={postBody}
                onChange={(e) => setPostBody(e.target.value)}
                placeholder="Share code, ask a technical question, or showcase a project..."
                className="w-full bg-[#090D14] border border-white/[0.08] rounded-xl p-3 text-xs text-white"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publish Post</span>
              </button>
            </form>

            <div className="space-y-4">
              {posts.map((post) => {
                const liked = post.likes.includes(currentUserEmail);
                const canDelete = isAdmin || post.authorEmail === currentUserEmail;
                return (
                  <article key={post.id} className="spatial-surface rounded-2xl p-5 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-mono text-emerald-400">
                          <span>{post.category}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-400">{post.authorEmail}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-500">
                            {new Date(post.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-white mt-1">{post.title}</h3>
                      </div>
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => void handleDeletePost(post.id)}
                          className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                          title="Delete post"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {post.body}
                    </p>

                    <div className="flex items-center gap-3 pt-2 border-t border-white/[0.06] text-xs">
                      <button
                        type="button"
                        onClick={() => void handleLikePost(post.id)}
                        className={`px-2.5 py-1 rounded-lg border flex items-center gap-1.5 cursor-pointer ${
                          liked
                            ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                            : 'bg-[#090D14] border-white/[0.07] text-slate-400 hover:text-white'
                        }`}
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span className="font-mono">{post.likes.length}</span>
                      </button>
                      <span className="text-slate-400 flex items-center gap-1.5 font-mono">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>{post.comments.length} replies</span>
                      </span>
                    </div>

                    {post.comments.length > 0 && (
                      <div className="space-y-2 pl-3 border-l border-white/[0.08]">
                        {post.comments.map((c) => (
                          <div key={c.id} className="text-xs">
                            <span className="font-mono text-emerald-400">{c.authorEmail}</span>
                            <span className="text-slate-500 mx-1.5">·</span>
                            <span className="text-slate-300">{c.body}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={commentDrafts[post.id] || ''}
                        onChange={(e) =>
                          setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                        }
                        placeholder="Write a reply..."
                        className="flex-1 h-8 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleAddComment(post.id)}
                        className="h-8 px-3 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] text-xs text-white cursor-pointer"
                      >
                        Reply
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          <aside className="lg:col-span-4 spatial-surface rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Community Leaderboard</span>
            </h3>
            <div className="space-y-2">
              {leaderboard.map(([email, pts], idx) => (
                <div
                  key={email}
                  className="p-3 rounded-xl bg-[#090D14] border border-white/[0.06] flex items-center justify-between text-xs"
                >
                  <span className="truncate text-slate-200 font-mono">
                    #{idx + 1} {email}
                  </span>
                  <span className="text-emerald-400 font-mono shrink-0">{pts} pts</span>
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {section === 'marketplace' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {marketItems.map((item) => {
              const avgStars =
                item.ratings.length > 0
                  ? (
                      item.ratings.reduce((a, r) => a + r.stars, 0) / item.ratings.length
                    ).toFixed(1)
                  : '5.0';
              return (
                <div key={item.id} className="spatial-surface rounded-2xl p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-emerald-400">{item.category}</span>
                      <span className="text-slate-400">
                        v{item.version} · {item.downloads} downloads · {avgStars} ★
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-white">{item.title}</h3>
                    <p className="text-xs text-slate-400">{item.description}</p>
                    <p className="text-[11px] font-mono text-slate-500">Creator: {item.creator}</p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => void handleRateMarketItem(item.id, star)}
                          className="text-amber-400/75 hover:text-amber-300 cursor-pointer"
                          title={`Rate ${star} stars`}
                        >
                          <Star className="w-3.5 h-3.5" />
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="h-8 px-3 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] text-xs text-slate-200 cursor-pointer"
                      >
                        Inspect Code
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadMarketItem(item)}
                        className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {previewItem && (
            <div className="spatial-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white font-mono">
                  {previewItem.filename}
                </h3>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Close Preview
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-[#070B12] border border-white/[0.08] text-xs font-mono text-emerald-300 max-h-80 overflow-auto whitespace-pre-wrap">
                {previewItem.code}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
