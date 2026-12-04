// Hand Effects — versi web (port dari hand_effects.py)
// MediaPipe Tasks Vision berjalan di browser (WebAssembly), jadi tidak kena blokir Windows.
import {
  FilesetResolver, HandLandmarker, ImageSegmenter,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/vision_bundle.mjs";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";

// ------------------------------------------------------------ pengaturan ---
const FPS = 30;              // efek dihitung 30x per detik (sama seperti versi Python)

// Mode ringan otomatis untuk HP: kanvas lebih kecil, kamera resolusi rendah,
// partikel lebih sedikit, disko tanpa siluet badan. Paksa dengan ?hp=1 atau ?hp=0.
// Deteksi tangan tetap TIAP frame supaya garis tangan menempel pas di tangan.
const HP_PARAM = new URLSearchParams(location.search).get("hp");
const IS_MOBILE = HP_PARAM ? HP_PARAM === "1"
  : /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 820);
const Q = IS_MOBILE
  ? { maxSide: 640, camW: 640, camH: 480, detectEvery: 1, maskEvery: 3, maxParticles: 160, density: 0.5, rain: 6 }
  : { maxSide: 960, camW: 1280, camH: 720, detectEvery: 1, maskEvery: 1, maxParticles: 420, density: 1, rain: 12 };
// efek tetap aktif sebentar setelah gestur hilang (lebih lama di HP supaya tidak kedip-kedip)
// siluet badan (laser di BELAKANG badan) butuh model segmentasi yang berat di HP,
// jadi di HP dimatikan (disko versi ringan). Paksa nyala dengan ?mask=1
const MASK_PARAM = new URLSearchParams(location.search).get("mask");
const USE_MASK = MASK_PARAM ? MASK_PARAM === "1" : !IS_MOBILE;
const HOLD_TIME = IS_MOBILE ? 0.45 : 0.25;
const FIST_GUARD = 0.15;     // makin besar = makin ketat membedakan love jari vs kepalan
// gestur harus terbaca N kali deteksi sebelum efek muncul (salah baca sekejap tidak langsung mereset)
const GESTURE_FRAMES = IS_MOBILE ? 2 : 3;

const TIPS = [4, 8, 12, 16, 20];
const PIPS = [2, 6, 10, 14, 18];

// ------------------------------------------------------------- elemen ---
const $ = (id) => document.getElementById(id);
const video = $("video"), out = $("out"), ctx = out.getContext("2d");
const ui = {
  go: $("go"), err: $("err"), start: $("start"), cam: $("cam"), status: $("status"),
  heartRain: $("heartRain"), rainCount: $("rainCount"), skeleton: $("skeleton"),
  help: $("help"), fs: $("fs"), stage: $("stage"),
};

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];
const makeCanvas = () => document.createElement("canvas");

// ---------------------------------------------------------------- deteksi ---
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const handSize = (lm) => dist(lm[0], lm[9]) + 1e-6;

function fingersUp(lm) {
  // jari berdiri = ujung jari lebih jauh dari pergelangan daripada ruas tengahnya
  const up = [dist(lm[4], lm[17]) > dist(lm[3], lm[17])];
  for (let i = 1; i < 5; i++) up.push(dist(lm[TIPS[i]], lm[0]) > dist(lm[PIPS[i]], lm[0]));
  return up;
}

function isThumbDown(lm, up) {
  const size = handSize(lm);
  // 4 jari lain menekuk: cukup 3 dari 4 (di kamera HP satu jari sering salah baca)
  let folded = 0;
  for (let i = 1; i < 5; i++) {
    if (!up[i] || dist(lm[TIPS[i]], lm[0]) < 1.1 * dist(lm[PIPS[i]], lm[0])) folded++;
  }
  // arah jempol (pangkal → ujung) mengarah ke bawah, boleh miring sampai ±53°
  const tx = lm[4].x - lm[2].x, ty = lm[4].y - lm[2].y, len = Math.hypot(tx, ty) + 1e-6;
  const pointingDown = ty > 0.6 * len;
  const extended = len > 0.45 * size;                       // jempol benar-benar menjulur
  const belowKnuckle = lm[4].y > lm[5].y + 0.2 * size;
  const notTouchingIndex = dist(lm[4], lm[8]) > 0.3 * size;
  return folded >= 3 && pointingDown && extended && belowKnuckle && notTouchingIndex;
}

// Seberapa jauh titik p "di atas" pangkal telunjuk (lm[5]), searah telapak tangan
// (pergelangan → pangkal jari tengah). Positif = ke arah ujung jari, negatif = ke arah telapak.
function heightAboveKnuckle(lm, p) {
  const ux = lm[9].x - lm[0].x, uy = lm[9].y - lm[0].y;
  const len = Math.hypot(ux, uy) + 1e-6;
  return ((p.x - lm[5].x) * ux + (p.y - lm[5].y) * uy) / len;
}

function isFingerHeart(lm, up) {
  const size = handSize(lm);
  // ujung jempol menyilang di ujung ATAU ruas atas telunjuk (gaya love Korea)
  const close = Math.min(dist(lm[4], lm[8]), dist(lm[4], lm[7])) < 0.5 * size;
  // jari tengah/manis/kelingking menekuk; boleh 1 yang salah baca (sering terjadi di kamera HP)
  const othersFolded = up[2] + up[3] + up[4] <= 1;
  // Bedanya dengan KEPALAN: saat love jari, ujung jempol & telunjuk terangkat di atas
  // pangkal telunjuk. Saat mengepal, ujung telunjuk melengkung masuk ke telapak.
  const raised = heightAboveKnuckle(lm, lm[8]) > FIST_GUARD * size &&
                 heightAboveKnuckle(lm, lm[4]) > FIST_GUARD * size;
  return close && othersFolded && raised;
}

