/* Persian Select Helper v2 - Obsidian plugin (plain JS, no build step)
   1) ادیتور: انتخاب بهتر متن فارسی + نوار ابزار شناور
   2) PDF   : موتور انتخاب مستقل بر پایه‌ی هندسه‌ی صفحه (نه ترتیب DOM) */
const { Plugin, PluginSettingTab, Setting, Notice, setIcon } = require("obsidian");
const { ViewPlugin, EditorView } = require("@codemirror/view");
const { EditorState } = require("@codemirror/state");

const DEFAULTS = {
  fixSelection: true,
  zwnjAsWordChar: true,
  toolbar: true,
  pdfFix: true,
  pdfToolbar: true,
  debug: false,
  fontFamily: "",
  buttons: {
    copy: true, cut: true, paste: true, paragraph: true,
    bold: true, italic: true, strike: false, highlight: true, code: false, link: true,
  },
};

/* =====================================================================
   بخش ۱: ادیتور
   ===================================================================== */
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    new Notice("کپی انجام نشد");
    return false;
  }
}

function wrapSelection(view, left, right = left) {
  const { from, to } = view.state.selection.main;
  const text = view.state.sliceDoc(from, to);
  const minLen = left.length + right.length;
  if (text.length >= minLen && text.startsWith(left) && text.endsWith(right)) {
    const inner = text.slice(left.length, text.length - right.length);
    view.dispatch({
      changes: { from, to, insert: inner },
      selection: { anchor: from, head: from + inner.length },
    });
  } else {
    view.dispatch({
      changes: { from, to, insert: left + text + right },
      selection: { anchor: from + left.length, head: from + left.length + text.length },
    });
  }
}

function selectParagraph(view) {
  const doc = view.state.doc;
  const sel = view.state.selection.main;
  let s = doc.lineAt(sel.from).number;
  let e = doc.lineAt(sel.to).number;
  while (s > 1 && doc.line(s - 1).text.trim() !== "") s--;
  while (e < doc.lines && doc.line(e + 1).text.trim() !== "") e++;
  view.dispatch({ selection: { anchor: doc.line(s).from, head: doc.line(e).to } });
}

const ACTIONS = [
  { id: "copy", icon: "copy", title: "کپی", keepOpen: false,
    run: async (view) => {
      const { from, to } = view.state.selection.main;
      if (await copyText(view.state.sliceDoc(from, to))) new Notice("کپی شد ✓", 1500);
    } },
  { id: "cut", icon: "scissors", title: "بریدن", keepOpen: false,
    run: async (view) => {
      const { from, to } = view.state.selection.main;
      if (await copyText(view.state.sliceDoc(from, to))) {
        view.dispatch({ changes: { from, to, insert: "" }, selection: { anchor: from } });
      }
    } },
  { id: "paste", icon: "clipboard-paste", title: "چسباندن", keepOpen: false,
    run: async (view) => {
      try {
        const t = await navigator.clipboard.readText();
        const { from, to } = view.state.selection.main;
        view.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + t.length } });
      } catch (e) {
        new Notice("دسترسی به کلیپ‌بورد ممکن نشد");
      }
    } },
  { id: "paragraph", icon: "pilcrow", title: "انتخاب کل پاراگراف", keepOpen: true,
    run: (view) => selectParagraph(view) },
  { id: "bold", icon: "bold", title: "بولد", keepOpen: true, run: (v) => wrapSelection(v, "**") },
  { id: "italic", icon: "italic", title: "ایتالیک", keepOpen: true, run: (v) => wrapSelection(v, "*") },
  { id: "strike", icon: "strikethrough", title: "خط‌خورده", keepOpen: true, run: (v) => wrapSelection(v, "~~") },
  { id: "highlight", icon: "highlighter", title: "هایلایت", keepOpen: true, run: (v) => wrapSelection(v, "==") },
  { id: "code", icon: "code", title: "کد", keepOpen: true, run: (v) => wrapSelection(v, "`") },
  { id: "link", icon: "link", title: "لینک داخلی [[ ]]", keepOpen: true, run: (v) => wrapSelection(v, "[[", "]]") },
];

