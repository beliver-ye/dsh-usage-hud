/**
 * usage-hud host half.
 *
 * Serves one same-origin JSON endpoint that the browser half polls:
 *
 *   GET /usage-hud/state[?id=<sessionId>]
 *
 * The payload carries the DeepSeek account balance, the recent-session roster,
 * the folded token/cost statistics of the selected session, and the current
 * peak/off-peak pricing state. The credential is resolved per request through
 * `ctx.credentials`, so a key stored or rotated in the GUI reaches the next
 * refresh without a restart.
 *
 * @module dsh-usage-hud
 */

import { request } from 'node:https'

/** Cordis plugin name. */
export const name = 'usage-hud'

/** Hard dependency: this row exists to publish a web route. */
export const inject = ['webServer']

const API_BASE = 'https://api.deepseek.com'
const ROUTE = '/usage-hud/state'
const PROGRESS_ROUTE = '/usage-hud/progress'

/**
 * Live progress of the fold a state request is running, read by the panel's
 * progress bar on a second route. A big descendant tree costs one durable log
 * read per child, which is slow enough to need feedback; the browser polls
 * state serially, so one module-level snapshot is enough.
 */
const progress = { at: 0, phase: 'idle', done: 0, total: 0 }

/** Beijing time is UTC+8, fixed and independent of the host machine's zone. */
const SHIFT = 8 * 3600000
const DAY = 86400000

/**
 * Published DeepSeek prices in CNY per million tokens, as `[offPeak, peak]`.
 * Peak is Beijing time Monday-Friday 09:00-12:00 and 14:00-18:00; every other
 * hour is the half-price off-peak window.
 */
const PRICING = {
  'deepseek-flash': { hit: [0.02, 0.04], miss: [1, 2], out: [4, 8] },
  'deepseek-v4-pro': { hit: [0.15, 0.3], miss: [4.5, 9], out: [13.5, 27] },
}
const FALLBACK_MODEL = 'deepseek-flash'

/** Balance is cached this long so a 10s poll does not hit the billing API. */
const BALANCE_TTL_MS = 60000
/** Recent sessions offered by the picker. */
const SESSION_ROSTER_LIMIT = 20

