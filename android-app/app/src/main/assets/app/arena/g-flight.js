// Voice Flight: your voice flies a paper plane.
// Louder than your normal voice = climb, softer = descend, pitch swings =
// speed boosts, a flat (monotone) voice makes the plane stall.
// Boss mode: the Monotone Dragon — swing your pitch to fire, dodge its fireballs.
(function () {
  'use strict';
  const A = window.UXA;

  A.games.flight = {
    how(o) {
      if (o.boss === 'dragon') return ['Read the lines out loud with lots of <b>expression</b>.', 'Every big <b>pitch swing</b> fires at the dragon.', 'Go <b>louder or softer</b> to dodge its fireballs.', 'A flat voice makes the dragon stronger!'];
      return ['Read the lines at the top out loud, with feeling.', 'Speak <b>louder</b> to climb, <b>softer</b> to dive.', 'Swing your <b>pitch</b> up and down for speed boosts.', 'Collect stars, dodge the rocks. A flat voice stalls the plane!'];
    },
    create(api) {
      const o = api.opts;
      const boss = o.boss === 'dragon';
      const diff = o.diff || 1;
      const dur = (o.duration || (boss ? 75 : diff === 1 ? 45 : 60)) * 1000;
      // Obstacle heights by difficulty (fractions of the screen from the top).
      // Level 1: a normal speaking voice clears everything; stars reward going higher or lower.
      const SPIRE = diff === 1 ? [0.62, 0.18] : diff === 2 ? [0.52, 0.24] : [0.44, 0.28];
      const CLOUD = diff === 1 ? [0.14, 0.16] : diff === 2 ? [0.14, 0.24] : [0.12, 0.3];
      const GAP = diff === 1 ? [340, 160] : diff === 2 ? [300, 150] : [260, 140];
      const S = {
        t: 0, y: 0.6, vy: 0, target: 0.6, speed: 120, boost: 0, dist: 0, stars: 0, hearts: 3, inv: 0,
        stall: 0, trail: [], obs: [], items: [], fire: [], shots: [], spawnX: boss ? 400 : diff === 1 ? 1050 : 800, passageAt: 0, passage: 0, hint: null,
        dragon: { hp: 100, y: 0.4, cool: 2.5, hit: 0 }, swings: 0, crashes: 0, over: false, lastSwing: 0,
        moments: [],
      };
      const parts = new A.Particles(140);
      let W = 360, H = 640;
      let bg = null;
      const passages = A.shuffle(A.PASSAGES, api.rng);
      const showPassage = () => { api.hud.prompt(fmt(passages[S.passage % passages.length]), boss ? 'READ WITH EXPRESSION' : 'READ THIS ALOUD'); S.passageAt = S.t; S.spokeSince = 0; };
      const fmt = (p) => A.esc(p).replace(/\b([A-Z]{3,}[A-Z.!]*)/g, '<em>$1</em>');

      function makeBg() {
        // Pre-rendered parallax layers (drawn once per resize: cheap per frame).
        const mk = (h, color, seed, rough) => {
          const c = document.createElement('canvas');
          c.width = Math.ceil(W); c.height = Math.ceil(H);
          const g = c.getContext('2d');
          const r = A.rng(seed);
          g.fillStyle = color;
          g.beginPath(); g.moveTo(0, H);
          let x = 0;
          while (x <= W + 40) { g.lineTo(x, H - h - r() * h * rough); x += 30 + r() * 50; }
          g.lineTo(W, H); g.closePath(); g.fill();
          return c;
        };
        bg = { far: mk(H * 0.28, '#24356B', 3, 0.7), mid: mk(H * 0.16, '#1B2550', 9, 0.9) };
      }

      function spawn() {
        const r = api.rng;
        const x = S.spawnX;
        if (!boss) {
          const kind = r() < 0.55 ? 'spire' : 'cloud';
          if (kind === 'spire') S.obs.push({ x, kind, top: SPIRE[0] + r() * SPIRE[1], w: 46 + r() * 20 });
          else S.obs.push({ x, kind, bot: CLOUD[0] + r() * CLOUD[1], w: 70 + r() * 30 });
          const ob = S.obs[S.obs.length - 1];
          // Stars arc over a spire or dip under a cloud: worth going for.
          const n = 3 + Math.floor(r() * 2);
          for (let i = 0; i < n; i++) {
            const k = i / (n - 1);
            const y = kind === 'spire' ? ob.top - 0.1 - Math.sin(k * Math.PI) * 0.1 : ob.bot + 0.1 + Math.sin(k * Math.PI) * 0.1;
            S.items.push({ x: x - 40 + k * (ob.w + 80), y: A.clamp(y, 0.08, 0.9), got: false, a: r() * 6 });
          }
          S.spawnX += GAP[0] + r() * GAP[1];
        } else {
          const n = 2;
          for (let i = 0; i < n; i++) S.items.push({ x: x + i * 120, y: 0.15 + r() * 0.7, got: false, a: r() * 6 });
          S.spawnX += 320;
        }
      }

      function hit(why, ob) {
        if (S.inv > 0) return;
        S.hearts--; S.crashes++; S.inv = 1.8;
        // Bounce clear of what we hit, so one mistake doesn't chain into three.
        if (ob && ob.kind === 'spire') { S.y = Math.min(S.y, ob.top - 0.12); S.target = Math.min(S.target, S.y); }
        if (ob && ob.kind === 'cloud') { S.y = Math.max(S.y, ob.bot + 0.12); S.target = Math.max(S.target, S.y); }
        api.sfx.boom(); api.haptic('heavy'); api.hud.shake();
        parts.burst(W * 0.28, S.y * H, { n: 26, colors: ['#FFFFFF', '#FDBA74', '#94A3B8'], speed: 220 });
        api.hud.float(why || 'Ouch!', '#FCA5A5', 46);
        S.moments.push({ t: S.t * 1000, cls: 'mistake', title: why === 'Scorched!' ? 'Hit by dragon fire' : 'Crashed', text: 'Change your loudness a little earlier to steer clear.', fix: 'flight' });
        if (S.hearts <= 0) finish();
      }

      const offFrame = api.onFrame((L) => {
        // Steering: loudness relative to your own normal voice.
        if (L.speaking) {
          const up = A.clamp((L.dyn + 0.55) / 1.25, 0, 1);
          S.target = A.lerp(0.86, 0.12, up);
          S.spokeSince += 20;
        } else if (L.silenceMs > 600) {
          // Short pauses hold your height; longer silences glide down gently.
          S.target = Math.min(0.88, S.target + 0.0016);
        }
        // Pitch swings: boost (and dragon shots).
        if (L.speaking && L.move > 2.2 && S.t - S.lastSwing > 0.45) {
          S.lastSwing = S.t;
          S.boost = Math.min(1, S.boost + 0.5);
          S.swings++;
          if (boss) S.shots.push({ x: W * 0.32, y: S.y * H, vx: 520 });
          else if (S.swings % 4 === 0) api.hud.float('Swoosh!', '#7DD3FC', 30);
          api.sfx.whoosh();
        }
        S.stall = L.monotone ? Math.min(1, S.stall + 0.03) : Math.max(0, S.stall - 0.05);
        if (L.monotone && S.stall > 0.6 && !S.stallTold) { S.stallTold = true; api.hud.float('Vary your pitch!', '#FDE68A', 36); }
        if (!L.monotone) S.stallTold = false;
        // New passage after a pause once a passage has been read.
        if (!L.speaking && L.silenceMs > 900 && S.spokeSince > 4500 && S.t - S.passageAt > 5) { S.passage++; showPassage(); }
      });

      function update(dt) {
        if (S.over) return;
        S.t += dt;
        api.hud.timer(1 - S.t * 1000 / dur);
        if (S.t * 1000 >= dur) { finish(); return; }
        // Physics.
        const stallDrop = S.stall * 0.25;
        const k = Math.min(1, dt * 2.6);
        S.y += ((S.target + stallDrop) - S.y) * k;
        S.y = A.clamp(S.y, 0.06, 0.94);
        S.boost = Math.max(0, S.boost - dt * 0.35);
        const speed = (boss ? 90 : 120) + S.boost * 160 - S.stall * 50;
        S.speed += (speed - S.speed) * Math.min(1, dt * 3);
        const dx = S.speed * dt;
        S.dist += dx / 10;
        S.inv = Math.max(0, S.inv - dt);
        // World scroll.
        while (S.spawnX < S.dist * 10 + W + 200) spawn();
        const px = W * 0.28, py = S.y * H;
        const toScreen = (x) => x - S.dist * 10 + px;
        S.obs = S.obs.filter((ob) => toScreen(ob.x) > -150);
        S.items = S.items.filter((it) => toScreen(it.x) > -40);
        S.hint = null;
        for (const ob of S.obs) {
          const sx = toScreen(ob.x);
          if (sx < px + 18 && sx + ob.w > px - 18) {
            if (ob.kind === 'spire' && py > ob.top * H + 6) hit('Crashed!', ob);
            if (ob.kind === 'cloud' && py < ob.bot * H - 6) hit('Storm!', ob);
          }
          // Coming up and we're on course to hit it? Show which way to go.
          if (!S.hint && sx > px - 10 && sx - px < S.speed * 1.7) {
            if (ob.kind === 'spire' && S.y > ob.top - 0.06) S.hint = 'up';
            else if (ob.kind === 'cloud' && S.y < ob.bot + 0.06) S.hint = 'down';
          }
        }
        for (const it of S.items) {
          if (it.got) continue;
          const sx = toScreen(it.x);
          if (Math.abs(sx - px) < 26 && Math.abs(it.y * H - py) < 30) {
            it.got = true; S.stars++;
            api.sfx.coin(); api.haptic('tick');
            parts.burst(sx, it.y * H, { n: 12, colors: ['#FDE68A', '#FBBF24', '#FFFFFF'], speed: 150, shape: 'star', size: 4 });
          }
        }
        // Trail.
        S.trail.push({ x: px, y: py, b: S.boost });
        if (S.trail.length > 26) S.trail.shift();
        S.trail.forEach((p) => { p.x -= dx; });
        if (S.boost > 0.3 && Math.random() < 0.5) parts.burst(px - 16, py, { n: 1, colors: ['#BAE6FD', '#FFFFFF'], speed: 40, gravity: 0, ttl: 0.6, angle: Math.PI, spread: 0.6, size: 3 });
        if (S.stall > 0.5 && Math.random() < 0.35) parts.burst(px - 10, py + 4, { n: 1, colors: ['rgba(148,163,184,.8)'], speed: 30, gravity: -40, ttl: 0.9, size: 6 });
        // Dragon.
        if (boss) {
          const d = S.dragon;
          d.y += (Math.sin(S.t * 0.9) * 0.28 + 0.45 - d.y) * Math.min(1, dt * 1.5);
          d.cool -= dt * (1 + S.stall * 1.6);
          d.hit = Math.max(0, d.hit - dt);
          if (d.cool <= 0) { d.cool = 2.6 - (100 - d.hp) / 100; S.fire.push({ x: W * 0.82, y: d.y * H, vx: -260, vy: (py - d.y * H) * 0.5 }); api.sfx.whoosh(); }
          S.fire.forEach((f) => { f.x += f.vx * dt; f.y += f.vy * dt; if (Math.abs(f.x - px) < 22 && Math.abs(f.y - py) < 22 && !f.done) { f.done = true; hit('Scorched!'); } });
          S.fire = S.fire.filter((f) => f.x > -30 && !f.done);
          S.shots.forEach((s) => {
            s.x += s.vx * dt;
            if (!s.done && s.x > W * 0.78 && Math.abs(s.y - d.y * H) < 70) {
              s.done = true; d.hp = Math.max(0, d.hp - (6 + S.boost * 6)); d.hit = 0.25;
              api.sfx.pop(); api.haptic('click');
              parts.burst(W * 0.82, d.y * H, { n: 14, colors: ['#FDE68A', '#F97316', '#FFFFFF'], speed: 200 });
              if (d.hp <= 0) { api.sfx.cheer(); api.haptic('celebrate'); finish(true); }
            }
          });
          S.shots = S.shots.filter((s) => s.x < W + 20 && !s.done);
          api.hud.score(Math.round(d.hp) + '%', 'DRAGON');
        } else {
          api.hud.score(Math.round(S.dist) + ' m', `★ ${S.stars}`);
        }
        parts.update(dt);
      }

      function draw(g, w, h, time) {
        W = w; H = h;
        if (!bg || bg.far.width !== Math.ceil(w)) makeBg();
        // Sky.
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, boss ? '#1A0B12' : '#0B1638');
        sky.addColorStop(0.55, boss ? '#4A1626' : '#2C3F7C');
        sky.addColorStop(1, boss ? '#B4532A' : '#F0956A');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        // Sun / moon.
        g.fillStyle = boss ? 'rgba(255,120,60,.35)' : 'rgba(255,214,170,.55)';
        g.beginPath(); g.arc(w * 0.78, h * 0.62, Math.min(w, h) * 0.12, 0, Math.PI * 2); g.fill();
        // Parallax mountains.
        const fo = -(S.dist * 10 * 0.12) % w, mo = -(S.dist * 10 * 0.3) % w;
        g.drawImage(bg.far, fo, 0); g.drawImage(bg.far, fo + w, 0);
        g.drawImage(bg.mid, mo, 0); g.drawImage(bg.mid, mo + w, 0);
        const px = w * 0.28;
        const toScreen = (x) => x - S.dist * 10 + px;
        // Obstacles.
        for (const ob of S.obs) {
          const sx = toScreen(ob.x);
          if (ob.kind === 'spire') {
            const top = ob.top * h;
            const gr = g.createLinearGradient(sx, 0, sx + ob.w, 0);
            gr.addColorStop(0, '#3B2F55'); gr.addColorStop(1, '#1E1833');
            g.fillStyle = gr;
            g.beginPath(); g.moveTo(sx, h); g.lineTo(sx + ob.w * 0.2, top + 20); g.quadraticCurveTo(sx + ob.w * 0.5, top - 10, sx + ob.w * 0.8, top + 20); g.lineTo(sx + ob.w, h); g.closePath(); g.fill();
            g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(sx + ob.w * 0.25, top + 24, 5, h - top);
          } else {
            const bot = ob.bot * h;
            g.fillStyle = '#2E2A48';
            for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(sx + 12 + i * (ob.w / 4), bot - 22 - (i % 2) * 10, 26, 0, Math.PI * 2); g.fill(); }
            g.fillRect(sx, 0, ob.w, bot - 24);
            g.strokeStyle = '#FDE047'; g.lineWidth = 3; g.globalAlpha = 0.5 + 0.5 * Math.sin(time * 9 + ob.x);
            g.beginPath(); g.moveTo(sx + ob.w * 0.5, bot - 6); g.lineTo(sx + ob.w * 0.42, bot + 12); g.lineTo(sx + ob.w * 0.55, bot + 10); g.lineTo(sx + ob.w * 0.47, bot + 30); g.stroke();
            g.globalAlpha = 1;
          }
        }
        // Stars.
        for (const it of S.items) {
          if (it.got) continue;
          const sx = toScreen(it.x);
          const sy = it.y * h + Math.sin(time * 3 + it.a) * 4;
          g.fillStyle = 'rgba(253,230,138,.25)'; g.beginPath(); g.arc(sx, sy, 16, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#FBBF24'; A.drawStar(g, sx, sy, 11, 5, time * 1.5 + it.a);
        }
        // Dragon + fire.
        if (boss) drawDragon(g, w * 0.84, S.dragon.y * h, time);
        g.fillStyle = '#FB923C';
        S.fire.forEach((f) => { g.globalAlpha = 0.35; g.beginPath(); g.arc(f.x, f.y, 18, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; g.fillStyle = '#FDE68A'; g.beginPath(); g.arc(f.x, f.y, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#FB923C'; });
        g.fillStyle = '#7DD3FC';
        S.shots.forEach((s) => { g.beginPath(); g.ellipse(s.x, s.y, 14, 4, 0, 0, Math.PI * 2); g.fill(); });
        // Trail.
        if (S.trail.length > 2) {
          g.lineCap = 'round';
          for (let i = 1; i < S.trail.length; i++) {
            const a = i / S.trail.length;
            g.strokeStyle = S.trail[i].b > 0.3 ? `rgba(186,230,253,${a * 0.8})` : `rgba(255,255,255,${a * 0.35})`;
            g.lineWidth = 2 + a * 4;
            g.beginPath(); g.moveTo(S.trail[i - 1].x, S.trail[i - 1].y); g.lineTo(S.trail[i].x, S.trail[i].y); g.stroke();
          }
        }
        // Plane.
        const py = S.y * h;
        const tilt = A.clamp((S.target - S.y) * 2.2, -0.6, 0.6) + Math.sin(time * 16) * 0.06 * S.stall;
        if (!(S.inv > 0 && Math.floor(time * 12) % 2)) drawPlane(g, px, py, tilt);
        parts.draw(g);
        // Steering hint: LOUDER above the plane or SOFTER below it.
        if (S.hint) {
          const up = S.hint === 'up';
          const bob = Math.sin(time * 10) * 4;
          const hy = py + (up ? -46 : 46) + bob;
          g.fillStyle = up ? '#FDE047' : '#7DD3FC';
          g.beginPath();
          if (up) { g.moveTo(px, hy - 16); g.lineTo(px - 12, hy); g.lineTo(px + 12, hy); }
          else { g.moveTo(px, hy + 16); g.lineTo(px - 12, hy); g.lineTo(px + 12, hy); }
          g.closePath(); g.fill();
          g.font = '900 13px DM Sans, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillText(up ? 'LOUDER' : 'SOFTER', px + 18, hy + (up ? -6 : 6));
          g.textBaseline = 'alphabetic';
        }
        // Hearts.
        for (let i = 0; i < 3; i++) {
          g.fillStyle = i < S.hearts ? '#F43F5E' : 'rgba(255,255,255,.2)';
          heart(g, 22 + i * 26, h - 92, 9);
        }
        if (boss) {
          g.fillStyle = 'rgba(0,0,0,.4)'; A.roundRect(g, w * 0.55, h - 100, w * 0.4, 14, 7); g.fill();
          g.fillStyle = '#22C55E'; A.roundRect(g, w * 0.55, h - 100, w * 0.4 * S.dragon.hp / 100, 14, 7); g.fill();
        }
      }

      function drawPlane(g, x, y, tilt) {
        g.save(); g.translate(x, y); g.rotate(-tilt);
        g.fillStyle = 'rgba(0,0,0,.25)'; g.beginPath(); g.moveTo(-18, 10); g.lineTo(24, 4); g.lineTo(-14, 16); g.closePath(); g.fill();
        g.fillStyle = '#FFFFFF'; g.beginPath(); g.moveTo(-20, -2); g.lineTo(26, 0); g.lineTo(-20, -14); g.closePath(); g.fill();
        g.fillStyle = '#E2E8F0'; g.beginPath(); g.moveTo(-20, -2); g.lineTo(26, 0); g.lineTo(-14, 10); g.closePath(); g.fill();
        g.fillStyle = '#FF8A4C'; g.beginPath(); g.moveTo(-20, -2); g.lineTo(-6, -1); g.lineTo(-20, 3); g.closePath(); g.fill();
        g.restore();
      }
      function drawDragon(g, x, y, t) {
        const flap = Math.sin(t * 6) * 18;
        const hitT = S.dragon.hit > 0;
        g.save(); g.translate(x, y);
        g.fillStyle = hitT ? '#FFFFFF' : '#16A34A';
        g.beginPath(); g.moveTo(-10, -6); g.lineTo(40, -40 - flap); g.lineTo(30, -6); g.closePath(); g.fill();
        g.beginPath(); g.moveTo(-10, 6); g.lineTo(44, 34 + flap); g.lineTo(30, 6); g.closePath(); g.fill();
        g.fillStyle = hitT ? '#FFFFFF' : '#22C55E';
        g.beginPath(); g.ellipse(10, 0, 42, 22, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(-36, -6, 22, 16, -0.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#FDE047'; g.beginPath(); g.arc(-44, -10, 4, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#14532D'; g.beginPath(); g.moveTo(-30, -20); g.lineTo(-24, -34); g.lineTo(-18, -18); g.fill();
        if (S.stall > 0.4) { g.fillStyle = 'rgba(251,146,60,.7)'; g.beginPath(); g.moveTo(-56, -4); g.lineTo(-96, -16 - Math.random() * 8); g.lineTo(-96, 8 + Math.random() * 8); g.closePath(); g.fill(); }
        g.restore();
      }
      function heart(g, x, y, r) {
        g.beginPath(); g.moveTo(x, y + r * 0.9);
        g.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.7, y - r * 1.4, x, y - r * 0.5);
        g.bezierCurveTo(x + r * 0.7, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r * 0.9); g.fill();
      }

      function finish(win) {
        if (S.over) return;
        S.over = true;
        const v = api.voice.summary() || {};
        const variety = v.variety || 0;
        const dist = Math.round(S.dist);
        const score = boss ? Math.round((100 - S.dragon.hp) * 10 + S.hearts * 100) : Math.round(dist + S.stars * 50 + S.swings * 5);
        const perSec = score / Math.max(10, S.t);
        let stars = boss ? (win ? (S.hearts === 3 ? 3 : S.hearts === 2 ? 2 : 1) : 0) : perSec >= 21 ? 3 : perSec >= 15 ? 2 : perSec >= 9 ? 1 : 0;
        if (S.hearts <= 0 && !boss) stars = Math.min(stars, 1);
        const tg = o.target || {};
        const goalMet = (tg.distance ? dist >= tg.distance : true) && (tg.stars ? S.stars >= tg.stars : true) && S.hearts > 0;
        api.end({
          score, stars, win: !!win, goalMet, distance: dist,
          scoreLabel: boss ? 'DAMAGE' : 'POINTS',
          metrics: boss ? [{ label: 'dragon damage', value: Math.round(100 - S.dragon.hp) + '%' }, { label: 'pitch swings', value: S.swings }, { label: 'hearts left', value: Math.max(0, S.hearts) }]
            : [{ label: 'metres flown', value: dist }, { label: 'stars', value: S.stars }, { label: 'pitch variety', value: variety.toFixed(1) }],
          skills: { variety: A.clamp((variety - 0.8) / 2.4, 0, 1), projection: A.clamp(v.levelAvg || 0, 0, 1) },
          moments: S.moments.slice(0, 4),
        });
      }

      const stage = api.stage({ update, draw });
      stage.onResize = () => { bg = null; };
      return {
        start() { showPassage(); stage.start(); },
        stop() { offFrame(); stage.stop(); },
      };
    },
  };
})();
