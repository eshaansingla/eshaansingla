// Refreshes data/stats.json with live LeetCode, Codeforces and GitHub numbers for the profile cards.
// Run by .github/workflows/stats.yml on a schedule. Every source (and every part of one) that fails
// keeps its last values, so an outage never breaks the site. The file only changes when a number does.
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs'

const FILE = new URL('../data/stats.json', import.meta.url)
const LC_USER = 'eshaansingla'
const CF_USER = 'EshaanSingla'
const GH_USER = 'eshaansingla'
const today = new Date().toISOString().slice(0, 10)
const old = JSON.parse(readFileSync(FILE, 'utf8'))
const title = (s) => (s ? s.replace(/\b\w/g, (c) => c.toUpperCase()) : s)
const day = (sec) => new Date(sec * 1000).toISOString().slice(0, 10)

async function getJSON(url, init) {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(25000) })
  if (!r.ok) throw new Error(`${url} answered ${r.status}`)
  return r.json()
}
// run one part; on failure keep what we had
async function part(name, fn, fallback) {
  try { return await fn() } catch (e) { console.warn(`  ${name}: kept last (${e.message})`); return fallback }
}

// ---------- LeetCode ----------
async function lcQuery(query, variables = { u: LC_USER }) {
  const j = await getJSON('https://leetcode.com/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', referer: `https://leetcode.com/u/${LC_USER}/`, 'user-agent': 'Mozilla/5.0 (portfolio stats)' },
    body: JSON.stringify({ query, variables }),
  })
  if (j.errors?.length) throw new Error(j.errors[0].message)
  return j.data
}

async function leetcode() {
  const o = old.leetcode || {}
  const base = await lcQuery(`query ($u: String!) {
    allQuestionsCount { difficulty count }
    matchedUser(username: $u) {
      profile { ranking }
      submitStatsGlobal { acSubmissionNum { difficulty count submissions } totalSubmissionNum { difficulty count submissions } }
    }
  }`)
  const m = base.matchedUser
  if (!m) throw new Error('LeetCode returned no user')
  const ac = Object.fromEntries(m.submitStatsGlobal.acSubmissionNum.map((x) => [x.difficulty.toLowerCase(), x]))
  const tot = Object.fromEntries(m.submitStatsGlobal.totalSubmissionNum.map((x) => [x.difficulty.toLowerCase(), x]))
  const all = Object.fromEntries(base.allQuestionsCount.map((x) => [x.difficulty.toLowerCase(), x.count]))
  const out = {
    solved: ac.all.count, easy: ac.easy.count, medium: ac.medium.count, hard: ac.hard.count,
    totalEasy: all.easy, totalMedium: all.medium, totalHard: all.hard,
    acceptance: tot.all.submissions ? Math.round((ac.all.submissions / tot.all.submissions) * 1000) / 10 : o.acceptance,
    ranking: m.profile?.ranking ?? o.ranking,
  }

  Object.assign(out, await part('contests', async () => {
    const d = await lcQuery(`query ($u: String!) {
      userContestRanking(username: $u) { rating topPercentage attendedContestsCount globalRanking totalParticipants badge { name } }
      userContestRankingHistory(username: $u) { attended rating ranking problemsSolved totalProblems finishTimeInSeconds contest { title startTime } }
    }`)
    const c = d.userContestRanking
    const hist = (d.userContestRankingHistory || []).filter((h) => h.attended)
    let prev = 1500
    const history = hist.map((h) => {
      const r = { name: h.contest.title, date: day(h.contest.startTime), rank: h.ranking, solved: h.problemsSolved, of: h.totalProblems, rating: Math.round(h.rating), delta: Math.round(h.rating - prev) }
      prev = h.rating
      return r
    })
    return {
      rating: c ? Math.round(c.rating) : o.rating,
      top: c ? `${Math.round(c.topPercentage * 10) / 10}%` : o.top,
      contests: c ? c.attendedContestsCount : o.contests,
      contestRank: c?.globalRanking ?? o.contestRank,
      contestPool: c?.totalParticipants ?? o.contestPool,
      badge: c?.badge?.name ?? null,
      maxRating: history.length ? Math.max(...history.map((h) => h.rating)) : o.maxRating ?? o.rating,
      bestRank: history.length ? Math.min(...history.map((h) => h.rank)) : o.bestRank ?? null,
      history: history.slice(-30),
    }
  }, { rating: o.rating, top: o.top, contests: o.contests, contestRank: o.contestRank, contestPool: o.contestPool, badge: o.badge, maxRating: o.maxRating, bestRank: o.bestRank, history: o.history }))

  Object.assign(out, await part('profile detail', async () => {
    const d = await lcQuery(`query ($u: String!) {
      matchedUser(username: $u) {
        languageProblemCount { languageName problemsSolved }
        tagProblemCounts { advanced { tagName problemsSolved } intermediate { tagName problemsSolved } fundamental { tagName problemsSolved } }
        problemsSolvedBeatsStats { difficulty percentage }
        badges { displayName }
      }
    }`)
    const u = d.matchedUser
    const tags = [...u.tagProblemCounts.advanced, ...u.tagProblemCounts.intermediate, ...u.tagProblemCounts.fundamental]
      .sort((a, b) => b.problemsSolved - a.problemsSolved).slice(0, 8).map((t) => [t.tagName, t.problemsSolved])
    const beats = Object.fromEntries((u.problemsSolvedBeatsStats || []).filter((x) => x.percentage != null).map((x) => [x.difficulty.toLowerCase(), Math.round(x.percentage * 10) / 10]))
    return {
      languages: u.languageProblemCount.sort((a, b) => b.problemsSolved - a.problemsSolved).slice(0, 4).map((l) => [l.languageName, l.problemsSolved]),
      tags, beats, badges: (u.badges || []).length,
    }
  }, { languages: o.languages, tags: o.tags, beats: o.beats, badges: o.badges }))

  Object.assign(out, await part('calendar', async () => {
    const d = await lcQuery(`query ($u: String!) { matchedUser(username: $u) { userCalendar { streak totalActiveDays submissionCalendar } } }`)
    const cal = d.matchedUser.userCalendar
    const subs = JSON.parse(cal.submissionCalendar || '{}')
    const since = Date.now() / 1000 - 365 * 86400
    let yearSubs = 0, activeYear = 0
    for (const [t, n] of Object.entries(subs)) if (+t >= since) { yearSubs += n; activeYear++ }
    return { streak: cal.streak, activeDays: cal.totalActiveDays, yearSubmissions: yearSubs, yearActiveDays: activeYear }
  }, { streak: o.streak, activeDays: o.activeDays, yearSubmissions: o.yearSubmissions, yearActiveDays: o.yearActiveDays }))
  return out
}