const isRock = (lm, up) => up[1] && up[4] && !up[2] && !up[3];

function twoHandHeart(hands) {
  if (hands.length < 2) return null;
  const [a, b] = hands;
  const ref = (handSize(a) + handSize(b)) / 2;
  // bentuk hati punya "lubang": di tiap tangan, ujung jempol & telunjuk harus berjauhan.
  // Dua kepalan yang ditempelkan tidak punya lubang ini.
  const open = dist(a[4], a[8]) > 0.5 * handSize(a) && dist(b[4], b[8]) > 0.5 * handSize(b);
  if (open && dist(a[4], b[4]) < 0.8 * ref && dist(a[8], b[8]) < 0.8 * ref) {
    return { x: (a[4].x + b[4].x + a[8].x + b[8].x) / 4, y: (a[4].y + b[4].y + a[8].y + b[8].y) / 4 };
  }
  return null;
}

// ---------------------------------------------- efek: flying love (neon) ---
// Mirip video "Flying Love": layar jadi pink, hati neon menyembur ke atas dari tangan,
// hati kecil melayang di seluruh layar, cincin love membesar, dan cahaya pink di tengah.
const HEART_PATH = new Path2D();
for (let i = 0; i < 48; i++) {
  const t = (i / 47) * 2 * Math.PI;
  const x = (16 * Math.sin(t) ** 3) / 16;
  const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
  i ? HEART_PATH.lineTo(x, y) : HEART_PATH.moveTo(x, y);
}
HEART_PATH.closePath();
const NEON_PINKS = ["#ff2d95", "#ff4fb4", "#ff75c8", "#ff1f7a", "#ff9ad5", "#ff5ec4"];

// Glow ringan TANPA ctx.filter (blur sangat lambat di HP): gambar diperkecil 1/8
// lalu diperbesar lagi. Pembesaran bilinear membuat tepinya lembut seperti blur.
const glowSmall = makeCanvas();
function drawGlow(c, src, w, h, alpha = 1) {
  const sw = Math.max(1, Math.round(w / 8)), sh = Math.max(1, Math.round(h / 8));
  if (glowSmall.width !== sw || glowSmall.height !== sh) { glowSmall.width = sw; glowSmall.height = sh; }
  const g = glowSmall.getContext("2d");
  g.clearRect(0, 0, sw, sh);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "low";
  g.drawImage(src, 0, 0, sw, sh);
  c.save();
  c.globalCompositeOperation = "lighter"; c.globalAlpha = alpha; c.imageSmoothingEnabled = true;
  c.drawImage(glowSmall, 0, 0, w, h);
  c.restore();
}

function circle(c, x, y, r, color) {
  c.beginPath(); c.arc(x, y, Math.max(1, r), 0, 2 * Math.PI); c.fillStyle = color; c.fill();
}

// gambar hati di (x, y) dengan ukuran size, memakai Path2D yang sudah jadi (cepat)
function fillHeart(c, x, y, size, color, alpha = 1) {
  c.setTransform(size, 0, 0, size, x, y);
  c.globalAlpha = alpha; c.fillStyle = color; c.fill(HEART_PATH);
}

class FlyingLove {
  constructor() {
    this.particles = []; this.rings = []; this.intensity = 0; this.nextRing = 0;
    this.layer = makeCanvas();
  }

