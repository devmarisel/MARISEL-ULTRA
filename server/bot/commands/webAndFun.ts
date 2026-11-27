import crypto from 'crypto';
import { commandRegistry, type CommandContext } from '../commandRegistry.ts';

async function fetchJson<T>(url: string, timeoutMs = 9000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'MARISEL-X-ULTRA/2.0',
        Accept: 'application/json',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from upstream API`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchFxRate(from: string, to: string): Promise<number | null> {
  try {
    const data = await fetchJson<{ rates?: Record<string, number> }>(
      `https://open.er-api.com/v6/latest/${from}`,
      7000
    );
    if (typeof data.rates?.[to] === 'number') return data.rates[to];
  } catch {
    // Fallback below
  }
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  const fallback = await fetchJson<Record<string, Record<string, number>>>(
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${f}.json`,
    7000
  );
  const val = fallback[f]?.[t];
  return typeof val === 'number' ? val : null;
}

function mapChars(text: string, normal: string, styled: string[]): string {
  const map = new Map<string, string>();
  for (let i = 0; i < normal.length; i += 1) {
    if (styled[i]) map.set(normal[i], styled[i]);
  }
  return Array.from(text).map((c) => map.get(c) || c).join('');
}

const ASCII_ALPHA_NUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function makeRange(startCode: number, count: number): string[] {
  return Array.from({ length: count }, (_, i) => String.fromCodePoint(startCode + i));
}

const BOLD_CHARS = [...makeRange(0x1d400, 26), ...makeRange(0x1d41a, 26), ...makeRange(0x1d7ce, 10)];
const ITALIC_CHARS = [...makeRange(0x1d434, 26), ...makeRange(0x1d44e, 26), ...'0123456789'.split('')];
const BOLD_ITALIC_CHARS = [...makeRange(0x1d468, 26), ...makeRange(0x1d482, 26), ...'0123456789'.split('')];
const MONO_CHARS = [...makeRange(0x1d670, 26), ...makeRange(0x1d68a, 26), ...makeRange(0x1d7f6, 10)];
const DOUBLE_CHARS = [
  '𝔸','𝔹','ℂ','𝔻','𝔼','𝔽','𝔾','ℍ','𝕀','𝕁','𝕂','𝕃','𝕄','ℕ','𝕆','ℙ','ℚ','ℝ','𝕊','𝕋','𝕌','𝕍','𝕎','𝕏','𝕐','ℤ',
  ...makeRange(0x1d552, 26),
  ...makeRange(0x1d7d8, 10),
];
const FRAKTUR_CHARS = [
  '𝔄','𝔅','ℭ','𝔇','𝔈','𝔉','𝔊','ℌ','ℑ','𝔍','𝔎','𝔏','𝔐','𝔑','𝔒','𝔓','𝔔','ℜ','𝔖','𝔗','𝔘','𝔙','𝔚','𝔛','𝔜','ℨ',
  ...makeRange(0x1d51e, 26),
  ...'0123456789'.split(''),
];
const SCRIPT_CHARS = [
  '𝓐','𝓑','𝓒','𝓓','𝓔','𝓕','𝓖','𝓗','𝓘','𝓙','𝓚','𝓛','𝓜','𝓝','𝓞','𝓟','𝓠','𝓡','𝓢','𝓣','𝓤','𝓥','𝓦','𝓧','𝓨','𝓩',
  ...makeRange(0x1d4ea, 26),
  ...'0123456789'.split(''),
];
const BUBBLE_CHARS = [...makeRange(0x24b6, 26), ...makeRange(0x24d0, 26), '⓪', ...makeRange(0x2460, 9)];
const SQUARE_CHARS = [...makeRange(0x1f130, 26), ...makeRange(0x1f130, 26), ...'0123456789'.split('')];

const SMALL_CAPS_MAP: Record<string, string> = {
  a:'ᴀ',b:'ʙ',c:'ᴄ',d:'ᴅ',e:'ᴇ',f:'ғ',g:'ɢ',h:'ʜ',i:'ɪ',j:'ᴊ',k:'ᴋ',l:'ʟ',m:'ᴍ',
  n:'ɴ',o:'ᴏ',p:'ᴘ',q:'ǫ',r:'ʀ',s:'s',t:'ᴛ',u:'ᴜ',v:'ᴠ',w:'ᴡ',x:'x',y:'ʏ',z:'ᴢ',
};

const UPSIDE_MAP: Record<string, string> = {
  a:'ɐ',b:'q',c:'ɔ',d:'p',e:'ǝ',f:'ɟ',g:'ƃ',h:'ɥ',i:'ᴉ',j:'ɾ',k:'ʞ',l:'l',m:'ɯ',
  n:'u',o:'o',p:'d',q:'b',r:'ɹ',s:'s',t:'ʇ',u:'n',v:'ʌ',w:'ʍ',x:'x',y:'ʎ',z:'z',
  A:'∀',B:'q',C:'Ɔ',D:'p',E:'Ǝ',F:'Ⅎ',G:'פ',H:'H',I:'I',J:'ſ',K:'ʞ',L:'˥',M:'W',
  N:'N',O:'O',P:'Ԁ',Q:'Q',R:'ɹ',S:'S',T:'┴',U:'∩',V:'Λ',W:'M',X:'X',Y:'⅄',Z:'Z',
  '1':'Ɩ','2':'ᄅ','3':'Ɛ','4':'ㄣ','5':'ϛ','6':'9','7':'ㄥ','8':'8','9':'6','0':'0','?':'¿','!':'¡',
};

const PERIODIC_ELEMENTS: Array<[number, string, string, number, string]> = [
  [1,'H','Hydrogen',1.008,'Nonmetal'],[2,'He','Helium',4.0026,'Noble Gas'],
  [3,'Li','Lithium',6.94,'Alkali Metal'],[4,'Be','Beryllium',9.0122,'Alkaline Earth'],
  [5,'B','Boron',10.81,'Metalloid'],[6,'C','Carbon',12.011,'Nonmetal'],
  [7,'N','Nitrogen',14.007,'Nonmetal'],[8,'O','Oxygen',15.999,'Nonmetal'],
  [9,'F','Fluorine',18.998,'Halogen'],[10,'Ne','Neon',20.18,'Noble Gas'],
  [11,'Na','Sodium',22.99,'Alkali Metal'],[12,'Mg','Magnesium',24.305,'Alkaline Earth'],
  [13,'Al','Aluminum',26.982,'Post-Transition'],[14,'Si','Silicon',28.085,'Metalloid'],
  [15,'P','Phosphorus',30.974,'Nonmetal'],[16,'S','Sulfur',32.06,'Nonmetal'],
  [17,'Cl','Chlorine',35.45,'Halogen'],[18,'Ar','Argon',39.948,'Noble Gas'],
  [19,'K','Potassium',39.098,'Alkali Metal'],[20,'Ca','Calcium',40.078,'Alkaline Earth'],
  [21,'Sc','Scandium',44.956,'Transition Metal'],[22,'Ti','Titanium',47.867,'Transition Metal'],
  [23,'V','Vanadium',50.942,'Transition Metal'],[24,'Cr','Chromium',51.996,'Transition Metal'],
  [25,'Mn','Manganese',54.938,'Transition Metal'],[26,'Fe','Iron',55.845,'Transition Metal'],
  [27,'Co','Cobalt',58.933,'Transition Metal'],[28,'Ni','Nickel',58.693,'Transition Metal'],
  [29,'Cu','Copper',63.546,'Transition Metal'],[30,'Zn','Zinc',65.38,'Transition Metal'],
  [31,'Ga','Gallium',69.723,'Post-Transition'],[32,'Ge','Germanium',72.63,'Metalloid'],
  [33,'As','Arsenic',74.922,'Metalloid'],[34,'Se','Selenium',78.971,'Nonmetal'],
  [35,'Br','Bromine',79.904,'Halogen'],[36,'Kr','Krypton',83.798,'Noble Gas'],
  [37,'Rb','Rubidium',85.468,'Alkali Metal'],[38,'Sr','Strontium',87.62,'Alkaline Earth'],
  [39,'Y','Yttrium',88.906,'Transition Metal'],[40,'Zr','Zirconium',91.224,'Transition Metal'],
  [41,'Nb','Niobium',92.906,'Transition Metal'],[42,'Mo','Molybdenum',95.95,'Transition Metal'],
  [43,'Tc','Technetium',98,'Transition Metal'],[44,'Ru','Ruthenium',101.07,'Transition Metal'],
  [45,'Rh','Rhodium',102.91,'Transition Metal'],[46,'Pd','Palladium',106.42,'Transition Metal'],
  [47,'Ag','Silver',107.87,'Transition Metal'],[48,'Cd','Cadmium',112.41,'Transition Metal'],
  [49,'In','Indium',114.82,'Post-Transition'],[50,'Sn','Tin',118.71,'Post-Transition'],
  [51,'Sb','Antimony',121.76,'Metalloid'],[52,'Te','Tellurium',127.6,'Metalloid'],
  [53,'I','Iodine',126.9,'Halogen'],[54,'Xe','Xenon',131.29,'Noble Gas'],
  [55,'Cs','Cesium',132.91,'Alkali Metal'],[56,'Ba','Barium',137.33,'Alkaline Earth'],
  [57,'La','Lanthanum',138.91,'Lanthanide'],[58,'Ce','Cerium',140.12,'Lanthanide'],
  [59,'Pr','Praseodymium',140.91,'Lanthanide'],[60,'Nd','Neodymium',144.24,'Lanthanide'],
  [61,'Pm','Promethium',145,'Lanthanide'],[62,'Sm','Samarium',150.36,'Lanthanide'],
  [63,'Eu','Europium',151.96,'Lanthanide'],[64,'Gd','Gadolinium',157.25,'Lanthanide'],
  [65,'Tb','Terbium',158.93,'Lanthanide'],[66,'Dy','Dysprosium',162.5,'Lanthanide'],
  [67,'Ho','Holmium',164.93,'Lanthanide'],[68,'Er','Erbium',167.26,'Lanthanide'],
  [69,'Tm','Thulium',168.93,'Lanthanide'],[70,'Yb','Ytterbium',173.05,'Lanthanide'],
  [71,'Lu','Lutetium',174.97,'Lanthanide'],[72,'Hf','Hafnium',178.49,'Transition Metal'],
  [73,'Ta','Tantalum',180.95,'Transition Metal'],[74,'W','Tungsten',183.84,'Transition Metal'],
  [75,'Re','Rhenium',186.21,'Transition Metal'],[76,'Os','Osmium',190.23,'Transition Metal'],
  [77,'Ir','Iridium',192.22,'Transition Metal'],[78,'Pt','Platinum',195.08,'Transition Metal'],
  [79,'Au','Gold',196.97,'Transition Metal'],[80,'Hg','Mercury',200.59,'Transition Metal'],
  [81,'Tl','Thallium',204.38,'Post-Transition'],[82,'Pb','Lead',207.2,'Post-Transition'],
  [83,'Bi','Bismuth',208.98,'Post-Transition'],[84,'Po','Polonium',209,'Post-Transition'],
  [85,'At','Astatine',210,'Halogen'],[86,'Rn','Radon',222,'Noble Gas'],
  [87,'Fr','Francium',223,'Alkali Metal'],[88,'Ra','Radium',226,'Alkaline Earth'],
  [89,'Ac','Actinium',227,'Actinide'],[90,'Th','Thorium',232.04,'Actinide'],
  [91,'Pa','Protactinium',231.04,'Actinide'],[92,'U','Uranium',238.03,'Actinide'],
  [93,'Np','Neptunium',237,'Actinide'],[94,'Pu','Plutonium',244,'Actinide'],
  [95,'Am','Americium',243,'Actinide'],[96,'Cm','Curium',247,'Actinide'],
  [97,'Bk','Berkelium',247,'Actinide'],[98,'Cf','Californium',251,'Actinide'],
  [99,'Es','Einsteinium',252,'Actinide'],[100,'Fm','Fermium',257,'Actinide'],
  [101,'Md','Mendelevium',258,'Actinide'],[102,'No','Nobelium',259,'Actinide'],
  [103,'Lr','Lawrencium',266,'Actinide'],[104,'Rf','Rutherfordium',267,'Transition Metal'],
  [105,'Db','Dubnium',268,'Transition Metal'],[106,'Sg','Seaborgium',269,'Transition Metal'],
  [107,'Bh','Bohrium',270,'Transition Metal'],[108,'Hs','Hassium',277,'Transition Metal'],
  [109,'Mt','Meitnerium',278,'Transition Metal'],[110,'Ds','Darmstadtium',281,'Transition Metal'],
  [111,'Rg','Roentgenium',282,'Transition Metal'],[112,'Cn','Copernicium',285,'Transition Metal'],
  [113,'Nh','Nihonium',286,'Post-Transition'],[114,'Fl','Flerovium',289,'Post-Transition'],
  [115,'Mc','Moscovium',290,'Post-Transition'],[116,'Lv','Livermorium',293,'Post-Transition'],
  [117,'Ts','Tennessine',294,'Halogen'],[118,'Og','Oganesson',294,'Noble Gas'],
];

const HTTP_CODES: Record<number, string> = {
  100:'Continue',101:'Switching Protocols',200:'OK',201:'Created',202:'Accepted',204:'No Content',
  301:'Moved Permanently',302:'Found',304:'Not Modified',307:'Temporary Redirect',308:'Permanent Redirect',
  400:'Bad Request',401:'Unauthorized',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',
  408:'Request Timeout',409:'Conflict',410:'Gone',413:'Payload Too Large',415:'Unsupported Media Type',
  418:"I'm a teapot",422:'Unprocessable Entity',429:'Too Many Requests',500:'Internal Server Error',
  501:'Not Implemented',502:'Bad Gateway',503:'Service Unavailable',504:'Gateway Timeout',
};

const COMMON_PORTS: Record<number, string> = {
  20:'FTP Data',21:'FTP Control',22:'SSH',23:'Telnet',25:'SMTP',53:'DNS',67:'DHCP Server',
  80:'HTTP',110:'POP3',123:'NTP',143:'IMAP',161:'SNMP',389:'LDAP',443:'HTTPS',465:'SMTPS',
  587:'SMTP Submission',636:'LDAPS',993:'IMAPS',995:'POP3S',1433:'MSSQL',1521:'Oracle DB',
  3000:'Node/Dev HTTP',3306:'MySQL',3389:'RDP',5432:'PostgreSQL',5672:'RabbitMQ',6379:'Redis',
  8080:'HTTP Alt',8443:'HTTPS Alt',9090:'Prometheus',27017:'MongoDB',
};

const MIME_MAP: Record<string, string> = {
  html:'text/html',css:'text/css',js:'application/javascript',ts:'application/typescript',
  json:'application/json',xml:'application/xml',csv:'text/csv',txt:'text/plain',
  md:'text/markdown',pdf:'application/pdf',zip:'application/zip',gz:'application/gzip',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',
  svg:'image/svg+xml',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',mp4:'video/mp4',
  webm:'video/webm',woff2:'font/woff2',wasm:'application/wasm',
};

const COUNTRY_DIALING: Array<[string, string, string]> = [
  ['GH', 'Ghana', '+233'], ['NG', 'Nigeria', '+234'], ['KE', 'Kenya', '+254'],
  ['ZA', 'South Africa', '+27'], ['EG', 'Egypt', '+20'], ['US', 'United States', '+1'],
  ['CA', 'Canada', '+1'], ['GB', 'United Kingdom', '+44'], ['DE', 'Germany', '+49'],
  ['FR', 'France', '+33'], ['IN', 'India', '+91'], ['CN', 'China', '+86'],
  ['JP', 'Japan', '+81'], ['KR', 'South Korea', '+82'], ['BR', 'Brazil', '+55'],
  ['AE', 'United Arab Emirates', '+971'], ['SA', 'Saudi Arabia', '+966'], ['AU', 'Australia', '+61'],
];

const AIRPORTS: Record<string, string> = {
  ACC:'Kotoka International Airport (Accra, Ghana)',LOS:'Murtala Muhammed Airport (Lagos, Nigeria)',
  NBO:'Jomo Kenyatta Airport (Nairobi, Kenya)',JNB:'O. R. Tambo Airport (Johannesburg, South Africa)',
  LHR:'London Heathrow (UK)',JFK:'John F. Kennedy (New York, USA)',LAX:'Los Angeles International (USA)',
  DXB:'Dubai International (UAE)',CDG:'Charles de Gaulle (Paris, France)',FRA:'Frankfurt Airport (Germany)',
  SIN:'Singapore Changi (Singapore)',HND:'Tokyo Haneda (Japan)',SYD:'Sydney Kingsford Smith (Australia)',
};

const CHEAT_SHEETS: Record<string, [string, string]> = {
  githelp: ['Essential Git Commands', '`git init` · `git clone <url>` · `git status` · `git add -A` · `git commit -m "msg"` · `git pull --rebase` · `git push -u origin main` · `git switch -c feat/x` · `git log --oneline -n 10`'],
  dockerhelp: ['Essential Docker Commands', '`docker build -t app .` · `docker run -d -p 3000:3000 app` · `docker ps` · `docker logs -f <id>` · `docker exec -it <id> sh` · `docker compose up -d --build`'],
  sqlhelp: ['SQL Quick Reference', '`SELECT col FROM tbl WHERE cond ORDER BY col DESC LIMIT 10;` · `INSERT INTO tbl (a) VALUES ($1);` · `UPDATE tbl SET a=$1 WHERE id=$2;` · `DELETE FROM tbl WHERE id=$1;`'],
  linuxhelp: ['Linux Shell Essentials', '`ls -la` · `grep -rn "pat" .` · `find . -name "*.ts"` · `chmod 755 file` · `ps aux | grep node` · `ss -tulpn` · `df -h` · `free -h` · `tail -f app.log`'],
  vimhelp: ['Vim Essentials', '`i` Insert · `Esc` Normal · `:w` Save · `:q!` Quit no save · `:wq` Save & quit · `/text` Search · `dd` Delete line · `yy` Copy line · `p` Paste · `u` Undo'],
  regexhelp: ['Regex Cheatsheet', '`\\d` digit · `\\w` word char · `\\s` whitespace · `^` start · `$` end · `+` 1+ · `*` 0+ · `?` optional · `{m,n}` range · `(?:...)` non-capturing group'],
  markdownhelp: ['Markdown Syntax', '`# H1` · `**bold**` · `*italic*` · `` `code` `` · `[link](url)` · `> quote` · `- item` · `1. item` · `---` divider'],
  asciitable: ['ASCII Control & Ranges', '0-31 Control · 32 Space · 48-57 `0-9` · 65-90 `A-Z` · 97-122 `a-z` · 127 DEL'],
  mitlicense: ['MIT License Summary', 'Permissive open-source license: commercial use, modification, distribution, and private use allowed with copyright & license notice preserved.'],
  gitignoregen: ['Node/TS .gitignore Template', '`node_modules/`\n`dist/`\n`.env`\n`*.log`\n`coverage/`\n`.DS_Store`'],
  envgen: ['Starter .env Template', '`PORT=3000`\n`NODE_ENV=production`\n`GEMINI_API_KEY=`\n`DASHBOARD_PASSCODE=`\n`SESSION_SECRET=`'],
};

