// Draws the profile README cards (GitHub, LeetCode + Codeforces, trophies, activity) as SVGs in cards/.
// LeetCode and Codeforces numbers come from the stats file the website refreshes every hour; GitHub
// numbers come straight from the GitHub API. Anything that fails keeps the last numbers in data/last.json.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'

const USER = 'eshaansingla'
const SITE_STATS = 'https://raw.githubusercontent.com/eshaansingla/eshaansingla.github.io/main/src/assets/stats.json'
const ROOT = new URL('../', import.meta.url)
const LAST = new URL('data/last.json', ROOT)
mkdirSync(new URL('data/', ROOT), { recursive: true })
mkdirSync(new URL('cards/', ROOT), { recursive: true })
const last = existsSync(LAST) ? JSON.parse(readFileSync(LAST, 'utf8')) : {}

async function getJSON(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error(`${url} answered ${r.status}`)
  return r.json()
}

async function gql(query, variables) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (!token) throw new Error('no token')
  const j = await getJSON('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  })
  if (j.errors?.length) throw new Error(j.errors[0].message)
  return j.data
}

async function github() {
  const a = await gql(`query ($u: String!) { user(login: $u) {
    createdAt
    followers { totalCount }
    pullRequests { totalCount }
    issues { totalCount }
    repositories(ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false, first: 100) {
      totalCount
      nodes { stargazerCount languages(first: 12, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } }
    }
    contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
  } }`, { u: USER })
  const u = a.user
  // all-time totals, one contributions window per year since the account was made
  const start = new Date(u.createdAt).getUTCFullYear(), now = new Date()
  const years = []
  for (let y = start; y <= now.getUTCFullYear(); y++) years.push(y)
  const q = years.map((y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y === now.getUTCFullYear() ? now.toISOString() : `${y}-12-31T23:59:59Z`}") { totalCommitContributions restrictedContributionsCount contributionCalendar { totalContributions } }`).join('\n')
  const b = (await gql(`query ($u: String!) { user(login: $u) { ${q} } }`, { u: USER })).user
  let commits = 0, contributions = 0
  for (const y of years) { commits += b[`y${y}`].totalCommitContributions + b[`y${y}`].restrictedContributionsCount; contributions += b[`y${y}`].contributionCalendar.totalContributions }
  console.log('by year:', years.map((y) => `${y} commits ${b[`y${y}`].totalCommitContributions} private ${b[`y${y}`].restrictedContributionsCount} total ${b[`y${y}`].contributionCalendar.totalContributions}`).join('; '))

  const langs = {}
  // notebooks count their saved outputs as code, which swamps everything else, so they are left out
  for (const r of u.repositories.nodes) for (const e of r.languages.edges) {
    if (e.node.name === 'Jupyter Notebook') continue
    const l = (langs[e.node.name] ||= { size: 0, color: e.node.color || '#888' })
    l.size += e.size
  }
  const days = u.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount]))
  return {
    since: u.createdAt.slice(0, 10),
    followers: u.followers.totalCount,
    prs: u.pullRequests.totalCount,
    issues: u.issues.totalCount,
    repos: u.repositories.totalCount,
    stars: u.repositories.nodes.reduce((s, r) => s + r.stargazerCount, 0),
    commits, contributions,
    year: u.contributionsCollection.contributionCalendar.totalContributions,
    languages: Object.entries(langs).sort((x, y) => y[1].size - x[1].size).slice(0, 6).map(([n, v]) => [n, v.size, v.color]),
    days,
  }
}

const data = { ...last }
try { data.gh = await github(); console.log('github: ok') } catch (e) { console.warn(`github: kept last (${e.message})`) }
try {
  const s = await getJSON(SITE_STATS)
  data.lc = s.leetcode; data.cf = s.codeforces
  console.log('leetcode + codeforces: ok')
} catch (e) { console.warn(`leetcode + codeforces: kept last (${e.message})`) }
if (!data.gh || !data.lc || !data.cf) { console.error('missing data and nothing saved to fall back on'); process.exit(1) }
writeFileSync(LAST, JSON.stringify(data, null, 1) + '\n')