  // hati menyembur ke atas dari tangan (seperti air mancur)
  spawnFountain(cx, cy, count, S) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: cx + rand(-25, 25) * S, y: cy + rand(-10, 10) * S,
        vx: rand(-2.6, 2.6) * S, vy: rand(-10, -5) * S, drag: 0.985,
        size: rand(6, 15) * S, life: randInt(45, 85), max: 85, phase: rand(0, 6.28),
        color: choice(NEON_PINKS),
      });
    }
  }

  // hati kecil melayang pelan di seluruh layar
  spawnAmbient(w, h, count, S) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: rand(0, w), y: rand(0, h),
        vx: rand(-0.4, 0.4) * S, vy: rand(-1.6, -0.5) * S, drag: 1,
        size: rand(5, 11) * S, life: randInt(50, 90), max: 90, phase: rand(0, 6.28),
        color: choice(NEON_PINKS),
      });
    }
  }

  updateDraw(c, w, h, active, centers, power, density, ambient, now) {
    const S = w / 640;
    this.intensity += ((active ? 1 : 0) - this.intensity) * 0.12;
    const I = this.intensity;

    if (active && this.particles.length < Q.maxParticles) {
      for (const [cx, cy] of centers) this.spawnFountain(cx, cy, Math.max(1, Math.round(density * power * Q.density)), S);
      if (ambient) this.spawnAmbient(w, h, IS_MOBILE ? 1 : 2, S);
    }
    if (active && now >= this.nextRing) {
      for (const [cx, cy] of centers) this.rings.push({ x: cx, y: cy, r: 12 * S, life: 1 });
      this.nextRing = now + 0.45;
    }
    if (I < 0.01 && !this.particles.length && !this.rings.length) return;

    // 1) layar jadi pink + tepi bersinar pink
    if (I > 0.01) {
      c.save();
      c.globalCompositeOperation = "screen";
      c.fillStyle = `rgba(255,70,170,${0.28 * I})`; c.fillRect(0, 0, w, h);
      const vg = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      vg.addColorStop(0, "rgba(255,40,160,0)");
      vg.addColorStop(1, `rgba(255,40,160,${0.7 * I})`);
      c.fillStyle = vg; c.fillRect(0, 0, w, h);
      // cahaya pink di sekitar tangan
      c.globalCompositeOperation = "lighter";
      for (const [cx, cy] of centers) {
        const g = c.createRadialGradient(cx, cy, 0, cx, cy, 150 * S);
        g.addColorStop(0, `rgba(255,90,200,${0.55 * I})`);
        g.addColorStop(1, "rgba(255,90,200,0)");
        c.fillStyle = g; c.fillRect(cx - 150 * S, cy - 150 * S, 300 * S, 300 * S);
      }
      c.restore();
    }

    // 2) semua hati + cincin digambar ke layer terpisah, lalu diberi glow (neon)
    if (this.layer.width !== w || this.layer.height !== h) { this.layer.width = w; this.layer.height = h; }
    const L = this.layer.getContext("2d");
    L.setTransform(1, 0, 0, 1, 0, 0); L.globalAlpha = 1; L.clearRect(0, 0, w, h);

    this.particles = this.particles.filter((p) => {
      p.vx *= p.drag; p.vy *= p.drag;
      p.x += p.vx + Math.sin(p.phase) * 0.8 * S;
      p.y += p.vy;
      p.phase += 0.15;
      p.life -= 1;
      if (p.life <= 0 || p.y < -30 * S) return false;
      const fadeIn = Math.min(1, (p.max - p.life) / 6), fadeOut = Math.min(1, p.life / 20);
      const twinkle = 0.75 + 0.25 * Math.sin(p.phase * 2);
      fillHeart(L, p.x, p.y, p.size * (0.6 + 0.4 * fadeIn), p.color, fadeIn * fadeOut * twinkle);
      return true;
    });

    // cincin love: garis hati yang membesar lalu memudar
    this.rings = this.rings.filter((r) => {
      r.r += 5 * S; r.life -= 0.035;
      if (r.life <= 0) return false;
      L.setTransform(r.r, 0, 0, r.r, r.x, r.y);
      L.globalAlpha = r.life; L.lineWidth = (3 * S) / r.r; L.strokeStyle = "#ff8fd0";
      L.stroke(HEART_PATH);
      return true;
    });

    // kilau putih kecil di sekitar semburan
    L.setTransform(1, 0, 0, 1, 0, 0); L.globalAlpha = 1;
    if (active) for (const [cx, cy] of centers) {
      for (let i = 0; i < 6; i++) circle(L, cx + rand(-90, 90) * S, cy - rand(0, 220) * S, rand(1, 2.5) * S, "#fff");
    }

    drawGlow(c, this.layer, w, h, 1);       // glow neon (ringan, tanpa blur)
    c.drawImage(this.layer, 0, 0);          // hati tajam di atas glow
  }
}

// ------------------------------------------------- efek: hujan + petir ------
class Rain {
  constructor() {
    this.drops = []; this.intensity = 0; this.nextBolt = 0;
    this.bolt = null; this.boltTime = -10; this.wasActive = false;
  }

  static jagged(x, y, steps, stepH, spread, drift = 0) {
    const pts = [[x, y]];
    for (let i = 0; i < steps; i++) {
      x += randInt(-spread, spread) + drift;
      y += rand(stepH * 0.6, stepH * 1.2);
      pts.push([x, y]);
    }
    return pts;
  }

  makeBolt(w, h) {
    const main = Rain.jagged(rand(w * 0.1, w * 0.9), 0, randInt(6, 9), h / 8, Math.max(2, Math.floor(w * 0.05)));
    const paths = [main];
    for (let i = 0; i < 2; i++) {
      const [bx, by] = main[randInt(2, main.length - 2)];
      paths.push(Rain.jagged(bx, by, randInt(2, 4), h / 12, Math.max(2, Math.floor(w * 0.04)),
        choice([-1, 1]) * Math.floor(w * 0.03)));
    }
    return paths;
  }

  updateDraw(c, w, h, active, power, now) {
    const S = w / 640;
    this.intensity += ((active ? 1 : 0) - this.intensity) * 0.12;
    if (active) {
      if (!this.wasActive) this.nextBolt = now + rand(0.3, 0.8);
      for (let i = 0; i < Q.rain * power; i++) {
        this.drops.push([randInt(0, w), -20, rand(18, 32) * S, rand(15, 35) * S]);
      }
      if (now >= this.nextBolt) {
        this.bolt = this.makeBolt(w, h);
        this.boltTime = now;
        this.nextBolt = now + rand(0.7, 2.0) / power;
      }
    }
    this.wasActive = active;

    // langit menggelap kebiruan
    if (this.intensity > 0.02) {
      c.fillStyle = `rgba(15,35,60,${0.45 * this.intensity})`;
      c.fillRect(0, 0, w, h);
    }

    // tetes hujan
    c.strokeStyle = "rgb(160,210,255)"; c.lineWidth = Math.max(1, 2 * S);
    c.beginPath();
    this.drops = this.drops.filter((d) => {
      c.moveTo(d[0], d[1]); c.lineTo(d[0] - 3 * S, d[1] + d[3]);
      d[0] -= 2 * S; d[1] += d[2];
      return d[1] < h + 40;
    });
    c.stroke();

    // petir
    const age = now - this.boltTime;
    if (this.bolt && age < 0.35) {
      if (age < 0.2 && !(age > 0.09 && age < 0.12)) { // sedikit berkedip
        c.save();
        c.globalCompositeOperation = "lighter";
        c.lineJoin = "round"; c.lineCap = "round";
        this.bolt.forEach((pts, idx) => {
          const k = idx === 0 ? 1 : 0.6;
          for (const [color, lw] of [["rgb(40,120,200)", 11], ["rgb(130,200,255)", 5], ["#fff", 2]]) {
            c.beginPath();
            pts.forEach(([x, y], i) => (i ? c.lineTo : c.moveTo).call(c, x, y));
            c.strokeStyle = color; c.lineWidth = Math.max(1, lw * S * k); c.stroke();
          }
        });
        c.restore();
      }
      const flash = 0.55 * Math.max(0, 1 - age / 0.35) + 0.25 * Math.max(0, 1 - Math.abs(age - 0.13) / 0.06);
      if (flash > 0.01) {
        c.fillStyle = `rgba(235,245,255,${Math.min(1, flash)})`;
        c.fillRect(0, 0, w, h);
      }
    }
  }
}