const EIGHT_BALL = [
  'It is certain.', 'Without a doubt.', 'Yes, definitely.', 'Most likely.',
  'Outlook good.', 'Reply hazy, try again.', 'Ask again later.',
  'Cannot predict now.', 'Don’t count on it.', 'My sources say no.',
  'Outlook not so good.', 'Very doubtful.',
];

const TRUTHS = [
  'What is the biggest risk you took that actually paid off?',
  'What skill do you wish you had started learning five years earlier?',
  'What is a habit you are genuinely proud of building?',
  'Who is someone you silently look up to and why?',
  'What is one thing on your bucket list for the next 12 months?',
];

const DARES = [
  'Send a voice note saying "MARISEL-X ULTRA online" in a dramatic trailer voice.',
  'Text someone you have not spoken to in 3 months and check in on them.',
  'Share the last screenshot in your gallery (if safe!).',
  'Write your next 3 messages using only uppercase or lowercase.',
  'Give a genuine compliment to the person above you in this chat.',
];

const RIDDLES: Array<[string, string]> = [
  ['I speak without a mouth and hear without ears. I have no body, but I come alive with wind. What am I?', 'An echo'],
  ['The more of me there is, the less you see. What am I?', 'Darkness'],
  ['I have keys that open no locks, space but no room, and you can enter but never go outside. What am I?', 'A keyboard'],
  ['What has cities, but no houses; forests, but no trees; and water, but no fish?', 'A map'],
  ['What can travel around the world while staying in a single corner?', 'A stamp'],
];

