const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const secs = all("section"),
  cv = $("#c"),
  g = cv.getContext("2d"),
  C = ["#1e9bff", "#9ad4ff", "#8b5cff"],
  sky = document.createElement("canvas");
let boost = 0;
function react(c) {
  const l = $("#logo");
  l.classList.remove("good", "bad");
  void l.getBoundingClientRect();
  if (c) l.classList.add(c);
  if (c === "good") {
    const r = l.getBoundingClientRect();
    for (let i = 0; i < 4; i++)
      waves.push({
        x: r.x + r.width / 2,
        y: r.y + r.height / 2,
        r: -i * 45,
        c: "#39ffa0",
      });
  }
}
async function boot() {
  react("");
  document.body.classList.add("booting");
  $("main").inert = true;
  const o = $("#boot"),
    bar = $("#load i"),
    s = $("#logo").cloneNode(true);
  s.removeAttribute("id");
  s.removeAttribute("style");
  $("#boot .b").replaceChildren(s);
  o.className = "on";
  boost = 1;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const [i, m] of [
    "Powering up",
    "Loading control panel",
    "Preparing lobby view",
    "Welcome to CS Tracker",
  ].entries()) {
    $("#msg").textContent = m;
    bar.style.width = (i + 1) * 25 + "%";
    await wait(750);
  }
  o.classList.add("out");
  parent.OnboardingWizard.reveal();
  await wait(600);
  parent.OnboardingWizard.finish();
}
let step = 0,
  turn = 0,
  bits = [],
  waves = [];
$(".bars").innerHTML = [60, 85, 45, 95, 70, 100, 80]
  .map((h, i) => `<b style="height:${h}%;animation-delay:-${i * 0.4}s"></b>`)
  .join("");
for (const [id, n] of [
  ["steam", "Steam Web API key"],
  ["faceit", "FACEIT API key"],
  ["leetify", "Leetify API key"],
])
  $("#keys").insertAdjacentHTML(
    "beforeend",
    `<label>${n}<input type="password" id="${id}" maxlength="256" autocomplete="off"><small></small></label>`,
  );
secs.forEach((s, i) => {
  const h = s.querySelector("h1");
  h.setAttribute("aria-label", h.textContent);
  h.innerHTML = h.textContent
    .split(" ")
    .map(
      (w, j) =>
        `<span class="w" aria-hidden="true"><i style="--i:${j}">${w}</i></span>`,
    )
    .join(" ");
  s.insertAdjacentHTML(
    "beforeend",
    `<nav>${i ? '<button data-d="-1">Back</button>' : ""}<button class="go" data-d="1">${["Get started", "Continue", "Continue", "Open CS Tracker"][i]}</button></nav>`,
  );
});
function show(n) {
  if (n !== step) {
    turn++;
    {
      const r = $("#logo").getBoundingClientRect();
      C.forEach((c, i) =>
        waves.push({
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          r: -i * 60,
          c,
        }),
      );
    }
  }
  step = n;
  scrollTo(0, 0);
  secs.forEach((s, i) => s.classList.toggle("on", i === n));
  $("main").classList.toggle("flip", n % 2 === 1);
  all(".ring").forEach(
    (e, i) => (e.style.transform = `rotate(${turn * 360 * [1, -1, 2][i]}deg)`),
  );
  if (n === 3)
    for (let i = 0; i < 180; i++)
      bits.push({
        x: Math.random() * innerWidth,
        y: -Math.random() * innerHeight,
        v: 2 + Math.random() * 4,
        a: Math.random() * 6,
        c: C[i % 3],
      });
}
addEventListener("pointermove", (e) => {
  $("#logo").style.transform =
    `perspective(900px) rotateY(${(e.clientX / innerWidth - 0.5) * 22}deg) rotateX(${(0.5 - e.clientY / innerHeight) * 22}deg)`;
});
const fmt = {
  steam: /^[0-9a-f]{32}$/i,
  faceit: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
  leetify: /^[\w.-]{20,}$/,
};
const mark = (i, c, t) => {
    i.className = c;
    i.nextElementSibling.textContent = t;
  },
  inputs = all("input");
inputs.forEach(
  (i) =>
    (i.oninput = () => {
      mark(i, "", "");
      react("");
    }),
);