// ----------------------------------------- efek: disko + laser di belakang ---
const LASER_COLORS = ["rgb(0,255,0)", "rgb(255,0,0)", "rgb(0,255,255)", "rgb(255,0,255)", "rgb(255,255,0)"];
const hueColor = (hue, a = 1) => `hsla(${((hue % 180) + 180) % 180 * 2},100%,50%,${a})`;

class Disco {
  constructor() {
    this.intensity = 0;
    this.bg = makeCanvas(); this.layer = makeCanvas(); this.person = makeCanvas(); this.frame = makeCanvas();
  }

  drawLasers(c, w, h, t, power, S, a = 1) {
    const emitters = [[0, 0], [1, 0], [0.5, 0]];
    if (power >= 2) emitters.push([0.25, 0], [0.75, 0]); // 2 tangan = laser lebih banyak
    const cx = w / 2, cy = h * 0.6, length = 2 * Math.hypot(w, h);
    c.save();
    c.globalCompositeOperation = "lighter";
    emitters.forEach(([ex, ey], ei) => {
      const ox = ex * w, oy = ey * h, color = LASER_COLORS[ei % LASER_COLORS.length];
      const base = Math.atan2(cy - oy, cx - ox);
      for (let k = 0; k < 5; k++) {
        const ang = base + (55 * Math.PI / 180) * Math.sin(t * 1.7 + k * 0.9 + ei * 1.3);
        const x1 = ox + Math.cos(ang) * length, y1 = oy + Math.sin(ang) * length;
        c.beginPath(); c.moveTo(ox, oy); c.lineTo(x1, y1);
        if (!IS_MOBILE) { c.shadowColor = color; c.shadowBlur = 14 * S; }   // shadowBlur berat di HP
        c.globalAlpha = 0.35 * a; c.strokeStyle = color; c.lineWidth = Math.max(1, 7 * S); c.stroke();
        c.globalAlpha = a; c.lineWidth = Math.max(1, 2 * S); c.stroke();
      }
    });
    c.restore();
  }

  // Versi RINGAN untuk HP: tanpa siluet badan & tanpa kanvas tambahan ukuran penuh.
  // Lampu sorot digambar di kanvas setengah ukuran lalu diperbesar, laser langsung di frame.
  drawLite(c, w, h, power, t, S, I) {
    const lw = Math.max(1, Math.round(w / 2)), lh = Math.max(1, Math.round(h / 2));
    if (this.layer.width !== lw || this.layer.height !== lh) { this.layer.width = lw; this.layer.height = lh; }
    const L = this.layer.getContext("2d");
    L.clearRect(0, 0, lw, lh);
    const s = S / 2;
    // lampu sorot panggung: sinar dari atas yang makin pudar ke bawah (wajah tetap terlihat)
    const beams = [0.12, 0.36, 0.64, 0.88];
    beams.forEach((fx, i) => {
      const x0 = fx * lw;
      const x1 = x0 + Math.sin(t * 1.6 + i * 1.7) * lw * 0.35;
      const grad = L.createLinearGradient(0, 0, 0, lh * 0.85);
      grad.addColorStop(0, hueColor(t * 60 + i * 45, 0.9));
      grad.addColorStop(1, hueColor(t * 60 + i * 45, 0));
      L.beginPath();
      L.moveTo(x0 - 4 * s, 0); L.lineTo(x0 + 4 * s, 0); L.lineTo(x1 + 70 * s, lh); L.lineTo(x1 - 70 * s, lh);
      L.closePath(); L.fillStyle = grad; L.fill();
    });

    c.save();
    c.fillStyle = `rgba(10,0,25,${0.5 * I})`; c.fillRect(0, 0, w, h);        // ruangan gelap keunguan
    c.globalCompositeOperation = "lighter";
    c.globalAlpha = 0.55 * I; c.imageSmoothingEnabled = true;
    c.drawImage(this.layer, 0, 0, w, h);                                     // lampu sorot (lembut)
    // cahaya warna-warni lembut di bawah, seperti pantulan lantai dansa
    const fl = c.createLinearGradient(0, h * 0.7, 0, h);
    fl.addColorStop(0, hueColor(t * 90, 0)); fl.addColorStop(1, hueColor(t * 90, 0.35));
    c.globalAlpha = I; c.fillStyle = fl; c.fillRect(0, h * 0.7, w, h * 0.3);
    c.restore();
    this.drawLasersLite(c, w, h, t, power, S, I);
    if ((t * 2) % 1 < 0.06) { c.fillStyle = `rgba(255,255,255,${0.12 * I})`; c.fillRect(0, 0, w, h); }  // strobo halus
  }