const WYRS = [
  'Would you rather always have 100% battery on your phone OR unlimited 10Gbps Wi-Fi everywhere?',
  'Would you rather master any programming language instantly OR speak every human language fluently?',
  'Would you rather work 4 days a week for 10 hours OR 5 days a week for 6 hours?',
  'Would you rather be able to pause time for 10 minutes a day OR rewind 5 minutes once a day?',
];

const ZODIAC_SIGNS: Array<[string, string, string]> = [
  ['aries', 'Aries (Mar 21 - Apr 19)', 'Bold action pays off today—tackle the task you have been postponing and keep communication direct.'],
  ['taurus', 'Taurus (Apr 20 - May 20)', 'Steady consistency beats rushed decisions. Focus on financial clarity and tangible progress.'],
  ['gemini', 'Gemini (May 21 - Jun 20)', 'Curiosity opens a useful conversation today; listen closely to an unexpected idea.'],
  ['cancer', 'Cancer (Jun 21 - Jul 22)', 'Protect your focus and recharge around trusted people before taking on new commitments.'],
  ['leo', 'Leo (Jul 23 - Aug 22)', 'Lead by example—your clarity and energy set the tone for anyone collaborating with you.'],
  ['virgo', 'Virgo (Aug 23 - Sep 22)', 'Small process refinements save hours later. Clean up one nagging bottleneck today.'],
  ['libra', 'Libra (Sep 23 - Oct 22)', 'Balance ambition with diplomacy; an honest compromise unlocks forward momentum.'],
  ['scorpio', 'Scorpio (Oct 23 - Nov 21)', 'Deep focus is your edge today. Verify the details privately before sharing big plans.'],
  ['sagittarius', 'Sagittarius (Nov 22 - Dec 21)', 'Explore a fresh perspective or learning track—broadening your scope brings clarity.'],
  ['capricorn', 'Capricorn (Dec 22 - Jan 19)', 'Long-term discipline compounds. Stick to the fundamentals and measure real milestones.'],
  ['aquarius', 'Aquarius (Jan 20 - Feb 18)', 'Original thinking stands out—prototype the unconventional solution instead of overthinking it.'],
  ['pisces', 'Pisces (Feb 19 - Mar 20)', 'Trust your creative intuition while anchoring ideas in a concrete checklist.'],
];

const CONSTANTS: Array<[string, string, string]> = [
  ['const_pi', 'Pi (π)', '3.141592653589793'],
  ['const_e', 'Euler Number (e)', '2.718281828459045'],
  ['const_phi', 'Golden Ratio (φ)', '1.618033988749895'],
  ['const_c', 'Speed of Light (c)', '299,792,458 m/s'],
  ['const_g', 'Standard Gravity (g)', '9.80665 m/s²'],
  ['const_avogadro', 'Avogadro Constant (Nₐ)', '6.02214076 × 10²³ mol⁻¹'],
  ['const_planck', 'Planck Constant (h)', '6.62607015 × 10⁻³⁴ J·s'],
  ['const_boltzmann', 'Boltzmann Constant (k)', '1.380649 × 10⁻²³ J/K'],
];

