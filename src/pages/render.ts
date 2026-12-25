import type { Content } from '../content/en';
import {
  type Cut,
  CUTS,
  BY_HEM,
  CUT_NAMES,
  isCut,
  LEGS,
  measure,
  raw,
  WAISTS,
  WEIGHTS,
} from '../state/cuts';

export type Page = 'home' | Cut | 'mill' | 'care' | 'order' | 'lost';
export const FILES: Record<Page, string> = {
  home: 'index.html',
  straight: 'straight.html',
  taper: 'taper.html',
  wide: 'wide.html',
  mill: 'mill.html',
  care: 'care.html',
  order: 'order.html',
  lost: '404.html',
};

interface Context {
  readonly t: Content;
  readonly page: Page;
  /** From this file to the site root. */
  readonly root: string;
}
const link = (page: Page): string => (page === 'home' ? './' : FILES[page]);

const RIVET = '<i class="stud" aria-hidden="true"></i>';
const patch = (href: string, text: string, extra = ''): string =>
  `<a class="patch ${extra}" href="${href}">${RIVET}<span>${text}</span></a>`;
const press = (text: string, attrs: string, extra = ''): string =>
  `<button class="patch ${extra}" ${attrs}>${RIVET}<span>${text}</span></button>`;

function swap({ t, page }: Context): string {
  const ru = t.lang === 'ru';
  const file = page === 'home' ? '' : FILES[page];
  return `<a class="lang" data-lang href="${ru ? '../' : 'ru/'}${file}?lang=${t.other.lang}" lang="${t.other.lang}" hreflang="${t.other.lang}" aria-label="${t.other.short}: ${t.other.name}">${t.other.short}</a>`;
}

/** The switch of the sound is a thread: slack stitches lie flat, a tight one trembles. */
const THREAD = `<svg class="horn" viewBox="0 0 12 20" aria-hidden="true"><path d="M1 7h3l6-5v16l-6-5H1z"/></svg><svg class="thread" viewBox="0 0 32 20" aria-hidden="true"><path d="M1 10h3l3-7 4 14 4-11 4 8 4-10 3 6h5"/></svg>`;

function header(c: Context): string {
  const { t, page } = c;
  const items: readonly [string, string, Page | null][] = [
    [link('home') + '#straight', t.nav.cuts, null],
    [link('mill'), t.nav.mill, 'mill'],
    [link('care'), t.nav.care, 'care'],
    [link('order'), t.nav.order, 'order'],
  ];
  return `<header class="top">
<a class="skip" href="${link('straight')}">${t.nav.skip}</a>
<a class="brand" href="${link('home')}" aria-label="${t.nav.home}">Slow Fade</a>
<div class="tools"><button type="button" class="hear" data-sound aria-pressed="false" aria-label="${t.nav.sound}"><span>${t.nav.sound}</span>${THREAD}</button>${swap(c)}${isCut(page) ? `<a class="line start" href="${link('order')}" data-pairs>${t.nav.order}</a>` : `<a class="line start" href="${link('straight')}">${t.nav.start}</a>`}
<button type="button" class="line ripper" aria-haspopup="dialog" data-menu>${t.nav.menu}</button></div>
</header>
<dialog class="seam" aria-label="${t.nav.label}">
<canvas class="rip" aria-hidden="true"></canvas>
<div class="lining"><nav><ul>${items
    .map(
      ([href, text, own]) =>
        `<li data-tag><a href="${href}"${own === page ? ' aria-current="page"' : ''}>${text}</a></li>`,
    )
    .join('')}</ul></nav>
<div class="small" data-tag>${swap(c)}
<button type="button" class="line" data-close>${t.nav.close}</button></div></div>
</dialog>`;
}