function makeToolbarPlugin(plugin) {
  return ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.view = view;
        this.el = null;
        this.timer = null;
        this.mouseDown = false;

        this.onMouseDown = (e) => {
          if (e.button !== 0) return;
          if (this.el && this.el.contains(e.target)) return;
          this.mouseDown = true;
          this.hide();
        };
        this.onMouseUp = () => {
          if (!this.mouseDown) return;
          this.mouseDown = false;
          this.schedule(30);
        };
        this.onScroll = () => { if (this.el) this.position(); };
        this.onResize = () => this.hide();

        view.dom.addEventListener("mousedown", this.onMouseDown);
        document.addEventListener("mouseup", this.onMouseUp, true);
        view.scrollDOM.addEventListener("scroll", this.onScroll, { passive: true });
        window.addEventListener("resize", this.onResize);
      }

      update(u) {
        if (u.docChanged) { this.hide(); return; }
        if (u.selectionSet && !this.mouseDown) this.schedule(250);
        if (u.focusChanged && !u.view.hasFocus) this.hide();
      }

      schedule(delay) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.refresh(), delay);
      }

      refresh() {
        const sel = this.view.state.selection.main;
        if (sel.empty || !this.view.hasFocus) { this.hide(); return; }
        this.show();
      }

      build() {
        const el = document.createElement("div");
        el.className = "pss-toolbar";
        el.addEventListener("mousedown", (e) => e.preventDefault());
        const enabled = ACTIONS.filter((a) => plugin.settings.buttons[a.id]);
        let lastGroup = null;
        enabled.forEach((a) => {
          const group = ["copy", "cut", "paste"].includes(a.id) ? 1 : a.id === "paragraph" ? 2 : 3;
          if (lastGroup !== null && group !== lastGroup) {
            const sep = document.createElement("div");
            sep.className = "pss-sep";
            el.appendChild(sep);
          }
          lastGroup = group;
          const btn = document.createElement("button");
          btn.className = "pss-btn";
          btn.setAttribute("aria-label", a.title);
          btn.title = a.title;
          setIcon(btn, a.icon);
          btn.addEventListener("click", async (e) => {
            e.preventDefault();
            await a.run(this.view);
            this.view.focus();
            if (!a.keepOpen) this.hide();
          });
          el.appendChild(btn);
        });
        return el;
      }

      show() {
        if (!this.el) {
          this.el = this.build();
          document.body.appendChild(this.el);
        }
        this.position();
      }

      position() {
        const view = this.view;
        const sel = view.state.selection.main;
        if (sel.empty || !this.el) { this.hide(); return; }
        const a = view.coordsAtPos(sel.from, 1);
        const b = view.coordsAtPos(sel.to, -1);
        if (!a || !b) { this.el.style.visibility = "hidden"; return; }
        const rect = view.scrollDOM.getBoundingClientRect();
        if (a.bottom < rect.top || a.top > rect.bottom) { this.el.style.visibility = "hidden"; return; }
        this.el.style.visibility = "visible";
        const w = this.el.offsetWidth;
        const h = this.el.offsetHeight;
        const sameLine = Math.abs(a.top - b.top) < 4;
        const center = sameLine ? (a.left + b.left) / 2 : a.left;
        let left = center - w / 2;
        left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
        let top = a.top - h - 8;
        if (top < 8) top = b.bottom + 8;
        this.el.style.left = left + "px";
        this.el.style.top = top + "px";
      }

      hide() {
        clearTimeout(this.timer);
        if (this.el) { this.el.remove(); this.el = null; }
      }

      destroy() {
        this.hide();
        this.view.dom.removeEventListener("mousedown", this.onMouseDown);
        document.removeEventListener("mouseup", this.onMouseUp, true);
        this.view.scrollDOM.removeEventListener("scroll", this.onScroll);
        window.removeEventListener("resize", this.onResize);
      }
    }
  );
}

/* =====================================================================
   بخش ۲: موتور انتخاب PDF
   ---------------------------------------------------------------------
   ایده: انتخاب پیش‌فرض مرورگر به ترتیب DOM کار می‌کند و در PDF فارسی
   این ترتیب با ترتیب واقعی خواندن فرق دارد. پس:
   - همه‌ی تکه‌متن‌های یک صفحه اندازه‌گیری می‌شوند،
   - به خط تقسیم می‌شوند (بالا به پایین) و هر خط به ترتیب خواندن
     (راست به چپ یا چپ به راست) مرتب می‌شود،
   - موقعیت ماوس مستقیماً به «شماره‌ی نویسه» در این ترتیب تبدیل می‌شود،
   - هایلایت، کپی و انتخاب نهایی همه از همین مدل ساخته می‌شوند.
   ===================================================================== */
const RTL_RE = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/g;
const LAT_RE = /[A-Za-z]/g;
const WORD_RE = /[\p{L}\p{N}\p{M}\u200c\u200d_]/u;
const MODELS = new WeakMap();

function leafSpans(layer) {
  return Array.from(layer.getElementsByTagName("span")).filter(
    (sp) => !sp.getElementsByTagName("span").length && sp.textContent.length > 0
  );
}