const FX_PAIRS: Array<[string, string, string]> = [
  ['usd2eur', 'USD', 'EUR'], ['eur2usd', 'EUR', 'USD'],
  ['usd2gbp', 'USD', 'GBP'], ['gbp2usd', 'GBP', 'USD'],
  ['usd2ghs', 'USD', 'GHS'], ['ghs2usd', 'GHS', 'USD'],
  ['usd2ngn', 'USD', 'NGN'], ['ngn2usd', 'NGN', 'USD'],
  ['usd2kes', 'USD', 'KES'], ['usd2zar', 'USD', 'ZAR'],
  ['usd2inr', 'USD', 'INR'], ['usd2jpy', 'USD', 'JPY'],
  ['usd2cad', 'USD', 'CAD'], ['usd2aud', 'USD', 'AUD'],
  ['eur2gbp', 'EUR', 'GBP'], ['gbp2ghs', 'GBP', 'GHS'],
];

export function registerWebAndFunCommands(): void {
  const reg = (
    name: string,
    description: string,
    usage: string,
    fn: (ctx: CommandContext) => Promise<void> | void,
    cooldownSec = 2
  ) => {
    commandRegistry.register({
      name,
      category: 'Web & Fun',
      description,
      usage,
      ownerOnly: false,
      cooldownSec,
      execute: async (ctx) => {
        await fn(ctx);
      },
    });
  };

  // Live Web & API Lookups
  reg('weather', 'Get live weather forecast for any city', 'weather <city>', async (ctx) => {
    const city = ctx.rawArgs.trim();
    if (!city) return void (await ctx.reply(`Usage: \`${ctx.prefix}weather Accra\``));
    const geo = await fetchJson<{ results?: Array<{ name: string; country: string; latitude: number; longitude: number }> }>(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
    );
    const place = geo.results?.[0];
    if (!place) return void (await ctx.reply(`Location "${city}" not found.`));
    const wx = await fetchJson<{
      current?: { temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number; apparent_temperature: number };
    }>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,wind_speed_10m`
    );
    const cur = wx.current;
    if (!cur) return void (await ctx.reply('Weather telemetry unavailable.'));
    await ctx.reply(
      [
        `*Weather — ${place.name}, ${place.country}*`,
        `• Temperature: *${cur.temperature_2m}°C* (Feels like ${cur.apparent_temperature}°C)`,
        `• Humidity: ${cur.relative_humidity_2m}%`,
        `• Wind Speed: ${cur.wind_speed_10m} km/h`,
      ].join('\n')
    );
  }, 3);

  reg('define', 'Look up English dictionary definition & phonetics', 'define <word>', async (ctx) => {
    const word = ctx.args[0]?.trim();
    if (!word) return void (await ctx.reply(`Usage: \`${ctx.prefix}define ephemeral\``));
    const data = await fetchJson<Array<{ word: string; phonetic?: string; meanings: Array<{ partOfSpeech: string; definitions: Array<{ definition: string }> }> }>>(
      `https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`
    );
    const entry = data[0];
    const meaning = entry?.meanings?.[0];
    await ctx.reply(
      `*${entry.word}* ${entry.phonetic || ''}\n• _${meaning?.partOfSpeech || ''}_: ${meaning?.definitions?.[0]?.definition || 'No definition.'}`
    );
  });

  reg('wiki', 'Fetch live Wikipedia summary for any topic', 'wiki <topic>', async (ctx) => {
    const topic = ctx.rawArgs.trim();
    if (!topic) return void (await ctx.reply(`Usage: \`${ctx.prefix}wiki Ada Lovelace\``));
    const data = await fetchJson<{ title: string; extract: string; content_urls?: { desktop?: { page?: string } } }>(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(topic.replace(/\s+/g, '_'))}`
    );
    await ctx.reply(
      `*${data.title}*\n\n${data.extract}\n\n${data.content_urls?.desktop?.page || ''}`
    );
  });

  reg('github', 'Look up a GitHub user profile or repository stats', 'github <username or owner/repo>', async (ctx) => {
    const target = ctx.args[0]?.trim();
    if (!target) return void (await ctx.reply(`Usage: \`${ctx.prefix}github torvalds\``));
    if (target.includes('/')) {
      const r = await fetchJson<{ full_name: string; description: string; stargazers_count: number; forks_count: number; language: string; html_url: string }>(
        `https://api.github.com/repos/${target}`
      );
      await ctx.reply(
        `*${r.full_name}*\n• ${r.description || 'No description'}\n• Stars: ${r.stargazers_count.toLocaleString()} · Forks: ${r.forks_count.toLocaleString()} · Lang: ${r.language || 'N/A'}\n• ${r.html_url}`
      );
      return;
    }
    const u = await fetchJson<{ login: string; name?: string; bio?: string; public_repos: number; followers: number; html_url: string }>(
      `https://api.github.com/users/${encodeURIComponent(target)}`
    );
    await ctx.reply(
      `*${u.name || u.login}* (@${u.login})\n• Bio: ${u.bio || 'None'}\n• Repos: ${u.public_repos} · Followers: ${u.followers.toLocaleString()}\n• ${u.html_url}`
    );
  });

  reg('npm', 'Look up npm package version, description, and license', 'npm <package>', async (ctx) => {
    const pkg = ctx.args[0]?.trim();
    if (!pkg) return void (await ctx.reply(`Usage: \`${ctx.prefix}npm @whiskeysockets/baileys\``));
    const data = await fetchJson<{ name: string; description?: string; license?: string; 'dist-tags'?: { latest?: string } }>(
      `https://registry.npmjs.org/${encodeURIComponent(pkg)}`
    );
    await ctx.reply(
      `*npm: ${data.name}*\n• Latest: \`${data['dist-tags']?.latest || 'N/A'}\`\n• License: ${data.license || 'N/A'}\n• ${data.description || ''}`
    );
  });

  reg('pypi', 'Look up Python PyPI package metadata', 'pypi <package>', async (ctx) => {
    const pkg = ctx.args[0]?.trim();
    if (!pkg) return void (await ctx.reply(`Usage: \`${ctx.prefix}pypi fastapi\``));
    const data = await fetchJson<{ info: { name: string; version: string; summary: string; license: string } }>(
      `https://pypi.org/pypi/${encodeURIComponent(pkg)}/json`
    );
    await ctx.reply(
      `*PyPI: ${data.info.name}* v${data.info.version}\n• License: ${data.info.license || 'N/A'}\n• ${data.info.summary}`
    );
  });

  reg('country', 'Fetch live country facts, capital, population & currency', 'country <name>', async (ctx) => {
    const name = ctx.rawArgs.trim();
    if (!name) return void (await ctx.reply(`Usage: \`${ctx.prefix}country Ghana\``));
    const fields = 'name,capital,region,population,currencies';
    let list: Array<{
      name?: { common?: string };
      capital?: string[];
      region?: string;
      population?: number;
      currencies?: Record<string, { name: string; symbol?: string }>;
    }> = [];
    try {
      const res = await fetchJson<typeof list>(
        `https://restcountries.com/v3.1/name/${encodeURIComponent(name)}?fields=${fields}`,
        5000
      );
      if (Array.isArray(res)) list = res;
    } catch {
      // Fallback below
    }
    const c = list[0];
    if (c?.name?.common) {
      const curr = c.currencies
        ? Object.entries(c.currencies)
            .map(([k, v]) => `${k} (${v.name})`)
            .join(', ')
        : 'N/A';
      await ctx.reply(
        `*${c.name.common}*\n• Capital: ${c.capital?.[0] || 'N/A'}\n• Region: ${c.region || 'N/A'}\n• Population: ${(c.population ?? 0).toLocaleString()}\n• Currency: ${curr}`
      );
      return;
    }

    // Fallback: CountriesNow + FIRST.org live country registries
    const postCountry = async <T>(endpoint: string): Promise<T | null> => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(`https://countriesnow.space/api/v0.1/countries/${endpoint}`, {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ country: name }),
        });
        if (!res.ok) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    };

    const [capRes, curRes, popRes, regRes] = await Promise.all([
      postCountry<{ error?: boolean; data?: { name?: string; capital?: string; iso2?: string } }>('capital'),
      postCountry<{ error?: boolean; data?: { name?: string; currency?: string } }>('currency'),
      postCountry<{ error?: boolean; data?: { populationCounts?: Array<{ year: number; value: number }> } }>('population'),
      fetchJson<{ data?: Record<string, { country?: string; region?: string }> }>(
        `https://api.first.org/data/v1/countries?q=${encodeURIComponent(name)}`,
        6000
      ).catch(() => null),
    ]);

    const regEntry = regRes?.data ? Object.values(regRes.data)[0] : undefined;
    const displayName = capRes?.data?.name || curRes?.data?.name || regEntry?.country;
    if (!displayName) {
      return void (await ctx.reply(`Country "${name}" not found.`));
    }
    const latestPop = popRes?.data?.populationCounts?.slice(-1)[0];
    await ctx.reply(
      [
        `*${displayName}*${capRes?.data?.iso2 ? ` (${capRes.data.iso2})` : ''}`,
        `• Capital: ${capRes?.data?.capital || 'N/A'}`,
        `• Region: ${regEntry?.region || 'N/A'}`,
        `• Population: ${latestPop ? `${latestPop.value.toLocaleString()} (${latestPop.year})` : 'N/A'}`,
        `• Currency: ${curRes?.data?.currency || 'N/A'}`,
      ].join('\n')
    );
  });

  reg('currency', 'Convert live currency amounts using real exchange rates', 'currency <amount> <FROM> <TO>', async (ctx) => {
    const amt = Number(ctx.args[0]);
    const from = (ctx.args[1] || '').toUpperCase();
    const to = (ctx.args[2] || '').toUpperCase();
    if (!Number.isFinite(amt) || from.length !== 3 || to.length !== 3) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}currency 100 USD GHS\``));
    }
    const rate = await fetchFxRate(from, to);
    if (!rate) return void (await ctx.reply(`Currency pair ${from}/${to} not found.`));
    await ctx.reply(`${amt} ${from} = *${(amt * rate).toFixed(2)} ${to}* (Rate: 1 ${from} = ${rate.toFixed(4)} ${to})`);
  });

  for (const [cmd, from, to] of FX_PAIRS) {
    reg(cmd, `Convert ${from} to ${to} using live exchange rates`, `${cmd} <amount>`, async (ctx) => {
      const amt = Number(ctx.args[0] || 1);
      if (!Number.isFinite(amt)) return void (await ctx.reply(`Usage: \`${ctx.prefix}${cmd} 100\``));
      const rate = await fetchFxRate(from, to);
      if (!rate) return void (await ctx.reply(`Exchange rate unavailable right now.`));
      await ctx.reply(`${amt} ${from} = *${(amt * rate).toFixed(2)} ${to}*`);
    });
  }

  reg('crypto', 'Get live cryptocurrency price in USD & 24h change', 'crypto <coin id>', async (ctx) => {
    const coin = (ctx.args[0] || 'bitcoin').toLowerCase();
    try {
      const data = await fetchJson<Record<string, { usd?: number; usd_24h_change?: number }>>(
        `https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coin)}&vs_currencies=usd&include_24hr_change=true`
      );
      const entry = data[coin];
      if (entry?.usd) {
        const ch = entry.usd_24h_change?.toFixed(2) || '0.00';
        await ctx.reply(`*${coin.toUpperCase()}*: *$${entry.usd.toLocaleString()}* (24h: ${Number(ch) >= 0 ? '+' : ''}${ch}%)`);
        return;
      }
    } catch {
      // Fallback to CoinCap below
    }
    const cap = await fetchJson<{ data?: { id: string; symbol: string; priceUsd: string; changePercent24Hr: string } }>(
      `https://api.coincap.io/v2/assets/${encodeURIComponent(coin)}`
    );
    if (!cap.data?.priceUsd) {
      return void (await ctx.reply(`Coin "${coin}" not found (try bitcoin, ethereum, solana).`));
    }
    const price = Number(cap.data.priceUsd);
    const ch = Number(cap.data.changePercent24Hr || 0).toFixed(2);
    await ctx.reply(`*${cap.data.symbol}*: *$${price.toLocaleString(undefined, { maximumFractionDigits: 4 })}* (24h: ${Number(ch) >= 0 ? '+' : ''}${ch}%)`);
  });

  reg('ipcheck', 'Look up geolocation & ASN for a public IPv4/IPv6 address', 'ipcheck <ip>', async (ctx) => {
    const ip = (ctx.args[0] || '').trim();
    if (!ip) return void (await ctx.reply(`Usage: \`${ctx.prefix}ipcheck 8.8.8.8\``));
    try {
      const d = await fetchJson<{ ip: string; city?: string; country_name?: string; org?: string; timezone?: string }>(
        `https://ipapi.co/${encodeURIComponent(ip)}/json/`
      );
      if (d.ip) {
        await ctx.reply(`*IP ${d.ip}*\n• Location: ${d.city || 'N/A'}, ${d.country_name || 'N/A'}\n• Org/ISP: ${d.org || 'N/A'}\n• Timezone: ${d.timezone || 'N/A'}`);
        return;
      }
    } catch {
      // Fallback to ipwho.is
    }
    const w = await fetchJson<{ ip?: string; city?: string; country?: string; connection?: { isp?: string }; timezone?: { id?: string } }>(
      `https://ipwho.is/${encodeURIComponent(ip)}`
    );
    await ctx.reply(`*IP ${w.ip || ip}*\n• Location: ${w.city || 'N/A'}, ${w.country || 'N/A'}\n• Org/ISP: ${w.connection?.isp || 'N/A'}\n• Timezone: ${w.timezone?.id || 'N/A'}`);
  });

  reg('iss', 'Get the real-time orbital coordinates of the International Space Station', 'iss', async (ctx) => {
    const d = await fetchJson<{ latitude: number; longitude: number; altitude: number; velocity: number }>(
      'https://api.wheretheiss.at/v1/satellites/25544'
    );
    await ctx.reply(
      `*ISS Live Telemetry*\n• Lat: ${d.latitude.toFixed(4)}° · Lon: ${d.longitude.toFixed(4)}°\n• Altitude: ${d.altitude.toFixed(1)} km · Velocity: ${d.velocity.toFixed(0)} km/h`
    );
  });

  reg('joke', 'Fetch a fresh joke from live Joke APIs', 'joke', async (ctx) => {
    try {
      const j = await fetchJson<{ setup?: string; delivery?: string; joke?: string }>(
        'https://v2.jokeapi.dev/joke/Programming,Misc?blacklistFlags=nsfw,religious,political,racist,sexist,explicit',
        5000
      );
      if (j.setup && j.delivery) {
        await ctx.reply(`${j.setup}\n\n*${j.delivery}*`);
        return;
      }
      if (j.joke) {
        await ctx.reply(j.joke);
        return;
      }
    } catch {
      // Fallback below
    }
    try {
      const dad = await fetchJson<{ joke?: string }>('https://icanhazdadjoke.com/', 5000);
      if (dad.joke) {
        await ctx.reply(dad.joke);
        return;
      }
    } catch {
      // Final fallback below
    }
    const j = await fetchJson<{ setup: string; punchline: string }>(
      'https://official-joke-api.appspot.com/random_joke',
      5000
    );
    await ctx.reply(`${j.setup}\n\n*${j.punchline}*`);
  });

  reg('advice', 'Fetch a random piece of practical advice', 'advice', async (ctx) => {
    const a = await fetchJson<{ slip: { advice: string } }>('https://api.adviceslip.com/advice');
    await ctx.reply(`"${a.slip.advice}"`);
  });

  reg('catfact', 'Fetch a verified cat fact', 'catfact', async (ctx) => {
    const d = await fetchJson<{ fact: string }>('https://catfact.ninja/fact');
    await ctx.reply(d.fact);
  });

  reg('dogfact', 'Fetch a verified dog fact', 'dogfact', async (ctx) => {
    const d = await fetchJson<{ data: Array<{ attributes: { body: string } }> }>('https://dogapi.dog/api/v2/facts?limit=1');
    await ctx.reply(d.data?.[0]?.attributes?.body || 'Dogs have an extraordinary sense of smell.');
  });

  reg('trivia', 'Get a live multiple-choice trivia question', 'trivia', async (ctx) => {
    const d = await fetchJson<{ results: Array<{ category: string; question: string; correct_answer: string; incorrect_answers: string[] }> }>(
      'https://opentdb.com/api.php?amount=1&type=multiple'
    );
    const q = d.results?.[0];
    if (!q) return void (await ctx.reply('No trivia question available.'));
    const decode = (s: string) => s.replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&amp;/g, '&');
    const opts = [...q.incorrect_answers, q.correct_answer].sort(() => Math.random() - 0.5).map((o, i) => `${i + 1}. ${decode(o)}`);
    await ctx.reply(`*Trivia (${decode(q.category)})*\n\n${decode(q.question)}\n\n${opts.join('\n')}\n\n_Answer: ||${decode(q.correct_answer)}||_`);
  });

  reg('bible', 'Fetch a Bible verse (e.g. John 3:16 or Psalm 23)', 'bible <book chapter:verse>', async (ctx) => {
    const ref = ctx.rawArgs.trim() || 'John 3:16';
    const d = await fetchJson<{ reference: string; text: string; translation_name: string }>(
      `https://bible-api.com/${encodeURIComponent(ref)}`
    );
    await ctx.reply(`*${d.reference}* (${d.translation_name})\n\n${d.text.trim()}`);
  });

  reg('quran', 'Fetch a Quran ayah in English (e.g. 2:255 or 1:1)', 'quran <surah:ayah>', async (ctx) => {
    const ref = ctx.args[0]?.trim() || '1:1';
    const d = await fetchJson<{ data: { text: string; surah: { englishName: string; number: number }; numberInSurah: number } }>(
      `https://api.alquran.cloud/v1/ayah/${encodeURIComponent(ref)}/en.asad`
    );
    await ctx.reply(`*Surah ${d.data.surah.englishName} (${d.data.surah.number}:${d.data.numberInSurah})*\n\n${d.data.text}`);
  });

  reg('hackernews', 'Fetch top 5 trending stories from Hacker News', 'hackernews', async (ctx) => {
    const ids = await fetchJson<number[]>('https://hacker-news.firebaseio.com/v0/topstories.json');
    const top = await Promise.all(
      ids.slice(0, 5).map((id) =>
        fetchJson<{ title: string; url?: string; score: number }>(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
      )
    );
    const lines = top.map((s, i) => `${i + 1}. *${s.title}* (${s.score} pts)\n   ${s.url || ''}`);
    await ctx.reply(`*Hacker News Top 5*\n\n${lines.join('\n\n')}`);
  });

  reg('urban', 'Search Urban Dictionary definitions', 'urban <term>', async (ctx) => {
    const term = ctx.rawArgs.trim();
    if (!term) return void (await ctx.reply(`Usage: \`${ctx.prefix}urban yeet\``));
    const d = await fetchJson<{ list: Array<{ word: string; definition: string; example: string }> }>(
      `https://api.urbandictionary.com/v0/define?term=${encodeURIComponent(term)}`
    );
    const first = d.list?.[0];
    if (!first) return void (await ctx.reply(`No definition found for "${term}".`));
    await ctx.reply(`*${first.word}*\n${first.definition.replace(/[\[\]]/g, '')}\n\n_Example:_ ${first.example.replace(/[\[\]]/g, '')}`);
  });

  reg('pokemon', 'Look up a Pokémon stats & types from PokéAPI', 'pokemon <name>', async (ctx) => {
    const p = (ctx.args[0] || 'pikachu').toLowerCase();
    const d = await fetchJson<{ name: string; height: number; weight: number; types: Array<{ type: { name: string } }> }>(
      `https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(p)}`
    );
    await ctx.reply(`*${d.name.toUpperCase()}*\n• Types: ${d.types.map((t) => t.type.name).join(', ')}\n• Height: ${d.height / 10}m · Weight: ${d.weight / 10}kg`);
  });

  reg('meal', 'Fetch a random or searched meal recipe from TheMealDB', 'meal [dish]', async (ctx) => {
    const q = ctx.rawArgs.trim();
    const url = q
      ? `https://www.themealdb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`
      : 'https://www.themealdb.com/api/json/v1/1/random.php';
    const d = await fetchJson<{ meals: Array<{ strMeal: string; strCategory: string; strArea: string; strInstructions: string }> | null }>(url);
    const m = d.meals?.[0];
    if (!m) return void (await ctx.reply('No recipe found.'));
    await ctx.reply(`*${m.strMeal}* (${m.strArea} · ${m.strCategory})\n\n${m.strInstructions.slice(0, 900)}...`);
  });

  reg('cocktail', 'Look up a drink recipe from TheCocktailDB', 'cocktail [name]', async (ctx) => {
    const q = ctx.rawArgs.trim();
    const url = q
      ? `https://www.thecocktaildb.com/api/json/v1/1/search.php?s=${encodeURIComponent(q)}`
      : 'https://www.thecocktaildb.com/api/json/v1/1/random.php';
    const d = await fetchJson<{ drinks: Array<{ strDrink: string; strGlass: string; strInstructions: string }> | null }>(url);
    const dr = d.drinks?.[0];
    if (!dr) return void (await ctx.reply('Drink not found.'));
    await ctx.reply(`*${dr.strDrink}* (${dr.strGlass})\n\n${dr.strInstructions}`);
  });

  reg('openlibrary', 'Search books by title or author via Open Library', 'openlibrary <query>', async (ctx) => {
    const q = ctx.rawArgs.trim();
    if (!q) return void (await ctx.reply(`Usage: \`${ctx.prefix}openlibrary Clean Code\``));
    const d = await fetchJson<{ docs: Array<{ title: string; author_name?: string[]; first_publish_year?: number }> }>(
      `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`
    );
    const lines = d.docs.slice(0, 5).map((b, i) => `${i + 1}. *${b.title}* — ${b.author_name?.[0] || 'Unknown'} (${b.first_publish_year || 'N/A'})`);
    await ctx.reply(lines.length ? `*Books Found*\n\n${lines.join('\n')}` : 'No books found.');
  });

  reg('spacex', 'Fetch details of the latest SpaceX launch', 'spacex', async (ctx) => {
    try {
      const d = await fetchJson<{ name: string; date_utc: string; success: boolean | null; details?: string }>(
        'https://api.spacexdata.com/v5/launches/latest',
        4500
      );
      await ctx.reply(`*SpaceX Latest: ${d.name}*\n• Date: ${d.date_utc}\n• Outcome: ${d.success ? 'Success' : 'Pending/Other'}\n• ${d.details || ''}`);
      return;
    } catch {
      // Fallback to SpaceDevs Launch Library 2
    }
    const sd = await fetchJson<{
      results?: Array<{
        name: string;
        net: string;
        status?: { name?: string };
        mission?: { description?: string };
      }>;
    }>('https://ll.thespacedevs.com/2.2.0/launch/previous/?lsp__name=SpaceX&limit=1', 7000);
    const launch = sd.results?.[0];
    if (!launch) return void (await ctx.reply('Unable to fetch latest SpaceX launch telemetry right now.'));
    await ctx.reply(
      `*SpaceX Latest: ${launch.name}*\n• Date: ${launch.net}\n• Status: ${launch.status?.name || 'Completed'}\n• ${launch.mission?.description || ''}`
    );
  });

  // Games, Randomizers & Reminders
  reg('roll', 'Roll a die with custom sides (default 6)', 'roll [sides]', async (ctx) => {
    const sides = Math.min(10000, Math.max(2, Number(ctx.args[0]) || 6));
    await ctx.reply(`Rolled a d${sides}: *${crypto.randomInt(1, sides + 1)}*`);
  }, 1);

  reg('d6', 'Roll a standard 6-sided die', 'd6', async (ctx) => {
    await ctx.reply(`d6 roll: *${crypto.randomInt(1, 7)}*`);
  }, 1);

  reg('d20', 'Roll a 20-sided tabletop RPG die', 'd20', async (ctx) => {
    await ctx.reply(`d20 roll: *${crypto.randomInt(1, 21)}*`);
  }, 1);

  reg('d100', 'Roll a percentile d100 die', 'd100', async (ctx) => {
    await ctx.reply(`d100 roll: *${crypto.randomInt(1, 101)}*`);
  }, 1);

  reg('flip', 'Flip a fair coin (Heads or Tails)', 'flip', async (ctx) => {
    await ctx.reply(`Coin Flip: *${crypto.randomInt(0, 2) === 0 ? 'Heads' : 'Tails'}*`);
  }, 1);

  reg('8ball', 'Ask the Magic 8-Ball a yes/no question', '8ball <question>', async (ctx) => {
    if (!ctx.rawArgs.trim()) return void (await ctx.reply(`Usage: \`${ctx.prefix}8ball Will it rain today?\``));
    await ctx.reply(`*8-Ball*: ${EIGHT_BALL[crypto.randomInt(0, EIGHT_BALL.length)]}`);
  }, 1);

  reg('choose', 'Randomly pick one item from comma/pipe-separated options', 'choose <a | b | c>', async (ctx) => {
    const opts = ctx.rawArgs.split(/[|,]/).map((s) => s.trim()).filter(Boolean);
    if (opts.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}choose Pizza | Tacos | Ramen\``));
    await ctx.reply(`Chosen: *${opts[crypto.randomInt(0, opts.length)]}*`);
  }, 1);

  reg('rps', 'Play Rock-Paper-Scissors against the bot', 'rps <rock|paper|scissors>', async (ctx) => {
    const user = (ctx.args[0] || '').toLowerCase();
    const valid = ['rock', 'paper', 'scissors'] as const;
    if (!valid.includes(user as (typeof valid)[number])) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}rps rock\``));
    }
    const bot = valid[crypto.randomInt(0, 3)];
    const win =
      (user === 'rock' && bot === 'scissors') ||
      (user === 'paper' && bot === 'rock') ||
      (user === 'scissors' && bot === 'paper');
    const outcome = user === bot ? 'Draw!' : win ? 'You Win!' : 'Bot Wins!';
    await ctx.reply(`You: *${user}* · Bot: *${bot}* → *${outcome}*`);
  }, 1);

  reg('slots', 'Spin a 3-reel slot machine', 'slots', async (ctx) => {
    const syms = ['7️⃣', '💎', '🍒', '🍋', '🔔'];
    const r = [0, 1, 2].map(() => syms[crypto.randomInt(0, syms.length)]);
    const win = r[0] === r[1] && r[1] === r[2];
    await ctx.reply(`[ ${r.join(' | ')} ]\n${win ? '*JACKPOT! All 3 match!*' : 'Try again!'}`);
  }, 1);

  reg('picknum', 'Pick a random integer between min and max', 'picknum <min> <max>', async (ctx) => {
    const min = Math.trunc(Number(ctx.args[0]) || 1);
    const max = Math.trunc(Number(ctx.args[1]) || 100);
    if (max <= min) return void (await ctx.reply(`Usage: \`${ctx.prefix}picknum 1 100\``));
    await ctx.reply(`Random number (${min}–${max}): *${crypto.randomInt(min, max + 1)}*`);
  }, 1);

  reg('drawcard', 'Draw a random playing card from a 52-card deck', 'drawcard', async (ctx) => {
    const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const suits = ['♠️', '♥️', '♦️', '♣️'];
    await ctx.reply(`Card Drawn: *${ranks[crypto.randomInt(0, 13)]}${suits[crypto.randomInt(0, 4)]}*`);
  }, 1);

  reg('teamgen', 'Randomly split comma-separated players into 2 teams', 'teamgen <p1, p2, p3, p4>', async (ctx) => {
    const list = ctx.rawArgs.split(/[,|]/).map((s) => s.trim()).filter(Boolean);
    if (list.length < 2) return void (await ctx.reply(`Usage: \`${ctx.prefix}teamgen Ada, Bob, Kai, Mia\``));
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = crypto.randomInt(0, i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    const mid = Math.ceil(list.length / 2);
    await ctx.reply(`*Team A:* ${list.slice(0, mid).join(', ')}\n*Team B:* ${list.slice(mid).join(', ')}`);
  }, 1);

  reg('truth', 'Get a Truth prompt for group games', 'truth', async (ctx) => {
    await ctx.reply(`*Truth*: ${TRUTHS[crypto.randomInt(0, TRUTHS.length)]}`);
  }, 1);

  reg('dare', 'Get a Dare challenge for group games', 'dare', async (ctx) => {
    await ctx.reply(`*Dare*: ${DARES[crypto.randomInt(0, DARES.length)]}`);
  }, 1);

  reg('riddle', 'Get a brain-teaser riddle with hidden answer', 'riddle', async (ctx) => {
    const [q, a] = RIDDLES[crypto.randomInt(0, RIDDLES.length)];
    await ctx.reply(`*Riddle*: ${q}\n\n_Answer: ||${a}||_`);
  }, 1);

  reg('wyr', 'Get a Would-You-Rather prompt', 'wyr', async (ctx) => {
    await ctx.reply(WYRS[crypto.randomInt(0, WYRS.length)]);
  }, 1);

  reg('ship', 'Calculate fun compatibility score between two names', 'ship <name1> & <name2>', async (ctx) => {
    const [a, b] = ctx.rawArgs.split(/[&|,]/).map((s) => s.trim()).filter(Boolean);
    if (!a || !b) return void (await ctx.reply(`Usage: \`${ctx.prefix}ship Romeo & Juliet\``));
    const hash = crypto.createHash('sha256').update([a.toLowerCase(), b.toLowerCase()].sort().join(':')).digest();
    const score = hash[0] % 101;
    await ctx.reply(`*${a}* + *${b}* = *${score}%* compatibility`);
  }, 1);

  reg('fakeuser', 'Generate random realistic developer test persona JSON', 'fakeuser', async (ctx) => {
    const firsts = ['Ava', 'Liam', 'Nadia', 'Kofi', 'Zara', 'Mateo', 'Yuki', 'Tariq'];
    const lasts = ['Mensah', 'Chen', 'Patel', 'Okafor', 'Silva', 'Novak', 'Alvarez', 'Kim'];
    const f = firsts[crypto.randomInt(0, firsts.length)];
    const l = lasts[crypto.randomInt(0, lasts.length)];
    const obj = {
      id: crypto.randomUUID(),
      name: `${f} ${l}`,
      username: `${f.toLowerCase()}.${l.toLowerCase()}${crypto.randomInt(10, 99)}`,
      email: `${f.toLowerCase()}.${l.toLowerCase()}@example.test`,
    };
    await ctx.reply(`\`\`\`json\n${JSON.stringify(obj, null, 2)}\n\`\`\``);
  }, 1);

  reg('lorem', 'Generate clean Lorem Ipsum placeholder sentences', 'lorem [sentences]', async (ctx) => {
    const count = Math.min(10, Math.max(1, Number(ctx.args[0]) || 3));
    const pool = [
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit.',
      'Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris.',
      'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum.',
      'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia.',
    ];
    await ctx.reply(Array.from({ length: count }, (_, i) => pool[i % pool.length]).join(' '));
  }, 1);

  reg('color', 'Generate a random HEX and RGB color swatch', 'color', async (ctx) => {
    const r = crypto.randomInt(0, 256);
    const g = crypto.randomInt(0, 256);
    const b = crypto.randomInt(0, 256);
    const hex = `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    await ctx.reply(`Random Color: \`${hex}\` · \`rgb(${r}, ${g}, ${b})\``);
  }, 1);

  reg('remind', 'Set an active timer reminder in this WhatsApp chat', 'remind <minutes> <message>', async (ctx) => {
    const mins = Number(ctx.args[0]);
    const note = ctx.args.slice(1).join(' ').trim();
    if (!Number.isFinite(mins) || mins <= 0 || mins > 1440 || !note) {
      return void (await ctx.reply(`Usage: \`${ctx.prefix}remind 15 Check server deployment\``));
    }
    await ctx.reply(`Reminder scheduled for *${mins} minute(s)* from now.`);
    setTimeout(() => {
      ctx.sendToChat(ctx.chatJid, {
        text: `*Reminder for @${ctx.senderPhone}*\n\n${note}`,
        mentions: [ctx.senderJid],
      }).catch(() => {});
    }, mins * 60_000);
  }, 2);

  // Unicode Text Stylers (18)
  const stylers: Array<[string, string, (t: string) => string]> = [
    ['bold', 'Convert text to Unicode bold serif', (t) => mapChars(t, ASCII_ALPHA_NUM, BOLD_CHARS)],
    ['italic', 'Convert text to Unicode italic', (t) => mapChars(t, ASCII_ALPHA_NUM, ITALIC_CHARS)],
    ['bolditalic', 'Convert text to Unicode bold italic', (t) => mapChars(t, ASCII_ALPHA_NUM, BOLD_ITALIC_CHARS)],
    ['mono', 'Convert text to Unicode monospace', (t) => mapChars(t, ASCII_ALPHA_NUM, MONO_CHARS)],
    ['doublefont', 'Convert text to blackboard double-struck', (t) => mapChars(t, ASCII_ALPHA_NUM, DOUBLE_CHARS)],
    ['fraktur', 'Convert text to Gothic Fraktur lettering', (t) => mapChars(t, ASCII_ALPHA_NUM, FRAKTUR_CHARS)],
    ['scriptfont', 'Convert text to cursive script lettering', (t) => mapChars(t, ASCII_ALPHA_NUM, SCRIPT_CHARS)],
    ['bubble', 'Convert text into circled bubble characters', (t) => mapChars(t, ASCII_ALPHA_NUM, BUBBLE_CHARS)],
    ['squarefont', 'Convert text into squared keycap letters', (t) => mapChars(t, ASCII_ALPHA_NUM, SQUARE_CHARS)],
    ['smallcaps', 'Convert text into small-caps typography', (t) => Array.from(t.toLowerCase()).map((c) => SMALL_CAPS_MAP[c] || c).join('')],
    ['upsidedown', 'Flip text upside down', (t) => Array.from(t).reverse().map((c) => UPSIDE_MAP[c] || c).join('')],
    ['vaporwave', 'Convert text to fullwidth vaporwave spacing', (t) => Array.from(t).map((c) => {
      const code = c.charCodeAt(0);
      return code >= 33 && code <= 126 ? String.fromCharCode(code + 0xfee0) : c === ' ' ? '　' : c;
    }).join('')],
    ['strike', 'Apply Unicode strikethrough overlay', (t) => Array.from(t).map((c) => `${c}\u0336`).join('')],
    ['underline', 'Apply Unicode underline overlay', (t) => Array.from(t).map((c) => `${c}\u0332`).join('')],
    ['leet', 'Convert text into 1337 speak', (t) => t.replace(/[aeiost]/gi, (c) => ({ a:'4',e:'3',i:'1',o:'0',s:'5',t:'7' }[c.toLowerCase()] || c))],
    ['clap', 'Insert clap emoji between words', (t) => t.trim().split(/\s+/).join(' 👏 ')],
    ['mockcase', 'Alternate uppercase and lowercase characters', (t) => Array.from(t).map((c, i) => (i % 2 === 0 ? c.toLowerCase() : c.toUpperCase())).join('')],
    ['spaced', 'Add wide typographic spacing between characters', (t) => Array.from(t).join(' ')],
  ];
  for (const [cmd, desc, fn] of stylers) {
    reg(cmd, desc, `${cmd} <text>`, async (ctx) => {
      const input = ctx.rawArgs.trim();
      if (!input) return void (await ctx.reply(`Usage: \`${ctx.prefix}${cmd} MARISEL-X ULTRA\``));
      await ctx.reply(fn(input));
    }, 1);
  }

  // Reference Lookups & Cheat Sheets
  reg('httpcode', 'Explain any HTTP status code (e.g. 404, 429, 502)', 'httpcode <code>', async (ctx) => {
    const code = Number(ctx.args[0]);
    const label = HTTP_CODES[code];
    if (!label) return void (await ctx.reply(`Unknown or unsupported HTTP code. Try 200, 201, 400, 401, 403, 404, 429, 500, 502, 503.`));
    await ctx.reply(`HTTP *${code}* — ${label}`);
  }, 1);

  reg('port', 'Identify common TCP/UDP service for a port number', 'port <number>', async (ctx) => {
    const p = Number(ctx.args[0]);
    const svc = COMMON_PORTS[p];
    if (!svc) return void (await ctx.reply(`Port ${p || '?'} is not in common service table (try 22, 80, 443, 3000, 5432, 6379).`));
    await ctx.reply(`Port *${p}* — ${svc}`);
  }, 1);

  reg('mime', 'Look up standard MIME type for a file extension', 'mime <ext>', async (ctx) => {
    const ext = (ctx.args[0] || '').replace(/^\./, '').toLowerCase();
    const m = MIME_MAP[ext];
    if (!m) return void (await ctx.reply(`Unknown extension "${ext}". Try json, pdf, png, mp4, wasm.`));
    await ctx.reply(`\`.${ext}\` -> \`${m}\``);
  }, 1);

  reg('countrycode', 'Look up international phone dialing code by country', 'countrycode <country>', async (ctx) => {
    const q = ctx.rawArgs.trim().toLowerCase();
    if (!q) {
      await ctx.reply(COUNTRY_DIALING.map(([iso, n, code]) => `${iso} · ${n}: \`${code}\``).join('\n'));
      return;
    }
    const found = COUNTRY_DIALING.find(
      ([iso, n]) => iso.toLowerCase() === q || n.toLowerCase().includes(q)
    );
    await ctx.reply(found ? `${found[1]} (${found[0]}): \`${found[2]}\`` : `Country "${q}" not in quick table; try \`${ctx.prefix}country ${q}\`.`);
  }, 1);

  reg('airport', 'Look up major IATA airport name by 3-letter code', 'airport <IATA>', async (ctx) => {
    const code = (ctx.args[0] || '').toUpperCase();
    const info = AIRPORTS[code];
    await ctx.reply(info ? `*${code}* — ${info}` : `Try one of: ${Object.keys(AIRPORTS).join(', ')}`);
  }, 1);

  reg('periodic', 'Look up any chemical element by symbol, name, or atomic number', 'periodic <symbol|name|number>', async (ctx) => {
    const q = ctx.rawArgs.trim().toLowerCase();
    if (!q) return void (await ctx.reply(`Usage: \`${ctx.prefix}periodic Au\` or \`${ctx.prefix}periodic 79\``));
    const el = PERIODIC_ELEMENTS.find(
      ([num, sym, name]) => String(num) === q || sym.toLowerCase() === q || name.toLowerCase() === q
    );
    if (!el) return void (await ctx.reply(`Element "${q}" not found.`));
    await ctx.reply(`*${el[2]} (${el[1]})*\n• Atomic Number: ${el[0]}\n• Atomic Mass: ${el[3]} u\n• Group: ${el[4]}`);
  }, 1);

  for (const [num, sym, name, mass, group] of PERIODIC_ELEMENTS.slice(0, 50)) {
    reg(
      `el_${name.toLowerCase()}`,
      `Periodic table reference for ${name} (${sym}, #${num})`,
      `el_${name.toLowerCase()}`,
      async (ctx) => {
        await ctx.reply(`*${name} (${sym})*\n• Atomic Number: ${num}\n• Atomic Mass: ${mass} u\n• Category: ${group}`);
      },
      1
    );
  }

  for (const [cmd, [title, body]] of Object.entries(CHEAT_SHEETS)) {
    reg(cmd, `Display ${title}`, cmd, async (ctx) => {
      await ctx.reply(`*${title}*\n\n${body}`);
    }, 1);
  }

  for (const [sign, title, reading] of ZODIAC_SIGNS) {
    reg(sign, `View daily outlook for ${title}`, sign, async (ctx) => {
      await ctx.reply(`*${title}*\n\n${reading}`);
    }, 1);
  }

  for (const [cmd, title, val] of CONSTANTS) {
    reg(cmd, `Display exact scientific constant: ${title}`, cmd, async (ctx) => {
      await ctx.reply(`*${title}*: \`${val}\``);
    }, 1);
  }
}
