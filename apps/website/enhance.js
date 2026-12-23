import "./effects.css";
const root = document.documentElement;
root.classList.add("js");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $$ = (s, c = document) => [...c.querySelectorAll(s)];

// Scroll progress bar + sticky header state
const bar = Object.assign(document.createElement("div"), { className: "progress-bar" });
document.body.prepend(bar);
const header = document.querySelector(".header");
let ticking = false;
const onScroll = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    const max = root.scrollHeight - innerHeight;
    bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
    header?.classList.toggle("is-scrolled", scrollY > 12);
    ticking = false;
  });
};
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Reveal on scroll with stagger
const targets = $$(".section-intro,.corporate-intro-grid>*,.regional-grid>*,.home-choice-header,.home-choice-cards>*,.choice-card,.research-card,.home-demo-panel,.opportunity-panel,.learner-path-step,.footer .container>*");
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}, { threshold: 0.15, rootMargin: "0px 0px -6% 0px" });
targets.forEach((el, i) => {
  el.classList.add("reveal");
  el.style.setProperty("--d", `${(i % 4) * 0.09}s`);
  io.observe(el);
});

// Hero orbs + mouse parallax
const hero = document.querySelector(".hero");
if (hero && !reduce) {
  ["a", "b"].forEach((c) => hero.prepend(Object.assign(document.createElement("div"), { className: `orb ${c}` })));
  const grid = hero.querySelector(".hero-grid-bg"), card = hero.querySelector(".home-hero-experiences");
  hero.addEventListener("pointermove", (e) => {
    const r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    if (grid) grid.style.transform = `translate(${x * -22}px,${y * -22}px)`;
    if (card) card.style.transform = `translate(${x * 14}px,${y * 14}px)`;
  });
}

