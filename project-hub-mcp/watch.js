// Watch: every cron tick, compare what the project looks like now with what it looked like
// last time, and record what changed as events (releases, PRs, alerts, …). Consumers:
//  - hub_updates (MCP tool): events since a subscriber's cursor, so a scheduled DingTalk task
//    only reports what is new;
//  - an optional DingTalk group robot (DINGTALK_WEBHOOK [+ DINGTALK_SECRET]) for instant push.
//
// The first run only records the current state; it never floods with history.

const STATE = "watch:state";
const EVENTS = "watch:events";
const KEEP_MS = 7 * 24 * 3600_000;
const cap = (arr, n) => arr.slice(Math.max(0, arr.length - n));

export function makeWatch(h) {
  const { iso, short, githubCommits, ciRuns, gh, alerts, prodErrors, cfDeployments, cfAudit, listNotes, claudeTasks } = h;

  async function load(env) {
    const s = (await env.HUB.get(STATE, "json")) || {};
    return { init: false, main: [], pending: [], ci: [], prs: {}, alertKeys: [], health: {}, errKeys: {}, deploys: [], audit: [], queue: [], notes: [], ctasks: {}, lastErrCheck: 0, ...s };
  }

  async function run(env, { force = false } = {}) {
    const s = await load(env);
    const first = !s.init;
    const ev = [];
    const add = (kind, level, title, detail, url) => ev.push({ kind, level, title: short(title, 200), detail: detail ? short(detail, 900) : undefined, url });
    const step = async (name, fn) => { try { await fn(); } catch (e) { console.log("watch step failed", name, e.message); } };

    // main commits: remember the ones not yet announced; the release event lists them
    await step("main", async () => {
      const { commits } = await githubCommits(env, { branch: "main", limit: 20 });
      for (const c of [...commits].reverse()) {
        if (s.main.includes(c.sha)) continue;
        s.main.push(c.sha);
        if (!first) s.pending.push({ sha: c.sha, title: c.title, author: c.author });
      }
      s.main = cap(s.main, 60); s.pending = cap(s.pending, 40);
    });

    // CI: a finished run on main = a release (success or failure); other failures too
    await step("ci", async () => {
      const { runs } = await ciRuns(env, { limit: 15 });
      for (const r of [...runs].reverse()) {
        if (r.status !== "completed" || s.ci.includes(r.id)) continue;
        if (Date.now() - Date.parse(r.updated) > 24 * 3600_000) { s.ci.push(r.id); continue; }
        s.ci.push(r.id);
        if (first) continue;
        const failed = (r.failed || []).map?.((f) => `${f.job}${f.steps?.length ? "：" + f.steps.join("、") : ""}`).join("；");
        if (r.branch === "main" && r.event === "push") {
          const upto = s.pending.findIndex((p) => p.sha === r.commit);
          const shipped = upto >= 0 ? s.pending.splice(0, upto + 1) : [];
          const list = shipped.length ? shipped.map((p) => `· ${p.sha} ${p.title}`).join("\n") : `· ${r.commit} ${r.title}`;
          if (r.conclusion === "success") add("release", "normal", `上线完成 ${r.commit}（${shipped.length || 1} 个提交）`, list, r.url);
          else if (r.conclusion === "failure") add("release_failed", "urgent", `上线失败 ${r.commit}`, `${failed || r.workflow}\n${list}`, r.url);
        } else if (r.conclusion === "failure") {
          add("ci_failed", r.branch === "main" ? "urgent" : "normal", `CI 失败：${r.workflow} · ${r.branch}`, `${r.title}${failed ? "\n" + failed : ""}`, r.url);
        }
      }
      s.ci = cap(s.ci, 120);
    });

    // PRs: opened, merged, closed
    await step("prs", async () => {
      const list = await gh(env, `/repos/${env.GH_REPO}/pulls?state=all&per_page=20&sort=updated&direction=desc`);
      for (const p of list) {
        const now = p.merged_at ? "merged" : p.state;
        const was = s.prs[p.number];
        s.prs[p.number] = now;
        if (first || was === now) continue;
        const who = p.user?.login || "";
        if (!was && now === "open") add("pr_opened", "normal", `新 PR #${p.number}：${p.title}`, `${who} · ${p.head?.ref} → ${p.base?.ref}`, p.html_url);
        else if (now === "merged") add("pr_merged", "normal", `PR 已合并 #${p.number}：${p.title}`, `${who} · ${p.head?.ref} → ${p.base?.ref}`, p.html_url);
        else if (now === "closed") add("pr_closed", "normal", `PR 已关闭（未合并）#${p.number}：${p.title}`, who, p.html_url);
      }
      const keys = Object.keys(s.prs).sort((a, b) => b - a).slice(0, 80);
      s.prs = Object.fromEntries(keys.map((k) => [k, s.prs[k]]));
    });

    // alerts: Cloudflare notifications, alert lines the workers log, sites going down / coming back
    await step("alerts", async () => {
      const a = await alerts(env, { hours: 1 });
      for (const n of a.cloudflare_notifications || []) {
        const k = `cf|${n.at}|${n.name}`;
        if (s.alertKeys.includes(k)) continue;
        s.alertKeys.push(k);
        if (!first) add("alert", "urgent", `Cloudflare 告警：${n.name}`, n.body);
      }
      for (const l of a.logged_alerts || []) {
        const k = `log|${l.at}|${l.worker}|${l.match}`;
        if (s.alertKeys.includes(k)) continue;
        s.alertKeys.push(k);
        if (!first) add("alert", "urgent", `告警日志「${l.match}」· ${l.worker}`, l.message);
      }
      s.alertKeys = cap(s.alertKeys, 300);
    });
    await step("health", async () => {
      const r = await h.health(env);
      for (const c of r.checks) {
        const prev = s.health[c.url] || { fails: 0, down: false };
        if (c.ok) {
          if (prev.down && !first) add("recovered", "normal", `已恢复：${c.url}`, `状态 ${c.status}`);
          s.health[c.url] = { fails: 0, down: false };
        } else {
          const fails = prev.fails + 1;
          const down = prev.down || fails >= 2; // two checks in a row (≈6 min) before calling it down
          if (down && !prev.down && !first) add("down", "urgent", `服务不可达：${c.url}`, c.error || `状态 ${c.status}`);
          s.health[c.url] = { fails, down };
        }
      }
    });

    // error spikes, every 15 minutes: a message with ≥30 errors in 15 min, once per 6 h
    if (force || Date.now() - s.lastErrCheck > 14 * 60_000) await step("errors", async () => {
      s.lastErrCheck = Date.now();
      const e = await prodErrors(env, { hours: 0.25, samples: 1 });
      for (const m of e.top_messages || []) {
        if ((m.count || 0) < 30) continue;
        const k = `${m.worker}|${m.message}`;
        if (s.errKeys[k] && Date.now() - s.errKeys[k] < 6 * 3600_000) continue;
        s.errKeys[k] = Date.now();
        if (!first) add("error_spike", "urgent", `错误激增：${m.worker} 15 分钟 ${m.count} 次`, m.message);
      }
      for (const [k, t] of Object.entries(s.errKeys)) if (Date.now() - t > 24 * 3600_000) delete s.errKeys[k];
    });

    // hand deploys to production (CI would overwrite them) and Cloudflare config changes
    await step("deploys", async () => {
      const d = await cfDeployments(env, { hours: 1, limit: 20 });
      for (const w of d.changed || []) {
        if (w.staging) continue;
        for (const x of w.deployments || []) {
          const k = `${w.worker}|${x.at}`;
          if (s.deploys.includes(k)) continue;
          s.deploys.push(k);
          if (!first && !x.from_ci) add("hand_deploy", "normal", `手动部署：${w.worker}`, `不是 CI 部署的${x.source ? "（" + x.source + "）" : ""}${x.message ? " · " + x.message : ""}；CI 管的 Worker 下次发布会被覆盖`);
        }
      }
      s.deploys = cap(s.deploys, 200);
    });
    await step("audit", async () => {
      const a = await cfAudit(env, { hours: 1, limit: 30 });
      for (const c of a.changes || []) {
        const k = `${c.when}|${c.action}|${c.resource}`;
        if (s.audit.includes(k)) continue;
        s.audit.push(k);
        // 11-24: a deploy writes a dozen audit rows (script_deploy/update/schedules, routes, tail); those are already the
        // release / hand_deploy events, and 256 of them buried a PR merge. Only real configuration changes are events.
        if (/^(script_(deploy|update|schedules|settings|version|upload)|route_(create|update|delete)|tail_logs_(start|stop)|deployment_)/i.test(c.action || "")) continue;
        if (!first) add("config_change", "normal", `Cloudflare 配置变更：${c.action}`, `${c.resource}${c.info ? " · " + c.info : ""}`);
      }
      s.audit = cap(s.audit, 200);
    });

    // release queue (from the overview cache) and hub notes
    await step("queue", async () => {
      const o = await env.HUB.get("cache:overview:24", "json");
      for (const q of o?.release_queue?.waiting || []) {
        if (s.queue.includes(q.branch)) continue;
        s.queue.push(q.branch);
        if (!first) add("queued", "normal", `进发布队列：${q.branch}`, `${q.unmerged_commits} 个提交 · ${q.title}`);
      }
      s.queue = cap(s.queue, 600);
    });
    await step("notes", async () => {
      const { notes } = await listNotes(env, { limit: 10 });
      for (const n of [...notes].reverse()) {
        if (s.notes.includes(n.id)) continue;
        s.notes.push(n.id);
        if (!first) add("note", "normal", `新留言（${n.topic}）· ${n.author}`, n.text);
      }
      s.notes = cap(s.notes, 100);
    });

    // a coding task handed to Claude (a2a.js): one event when it is taken in, one when it ends
    await step("claude tasks", async () => {
      const seen = {};
      for (const t of [...await claudeTasks(env, 30)].reverse()) {
        seen[t.id] = t.state;
        if (s.ctasks[t.id] === t.state || first) continue;
        if (t.state === "queued") add("claude_task", "normal", `Claude 接单 #${t.id}`, t.task);
        else if (t.state === "done") add("claude_task", "normal", `Claude 做完了 #${t.id}`, [t.summary, t.branch && `分支 ${t.branch}`, t.files?.length && `改动 ${t.files.length} 个文件`].filter(Boolean).join(" · "), t.url || undefined);
        else if (t.state === "failed" || t.state === "refused") add("claude_task", "urgent", `Claude ${t.state === "refused" ? "没接" : "没做成"} #${t.id}`, t.summary || t.task);
      }
      s.ctasks = seen;
    });

    s.init = true;
    await env.HUB.put(STATE, JSON.stringify(s));
    if (!ev.length) return { new_events: 0, first };

    const all = (await env.HUB.get(EVENTS, "json")) || [];
    let seq = all.length ? all[all.length - 1].seq : 0;
    const at = iso(Date.now());
    const stamped = ev.map((e) => ({ seq: ++seq, at, ...e }));
    const kept = all.concat(stamped).filter((e) => Date.now() - Date.parse(e.at) < KEEP_MS);
    await env.HUB.put(EVENTS, JSON.stringify(cap(kept, 500)));
    await push(env, stamped).catch((e) => console.log("dingtalk push failed", e.message));
    return { new_events: stamped.length, first };
  }

  // DingTalk group robot (optional): one markdown message per tick
  async function push(env, events) {
    if (!env.DINGTALK_WEBHOOK) return;
    const kinds = String(env.PUSH_KINDS || "release,release_failed,ci_failed,pr_opened,pr_merged,alert,down,recovered,error_spike,hand_deploy").split(",");
    const list = events.filter((e) => kinds.includes(e.kind));
    if (!list.length) return;
    const lines = list.map((e) => `${e.level === "urgent" ? "🔴" : "•"} **${e.title}**${e.detail ? "\n\n> " + e.detail.replace(/\n/g, "\n> ") : ""}${e.url ? `\n\n[查看](${e.url})` : ""}`);
    const title = list.some((e) => e.level === "urgent") ? "项目中枢 · 告警" : "项目中枢 · 动态";
    let url = env.DINGTALK_WEBHOOK;
    if (env.DINGTALK_SECRET) {
      const ts = Date.now();
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.DINGTALK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}\n${env.DINGTALK_SECRET}`));
      url += `&timestamp=${ts}&sign=${encodeURIComponent(btoa(String.fromCharCode(...new Uint8Array(sig))))}`;
    }
    const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ msgtype: "markdown", markdown: { title, text: `### ${title}\n\n${lines.join("\n\n")}` } }) });
    const j = await r.json().catch(() => ({}));
    if (j.errcode) console.log("dingtalk push rejected", j.errcode, j.errmsg);
  }

  // MCP tool: what is new for this subscriber since its last call
  async function updates(env, { subscriber = "default", level = "all", hours, peek = false, max = 40 } = {}) {
    const all = (await env.HUB.get(EVENTS, "json")) || [];
    const pick = (list) => list.filter((e) => level !== "urgent" || e.level === "urgent").slice(-Math.min(Number(max) || 40, 100));
    if (hours) {
      const since = Date.now() - Math.min(Number(hours) || 24, 168) * 3600_000;
      return { window_hours: Number(hours), events: pick(all.filter((e) => Date.parse(e.at) >= since)) };
    }
    const key = `watch:cursor:${short(subscriber, 40)}`;
    let cursor = Number(await env.HUB.get(key));
    if (!cursor) { // first call: start from the last 24 h
      const since = Date.now() - 24 * 3600_000;
      cursor = (all.find((e) => Date.parse(e.at) >= since)?.seq ?? (all.length ? all[all.length - 1].seq + 1 : 1)) - 1;
    }
    const fresh = all.filter((e) => e.seq > cursor);
    if (!peek && all.length) await env.HUB.put(key, String(all[all.length - 1].seq));
    const events = pick(fresh);
    return {
      subscriber, since_seq: cursor, events, nothing_new: events.length === 0,
      note: events.length ? "level=urgent 的是上线失败、CI 在 main 失败、告警、服务不可达、错误激增。" : "上次查看之后没有新动态。",
    };
  }

  return { run, updates };
}