/* --- ساخت مدل (بخش خالص و قابل‌تست) --- */
function layoutModel(items, layer) {
  items.sort((a, b) => a.cy - b.cy);
  const lines = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(it.cy - last.cy) < 0.5 * Math.min(it.h, last.h)) {
      last.items.push(it);
      last.cy = (last.cy * (last.items.length - 1) + it.cy) / last.items.length;
      last.h = Math.max(last.h, it.h);
    } else {
      lines.push({ cy: it.cy, h: it.h, items: [it] });
    }
  }
  for (const ln of lines) {
    const txt = ln.items.map((i) => i.text).join("");
    const rn = (txt.match(RTL_RE) || []).length;
    const ln_ = (txt.match(LAT_RE) || []).length;
    ln.rtl = rn >= ln_;
    ln.items.sort((a, b) => (ln.rtl ? b.r - a.r || b.l - a.l : a.l - b.l || a.r - b.r));
    ln.t = Math.min(...ln.items.map((i) => i.t));
    ln.b = Math.max(...ln.items.map((i) => i.b));
    ln.h = ln.b - ln.t;
  }
  lines.sort((a, b) => a.cy - b.cy);
  // بستن فاصله‌ی عمودی بین خطوط
  for (let i = 0; i < lines.length - 1; i++) {
    const gap = lines[i + 1].t - lines[i].b;
    if (gap > 0 && gap < lines[i].h * 0.9) {
      lines[i].b += gap / 2;
      lines[i + 1].t -= gap / 2;
    }
  }
  const pitches = [];
  for (let i = 1; i < lines.length; i++) {
    const d = lines[i].cy - lines[i - 1].cy;
    if (d > 0) pitches.push(d);
  }
  pitches.sort((a, b) => a - b);
  const pitch = pitches.length ? pitches[Math.floor(pitches.length / 2)] : 0;

  const ordered = [];
  let total = 0;
  for (const ln of lines) {
    for (const it of ln.items) {
      it.line = ln;
      it.start = total;
      total += it.text.length;
      ordered.push(it);
    }
  }
  const breaks = new Set();
  ordered.forEach((it, i) => {
    if (i === 0) return;
    const prev = ordered[i - 1];
    if (prev.line !== it.line) { breaks.add(it.start); return; }
    const gap = it.line.rtl ? prev.l - it.r : it.l - prev.r;
    if (gap > it.h * 0.15) breaks.add(it.start);
  });
  return {
    layer, lines, items: ordered, total, pitch, breaks,
    flat: ordered.map((i) => i.text).join(""), pageNum: 0, sig: "",
  };
}

function reorderDom(layer, ordered) {
  const set = new Set(ordered.map((i) => i.el));
  const current = leafSpans(layer).filter((sp) => set.has(sp));
  if (current.every((sp, i) => sp === ordered[i].el)) return;
  layer.querySelectorAll("br").forEach((b) => b.remove());
  const frag = document.createDocumentFragment();
  ordered.forEach((it) => frag.appendChild(it.el));
  const end = Array.from(layer.children).find((c) => c.classList.contains("endOfContent"));
  if (end) layer.insertBefore(frag, end);
  else layer.appendChild(frag);
}

function buildModel(layer) {
  const lr = layer.getBoundingClientRect();
  const items = [];
  for (const el of leafSpans(layer)) {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const node =
      el.childNodes.length === 1 && el.firstChild.nodeType === 3 ? el.firstChild : null;
    items.push({
      el, node, text: el.textContent,
      l: r.left - lr.left, r: r.right - lr.left,
      t: r.top - lr.top, b: r.bottom - lr.top,
      cy: (r.top + r.bottom) / 2 - lr.top, h: r.height,
    });
  }
  const model = layoutModel(items, layer);
  const page = layer.closest(".page");
  model.pageNum = page ? Number(page.getAttribute("data-page-number")) || 0 : 0;
  reorderDom(layer, model.items);
  return model;
}

function getModel(layer) {
  const lr = layer.getBoundingClientRect();
  const sig = layer.getElementsByTagName("span").length + "|" + Math.round(lr.width) + "|" + Math.round(lr.height);
  const c = MODELS.get(layer);
  if (c && c.sig === sig && c.items.length && c.items[0].el.isConnected) return c;
  const m = buildModel(layer);
  m.sig = sig;
  MODELS.set(layer, m);
  return m;
}