// 3D tilt + glare on cards (fine pointers only)
if (!reduce && matchMedia("(hover:hover)").matches) {
  $$(".choice-card,.home-choice-cards>*,.research-card,.home-demo-panel,.opportunity-panel").forEach((el) => {
    el.classList.add("tilt");
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.transform = `perspective(900px) rotateY(${(x - 0.5) * 8}deg) rotateX(${(0.5 - y) * 8}deg) translateY(-4px)`;
      el.style.setProperty("--mx", `${x * 100}%`); el.style.setProperty("--my", `${y * 100}%`);
    });
    el.addEventListener("pointerleave", () => (el.style.transform = ""));
  });
  // Magnetic buttons
  $$(".button").forEach((b) => {
    b.addEventListener("pointermove", (e) => {
      const r = b.getBoundingClientRect();
      b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.12}px,${(e.clientY - r.top - r.height / 2) * 0.2}px)`;
    });
    b.addEventListener("pointerleave", () => (b.style.transform = ""));
  });
}

// Learner journey: highlight steps in sequence; click a step to jump to it
$$(".learner-path").forEach((wrap) => {
  const steps = $$(".learner-path-step", wrap);
  if (!steps.length) return;
  let i = 0, timer, hold = 0;
  const show = (n) => steps.forEach((s, k) => s.classList.toggle("active", k === n));
  steps.forEach((s, n) => {
    s.tabIndex = 0;
    const pick = () => { hold = Date.now() + 6000; i = (n + 1) % steps.length; wrap.classList.add("is-live"); show(n); };
    s.addEventListener("click", pick);
    s.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
  if (reduce) return;
  const tick = () => { if (Date.now() < hold) return; show(i); i = (i + 1) % steps.length; };
  new IntersectionObserver(([e]) => {
    clearInterval(timer);
    wrap.classList.toggle("is-live", e.isIntersecting);
    if (e.isIntersecting) { tick(); timer = setInterval(tick, 1800); }
  }, { threshold: 0.4 }).observe(wrap);
});

// ---- Try-it demos ----
const h = (t, a = {}, ...kids) => { const e = Object.assign(document.createElement(t), a); e.append(...kids); return e; };
const vl = document.querySelector('[data-demo="vlearn"]');
if (vl) {
  const quiz = { q: "Which one is a loop?", a: ["for i in range(3)", "print('hi')", "x = 5"], ok: 0 };
  const screen = h("div", { className: "screen" }), tabs = h("div", { className: "tabs" });
  const names = ["1 Watch", "2 Answer", "3 Learn"], btns = names.map((n, i) => h("button", { textContent: n, onclick: () => go(i) }));
  tabs.append(...btns);
  let raf, advance;
  function go(i) {
    cancelAnimationFrame(raf); clearTimeout(advance); screen.classList.toggle("player", i === 0); btns.forEach((b, n) => b.classList.toggle("on", n === i)); screen.replaceChildren();
    if (i === 0) {
      const D = 12, fmt = (s) => `0:${String(Math.floor(s)).padStart(2, "0")}`;
      let t = 0, playing = false, speed = 1, last = 0;
      const code = h("div", { className: "vp-code" }), bot = h("div", { className: "vp-bot", textContent: "🤖" });
      const stones = [0, 1, 2].map((n) => h("span", { className: "vp-stone", textContent: n }));
      const out = h("div", { className: "vp-out" }), cap = h("div", { className: "vp-cap" });
      const fill = h("i"), time = h("span", { className: "vp-time" });
      const play = h("button", { className: "vp-btn", ariaLabel: "Play or pause" }), spd = h("button", { className: "vp-btn vp-spd", textContent: "1×", ariaLabel: "Playback speed" });
      const track = h("div", { className: "vp-track" }, fill);
      const poster = h("button", { className: "vp-poster", ariaLabel: "Play lesson" }, h("div", { className: "big", textContent: "▶" }), h("b", {}, "Loops in 12 seconds"), h("small", {}, "Press play to watch"));
      const stage = h("div", { className: "vp-stage" }, code, h("div", { className: "vp-path" }, bot, ...stones), out);
      const render = () => {
        const loop = t >= 3, s = loop ? Math.min(2, Math.floor((t - 3) / 2)) : -1, p = Math.min(1, Math.max(0, (t - 3) / 6));
        code.innerHTML = loop
          ? `<div><span class="k">for</span> i <span class="k">in range</span>(3):</div><div class="${t < 9 ? "hl" : ""}">&nbsp;&nbsp;print("Hello!")</div>`
          : Array.from({ length: Math.min(3, Math.floor(t / 0.9) + 1) }, () => '<div>print("Hello!")</div>').join("");
        stones.forEach((e, n) => e.classList.toggle("lit", n <= s));
        bot.style.left = `${6 + p * 78}%`; bot.style.transform = `translateY(${loop && t < 9 ? -Math.abs(Math.sin((((t - 3) % 2) / 2) * Math.PI)) * 16 : 0}px)`;
        out.textContent = s >= 0 ? Array.from({ length: s + 1 }, (_, n) => `Hello! #${n + 1}`).join("  ") : "";
        cap.textContent = t < 3 ? "Say hello 3 times? Typing it 3 times is slow…" : t < 9 ? "A loop repeats the line for us, once per step." : "Your turn! Answer the question.";
        fill.style.width = `${(t / D) * 100}%`; time.textContent = `${fmt(t)} / ${fmt(D)}`; play.textContent = playing ? "❚❚" : "▶";
      };
      const tick = (now) => {
        if (!playing) return;
        t = Math.min(D, t + ((now - last) / 1000) * speed); last = now; render();
        if (t >= D) { playing = false; render(); advance = setTimeout(() => go(1), 700); return; }
        raf = requestAnimationFrame(tick);
      };
      const toggle = () => { poster.remove(); if (t >= D) t = 0; playing = !playing; render(); if (playing) { last = performance.now(); raf = requestAnimationFrame(tick); } };
      play.onclick = toggle; poster.onclick = toggle; stage.onclick = (e) => { if (e.target === stage) toggle(); };
      spd.onclick = () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1; spd.textContent = `${speed}×`; };
      track.onclick = (e) => { const r = track.getBoundingClientRect(); t = Math.min(D - 0.01, Math.max(0, ((e.clientX - r.left) / r.width) * D)); render(); };
      screen.append(stage, cap, h("div", { className: "vp-bar" }, play, track, time, spd), poster);
      render();
    } else if (i === 1) {
      const opts = h("div", { className: "opts" });
      quiz.a.forEach((t, n) => opts.append(h("button", { textContent: t, onclick: (e) => { if (n === quiz.ok) { e.target.classList.add("good"); clearTimeout(advance); advance = setTimeout(() => go(2), 700); } else e.target.classList.add("bad"); } })));
      screen.append(h("div", {}, "⏸ The video pauses and asks: ", h("b", {}, quiz.q)), opts);
    } else screen.append(h("div", { className: "badge" }, "🏅 Loop unlocked!"), h("div", {}, "A loop repeats steps for you, so you write less and do more."));
  }
  vl.append(h("h3", {}, "Interactive video"), h("p", { className: "sub", textContent: "Press play, then answer the question in the video." }), tabs, screen, h("p", { className: "note" }, "VLearn preview · ", h("a", { href: "https://vlearn.cogverseai.com", textContent: "Open VLearn →" })));
  go(0);
}
const py = document.querySelector('[data-demo="python"]');
if (py) {
  const name = h("input", { value: "Asha", maxLength: 12, ariaLabel: "Name to greet" }), n = h("input", { className: "num", type: "number", min: 1, max: 5, value: 3, ariaLabel: "Number of repetitions" });
  const out = h("div", { className: "o", role: "status" }, "▶ Press Run to see the output");
  const run = h("button", { className: "run", textContent: "▶ Run", onclick: () => {
    out.replaceChildren(); const c = Math.min(5, Math.max(1, Math.trunc(+n.value || 1)));
    for (let i = 0; i < c; i++) out.append(h("div", {}, `Hello, ${name.value || "friend"}! (${i + 1})`));
  } });
  py.append(h("h3", {}, "Try Python"), h("p", { className: "sub", textContent: "Change the blue boxes, then run the code." }),
    h("div", { className: "code" }, h("div", {}, h("span", { className: "k" }, "for"), " i ", h("span", { className: "k" }, "in range"), "(", n, "):"), h("div", {}, "\u00a0\u00a0print(f\"Hello, ", name, "! {i+1}\")"), out),
    run, h("p", { className: "note" }, "Simulated preview · ", h("a", { href: "https://academy.cogverseai.com/app/python-lab", textContent: "Open the real Python Lab →" })));
}