  // laser tipis dari 2 sudut atas (versi HP): lebih rapi daripada versi penuh
  drawLasersLite(c, w, h, t, power, S, a) {
    const emitters = power >= 2 ? [[0, 0], [1, 0], [0.5, 0]] : [[0, 0], [1, 0]];
    const length = 2 * Math.hypot(w, h);
    c.save();
    c.globalCompositeOperation = "lighter"; c.lineCap = "round";
    emitters.forEach(([ex, ey], ei) => {
      const ox = ex * w, oy = ey * h, color = LASER_COLORS[ei % LASER_COLORS.length];
      const base = Math.atan2(h * 0.75 - oy, w / 2 - ox);
      for (let k = 0; k < 3; k++) {
        const ang = base + (40 * Math.PI / 180) * Math.sin(t * 1.3 + k * 1.1 + ei * 1.9);
        c.beginPath(); c.moveTo(ox, oy); c.lineTo(ox + Math.cos(ang) * length, oy + Math.sin(ang) * length);
        c.strokeStyle = color;
        c.globalAlpha = 0.18 * a; c.lineWidth = Math.max(1, 6 * S); c.stroke();   // pendar
        c.globalAlpha = 0.85 * a; c.lineWidth = Math.max(1, 1.5 * S); c.stroke(); // inti
      }
    });
    c.restore();
  }

  // c = kanvas utama; maskCanvas = siluet badan (sudah dicerminkan) atau null
  updateDraw(c, w, h, active, power, maskCanvas, now) {
    const S = w / 640;
    this.intensity += ((active ? 1 : 0) - this.intensity) * 0.15;
    const I = this.intensity;
    if (I < 0.02) return;
    const t = now;
    if (!maskCanvas) return this.drawLite(c, w, h, power, t, S, I);
    for (const cv of [this.bg, this.layer, this.person]) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    }
    // frame asli = kanvas utama (belum diubah sampai akhir fungsi), jadi tidak perlu disalin dulu
    const frame = c.canvas;

    // latar belakang digelapkan ala klub
    const b = this.bg.getContext("2d");
    b.globalCompositeOperation = "source-over"; b.globalAlpha = 1; b.filter = "none";
    b.drawImage(frame, 0, 0);
    b.fillStyle = "rgba(0,0,0,0.62)"; b.fillRect(0, 0, w, h);

    // sorot lampu + bola cahaya
    const L = this.layer.getContext("2d");
    L.clearRect(0, 0, w, h);
    const n = IS_MOBILE ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const x0 = (i + 0.5) * w / n;
      const x1 = x0 + Math.tan(Math.sin(t * 2.2 + i * 1.3) * 0.7) * h;
      L.beginPath();
      L.moveTo(x0 - 8 * S, 0); L.lineTo(x0 + 8 * S, 0); L.lineTo(x1 + 110 * S, h); L.lineTo(x1 - 110 * S, h);
      L.closePath(); L.fillStyle = hueColor(t * 80 + i * 25); L.fill();
    }
    for (let i = 0; i < (IS_MOBILE ? 3 : 6); i++) circle(L, randInt(0, w - 1), randInt(0, h - 1), randInt(25, 70) * S, hueColor(randInt(0, 179)));
    b.globalCompositeOperation = "lighter";
    b.globalAlpha = IS_MOBILE ? 0.75 : 0.6; b.drawImage(this.layer, 0, 0);
    b.globalAlpha = 1;
    if (!IS_MOBILE) drawGlow(b, this.layer, w, h, 0.6);   // glow ringan (di HP dilewati)

    // laser (digambar di latar, jadi berada di BELAKANG badan)
    this.drawLasers(b, w, h, t, power, S);
    b.globalCompositeOperation = "source-over";

    // strobo mengikuti ketukan
    if ((t * 3) % 1 < 0.1) { b.fillStyle = "rgba(255,255,255,0.2)"; b.fillRect(0, 0, w, h); }
    // kilauan
    for (let i = 0; i < (IS_MOBILE ? 8 : 20); i++) circle(b, randInt(0, w - 1), randInt(0, h - 1), randInt(1, 3), "#fff");

    // badan di depan, kena cahaya warna-warni
    if (maskCanvas) {
      const p = this.person.getContext("2d");
      p.globalCompositeOperation = "source-over"; p.filter = "none";
      p.clearRect(0, 0, w, h);
      p.drawImage(frame, 0, 0);
      p.fillStyle = hueColor(t * 60, 0.18); p.fillRect(0, 0, w, h);
      // masker sudah dari gambar kecil yang diperbesar, jadi tepinya sudah lembut (tanpa blur)
      p.globalCompositeOperation = "destination-in";
      p.drawImage(maskCanvas, 0, 0, w, h);
      p.globalCompositeOperation = "source-over";
      b.drawImage(this.person, 0, 0);
    }

    c.save(); c.globalAlpha = I; c.drawImage(this.bg, 0, 0); c.restore();
  }
}

// ------------------------------------------------------- gambar tangan ---
function drawHand(c, lm, w, h) {
  c.save();
  c.strokeStyle = "#fff"; c.lineWidth = 2;
  c.beginPath();
  for (const { start, end } of HandLandmarker.HAND_CONNECTIONS) {
    c.moveTo(lm[start].x, lm[start].y); c.lineTo(lm[end].x, lm[end].y);   // lm sudah dalam piksel
  }
  c.stroke();
  for (const p of lm) circle(c, p.x, p.y, 4, "rgb(255,0,0)");
  c.restore();
}

function text(c, str, x, y, size, color) {
  c.font = `600 ${size}px system-ui, sans-serif`;
  c.lineWidth = Math.max(2, size / 5); c.strokeStyle = "rgba(0,0,0,0.75)";
  c.strokeText(str, x, y); c.fillStyle = color; c.fillText(str, x, y);
}

// ------------------------------------------------------------- MediaPipe ---
let hands, selfie;
// Default GPU (lebih cepat). Kalau tangan tidak pernah terdeteksi di PC tertentu,
// buka http://localhost:8765/?cpu=1 untuk memakai CPU.
const USE_GPU = new URLSearchParams(location.search).get("cpu") !== "1";