const footer = ({ t, page }: Context): string => `<footer class="foot">
<p>${t.foot.about}</p><p class="small-print">${t.foot.demo}</p><p class="said" role="status" data-said></p>
<div class="wear"><button type="button" class="line" data-fresh>${t.foot.fresh}</button>
<button type="button" class="line" data-stop data-on="${t.foot.resume}" data-off="${t.foot.stop}" aria-pressed="false">${t.foot.stop}</button>
${page === 'home' || isCut(page) ? `<button type="button" class="line" data-pace data-on="${t.nav.walkOff}" data-off="${t.nav.walkOn}" aria-pressed="false">${t.nav.walkOn}</button>` : ''}
<a class="line" href="${link('care')}">${t.nav.care}</a></div>
<div class="ask" hidden><p>${t.foot.ask}</p><button type="button" class="line" data-keep>${t.foot.keep}</button> <button type="button" class="line" data-raw>${t.foot.raw}</button></div>
</footer>`;

const still = (name: string, alt: string, eager = false): string =>
  `<figure class="still"><img src="/stills/${name}.webp" alt="${alt}" width="1440" height="900"${eager ? '' : ' loading="lazy"'} decoding="async"></figure>`;

const options = (name: string, values: readonly number[], chosen: number): string =>
  values
    .map(
      (v) =>
        `<label class="size"><input type="radio" name="${name}" value="${v}"${v === chosen ? ' checked' : ''}><span>${v}</span></label>`,
    )
    .join('');

function home(c: Context): string {
  const { t } = c;
  return `<main id="main">
<section class="hero" id="cloth" data-at="cloth">
<h1><span>Slow</span> <span>Fade</span></h1>
<p class="woven-size" data-woven aria-hidden="true" hidden>32 × 32</p>
<div class="under"><p class="lead tape">${t.hero.lead}</p>
<p class="hint tape" role="status" data-hint data-touch="${t.hero.rubTouch}" data-marked="${t.hero.marked}" data-back="${t.hero.back}">${t.hero.rub}</p></div>
<div class="rub" data-rub aria-hidden="true"></div>
</section>
<section class="walk" id="walk" aria-label="${t.walk.title}">
<p class="vh">${t.walk.alt}</p>
${t.walk.stops
  .map(
    (
      s,
      i,
    ) => `<article class="stop s${i}" data-at="m${s.months}"${s.months >= 18 ? ' data-stay' : ''}><div class="words${s.months === 18 ? ' tape' : ''}">
<p class="month"><b>${s.months}</b> ${t.walk.unit(s.months)}</p><h2>${s.title}</h2><p>${s.text}</p></div>${still(`m${s.months}`, '')}</article>`,
  )
  .join('')}
<p class="glass tape" data-glass>${t.walk.near}</p>
</section>
<section class="stop why" id="why" data-at="why"><div class="words tape"><h2>${t.why.title}</h2><p>${t.why.text}</p><p><a class="line" href="${link('mill')}">${t.why.link}</a></p></div>${still('thread', t.why.alt)}</section>
<section class="stop cuts" id="cuts" data-at="cuts" data-stay aria-label="${t.cuts.title}">
<div class="pull" data-pull aria-hidden="true"></div>
<div class="words"><div class="racks">
${BY_HEM.map(
  (
    k,
  ) => `<article class="cut${k === 'straight' ? ' on' : ''}" id="${k}" data-cut="${k}" tabindex="-1"><h2>${t.cuts.names[k]}</h2><p>${t.cuts.texts[k]}</p>
<p class="price">${t.cuts.from(CUTS[k].price)}</p>${patch(link(k), t.cuts.look[k])}${still(k, t.cuts.alts[k])}</article>`,
).join('')}
</div><label class="hem"><span>${t.cuts.pull}</span><output data-hem>${t.cuts.hem(CUTS.straight.hem)}</output><input type="range" min="0" max="2" step="0.01" value="1" data-hems></label></div>
</section>
<section class="stop inside" id="inside" data-at="label"><div class="words tape"><h2>${t.label.title}</h2><p data-label-text data-none="${t.label.none}">${t.label.text}</p>
<fieldset><legend>${t.label.waist}</legend><div class="sizes">${options('w', WAISTS, 32)}</div></fieldset>
<fieldset><legend>${t.label.leg}</legend><div class="sizes">${options('l', LEGS, 32)}</div></fieldset>
${patch(link('straight'), t.label.start, 'go')}</div>${still(t.lang === 'ru' ? 'label-ru' : 'label', t.label.alt)}</section>
</main>`;
}