/* مستطیل هر نویسه‌ی یک تکه‌متن (نسبت به گوشه‌ی صفحه، با کش) */
function charRects(model, it) {
  if (it.cr) return it.cr;
  const n = it.text.length;
  const cr = [];
  if (it.node && it.node.data.length === n) {
    const lr = model.layer.getBoundingClientRect();
    const rg = document.createRange();
    for (let i = 0; i < n; i++) {
      rg.setStart(it.node, i);
      rg.setEnd(it.node, i + 1);
      const r = rg.getBoundingClientRect();
      cr.push({ l: r.left - lr.left, r: r.right - lr.left });
    }
  } else {
    const w = (it.r - it.l) / Math.max(n, 1);
    for (let i = 0; i < n; i++) {
      cr.push(it.line.rtl
        ? { l: it.r - (i + 1) * w, r: it.r - i * w }
        : { l: it.l + i * w, r: it.l + (i + 1) * w });
    }
  }
  it.cr = cr;
  return cr;
}

function pickLine(model, y) {
  let best = null, bd = Infinity;
  for (const ln of model.lines) {
    const d = y >= ln.t && y <= ln.b
      ? Math.abs(y - ln.cy) - 1e6
      : Math.min(Math.abs(y - ln.t), Math.abs(y - ln.b));
    if (d < bd) { bd = d; best = ln; }
  }
  return best;
}

function caretInItem(model, it, ln, x) {
  const cr = charRects(model, it);
  const n = cr.length;
  if (!n) return 0;
  const rtl = n >= 2 ? cr[0].l + cr[0].r > cr[n - 1].l + cr[n - 1].r : ln.rtl;
  for (let i = 0; i < n; i++) {
    const mid = (cr[i].l + cr[i].r) / 2;
    if (rtl ? x > mid : x < mid) return i;
  }
  return n;
}

/* موقعیت ماوس -> «شماره‌ی بین نویسه‌ها» در ترتیب خواندن */
function caretAt(model, x, y) {
  const ln = pickLine(model, y);
  if (!ln) return 0;
  const sg = ln.rtl ? -1 : 1;
  const u = sg * x;
  for (const it of ln.items) {
    const a = Math.min(sg * it.l, sg * it.r);
    const b = Math.max(sg * it.l, sg * it.r);
    if (u < a) return it.start;
    if (u <= b) return it.start + caretInItem(model, it, ln, x);
  }
  const last = ln.items[ln.items.length - 1];
  return last.start + last.text.length;
}

function hitChar(model, x, y) {
  const ln = pickLine(model, y);
  if (!ln) return null;
  for (const it of ln.items) {
    if (x >= it.l && x <= it.r) {
      const cr = charRects(model, it);
      for (let i = 0; i < cr.length; i++) if (x >= cr[i].l && x <= cr[i].r) return it.start + i;
      return it.start;
    }
  }
  return null;
}

function wordRange(model, x, y, p) {
  const flat = model.flat;
  let c = hitChar(model, x, y);
  if (c == null) c = p < flat.length ? p : p - 1;
  const isW = (i) => i >= 0 && i < flat.length && WORD_RE.test(flat[i]);
  if (!isW(c)) return null;
  let s = c, e = c + 1;
  while (s > 0 && isW(s - 1) && !model.breaks.has(s)) s--;
  while (e < flat.length && isW(e) && !model.breaks.has(e)) e++;
  return [s, e];
}

function paraRange(model, y) {
  const lines = model.lines;
  const ln = pickLine(model, y);
  if (!ln) return null;
  const lim = (model.pitch || ln.h * 1.5) * 1.5;
  let s = lines.indexOf(ln), e = s;
  while (s > 0 && lines[s].cy - lines[s - 1].cy <= lim) s--;
  while (e < lines.length - 1 && lines[e + 1].cy - lines[e].cy <= lim) e++;
  const first = lines[s].items[0];
  const li = lines[e].items;
  const last = li[li.length - 1];
  return [first.start, last.start + last.text.length];
}

/* برای بازه‌ی [from,to) در یک صفحه: به تفکیک خط، تکه‌های انتخاب‌شده */
function rangeRects(model, from, to) {
  const rows = [];
  for (const ln of model.lines) {
    const segs = [];
    for (const it of ln.items) {
      const end = it.start + it.text.length;
      const s = Math.max(from, it.start), e = Math.min(to, end);
      if (e <= s) continue;
      let l, r;
      if (s === it.start && e === end) { l = it.l; r = it.r; }
      else {
        const cr = charRects(model, it);
        let L = Infinity, R = -Infinity;
        for (let i = s - it.start; i < e - it.start; i++) {
          L = Math.min(L, cr[i].l);
          R = Math.max(R, cr[i].r);
        }
        l = L; r = R;
      }
      segs.push({ l, r, it, text: it.text.slice(s - it.start, e - it.start) });
    }
    if (segs.length) rows.push({ line: ln, segs });
  }
  return rows;
}