/** Clamp an unknown usage field to a non-negative finite number. */
function num(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

/** Minutes since Beijing midnight. */
function bjMinutes(ms) {
  const t = Math.floor((ms + SHIFT) / 60000) % 1440
  return (t + 1440) % 1440
}

/** Weekday index in Beijing time, 0 = Monday. */
function bjWeekday(ms) {
  const d = Math.floor((ms + SHIFT) / DAY)
  return ((d % 7) + 7 + 3) % 7
}

/** Whether a Beijing minute-of-day falls inside a peak window. */
function inPeakWindow(minutes) {
  return (minutes >= 540 && minutes < 720) || (minutes >= 840 && minutes < 1080)
}

/** Peak pricing is in force for this instant. */
function isPeak(ms) {
  return bjWeekday(ms) <= 4 && inPeakWindow(bjMinutes(ms))
}

/** Resolve a model id to its price row, tolerating version-prefixed ids. */
function priceFor(model) {
  const id = typeof model === 'string' ? model : ''
  if (PRICING[id] !== undefined) return PRICING[id]
  for (const key of Object.keys(PRICING)) {
    if (id.startsWith(key)) return PRICING[key]
  }
  if (id.includes('pro')) return PRICING['deepseek-v4-pro']
  return PRICING[FALLBACK_MODEL]
}

/** Send one JSON response; `no-store` keeps a stale balance out of the cache. */
function sendJson(res, status, payload) {
  let body
  try {
    body = JSON.stringify(payload)
  } catch (error) {
    body = JSON.stringify({ ok: false, reason: `响应序列化失败: ${String(error && error.message)}` })
    status = 500
  }
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

/**
 * Fold one session's log into token, cost, and turn statistics.
 *
 * Every model call is priced at the peak/off-peak rate in force when that call
 * happened, so a session spanning a switch point is still costed correctly.
 * `inputTokens` excludes cache reads (the adapter subtracts them), which makes
 * the three buckets disjoint and directly priceable.
 *
 * Cost is accumulated per bucket (hit / miss / output) so the panel can show
 * where the money went, and `reasoningTokens` is tracked separately: the
 * provider reports it as a SUBSET of `outputTokens`, so it is a breakdown of the
 * output bucket, never a fourth priceable bucket.
 */
function foldEvents(events, model, id) {
  const buckets = new Map()
  let miss = 0
  let hit = 0
  let out = 0
  let calls = 0
  let costMiss = 0
  let costHit = 0
  let costOut = 0
  let reasoning = 0
  let reasoningCalls = 0
  let startedTurns = 0
  let lastAt = 0
  let observedTurns = 0

  for (const event of events) {
    if (!event) continue
    if (event.type === 'turn/start') {
      startedTurns += 1
      continue
    }
    if (event.type !== 'assistant/message') continue

    const data = event.data
    const usage = data ? data.usage : undefined
    if (!usage) continue

    const callMiss = num(usage.inputTokens)
    const callHit = num(usage.cacheReadTokens)
    const callOut = num(usage.outputTokens) || num(usage.completionTokens)
    const callReasoning = num(usage.reasoningTokens)

    try {
      const source = data.message ? data.message.source : undefined
      if (source && source.model) model = String(source.model)
    } catch {
      /* the message source is optional */
    }

    const prices = priceFor(model)
    const peak = isPeak(event.time)
    const idx = peak ? 1 : 0
    const partMiss = (callMiss * prices.miss[idx]) / 1000000
    const partHit = (callHit * prices.hit[idx]) / 1000000
    const partOut = (callOut * prices.out[idx]) / 1000000

    miss += callMiss
    hit += callHit
    out += callOut
    calls += 1
    costMiss += partMiss
    costHit += partHit
    costOut += partOut
    if (typeof usage.reasoningTokens === 'number') reasoningCalls += 1
    reasoning += callReasoning
    if (event.time > lastAt) lastAt = event.time

    const turnNo = data && typeof data.turn === 'number' ? data.turn : 0
    let bucket = buckets.get(turnNo)
    if (bucket === undefined) {
      bucket = {
        turn: turnNo,
        peak,
        calls: 0,
        inputMiss: 0,
        inputHit: 0,
        output: 0,
        reasoning: 0,
        cost: 0,
        costMiss: 0,
        costHit: 0,
        costOut: 0,
        at: 0,
      }
      buckets.set(turnNo, bucket)
    }
    bucket.calls += 1
    bucket.inputMiss += callMiss
    bucket.inputHit += callHit
    bucket.output += callOut
    bucket.reasoning += callReasoning
    bucket.costMiss += partMiss
    bucket.costHit += partHit
    bucket.costOut += partOut
    if (event.time > bucket.at) bucket.at = event.time
    if (turnNo > observedTurns) observedTurns = turnNo
  }

  for (const bucket of buckets.values()) bucket.cost = bucket.costMiss + bucket.costHit + bucket.costOut
  const turns = [...buckets.values()].sort((a, b) => a.turn - b.turn)
  const prices = priceFor(model)

  return {
    ok: true,
    sessionId: id === undefined ? '' : String(id),
    model: model || FALLBACK_MODEL,
    turnCount: Math.max(startedTurns, observedTurns, turns.length),
    calls,
    inputMiss: miss,
    inputHit: hit,
    output: out,
    totalTokens: miss + hit + out,
    cost: costMiss + costHit + costOut,
    costMiss,
    costHit,
    costOut,
    reasoning,
    reasoningCalls,
    lastAt,
    turns,
    pricing: {
      hit: [prices.hit[0], prices.hit[1]],
      miss: [prices.miss[0], prices.miss[1]],
      out: [prices.out[0], prices.out[1]],
    },
  }
}

/**
 * Live-session face of the fold: resolves one exact session from the store and
 * folds its in-memory event snapshot. Only a live session can be read here,
 * which is why the subagent tree uses {@link readSummary} instead.
 */
function foldSession(ctx, sessionId) {
  const sessions = ctx.get('sessions')
  if (sessions === undefined) return { ok: false, reason: 'sessions 服务不可用' }
  if (!sessionId) return { ok: false, reason: '未选择会话' }

  let session = null
  try {
    session = sessions.get(sessionId)
  } catch {
    session = null
  }
  if (!session) return { ok: false, reason: '会话不存在' }

  let model = ''
  try {
    const header = session.requestHeader()
    if (header && header.config && header.config.model) model = String(header.config.model)
  } catch {
    /* the request header is optional */
  }

  let events = []
  try {
    events = session.snapshotEvents()
  } catch {
    events = []
  }

  return foldEvents(events, model, sessionId)
}

/**
 * Folded per-descendant summaries are cached this long. The value has to clear
 * the browser's 10s poll by a wide margin: totals are whole-tree now, so a wide
 * fan-out would otherwise pay for hundreds of durable log reads every few
 * seconds. The panel's 刷新 button forces a fresh fold when it must be exact.
 */
const READ_TTL_MS = 60000
/** Descendant rows one response carries by default; the panel lazy-loads past it. */
const SUBAGENT_PAGE = 24
/** Hard cap on rows per response, however large a `limit` the panel asks for. */
const SUBAGENT_MAX_ROWS = 480
/** Descendant summaries folded at once while rolling up the whole tree. */
const SUBAGENT_FOLD_CONCURRENCY = 8
/** Beyond this many cached summaries, stale ones are swept. */
const SUBAGENT_CACHE_MAX = 2000

/** The recent-session roster the picker offers, newest first. */
function listSessions(ctx) {
  const sessions = ctx.get('sessions')
  if (sessions === undefined) return []
  let all = []
  try {
    all = sessions.list()
  } catch {
    return []
  }

  const titles = ctx.get('sessionTitle')
  const rows = []
  for (const session of all) {
    if (!session || !session.header) continue
    let title = ''
    if (titles !== undefined) {
      try {
        const snapshot = titles.get(session)
        if (snapshot) {
          if (typeof snapshot.title === 'string') title = snapshot.title
          else if (typeof snapshot.text === 'string') title = snapshot.text
        }
      } catch {
        title = ''
      }
    }
    rows.push({
      id: String(session.id),
      createdAt: num(session.header.createdAt),
      cwd: typeof session.header.cwd === 'string' ? session.header.cwd : '',
      subagent: session.header.origin === 'subagent',
      title: title.slice(0, 120),
    })
  }
  rows.sort((a, b) => b.createdAt - a.createdAt)
  return rows.slice(0, SESSION_ROSTER_LIMIT)
}

/**
 * Read one session's complete durable log and fold it to a summary.
 *
 * This is what lets the panel cost a subagent that has already finished: the
 * live store drops a child once its run settles, but the durable log survives
 * compaction, paging, and process restarts. Only the folded numbers are cached
 * — the raw event list is dropped right after the fold, so rolling up a wide
 * tree does not pin hundreds of full logs in memory.
 */
async function readSummary(ctx, sessionId, cache, force) {
  const query = ctx.get('sessionQuery')
  if (query === undefined) return { ok: false, reason: 'sessionQuery 服务不可用' }

  const now = Date.now()
  const hit = cache.get(sessionId)
  if (!force && hit !== undefined && now - hit.at < READ_TTL_MS) return hit.value

  let value
  try {
    const snapshot = await query.readSession(sessionId)
    const events = snapshot && Array.isArray(snapshot.events) ? snapshot.events : []
    const folded = foldEvents(events, '', '')
    value = {
      ok: true,
      reason: '',
      model: folded.model || '',
      calls: folded.calls,
      turnCount: folded.turnCount,
      inputMiss: folded.inputMiss,
      inputHit: folded.inputHit,
      output: folded.output,
      totalTokens: folded.totalTokens,
      cost: folded.cost,
      costMiss: folded.costMiss,
      costHit: folded.costHit,
      costOut: folded.costOut,
      reasoning: folded.reasoning,
      reasoningCalls: folded.reasoningCalls,
    }
  } catch (error) {
    value = { ok: false, reason: `读取日志失败: ${String((error && error.message) || error)}` }
  }

  if (cache.size >= SUBAGENT_CACHE_MAX) {
    for (const [key, entry] of cache) {
      if (now - entry.at >= READ_TTL_MS) cache.delete(key)
    }
  }
  cache.set(sessionId, { at: now, value })
  return value
}

/** Fold one descendant entry into a row the panel can render. */
async function foldSubagentRow(ctx, entry, cache, force) {
  if (entry.kind === 'diagnostic') {
    return {
      id: String(entry.id),
      label: String(entry.reason || '不可读'),
      depth: typeof entry.depth === 'number' ? entry.depth : 1,
      mode: 'diagnostic',
      status: 'unavailable',
      model: '',
      calls: 0,
      turnCount: 0,
      inputMiss: 0,
      inputHit: 0,
      output: 0,
      totalTokens: 0,
      cost: 0,
    }
  }

  const label = typeof entry.label === 'string' && entry.label !== '' ? entry.label : '子任务'
  const depth = typeof entry.depth === 'number' ? entry.depth : 1
  const mode = typeof entry.mode === 'string' ? entry.mode : 'one-shot'
  const status = entry.activity === 'running' ? 'running' : 'inactive'
  const read = await readSummary(ctx, entry.id, cache, force)
  const folded = read.ok === true ? read : null

  return {
    id: String(entry.id),
    label,
    depth,
    mode,
    status,
    model: folded ? folded.model : '',
    calls: folded ? folded.calls : 0,
    turnCount: folded ? folded.turnCount : 0,
    inputMiss: folded ? folded.inputMiss : 0,
    inputHit: folded ? folded.inputHit : 0,
    output: folded ? folded.output : 0,
    totalTokens: folded ? folded.totalTokens : 0,
    cost: folded ? folded.cost : 0,
    costMiss: folded ? folded.costMiss : 0,
    costHit: folded ? folded.costHit : 0,
    costOut: folded ? folded.costOut : 0,
    reasoning: folded ? folded.reasoning : 0,
    reasoningCalls: folded ? folded.reasoningCalls : 0,
  }
}

/** Empty rollup accumulator for the descendant tree. */
function emptyTotals() {
  return {
    calls: 0,
    turnCount: 0,
    inputMiss: 0,
    inputHit: 0,
    output: 0,
    totalTokens: 0,
    cost: 0,
    costMiss: 0,
    costHit: 0,
    costOut: 0,
    reasoning: 0,
    reasoningCalls: 0,
    running: 0,
  }
}

/**
 * Fold the root session's whole descendant tree — direct children and deeper
 * descendants alike — into one rollup the panel can render.
 *
 * Every row is priced through the same per-call peak/off-peak fold as the
 * selected session, so a subagent spanning a rate switch is costed correctly.
 * Rows are ordered by the host's stable pre-order (depth, then discovery).
 *
 * The **totals always cover every descendant**; `limit` only bounds how many
 * rows travel back, so the panel can lazy-load the table without the headline
 * numbers depending on how much of it has been opened. Summaries are folded
 * with bounded concurrency and cached per session, which is what makes the full
 * rollup affordable on a 10s poll.
 */
async function foldSubagentTree(ctx, sessionId, cache, limit, force) {
  const subagents = ctx.get('subagents')
  if (subagents === undefined) {
    return { ok: false, reason: 'subagents 服务不可用', rows: [], totals: emptyTotals(), total: 0, truncated: false }
  }
  if (!sessionId) {
    return { ok: false, reason: '未选择会话', rows: [], totals: emptyTotals(), total: 0, truncated: false }
  }

  let entries = []
  try {
    entries = await subagents.listDescendants(sessionId)
  } catch (error) {
    const reason = `枚举子任务失败: ${String((error && error.message) || error)}`
    return { ok: false, reason, rows: [], totals: emptyTotals(), total: 0, truncated: false }
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    return { ok: true, reason: '', rows: [], totals: emptyTotals(), total: 0, truncated: false }
  }

  const listed = entries.filter((entry) => entry && entry.id !== undefined)
  const rows = new Array(listed.length)
  progress.at = Date.now()
  progress.phase = 'tree'
  progress.done = 0
  progress.total = listed.length
  let cursor = 0
  const width = Math.min(SUBAGENT_FOLD_CONCURRENCY, listed.length)
  await Promise.all(
    Array.from({ length: width }, async () => {
      for (;;) {
        const index = cursor
        cursor += 1
        if (index >= listed.length) return
        rows[index] = await foldSubagentRow(ctx, listed[index], cache, force)
        progress.done += 1
        progress.at = Date.now()
      }
    }),
  )

  const totals = emptyTotals()
  for (const row of rows) {
    totals.calls += row.calls
    totals.turnCount += row.turnCount
    totals.inputMiss += row.inputMiss
    totals.inputHit += row.inputHit
    totals.output += row.output
    totals.totalTokens += row.totalTokens
    totals.cost += row.cost
    totals.costMiss += Number(row.costMiss) || 0
    totals.costHit += Number(row.costHit) || 0
    totals.costOut += Number(row.costOut) || 0
    totals.reasoning += Number(row.reasoning) || 0
    totals.reasoningCalls += Number(row.reasoningCalls) || 0
    if (row.status === 'running') totals.running += 1
  }

  const page = rows.slice(0, limit)
  return { ok: true, reason: '', rows: page, totals, total: rows.length, truncated: page.length < rows.length }
}

/** One authenticated GET against the DeepSeek billing API. */
function requestBalance(key) {
  return new Promise((resolve) => {
    let req
    try {
      req = request(`${API_BASE}/user/balance`, {
        method: 'GET',
        headers: {
          authorization: `Bearer ${key}`,
          accept: 'application/json',
          'user-agent': 'dsh-usage-hud',
        },
      })
    } catch (error) {
      resolve({ ok: false, reason: `请求构造失败: ${String(error && error.message)}` })
      return
    }

    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }

    req.setTimeout(12000, () => {
      req.destroy()
      finish({ ok: false, reason: '连接 DeepSeek 计费接口超时' })
    })
    req.on('error', (error) => {
      finish({ ok: false, reason: `网络错误: ${String((error && error.message) || error)}` })
    })
    req.on('response', (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('end', () => {
        let parsed = null
        try {
          parsed = JSON.parse(body)
        } catch {
          parsed = null
        }
        if (!parsed) {
          finish({ ok: false, reason: `计费接口返回了非 JSON 响应 (HTTP ${String(res.statusCode)})` })
          return
        }
        if (parsed.error) {
          finish({ ok: false, reason: String((parsed.error && parsed.error.message) || '计费接口返回错误') })
          return
        }
        const infos = Array.isArray(parsed.balance_infos) ? parsed.balance_infos : []
        let row = null
        for (const info of infos) {
          if (info && info.currency === 'CNY') {
            row = info
            break
          }
        }
        if (row === null && infos.length > 0) row = infos[0]
        if (row === null) {
          finish({ ok: false, reason: '计费接口未返回余额明细' })
          return
        }
        finish({
          ok: true,
          isAvailable: parsed.is_available !== false,
          currency: typeof row.currency === 'string' ? row.currency : 'CNY',
          total: Number(row.total_balance),
          granted: Number(row.granted_balance),
          toppedUp: Number(row.topped_up_balance),
        })
      })
    })
    req.end()
  })
}

/** Resolve the credential and read the balance, honouring the cache. */
async function readBalance(ctx, cache, force) {
  const now = Date.now()
  if (!force && cache.value !== null && now - cache.at < BALANCE_TTL_MS) return cache.value

  const credentials = ctx.get('credentials')
  if (credentials === undefined) return { ok: false, reason: 'credentials 服务不可用' }

  let key = ''
  try {
    const resolved = await credentials.resolve('DEEPSEEK_API_KEY')
    if (resolved && typeof resolved.value === 'string') key = resolved.value
  } catch {
    key = ''
  }
  if (!key) return { ok: false, reason: '未配置 DEEPSEEK_API_KEY' }

  const result = await requestBalance(key)
  const value = result.ok ? { ...result, at: now } : result
  if (result.ok) {
    cache.at = now
    cache.value = value
  }
  return value
}

/**
 * Parse the panel's `limit`. It only bounds the rows returned; the whole tree is
 * folded regardless, so totals never shrink to whatever the panel has opened.
 */
function subagentLimit(raw) {
  const value = Number.parseInt(raw === null ? '' : raw, 10)
  if (!Number.isFinite(value) || value <= 0) return SUBAGENT_PAGE
  return Math.min(value, SUBAGENT_MAX_ROWS)
}

/** Build the whole payload for one poll. */
async function buildState(ctx, url, balanceCache, readCache) {
  const id = url.searchParams.get('id') || ''
  const force = url.searchParams.get('force') === '1'
  const now = Date.now()
  progress.at = now
  progress.phase = 'balance'
  progress.done = 0
  progress.total = 0
  const balance = await readBalance(ctx, balanceCache, force)
  const subagents = await foldSubagentTree(ctx, id, readCache, subagentLimit(url.searchParams.get('limit')), force)
  progress.at = Date.now()
  progress.phase = 'done'
  return {
    ok: true,
    at: now,
    peakNow: isPeak(now),
    balance,
    sessions: listSessions(ctx),
    usage: id ? foldSession(ctx, id) : null,
    subagents,
  }
}

/** Register both routes; the disposers are owned by the plugin fiber. */
export function apply(ctx) {
  const balanceCache = { at: 0, value: null }
  const readCache = new Map()

  ctx.effect(() => {
    const disposeState = ctx.webServer.register({
      kind: 'exact',
      path: ROUTE,
      handler: (req, res) => {
        let url
        try {
          url = new URL(req.url ?? ROUTE, 'http://localhost')
        } catch {
          sendJson(res, 400, { ok: false, reason: '非法请求路径' })
          return
        }
        buildState(ctx, url, balanceCache, readCache).then(
          (payload) => {
            sendJson(res, 200, payload)
          },
          (error) => {
            sendJson(res, 500, { ok: false, reason: String((error && error.message) || error) })
          },
        )
      },
    })
    const disposeProgress = ctx.webServer.register({
      kind: 'exact',
      path: PROGRESS_ROUTE,
      handler: (req, res) => {
        sendJson(res, 200, {
          ok: true,
          at: progress.at,
          phase: progress.phase,
          done: progress.done,
          total: progress.total,
        })
      },
    })
    return () => {
      disposeState()
      disposeProgress()
    }
  })
}