/** Pages that are drawn on from edge to edge. The others have no canvas that could lie over a button. */
const DRAWN: readonly string[] = ['home', 'mill', 'lost'];
const WORLD = '<canvas id="world" aria-hidden="true"></canvas>';

function pair(c: Context, cut: Cut): string {
  const { t } = c;
  const p = t.pair;
  const soaked = measure(cut, 32, 32);
  const sewn = raw(soaked);
  const cell = (v: number): string =>
    t.lang === 'ru' ? v.toFixed(1).replace('.', ',') : v.toFixed(1);
  const rows = Object.entries(p.rows) as [keyof typeof p.rows, string][];
  return `<main id="main" class="pair" data-cut="${cut}">
<div class="fitting">${WORLD}${still(cut, t.cuts.alts[cut], true)}
<div class="turn" data-turn role="slider" tabindex="0" aria-label="${p.turnLabel}" aria-valuemin="0" aria-valuemax="360" aria-valuenow="0"><span class="tape">${p.turn}</span></div>
<label class="months tape"><span>${p.worn} <output data-months>${p.months(0)}</output></span><input type="range" min="0" max="24" step="1" value="0" data-worn></label></div>
<div class="sheet"><nav class="tabs" aria-label="${t.nav.cuts}">${CUT_NAMES.map((k) => `<a href="${link(k)}"${k === cut ? ' aria-current="page"' : ''}>${t.cuts.names[k]}</a>`).join('')}</nav>
<h1>${t.cuts.names[cut]}</h1><p class="lead">${t.cuts.texts[cut]}</p>
<form class="choose" novalidate>
<fieldset><legend>${p.cloth}</legend><div class="weights">${WEIGHTS.map((w) => `<label class="weight"><input type="radio" name="oz" value="${w}"${w === 14 ? ' checked' : ''}><span><b>${p.weights[w].name}</b> ${p.weights[w].text}</span></label>`).join('')}</div></fieldset>
<fieldset><legend>${p.waist}</legend><div class="sizes">${options('w', WAISTS, 32)}</div></fieldset>
<fieldset><legend>${p.leg}</legend><div class="sizes">${options('l', LEGS, 32)}</div></fieldset>
<div class="gone" hidden><p role="status" data-gone></p><div class="field"><label for="tell">${p.email}</label><input id="tell" type="email" autocomplete="email" aria-describedby="tell-e"><p class="error" id="tell-e" role="alert"></p></div>${press(p.tell, 'type="button" data-tell')}</div>
<div class="have" hidden><p data-have></p>${patch(link('order'), t.nav.order)}</div>
<div class="into">${press(p.add(CUTS[cut].price), 'type="submit" data-add')}
<p class="after" role="status" data-after></p></div>
<p class="soak">${p.soak}</p>
<noscript><p>${p.noscript}</p></noscript>
</form>
<details class="own"><summary>${p.compare}</summary><p>${p.compareText}</p><div class="fields">${(['waist', 'thigh', 'leg'] as const).map((k) => `<div class="field"><label for="own-${k}">${p.own[k]}</label><input id="own-${k}" inputmode="decimal" data-own="${k}" aria-describedby="advice"></div>`).join('')}</div><p id="advice" role="status" data-advice></p></details>
<details class="all" open><summary>${p.measures}</summary><table><thead><tr><th scope="col">${p.laid}</th><th scope="col">${p.sewn}</th><th scope="col">${p.soaked}</th></tr></thead><tbody>${rows.map(([k, name]) => `<tr data-row="${k}"><th scope="row">${name}</th><td>${cell(sewn[k])}</td><td>${cell(soaked[k])}</td></tr>`).join('')}</tbody></table></details>
</div></main>`;
}

const mill = (c: Context): string => {
  const { t } = c;
  return `<main id="main" class="mill"><div class="words tape"><h1>${t.mill.title}</h1><p>${t.mill.text}</p>
<label class="dips"><span>${t.mill.dips}</span><output data-dips>${t.mill.count(12)}</output><input type="range" min="1" max="12" step="1" value="12" data-vat></label>
<p class="note" role="status" data-note>${t.mill.notes.at(-1) ?? ''}</p>
<canvas class="swatches" role="img" aria-label="${t.mill.swatches}" data-swatches width="640" height="120"></canvas>
<p class="caption">${t.mill.swatches}</p>
${patch(link('straight'), t.mill.start)}</div>${still('thread', t.mill.alt, true)}</main>`;
};