async function createTask(Task, opts) {
  const withDelegate = (d) => ({ ...opts, baseOptions: { ...opts.baseOptions, delegate: d } });
  if (!USE_GPU) return Task.createFromOptions(vision, withDelegate("CPU"));
  try {
    return await Task.createFromOptions(vision, withDelegate("GPU"));
  } catch (e) {
    console.warn("GPU gagal, pakai CPU:", e);
    return Task.createFromOptions(vision, withDelegate("CPU"));
  }
}

let vision;
async function loadModels() {
  vision = await FilesetResolver.forVisionTasks(WASM);
  hands = await createTask(HandLandmarker, {
    baseOptions: { modelAssetPath: "models/hand_landmarker.task" },
    runningMode: "VIDEO", numHands: 2,
    // di HP syaratnya dilonggarkan: kamera HP lebih gelap/buram, jadi tangan lebih sering "hilang"
    minHandDetectionConfidence: IS_MOBILE ? 0.35 : 0.5,
    minHandPresenceConfidence: IS_MOBILE ? 0.35 : 0.5,
    minTrackingConfidence: IS_MOBILE ? 0.35 : 0.5,
  });
  if (!USE_MASK) return;   // di HP model badan tidak dimuat sama sekali (hemat memori & waktu buka)
  selfie = await ImageSegmenter.createFromOptions(vision, {
    baseOptions: { modelAssetPath: "models/selfie_segmenter.tflite", delegate: "CPU" },
    runningMode: "VIDEO", outputConfidenceMasks: true, outputCategoryMask: false,
  });
}

