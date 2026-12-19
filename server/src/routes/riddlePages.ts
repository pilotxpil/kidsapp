/**
 * Public riddle pages for search engines and parents: kids.synaboard.com/riddles.
 *
 * Plain server-rendered HTML (the web app is an empty shell until it signs in, so it can't rank).
 * Riddles come from the content store (`publicRiddles`: no champion, seasonal or picture riddles),
 * answers sit behind <details>. Every page ends with the app download, tagged utm_source=seo so
 * /admin counts the families these pages bring.
 *
 *   /riddles                       hub: riddle of the day, topics, grades, a sample
 *   /riddles/<topic>[/<page>]      math | logic | words | idioms
 *   /riddles/grade-<1-6>[/<page>]  by grade
 *   /riddles/sitemap.xml
 *
 * nginx must route /riddles to the API (deploy/vm/nginx-kidsquest.conf).
 */
import { Router, type Request, type Response } from 'express';
import { ANDROID_PACKAGE, SITE_URL, type DailyRiddleEntry } from '@kidsapp/shared';
import { publicRiddles } from '../services/contentStore';

const router = Router();
const PAGE_SIZE = 30;
const GRADE_LETTERS = ['', 'א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳'];

type Topic = { slug: string; title: string; h1: string; intro: string; match: (r: DailyRiddleEntry) => boolean };

const TOPICS: Topic[] = [
  {
    slug: 'math',
    title: 'חידות חשבון לילדים עם תשובות',
    h1: 'חידות חשבון לילדים',
    intro:
      'סדרות מספרים, תרגילי היגיון וחידות חשבון קצרות לכיתות א׳–ו׳. כל חידה עם רמז, תשובה והסבר קצר שאפשר לקרוא יחד עם הילד.',
    match: (r) => r.cat === 'math',
  },
  {
    slug: 'logic',
    title: 'חידות היגיון לילדים עם תשובות',
    h1: 'חידות היגיון לילדים',
    intro: 'חידות שדורשות לעצור ולחשוב רגע: מלכודות קטנות, שאלות מכשילות וחידות שגם מבוגרים טועים בהן.',
    match: (r) => r.cat === 'logic',
  },
  {
    slug: 'words',
    title: 'חידות מילים ושפה לילדים',
    h1: 'חידות מילים ושפה',
    intro: 'חידות בעברית: מילים נרדפות, הפכים, "מה יוצא דופן" ומשחקי מילים שמרחיבים את אוצר המילים.',
    match: (r) => r.cat === 'word' || r.cat === 'odd',
  },
  {
    slug: 'idioms',
    title: 'ביטויים ופתגמים לילדים: מה הפירוש?',
    h1: 'ביטויים ופתגמים לילדים',
    intro: 'מה זה "לשבור את הקרח" או "לעשות מזבוב פיל"? ביטויים מוכרים בעברית, עם הסבר פשוט ודוגמה.',
    match: (r) => r.cat === 'idiom',
  },
];

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