let busy = false;
function lock(value) {
  busy = value;
  all("input,button").forEach((el) => (el.disabled = value));
}
$("#test").onclick = async () => {
  if (busy) return;
  lock(true);
  $("#status").textContent =
    "Checking format only. Provider access is not verified.";
  for (const i of inputs) {
    const k = i.value.trim();
    if (!k) {
      mark(i, "", "Skipped");
      continue;
    }
    mark(i, "load", "Checking format…");
    await new Promise((resolve) => setTimeout(resolve, 700));
    const ok = fmt[i.id].test(k);
    mark(i, ok ? "ok" : "bad", ok ? "Format OK" : "Unexpected format");
  }
  react(
    inputs.some((i) => i.className === "bad")
      ? "bad"
      : inputs.some((i) => i.className === "ok")
        ? "good"
        : "",
  );
  lock(false);
};
async function save() {
  const keys = Object.fromEntries(
    inputs
      .filter((i) => i.value.trim())
      .map((i) => [i.id + "ApiKey", i.value.trim()]),
  );
  if (!Object.keys(keys).length) return true;
  lock(true);
  $("#status").textContent = "Saving keys…";
  try {
    const result = await parent.fetch(
      "http://localhost:3000/settings/api-keys",
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(keys),
        signal: AbortSignal.timeout(6000),
      },
    );
    if (!result.ok) throw Error();
    for (const i of inputs)
      if (i.value.trim()) {
        i.value = "";
        mark(i, "ok", "Saved locally");
      }
    $("#status").textContent = "";
    parent.refreshSettingsStatusDots?.();
    return true;
  } catch {
    $("#status").textContent =
      "Could not save. Retry or clear the fields to continue without saving.";
    react("bad");
    return false;
  } finally {
    lock(false);
  }
}
document.addEventListener("click", async (e) => {
  const d = Number(e.target.dataset.d);
  if (!d || busy || e.detail > 1) return;
  if (step === 3 && d === 1) {
    lock(true);
    return boot();
  }
  if (step === 2 && d === 1 && !(await save())) return;
  react("");
  show(step + d);
});

let t = 0;
function size() {
  const W = (cv.width = sky.width = innerWidth),
    H = (cv.height = sky.height = innerHeight),
    s = sky.getContext("2d"),
    R = Math.random;
  const band = () => {
    const u = R(),
      o = (R() + R() + R() - 1.5) * H * 0.22;
    return [u * W, H * (0.95 - u * 0.9) + o];
  };
  for (let i = 0; i < 70; i++) {
    const [x, y] = band(),
      r = 60 + R() * 150,
      n = s.createRadialGradient(x, y, 0, x, y, r);
    n.addColorStop(
      0,
      ["#3b5bff1c", "#9b4dff18", "#2fd0ff12", "#ff9ad510"][i % 4],
    );
    n.addColorStop(1, "transparent");
    s.fillStyle = n;
    s.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 3200; i++) {
    const [x, y] = i % 4 ? band() : [R() * W, R() * H];
    s.globalAlpha = 0.15 + R() * 0.7;
    s.fillStyle = ["#fff", "#bcd6ff", "#ffe6c4"][i % 3];
    const d = R() < 0.97 ? 1 : 2.2;
    s.fillRect(x, y, d, d);
  }
}
function frame() {
  const W = cv.width,
    H = cv.height;
  t++;
  g.clearRect(0, 0, W, H);
  g.lineCap = "round";
  const z = 1.08 + Math.sin(t * 0.002) * 0.05 + boost * 0.5;
  g.globalAlpha = 1;
  g.drawImage(sky, (W - W * z) / 2, (H - H * z) / 2, W * z, H * z);
  for (let i = 0; i < 60; i++) {
    g.globalAlpha = Math.abs(Math.sin(t * 0.03 + i * 7));
    g.fillStyle = "#fff";
    g.fillRect((i * 397.3) % W, (i * 211.7) % H, 2, 2);
  }
  const m = (t % 260) / 45;
  if (m < 1) {
    const x = W * (0.15 + 0.5 * m),
      y = H * (0.08 + 0.3 * m);
    g.globalAlpha = 1 - m;
    g.strokeStyle = "#cfe4ff";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x - 110, y - 66);
    g.stroke();
  }
  waves = waves.filter((w) => w.r < Math.max(W, H));
  for (const w of waves) {
    w.r += 18;
    if (w.r > 0) {
      g.globalAlpha = Math.max(0, 0.5 - w.r / Math.max(W, H) / 2);
      g.strokeStyle = w.c;
      g.lineWidth = 36;
      g.beginPath();
      g.arc(w.x, w.y, w.r, 0.7, 5.6);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  bits = bits.filter((p) => p.y < H);
  for (const p of bits) {
    p.y += p.v;
    p.a += 0.08;
    g.strokeStyle = p.c;
    g.lineWidth = 4;
    g.beginPath();
    g.arc(p.x + Math.sin(p.a) * 14, p.y, 7, p.a, p.a + 3.5);
    g.stroke();
  }
  requestAnimationFrame(frame);
}
addEventListener("resize", size);
size();
show(0);
frame();