// ---------------------------------------------------------------- kamera ---
let stream = null;
async function startCamera(deviceId) {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  const size = { width: { ideal: Q.camW }, height: { ideal: Q.camH } };
  stream = await navigator.mediaDevices.getUserMedia({
    // tanpa pilihan kamera: pakai kamera depan (selfie), cocok untuk HP
    video: deviceId ? { deviceId: { exact: deviceId }, ...size } : { facingMode: "user", ...size },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  // sisi terpanjang kanvas = Q.maxSide (960 di laptop, 640 di HP), rasio ikut kamera
  const k = Q.maxSide / Math.max(video.videoWidth, video.videoHeight);
  out.width = Math.round(video.videoWidth * k);
  out.height = Math.round(video.videoHeight * k);

  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  const current = stream.getVideoTracks()[0].getSettings().deviceId;
  ui.cam.innerHTML = "";
  devices.forEach((d, i) => {
    const o = document.createElement("option");
    o.value = d.deviceId; o.textContent = d.label || `Kamera ${i + 1}`;
    if (d.deviceId === current) o.selected = true;
    ui.cam.appendChild(o);
  });
}

// ----------------------------------------------------------------- main ----
const rain = new Rain(), love = new FlyingLove(), disco = new Disco();
const streak = { rain: 0, heart: 0, disco: 0 };  // berapa frame berturut-turut gestur terbaca
const lastSeen = { rain: -10, heart: -10, disco: -10 };
const power = { rain: 1, heart: 1, disco: 1 };
const maskCanvas = makeCanvas(), maskSrc = makeCanvas();
let lastTs = -1, lastStep = 0, fpsCount = 0, fpsTime = 0, lastFps = 0;
let lastHeartPts = [];
let frameNo = 0, lastRes = null, lastMask = null;
let prevRes = null, prevResT = 0, lastResT = 0;   // 2 hasil deteksi terakhir (untuk menebak gerak)

// ---- kualitas otomatis: kalau HP keberatan, kualitas diturunkan bertahap ----
// Yang diukur WAKTU KERJA per frame (bukan fps): kamera depan HP sering memang cuma ~15 fps,
// itu bukan tanda lag, jadi tidak boleh membuat gambar jadi buram.
// Bagian terberat adalah deteksi tangan (ukuran gambar hampir tidak berpengaruh), jadi
// yang diturunkan dulu adalah seberapa sering deteksi; di antaranya posisi tangan DITEBAK
// dari arah geraknya, jadi garis tangan tetap menempel. Gambar paling kecil 560 px (tidak buram).
const LEVELS = [
  { maxSide: Q.maxSide, detectEvery: 1, maskEvery: Q.maskEvery, maxParticles: Q.maxParticles },
  { maxSide: Q.maxSide, detectEvery: 2, maskEvery: 3, maxParticles: 120 },
  { maxSide: Math.min(Q.maxSide, 560), detectEvery: 2, maskEvery: 4, maxParticles: 80 },
];
let level = 0, lowFpsCount = 0, warmup = 3;   // 3 detik pertama diabaikan (model & kamera baru panas)
let workSum = 0, workN = 0;                    // total waktu kerja step() selama 1 detik terakhir
function applyLevel(i) {
  level = i;
  const L = LEVELS[i];
  Q.detectEvery = L.detectEvery; Q.maskEvery = L.maskEvery; Q.maxParticles = L.maxParticles;
  if (video.videoWidth) {
    const k = Math.min(1, L.maxSide / Math.max(video.videoWidth, video.videoHeight));
    out.width = Math.round(video.videoWidth * k);
    out.height = Math.round(video.videoHeight * k);
  }
  console.info(`Kualitas otomatis: level ${i} (${out.width}x${out.height})`);
}
// dipanggil tiap detik dengan fps terakhir
function autoQuality(fps) {
  if (document.hidden) return;
  if (warmup > 0) { warmup--; return; }
  const avgMs = workN ? workSum / workN : 0;
  workSum = 0; workN = 0;
  window.hfxWorkMs = Math.round(avgMs);   // untuk cek di console: hfxWorkMs
  // > 45 ms per frame = tidak sanggup ~22 fps. Turunkan kalau 2 detik berturut-turut begitu.
  if (avgMs > 45 && level < LEVELS.length - 1) {
    if (++lowFpsCount >= 2) { applyLevel(level + 1); lowFpsCount = 0; }
  } else lowFpsCount = 0;
}
const EFFECT_NAMES = { rain: "🌧️ Hujan + Petir", heart: "💗 Flying Love", disco: "🪩 Disko + Laser" };
const lastReported = { rain: -10, heart: -10, disco: -10 };
// kirim pesan ke terminal; kalau dibuka lewat JALANKAN.bat (tanpa /event) diabaikan saja
const IS_LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);  // situs online tidak punya terminal
const postEvent = (msg) => { if (IS_LOCAL) fetch("/event", { method: "POST", body: msg }).catch(() => {}); };

function buildMask(now) {
  const ts = Math.max(lastTs + 1, Math.round(now * 1000)); lastTs = ts;
  const res = selfie.segmentForVideo(video, ts);
  const m = res.confidenceMasks && res.confidenceMasks[0];
  if (!m) { res.close?.(); return null; }
  const data = m.getAsFloat32Array(), mw = m.width, mh = m.height;
  res.close?.();
  if (maskSrc.width !== mw || maskSrc.height !== mh) { maskSrc.width = mw; maskSrc.height = mh; }
  const sc = maskSrc.getContext("2d"), img = sc.createImageData(mw, mh);
  for (let i = 0; i < data.length; i++) {
    img.data[i * 4 + 3] = Math.max(0, Math.min(255, (data[i] - 0.35) / 0.3 * 255));
  }
  sc.putImageData(img, 0, 0);
  // cerminkan supaya cocok dengan tampilan
  if (maskCanvas.width !== out.width || maskCanvas.height !== out.height) {
    maskCanvas.width = out.width; maskCanvas.height = out.height;
  }
  const mc = maskCanvas.getContext("2d");
  mc.clearRect(0, 0, out.width, out.height);
  mc.setTransform(-1, 0, 0, 1, out.width, 0);
  mc.drawImage(maskSrc, 0, 0, out.width, out.height);
  mc.setTransform(1, 0, 0, 1, 0, 0);
  return maskCanvas;
}

function step(nowMs) {
  requestAnimationFrame(step);
  if (video.readyState < 2 || nowMs - lastStep < 1000 / FPS - 2) return;
  lastStep = nowMs;
  const t0 = performance.now();
  const now = nowMs / 1000;
  const w = out.width, h = out.height, S = w / 640;

  // frame kamera, dibalik seperti cermin
  ctx.setTransform(-1, 0, 0, 1, w, 0);
  ctx.drawImage(video, 0, 0, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // deteksi tangan tiap Q.detectEvery frame (di HP: selang-seling), di antaranya pakai hasil terakhir
  frameNo++;
  const fresh = !lastRes || frameNo % Q.detectEvery === 0;
  if (fresh) {
    const ts = Math.max(lastTs + 1, Math.round(nowMs)); lastTs = ts;
    prevRes = lastRes; prevResT = lastResT;
    lastRes = hands.detectForVideo(video, ts); lastResT = nowMs;
  }
  const res = lastRes;
  let landmarks = res.landmarks || [];
  // frame tanpa deteksi: tebak posisi tangan = posisi terakhir + gerak per waktu
  if (!fresh && prevRes && prevRes.landmarks && prevRes.landmarks.length === landmarks.length && lastResT > prevResT) {
    const k = Math.min(1, (nowMs - lastResT) / (lastResT - prevResT));
    landmarks = landmarks.map((lm, i) => {
      const pv = prevRes.landmarks[i];
      if (Math.abs(lm[0].x - pv[0].x) > 0.15 || Math.abs(lm[0].y - pv[0].y) > 0.15) return lm;  // tangan tertukar
      return lm.map((p, j) => ({ x: p.x + (p.x - pv[j].x) * k, y: p.y + (p.y - pv[j].y) * k }));
    });
  }

  const counts = { rain: 0, heart: 0, disco: 0 };
  const heartPts = [], handInfo = [];

  if (landmarks.length) {
    // x dibalik karena tampilan dicerminkan. Titik diubah ke PIKSEL (bukan 0..1):
    // di layar HP yang tegak, satuan 0..1 membuat jarak mendatar "melar" sehingga
    // arah jari salah terbaca (penyebab jempol bawah tidak terdeteksi di HP).
    const handList = landmarks.map((lm) => lm.map((p) => ({ x: (1 - p.x) * w, y: p.y * h })));
    const center = twoHandHeart(handList);

    handList.forEach((lm, i) => {
      if (ui.skeleton.checked) drawHand(ctx, lm, w, h);
      const side = res.handedness[i]?.[0]?.categoryName === "Left" ? "Kiri" : "Kanan";
      const up = fingersUp(lm);
      let gesture = "";
      if (center) { counts.heart++; gesture = "Love 2 tangan"; }
      else if (isFingerHeart(lm, up)) {
        counts.heart++;
        heartPts.push([(lm[4].x + lm[8].x) / 2, (lm[4].y + lm[8].y) / 2]);
        gesture = "Love";
      } else if (isThumbDown(lm, up)) { counts.rain++; gesture = "Jempol bawah"; }
      else if (isRock(lm, up)) { counts.disco++; gesture = "Metal"; }

      // info deteksi dikumpulkan, nanti ditulis di bagian bawah layar (bukan di tangan)
      const n = up.filter(Boolean).length;
      handInfo.push(`${side}: ${gesture || (n === 0 ? "kepal" : n + " jari")}`);
    });

    if (center) heartPts.push([center.x, center.y]);
  }

  // gestur harus terbaca beberapa kali deteksi sebelum efek muncul.
  // Salah baca sekejap hanya mengurangi 1 (tidak langsung reset), jadi efek tidak putus-putus.
  for (const k in counts) {
    if (fresh) streak[k] = counts[k] > 0 ? Math.min(streak[k] + 1, GESTURE_FRAMES + 2) : Math.max(0, streak[k] - 1);
    if (streak[k] < GESTURE_FRAMES) counts[k] = 0;
  }
  if (counts.heart === 0) heartPts.length = 0;

  // tombol tes: tahan 1 / 2 / 3 untuk memaksa efek tanpa gestur
  if (forced.rain) counts.rain = 1;
  if (forced.disco) counts.disco = 1;
  if (forced.heart) { counts.heart = 1; heartPts.push([w / 2, h * 0.7]); }

  for (const k in counts) if (counts[k] > 0) { lastSeen[k] = now; power[k] = Math.min(2, counts[k]); }
  if (heartPts.length) lastHeartPts = heartPts;   // posisi terakhir, dipakai selama HOLD_TIME

  // kabari terminal (jalankan.py) saat sebuah efek mulai
  for (const k in counts) {
    if (counts[k] > 0 && now - lastReported[k] > 1.5) postEvent(`${EFFECT_NAMES[k]} aktif  (${handInfo.join(" · ") || "tombol tes"})`);
    if (counts[k] > 0) lastReported[k] = now;
  }

  // segmentasi badan hanya dihitung saat disko aktif (supaya ringan)
  // (di HP masker badan tidak dihitung tiap frame, cukup tiap Q.maskEvery frame)
  let mask = null;
  if (USE_MASK && (now - lastSeen.disco < HOLD_TIME || disco.intensity > 0.05)) {
    if (!lastMask || frameNo % Q.maskEvery === 0) {
      try { lastMask = buildMask(now); } catch (e) { console.warn(e); }
    }
    mask = lastMask;
  } else lastMask = null;

  // terapkan efek
  rain.updateDraw(ctx, w, h, now - lastSeen.rain < HOLD_TIME, power.rain, now);
  disco.updateDraw(ctx, w, h, now - lastSeen.disco < HOLD_TIME, power.disco, mask, now);

  const loveActive = now - lastSeen.heart < HOLD_TIME;
  love.updateDraw(ctx, w, h, loveActive, loveActive ? lastHeartPts : [], power.heart,
    +ui.rainCount.value, ui.heartRain.checked, now);

  // teks di bagian bawah layar
  // ukuran teks dihitung dalam piksel LAYAR (bukan piksel kanvas), jadi tetap terbaca di HP
  const detected = handInfo.length ? handInfo.join("  ·  ") : "Tidak ada tangan";
  if (ui.help.checked) {
    const px = out.width / Math.max(1, out.clientWidth);     // 1 piksel layar = px piksel kanvas
    const narrow = out.clientWidth < 600;                    // layar sempit (HP potret)
    text(ctx, `Terdeteksi: ${detected}`, 8 * px, h - (narrow ? 30 : 46) * px, 14 * px, "rgb(0,255,120)");
    text(ctx, narrow ? "👎 Hujan · 🫰 Love · 🤘 Disko"
      : "Jempol bawah=Hujan+Petir | Love=Flying Love | Metal=Disko+Laser | F=layar penuh | H=sembunyikan teks",
      8 * px, h - 12 * px, 12 * px, "#fff");
  }

  fpsCount++;
  if (nowMs - fpsTime > 1000) {
    lastFps = fpsCount; fpsCount = 0; fpsTime = nowMs;
    autoQuality(lastFps);
  }
  ui.status.textContent = `${lastFps} fps · ${handInfo.length} tangan (${detected}) · ${IS_MOBILE ? "mode HP" : "mode laptop"}` +
    ` · kualitas ${LEVELS.length - level}/${LEVELS.length} · ${USE_GPU ? "GPU" : "CPU"}`;
  workSum += performance.now() - t0; workN++;
}

// ------------------------------------------------------------- tombol ---
function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else ui.stage.requestFullscreen();
}
ui.fs.onclick = toggleFullscreen;
const forced = { rain: false, heart: false, disco: false };
const FORCE_KEYS = { "1": "rain", "2": "heart", "3": "disco" };
document.addEventListener("keydown", (e) => {
  if (e.target.tagName === "SELECT") return;
  if (e.key === "f" || e.key === "F") toggleFullscreen();
  if (e.key === "h" || e.key === "H") ui.help.checked = !ui.help.checked;
  if (FORCE_KEYS[e.key]) forced[FORCE_KEYS[e.key]] = true;
});
document.addEventListener("keyup", (e) => {
  if (FORCE_KEYS[e.key]) forced[FORCE_KEYS[e.key]] = false;
});
ui.cam.onchange = () => startCamera(ui.cam.value).catch((e) => (ui.status.textContent = "Kamera gagal: " + e.message));

ui.go.onclick = async () => {
  ui.go.disabled = true; ui.go.textContent = "Menyalakan kamera…"; ui.err.textContent = "";
  try {
    await startCamera();
    ui.start.classList.add("hidden");
    requestAnimationFrame(step);
  } catch (e) {
    ui.go.disabled = false; ui.go.textContent = "Coba lagi";
    ui.err.textContent = "Kamera tidak bisa dibuka: " + e.message + " — izinkan akses kamera di browser.";
  }
};

loadModels()
  .then(() => { ui.go.disabled = false; ui.go.textContent = "▶ Mulai kamera"; })
  .catch((e) => {
    console.error(e);
    ui.go.textContent = "Gagal memuat";
    ui.err.textContent = "Model gagal dimuat: " + e.message + " (perlu internet untuk library MediaPipe, dan buka lewat server lokal, bukan klik dua kali file).";
  });