function mergeSegs(row) {
  const segs = row.segs.slice().sort((a, b) => a.l - b.l);
  const out = [];
  for (const sg of segs) {
    const last = out[out.length - 1];
    if (last && sg.l - last.r < row.line.h * 1.2) last.r = Math.max(last.r, sg.r);
    else out.push({ l: sg.l, r: sg.r });
  }
  return out.map((m) => ({ l: m.l, r: m.r, t: row.line.t, b: row.line.b }));
}

function rowsToText(rows) {
  let acc = "";
  for (const row of rows) {
    let t = "";
    row.segs.forEach((sg, i) => {
      if (i > 0) {
        const prev = row.segs[i - 1];
        const gap = row.line.rtl ? prev.l - sg.r : sg.l - prev.r;
        if (gap > sg.it.h * 0.12 && !/\s$/.test(t) && !/^\s/.test(sg.text)) t += " ";
      }
      t += sg.text;
    });
    t = t.replace(/[ \t\u00a0]+/g, " ").trim();
    if (!t) continue;
    if (acc) acc += /[.!?؟؛:]$/.test(acc) ? "\n" : " ";
    acc += t;
  }
  return acc;
}

function domPos(model, p, isEnd) {
  for (const it of model.items) {
    const n = it.text.length;
    if (!n) continue;
    const inside = isEnd ? p > it.start && p <= it.start + n : p >= it.start && p < it.start + n;
    if (inside) {
      const off = p - it.start;
      return it.node ? { node: it.node, offset: off } : { node: it.el, offset: isEnd ? 1 : 0 };
    }
  }
  return null;
}

function scrollParent(el) {
  for (let n = el.parentElement; n; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight) return n;
  }
  return null;
}

class PdfSelector {
  constructor(plugin) {
    this.plugin = plugin;
    this.drag = null;
    this.sel = null;     // { a:{model,p}, f:{model,p} }
    this.range = null;   // Range بومی که خودمان ساختیم
    this.bar = null;
    this.raf = 0;
    this.last = { x: 0, y: 0 };
    this.viewer = document.body;
    this.scroller = null;
    this.boxes = { first: null, last: null };

    this.h = {
      down: (e) => this.onDown(e),
      move: (e) => this.onMove(e),
      up: () => this.onUp(),
      selchange: () => this.onSelChange(),
      copy: (e) => this.onCopy(e),
      scroll: () => this.posBar(),
    };
    document.addEventListener("mousedown", this.h.down, true);
    document.addEventListener("mousemove", this.h.move, true);
    document.addEventListener("mouseup", this.h.up, true);
    document.addEventListener("selectionchange", this.h.selchange);
    document.addEventListener("copy", this.h.copy, true);
    document.addEventListener("scroll", this.h.scroll, true);
  }

  get on() { return this.plugin.settings.pdfFix; }

  /* ---------- رویدادها ---------- */
  onDown(e) {
    if (!this.on || e.button !== 0) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (this.bar && this.bar.contains(t)) return;
    const layer = t.closest(".textLayer");
    if (!layer) return;

    e.preventDefault(); // جلوی انتخاب خراب مرورگر
    const ae = document.activeElement;
    if (ae && ae !== document.body && ae.blur) ae.blur();

    const model = getModel(layer);
    if (!model.items.length) return;
    const lr = layer.getBoundingClientRect();
    const x = e.clientX - lr.left, y = e.clientY - lr.top;
    const p = caretAt(model, x, y);

    if (this.plugin.settings.debug) {
      console.log("[PSS] PDF page", model.pageNum, "items", model.items.length,
        "lines", model.lines.length, "rtl-lines", model.lines.filter((l) => l.rtl).length);
      new Notice("PSS: " + model.items.length + " تکه‌متن، " + model.lines.length + " خط", 2000);
    }

    this.last = { x: e.clientX, y: e.clientY };
    this.viewer = layer.closest(".pdfViewer") || layer.closest(".pdf-container") ||
      layer.closest(".view-content") || document.body;
    this.scroller = scrollParent(layer);

    const prev = this.sel;
    if (e.detail === 2) {
      const r = wordRange(model, x, y, p);
      this.clear(true);
      if (r) { this.setSel({ model, p: r[0] }, { model, p: r[1] }); this.finish(); }
      return;
    }
    if (e.detail >= 3) {
      const r = paraRange(model, y);
      this.clear(true);
      if (r) { this.setSel({ model, p: r[0] }, { model, p: r[1] }); this.finish(); }
      return;
    }

    const anchor = e.shiftKey && prev ? prev.a : { model, p };
    this.clear(true);
    this.drag = { anchor, moved: false, sx: e.clientX, sy: e.clientY };
    if (e.shiftKey && prev) { this.drag.moved = true; this.setSel(anchor, { model, p }); }
  }

