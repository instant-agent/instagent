// And.Bot — Tabbit Skill Script v3
// iframe relay to bypass CSP on sites like X/Twitter
(function () {
  if (window.__andbot_loaded) return;
  window.__andbot_loaded = true;

  const RELAY_URL = "https://api.and.bot/relay";
  const MAX_TOKENS = 1200;

  // ── CSS ──
  const css = document.createElement("style");
  css.textContent = `
    #ab-fab{position:fixed;bottom:24px;right:24px;z-index:2147483647;height:40px;padding:0 16px;border-radius:20px;background:#2d5a3d;color:#fff;border:none;cursor:pointer;font-size:13px;font-weight:600;font-family:-apple-system,sans-serif;box-shadow:0 2px 12px rgba(0,0,0,.3);display:flex;align-items:center;gap:6px;transition:transform .15s,opacity .15s;opacity:.85}
    #ab-fab:hover{transform:scale(1.05);opacity:1}
    #ab-fab .dot{width:8px;height:8px;border-radius:50%;background:#5fe088;flex-shrink:0}
    #ab-fab.picking{background:#c47a20}
    #ab-fab.picking .dot{background:#ffe066}
    #ab-panel{position:fixed;bottom:80px;right:24px;z-index:2147483647;width:400px;background:#1a1a1a;color:#e0e0e0;border-radius:12px;box-shadow:0 4px 24px rgba(0,0,0,.4);font-family:-apple-system,sans-serif;font-size:14px;display:none;flex-direction:column;overflow:hidden}
    #ab-panel.open{display:flex}
    .ab-hdr{padding:10px 16px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #333}
    .ab-hdr span{font-weight:600;font-size:13px}
    .ab-close{background:none;border:none;color:#888;cursor:pointer;font-size:18px;padding:0 4px}
    .ab-tabs{display:flex;gap:4px;padding:8px 12px;border-bottom:1px solid #333}
    .ab-tab{padding:4px 10px;border-radius:6px;border:1px solid #444;background:none;color:#aaa;cursor:pointer;font-size:12px}
    .ab-tab.on{background:#2d5a3d;color:#fff;border-color:#2d5a3d}
    .ab-ctx{padding:8px 12px;font-size:11px;color:#999;max-height:120px;overflow-y:auto;border-bottom:1px solid #333;display:none;line-height:1.4;cursor:pointer}
    .ab-ctx:hover{color:#bbb}
    .ab-ctx .ab-ctx-label{color:#5fe088;font-weight:600;font-size:10px;text-transform:uppercase;margin-bottom:4px}
    .ab-dir{padding:8px 12px;border-bottom:1px solid #333}
    .ab-dir textarea{width:100%;background:#111;color:#ddd;border:1px solid #333;border-radius:6px;padding:8px;font-size:13px;resize:none;height:40px;font-family:inherit}
    .ab-dir textarea::placeholder{color:#666}
    .ab-draft{padding:0;border-top:1px solid #333;display:flex;flex-direction:column}
    .ab-draft textarea{width:100%;min-height:120px;max-height:260px;background:#111;color:#e0e0e0;border:none;padding:12px;font-size:13px;line-height:1.5;resize:none;font-family:inherit}
    .ab-draft textarea::placeholder{color:#555}
    .ab-draft textarea:focus{outline:none;background:#151515}
    .ab-acts{padding:8px 12px;display:flex;gap:8px;border-top:1px solid #333}
    .ab-btn{flex:1;padding:7px 0;border-radius:6px;border:none;cursor:pointer;font-size:12px;font-weight:600}
    .ab-gen{background:#2d5a3d;color:#fff}
    .ab-gen:hover{background:#1e4a2e}
    .ab-gen.stop{background:#8b2500}
    .ab-paste{background:#333;color:#ddd}
    .ab-paste:hover{background:#444}
    .ab-pick-overlay{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483646;cursor:crosshair}
    .ab-pick-highlight{position:absolute;z-index:2147483646;border:2px solid #5fe088;background:rgba(95,224,136,.08);border-radius:4px;pointer-events:none;transition:all .05s}
    .ab-status{padding:6px 12px;font-size:11px;color:#888;text-align:center;border-bottom:1px solid #333}
  `;
  document.head.appendChild(css);

  // ── iframe relay ──
  // CSP on sites like X blocks fetch to api.and.bot.
  // We load a hidden iframe from api.and.bot/relay which makes
  // same-origin fetch calls and relays results via postMessage.
  let relay = null;
  let relayReady = false;
  let relayQueue = []; // callbacks waiting for relay ready
  let msgCallbacks = {};
  let reqId = 0;

  function initRelay() {
    if (relay) return;
    relay = document.createElement("iframe");
    relay.src = RELAY_URL;
    relay.style.cssText = "display:none!important;width:0;height:0;border:0;position:fixed;top:-9999px";
    document.body.appendChild(relay);

    window.addEventListener("message", (e) => {
      if (!e.data || !e.data.type) return;
      if (e.data.type === "andbot-ready") {
        relayReady = true;
        relayQueue.forEach((fn) => fn());
        relayQueue = [];
        return;
      }
      if (e.data.type === "andbot-res" && e.data.id != null) {
        const cb = msgCallbacks[e.data.id];
        if (cb) cb(e.data);
      }
    });
  }

  function whenRelayReady() {
    return new Promise((resolve) => {
      if (relayReady) return resolve();
      relayQueue.push(resolve);
      // Timeout: if relay never loads, reject
      setTimeout(() => resolve(), 8000);
    });
  }

  // Send request through relay iframe
  function relayAsk(payload, onChunk, onDone, onError) {
    const id = ++reqId;
    msgCallbacks[id] = (msg) => {
      if (msg.error) { delete msgCallbacks[id]; onError(msg.error); }
      else if (msg.chunk) onChunk(msg.chunk);
      else if (msg.end) { delete msgCallbacks[id]; onDone(); }
    };
    relay.contentWindow.postMessage({ type: "andbot-req", id, payload }, "*");
    return id;
  }

  // ── State ──
  let mode = "reply";
  let picking = false;
  let generating = false;
  let currentReqId = null;
  let lastFocusedInput = null;
  let contextText = "";

  // ── DOM ──
  const fab = document.createElement("button");
  fab.id = "ab-fab";
  fab.innerHTML = '<span class="dot"></span>And.Bot';
  document.body.appendChild(fab);

  const panel = document.createElement("div");
  panel.id = "ab-panel";
  panel.innerHTML = `
    <div class="ab-hdr"><span>And.Bot</span><button class="ab-close">\u00d7</button></div>
    <div class="ab-tabs">
      <button class="ab-tab on" data-m="reply">Reply</button>
      <button class="ab-tab" data-m="post">Post</button>
    </div>
    <div class="ab-status" id="ab-status">Click on a post to select it, or click "Select Content" below</div>
    <div class="ab-ctx" id="ab-ctx"><div class="ab-ctx-label">Selected content (click to re-select)</div><div id="ab-ctx-text"></div></div>
    <div class="ab-dir"><textarea id="ab-dir" placeholder="Direction (optional): e.g. 'agree and share my cloud drive story'"></textarea></div>
    <div class="ab-draft"><textarea id="ab-draft" placeholder="Draft will appear here... editable after generation"></textarea></div>
    <div class="ab-acts">
      <button class="ab-btn ab-gen" id="ab-gen">Select Content</button>
      <button class="ab-btn ab-paste" id="ab-paste">Paste</button>
    </div>`;
  document.body.appendChild(panel);

  const ctxBox = panel.querySelector("#ab-ctx");
  const ctxText = panel.querySelector("#ab-ctx-text");
  const statusBar = panel.querySelector("#ab-status");
  const dirInput = panel.querySelector("#ab-dir");
  const draftArea = panel.querySelector("#ab-draft");
  const genBtn = panel.querySelector("#ab-gen");
  const pasteBtn = panel.querySelector("#ab-paste");

  // ── Helpers ──
  function setStatus(msg) { statusBar.textContent = msg; statusBar.style.display = msg ? "block" : "none"; }
  function showCtx(text) {
    contextText = text;
    ctxText.textContent = text.slice(0, 1500);
    ctxBox.style.display = "block";
    setStatus("");
    genBtn.textContent = "Generate";
    genBtn.classList.remove("stop");
  }

  // ── Pick mode ──
  let overlay = null, highlight = null, hoveredEl = null;

  function startPicking() {
    picking = true;
    fab.classList.add("picking");
    fab.innerHTML = '<span class="dot"></span>Click a post...';
    setStatus("Hover over content and click to select");
    overlay = document.createElement("div");
    overlay.className = "ab-pick-overlay";
    document.body.appendChild(overlay);
    highlight = document.createElement("div");
    highlight.className = "ab-pick-highlight";
    document.body.appendChild(highlight);
    overlay.addEventListener("mousemove", onPickMove);
    overlay.addEventListener("click", onPickClick);
    document.addEventListener("keydown", onPickEsc);
  }

  function stopPicking() {
    picking = false;
    fab.classList.remove("picking");
    fab.innerHTML = '<span class="dot"></span>And.Bot';
    if (overlay) { overlay.remove(); overlay = null; }
    if (highlight) { highlight.remove(); highlight = null; }
    document.removeEventListener("keydown", onPickEsc);
    hoveredEl = null;
  }

  function onPickMove(e) {
    overlay.style.pointerEvents = "none";
    const el = document.elementFromPoint(e.clientX, e.clientY);
    overlay.style.pointerEvents = "";
    if (!el || panel.contains(el) || el === fab) { highlight.style.display = "none"; return; }
    let target = el;
    for (let i = 0; i < 5; i++) {
      if (!target.parentElement || target.parentElement === document.body) break;
      const t = target.innerText ? target.innerText.trim() : "";
      if (t.length > 60) break;
      target = target.parentElement;
    }
    hoveredEl = target;
    const rect = target.getBoundingClientRect();
    highlight.style.display = "block";
    highlight.style.left = (rect.left + window.scrollX - 2) + "px";
    highlight.style.top = (rect.top + window.scrollY - 2) + "px";
    highlight.style.width = (rect.width + 4) + "px";
    highlight.style.height = (rect.height + 4) + "px";
  }

  function onPickClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!hoveredEl) return;
    const text = hoveredEl.innerText ? hoveredEl.innerText.trim() : "";
    stopPicking();
    if (text.length > 5) {
      showCtx(text);
      doGenerate();
    } else {
      setStatus("Selected element has no text. Try again.");
    }
  }

  function onPickEsc(e) { if (e.key === "Escape") stopPicking(); }

  ctxBox.onclick = () => { if (!generating) startPicking(); };

  // ── FAB ──
  fab.onclick = () => {
    if (picking) { stopPicking(); return; }
    if (panel.classList.contains("open")) {
      panel.classList.remove("open");
      stopGeneration();
      return;
    }
    panel.classList.add("open");
    initRelay();
    if (mode === "reply" && !contextText) startPicking();
  };

  panel.querySelector(".ab-close").onclick = () => {
    panel.classList.remove("open");
    stopPicking();
    stopGeneration();
  };

  // ── Tabs ──
  panel.querySelectorAll(".ab-tab").forEach((t) => {
    t.onclick = () => {
      panel.querySelectorAll(".ab-tab").forEach((b) => b.classList.remove("on"));
      t.classList.add("on");
      mode = t.dataset.m;
      if (mode === "reply") {
        ctxBox.style.display = contextText ? "block" : "none";
        dirInput.placeholder = "Direction (optional): e.g. 'agree and share my cloud drive story'";
        if (!contextText) { setStatus("Click 'Select Content' to pick a post"); genBtn.textContent = "Select Content"; }
      } else {
        ctxBox.style.display = "none";
        dirInput.placeholder = "Topic: e.g. 'my take on AI product management in 2026'";
        setStatus("");
        genBtn.textContent = "Generate";
      }
    };
  });

  // ── Auto-show on input focus ──
  const INPUT_SEL = 'textarea, [contenteditable="true"][role="textbox"], [contenteditable="true"][aria-label]';
  document.addEventListener("focusin", (e) => {
    const el = e.target.closest(INPUT_SEL);
    if (!el || panel.contains(el)) return;
    lastFocusedInput = el;
    if (!panel.classList.contains("open")) {
      panel.classList.add("open");
      initRelay();
      mode = "reply";
      panel.querySelectorAll(".ab-tab").forEach((b) => b.classList.remove("on"));
      panel.querySelector('[data-m="reply"]').classList.add("on");
      if (!contextText) startPicking();
    }
  }, true);

  // ── Stop generation ──
  function stopGeneration() {
    if (currentReqId && msgCallbacks[currentReqId]) {
      delete msgCallbacks[currentReqId];
    }
    currentReqId = null;
    generating = false;
  }

  // ── Generate ──
  genBtn.onclick = () => {
    if (generating) { stopGeneration(); genBtn.textContent = "Re-generate"; genBtn.classList.remove("stop"); setStatus("Stopped"); return; }
    if (mode === "reply" && !contextText) { startPicking(); return; }
    doGenerate();
  };

  async function doGenerate() {
    if (generating) return;
    const direction = dirInput.value.trim();
    let userMsg = "";
    const lang = /[\u4e00-\u9fff]/.test(contextText || direction) ? "zh" : "en";

    if (mode === "reply") {
      userMsg = lang === "zh"
        ? `以下是一条社交媒体帖子，请以我（衣鹏）的角度写一条简短的回复或评论：\n\n${contextText}`
        : `Here is a social media post. Write a short reply or comment from my (Peng's) perspective:\n\n${contextText}`;
      if (direction) {
        userMsg += lang === "zh" ? `\n\n我的方向：${direction}` : `\n\nMy direction: ${direction}`;
      }
    } else {
      const topic = direction || "general AI and product thoughts";
      userMsg = lang === "zh"
        ? `请以我（衣鹏）的角度写一条社交媒体帖子，主题：${topic}`
        : `Write a social media post from my (Peng's) perspective about: ${topic}`;
    }

    generating = true;
    draftArea.value = "";
    genBtn.textContent = "Stop";
    genBtn.classList.add("stop");
    setStatus("Connecting...");

    const payload = {
      mode: "social", // the ghostwriter prompt lives on the server
      messages: [
        { role: "user", content: userMsg },
      ],
      max_tokens: MAX_TOKENS,
    };

    initRelay();
    await whenRelayReady();

    if (!relayReady) {
      draftArea.value = "[Error: Could not connect to api.and.bot relay. Please refresh and try again.]";
      generating = false;
      genBtn.textContent = "Re-generate";
      genBtn.classList.remove("stop");
      return;
    }

    setStatus("Generating...");

    currentReqId = relayAsk(
      payload,
      // onChunk
      (chunk) => {
        if (chunk.text) {
          draftArea.value += chunk.text;
          draftArea.scrollTop = draftArea.scrollHeight;
        }
      },
      // onDone
      () => {
        generating = false;
        currentReqId = null;
        genBtn.textContent = "Re-generate";
        genBtn.classList.remove("stop");
        setStatus("Draft ready — edit below, then Paste");
      },
      // onError
      (err) => {
        draftArea.value += "\n[Error: " + err + "]";
        generating = false;
        currentReqId = null;
        genBtn.textContent = "Re-generate";
        genBtn.classList.remove("stop");
        setStatus("Error occurred");
      }
    );
  }

  // ── Paste ──
  function pasteInto(el, text) {
    if (!el) return false;
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const setter = Object.getOwnPropertyDescriptor(
        el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, "value"
      ).set;
      setter.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    } else {
      el.textContent = text;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: text }));
    }
    return true;
  }

  pasteBtn.onclick = () => {
    const text = draftArea.value.trim();
    if (!text) return;
    const box = lastFocusedInput || document.querySelector(INPUT_SEL);
    if (box && !panel.contains(box)) {
      pasteInto(box, text);
      panel.classList.remove("open");
    } else {
      navigator.clipboard.writeText(text).then(() => {
        pasteBtn.textContent = "Copied!";
        setTimeout(() => (pasteBtn.textContent = "Paste"), 1500);
      });
    }
  };
})();
