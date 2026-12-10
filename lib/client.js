window.__ModuleLoader__.load({
	id: "dsh-usage-hud",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		const React = require("react");
		const h = React.createElement;

		/* ── Beijing-time helpers (UTC+8, independent of the browser zone) ──── */

		const SHIFT = 8 * 3600000;
		const DAY = 86400000;

		function bjMinutes(ms) {
			const t = Math.floor((ms + SHIFT) / 60000) % 1440;
			return (t + 1440) % 1440;
		}
		function bjWeekday(ms) {
			const d = Math.floor((ms + SHIFT) / DAY);
			return ((d % 7) + 7 + 3) % 7;
		}
		function inPeakWindow(minutes) {
			return (minutes >= 540 && minutes < 720) || (minutes >= 840 && minutes < 1080);
		}
		function isPeak(ms) {
			return bjWeekday(ms) <= 4 && inPeakWindow(bjMinutes(ms));
		}
		/** The next instant at which the peak/off-peak state flips. */
		function nextBoundary(ms) {
			const start = Math.floor(ms / 60000) * 60000 + 60000;
			const state = isPeak(ms);
			for (let i = 0; i < 20160; i += 1) {
				const t = start + i * 60000;
				if (isPeak(t) !== state) return t;
			}
			return start;
		}
		function clock(ms) {
			const total = bjMinutes(ms);
			const hh = Math.floor(total / 60);
			const mm = total % 60;
			return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
		}
		function clockSeconds(ms) {
			const d = new Date(ms + SHIFT);
			const hh = d.getUTCHours();
			const mm = d.getUTCMinutes();
			const ss = d.getUTCSeconds();
			const p = (n) => (n < 10 ? "0" : "") + n;
			return p(hh) + ":" + p(mm) + ":" + p(ss);
		}
		function dateLabel(ms) {
			const d = new Date(ms + SHIFT);
			const p = (n) => (n < 10 ? "0" : "") + n;
			return d.getUTCFullYear() + "-" + p(d.getUTCMonth() + 1) + "-" + p(d.getUTCDate());
		}

		/* ── formatting ─────────────────────────────────────────────────────── */

		function group(s) {
			const neg = s.charAt(0) === "-";
			const body = neg ? s.slice(1) : s;
			let out = "";
			let c = 0;
			for (let i = body.length - 1; i >= 0; i -= 1) {
				out = body.charAt(i) + out;
				c += 1;
				if (c % 3 === 0 && i > 0) out = "," + out;
			}
			return (neg ? "-" : "") + out;
		}
		function fmtNum(n, d) {
			if (typeof n !== "number" || !Number.isFinite(n)) return "--";
			const parts = n.toFixed(d).split(".");
			return group(parts[0]) + (parts.length > 1 ? "." + parts[1] : "");
		}
		function fmtMoney(n, d) {
			if (typeof n !== "number" || !Number.isFinite(n)) return "--";
			return fmtNum(n, d === undefined ? 2 : d);
		}
		function fmtCost(n) {
			if (typeof n !== "number" || !Number.isFinite(n)) return "--";
			if (n <= 0) return "0.0000";
			return n < 1 ? n.toFixed(4) : n.toFixed(2);
		}
		function fmtTokens(n) {
			if (typeof n !== "number" || !Number.isFinite(n)) return "--";
			if (n >= 1000000) return (n / 1000000).toFixed(2) + "M";
			if (n >= 1000) return (n / 1000).toFixed(1) + "K";
			return String(Math.round(n));
		}
		function fmtDuration(ms) {
			let s = Math.floor(Math.max(0, ms) / 1000);
			const d = Math.floor(s / 86400);
			s -= d * 86400;
			const hh = Math.floor(s / 3600);
			s -= hh * 3600;
			const mm = Math.floor(s / 60);
			const ss = s - mm * 60;
			if (d > 0) return d + " 天 " + hh + " 小时";
			if (hh > 0) return hh + " 小时 " + mm + " 分";
			if (mm > 0) return mm + " 分 " + ss + " 秒";
			return ss + " 秒";
		}
		function fmtDurationShort(ms) {
			let s = Math.floor(Math.max(0, ms) / 1000);
			const d = Math.floor(s / 86400);
			s -= d * 86400;
			const hh = Math.floor(s / 3600);
			s -= hh * 3600;
			const mm = Math.floor(s / 60);
			if (d > 0) return d + "天" + hh + "h";
			if (hh > 0) return hh + "h" + mm + "m";
			if (mm > 0) return mm + "m";
			return Math.floor(s) + "s";
		}
		function baseName(path) {
			if (typeof path !== "string" || path === "") return "";
			const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
			return cut >= 0 ? path.slice(cut + 1) : path;
		}
		function shortId(id) {
			return typeof id === "string" && id.length > 8 ? id.slice(-8) : String(id || "");
		}
		function sessionLabel(row) {
			if (row.title) return row.title;
			const base = baseName(row.cwd);
			return (base ? base + " · " : "") + (row.subagent ? "子会话 " : "") + shortId(row.id);
		}

		/* ── styles ─────────────────────────────────────────────────────────── */

		const CSS = `
.uh-page{height:100%;overflow:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5}
.uh-inner{max-width:940px;margin:0 auto;padding:26px 22px 56px;display:flex;flex-direction:column;gap:16px}
.uh-header{display:flex;align-items:flex-end;gap:16px;flex-wrap:wrap}
.uh-title{margin:0;font-size:19px;font-weight:650;letter-spacing:-.01em}
.uh-sub{margin:5px 0 0;font-size:11.5px;color:var(--dsw-alias-label-secondary)}
.uh-actions{margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.uh-select{font:inherit;font-size:12px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:5px 8px;max-width:280px}
.uh-btn{font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:9px;padding:5px 11px;cursor:pointer;transition:border-color .15s ease,color .15s ease}
.uh-btn:hover:not(:disabled){color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}
.uh-btn:disabled{opacity:.5;cursor:default}
.uh-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(196px,1fr));gap:12px}
.uh-cards{display:grid;grid-template-columns:1fr 1fr;gap:12px}
@media (max-width:840px){.uh-cards{grid-template-columns:1fr}}
.uh-stat,.uh-card{background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;min-width:0}
.uh-stat{padding:14px 16px;display:flex;flex-direction:column;gap:7px}
.uh-card{padding:16px;display:flex;flex-direction:column;gap:12px}
.uh-label{font-size:11px;color:var(--dsw-alias-label-secondary);display:flex;align-items:center;gap:6px}
.uh-scope{font-style:normal;font-size:9.5px;font-weight:600;padding:1px 5px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary)}
.uh-value{font-size:26px;font-weight:700;letter-spacing:-.02em;line-height:1.08;font-variant-numeric:tabular-nums}
.uh-value small{font-size:14px;font-weight:600;opacity:.55;margin-right:2px}
.uh-foot{font-size:11px;color:var(--dsw-alias-label-secondary);font-variant-numeric:tabular-nums}
.uh-cardtitle{font-size:12px;font-weight:600;display:flex;align-items:center;gap:8px}
.uh-cardtitle .uh-spacer{flex:1}
.uh-dot{width:7px;height:7px;border-radius:50%;background:currentColor;flex:none}
.uh-chip{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;padding:2px 8px;border-radius:999px;border:1px solid currentColor}
.uh-off{color:var(--dsw-alias-state-success-primary)}
.uh-peak{color:var(--dsw-alias-state-warn-primary)}
.uh-low{color:var(--dsw-alias-state-error-primary)}
.uh-bar{display:flex;height:12px;border-radius:6px;overflow:hidden;background:var(--dsw-alias-bg-layer-2)}
.uh-bar span{display:block;height:100%}
.uh-legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.uh-legend i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}
.uh-rows{display:flex;flex-direction:column;gap:4px;font-size:12px}
.uh-row{display:flex;align-items:baseline;gap:12px;font-variant-numeric:tabular-nums}
.uh-row>span:first-child{flex:1;color:var(--dsw-alias-label-secondary);min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.uh-row>b{font-weight:600}
.uh-strip{display:flex;gap:2px;height:10px}
.uh-strip i{flex:1;border-radius:2px;background:var(--dsw-alias-state-success-primary);opacity:.3}
.uh-strip i.peak{background:var(--dsw-alias-state-warn-primary);opacity:.62}
.uh-strip i.now{box-shadow:0 0 0 1.5px var(--dsw-alias-label-primary)}
.uh-ticks{display:flex;gap:2px;margin-top:4px}
.uh-ticks i{flex:1;font-size:9px;font-style:normal;color:var(--dsw-alias-label-secondary);opacity:.75;font-variant-numeric:tabular-nums}
.uh-table{display:flex;flex-direction:column;font-variant-numeric:tabular-nums}
.uh-tr{display:grid;grid-template-columns:64px 70px 1fr 1fr 1fr 92px;gap:8px;padding:6px 8px;border-radius:8px;align-items:baseline}
.uh-tr.th{font-size:11px;color:var(--dsw-alias-label-secondary);font-weight:600}
.uh-tr:nth-child(even):not(.th){background:var(--dsw-alias-bg-layer-2)}
.uh-tr span:not(:first-child){text-align:right}
.uh-tr .uh-c1{text-align:left}
.uh-empty{font-size:12px;color:var(--dsw-alias-label-secondary);padding:10px 0}
.uh-more{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.uh-error{font-size:11.5px;color:var(--dsw-alias-state-error-primary);word-break:break-word}
.uh-note{font-size:11px;color:var(--dsw-alias-label-secondary)}
.uh-skel{height:26px;width:60%;border-radius:7px;background:var(--dsw-alias-bg-layer-2);animation:uhShim 1.4s ease-in-out infinite}
@keyframes uhShim{0%,100%{opacity:.45}50%{opacity:.9}}
.uh-pill{display:inline-flex;align-items:center;height:26px;padding:0;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-1);font:inherit;font-size:12px;line-height:1;color:var(--dsw-alias-label-secondary);cursor:pointer;overflow:hidden;transition:border-color .15s ease,background .15s ease}
.uh-pill:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.uh-pill:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.uh-pseg{display:flex;align-items:center;gap:5px;height:100%;padding:0 9px;white-space:nowrap;font-variant-numeric:tabular-nums}
.uh-pseg+.uh-pseg{box-shadow:inset 1px 0 0 0 var(--dsw-alias-border-l1)}
.uh-pk{color:var(--dsw-alias-label-secondary);font-size:11px}
.uh-pv{color:var(--dsw-alias-label-primary);font-weight:600}
.uh-ps{font-weight:600}
.uh-pw{font-weight:500;opacity:.78}
.uh-st{grid-template-columns:1.9fr .8fr .8fr .8fr .8fr .8fr}
.uh-tn{grid-template-columns:52px 44px .9fr .9fr .9fr .8fr 82px}
.uh-sg{grid-template-columns:1.9fr .7fr .9fr .9fr .9fr .8fr 82px}
.uh-prog{display:flex;flex-direction:column;gap:7px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:12px 16px}
.uh-prog-head{display:flex;align-items:baseline;gap:10px;font-size:11.5px;color:var(--dsw-alias-label-secondary);flex-wrap:wrap}
.uh-prog-head .uh-spacer{flex:1}
.uh-prog-track{height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-2);overflow:hidden}
.uh-prog-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .25s ease}
.uh-prog-fill.uh-indet{width:35%;animation:uhSlide 1.1s ease-in-out infinite}
@keyframes uhSlide{0%{margin-left:-35%}100%{margin-left:100%}}
.uh-sub2{display:block;font-style:normal;font-size:10px;opacity:.62}
.uh-rsn{opacity:.85}
.uh-ind{display:inline-block;flex:none}
.uh-lb{font-style:normal;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:190px}
.uh-stt{font-size:11px}
.uh-stt.uh-run{color:var(--dsw-alias-state-success-primary)}
.uh-stt.uh-done{color:var(--dsw-alias-label-secondary)}
.uh-stt.uh-bad{color:var(--dsw-alias-state-error-primary)}
.uh-pdot{position:relative;width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
.uh-pdot::after{content:'';position:absolute;left:-3px;top:-3px;right:-3px;bottom:-3px;border-radius:50%;border:1px solid currentColor;opacity:0;animation:uhRing 2.4s ease-out infinite}
@keyframes uhRing{0%{opacity:.5;transform:scale(.55)}70%{opacity:0;transform:scale(1.3)}100%{opacity:0;transform:scale(1.3)}}
`;

		/* ── the plugin ─────────────────────────────────────────────────────── */

		const inject = ["slots"];

		const ENDPOINT = "/usage-hud/state";
		const PROGRESS_ENDPOINT = "/usage-hud/progress";
		const POLL_MS = 10000;
		/* Subagent rows fetched per page; "加载更多" extends the window by one page. */
		const SUBAGENT_PAGE = 24;

		function PanelIcon(props) {
			const size = typeof props.size === "number" ? props.size : 16;
			return h(
				"svg",
				{
					width: size,
					height: size,
					viewBox: "0 0 16 16",
					fill: "none",
					stroke: "currentColor",
					strokeWidth: 1.4,
					strokeLinecap: "round",
					strokeLinejoin: "round",
					"aria-hidden": "true",
				},
					h("path", { d: "M2.2 11.4a6 6 0 1 1 11.6 0", key: "arc" }),
					h("path", { d: "M8 11.2 11 6.6", key: "needle" }),
					h("circle", { cx: 8, cy: 11.6, r: 1.05, fill: "currentColor", stroke: "none", key: "hub" }),
			);
		}

		function apply(ctx) {
			const styleEl = document.createElement("style");
			styleEl.setAttribute("data-dsh-usage-hud", "");
			styleEl.textContent = CSS;
			document.head.appendChild(styleEl);
			ctx.effect(() => () => {
				styleEl.remove();
			});

			const store = {
				at: 0,
				now: Date.now(),
				selectedId: "",
				followSession: true,
				sessions: [],
				balance: null,
				usage: null,
				subagents: null,
				subLimit: SUBAGENT_PAGE,
				progress: null,
				loading: false,
				error: "",
				listeners: new Set(),
			};
			const emit = () => {
				store.listeners.forEach((listener) => listener());
			};

			function useStore() {
				const pair = React.useState(0);
				const setTick = pair[1];
				React.useEffect(() => {
					const listener = () => setTick((t) => t + 1);
					store.listeners.add(listener);
					return () => store.listeners.delete(listener);
				}, []);
				return store;
			}

			/* Best-effort progress: the host publishes its fold progress on a second
			   route, so a wide tree shows a moving bar instead of a frozen panel. */
			let progressTimer = 0;
			async function pollProgress() {
				try {
					const res = await fetch(PROGRESS_ENDPOINT, { headers: { accept: "application/json" }, cache: "no-store" });
					const data = await res.json();
					if (data && data.ok) {
						store.progress = {
							phase: String(data.phase || ""),
							done: Number(data.done) || 0,
							total: Number(data.total) || 0,
						};
						emit();
					}
				} catch {
					/* the bar is feedback only; a failed poll must not break the load */
				}
			}
			function startProgress() {
				store.progress = { phase: "start", done: 0, total: 0 };
				void pollProgress();
				progressTimer = window.setInterval(() => void pollProgress(), 500);
			}
			function stopProgress() {
				if (progressTimer) window.clearInterval(progressTimer);
				progressTimer = 0;
				store.progress = null;
			}

			let pending = false;
			async function load(force) {
				if (pending) return;
				pending = true;
				store.loading = true;
				emit();
				startProgress();
				const wantId = store.selectedId;
				const wantLimit = store.subLimit;
				try {
					const url =
						ENDPOINT +
						"?id=" + encodeURIComponent(wantId) +
						"&limit=" + String(wantLimit) +
						(force ? "&force=1" : "");
					const res = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
					const payload = await res.json();
					if (payload && payload.ok) {
						store.sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
						store.balance = payload.balance || null;
						store.usage = payload.usage || null;
						store.subagents = payload.subagents || null;
						store.at = typeof payload.at === "number" ? payload.at : Date.now();
						store.error = "";
						if (!store.selectedId && store.sessions.length > 0) {
							store.selectedId = String(store.sessions[0].id);
						}
					} else {
						store.error = String((payload && payload.reason) || "状态接口返回失败");
					}
				} catch (error) {
					store.error = String((error && error.message) || error);
				}
				stopProgress();
				store.loading = false;
				pending = false;
				emit();
				/* A switch or a "加载更多" that landed mid-flight must not wait a poll. */
				if (store.selectedId !== wantId || store.subLimit !== wantLimit) void load(false);
			}

			ctx.effect(() => {
				const id = window.setInterval(() => {
					store.now = Date.now();
					emit();
				}, 1000);
				return () => window.clearInterval(id);
			});
			ctx.effect(() => {
				const id = window.setInterval(() => {
					void load(false);
				}, POLL_MS);
				return () => window.clearInterval(id);
			});
			load(false);

			/* ── small pieces ───────────────────────────────────────────────── */

			function Stat(props) {
				return h("div", { className: "uh-stat" + (props.accent ? " " + props.accent : "") }, [
					h("div", { className: "uh-label", key: "l" }, props.label),
					h("div", { className: "uh-value", key: "v" }, props.value),
					props.foot ? h("div", { className: "uh-foot", key: "f" }, props.foot) : null,
				]);
			}

			function Row(label, value, key) {
				return h("div", { className: "uh-row", key: key }, [
					h("span", { key: "l" }, label),
					h("b", { key: "v" }, value),
				]);
			}

			/* One turn's bucket: the token count over the money that bucket cost. */
			function Cell(key, tokens, cost, approx) {
				return h("span", { key }, [
					fmtTokens(tokens),
					cost === null ? null : h("i", { className: "uh-sub2", key: "c" }, (approx ? "≈¥" : "¥") + fmtCost(cost)),
				]);
			}

			/** Load feedback: a wide descendant tree folds one durable log per child. */
			function ProgressBar() {
				useStore();
				const info = store.progress || { phase: "start", done: 0, total: 0 };
				const done = Number(info.done) || 0;
				const total = Number(info.total) || 0;
				const ratio = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : null;
				const label =
					info.phase === "balance"
						? "正在读取账户余额…"
						: info.phase === "tree" || info.phase === "done"
							? "正在折叠子任务日志 " + String(done) + (total > 0 ? " / " + String(total) : "") +
								(ratio === null ? "" : "（" + String(ratio) + "%）")
							: "正在准备…";
				return h("div", { className: "uh-prog" }, [
					h("div", { className: "uh-prog-head", key: "h" }, [
						h("span", { key: "l" }, label),
						h("span", { className: "uh-spacer", key: "s" }),
						h("span", { key: "r" }, "首次全量统计较慢，20 秒内复用缓存"),
					]),
					h("div", { className: "uh-prog-track", key: "t" }, [
						ratio === null
							? h("i", { className: "uh-prog-fill uh-indet", key: "f" })
							: h("i", { className: "uh-prog-fill", key: "f", style: { width: ratio + "%" } }),
					]),
				]);
			}

			/**
			 * Main-session-only rollup, sitting directly above the per-turn table: the
			 * session's own tokens, money and reasoning, with no descendant folded in.
			 */
			function SessionSummary() {
				const usage = store.usage;
				if (!usage || !usage.ok) {
					return h("div", { className: "uh-card" }, [
						h("div", { className: "uh-cardtitle", key: "t" }, "本会话汇总"),
						h("div", { className: "uh-empty", key: "e" }, usage && usage.reason ? String(usage.reason) : "正在统计…"),
					]);
				}
				const priced = typeof usage.costHit === "number";
				const hit = Number(usage.inputHit) || 0;
				const miss = Number(usage.inputMiss) || 0;
				const out = Number(usage.output) || 0;
				const reasoning = Number(usage.reasoning) || 0;
				const reported = Number(usage.reasoningCalls) > 0;
				const costHit = Number(usage.costHit) || 0;
				const costMiss = Number(usage.costMiss) || 0;
				const costOut = Number(usage.costOut) || 0;
				const cost = priced ? costHit + costMiss + costOut : Number(usage.cost) || 0;
				const money = (bucketCost) => "¥" + fmtCost(bucketCost);
				const reasoningCost = out > 0 ? (reasoning / out) * costOut : 0;
				return h("div", { className: "uh-card" }, [
					h("div", { className: "uh-cardtitle", key: "t" }, [
						h("span", { key: "a" }, "本会话汇总"),
						h("span", { className: "uh-spacer", key: "s" }),
						h(
							"span",
							{ className: "uh-foot", key: "r" },
							"主 agent 自身 · " + String(usage.turnCount) + " 轮 · " + String(usage.calls) + " 次调用",
						),
					]),
					h("div", { className: "uh-rows", key: "rows" }, [
						Row("输入 · 缓存命中", fmtNum(hit, 0) + " tokens" + (priced ? " · " + money(costHit) : ""), "h"),
						Row("输入 · 缓存未命中", fmtNum(miss, 0) + " tokens" + (priced ? " · " + money(costMiss) : ""), "m"),
						Row("输出", fmtNum(out, 0) + " tokens" + (priced ? " · " + money(costOut) : ""), "o"),
						Row(
							"　└ 其中推理输出",
							reported
								? fmtNum(reasoning, 0) + " tokens" + (priced ? " · ≈¥" + fmtCost(reasoningCost) : "")
								: "该模型未上报",
							"r",
						),
						Row("合计费用", "¥" + fmtCost(cost), "t"),
					]),
					h(
						"div",
						{ className: "uh-note", key: "n" },
						"只统计主 agent 自己，不含任何子任务；含子任务的整体消耗见上方「Token 构成」。",
					),
				]);
			}

			function PeakSection() {
				const now = store.now;
				const peak = isPeak(now);
				const left = nextBoundary(now) - now;
				const currentHour = Math.floor(bjMinutes(now) / 60);
				const strip = [];
				for (let i = 0; i < 24; i += 1) {
					strip.push(
						h("i", {
							key: i,
							className: (inPeakWindow(i * 60) ? "peak" : "") + (i === currentHour ? " now" : ""),
							title: (i < 10 ? "0" : "") + i + ":00",
						}),
					);
				}
				const ticks = [];
				for (let i = 0; i < 24; i += 1) {
					ticks.push(
						h("i", { key: i }, i === 0 || i === 6 || i === 12 || i === 18 ? (i < 10 ? "0" : "") + i : ""),
					);
				}
				const usage = store.usage;
				const pricing = usage && usage.ok ? usage.pricing : null;
				const idx = peak ? 1 : 0;
				const other = 1 - idx;
				const soon = !peak && left < 30 * 60000;

				const children = [
					h("div", { className: "uh-cardtitle", key: "t" }, [
						h("span", { key: "a" }, "峰谷时段与单价"),
						h("span", { className: "uh-spacer", key: "s" }),
						h("span", { className: "uh-chip " + (peak ? "uh-peak" : "uh-off"), key: "c" }, [
							h("span", { className: "uh-dot", key: "d" }),
							peak ? "峰时计价中" : "谷时计价中",
						]),
					]),
					h("div", { className: "uh-rows", key: "r" }, [
						Row("北京时间", clockSeconds(now), "n"),
						Row(peak ? "距切换至空闲时段" : "距进入高峰时段", fmtDuration(left), "d"),
						Row("高峰规则", "周一至周五 09:00–12:00 · 14:00–18:00", "g"),
					]),
					h("div", { className: "uh-strip", key: "st" }, strip),
					h("div", { className: "uh-ticks", key: "tk" }, ticks),
					h("div", { className: "uh-legend", key: "lg" }, [
						h("span", { key: "g" }, [
							h("i", { style: { background: "var(--dsw-alias-state-success-primary)" }, key: "i" }),
							"空闲时段 · 半价",
						]),
						h("span", { key: "p" }, [
							h("i", { style: { background: "var(--dsw-alias-state-warn-primary)" }, key: "i" }),
							"高峰时段 · 全价",
						]),
					]),
				];

				if (soon) {
					children.push(
						h("div", { className: "uh-note uh-peak", key: "soon" }, "即将进入高峰时段，大用量任务可安排在切换之后。"),
					);
				}

				if (pricing) {
					children.push(
						h("div", { className: "uh-rows", key: "pr" }, [
							h("div", { className: "uh-row", key: "h" }, [
								h("span", { key: "l" }, "单价（元 / 百万 tokens）"),
								h("b", { key: "a" }, peak ? "峰时" : "谷时"),
								h("b", { key: "b", style: { opacity: 0.65 } }, peak ? "谷时" : "峰时"),
							]),
							Row("输入 · 缓存命中", "¥" + pricing.hit[idx].toFixed(2) + "　/　¥" + pricing.hit[other].toFixed(2), "h"),
							Row("输入 · 缓存未命中", "¥" + pricing.miss[idx].toFixed(2) + "　/　¥" + pricing.miss[other].toFixed(2), "m"),
							Row("输出", "¥" + pricing.out[idx].toFixed(2) + "　/　¥" + pricing.out[other].toFixed(2), "o"),
						]),
					);
				}
				return h("div", { className: "uh-card" }, children);
			}

			function TokenSection() {
				const usage = store.usage;
				if (!usage || !usage.ok) {
					return h("div", { className: "uh-card" }, [
						h("div", { className: "uh-cardtitle", key: "t" }, "Token 构成"),
						h("div", { className: "uh-empty", key: "e" }, usage && usage.reason ? String(usage.reason) : "正在统计…"),
					]);
				}
				/* Session-wide by design: the selected session plus its whole descendant
				   tree, because a child's tokens and money are spend on this session too. */
				const treeOk = store.subagents !== null && store.subagents.ok === true;
				const tree = treeOk ? store.subagents.totals || {} : {};
				const subCount = treeOk ? Number(store.subagents.total) || 0 : 0;
				const subHit = Number(tree.inputHit) || 0;
				const subMiss = Number(tree.inputMiss) || 0;
				const subOut = Number(tree.output) || 0;
				const subCost = Number(tree.cost) || 0;
				/* `priced` marks a host half that reports per-bucket money. A tree whose
				   buckets are missing still contributes its own total through `subCost`. */
				const priced = typeof usage.costHit === "number";
				const treePriced = typeof tree.costHit === "number";
				const ownCost = priced
					? (Number(usage.costHit) || 0) + (Number(usage.costMiss) || 0) + (Number(usage.costOut) || 0)
					: Number(usage.cost) || 0;
				const hit = (usage.inputHit || 0) + subHit;
				const miss = (usage.inputMiss || 0) + subMiss;
				const out = (usage.output || 0) + subOut;
				const reasoning = (usage.reasoning || 0) + (Number(tree.reasoning) || 0);
				const reported = Number(usage.reasoningCalls) > 0 || Number(tree.reasoningCalls) > 0;
				const total = Math.max(1, hit + miss + out);
				const pct = (n) => (n / total) * 100;
				const cacheRate = hit + miss > 0 ? (hit / (hit + miss)) * 100 : 0;
				const costHit = (Number(usage.costHit) || 0) + (Number(tree.costHit) || 0);
				const costMiss = (Number(usage.costMiss) || 0) + (Number(tree.costMiss) || 0);
				const costOut = (Number(usage.costOut) || 0) + (Number(tree.costOut) || 0);
				const cost = (priced ? costHit + costMiss + costOut : ownCost) + (treePriced ? 0 : subCost);
				/* One bucket's money: amount, plus its share of the session-wide total. */
				const money = (bucketCost) => {
					if (!priced) return "";
					const share = cost > 0 ? " · " + ((bucketCost / cost) * 100).toFixed(1) + "%" : "";
					return " · ¥" + fmtCost(bucketCost) + share;
				};
				const reasoningCost = out > 0 ? (reasoning / out) * costOut : 0;

				return h("div", { className: "uh-card" }, [
					h("div", { className: "uh-cardtitle", key: "t" }, [
						h("span", { key: "a" }, "Token 构成" + (subCount > 0 ? "（含 " + String(subCount) + " 个子任务）" : "")),
						h("span", { className: "uh-spacer", key: "s" }),
						h(
							"span",
							{ className: "uh-foot", key: "r" },
							"缓存命中率 " + cacheRate.toFixed(1) + "%" + (priced ? " · 合计 ¥" + fmtCost(cost) : ""),
						),
					]),
					h("div", { className: "uh-bar", key: "bar" }, [
						h("span", {
							key: "h",
							style: { width: pct(hit) + "%", background: "var(--dsw-alias-state-success-primary)" },
							title: "缓存命中",
						}),
						h("span", {
							key: "m",
							style: { width: pct(miss) + "%", background: "var(--dsw-alias-brand-primary)" },
							title: "缓存未命中",
						}),
						h("span", {
							key: "o",
							style: { width: pct(out) + "%", background: "var(--dsw-alias-state-warn-primary)" },
							title: "输出",
						}),
					]),
					h("div", { className: "uh-legend", key: "lg" }, [
						h("span", { key: "h" }, [
							h("i", { style: { background: "var(--dsw-alias-state-success-primary)" }, key: "i" }),
							"缓存命中 " + fmtTokens(hit),
						]),
						h("span", { key: "m" }, [
							h("i", { style: { background: "var(--dsw-alias-brand-primary)" }, key: "i" }),
							"缓存未命中 " + fmtTokens(miss),
						]),
						h("span", { key: "o" }, [
							h("i", { style: { background: "var(--dsw-alias-state-warn-primary)" }, key: "i" }),
							"输出 " + fmtTokens(out),
						]),
					]),
					h("div", { className: "uh-rows", key: "rows" }, [
						Row("输入 · 缓存命中", fmtNum(hit, 0) + " tokens" + money(costHit), "h"),
						Row("输入 · 缓存未命中", fmtNum(miss, 0) + " tokens" + money(costMiss), "m"),
						Row("输出", fmtNum(out, 0) + " tokens" + money(costOut), "o"),
						Row(
							"　└ 其中推理输出",
							reported
								? fmtNum(reasoning, 0) + " tokens" + (priced ? " · ≈¥" + fmtCost(reasoningCost) + "（已含在输出内）" : "（已含在输出内）")
								: "该模型未上报",
							"r",
						),
						Row("合计", fmtNum(hit + miss + out, 0) + " tokens" + (priced ? " · ¥" + fmtCost(cost) : ""), "t"),
					]),
					h(
						"div",
						{ className: "uh-note", key: "n" },
						"本卡片把主 agent 与全部子任务（含更深层后代）合并统计，不分子任务拆分；只看主 agent 自身请见下方「本会话汇总」。推理 token 由模型作为输出的一部分上报，按输出单价计费，不额外收费。",
					),
				]);
			}

			function TurnSection() {
				const usage = store.usage;
				if (!usage || !usage.ok || !Array.isArray(usage.turns) || usage.turns.length === 0) {
					return h("div", { className: "uh-card" }, [
						h("div", { className: "uh-cardtitle", key: "t" }, "按轮明细"),
						h("div", { className: "uh-empty", key: "e" }, "该会话还没有产生可计费的模型调用。"),
					]);
				}
				const priced = typeof usage.costHit === "number";
				const reported = Number(usage.reasoningCalls) > 0;
				const rows = usage.turns.slice(-30).reverse();
				const head = h("div", { className: "uh-tr th uh-tn", key: "head" }, [
					h("span", { className: "uh-c1", key: "a" }, "轮次"),
					h("span", { key: "b" }, "时段"),
					h("span", { key: "c", title: "缓存命中的输入 token 及其费用" }, "命中"),
					h("span", { key: "d", title: "缓存未命中的输入 token 及其费用" }, "未命中"),
					h("span", { key: "e", title: "输出 token 及其费用" }, "输出"),
					h("span", { key: "f", title: "推理 token 已包含在输出内，按输出单价计费" }, "其中推理"),
					h("span", { key: "g" }, "费用"),
				]);
				const body = rows.map((turn) =>
					h("div", { className: "uh-tr uh-tn", key: String(turn.turn) + "-" + String(turn.at) }, [
						h("span", { className: "uh-c1", key: "a" }, "#" + String(turn.turn || "-")),
						h("span", { className: turn.peak ? "uh-peak" : "uh-off", key: "b" }, turn.peak ? "峰时" : "谷时"),
						Cell("c", turn.inputHit, priced ? Number(turn.costHit) || 0 : null),
						Cell("d", turn.inputMiss, priced ? Number(turn.costMiss) || 0 : null),
						Cell("e", turn.output, priced ? Number(turn.costOut) || 0 : null),
						reported
							? Number(turn.reasoning) > 0
								? Cell(
										"f",
										Number(turn.reasoning),
										priced && Number(turn.output) > 0
											? (Number(turn.reasoning) / Number(turn.output)) * (Number(turn.costOut) || 0)
											: null,
										true,
									)
								: h("span", { className: "uh-rsn", key: "f" }, "—")
							: h("span", { className: "uh-rsn", key: "f" }, "–"),
						h("span", { key: "g" }, "¥" + fmtCost(turn.cost)),
					]),
				);
				return h("div", { className: "uh-card" }, [
					h("div", { className: "uh-cardtitle", key: "t" }, [
						h("span", { key: "a" }, "按轮明细"),
						h("span", { className: "uh-spacer", key: "s" }),
						h("span", { className: "uh-foot", key: "r" }, "最近 " + String(rows.length) + " 轮"),
					]),
					h("div", { className: "uh-table", key: "tb" }, [head].concat(body)),
					h(
						"div",
						{ className: "uh-note", key: "n" },
						(reported
							? "每格上排是该桶 token，下排是它这一轮花掉的钱；命中 + 未命中 + 输出 等于费用列。"
							: "该模型未上报推理 token，因此「其中推理」留空。") +
							"「其中推理」的 ≈¥ 是按 token 比例从该轮输出费用里拆出来的，已含在「输出」格，不额外收费。",
					),
				]);
			}

			/**
			 * Subagent/child-task tree: status, tokens and cost per child, aggregated
			 * under the selected session. This is the section that makes a finished
			 * child's spend visible, since the sidebar never lists subagent sessions.
			 */
			function SubagentSection() {
				const data = store.subagents;
				if (!data || data.ok !== true) {
					return h("div", { className: "uh-card" }, [
						h("div", { className: "uh-cardtitle", key: "t" }, "子任务用量"),
						h(
							"div",
							{ className: "uh-empty", key: "e" },
							data && data.reason ? String(data.reason) : "正在统计…",
						),
					]);
				}
				const rows = Array.isArray(data.rows) ? data.rows : [];
				if (rows.length === 0) {
					return h("div", { className: "uh-card" }, [
						h("div", { className: "uh-cardtitle", key: "t" }, "子任务用量"),
						h("div", { className: "uh-empty", key: "e" }, "该会话还没有子任务 / subagent。"),
					]);
				}
				const totals = data.totals || {};
				const priced = typeof totals.costHit === "number";
				const reported = Number(totals.reasoningCalls) > 0;
				const head = h("div", { className: "uh-tr th uh-sg", key: "head" }, [
					h("span", { className: "uh-c1", key: "a" }, "子任务"),
					h("span", { key: "b" }, "状态"),
					h("span", { key: "c", title: "缓存命中的输入 token 及其费用" }, "命中"),
					h("span", { key: "d", title: "缓存未命中的输入 token 及其费用" }, "未命中"),
					h("span", { key: "e", title: "输出 token 及其费用" }, "输出"),
					h("span", { key: "f", title: "推理 token 已包含在输出内，按输出单价计费" }, "其中推理"),
					h("span", { key: "g" }, "费用"),
				]);
				const body = rows.map((row) => {
					const depth = Math.max(0, Math.min(6, Number(row.depth) || 1));
					const indent = (depth - 1) * 12;
					const running = row.status === "running";
					const unavailable = row.status === "unavailable";
					const rowPriced = priced && typeof row.costHit === "number";
					const reasoning = Number(row.reasoning) || 0;
					const output = Number(row.output) || 0;
					const reasoningCost =
						rowPriced && output > 0 ? (reasoning / output) * (Number(row.costOut) || 0) : null;
					return h("div", { className: "uh-tr uh-sg", key: String(row.id) }, [
						h("span", { className: "uh-c1", key: "a" }, [
							h("i", { className: "uh-ind", key: "i", style: { width: indent + "px" } }),
							h("em", { className: "uh-lb", key: "l", title: String(row.id) }, String(row.label || "子任务")),
						]),
						h(
							"span",
							{ className: "uh-stt " + (running ? "uh-run" : unavailable ? "uh-bad" : "uh-done"), key: "b" },
							running ? "运行中" : unavailable ? "不可读" : "已结束",
						),
						Cell("c", row.inputHit, rowPriced ? Number(row.costHit) || 0 : null),
						Cell("d", row.inputMiss, rowPriced ? Number(row.costMiss) || 0 : null),
						Cell("e", row.output, rowPriced ? Number(row.costOut) || 0 : null),
						reported && reasoning > 0
							? Cell("f", reasoning, reasoningCost, true)
							: h("span", { className: "uh-rsn", key: "f" }, reported ? "—" : "–"),
						h("span", { key: "g" }, "¥" + fmtCost(row.cost)),
					]);
				});
				const total = typeof data.total === "number" ? data.total : rows.length;
				const remaining = Math.max(0, total - rows.length);
				const running = Number(totals.running) || 0;
				return h("div", { className: "uh-card" }, [
					h("div", { className: "uh-cardtitle", key: "t" }, [
						h("span", { key: "a" }, "子任务用量"),
						h("span", { className: "uh-spacer", key: "s" }),
						h(
							"span",
							{ className: "uh-foot", key: "r" },
							"共 " + String(total) + " 个子任务 · 合计 ¥" + fmtCost(totals.cost || 0) + " · " + fmtTokens(totals.totalTokens || 0) +
								(running > 0 ? " · 运行中 " + String(running) : ""),
						),
					]),
					h("div", { className: "uh-table", key: "tb" }, [head].concat(body)),
					remaining > 0
						? h("div", { className: "uh-more", key: "more" }, [
								h(
									"span",
									{ className: "uh-foot", key: "l" },
									"已展开 " + String(rows.length) + " / " + String(total) + " 行；上方合计已包含全部子任务。",
								),
								h(
									"button",
									{
										className: "uh-btn",
										key: "b",
										type: "button",
										onClick: () => {
											store.subLimit = store.subLimit + SUBAGENT_PAGE;
											emit();
											void load(false);
										},
									},
									"加载更多（+" + String(Math.min(SUBAGENT_PAGE, remaining)) + "）",
								),
							])
						: null,
					h(
						"div",
						{ className: "uh-note", key: "n" },
						"每格上排是该桶 token、下排是它花掉的钱；「其中推理」属于输出的一部分，按输出单价计费。子任务费用按其每次模型调用发生时刻的峰/谷单价累计；已结束的子任务从持久化日志中读取，因此不会随会话卸载而消失。合计始终覆盖全部子任务，仅明细按需展开。",
					),
				]);
			}

			function openUsagePanel() {
				const layout = ctx.get("layout");
				if (layout !== undefined && typeof layout.selectPanel === "function") {
					layout.selectPanel("usage-hud");
				}
			}

			function HeaderPill(props) {
				useStore();
				const sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";

				React.useEffect(() => {
					if (sessionId && store.followSession && store.selectedId !== sessionId) {
						store.selectedId = sessionId;
						store.usage = null;
						store.subagents = null;
						store.subLimit = SUBAGENT_PAGE;
						emit();
						void load(false);
					}
				}, [sessionId]);

				const now = store.now;
				const peak = isPeak(now);
				const left = nextBoundary(now) - now;
				const balance = store.balance;
				const usage = store.usage;
				const balanceReady = balance && balance.ok;
				const low = balanceReady && balance.total < 5;
				const symbol = balanceReady && balance.currency === "USD" ? "$" : "¥";
				const usageReady = usage && usage.ok && (!sessionId || usage.sessionId === sessionId);
				const soon = !peak && left < 30 * 60000;

				const balanceText = balanceReady
					? symbol + fmtMoney(balance.total)
					: balance && !balance.ok
						? "--"
						: "···";

				return h(
					"button",
					{
						type: "button",
						className: "uh-pill",
						key: "pill",
						onClick: openUsagePanel,
						title: "余额 / 本会话自身费用估算（不含子任务）/ 峰谷时段 —— 点击打开用量面板",
					},
					[
						h("span", { className: "uh-pseg" + (low ? " uh-low" : ""), key: "b" }, [
							h("span", { className: "uh-pk", key: "k" }, "余额"),
							h("span", { className: "uh-pv", key: "v" }, balanceText),
						]),
						h("span", { className: "uh-pseg", key: "c" }, [
							h("span", { className: "uh-pk", key: "k" }, "本会话"),
							h("span", { className: "uh-pv", key: "v" }, usageReady ? "≈" + fmtCost(usage.cost) : "···"),
						]),
						h(
							"span",
							{
								className: "uh-pseg " + (peak || soon ? "uh-peak" : "uh-off"),
								key: "t",
								title: peak ? "高峰时段 · 全价" : "空闲时段 · 半价",
							},
							[
								h("span", { className: "uh-pdot", key: "d" }),
								h("span", { className: "uh-ps", key: "l" }, peak ? "峰时" : soon ? "将峰" : "谷时"),
								h("span", { className: "uh-pw", key: "w" }, fmtDurationShort(left)),
							],
						),
					],
				);
			}

			function UsagePanel() {
				useStore();
				const now = store.now;
				const usage = store.usage;
				const balance = store.balance;
				const peak = isPeak(now);
				const ready = usage && usage.ok;
				const balanceReady = balance && balance.ok;
				const low = balanceReady && balance.total < 5;
				const symbol = balanceReady && balance.currency === "USD" ? "$" : "¥";

				/* Consumption cards read session-wide: this session plus its whole subtree,
				   matching the Token 构成 card. The foot always splits the two back apart. */
				const treeOk = store.subagents !== null && store.subagents.ok === true;
				const tree = treeOk ? store.subagents.totals || {} : {};
				const subCount = treeOk ? Number(store.subagents.total) || 0 : 0;
				const count = (value) => Number(value) || 0;
				const ownCost = ready ? count(usage.cost) : 0;
				const subCost = count(tree.cost);
				const ownTurns = ready ? count(usage.turnCount) : 0;
				const subTurns = count(tree.turnCount);
				const calls = (ready ? count(usage.calls) : 0) + count(tree.calls);
				const ownHit = ready ? count(usage.inputHit) : 0;
				const subHit = count(tree.inputHit);
				const miss = (ready ? count(usage.inputMiss) : 0) + count(tree.inputMiss);
				const out = (ready ? count(usage.output) : 0) + count(tree.output);
				const scope = subCount > 0 ? h("i", { className: "uh-scope", key: "sc" }, "含子任务") : null;

				const picker = h(
					"select",
					{
						className: "uh-select",
						key: "pick",
						value: store.selectedId,
						onChange: (event) => {
							store.followSession = false;
							store.selectedId = event.target.value;
							store.usage = null;
							store.subagents = null;
							store.subLimit = SUBAGENT_PAGE;
							emit();
							void load(false);
						},
					},
					store.sessions.length === 0
						? h("option", { value: "", key: "none" }, "暂无会话")
						: store.sessions.map((row) =>
								h("option", { value: String(row.id), key: String(row.id) }, sessionLabel(row)),
							),
				);

				return h("div", { className: "uh-page" }, [
					h("div", { className: "uh-inner", key: "in" }, [
						h("div", { className: "uh-header", key: "h" }, [
							h("div", { key: "t" }, [
								h("h1", { className: "uh-title", key: "a" }, "用量与费用"),
								h(
									"p",
									{ className: "uh-sub", key: "b" },
									"DeepSeek 官方计价 · 北京时间 · " +
										(store.at ? "更新于 " + clockSeconds(store.at) : "加载中…") +
										(ready && usage.model ? " · " + String(usage.model) : ""),
								),
							]),
							h("div", { className: "uh-actions", key: "a" }, [
								picker,
								h(
									"button",
									{
										className: "uh-btn",
										key: "r",
										type: "button",
										disabled: store.loading,
										onClick: () => void load(true),
									},
									store.loading ? "刷新中…" : "刷新",
								),
							]),
						]),

						store.loading ? h(ProgressBar, { key: "prog" }) : null,

						store.error
							? h("div", { className: "uh-error", key: "err" }, "状态接口错误：" + store.error)
							: null,

						h("div", { className: "uh-grid", key: "g" }, [
							h(Stat, {
								key: "balance",
								label: "账户余额",
								accent: low ? "uh-low" : "",
								value: balanceReady
									? [h("small", { key: "s" }, symbol), h("span", { key: "v" }, fmtMoney(balance.total))]
									: balance && !balance.ok
										? "--"
										: h("span", { className: "uh-skel", key: "sk" }),
								foot: balanceReady
									? "充值 " + symbol + fmtMoney(balance.toppedUp) + " · 赠送 " + symbol + fmtMoney(balance.granted)
									: balance && !balance.ok
										? String(balance.reason || "余额不可用")
										: "读取中…",
							}),
							h(Stat, {
								key: "cost",
								label: scope ? ["预估费用", scope] : "预估费用",
								value: ready
									? [h("small", { key: "s" }, "¥"), h("span", { key: "v" }, fmtCost(ownCost + subCost))]
									: "--",
								foot: ready
									? "本会话 ¥" + fmtCost(ownCost) + " · 子任务 ¥" + fmtCost(subCost)
									: "统计中…",
							}),
							h(Stat, {
								key: "turns",
								label: scope ? ["轮数", scope] : "轮数",
								value: ready ? String(ownTurns + subTurns) : "--",
								foot: ready
									? "本会话 " + String(ownTurns) + " 轮 · 子任务 " + String(subTurns) + " 轮 · 调用 " + String(calls) + " 次"
									: "统计中…",
							}),
							h(Stat, {
								key: "cache",
								label: scope ? ["缓存命中 token", scope] : "缓存命中 token",
								value: ready ? fmtTokens(ownHit + subHit) : "--",
								foot: ready
									? "本会话 " +
										fmtTokens(ownHit) +
										" · 子任务 " +
										fmtTokens(subHit) +
										" · 未命中 " +
										fmtTokens(miss) +
										" · 输出 " +
										fmtTokens(out)
									: "统计中…",
							}),
						]),

						h("div", { className: "uh-cards", key: "c" }, [
							h(TokenSection, { key: "token" }),
							h(PeakSection, { key: "peak" }),
						]),
						h(SessionSummary, { key: "summary" }),
						h(TurnSection, { key: "turns" }),
						h(SubagentSection, { key: "subagents" }),

						h(
							"div",
							{ className: "uh-note", key: "n" },
							"费用按每次模型调用发生时刻的峰/谷单价逐次累计；余额来自 DeepSeek 计费接口，60 秒缓存一次。",
						),
					]),
				]);
			}

			ctx.slots.inject("conversation.session.header.utilities", () =>
				ctx.slots.register(
					{
						name: "conversation.session.header.utilities",
						id: "usage-hud-pill",
						order: 20,
						// 0.2.2 头部工具槽把会话 id 交给 inject 回调（不在默认 props 里），
						// 显式转成 props.sessionId，pill 才会跟随当前会话。
						inject: (sessionId) => ({ sessionId }),
					},
					HeaderPill,
				),
			);
			ctx.slots.inject("sidebar.panellist", () =>
				ctx.slots.register({ name: "sidebar.panellist", id: "usage-hud", order: 40, label: "用量" }, PanelIcon),
			);
			ctx.slots.inject("main", () =>
				ctx.slots.register({ name: "main", key: "usage-hud" }, UsagePanel),
			);
		}

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	},
});