  onMove(e) {
    if (!this.drag) return;
    if ((e.buttons & 1) === 0) { this.onUp(); return; }
    this.last = { x: e.clientX, y: e.clientY };
    if (!this.drag.moved) {
      if (Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy) < 3) return;
      this.drag.moved = true;
    }
    this.updateFocus();
    this.startAuto();
  }

  onUp() {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    this.stopAuto();
    if (!d.moved) return;
    if (this.sel && this.hasText()) this.finish();
    else this.clear(true);
  }

  onSelChange() {
    if (this.drag || !this.sel) return;
    const s = document.getSelection();
    if (!s || s.rangeCount === 0 || s.isCollapsed) this.clear(false);
  }

  onCopy(e) {
    if (!this.on || !this.sel || !this.range) return;
    const s = document.getSelection();
    if (!s || s.rangeCount === 0) return;
    const r = s.getRangeAt(0);
    if (r.compareBoundaryPoints(Range.START_TO_START, this.range) !== 0 ||
        r.compareBoundaryPoints(Range.END_TO_END, this.range) !== 0) return;
    const text = this.text();
    if (!text) return;
    e.clipboardData.setData("text/plain", text);
    e.preventDefault();
  }

  /* ---------- اتوسکرول هنگام کشیدن ---------- */
  startAuto() {
    if (this.raf) return;
    const step = () => {
      if (!this.drag || !this.drag.moved) { this.raf = 0; return; }
      const sc = this.scroller;
      if (sc) {
        const r = sc.getBoundingClientRect();
        const y = this.last.y;
        let dy = 0;
        if (y < r.top + 30) dy = -Math.min(30, (r.top + 30 - y) / 2 + 2);
        else if (y > r.bottom - 30) dy = Math.min(30, (y - (r.bottom - 30)) / 2 + 2);
        if (dy) { sc.scrollTop += dy; this.updateFocus(); }
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  stopAuto() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /* ---------- منطق انتخاب ---------- */
  layerAt(x, y) {
    let best = null, bd = Infinity;
    this.viewer.querySelectorAll(".textLayer").forEach((l) => {
      const r = l.getBoundingClientRect();
      const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
      const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
      const d = dy * 1000 + dx;
      if (d < bd) { bd = d; best = l; }
    });
    return best;
  }

  updateFocus() {
    if (!this.drag) return;
    const { x, y } = this.last;
    const layer = this.layerAt(x, y);
    if (!layer) return;
    const model = getModel(layer);
    if (!model.items.length) return;
    const lr = layer.getBoundingClientRect();
    this.setSel(this.drag.anchor, { model, p: caretAt(model, x - lr.left, y - lr.top) });
  }

  setSel(a, f) {
    this.sel = { a, f };
    this.draw();
  }

  norm() {
    const { a, f } = this.sel;
    const before =
      a.model.pageNum < f.model.pageNum ||
      (a.model.pageNum === f.model.pageNum && a.p <= f.p);
    return before ? { lo: a, hi: f } : { lo: f, hi: a };
  }

  hasText() {
    if (!this.sel) return false;
    const { lo, hi } = this.norm();
    return lo.model.pageNum !== hi.model.pageNum || lo.p !== hi.p;
  }

  segmentsPerPage() {
    const { lo, hi } = this.norm();
    const res = [];
    this.viewer.querySelectorAll(".textLayer").forEach((layer) => {
      const model = getModel(layer);
      const pn = model.pageNum;
      if (pn < lo.model.pageNum || pn > hi.model.pageNum) return;
      let from = 0, to = model.total;
      if (pn === lo.model.pageNum) from = lo.p;
      if (pn === hi.model.pageNum) to = hi.p;
      if (to <= from) return;
      res.push({ layer, model, rows: rangeRects(model, from, to) });
    });
    return res;
  }

  draw() {
    this.viewer.querySelectorAll(".pss-hl").forEach((n) => n.remove());
    if (!this.sel) return;
    this.boxes = { first: null, last: null };
    for (const pg of this.segmentsPerPage()) {
      const wrap = document.createElement("div");
      wrap.className = "pss-hl";
      for (const row of pg.rows) {
        for (const bx of mergeSegs(row)) {
          const d = document.createElement("div");
          d.className = "pss-hl-box";
          d.style.left = bx.l + "px";
          d.style.top = bx.t + "px";
          d.style.width = bx.r - bx.l + "px";
          d.style.height = bx.b - bx.t + "px";
          wrap.appendChild(d);
          const rec = { layer: pg.layer, ...bx };
          if (!this.boxes.first) this.boxes.first = rec;
          this.boxes.last = rec;
        }
      }
      pg.layer.insertBefore(wrap, pg.layer.firstChild);
    }
  }

  text() {
    if (!this.sel) return "";
    return this.segmentsPerPage()
      .map((pg) => rowsToText(pg.rows))
      .filter(Boolean)
      .join("\n\n")
      .trim();
  }

  /* انتخاب بومی را هم هم‌راستا می‌کنیم تا افزونه‌هایی مثل PDF++ کار کنند */
  finish() {
    if (!this.sel || !this.hasText()) return;
    const { lo, hi } = this.norm();
    const s = domPos(lo.model, lo.p, false);
    const e = domPos(hi.model, hi.p, true);
    if (s && e) {
      try {
        const rg = document.createRange();
        rg.setStart(s.node, s.offset);
        rg.setEnd(e.node, e.offset);
        if (!rg.collapsed) {
          const sel = document.getSelection();
          sel.removeAllRanges();
          sel.addRange(rg);
          this.range = rg.cloneRange();
        }
      } catch (err) { /* ignore */ }
    }
    this.showBar();
  }

  clear(native) {
    this.sel = null;
    this.range = null;
    document.querySelectorAll(".pss-hl").forEach((n) => n.remove());
    this.hideBar();
    if (native) {
      const s = document.getSelection();
      if (s && s.rangeCount) s.removeAllRanges();
    }
  }

  /* ---------- نوار کپی ---------- */
  showBar() {
    this.hideBar();
    if (!this.plugin.settings.pdfToolbar) return;
    const el = document.createElement("div");
    el.className = "pss-toolbar";
    el.addEventListener("mousedown", (e) => e.preventDefault());
    const btn = document.createElement("button");
    btn.className = "pss-btn pss-btn-wide";
    const ic = document.createElement("span");
    setIcon(ic, "copy");
    const lb = document.createElement("span");
    lb.textContent = "کپی";
    btn.appendChild(ic);
    btn.appendChild(lb);
    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      const t = this.text();
      if (t && (await copyText(t))) new Notice("کپی شد ✓", 1500);
    });
    el.appendChild(btn);
    document.body.appendChild(el);
    this.bar = el;
    this.posBar();
  }

  posBar() {
    if (!this.bar) return;
    const f = this.boxes.first, l = this.boxes.last;
    if (!this.sel || !f || !f.layer.isConnected) { this.bar.style.visibility = "hidden"; return; }
    const fr = f.layer.getBoundingClientRect();
    const lr = l.layer.getBoundingClientRect();
    const host = this.scroller ? this.scroller.getBoundingClientRect() : null;
    const topAbs = fr.top + f.t;
    if (host && (topAbs < host.top - 4 || topAbs > host.bottom)) {
      this.bar.style.visibility = "hidden";
      return;
    }
    this.bar.style.visibility = "visible";
    const w = this.bar.offsetWidth, h = this.bar.offsetHeight;
    const center = f.l + (f.r - f.l) / 2 + fr.left;
    let left = Math.max(8, Math.min(center - w / 2, window.innerWidth - w - 8));
    let top = topAbs - h - 8;
    if (top < 8) top = lr.top + l.b + 8;
    this.bar.style.left = left + "px";
    this.bar.style.top = top + "px";
  }

  hideBar() {
    if (this.bar) { this.bar.remove(); this.bar = null; }
  }

  destroy() {
    this.clear(false);
    this.stopAuto();
    document.removeEventListener("mousedown", this.h.down, true);
    document.removeEventListener("mousemove", this.h.move, true);
    document.removeEventListener("mouseup", this.h.up, true);
    document.removeEventListener("selectionchange", this.h.selchange);
    document.removeEventListener("copy", this.h.copy, true);
    document.removeEventListener("scroll", this.h.scroll, true);
  }
}

