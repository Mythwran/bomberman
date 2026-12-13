(() => {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const hudLevel = document.getElementById("hud-level");
  const hudScore = document.getElementById("hud-score");
  const hudLives = document.getElementById("hud-lives");
  const hudBombs = document.getElementById("hud-bombs");
  const hudRange = document.getElementById("hud-range");
  const hudSpeed = document.getElementById("hud-speed");

  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayDesc = document.getElementById("overlay-desc");
  const btnStart = document.getElementById("btn-start");
  const btnPause = document.getElementById("btn-pause");
  const btnRestart = document.getElementById("btn-restart");
  const btnMute = document.getElementById("btn-mute");

  const COLS = 15;
  const ROWS = 13;
  const TILE = 48;

  const TILE_EMPTY = 0;
  const TILE_WALL = 1;
  const TILE_BRICK = 2;

  const POWER_BOMB = "bomb";
  const POWER_RANGE = "range";
  const POWER_SPEED = "speed";

  // Web Audio API retro ses sentezleyici
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume();
    }
  }

  function playTone(freq, duration, type = "square", volume = 0.08, slideTo = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  const sfx = {
    placeBomb: () => playTone(220, 0.08, "triangle", 0.1, 140),
    explode: () => playTone(110, 0.32, "sawtooth", 0.14, 35),
    powerup: () => {
      playTone(520, 0.08, "square", 0.08, 780);
      setTimeout(() => playTone(780, 0.12, "square", 0.08, 1040), 70);
    },
    hurt: () => playTone(200, 0.35, "sawtooth", 0.12, 70),
    levelClear: () => {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => playTone(f, 0.12, "square", 0.08), i * 90);
      });
    },
  };

  // Oyun durumu
  let state = "menu"; // menu | playing | paused | gameover | victory
  let level = 1;
  let score = 0;
  let lives = 3;

  let grid = [];
  let exitCell = { c: 0, r: 0, revealed: false };
  let powerups = []; // { c, r, type }
  let bombs = []; // { c, r, timer, range, passableByPlayer }
  let explosions = []; // { cells: [{c,r}], timer, maxTimer }
  let enemies = []; // { x, y, dir, speed, color, alive }

  const player = {
    x: TILE * 1.5,
    y: TILE * 1.5,
    radius: 17,
    speed: 145,
    maxBombs: 1,
    range: 2,
    speedLevel: 1,
    invulnTimer: 0,
    facing: "down",
  };

  const keys = new Set();
  let touchDir = null;

  function updateHud() {
    hudLevel.textContent = level;
    hudScore.textContent = score;
    hudLives.textContent = lives;
    hudBombs.textContent = player.maxBombs;
    hudRange.textContent = player.range;
    hudSpeed.textContent = player.speedLevel;
  }

  function showOverlay(title, desc, btnText) {
    overlayTitle.textContent = title;
    overlayDesc.textContent = desc;
    btnStart.textContent = btnText;
    overlay.classList.remove("hidden");
  }

  function hideOverlay() {
    overlay.classList.add("hidden");
  }

  function resetPlayerPosition() {
    player.x = TILE * 1.5;
    player.y = TILE * 1.5;
    player.invulnTimer = 2.0;
  }

  function buildLevel(lvl) {
    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(TILE_EMPTY));
    powerups = [];
    bombs = [];
    explosions = [];
    enemies = [];

    const brickCandidates = [];

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
          grid[r][c] = TILE_WALL;
        } else if (r % 2 === 0 && c % 2 === 0) {
          grid[r][c] = TILE_WALL;
        } else {
          // Oyuncunun başlangıç köşesini (1,1), (1,2), (2,1) boş bırak
          const isSpawnSafe = (r === 1 && c === 1) || (r === 1 && c === 2) || (r === 2 && c === 1);
          if (!isSpawnSafe && Math.random() < 0.62) {
            grid[r][c] = TILE_BRICK;
            brickCandidates.push({ c, r });
          }
        }
      }
    }

    // Gizli çıkış kapısı
    if (brickCandidates.length > 0) {
      const idx = Math.floor(Math.random() * brickCandidates.length);
      const chosen = brickCandidates.splice(idx, 1)[0];
      exitCell = { c: chosen.c, r: chosen.r, revealed: false };
    } else {
      exitCell = { c: COLS - 2, r: ROWS - 2, revealed: true };
    }

    // Düşmanları boş karelere yerleştir
    const emptyCells = [];
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (grid[r][c] === TILE_EMPTY && (r > 3 || c > 3)) {
          emptyCells.push({ c, r });
        }
      }
    }

    const enemyCount = Math.min(3 + lvl, emptyCells.length);
    const enemyColors = ["#f43f5e", "#a855f7", "#06b6d4", "#ec4899"];
    for (let i = 0; i < enemyCount; i++) {
      const pick = Math.floor(Math.random() * emptyCells.length);
      const cell = emptyCells.splice(pick, 1)[0];
      const dirs = [
        { dx: 1, dy: 0 },
        { dx: -1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: 0, dy: -1 },
      ];
      enemies.push({
        x: (cell.c + 0.5) * TILE,
        y: (cell.r + 0.5) * TILE,
        dir: dirs[Math.floor(Math.random() * dirs.length)],
        speed: 75 + Math.min(lvl * 10, 70),
        color: enemyColors[i % enemyColors.length],
        radius: 16,
        alive: true,
      });
    }

    resetPlayerPosition();
    updateHud();
  }

  function startNewGame() {
    ensureAudio();
    level = 1;
    score = 0;
    lives = 3;
    player.maxBombs = 1;
    player.range = 2;
    player.speedLevel = 1;
    player.speed = 145;
    buildLevel(level);
    state = "playing";
    hideOverlay();
  }

  function isCellBlocked(c, r, ignoreBomb = null) {
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
    if (grid[r][c] !== TILE_EMPTY) return true;
    for (const b of bombs) {
      if (b !== ignoreBomb && b.c === c && b.r === r) {
        return true;
      }
    }
    return false;
  }

  function canOccupy(x, y, radius, isPlayer = false) {
    const left = Math.floor((x - radius) / TILE);
    const right = Math.floor((x + radius) / TILE);
    const top = Math.floor((y - radius) / TILE);
    const bottom = Math.floor((y + radius) / TILE);

    for (let r = top; r <= bottom; r++) {
      for (let c = left; c <= right; c++) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;
        if (grid[r][c] !== TILE_EMPTY) return false;
        for (const b of bombs) {
          if (b.c === c && b.r === r) {
            if (isPlayer && b.passableByPlayer) continue;
            return false;
          }
        }
      }
    }
    return true;
  }

  function movePlayer(dt) {
    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowUp") || keys.has("KeyW") || touchDir === "up") dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS") || touchDir === "down") dy += 1;
    if (keys.has("ArrowLeft") || keys.has("KeyA") || touchDir === "left") dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD") || touchDir === "right") dx += 1;

    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }

    if (dx < 0) player.facing = "left";
    else if (dx > 0) player.facing = "right";
    else if (dy < 0) player.facing = "up";
    else if (dy > 0) player.facing = "down";

    const step = player.speed * dt;

    // X ekseni + köşe kaydırma
    if (dx !== 0) {
      const nx = player.x + dx * step;
      if (canOccupy(nx, player.y, player.radius, true)) {
        player.x = nx;
      } else {
        // Koridor merkezine yumuşak hizalama
        const centerY = (Math.floor(player.y / TILE) + 0.5) * TILE;
        const diffY = centerY - player.y;
        if (Math.abs(diffY) > 2 && Math.abs(diffY) < 20) {
          const slide = Math.sign(diffY) * Math.min(step, Math.abs(diffY));
          if (canOccupy(player.x, player.y + slide, player.radius, true)) {
            player.y += slide;
          }
        }
      }
    }

    // Y ekseni + köşe kaydırma
    if (dy !== 0) {
      const ny = player.y + dy * step;
      if (canOccupy(player.x, ny, player.radius, true)) {
        player.y = ny;
      } else {
        const centerX = (Math.floor(player.x / TILE) + 0.5) * TILE;
        const diffX = centerX - player.x;
        if (Math.abs(diffX) > 2 && Math.abs(diffX) < 20) {
          const slide = Math.sign(diffX) * Math.min(step, Math.abs(diffX));
          if (canOccupy(player.x + slide, player.y, player.radius, true)) {
            player.x += slide;
          }
        }
      }
    }

    // Oyuncu kendi bombasının karesinden tamamen çıktığında artık geçemesin
    const pLeft = Math.floor((player.x - player.radius) / TILE);
    const pRight = Math.floor((player.x + player.radius) / TILE);
    const pTop = Math.floor((player.y - player.radius) / TILE);
    const pBottom = Math.floor((player.y + player.radius) / TILE);
    for (const b of bombs) {
      if (b.passableByPlayer) {
        const overlaps = b.c >= pLeft && b.c <= pRight && b.r >= pTop && b.r <= pBottom;
        if (!overlaps) {
          b.passableByPlayer = false;
        }
      }
    }

    const pc = Math.floor(player.x / TILE);
    const pr = Math.floor(player.y / TILE);

    // Power-up toplama
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      if (p.c === pc && p.r === pr) {
        if (p.type === POWER_BOMB) player.maxBombs++;
        else if (p.type === POWER_RANGE) player.range++;
        else if (p.type === POWER_SPEED) {
          player.speedLevel++;
          player.speed = Math.min(250, player.speed + 20);
        }
        score += 50;
        sfx.powerup();
        powerups.splice(i, 1);
        updateHud();
      }
    }

    // Çıkış kapısı kontrolü
    if (exitCell.revealed && enemies.length === 0 && pc === exitCell.c && pr === exitCell.r) {
      sfx.levelClear();
      level++;
      score += 200;
      buildLevel(level);
    }
  }

  function placeBomb() {
    if (state !== "playing") return;
    if (bombs.length >= player.maxBombs) return;

    const c = Math.floor(player.x / TILE);
    const r = Math.floor(player.y / TILE);
    if (bombs.some((b) => b.c === c && b.r === r)) return;

    bombs.push({
      c,
      r,
      timer: 2.6,
      range: player.range,
      passableByPlayer: true,
    });
    sfx.placeBomb();
  }

  function detonateBomb(bomb) {
    const idx = bombs.indexOf(bomb);
    if (idx !== -1) bombs.splice(idx, 1);

    sfx.explode();
    const affected = [{ c: bomb.c, r: bomb.r }];

    const dirs = [
      { dc: 1, dr: 0 },
      { dc: -1, dr: 0 },
      { dc: 0, dr: 1 },
      { dc: 0, dr: -1 },
    ];

    for (const d of dirs) {
      for (let step = 1; step <= bomb.range; step++) {
        const nc = bomb.c + d.dc * step;
        const nr = bomb.r + d.dr * step;
        if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) break;
        if (grid[nr][nc] === TILE_WALL) break;

        affected.push({ c: nc, r: nr });

        if (grid[nr][nc] === TILE_BRICK) {
          grid[nr][nc] = TILE_EMPTY;
          score += 10;
          if (nc === exitCell.c && nr === exitCell.r) {
            exitCell.revealed = true;
          } else if (Math.random() < 0.28) {
            const types = [POWER_BOMB, POWER_RANGE, POWER_SPEED];
            powerups.push({
              c: nc,
              r: nr,
              type: types[Math.floor(Math.random() * types.length)],
            });
          }
          break;
        }

        // Zincirleme bomba tetikleme
        const chain = bombs.find((b) => b.c === nc && b.r === nr);
        if (chain) {
          chain.timer = 0;
        }
      }
    }

    explosions.push({ cells: affected, timer: 0.45, maxTimer: 0.45 });
    updateHud();
  }

  function damagePlayer() {
    if (player.invulnTimer > 0) return;
    lives--;
    sfx.hurt();
    updateHud();
    if (lives <= 0) {
      state = "gameover";
      showOverlay("OYUN BİTTİ", `Skorun: ${score} • Ulaşılan Seviye: ${level}`, "TEKRAR OYNA");
    } else {
      resetPlayerPosition();
    }
  }

  function updateEnemies(dt) {
    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];

    for (const e of enemies) {
      const nx = e.x + e.dir.dx * e.speed * dt;
      const ny = e.y + e.dir.dy * e.speed * dt;

      if (canOccupy(nx, ny, e.radius, false)) {
        e.x = nx;
        e.y = ny;
        // Kavşaklarda rastgele yön değiştirme şansı
        const cx = (Math.floor(e.x / TILE) + 0.5) * TILE;
        const cy = (Math.floor(e.y / TILE) + 0.5) * TILE;
        if (Math.hypot(e.x - cx, e.y - cy) < 2 && Math.random() < 0.03) {
          const valid = dirs.filter((d) =>
            canOccupy(e.x + d.dx * 10, e.y + d.dy * 10, e.radius, false)
          );
          if (valid.length > 0) {
            e.dir = valid[Math.floor(Math.random() * valid.length)];
          }
        }
      } else {
        const valid = dirs.filter((d) =>
          canOccupy(e.x + d.dx * 10, e.y + d.dy * 10, e.radius, false)
        );
        if (valid.length > 0) {
          e.dir = valid[Math.floor(Math.random() * valid.length)];
        } else {
          e.dir = { dx: -e.dir.dx, dy: -e.dir.dy };
        }
      }

      // Oyuncu ile çarpışma
      if (Math.hypot(e.x - player.x, e.y - player.y) < e.radius + player.radius - 4) {
        damagePlayer();
      }
    }
  }

  function update(dt) {
    if (state !== "playing") return;

    if (player.invulnTimer > 0) {
      player.invulnTimer = Math.max(0, player.invulnTimer - dt);
    }

    movePlayer(dt);

    // Bombaları güncelle
    for (let i = bombs.length - 1; i >= 0; i--) {
      bombs[i].timer -= dt;
      if (bombs[i].timer <= 0) {
        detonateBomb(bombs[i]);
      }
    }

    // Patlamaları güncelle ve hasar kontrolü yap
    for (let i = explosions.length - 1; i >= 0; i--) {
      const exp = explosions[i];
      exp.timer -= dt;

      const pc = Math.floor(player.x / TILE);
      const pr = Math.floor(player.y / TILE);
      if (exp.cells.some((cell) => cell.c === pc && cell.r === pr)) {
        damagePlayer();
      }

      for (let j = enemies.length - 1; j >= 0; j--) {
        const e = enemies[j];
        const ec = Math.floor(e.x / TILE);
        const er = Math.floor(e.y / TILE);
        if (exp.cells.some((cell) => cell.c === ec && cell.r === er)) {
          enemies.splice(j, 1);
          score += 100;
          updateHud();
        }
      }

      if (exp.timer <= 0) {
        explosions.splice(i, 1);
      }
    }

    updateEnemies(dt);
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Zemin
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;

        ctx.fillStyle = (r + c) % 2 === 0 ? "#182232" : "#151e2c";
        ctx.fillRect(x, y, TILE, TILE);

        if (grid[r][c] === TILE_WALL) {
          ctx.fillStyle = "#334155";
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.fillStyle = "#475569";
          ctx.fillRect(x + 4, y + 4, TILE - 8, 6);
        } else if (grid[r][c] === TILE_BRICK) {
          ctx.fillStyle = "#9a3412";
          ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
          ctx.strokeStyle = "#431407";
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 3, y + 3, TILE - 6, TILE - 6);
          ctx.beginPath();
          ctx.moveTo(x + 2, y + TILE / 2);
          ctx.lineTo(x + TILE - 2, y + TILE / 2);
          ctx.stroke();
        }
      }
    }

    // Çıkış kapısı
    if (exitCell.revealed) {
      const ex = exitCell.c * TILE;
      const ey = exitCell.r * TILE;
      ctx.fillStyle = enemies.length === 0 ? "#10b981" : "#475569";
      ctx.fillRect(ex + 8, ey + 8, TILE - 16, TILE - 16);
      ctx.strokeStyle = "#ecfdf5";
      ctx.lineWidth = 2;
      ctx.strokeRect(ex + 8, ey + 8, TILE - 16, TILE - 16);
    }

    // Power-ups
    for (const p of powerups) {
      const px = p.c * TILE + TILE / 2;
      const py = p.r * TILE + TILE / 2;
      ctx.fillStyle =
        p.type === POWER_BOMB ? "#38bdf8" : p.type === POWER_RANGE ? "#f97316" : "#22c55e";
      ctx.beginPath();
      ctx.roundRect(px - 14, py - 14, 28, 28, 6);
      ctx.fill();

      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 14px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const label = p.type === POWER_BOMB ? "+B" : p.type === POWER_RANGE ? "+M" : "+H";
      ctx.fillText(label, px, py + 1);
    }

    // Bombalar
    const now = performance.now() / 1000;
    for (const b of bombs) {
      const bx = (b.c + 0.5) * TILE;
      const by = (b.r + 0.5) * TILE;
      const pulse = 1 + Math.sin(now * 12) * 0.08;
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(bx, by, 16 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Fitil kıvılcımı
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(bx + 8, by - 12, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Patlamalar
    for (const exp of explosions) {
      const alpha = Math.max(0, exp.timer / exp.maxTimer);
      for (const cell of exp.cells) {
        const x = cell.c * TILE;
        const y = cell.r * TILE;
        ctx.fillStyle = `rgba(249, 115, 22, ${alpha * 0.85})`;
        ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
        ctx.fillStyle = `rgba(254, 240, 138, ${alpha})`;
        ctx.fillRect(x + 10, y + 10, TILE - 20, TILE - 20);
      }
    }

    // Düşmanlar
    for (const e of enemies) {
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.fill();

      // Gözler
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(e.x - 5, e.y - 3, 4, 0, Math.PI * 2);
      ctx.arc(e.x + 5, e.y - 3, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(e.x - 5, e.y - 3, 2, 0, Math.PI * 2);
      ctx.arc(e.x + 5, e.y - 3, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Oyuncu
    if (player.invulnTimer === 0 || Math.floor(player.invulnTimer * 12) % 2 === 0) {
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#854d0e";
      ctx.lineWidth = 2;
      ctx.stroke();

      // Yüz / yön göstergesi
      ctx.fillStyle = "#0f172a";
      const eyeOffsetX = player.facing === "left" ? -4 : player.facing === "right" ? 4 : 0;
      const eyeOffsetY = player.facing === "up" ? -4 : player.facing === "down" ? 2 : 0;
      ctx.beginPath();
      ctx.arc(player.x - 5 + eyeOffsetX, player.y - 2 + eyeOffsetY, 2.5, 0, Math.PI * 2);
      ctx.arc(player.x + 5 + eyeOffsetX, player.y - 2 + eyeOffsetY, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      if (btnPause) btnPause.textContent = "▶️";
      showOverlay("DURAKLATILDI", "Oyuna devam etmek için P tuşuna bas veya butona dokun.", "DEVAM ET");
    } else if (state === "paused") {
      state = "playing";
      if (btnPause) btnPause.textContent = "⏸️";
      hideOverlay();
    }
  }

  // Olay dinleyicileri
  window.addEventListener("keydown", (e) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
      e.preventDefault();
    }
    keys.add(e.code);

    if (e.code === "Space") {
      placeBomb();
    } else if (e.code === "KeyP") {
      togglePause();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  window.addEventListener("blur", () => {
    keys.clear();
    touchDir = null;
  });

  btnStart.addEventListener("click", () => {
    if (mobileControls) mobileControls.requestMobileFullscreen();
    if (state === "paused") {
      togglePause();
    } else {
      if (btnPause) btnPause.textContent = "⏸️";
      startNewGame();
    }
  });

  if (btnPause) {
    btnPause.addEventListener("click", () => {
      ensureAudio();
      togglePause();
    });
  }

  btnRestart.addEventListener("click", () => {
    if (btnPause) btnPause.textContent = "⏸️";
    startNewGame();
  });

  btnMute.addEventListener("click", () => {
    ensureAudio();
    muted = !muted;
    btnMute.textContent = muted ? "🔇" : "🔊";
  });

  let mobileControls = null;
  if (typeof window.initMobileControls === "function") {
    mobileControls = window.initMobileControls({
      joystickEl: document.getElementById("touch-joystick"),
      bombEl: document.getElementById("touch-bomb"),
      fullscreenBtn: document.getElementById("btn-fullscreen"),
      onDirChange: (dir) => {
        touchDir = dir;
      },
      onBomb: () => {
        if (state === "playing") {
          placeBomb();
        } else if (state === "paused") {
          togglePause();
        } else {
          if (mobileControls) mobileControls.requestMobileFullscreen();
          if (btnPause) btnPause.textContent = "⏸️";
          startNewGame();
        }
      },
      onAudioUnlock: ensureAudio,
      onPortraitLock: () => {
        if (state === "playing") togglePause();
      },
    });
  }

  buildLevel(1);
  requestAnimationFrame(loop);
})();
