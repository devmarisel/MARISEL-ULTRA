/**
 * Contextual Emoji Engine
 * Automatically attaches topic-accurate emojis matching what the bot is doing or talking about.
 * Preserves structured code blocks, URLs, and box-drawn WhatsApp menu art.
 */

const LEADING_EMOJI_OR_SYMBOL_REGEX =
  /^(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}]|┏|┃|┗|╔|║|╠|╚|┌|│|└|╭|╰|◈|>|\u200e)/u;

const TOPIC_RULES: Array<{ pattern: RegExp; emoji: string }> = [
  { pattern: /\b(battery|charging|plugged|power level)\b/i, emoji: '🔋' },
  { pattern: /\b(phone|device|android|iphone|mobile|sim|paired)\b/i, emoji: '📱' },
  { pattern: /\b(music|song|track|audio|mp3|lyrics|album|playlist|singing)\b/i, emoji: '🎵' },
  { pattern: /\b(video|movie|film|mp4|cinema|stream|watch)\b/i, emoji: '🎬' },
  { pattern: /\b(anti-?bug|anti-?ban|shield|firewall|security|protect|safe|defend|cipher|encrypt)\b/i, emoji: '🛡️' },
  { pattern: /\b(error|failed|crash|denied|invalid|unavailable|blocked|warn|danger|ban)\b/i, emoji: '⚠️' },
  { pattern: /\b(success|connected|saved|enabled|activated|ready|completed|passed|done)\b/i, emoji: '✅' },
  { pattern: /\b(ai|gemini|intelligence|brain|thinking|model|analyze|summary)\b/i, emoji: '🧠' },
  { pattern: /\b(weather|temperature|rain|forecast|climate|sunny|wind)\b/i, emoji: '🌤️' },
  { pattern: /\b(crypto|bitcoin|btc|eth|solana|market|price|usd|finance|money)\b/i, emoji: '💹' },
  { pattern: /\b(speed|ping|latency|fast|uptime|turbo|boost)\b/i, emoji: '⚡' },
  { pattern: /\b(qr|scan|link|url|shorturl|website|http)\b/i, emoji: '🔗' },
  { pattern: /\b(download|downloading|fetching|vault|archive|save)\b/i, emoji: '📥' },
  { pattern: /\b(view-?once|reveal|hidden|secret|peek)\b/i, emoji: '👁️' },
  { pattern: /\b(delete|deleted|recover|recovered|anti-?delete)\b/i, emoji: '♻️' },
  { pattern: /\b(group|members|admin|everyone|participants|poll|vote)\b/i, emoji: '👥' },
  { pattern: /\b(rules|terms|policy|condition|guideline|agreement)\b/i, emoji: '📜' },
  { pattern: /\b(joke|funny|laugh|humor|meme)\b/i, emoji: '😂' },
  { pattern: /\b(fact|history|science|trivia|learn)\b/i, emoji: '💡' },
  { pattern: /\b(code|developer|github|json|regex|script|api|server)\b/i, emoji: '💻' },
  { pattern: /\b(hello|hi|welcome|greetings|morning|evening)\b/i, emoji: '👋' },
  { pattern: /\b(time|clock|schedule|reminder|timer|date)\b/i, emoji: '⏰' },
  { pattern: /\b(color|palette|design|theme|style|rainbow|prism)\b/i, emoji: '🎨' },
];

export function pickContextualEmoji(text: string): string {
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(text)) {
      return rule.emoji;
    }
  }
  return '✨';
}

export function enrichTextWithContextualEmojis(text: string): string {
  if (!text || typeof text !== 'string') return text;
  const trimmed = text.trim();
  if (!trimmed) return text;

  // Skip raw JSON payloads or pure code blocks
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    trimmed.startsWith('```')
  ) {
    return text;
  }

  let insideCodeFence = false;
  const lines = text.split('\n');
  const enriched = lines.map((line, index) => {
    const lineTrimmed = line.trim();
    if (lineTrimmed.startsWith('```')) {
      insideCodeFence = !insideCodeFence;
      return line;
    }
    if (insideCodeFence || !lineTrimmed) {
      return line;
    }

    // Do not alter structured menu frames or already-emoji-prefixed lines
    if (LEADING_EMOJI_OR_SYMBOL_REGEX.test(lineTrimmed)) {
      return line;
    }

    // Add contextual emoji to lead headline or status sentences
    if (index === 0 || /^(Usage:|Error:|Note:|Status:|Result:|Tip:)/i.test(lineTrimmed)) {
      const emoji = pickContextualEmoji(lineTrimmed);
      return `${emoji} ${line}`;
    }

    // Convert plain bullet dashes "- item" or "• item" without emojis into contextual emoji bullets
    const bulletMatch = line.match(/^(\s*[•-]\s+)(.+)$/);
    if (bulletMatch) {
      const [, prefix, content] = bulletMatch;
      if (!LEADING_EMOJI_OR_SYMBOL_REGEX.test(content.trim())) {
        const emoji = pickContextualEmoji(content);
        return `${prefix}${emoji} ${content}`;
      }
    }

    return line;
  });

  return enriched.join('\n');
}