// ---------- Codeforces ----------
async function codeforces() {
  const o = old.codeforces || {}
  const j = await getJSON(`https://codeforces.com/api/user.info?handles=${CF_USER}`)
  if (j.status !== 'OK') throw new Error(`Codeforces: ${j.comment}`)
  const u = j.result[0]
  const out = {
    rating: u.rating, rank: title(u.rank), maxRating: u.maxRating, maxRank: title(u.maxRank),
    contribution: u.contribution, friends: u.friendOfCount, since: day(u.registrationTimeSeconds).slice(0, 7),
  }

  Object.assign(out, await part('rating history', async () => {
    const r = await getJSON(`https://codeforces.com/api/user.rating?handle=${CF_USER}`)
    if (r.status !== 'OK') throw new Error(r.comment)
    const history = r.result.map((c) => ({ name: c.contestName, date: day(c.ratingUpdateTimeSeconds), rank: c.rank, rating: c.newRating, delta: c.newRating - c.oldRating }))
    return {
      contests: history.length,
      bestRank: history.length ? Math.min(...history.map((h) => h.rank)) : null,
      bestGain: history.length ? Math.max(...history.map((h) => h.delta)) : null,
      history: history.slice(-30),
    }
  }, { contests: o.contests, bestRank: o.bestRank, bestGain: o.bestGain, history: o.history }))

  Object.assign(out, await part('submissions', async () => {
    const s = await getJSON(`https://codeforces.com/api/user.status?handle=${CF_USER}&from=1&count=10000`)
    if (s.status !== 'OK') throw new Error(s.comment)
    const solved = new Map(), langs = {}, tags = {}
    let attempts = 0
    for (const x of s.result) {
      attempts++
      if (x.verdict !== 'OK') continue
      const key = `${x.problem.contestId ?? x.problem.problemsetName}-${x.problem.index}`
      if (solved.has(key)) continue
      solved.set(key, x.problem)
      const lang = x.programmingLanguage.replace(/\s*\(.*\)/, '').replace(/^GNU\s*/, '').replace(/C\+\+\d+.*/, 'C++').trim()
      langs[lang] = (langs[lang] || 0) + 1
      for (const t of x.problem.tags || []) tags[t] = (tags[t] || 0) + 1
    }
    const byRating = {}
    for (const p of solved.values()) if (p.rating) byRating[p.rating] = (byRating[p.rating] || 0) + 1
    return {
      solved: solved.size,
      submissions: attempts,
      byRating: Object.entries(byRating).map(([r, n]) => [+r, n]).sort((a, b) => a[0] - b[0]),
      hardest: Math.max(0, ...[...solved.values()].map((p) => p.rating || 0)) || null,
      tags: Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 8),
      languages: Object.entries(langs).sort((a, b) => b[1] - a[1]).slice(0, 4),
    }
  }, { solved: o.solved, submissions: o.submissions, byRating: o.byRating, hardest: o.hardest, tags: o.tags, languages: o.languages }))
  return out
}

// ---------- GitHub (a snapshot; the page also asks GitHub live) ----------
async function github() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN
  if (!token) throw new Error('no token')
  const j = await getJSON('https://api.github.com/graphql', {
    method: 'POST',
    headers: { authorization: `bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'portfolio-stats' },
    body: JSON.stringify({ query: `query ($u: String!) { user(login: $u) {
      followers { totalCount } repositories(ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
      contributionsCollection { contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } } }
    } }`, variables: { u: GH_USER } }),
  })
  if (j.errors?.length) throw new Error(j.errors[0].message)
  const u = j.data.user
  const days = u.contributionsCollection.contributionCalendar.weeks.flatMap((w) => w.contributionDays.map((d) => [d.date, d.contributionCount]))
  return { total: u.contributionsCollection.contributionCalendar.totalContributions, repos: u.repositories.totalCount, followers: u.followers.totalCount, days }
}

const next = structuredClone(old)
let changed = false
for (const [key, get] of [['leetcode', leetcode], ['codeforces', codeforces], ['github', github]]) {
  try {
    const fresh = await get()
    const prev = old[key] || {}
    const { updated: _u, ...prevData } = prev
    if (JSON.stringify(fresh) !== JSON.stringify(Object.fromEntries(Object.keys(fresh).map((k) => [k, prevData[k]])))) {
      next[key] = { ...prev, ...fresh, updated: today }
      changed = true
      console.log(`${key}: updated`)
    } else console.log(`${key}: no change`)
  } catch (e) {
    console.warn(`${key}: kept last values (${e.message})`)
  }
}
if (changed) writeFileSync(FILE, JSON.stringify(next, null, 2) + '\n')
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `changed=${changed}\n`)
