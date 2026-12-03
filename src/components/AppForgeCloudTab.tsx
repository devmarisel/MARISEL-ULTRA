import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Cloud,
  Code2,
  Download,
  Eye,
  FileCode2,
  FolderOpen,
  Globe,
  HardDrive,
  Laptop,
  Plus,
  RefreshCw,
  Save,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';

interface AppForgeCloudTabProps {
  apiFetch: <T>(url: string, init?: RequestInit) => Promise<T>;
}

interface CloudFileRecord {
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

const DEFAULT_PLAYGROUND_CODE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>MARISEL AppForge Preview</title>
  <script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-slate-950 text-slate-100 min-h-screen flex items-center justify-center p-6 font-sans">
  <div class="max-w-md w-full rounded-2xl bg-slate-900 border border-white/10 p-6 space-y-4">
    <p class="text-xs font-mono uppercase tracking-wider text-emerald-400">MARISEL AppForge</p>
    <h1 class="text-2xl font-bold text-white">Interactive Launchpad</h1>
    <p class="text-sm text-slate-400">Edit code in the playground, generate new apps with Gemini AI, export HTML, or save to MARISEL Cloud.</p>
    <button id="pingBtn" class="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium text-white cursor-pointer">
      Test Interactive Event
    </button>
    <p id="out" class="text-xs font-mono text-emerald-300"></p>
  </div>
  <script>
    let clicks = 0;
    document.getElementById('pingBtn').addEventListener('click', () => {
      clicks += 1;
      document.getElementById('out').textContent = 'Runtime event #' + clicks + ' fired at ' + new Date().toLocaleTimeString();
    });
  </script>
</body>
</html>`;

export function AppForgeCloudTab({ apiFetch }: AppForgeCloudTabProps) {
  const [section, setSection] = useState<'appforge' | 'playground' | 'cloud'>('appforge');

  // AppForge + Playground shared editor state
  const [forgePrompt, setForgePrompt] = useState('');
  const [forgeKind, setForgeKind] = useState<'website' | 'web application' | 'portfolio' | 'dashboard'>('website');
  const [generating, setGenerating] = useState(false);
  const [code, setCode] = useState(DEFAULT_PLAYGROUND_CODE);
  const [previewKey, setPreviewKey] = useState(1);
  const [saveFileName, setSaveFileName] = useState('appforge-project.html');

  // Cloud state
  const [files, setFiles] = useState<CloudFileRecord[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [folderFilter, setFolderFilter] = useState<'all' | CloudFileRecord['folder']>('all');
  const [selectedFile, setSelectedFile] = useState<CloudFileRecord | null>(null);
  const [editorName, setEditorName] = useState('');
  const [editorFolder, setEditorFolder] = useState<CloudFileRecord['folder']>('projects');
  const [editorContent, setEditorContent] = useState('');
  const [editorShared, setEditorShared] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const res = await apiFetch<{ files: CloudFileRecord[] }>('/api/ecosystem/cloud');
      setFiles(res.files || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cloud files.');
    } finally {
      setLoadingFiles(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleGenerateApp = async (e: FormEvent) => {
    e.preventDefault();
    if (!forgePrompt.trim() || generating) return;
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ code: string }>('/api/ecosystem/appforge/generate', {
        method: 'POST',
        body: JSON.stringify({ prompt: forgePrompt.trim(), kind: forgeKind }),
      });
      setCode(res.code);
      setPreviewKey((k) => k + 1);
      setNotice('Generated live standalone HTML5 app with Gemini. Preview updated below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AppForge generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const handleMinifyCode = () => {
    const minified = code
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\s{2,}/g, ' ')
      .replace(/>\s+</g, '><')
      .trim();
    setCode(minified);
    setNotice('Minified HTML/CSS markup.');
  };

  const handleDownloadCode = (filename: string, content: string) => {
    const blob = new Blob([content], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'marisel-app.html';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveForgeToCloud = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ file: CloudFileRecord; files: CloudFileRecord[] }>(
        '/api/ecosystem/cloud',
        {
          method: 'POST',
          body: JSON.stringify({
            name: saveFileName.trim() || 'appforge-project.html',
            folder: 'apps',
            mimeType: 'text/html',
            content: code,
            shared: false,
          }),
        }
      );
      setFiles(res.files);
      setNotice(`Saved "${res.file.name}" (v${res.file.version}) to MARISEL Cloud.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save to cloud.');
    }
  };

  const handleSaveCloudEditor = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ file: CloudFileRecord; files: CloudFileRecord[] }>(
        '/api/ecosystem/cloud',
        {
          method: 'POST',
          body: JSON.stringify({
            id: selectedFile?.id,
            name: editorName.trim(),
            folder: editorFolder,
            content: editorContent,
            shared: editorShared,
          }),
        }
      );
      setFiles(res.files);
      setSelectedFile(res.file);
      setNotice(`Saved "${res.file.name}" (v${res.file.version}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save file.');
    }
  };

  const handleUploadLocalFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 512 * 1024) {
      setError('Selected file exceeds 512 KB limit.');
      return;
    }
    try {
      const text = await file.text();
      const res = await apiFetch<{ file: CloudFileRecord; files: CloudFileRecord[] }>(
        '/api/ecosystem/cloud',
        {
          method: 'POST',
          body: JSON.stringify({
            name: file.name,
            folder: 'backups',
            mimeType: file.type || 'text/plain',
            content: text,
            shared: false,
          }),
        }
      );
      setFiles(res.files);
      setSelectedFile(res.file);
      setEditorName(res.file.name);
      setEditorFolder(res.file.folder);
      setEditorContent(res.file.content);
      setEditorShared(res.file.shared);
      setNotice(`Uploaded "${res.file.name}" to MARISEL Cloud.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteCloudFile = async (id: string) => {
    setError(null);
    try {
      const res = await apiFetch<{ files: CloudFileRecord[] }>(
        `/api/ecosystem/cloud/${encodeURIComponent(id)}`,
        { method: 'DELETE' }
      );
      setFiles(res.files);
      if (selectedFile?.id === id) {
        setSelectedFile(null);
        setEditorName('');
        setEditorContent('');
      }
      setNotice('File removed from cloud storage.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const totalBytes = files.reduce((acc, f) => acc + f.bytes, 0);
  const quotaMaxBytes = 10 * 1024 * 1024;
  const visibleFiles =
    folderFilter === 'all' ? files : files.filter((f) => f.folder === folderFilter);

  return (
    <div className="space-y-6">
      <section className="spatial-surface rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
            <Laptop className="w-3.5 h-3.5" />
            <span>MARISEL AppForge & Cloud Platform</span>
          </p>
          <h1 className="text-xl md:text-2xl font-semibold text-white tracking-tight mt-1">
            AI App Builder, Live Code Playground & Cloud Storage
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Build websites and micro-apps with Gemini, preview live HTML/CSS/JS output, export clean bundles, and manage versioned cloud project files.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          {[
            { id: 'appforge', label: 'AI AppForge', icon: Sparkles },
            { id: 'playground', label: 'Code Playground', icon: Code2 },
            { id: 'cloud', label: `Cloud Storage (${files.length})`, icon: Cloud },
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

      {(section === 'appforge' || section === 'playground') && (
        <div className="space-y-6">
          {section === 'appforge' && (
            <form
              onSubmit={handleGenerateApp}
              className="spatial-surface rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  <span>Generate Website or App with Gemini</span>
                </h2>
                <select
                  value={forgeKind}
                  onChange={(e) => setForgeKind(e.target.value as typeof forgeKind)}
                  className="h-8 bg-[#090D14] border border-white/[0.09] rounded-lg px-2.5 text-xs text-white"
                >
                  <option value="website">Marketing / Landing Website</option>
                  <option value="web application">Interactive Web App</option>
                  <option value="portfolio">Developer Portfolio</option>
                  <option value="dashboard">Analytics Dashboard</option>
                </select>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={forgePrompt}
                  onChange={(e) => setForgePrompt(e.target.value)}
                  placeholder="Describe what to build (e.g. 'Pomodoro focus timer with dark neon UI and sound toggle')..."
                  className="flex-1 h-10 bg-[#090D14] border border-white/[0.09] rounded-lg px-3.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={generating || !forgePrompt.trim()}
                  className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-medium text-white flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {generating ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{generating ? 'Building...' : 'Build with AI'}</span>
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4 text-emerald-400" />
                  <span>Source Editor (HTML / CSS / JS)</span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleMinifyCode}
                    className="h-8 px-2.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-[11px] text-slate-300 cursor-pointer"
                  >
                    Minify
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewKey((k) => k + 1)}
                    className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Run Preview
                  </button>
                </div>
              </div>

              <textarea
                rows={18}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                spellCheck={false}
                className="w-full bg-[#070B12] border border-white/[0.08] rounded-xl p-3.5 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500 leading-relaxed"
              />

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <input
                  type="text"
                  value={saveFileName}
                  onChange={(e) => setSaveFileName(e.target.value)}
                  className="h-9 flex-1 min-w-[160px] bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
                  placeholder="project.html"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveForgeToCloud()}
                  className="h-9 px-3.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Save to Cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCode(saveFileName, code)}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-xs font-medium text-emerald-300 flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export .HTML</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 spatial-surface rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-sky-400" />
                  <span>Live Sandboxed Preview</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  {new Blob([code]).size.toLocaleString()} bytes
                </span>
              </div>
              <div className="rounded-xl overflow-hidden border border-white/[0.08] bg-white h-[470px]">
                <iframe
                  key={previewKey}
                  title="AppForge Live Preview"
                  sandbox="allow-scripts allow-forms allow-modals"
                  srcDoc={code}
                  className="w-full h-full border-0"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {section === 'cloud' && (
        <div className="space-y-6">
          <div className="spatial-surface rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <HardDrive className="w-4 h-4 text-emerald-400" />
                <span>
                  Storage Usage:{' '}
                  <strong className="font-mono text-white">
                    {(totalBytes / 1024).toFixed(1)} KB
                  </strong>{' '}
                  / 10,240 KB
                </span>
              </div>
              <div className="w-full max-w-md h-2 rounded-full bg-[#090D14] overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(2, (totalBytes / quotaMaxBytes) * 100))}%`,
                  }}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="h-9 px-3.5 rounded-lg bg-[#151D2C] hover:bg-[#1C273B] border border-white/[0.08] text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-emerald-400" />
                <span>Upload File</span>
                <input type="file" onChange={handleUploadLocalFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  setEditorName('untitled.txt');
                  setEditorFolder('projects');
                  setEditorContent('');
                  setEditorShared(false);
                }}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New File</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 spatial-surface rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-emerald-400" />
                  <span>Workspace Files ({visibleFiles.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => void loadFiles()}
                  className="p-1.5 rounded-lg bg-[#151D2C] text-slate-300 hover:text-white cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`} />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['all', 'projects', 'apps', 'snippets', 'backups', 'docs'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFolderFilter(f)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border capitalize cursor-pointer ${
                      folderFilter === f
                        ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                        : 'bg-[#090D14] border-white/[0.07] text-slate-400 hover:text-white'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              {visibleFiles.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No cloud files in this folder yet. Create a file or save from AppForge.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                  {visibleFiles.map((file) => (
                    <div
                      key={file.id}
                      onClick={() => {
                        setSelectedFile(file);
                        setEditorName(file.name);
                        setEditorFolder(file.folder);
                        setEditorContent(file.content);
                        setEditorShared(file.shared);
                      }}
                      className={`p-3 rounded-xl border cursor-pointer transition ${
                        selectedFile?.id === file.id
                          ? 'bg-emerald-600/15 border-emerald-500/40'
                          : 'bg-[#090D14] border-white/[0.06] hover:border-white/[0.15]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white truncate">{file.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {file.shared && (
                            <span title="Shared workspace file" className="inline-flex">
                              <Globe className="w-3 h-3 text-sky-400" />
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-emerald-400">v{file.version}</span>
                        </div>
                      </div>
                      <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>{file.folder} · {(file.bytes / 1024).toFixed(1)} KB</span>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleDownloadCode(file.name, file.content)}
                            className="text-slate-400 hover:text-emerald-400 cursor-pointer"
                            title="Download"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCloudFile(file.id)}
                            className="text-slate-400 hover:text-rose-400 cursor-pointer"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handleSaveCloudEditor}
              className="lg:col-span-7 spatial-surface rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-white">
                  {selectedFile ? `Editing: ${selectedFile.name} (v${selectedFile.version})` : 'Cloud Code & Document Editor'}
                </h3>
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editorShared}
                    onChange={(e) => setEditorShared(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <Share2 className="w-3.5 h-3.5 text-sky-400" />
                  <span>Share with workspace</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={editorName}
                  onChange={(e) => setEditorName(e.target.value)}
                  placeholder="filename.ts / index.html"
                  className="sm:col-span-2 h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs font-mono text-white"
                />
                <select
                  value={editorFolder}
                  onChange={(e) => setEditorFolder(e.target.value as CloudFileRecord['folder'])}
                  className="h-9 bg-[#090D14] border border-white/[0.08] rounded-lg px-3 text-xs text-white"
                >
                  <option value="projects">projects</option>
                  <option value="apps">apps</option>
                  <option value="snippets">snippets</option>
                  <option value="backups">backups</option>
                  <option value="docs">docs</option>
                </select>
              </div>

              <textarea
                rows={15}
                value={editorContent}
                onChange={(e) => setEditorContent(e.target.value)}
                placeholder="Write or paste file contents to persist in MARISEL Cloud..."
                className="w-full bg-[#070B12] border border-white/[0.08] rounded-xl p-3.5 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
              />

              <div className="flex items-center justify-between gap-3">
                <span className="text-[11px] font-mono text-slate-400">
                  {selectedFile ? `Last updated ${new Date(selectedFile.updatedAt).toLocaleString()}` : 'New unsaved document'}
                </span>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Version to Cloud</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