/* =====================================================================
   افزونه
   ===================================================================== */
class PersianSelectHelper extends Plugin {
  async onload() {
    await this.loadSettings();

    this.extensions = [];
    this.registerEditorExtension(this.extensions);
    this.pdfSel = new PdfSelector(this);
    this.applyAll();

    this.addSettingTab(new PSSSettingTab(this.app, this));

    this.addCommand({
      id: "toggle-fix",
      name: "روشن/خاموش کردن اصلاح انتخاب فارسی",
      callback: async () => {
        this.settings.fixSelection = !this.settings.fixSelection;
        this.settings.pdfFix = this.settings.fixSelection;
        await this.saveSettings();
        new Notice("اصلاح انتخاب فارسی: " + (this.settings.fixSelection ? "روشن" : "خاموش"));
      },
    });

    this.addCommand({
      id: "select-paragraph",
      name: "انتخاب کل پاراگراف (ادیتور)",
      editorCallback: (editor) => {
        const view = editor.cm;
        if (view) selectParagraph(view);
      },
    });
  }

  onunload() {
    if (this.pdfSel) this.pdfSel.destroy();
    document.body.classList.remove("pss-fix", "pss-font", "pss-pdf");
    document.body.style.removeProperty("--pss-font");
  }

  applyAll() {
    const s = this.settings;
    this.extensions.length = 0;
    if (s.fixSelection) this.extensions.push(EditorView.perLineTextDirection.of(true));
    if (s.zwnjAsWordChar) {
      this.extensions.push(EditorState.languageData.of(() => [{ wordChars: "\u200c\u200d" }]));
    }
    if (s.toolbar) this.extensions.push(makeToolbarPlugin(this));
    this.app.workspace.updateOptions();

    document.body.classList.toggle("pss-fix", !!s.fixSelection);
    document.body.classList.toggle("pss-pdf", !!s.pdfFix);
    if (!s.pdfFix && this.pdfSel) this.pdfSel.clear(false);

    const hasFont = !!s.fontFamily.trim();
    document.body.classList.toggle("pss-font", hasFont);
    if (hasFont) document.body.style.setProperty("--pss-font", s.fontFamily.trim());
    else document.body.style.removeProperty("--pss-font");
  }