/** FNV-1a: a fixed order that doesn't change between requests or restarts. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

function sorted(list: DailyRiddleEntry[]): DailyRiddleEntry[] {
  return [...list].sort((a, b) => hash(a.id) - hash(b.id));
}

function fitsGrade(r: DailyRiddleEntry, g: number): boolean {
  return (!r.minGrade || g >= r.minGrade) && (!r.maxGrade || g <= r.maxGrade);
}

function gradeLabel(r: DailyRiddleEntry): string {
  const lo = r.minGrade ?? 1;
  const hi = r.maxGrade ?? 6;
  if (lo === 1 && hi === 6) return 'לכל הכיתות';
  if (lo === hi) return `כיתה ${GRADE_LETTERS[lo]}`;
  return `כיתות ${GRADE_LETTERS[lo]}–${GRADE_LETTERS[hi]}`;
}

function playUrl(campaign: string): string {
  const ref = `utm_source=seo&utm_medium=riddles&utm_campaign=${campaign}`;
  return `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}&referrer=${encodeURIComponent(ref)}`;
}

function webUrl(campaign: string): string {
  return `/?utm_source=seo&utm_medium=riddles&utm_campaign=${campaign}`;
}

function riddleCard(r: DailyRiddleEntry, n?: number): string {
  const choices =
    r.choices?.length > 1
      ? `<ul class="choices">${r.choices.map((ch) => `<li>${esc(ch)}</li>`).join('')}</ul>`
      : '';
  return `<article class="riddle" id="${esc(r.id)}">
  <div class="meta">${n ? `<span class="num">${n}</span>` : ''}<span>${esc(gradeLabel(r))}</span></div>
  <h3>${esc(r.prompt)}</h3>
  ${r.extra ? `<p class="extra" dir="auto">${esc(r.extra)}</p>` : ''}
  ${choices}
  <details><summary>רמז</summary><p>${esc(r.hint)}</p></details>
  <details class="answer"><summary>תשובה</summary><p><strong>${esc(r.answer)}</strong></p><p>${esc(r.why)}</p></details>
</article>`;
}

function cta(campaign: string): string {
  return `<aside class="cta">
  <img src="/icon-512.png" alt="" width="72" height="72">
  <div>
    <h2>שתי חידות חדשות כל יום, בהתאמה לכיתה</h2>
    <p>ב-KidsQuest הילדים פותרים כל יום חידת חשבון וחידת שפה שמתאימות את עצמן לרמה שלהם, צוברים מטבעות על משימות בבית ושיעורי בית, ומחליפים אותם בפרסים שאתם בוחרים. בחינם ובעברית.</p>
    <div class="buttons">
      <a class="btn play" href="${playUrl(campaign)}">להורדה ב-Google Play</a>
      <a class="btn web" href="${webUrl(campaign)}">להתחיל באתר (גם באייפון)</a>
    </div>
  </div>
</aside>`;
}

function nav(current: string): string {
  const topics = TOPICS.map(
    (t) => `<a href="/riddles/${t.slug}"${current === t.slug ? ' aria-current="page"' : ''}>${esc(t.h1)}</a>`
  ).join('');
  const grades = [1, 2, 3, 4, 5, 6]
    .map(
      (g) =>
        `<a href="/riddles/grade-${g}"${current === `grade-${g}` ? ' aria-current="page"' : ''}>כיתה ${GRADE_LETTERS[g]}</a>`
    )
    .join('');
  return `<nav class="topics" aria-label="נושאים">${topics}</nav><nav class="grades" aria-label="לפי כיתה">${grades}</nav>`;
}

function pager(base: string, page: number, pages: number): string {
  if (pages <= 1) return '';
  const links = Array.from({ length: pages }, (_, i) => i + 1)
    .map((p) =>
      p === page
        ? `<span aria-current="page">${p}</span>`
        : `<a href="${p === 1 ? base : `${base}/${p}`}">${p}</a>`
    )
    .join('');
  return `<nav class="pager" aria-label="עמודים">${links}</nav>`;
}

const CSS = `
:root{--ink:#241547;--soft:#6E6597;--gold:#FFC233;--mint:#1DBF7F;--mintd:#11915D;--coral:#FF4D5E;--paper:#FFF9EC;--sky:#E8F1FF}
*{box-sizing:border-box}
body{margin:0;font-family:"Rubik",system-ui,-apple-system,"Segoe UI",Arial,sans-serif;color:var(--ink);background:var(--paper);line-height:1.6}
a{color:#3A5BD9}
header.top{background:linear-gradient(180deg,#7EC8FF,#BFE6FF);padding:14px 16px;border-bottom:3px solid var(--ink)}
header.top .in{max-width:860px;margin:0 auto;display:flex;align-items:center;gap:10px}
header.top a.brand{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);font-weight:700;font-size:20px}
header.top img{border-radius:12px;border:2px solid var(--ink)}
header.top a.get{margin-inline-start:auto;background:var(--mint);color:#fff;text-decoration:none;font-weight:700;padding:8px 14px;border-radius:999px;border:2px solid var(--ink);box-shadow:0 3px 0 var(--ink)}
main{max-width:860px;margin:0 auto;padding:16px}
h1{font-size:clamp(26px,5vw,38px);margin:12px 0 4px}
.lead{font-size:18px;color:var(--soft);margin:0 0 16px}
nav.topics,nav.grades{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}
nav.topics a,nav.grades a{background:#fff;border:2px solid var(--ink);border-radius:999px;padding:6px 14px;text-decoration:none;color:var(--ink);font-weight:600}
nav.grades a{background:var(--sky)}
nav a[aria-current]{background:var(--gold)!important}
.riddle{background:#fff;border:2px solid var(--ink);border-radius:18px;box-shadow:0 4px 0 var(--ink);padding:14px 16px;margin:16px 0}
.riddle h3{margin:4px 0 6px;font-size:20px}
.riddle .meta{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--soft)}
.riddle .num{background:var(--gold);color:var(--ink);font-weight:700;border-radius:999px;min-width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center}
.extra{font-size:24px;font-weight:700;letter-spacing:1px;margin:4px 0;direction:ltr;text-align:right}
.choices{display:flex;flex-wrap:wrap;gap:6px;list-style:none;padding:0;margin:6px 0}
.choices li{background:var(--sky);border-radius:10px;padding:4px 10px}
details{margin-top:6px}
summary{cursor:pointer;font-weight:700;color:#3A5BD9}
details.answer summary{color:var(--mintd)}
details p{margin:4px 0}
.today{background:#FFF6D6;border-radius:22px;padding:6px 16px 2px;border:2px dashed var(--gold-d,#D99A00);margin:16px 0}
.today h2{margin:10px 0 0}
.cta{display:flex;gap:16px;align-items:flex-start;background:#E8FAF1;border:2px solid var(--ink);border-radius:22px;box-shadow:0 5px 0 var(--ink);padding:18px;margin:28px 0}
.cta img{border-radius:16px;border:2px solid var(--ink);flex:none}
.cta h2{margin:0 0 4px;font-size:22px}
.buttons{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px}
.btn{text-decoration:none;font-weight:700;padding:10px 18px;border-radius:999px;border:2px solid var(--ink);box-shadow:0 3px 0 var(--ink)}
.btn.play{background:var(--mint);color:#fff}
.btn.web{background:#fff;color:var(--ink)}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:12px;margin:12px 0}
.cards a{display:block;background:#fff;border:2px solid var(--ink);border-radius:18px;box-shadow:0 4px 0 var(--ink);padding:14px;text-decoration:none;color:var(--ink)}
.cards b{display:block;font-size:18px}
.cards span{color:var(--soft);font-size:14px}
.pager{display:flex;gap:8px;justify-content:center;margin:20px 0}
.pager a,.pager span{min-width:38px;text-align:center;padding:6px 10px;border-radius:10px;border:2px solid var(--ink);background:#fff;text-decoration:none;color:var(--ink);font-weight:700}
.pager span{background:var(--gold)}
footer{max-width:860px;margin:0 auto;padding:20px 16px 40px;color:var(--soft);font-size:14px}
@media (max-width:560px){.cta{flex-direction:column}}
`;

function layout(opts: { title: string; description: string; path: string; body: string; current: string }): string {
  const url = `${SITE_URL}${opts.path}`;
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)} | KidsQuest</title>
<meta name="description" content="${esc(opts.description)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="he_IL">
<meta property="og:site_name" content="KidsQuest">
<meta property="og:title" content="${esc(opts.title)}">
<meta property="og:description" content="${esc(opts.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE_URL}/og.jpg">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/icon-512.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;600;700&display=swap" rel="stylesheet">
<style>${CSS}</style>
</head>
<body>
<header class="top"><div class="in">
  <a class="brand" href="/riddles"><img src="/icon-512.png" alt="" width="40" height="40">חידות לילדים</a>
  <a class="get" href="${webUrl(opts.current || 'hub')}">KidsQuest</a>
</div></header>
<main>
${opts.body}
</main>
<footer>
  <p>החידות באתר הן חלק מ-KidsQuest, אפליקציה בעברית למשימות, חידות ופרסים לילדים בכיתות א׳–ו׳. <a href="/">לדף הבית</a> · <a href="/privacy-policy.html">פרטיות</a> · <a href="mailto:support@kids.synaboard.com">צרו קשר</a></p>
</footer>
</body>
</html>`;
}

function send(res: Response, html: string) {
  res.set('Cache-Control', 'public, max-age=600');
  res.type('html').send(html);
}

function todayRiddle(list: DailyRiddleEntry[]): DailyRiddleEntry | undefined {
  if (!list.length) return undefined;
  const day = new Date().toISOString().slice(0, 10);
  return sorted(list)[hash(`riddle-page:${day}`) % list.length];
}

router.get('/', (_req: Request, res: Response) => {
  const all = publicRiddles();
  const today = todayRiddle(all);
  const sample = sorted(all).slice(0, 8);
  const topicCards = TOPICS.map(
    (t) => `<a href="/riddles/${t.slug}"><b>${esc(t.h1)}</b><span>${all.filter(t.match).length} חידות עם תשובות</span></a>`
  ).join('');
  const gradeCards = [1, 2, 3, 4, 5, 6]
    .map(
      (g) =>
        `<a href="/riddles/grade-${g}"><b>חידות לכיתה ${GRADE_LETTERS[g]}</b><span>${all.filter((r) => fitsGrade(r, g)).length} חידות</span></a>`
    )
    .join('');
  const body = `
<h1>חידות לילדים עם תשובות</h1>
<p class="lead">${all.length} חידות בעברית לכיתות א׳–ו׳: חידות חשבון, היגיון, מילים וביטויים. לכל חידה יש רמז, תשובה והסבר קצר, כך שאפשר לפתור יחד בארוחת ערב, בנסיעה או לפני השינה.</p>
${today ? `<section class="today"><h2>🧩 החידה של היום</h2>${riddleCard(today)}</section>` : ''}
<h2>לפי נושא</h2>
<div class="cards">${topicCards}</div>
<h2>לפי כיתה</h2>
<div class="cards">${gradeCards}</div>
${cta('hub')}
<h2>כמה חידות להתחלה</h2>
${sample.map((r, i) => riddleCard(r, i + 1)).join('\n')}
<p><a href="/riddles/math">לכל חידות החשבון</a> · <a href="/riddles/logic">לחידות ההיגיון</a> · <a href="/riddles/words">לחידות המילים</a></p>
`;
  send(
    res,
    layout({
      title: 'חידות לילדים עם תשובות',
      description: `${all.length} חידות לילדים בעברית עם תשובות: חידות חשבון, היגיון, מילים וביטויים לכיתות א׳–ו׳, וחידה חדשה כל יום.`,
      path: '/riddles',
      body,
      current: '',
    })
  );
});

router.get('/sitemap.xml', (_req: Request, res: Response) => {
  const all = publicRiddles();
  const paths = ['/', '/riddles'];
  const add = (base: string, count: number) => {
    const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
    for (let p = 1; p <= pages; p++) paths.push(p === 1 ? base : `${base}/${p}`);
  };
  for (const t of TOPICS) add(`/riddles/${t.slug}`, all.filter(t.match).length);
  for (let g = 1; g <= 6; g++) add(`/riddles/grade-${g}`, all.filter((r) => fitsGrade(r, g)).length);
  const day = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((p) => `  <url><loc>${SITE_URL}${p}</loc><lastmod>${day}</lastmod></url>`).join('\n')}
</urlset>`;
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('application/xml').send(xml);
});

function listPage(
  req: Request,
  res: Response,
  opts: { slug: string; title: string; h1: string; intro: string; list: DailyRiddleEntry[] }
) {
  const page = req.params.page ? Number(req.params.page) : 1;
  const pages = Math.max(1, Math.ceil(opts.list.length / PAGE_SIZE));
  if (!Number.isInteger(page) || page < 1 || page > pages || req.params.page === '1') {
    return res.redirect(301, `/riddles/${opts.slug}`);
  }
  const base = `/riddles/${opts.slug}`;
  const slice = sorted(opts.list).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const offset = (page - 1) * PAGE_SIZE;
  const pageNote = page > 1 ? ` (עמוד ${page} מתוך ${pages})` : '';
  const body = `
<p><a href="/riddles">חידות לילדים</a> › ${esc(opts.h1)}</p>
<h1>${esc(opts.h1)}${pageNote}</h1>
<p class="lead">${esc(opts.intro)}</p>
${nav(opts.slug)}
${slice
  .map((r, i) => riddleCard(r, offset + i + 1))
  .map((html, i) => (i === 9 ? html + cta(opts.slug) : html))
  .join('\n')}
${pager(base, page, pages)}
${slice.length > 9 ? '' : cta(opts.slug)}
`;
  send(
    res,
    layout({
      title: `${opts.title}${pageNote}`,
      description: `${opts.intro.slice(0, 120)} ${opts.list.length} חידות עם רמז ותשובה.`,
      path: page === 1 ? base : `${base}/${page}`,
      body,
      current: opts.slug,
    })
  );
}

router.get('/grade-:grade(\\d)/:page(\\d+)?', (req: Request, res: Response, next) => {
  const g = Number(req.params.grade);
  if (g < 1 || g > 6) return next();
  const letter = GRADE_LETTERS[g];
  listPage(req, res, {
    slug: `grade-${g}`,
    title: `חידות לכיתה ${letter} עם תשובות`,
    h1: `חידות לכיתה ${letter}`,
    intro: `חידות חשבון, היגיון ומילים שמתאימות לילדים בכיתה ${letter}. אפשר לתת רמז, ואת התשובה פותחים רק אחרי שניסיתם.`,
    list: publicRiddles().filter((r) => fitsGrade(r, g)),
  });
});

router.get('/:topic/:page(\\d+)?', (req: Request, res: Response, next) => {
  const topic = TOPICS.find((t) => t.slug === req.params.topic);
  if (!topic) return next();
  listPage(req, res, { ...topic, list: publicRiddles().filter(topic.match) });
});

export default router;
