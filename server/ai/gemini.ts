import { GoogleGenAI, type Content } from '@google/genai';
import { getConfigStore } from '../config/store.ts';

const MAX_HISTORY_MESSAGES = 16;

class GeminiService {
  private chatHistories = new Map<string, Content[]>();
  private client: GoogleGenAI | null = null;
  private cachedKey: string | undefined;

  isConfigured(): boolean {
    const key = process.env.GEMINI_API_KEY?.trim();
    return Boolean(key && key !== 'MY_GEMINI_API_KEY');
  }

  private getClient(): GoogleGenAI {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      throw new Error(
        'GEMINI_API_KEY is not configured. Set it in Settings > Secrets or your environment variables.'
      );
    }
    if (!this.client || this.cachedKey !== apiKey) {
      this.client = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      this.cachedKey = apiKey;
    }
    return this.client;
  }

  getActiveContextCount(userId?: string): number {
    if (!userId) return this.chatHistories.size;
    const prefix = `${userId}:`;
    let count = 0;
    for (const k of this.chatHistories.keys()) {
      if (k.startsWith(prefix)) count += 1;
    }
    return count;
  }

  clearContext(chatJid: string): boolean {
    return this.chatHistories.delete(chatJid);
  }

  clearAllContexts(userId?: string): number {
    if (!userId) {
      const count = this.chatHistories.size;
      this.chatHistories.clear();
      return count;
    }
    const prefix = `${userId}:`;
    let cleared = 0;
    for (const k of Array.from(this.chatHistories.keys())) {
      if (k.startsWith(prefix)) {
        this.chatHistories.delete(k);
        cleared += 1;
      }
    }
    return cleared;
  }

  private appendTurn(chatJid: string, userText: string, modelText: string): void {
    const existing = this.chatHistories.get(chatJid) || [];
    const updated: Content[] = [
      ...existing,
      { role: 'user', parts: [{ text: userText }] },
      { role: 'model', parts: [{ text: modelText }] },
    ];
    if (updated.length > MAX_HISTORY_MESSAGES) {
      updated.splice(0, updated.length - MAX_HISTORY_MESSAGES);
    }
    this.chatHistories.set(chatJid, updated);
  }

  private classifyError(err: unknown): string {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') || message.includes('403') || message.includes('400')) {
      return 'Gemini API rejected the configured key. Verify GEMINI_API_KEY in Settings > Secrets.';
    }
    if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
      return 'Gemini API rate limit reached (429). Please wait briefly before retrying.';
    }
    if (message.includes('NOT_FOUND') || message.includes('404')) {
      return 'Configured Gemini model was not found. Switch to gemini-4-hydrogen in AI Settings.';
    }
    return message || 'Gemini AI request failed.';
  }

  async generateReply(
    chatJid: string,
    prompt: string,
    options?: {
      useContext?: boolean;
      systemInstruction?: string;
      temperature?: number;
      maxOutputTokens?: number;
      model?: string;
      userId?: string;
    }
  ): Promise<string> {
    const store = getConfigStore(options?.userId);
    const config = store.getConfig();
    if (!config.aiEnabled) {
      throw new Error('AI engine is currently disabled by the owner.');
    }

    const cleanPrompt = prompt.trim();
    if (!cleanPrompt) {
      throw new Error('Prompt cannot be empty.');
    }

    const contextKey = options?.userId ? `${options.userId}:${chatJid}` : chatJid;
    const ai = this.getClient();
    const useContext = options?.useContext ?? true;
    const history = useContext ? this.chatHistories.get(contextKey) || [] : [];

    const chosenModel = options?.model?.trim() || config.aiModel;
    const modelsToTry =
      chosenModel === 'gemini-4-hydrogen'
        ? (['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const)
        : ([chosenModel, 'gemini-4-hydrogen'] as const);

    let lastError: unknown;
    for (const modelName of modelsToTry) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const isGemini4 = modelName.startsWith('gemini-4-');
          const baseInstruction = options?.systemInstruction?.trim() || config.aiPersonality;
          const systemInstructionWithEmojis = `${baseInstruction} Always include natural, expressive emojis that match the exact topic and actions you are discussing.`;
          const chat = ai.chats.create({
            model: modelName,
            config: {
              systemInstruction: systemInstructionWithEmojis,
              ...(!isGemini4 && typeof options?.temperature === 'number'
                ? { temperature: options.temperature }
                : {}),
              ...(typeof options?.maxOutputTokens === 'number' ? { maxOutputTokens: options.maxOutputTokens } : {}),
            },
            history,
          });

          const response = await chat.sendMessage({
            message: cleanPrompt,
          });

          const replyText = (response.text || '').trim();
          if (!replyText) {
            throw new Error('Gemini returned an empty response.');
          }

          if (useContext) {
            this.appendTurn(contextKey, cleanPrompt, replyText);
          }
          return replyText;
        } catch (err) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isModelUnavailable =
            msg.includes('NOT_FOUND') ||
            msg.includes('404') ||
            msg.includes('503') ||
            msg.includes('UNAVAILABLE');
          const isTransient =
            msg.includes('503') ||
            msg.includes('500') ||
            msg.includes('ECONNRESET') ||
            msg.includes('ETIMEDOUT') ||
            msg.includes('fetch failed');
          if (isModelUnavailable && modelName !== modelsToTry[modelsToTry.length - 1]) {
            break;
          }
          if (!isTransient || attempt === 1) {
            if (modelName === modelsToTry[modelsToTry.length - 1]) {
              throw new Error(this.classifyError(err));
            }
            break;
          }
          await new Promise((resolve) =>
            setTimeout(resolve, 500 * Math.pow(2, attempt))
          );
        }
      }
    }

    throw new Error(this.classifyError(lastError));
  }
}

export const geminiService = new GeminiService();