/** Signs from a care label, drawn for these seven lines. */
const TUB = '<path d="M5 15l5 25h28l5-25M5 19q5 5 10 0t10 0 10 0 8 0"/>';
const CARE = [
  `${TUB}<text x="24" y="36">40</text>`,
  `${TUB}<path d="M24 26v5l4 3"/><circle cx="24" cy="31" r="7"/>`,
  `${TUB}<text x="24" y="36">30</text><path d="M10 45h28"/>`,
  '<path d="M7 7h34v34H7zM7 9q17 17 34 0"/>',
  '<path d="M7 24v-8q0-4 4-4h26q4 0 4 4v8M4 24h7v8h26v-8h7v14H4zM9 38v4M39 38v4"/><path d="M8 6l32 38" class="no"/>',
  '<path d="M41 7L13 35M37 7q4 0 4 4l-4 4M13 35l-5 6 7-4M37 11q-16-8-20 2t-9 6 4 9"/>',
  '<path d="M6 16l18-8 18 8v20l-18 8-18-8zM6 16l18 8 18-8M24 24v20"/><path d="M15 12l18 8"/>',
] as const;

const care = ({ t }: Context): string =>
  `<main id="main" class="page care"><div class="lead-in"><h1>${t.care.title}</h1><p class="lead">${t.care.lead}</p>${patch(link('straight'), t.nav.start)}</div><dl class="ticket">${t.care.rows.map(([a, b], i) => `<div><dt><svg viewBox="0 0 48 48" aria-hidden="true">${CARE[i] ?? ''}</svg>${a ?? ''}</dt><dd>${b ?? ''}</dd></div>`).join('')}</dl></main>`;

const order = ({ t }: Context): string => {
  const o = t.order;
  const field = (id: 'name' | 'email' | 'address', attrs: string): string =>
    `<div class="field"><label for="${id}">${o[id]}</label><input id="${id}" name="${id}" ${attrs} aria-describedby="${id}-e" required><p class="error" id="${id}-e" role="alert"></p></div>`;
  return `<main id="main" class="page order"><h1>${o.title}</h1>
<div class="empty"><p class="lead">${o.empty}</p>${patch(link('straight'), o.look)}<noscript><p>${o.noscript}</p></noscript></div>
<div class="full" hidden><ul class="lines"></ul><dl class="sum"></dl>
<form novalidate>${field('name', 'autocomplete="name"')}${field('email', 'type="email" autocomplete="email"')}${field('address', 'autocomplete="street-address"')}
<p class="error" role="alert" data-pay-error></p><p class="demo">${o.demo}</p>
${press(o.pay(0), 'type="submit" data-pay')}
<details><summary>${o.controls}</summary><label class="check"><input type="checkbox" data-decline><span>${o.decline}</span></label></details></form></div>
<div class="done" hidden tabindex="-1"><h2>${o.doneTitle}</h2><p class="lead" data-mine-line hidden>32 × 32</p><p>${o.done}</p>${patch(link('home'), o.again)}<p><a class="line" href="${link('straight')}">${t.mine.other}</a></p></div></main>`;
};

const lost = ({ t }: Context): string =>
  `<main id="main" class="lost"><div class="hole" data-hole></div><div class="words tape"><h1>${t.lost.title}</h1><p>${t.lost.text}</p><p class="how" role="status" data-how data-done="${t.lost.done}">${t.lost.how}</p><p class="acts"><button type="button" class="line" data-lay>${t.lost.button}</button> <a class="line" href="./">${t.lost.home}</a></p></div></main>`;

function body(c: Context): string {
  switch (c.page) {
    case 'home':
      return home(c);
    case 'mill':
      return mill(c);
    case 'care':
      return care(c);
    case 'order':
      return order(c);
    case 'lost':
      return lost(c);
    default:
      return pair(c, c.page);
  }
}

const ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Cpath fill='%23101a33' d='M0 0h32v32H0z'/%3E%3Cpath fill='%23eef0f2' d='M0 0h11v32H0z'/%3E%3Cpath fill='%23c8201c' d='M5 0h3v32H5z'/%3E%3Cpath stroke='%23c8862a' stroke-width='2.6' stroke-dasharray='5 3' d='M17 0v32'/%3E%3C/svg%3E";

/** A roll that was given up, because a page came late or a finger was quicker, is no news to anybody. */
const ROLL = `for(const n of['pageswap','pagereveal'])addEventListener(n,({viewTransition:v})=>{if(v)for(const k of['ready','finished','updateCallbackDone'])v[k].catch(()=>{})})`;

/** A button pressed before the scripts are here is pressed once more when they are. */
const EAGER = `addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!document.documentElement.classList.contains('able')){e.preventDefault();window.early=b}},true)`;

/** Messengers do not open a relative address. */
const COVER = 'https://samandarmansurkhodjaev2713.github.io/slow-fade/cover.jpg';

/** Chooses the language before anything is drawn. The address always wins over the stored choice. */
const ROUTE = `(()=>{const d=document.documentElement;d.classList.add('js');try{const q=new URLSearchParams(location.search).get('lang'),k='slow-fade:lang';if(q){localStorage.setItem(k,q);return}const w=localStorage.getItem(k)||(navigator.language||'').slice(0,2);if(d.lang==='en'&&w==='ru'&&!sessionStorage.getItem(k)){sessionStorage.setItem(k,'1');location.replace(new URL('ru/'+(location.pathname.split('/').pop()||''),location.href).href+location.hash)}}catch{}})()`;

/**
 * Whatever address is wrong, the host answers with the page at the root, and from a deeper address none
 * of its files are found. So it moves to its own address first, in the language of the wrong one.
 */
const ASTRAY = `(()=>{const l=location,p=l.pathname;if(p.endsWith('/404.html'))return;const h=l.hostname.endsWith('.github.io')?p.split('/',2).join('/')+'/':'/',r=p.slice(h.length),ru=r==='ru'||r.startsWith('ru/');if(ru||r.includes('/')){document.documentElement.style.background='#0d152b';try{sessionStorage.setItem('slow-fade:lang','1')}catch{}l.replace(h+(ru?'ru/':'')+'404.html')}})()`;

export function render(template: string, t: Content, page: Page): string {
  const root = t.lang === 'ru' ? '../' : './';
  const c: Context = { t, page, root };
  const file = page === 'home' ? '' : FILES[page];
  const twin = t.lang === 'ru' ? `../${file}` : `ru/${file}`;
  const dark = DRAWN.includes(page);
  // the first thing the browser paints, before any style has come, is already the colour of the page
  // and the roll from page to page has to be asked for by then, or the browser gives it up
  const first = `${dark ? '<meta name="color-scheme" content="dark">' : ''}<style>${dark ? 'html{background:#0d152b}' : ''}@media(prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}</style>`;
  const head = `<meta charset="utf-8">${first}<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${t.titles[page]}</title><meta name="description" content="${t.description}"><meta name="theme-color" content="${dark ? '#0d152b' : '#e6e9ed'}">
<meta property="og:title" content="${t.titles[page]}"><meta property="og:description" content="${t.description}"><meta property="og:type" content="website"><meta property="og:image" content="${COVER}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${COVER}">
<link rel="icon" href="${ICON}"><link rel="alternate" vite-ignore hreflang="${t.other.lang}" href="${twin || './'}">
<link rel="preload" href="/fonts/${t.lang === 'ru' ? 'franklin-c' : 'franklin'}.woff2" as="font" type="font/woff2" crossorigin>
<script>${page === 'lost' && t.lang === 'en' ? ASTRAY + ';' : ''}${ROUTE};${ROLL};${EAGER}</script>`;
  const html = `<a id="top"></a>${header(c)}${DRAWN.includes(page) ? WORLD : ''}${body(c)}${page === 'lost' ? '' : footer(c)}<i class="bolt" aria-hidden="true"></i>`;
  return template
    .replace('<html>', `<html lang="${t.lang}" data-page="${page}">`)
    .replace('<!--head-->', head)
    .replace('<!--body-->', html);
}