// ---------------------------------------------------------------- drawing
const W = 830
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const fmt = (n) => (n == null ? '-' : Number(n).toLocaleString('en-IN'))
const MONO = `'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
const SERIF = `Newsreader, Georgia, 'Times New Roman', serif`
const STYLE = `<style>
  .bg{fill:#fbfaf6}.edge{stroke:#e1dfd6}.t{fill:#121212}.m{fill:#6a675f}.a{fill:#c2410c}.as{stroke:#c2410c}.ts{stroke:#121212}
  .track{fill:#121212;fill-opacity:.08}.c0{fill:#ebe9e1}.c1{fill:#f0c6a8}.c2{fill:#e2915e}.c3{fill:#d0632a}.c4{fill:#c2410c}
  .mono{font-family:${MONO}}.serif{font-family:${SERIF}}
  .up{fill:#2f8f46}.k1{stroke:#f0c6a8}.k3{stroke:#d0632a}.k4{stroke:#c2410c}.cf0{fill:#808080}.cf1{fill:#008000}.cf2{fill:#03a89e}.cf3{fill:#0000ff}.cf4{fill:#aa00aa}.cf5{fill:#ff8c00}.cf6{fill:#ff0000}
  @media (prefers-color-scheme: dark){
    .bg{fill:#191917}.edge{stroke:#33322e}.t{fill:#ecebe4}.m{fill:#9a978e}.a{fill:#ff6a2c}.as{stroke:#ff6a2c}.ts{stroke:#ecebe4}
    .track{fill:#ecebe4;fill-opacity:.1}.c0{fill:#262523}.c1{fill:#5a2a12}.c2{fill:#8f3c14}.c3{fill:#cf5418}.c4{fill:#ff6a2c}.up{fill:#5ccf7a}.k1{stroke:#7a3a18}.k3{stroke:#cf5418}.k4{stroke:#ff6a2c}.cf0{fill:#a3a3a3}.cf1{fill:#4cc95e}.cf2{fill:#2fd3c6}.cf3{fill:#7d96ff}.cf4{fill:#d27ae0}.cf5{fill:#ffa53a}.cf6{fill:#ff6161}
  }
</style>`
const svg = (h, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${h}" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>${STYLE}
<rect class="bg edge" x="0.5" y="0.5" width="${W - 1}" height="${h - 1}" rx="12" stroke-width="1"/>
${body}
</svg>
`
const text = (x, y, s, cls, size, extra = '') => `<text x="${x}" y="${y}" class="${cls}" font-size="${size}" ${extra}>${esc(s)}</text>`
const label = (x, y, s, extra = '') => text(x, y, s.toUpperCase(), 'm mono', 10, `letter-spacing=".06em" ${extra}`)
const head = (x, y, a, b) => `<text x="${x}" y="${y}" class="mono" font-size="11.5"><tspan class="t">${esc(a)}</tspan><tspan class="m"> / ${esc(b)}</tspan></text>`

function streaks(days) {
  let best = 0, run = 0, current = 0
  for (const [, n] of days) { run = n > 0 ? run + 1 : 0; best = Math.max(best, run) }
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i][1] > 0) current++
    else if (i === days.length - 1) continue
    else break
  }
  return { best, current }
}

// ---------- GitHub
function githubCard(g) {
  const { best, current } = streaks(g.days)
  const items = [
    ['contributions', fmt(g.contributions), 'all time'], ['active days', g.days.filter((d) => d[1] > 0).length, 'last year'], ['pull requests', fmt(g.prs)],
    ['this year', fmt(g.year)], ['current streak', current, 'days'], ['longest streak', best, 'days'],
    ['public repos', g.repos], ['stars earned', g.stars], ['followers', g.followers],
  ]
  let b = head(24, 34, 'GitHub', USER)
  items.forEach(([k, v, sub], i) => {
    const x = 24 + (i % 3) * 140, y = 72 + Math.floor(i / 3) * 52
    b += label(x, y, k) + text(x, y + 22, v, 't serif', 21) + (sub ? text(x + String(v).length * 11 + 6, y + 22, sub, 'm mono', 10) : '')
  })
  // languages
  const LX = 470, total = g.languages.reduce((s, l) => s + l[1], 0) || 1
  b += `<line x1="${LX - 22}" y1="24" x2="${LX - 22}" y2="196" class="edge" stroke-width="1"/>`
  b += label(LX, 34, 'languages, by code size')
  let x = LX
  const BW = W - 24 - LX
  b += `<g><clipPath id="lb"><rect x="${LX}" y="48" width="${BW}" height="8" rx="4"/></clipPath><g clip-path="url(#lb)">`
  for (const [, size, color] of g.languages) { const w = (size / total) * BW; b += `<rect x="${x}" y="48" width="${w + 0.5}" height="8" fill="${color}"/>`; x += w }
  b += `</g></g>`
  g.languages.forEach(([n, size, color], i) => {
    const cx = LX + (i % 2) * (BW / 2), cy = 82 + Math.floor(i / 2) * 26
    const nm = n === 'Jupyter Notebook' ? 'Jupyter' : n.length > 12 ? n.slice(0, 11) + '…' : n
    b += `<circle cx="${cx + 5}" cy="${cy - 4}" r="5" fill="${color}"/>` + text(cx + 16, cy, nm, 't mono', 12) + text(cx + BW / 2 - 14, cy, `${((size / total) * 100).toFixed(1)}%`, 'm mono', 11, 'text-anchor="end"')
  })
  b += text(W - 24, 200, `on GitHub since ${new Date(g.since).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`, 'm mono', 10, 'text-anchor="end"')
  return svg(216, b, `GitHub stats for ${USER}`)
}

// ---------- LeetCode + Codeforces
const CF_BANDS = [[0, 1200, '#808080'], [1200, 1400, '#008000'], [1400, 1600, '#03a89e'], [1600, 1900, '#0000ff'], [1900, 2100, '#aa00aa'], [2100, 2400, '#ff8c00'], [2400, 4000, '#ff0000']]
const cfBand = (r) => Math.max(0, CF_BANDS.findIndex(([a, b]) => r >= a && r < b))

function cpCard(lc, cf) {
  const H = 236
  let b = ''
  // LeetCode, left half
  b += head(24, 34, 'LeetCode', USER)
  b += text(24, 82, lc.rating, 't serif', 42) + text(24, 102, `contest rating, top ${lc.top}`, 'm mono', 11)
  const R = 34, C = 2 * Math.PI * R, cx = 340, cy = 74
  const segs = [[lc.easy, 'k1'], [lc.medium, 'k3'], [lc.hard, 'k4']]
  const all = (lc.totalEasy + lc.totalMedium + lc.totalHard) || lc.solved
  b += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" class="edge" stroke-width="7"/>`
  let off = 0
  for (const [n, c] of segs) {
    const len = (n / all) * C
    b += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" class="${c}" stroke-width="7" stroke-dasharray="${Math.max(0, len - 1.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 ${cx} ${cy})"/>`
    off += len
  }
  b += text(cx, cy + 3, lc.solved, 't serif', 19, 'text-anchor="middle"') + text(cx, cy + 17, 'solved', 'm mono', 9, 'text-anchor="middle"')
  const rows = [['Easy', lc.easy, lc.totalEasy, 'c1'], ['Medium', lc.medium, lc.totalMedium, 'c3'], ['Hard', lc.hard, lc.totalHard, 'c4']]
  rows.forEach(([k, n, of, c], i) => {
    const y = 136 + i * 20
    b += text(24, y, k, 't mono', 11) + `<rect x="86" y="${y - 7}" width="200" height="6" class="track"/><rect x="86" y="${y - 7}" width="${of ? (n / of) * 200 : 0}" height="6" class="${c}"/>` + text(380, y, `${n} / ${fmt(of)}`, 'm mono', 11, 'text-anchor="end"')
  })
  const lcFoot = [`rank ${fmt(lc.ranking)}`, `${lc.acceptance}% acceptance`, `${lc.contests} contest${lc.contests === 1 ? '' : 's'}`]
  b += text(24, 216, lcFoot.join(',  '), 'm mono', 10.5)

  // divider
  b += `<line x1="414" y1="24" x2="414" y2="${H - 24}" class="edge" stroke-width="1"/>`

  // Codeforces, right half
  const X = 440
  b += head(X, 34, 'Codeforces', 'EshaanSingla')
  b += text(X, 82, cf.rating, `serif cf${cfBand(cf.rating)}`, 42) + text(X, 102, `${cf.rank}, max ${cf.maxRating}`, 'm mono', 11)
  b += text(W - 24, 64, `${fmt(cf.solved)} solved`, 't mono', 12, 'text-anchor="end"') + text(W - 24, 84, `${cf.contests} rated rounds`, 't mono', 12, 'text-anchor="end"')
  // rating line with rank bands
  const hist = cf.history || []
  if (hist.length) {
    const gx = X, gy = 122, gw = W - 24 - X, gh = 64
    const rs = hist.map((h) => h.rating), lo = Math.min(...rs) - 80, hi = Math.max(...rs) + 80
    const y = (r) => gy + gh - ((r - lo) / (hi - lo)) * gh
    const x = (i) => (hist.length === 1 ? gx + gw / 2 : gx + 4 + (i / (hist.length - 1)) * (gw - 8))
    CF_BANDS.forEach(([a2, b2], k) => { if (b2 > lo && a2 < hi) b += `<rect x="${gx}" y="${y(Math.min(b2, hi))}" width="${gw}" height="${y(Math.max(a2, lo)) - y(Math.min(b2, hi))}" class="cf${k}" fill-opacity=".14"/>` })
    b += `<polyline points="${hist.map((h, i) => `${x(i)},${y(h.rating)}`).join(' ')}" fill="none" class="ts" stroke-width="1.6" stroke-linejoin="round"/>`
    hist.forEach((h, i) => { b += `<circle cx="${x(i)}" cy="${y(h.rating)}" r="${i === hist.length - 1 ? 3.4 : 2.3}" class="${i === hist.length - 1 ? 'a' : 'bg'} ts" stroke-width="1.2"/>` })
  }
  const cfFoot = [`best rank ${fmt(cf.bestRank)}`, `best gain +${cf.bestGain}`, `hardest ${cf.hardest}`]
  b += text(X, 216, cfFoot.join(',  '), 'm mono', 10.5)
  return svg(H, b, `LeetCode and Codeforces stats for ${USER}`)
}

// ---------- trophies
const RANKS = ['C', 'B', 'A', 'AA', 'AAA', 'S', 'SS', 'SSS']
function rankOf(v, steps) { let r = -1; steps.forEach((s, i) => { if (v >= s) r = i }); return r }
function trophiesCard(g, lc, cf) {
  const years = Math.max(0, (Date.now() - new Date(g.since)) / (365.25 * 864e5))
  const list = [
    ['Contributions', g.contributions, [1, 100, 500, 1000, 2500, 5000, 10000, 20000]],
    // private work only shows up as a total, so commits can't be counted fairly; active days can
    ['Active days', g.days.filter((d) => d[1] > 0).length, [1, 30, 60, 120, 180, 240, 300, 350], `${g.days.filter((d) => d[1] > 0).length} of 365`],
    ['Repositories', g.repos, [1, 5, 10, 20, 30, 50, 80, 120]],
    ['Pull Requests', g.prs, [1, 5, 10, 25, 50, 100, 200, 500]],
    ['Experience', Math.floor(years * 10) / 10, [0.1, 0.5, 1, 2, 3, 5, 8, 10], `${Math.floor(years * 10) / 10} yrs`],
    ['LeetCode', lc.solved, [10, 50, 100, 250, 400, 600, 900, 1500], `${lc.solved} solved`],
    ['Contest rating', lc.rating, [1300, 1400, 1500, 1600, 1750, 1900, 2100, 2300], `${lc.rating} LC`],
    ['Codeforces', cf.rating, [800, 1000, 1200, 1300, 1400, 1600, 1900, 2100], `${cf.rating} CF`],
  ]
  const cw = (W - 48) / list.length
  let b = ''
  list.forEach(([name, v, steps, shown], i) => {
    const r = rankOf(v, steps), x = 24 + i * cw + cw / 2
    const lit = r >= 0
    const cls = !lit ? 'm' : r >= 5 ? 'a' : 't'
    // cup
    b += `<g transform="translate(${x - 15} 26)" class="${lit ? (r >= 5 ? 'as' : 'ts') : 'edge'}" fill="none" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" ${lit ? '' : 'stroke-opacity=".9"'}>
      <path d="M7 2h16v9a8 8 0 0 1-16 0z"/><path d="M7 5H2.5a4.5 4.5 0 0 0 4.8 6.4M23 5h4.5a4.5 4.5 0 0 1-4.8 6.4"/><path d="M15 19v5M9 28h12M11 24h8"/>
    </g>`
    b += text(x, 80, lit ? RANKS[r] : '-', `${cls} serif`, 20, 'text-anchor="middle"')
    b += text(x, 100, name, 't mono', 10.5, 'text-anchor="middle"')
    b += text(x, 116, shown || fmt(v), 'm mono', 10, 'text-anchor="middle"')
  })
  return svg(136, b, `Trophies for ${USER}`)
}

// ---------- activity heatmap
function activityCard(g) {
  const days = g.days
  const first = new Date(`${days[0][0]}T00:00:00Z`).getUTCDay()
  const cells = [...Array(first).fill(null), ...days]
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  const nz = days.map((d) => d[1]).filter((n) => n > 0).sort((a, b) => a - b)
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(nz.length * p))] || 1
  const lv = [q(0.25), q(0.5), q(0.75)]
  const level = (n) => (n <= 0 ? 0 : n <= lv[0] ? 1 : n <= lv[1] ? 2 : n <= lv[2] ? 3 : 4)
  const LEFT = 52, TOP = 72, gap = 3
  const cell = Math.min(12, (W - 24 - LEFT) / weeks.length - gap)
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const busiest = days.reduce((a, d) => (d[1] > a[1] ? d : a), ['', 0])
  let b = head(24, 34, 'Contributions', 'last 12 months')
  b += text(W - 24, 34, `${fmt(g.year)} in the last year,  busiest day ${busiest[1]}`, 'm mono', 11, 'text-anchor="end"')
  let lastM = -1
  weeks.forEach((col, wi) => {
    const d = col.find(Boolean)
    if (d) {
      const m = new Date(`${d[0]}T00:00:00Z`).getUTCMonth()
      if (m !== lastM && wi < weeks.length - 2 && wi > 0) b += text(LEFT + wi * (cell + gap), TOP - 10, MON[m], 'm mono', 10)
      lastM = m
    }
    col.forEach((day, di) => {
      if (day) b += `<rect x="${(LEFT + wi * (cell + gap)).toFixed(1)}" y="${TOP + di * (cell + gap)}" width="${cell.toFixed(1)}" height="${cell.toFixed(1)}" rx="2" class="c${level(day[1])}"><title>${day[1]} on ${day[0]}</title></rect>`
    })
  })
  ;['Mon', 'Wed', 'Fri'].forEach((d, i) => { b += text(24, TOP + (1 + i * 2) * (cell + gap) + cell - 2, d, 'm mono', 9.5) })
  const ly = TOP + 7 * (cell + gap) + 18
  b += text(W - 24 - 5 * 15 - 36, ly, 'less', 'm mono', 10, 'text-anchor="end"')
  for (let i = 0; i < 5; i++) b += `<rect x="${W - 24 - 30 - (5 - i) * 15}" y="${ly - 9}" width="11" height="11" rx="2" class="c${i}"/>`
  b += text(W - 24, ly, 'more', 'm mono', 10, 'text-anchor="end"')
  return svg(ly + 20, b, `GitHub contributions for ${USER}`)
}

const out = {
  'github.svg': githubCard(data.gh),
  'cp.svg': cpCard(data.lc, data.cf),
  'trophies.svg': trophiesCard(data.gh, data.lc, data.cf),
  'activity.svg': activityCard(data.gh),
}
for (const [f, s] of Object.entries(out)) writeFileSync(new URL(`cards/${f}`, ROOT), s)
console.log('cards written')