  async loadSettings() {
    const data = (await this.loadData()) || {};
    this.settings = Object.assign({}, DEFAULTS, data);
    this.settings.buttons = Object.assign({}, DEFAULTS.buttons, data.buttons || {});
  }

  async saveSettings() {
    await this.saveData(this.settings);
    this.applyAll();
  }
}

class PSSSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.setAttr("dir", "rtl");
    const s = this.plugin.settings;

    const toggle = (name, desc, key, group) => {
      new Setting(containerEl).setName(name).setDesc(desc).addToggle((t) => {
        const obj = group ? s[group] : s;
        t.setValue(obj[key]).onChange(async (v) => {
          obj[key] = v;
          await this.plugin.saveSettings();
        });
      });
    };

    new Setting(containerEl).setName("انتخاب متن در ادیتور").setHeading();
    toggle("اصلاح انتخاب متن فارسی", "جهت هر خط جداگانه تشخیص داده می‌شود تا انتخاب نپرد.", "fixSelection");
    toggle("نیم‌فاصله جزو کلمه باشد", "با دابل‌کلیک یا Ctrl+Arrow، «می‌روم» یک‌تکه انتخاب می‌شود.", "zwnjAsWordChar");

    new Setting(containerEl).setName("فایل‌های PDF").setHeading();
    toggle("موتور انتخاب مخصوص PDF",
      "انتخاب بر اساس موقعیت واقعی متن روی صفحه (راست‌به‌چپ، خط به خط). دابل‌کلیک = کلمه، سه‌کلیک = پاراگراف، Shift+کلیک = ادامه‌ی انتخاب.", "pdfFix");
    toggle("نوار «کپی» بالای متن انتخاب‌شده در PDF", "", "pdfToolbar");
    toggle("حالت عیب‌یابی", "با هر کلیک روی PDF تعداد تکه‌متن و خط‌ها را نشان می‌دهد.", "debug");

    new Setting(containerEl)
      .setName("فونت فارسی (اختیاری)")
      .setDesc("مثلاً: Vazirmatn — فونت باید روی سیستم نصب باشد.")
      .addText((t) =>
        t.setPlaceholder("Vazirmatn").setValue(s.fontFamily).onChange(async (v) => {
          s.fontFamily = v;
          await this.plugin.saveSettings();
        })
      );

    new Setting(containerEl).setName("نوار ابزار شناور ادیتور").setHeading();
    toggle("نمایش نوار ابزار بالای متن انتخاب‌شده", "بعد از رها کردن ماوس ظاهر می‌شود.", "toolbar");
    ACTIONS.forEach((a) => toggle("دکمه: " + a.title, "", a.id, "buttons"));
  }
}

module.exports = PersianSelectHelper;
module.exports.__test = {
  layoutModel, caretAt, wordRange, paraRange, rangeRects, mergeSegs, rowsToText, hitChar,
};