// ---- Dark mode ----
try { if (localStorage.getItem("theme") === "dark") root.classList.add("dark"); } catch {}
const tg = h("button", { className: "theme-toggle", ariaLabel: "Toggle dark mode", textContent: root.classList.contains("dark") ? "☀️" : "🌙" });
tg.onclick = () => { const d = root.classList.toggle("dark"); tg.textContent = d ? "☀️" : "🌙"; try { localStorage.setItem("theme", d ? "dark" : "light"); } catch {} };
document.querySelector(".nav-shell")?.append(tg);

// ---- Clickable "Pause & think" quizzes (hero + VLearn panel) ----
$$(".journey-video .journey-question").forEach((q) => {
  const opts = $$(".journey-options span", q), note = q.querySelector("small");
  if (!opts.length || !note) return;
  const okIndex = Math.max(0, opts.findIndex((o) => o.classList.contains("selected")));
  const win = note.textContent, label = opts.map((o) => o.textContent.replace(/\s*✓/, "").trim());
  opts.forEach((o, n) => { o.classList.remove("selected"); o.textContent = label[n]; });
  note.textContent = "Tap an answer to try it.";
  let done = false;
  opts.forEach((o, n) => {
    o.tabIndex = 0; o.setAttribute("role", "button");
    const pick = () => {
      if (done) return;
      if (n === okIndex) { done = true; o.classList.remove("bad"); o.classList.add("selected"); o.textContent = label[n] + " ✓"; note.textContent = win; burst(o); }
      else { o.classList.remove("bad"); void o.offsetWidth; o.classList.add("bad"); note.textContent = "Not quite. Try again!"; }
    };
    o.addEventListener("click", pick);
    o.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
});
function burst(el) {
  if (reduce) return;
  const r = el.getBoundingClientRect();
  for (let k = 0; k < 14; k++) {
    const p = h("i", { className: "confetti" });
    const a = (k / 14) * Math.PI * 2, d = 40 + Math.random() * 40;
    p.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d}px;background:hsl(${160 + Math.random() * 120},80%,62%)`;
    document.body.append(p); setTimeout(() => p.remove(), 900);
  }
}

// ---- Language bubbles: click one to feature it in the main bubble ----
const art = document.querySelector(".regional-art");
if (art) {
  const main = art.querySelector(".regional-bubble-main"), orig = main.innerHTML;
  const bubbles = $$(".regional-bubble:not(.regional-bubble-main)", art);
  bubbles.forEach((b) => {
    b.tabIndex = 0; b.setAttribute("role", "button");
    const pick = () => {
      const on = b.classList.contains("picked");
      bubbles.forEach((x) => x.classList.remove("picked"));
      if (on) { main.innerHTML = orig; main.removeAttribute("lang"); return; }
      b.classList.add("picked"); main.textContent = b.textContent.trim(); main.lang = b.lang || "en";
      main.classList.remove("swap"); void main.offsetWidth; main.classList.add("swap");
    };
    b.addEventListener("click", pick);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
  });
}

// ---- Mobile nav: close on link tap, outside tap or Escape ----
const mnav = document.querySelector(".mobile-nav");
if (mnav) {
  mnav.addEventListener("click", (e) => { if (e.target.closest("nav a")) mnav.open = false; });
  document.addEventListener("click", (e) => { if (mnav.open && !mnav.contains(e.target)) mnav.open = false; });
  addEventListener("keydown", (e) => { if (e.key === "Escape") mnav.open = false; });
}

// ---- Back-to-top button (appears after scrolling) ----
const top = h("button", { className: "to-top", ariaLabel: "Back to top", textContent: "↑", onclick: () => scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }) });
document.body.append(top);
addEventListener("scroll", () => top.classList.toggle("show", scrollY > 700), { passive: true });

// ---- Smooth in-page anchors ----
document.addEventListener("click", (e) => {
  const a = e.target.closest('a[href^="#"]'); if (!a || reduce) return;
  const t = document.getElementById(a.getAttribute("href").slice(1)); if (t) { e.preventDefault(); t.scrollIntoView({ behavior: "smooth" }); }
});

// Goal-based onboarding: no account or tracking required.
const guidePaths = {
 student: {label:'LEARNER PATH', title:'Make your first discovery.', desc:'Choose interactive videos or start coding with guided practice.', links:[['Watch and answer','https://vlearn.cogverseai.com'],['Learn Python','https://academy.cogverseai.com/app/python-lab']], steps:['Open VLearn or Academy.','Sign in when prompted; choose Learner in Academy.','Pick a lesson, answer questions and practise.']},
 parent: {label:'PARENT PATH',title:'Help your child learn actively.',desc:'Explore the sample lessons together, then choose a learning experience that suits your child.',links:[['Explore video learning','https://vlearn.cogverseai.com'],['Explore Academy','https://academy.cogverseai.com']],steps:['Try a sample together on this website.','Open the product and follow its account setup instructions.','Choose a suitable lesson and discuss what your child discovered.']},
 teacher: {label:'EDUCATOR PATH',title:'Create lessons that invite participation.',desc:'Use Academy Studio to organise learning content and interactive activities.',links:[['Open Academy','https://academy.cogverseai.com'],['Try authoring preview','#teacher']],steps:['Open Academy and sign in.','Choose Teacher during account setup.','Create a lesson and add activities in Academy Studio.']}
};
$$('[data-guide]').forEach(g=>{
 const buttons=$$('[data-role]',g); buttons.forEach(b=>b.addEventListener('click',()=>{
 const p=guidePaths[b.dataset.role]; buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));
 for(const key of ['label','title','desc'])g.querySelector('[data-guide-'+key+']').textContent=p[key];
 g.querySelector('[data-guide-options]').replaceChildren(...p.links.map(([label,href])=>h('a',{href},label+' →')));
 g.querySelector('[data-guide-steps]').replaceChildren(...p.steps.map((step,i)=>h('div',{},h('b',{},'0'+(i+1)),h('span',{},step))));
 }));
});
$$('[data-studio]').forEach(s=>{
 const result=s.querySelector('[data-studio-result]');
 s.querySelector('[data-preview]').addEventListener('click',()=>{
 const [q,c,w]=['question','correct','wrong'].map(k=>s.querySelector('[data-'+k+']').value.trim());
 if(!q||!c||!w||c.toLowerCase()===w.toLowerCase()){result.textContent='Enter a question and two different answers.';return;}
 const feedback=h('p',{className:'studio-feedback',role:'status'},'Choose an answer.');
 const options=[h('button',{type:'button',onclick:()=>{feedback.textContent='Correct! You completed the concept check.';}},c),h('button',{type:'button',onclick:()=>{feedback.textContent='Not quite. Try the other answer.';}},w)];
 if(Math.random()<.5)options.reverse();result.replaceChildren(h('strong',{},q),...options,feedback);
 });
});
