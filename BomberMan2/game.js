(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  // HUD elements
  const hudLevel = document.getElementById('hud-level');
  const hudScore = document.getElementById('hud-score');
  const hudLives = document.getElementById('hud-lives');
  const hudTime = document.getElementById('hud-time');
  const statBombs = document.getElementById('stat-bombs');
  const statRange = document.getElementById('stat-range');
  const statSpeed = document.getElementById('stat-speed');
  const statEnemies = document.getElementById('stat-enemies');
  const btnMute = document.getElementById('btn-mute');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');

  // Overlay elements
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayScoreBox = document.getElementById('overlay-score-box');
  const overlayFinalScore = document.getElementById('overlay-final-score');
  const overlayBtn = document.getElementById('overlay-btn');

  // Grid constants
  const COLS = 15;
  const ROWS = 13;
  const TILE = 48; // 15*48 = 720, 13*48 = 624

  const TILE_EMPTY = 0;
  const TILE_WALL = 1;
  const TILE_BRICK = 2;

  const POWERUP_TYPES = ['bomb', 'range', 'speed', 'life'];

  // Simple Web Audio synth for retro SFX
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    ensureCtx() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    playTone(freq, duration, type = 'square', gainVal = 0.08, slideTo = null) {
      if (this.muted) return;
      this.ensureCtx();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
      }

      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    bombPlace() {
      this.playTone(220, 0.09, 'triangle', 0.12, 110);
    }

    explode() {
      if (this.muted) return;
      this.ensureCtx();
      if (!this.ctx) return;

      const now = this.ctx.currentTime;
      const bufferSize = this.ctx.sampleRate * 0.28;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);
      filter.frequency.exponentialRampToValueAtTime(90, now + 0.28);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    }

    powerup() {
      this.playTone(520, 0.08, 'sine', 0.1, 780);
      setTimeout(() => this.playTone(780, 0.12, 'sine', 0.1, 1040), 70);
    }

    enemyDie() {
      this.playTone(420, 0.16, 'sawtooth', 0.09, 140);
    }

    playerHit() {
      this.playTone(260, 0.28, 'sawtooth', 0.12, 70);
    }

    levelClear() {
      const notes = [523, 659, 784, 1046];
      notes.forEach((n, idx) => {
        setTimeout(() => this.playTone(n, 0.14, 'triangle', 0.11), idx * 90);
      });
    }
  }

  const sfx = new SoundFX();

  // Game state
  const state = {
    mode: 'menu', // menu | playing | paused | levelclear | gameover | victory
    level: 1,
    maxLevels: 5,
    score: 0,
    timeLeft: 180,
    grid: [],
    bombs: [],
    explosions: [],
    enemies: [],
    powerups: [],
    particles: [],
    exitDoor: null, // { col, row, revealed }
    shakeTime: 0,
    player: null,
    keys: new Set(),
    touchDir: null,
    lastTime: 0,
  };

  function createPlayer(carryStats = false) {
    const prev = state.player;
    return {
      x: 1.5 * TILE,
      y: 1.5 * TILE,
      radius: TILE * 0.34,
      speedLevel: carryStats && prev ? prev.speedLevel : 1,
      maxBombs: carryStats && prev ? prev.maxBombs : 1,
      bombRange: carryStats && prev ? prev.bombRange : 2,
      lives: carryStats && prev ? prev.lives : 3,
      invulnTimer: 1.5,
      dir: 'down',
      walkPhase: 0,
    };
  }

  function getPlayerSpeed() {
    return 145 + (state.player.speedLevel - 1) * 24;
  }

  function buildLevel(levelNum) {
    state.level = levelNum;
    state.timeLeft = Math.max(120, 195 - (levelNum - 1) * 15);
    state.bombs = [];
    state.explosions = [];
    state.enemies = [];
    state.powerups = [];
    state.particles = [];
    state.exitDoor = null;
    state.shakeTime = 0;

    // 1. Base grid
    const grid = [];
    const brickCandidates = [];

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1) {
          row.push(TILE_WALL);
        } else if (r % 2 === 0 && c % 2 === 0) {
          row.push(TILE_WALL);
        } else {
          row.push(TILE_EMPTY);
          // Keep top-left safe zone for player
          const inSafeZone = (r <= 2 && c <= 2);
          if (!inSafeZone) {
            brickCandidates.push({ c, r });
          }
        }
      }
      grid.push(row);
    }

    // 2. Place destructible bricks
    shuffle(brickCandidates);
    const brickDensity = Math.min(0.62, 0.44 + (levelNum - 1) * 0.04);
    const brickCount = Math.floor(brickCandidates.length * brickDensity);
    const placedBricks = [];

    for (let i = 0; i < brickCount; i++) {
      const { c, r } = brickCandidates[i];
      grid[r][c] = TILE_BRICK;
      placedBricks.push({ c, r });
    }

    state.grid = grid;

    // 3. Hide exit door under one brick
    if (placedBricks.length > 0) {
      const doorBrick = placedBricks[Math.floor(Math.random() * placedBricks.length)];
      state.exitDoor = { col: doorBrick.c, row: doorBrick.r, revealed: false };
    }

    // 4. Reset player position (carry upgrades if level > 1)
    state.player = createPlayer(levelNum > 1);

    // 5. Spawn enemies on remaining empty tiles far from player
    const emptyTiles = brickCandidates.slice(brickCount).filter(({ c, r }) => c + r >= 6);
    shuffle(emptyTiles);

    const enemyCount = Math.min(emptyTiles.length, 3 + levelNum * 2);
    for (let i = 0; i < enemyCount; i++) {
      const { c, r } = emptyTiles[i];
      let type = 'balloon';
      if (levelNum >= 2 && i % 3 === 1) type = 'chaser';
      if (levelNum >= 3 && i % 4 === 2) type = 'fast';

      state.enemies.push(createEnemy(c, r, type));
    }

    updateHUD();
  }

  function createEnemy(col, row, type) {
    const configs = {
      balloon: { speed: 78, color: '#ff6b81', eye: '#fff', score: 100, smart: 0.15 },
      chaser:  { speed: 94, color: '#70a1ff', eye: '#fff', score: 200, smart: 0.65 },
      fast:    { speed: 122, color: '#ffa502', eye: '#111', score: 300, smart: 0.40 },
    };
    const cfg = configs[type];
    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];
    const d = dirs[Math.floor(Math.random() * dirs.length)];
    return {
      x: (col + 0.5) * TILE,
      y: (row + 0.5) * TILE,
      radius: TILE * 0.34,
      type,
      speed: cfg.speed + (state.level - 1) * 5,
      color: cfg.color,
      eye: cfg.eye,
      score: cfg.score,
      smart: cfg.smart,
      dx: d.dx,
      dy: d.dy,
      decisionTimer: 0,
      wobble: Math.random() * Math.PI * 2,
    };
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
  }

  function tileAt(col, row) {
    if (row < 0 || row >= ROWS || col < 0 || col >= COLS) return TILE_WALL;
    return state.grid[row][col];
  }

  function bombAt(col, row) {
    return state.bombs.find(b => b.col === col && b.row === row);
  }

  function isTileBlockedFor(col, row, entity, ignoreBombs = false) {
    const t = tileAt(col, row);
    if (t === TILE_WALL || t === TILE_BRICK) return true;
    if (!ignoreBombs) {
      const b = bombAt(col, row);
      if (b) {
        // Player can walk out of a bomb they just placed until they leave its tile
        if (entity === state.player && b.passableByPlayer) return false;
        return true;
      }
    }
    return false;
  }

  function collidesWithGrid(x, y, radius, entity) {
    const minC = Math.floor((x - radius) / TILE);
    const maxC = Math.floor((x + radius) / TILE);
    const minR = Math.floor((y - radius) / TILE);
    const maxR = Math.floor((y + radius) / TILE);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (isTileBlockedFor(c, r, entity)) {
          return true;
        }
      }
    }
    return false;
  }

  function placeBomb() {
    if (state.mode !== 'playing') return;
    if (state.bombs.length >= state.player.maxBombs) return;

    const col = Math.floor(state.player.x / TILE);
    const row = Math.floor(state.player.y / TILE);
    if (bombAt(col, row)) return;

    state.bombs.push({
      col,
      row,
      timer: 2.3,
      range: state.player.bombRange,
      passableByPlayer: true,
      pulse: 0,
    });
    sfx.bombPlace();
  }

  function detonateBomb(bomb) {
    const idx = state.bombs.indexOf(bomb);
    if (idx === -1) return;
    state.bombs.splice(idx, 1);

    sfx.explode();
    state.shakeTime = 0.18;

    const cells = [{ col: bomb.col, row: bomb.row, kind: 'center' }];
    const dirs = [
      { dc: 1, dr: 0, kind: 'h' },
      { dc: -1, dr: 0, kind: 'h' },
      { dc: 0, dr: 1, kind: 'v' },
      { dc: 0, dr: -1, kind: 'v' },
    ];

    for (const d of dirs) {
      for (let step = 1; step <= bomb.range; step++) {
        const c = bomb.col + d.dc * step;
        const r = bomb.row + d.dr * step;
        const t = tileAt(c, r);

        if (t === TILE_WALL) break;

        cells.push({ col: c, row: r, kind: d.kind });

        // Chain reaction with another bomb
        const otherBomb = bombAt(c, r);
        if (otherBomb) {
          otherBomb.timer = Math.min(otherBomb.timer, 0.06);
        }

        if (t === TILE_BRICK) {
          destroyBrick(c, r);
          break;
        }
      }
    }

    state.explosions.push({
      cells,
      timer: 0.42,
      maxTimer: 0.42,
    });

    // Spawn explosion particles
    for (const cell of cells) {
      spawnParticles((cell.col + 0.5) * TILE, (cell.row + 0.5) * TILE, '#ff9f43', 6);
    }
  }

  function destroyBrick(col, row) {
    state.grid[row][col] = TILE_EMPTY;
    state.score += 15;
    spawnParticles((col + 0.5) * TILE, (row + 0.5) * TILE, '#c46d45', 12);

    // Reveal exit door if it was here
    if (state.exitDoor && state.exitDoor.col === col && state.exitDoor.row === row) {
      state.exitDoor.revealed = true;
      return;
    }

    // Chance to drop power-up
    if (Math.random() < 0.28) {
      const roll = Math.random();
      let type = 'bomb';
      if (roll < 0.35) type = 'bomb';
      else if (roll < 0.70) type = 'range';
      else if (roll < 0.92) type = 'speed';
      else type = 'life';

      state.powerups.push({
        col,
        row,
        type,
        bob: Math.random() * Math.PI * 2,
      });
    }
  }

  function spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 140;
      state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
        size: 3 + Math.random() * 4,
        color,
      });
    }
  }

  function updatePlayer(dt) {
    const p = state.player;
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt);

    let mx = 0;
    let my = 0;
    if (state.keys.has('ArrowLeft') || state.keys.has('KeyA') || state.touchDir === 'left') mx -= 1;
    if (state.keys.has('ArrowRight') || state.keys.has('KeyD') || state.touchDir === 'right') mx += 1;
    if (state.keys.has('ArrowUp') || state.keys.has('KeyW') || state.touchDir === 'up') my -= 1;
    if (state.keys.has('ArrowDown') || state.keys.has('KeyS') || state.touchDir === 'down') my += 1;

    if (mx !== 0 && my !== 0) {
      const inv = 1 / Math.SQRT2;
      mx *= inv;
      my *= inv;
    }

    if (mx !== 0 || my !== 0) {
      if (Math.abs(mx) >= Math.abs(my)) p.dir = mx > 0 ? 'right' : 'left';
      else p.dir = my > 0 ? 'down' : 'up';
      p.walkPhase += dt * 12;
    }

    const speed = getPlayerSpeed();
    const stepX = mx * speed * dt;
    const stepY = my * speed * dt;

    // Move X with corner assist
    if (stepX !== 0) {
      if (!collidesWithGrid(p.x + stepX, p.y, p.radius, p)) {
        p.x += stepX;
      } else {
        const centerY = (Math.floor(p.y / TILE) + 0.5) * TILE;
        const diff = centerY - p.y;
        if (Math.abs(diff) > 1 && Math.abs(diff) < TILE * 0.45) {
          const nudge = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt * 0.9);
          if (!collidesWithGrid(p.x, p.y + nudge, p.radius, p)) {
            p.y += nudge;
          }
        }
      }
    }

    // Move Y with corner assist
    if (stepY !== 0) {
      if (!collidesWithGrid(p.x, p.y + stepY, p.radius, p)) {
        p.y += stepY;
      } else {
        const centerX = (Math.floor(p.x / TILE) + 0.5) * TILE;
        const diff = centerX - p.x;
        if (Math.abs(diff) > 1 && Math.abs(diff) < TILE * 0.45) {
          const nudge = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt * 0.9);
          if (!collidesWithGrid(p.x + nudge, p.y, p.radius, p)) {
            p.x += nudge;
          }
        }
      }
    }

    // Update bomb passability once player's bounding box completely leaves the bomb tile
    const pMinC = Math.floor((p.x - p.radius) / TILE);
    const pMaxC = Math.floor((p.x + p.radius) / TILE);
    const pMinR = Math.floor((p.y - p.radius) / TILE);
    const pMaxR = Math.floor((p.y + p.radius) / TILE);
    for (const b of state.bombs) {
      if (b.passableByPlayer) {
        if (b.col < pMinC || b.col > pMaxC || b.row < pMinR || b.row > pMaxR) {
          b.passableByPlayer = false;
        }
      }
    }

    // Collect powerups
    const pCol = Math.floor(p.x / TILE);
    const pRow = Math.floor(p.y / TILE);
    for (let i = state.powerups.length - 1; i >= 0; i--) {
      const pu = state.powerups[i];
      if (pu.col === pCol && pu.row === pRow) {
        applyPowerup(pu.type);
        state.powerups.splice(i, 1);
      }
    }

    // Check exit door
    if (
      state.exitDoor &&
      state.exitDoor.revealed &&
      state.enemies.length === 0 &&
      state.exitDoor.col === pCol &&
      state.exitDoor.row === pRow
    ) {
      sfx.levelClear();
      state.score += Math.floor(state.timeLeft) * 5 + 250;
      if (state.level >= state.maxLevels) {
        setMode('victory');
      } else {
        setMode('levelclear');
      }
    }
  }

  function applyPowerup(type) {
    sfx.powerup();
    state.score += 100;
    if (type === 'bomb') state.player.maxBombs = Math.min(6, state.player.maxBombs + 1);
    if (type === 'range') state.player.bombRange = Math.min(7, state.player.bombRange + 1);
    if (type === 'speed') state.player.speedLevel = Math.min(5, state.player.speedLevel + 1);
    if (type === 'life') state.player.lives = Math.min(5, state.player.lives + 1);
    updateHUD();
  }

  function hurtPlayer() {
    const p = state.player;
    if (p.invulnTimer > 0) return;

    sfx.playerHit();
    p.lives -= 1;
    state.shakeTime = 0.25;
    spawnParticles(p.x, p.y, '#ff4757', 16);

    if (p.lives <= 0) {
      updateHUD();
      setMode('gameover');
    } else {
      p.x = 1.5 * TILE;
      p.y = 1.5 * TILE;
      p.invulnTimer = 2.2;
      updateHUD();
    }
  }

  function updateBombs(dt) {
    for (let i = state.bombs.length - 1; i >= 0; i--) {
      const b = state.bombs[i];
      b.timer -= dt;
      b.pulse += dt * 8;
      if (b.timer <= 0) {
        detonateBomb(b);
      }
    }
  }

  function updateExplosions(dt) {
    for (let i = state.explosions.length - 1; i >= 0; i--) {
      const exp = state.explosions[i];
      exp.timer -= dt;

      // Damage player
      const pCol = Math.floor(state.player.x / TILE);
      const pRow = Math.floor(state.player.y / TILE);
      for (const cell of exp.cells) {
        if (cell.col === pCol && cell.row === pRow) {
          hurtPlayer();
        }
      }

      // Damage enemies
      for (let eIdx = state.enemies.length - 1; eIdx >= 0; eIdx--) {
        const e = state.enemies[eIdx];
        const eCol = Math.floor(e.x / TILE);
        const eRow = Math.floor(e.y / TILE);
        if (exp.cells.some(c => c.col === eCol && c.row === eRow)) {
          sfx.enemyDie();
          state.score += e.score;
          spawnParticles(e.x, e.y, e.color, 14);
          state.enemies.splice(eIdx, 1);
        }
      }

      if (exp.timer <= 0) {
        state.explosions.splice(i, 1);
      }
    }
  }

  function updateEnemies(dt) {
    const dirs = [
      { dx: 1, dy: 0 },
      { dx: -1, dy: 0 },
      { dx: 0, dy: 1 },
      { dx: 0, dy: -1 },
    ];

    for (const e of state.enemies) {
      e.wobble += dt * 6;
      e.decisionTimer -= dt;

      const stepX = e.dx * e.speed * dt;
      const stepY = e.dy * e.speed * dt;

      const blocked = collidesWithGrid(e.x + stepX, e.y + stepY, e.radius, e);
      const col = Math.floor(e.x / TILE);
      const row = Math.floor(e.y / TILE);
      const nearCenter =
        Math.abs(e.x - (col + 0.5) * TILE) < 4 &&
        Math.abs(e.y - (row + 0.5) * TILE) < 4;

      if (blocked || (nearCenter && e.decisionTimer <= 0)) {
        const valid = dirs.filter(d => !isTileBlockedFor(col + d.dx, row + d.dy, e));
        if (valid.length > 0) {
          let chosen = valid[Math.floor(Math.random() * valid.length)];

          if (Math.random() < e.smart) {
            // Bias toward player
            valid.sort((a, b) => {
              const distA = Math.hypot((col + a.dx + 0.5) * TILE - state.player.x, (row + a.dy + 0.5) * TILE - state.player.y);
              const distB = Math.hypot((col + b.dx + 0.5) * TILE - state.player.x, (row + b.dy + 0.5) * TILE - state.player.y);
              return distA - distB;
            });
            chosen = valid[0];
          }

          e.dx = chosen.dx;
          e.dy = chosen.dy;
          e.decisionTimer = 0.45 + Math.random() * 0.7;
        } else {
          e.dx = 0;
          e.dy = 0;
        }
      } else {
        e.x += stepX;
        e.y += stepY;
      }

      // Collision with player
      const dist = Math.hypot(e.x - state.player.x, e.y - state.player.y);
      if (dist < e.radius + state.player.radius - 4) {
        hurtPlayer();
      }
    }
  }

  function updateParticles(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
  }

  function update(dt) {
    if (state.mode !== 'playing') return;

    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      setMode('gameover');
      return;
    }

    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - dt);

    for (const pu of state.powerups) pu.bob += dt * 4;

    updatePlayer(dt);
    updateBombs(dt);
    updateExplosions(dt);
    updateEnemies(dt);
    updateParticles(dt);
    updateHUD();
  }

  function updateHUD() {
    hudLevel.textContent = state.level;
    hudScore.textContent = state.score;
    hudLives.textContent = state.player ? '♥'.repeat(Math.max(0, state.player.lives)) : '';
    hudTime.textContent = Math.ceil(state.timeLeft);
    if (state.player) {
      statBombs.textContent = state.player.maxBombs;
      statRange.textContent = state.player.bombRange;
      statSpeed.textContent = state.player.speedLevel;
    }
    statEnemies.textContent = state.enemies.length;
  }

  // Rendering
  function render() {
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (state.shakeTime > 0) {
      const mag = 5 * (state.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. Floor & walls & bricks
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;

        // Checkerboard grass/floor
        ctx.fillStyle = (r + c) % 2 === 0 ? '#24342a' : '#202f26';
        ctx.fillRect(x, y, TILE, TILE);

        const t = state.grid[r][c];
        if (t === TILE_WALL) {
          drawWall(x, y);
        } else if (t === TILE_BRICK) {
          drawBrick(x, y);
        }
      }
    }

    // 2. Exit door
    if (state.exitDoor && state.exitDoor.revealed) {
      drawExitDoor(state.exitDoor.col * TILE, state.exitDoor.row * TILE, state.enemies.length === 0);
    }

    // 3. Power-ups
    for (const pu of state.powerups) {
      drawPowerup(pu);
    }

    // 4. Bombs
    for (const b of state.bombs) {
      drawBomb(b);
    }

    // 5. Explosions
    for (const exp of state.explosions) {
      drawExplosion(exp);
    }

    // 6. Enemies
    for (const e of state.enemies) {
      drawEnemy(e);
    }

    // 7. Player
    if (state.player) {
      drawPlayer(state.player);
    }

    // 8. Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function drawWall(x, y) {
    ctx.fillStyle = '#3b4459';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#535f7a';
    ctx.fillRect(x + 2, y + 2, TILE - 4, 6);
    ctx.fillRect(x + 2, y + 2, 6, TILE - 4);
    ctx.fillStyle = '#252c3b';
    ctx.fillRect(x + 2, y + TILE - 6, TILE - 4, 4);
    ctx.fillRect(x + TILE - 6, y + 2, 4, TILE - 4);
  }

  function drawBrick(x, y) {
    ctx.fillStyle = '#a65336';
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = '#c46a47';
    ctx.fillRect(x + 3, y + 3, TILE / 2 - 4, TILE / 2 - 5);
    ctx.fillRect(x + TILE / 2 + 1, y + 3, TILE / 2 - 4, TILE / 2 - 5);
    ctx.fillRect(x + 3, y + TILE / 2 + 1, TILE - 6, TILE / 2 - 4);
    ctx.fillStyle = '#6e321e';
    ctx.fillRect(x + 1, y + TILE / 2 - 1, TILE - 2, 2);
    ctx.fillRect(x + TILE / 2 - 1, y + 1, 2, TILE / 2 - 1);
  }

  function drawExitDoor(x, y, unlocked) {
    ctx.fillStyle = unlocked ? '#2ed573' : '#57606f';
    ctx.fillRect(x + 6, y + 6, TILE - 12, TILE - 12);
    ctx.strokeStyle = unlocked ? '#b8ffd2' : '#a4b0be';
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 6, y + 6, TILE - 12, TILE - 12);

    ctx.fillStyle = '#0e111a';
    ctx.font = 'bold 20px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(unlocked ? '🚪' : '🔒', x + TILE / 2, y + TILE / 2 + 1);
  }

  function drawPowerup(pu) {
    const cx = (pu.col + 0.5) * TILE;
    const cy = (pu.row + 0.5) * TILE + Math.sin(pu.bob) * 3;

    ctx.fillStyle = '#1e273d';
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.stroke();

    const icons = { bomb: '💣', range: '🔥', speed: '⚡', life: '❤️' };
    ctx.font = '18px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icons[pu.type], cx, cy + 1);
  }

  function drawBomb(b) {
    const cx = (b.col + 0.5) * TILE;
    const cy = (b.row + 0.5) * TILE;
    const scale = 1 + Math.sin(b.pulse) * 0.08;
    const r = 15 * scale;

    ctx.fillStyle = '#141720';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#3c455c';
    ctx.beginPath();
    ctx.arc(cx - 5, cy - 3, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    // Fuse spark
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + 4, cy - r + 2);
    ctx.lineTo(cx + 10, cy - r - 6);
    ctx.stroke();

    ctx.fillStyle = b.timer < 0.7 ? '#ff4757' : '#ffa502';
    ctx.beginPath();
    ctx.arc(cx + 11, cy - r - 7, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawExplosion(exp) {
    const alpha = Math.min(1, exp.timer / exp.maxTimer + 0.25);
    ctx.save();
    ctx.globalAlpha = alpha;
    for (const cell of exp.cells) {
      const x = cell.col * TILE;
      const y = cell.row * TILE;
      ctx.fillStyle = '#ff6b35';
      ctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(x + 10, y + 10, TILE - 20, TILE - 20);
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    const bob = Math.sin(e.wobble) * 2;
    ctx.fillStyle = e.color;
    ctx.beginPath();
    ctx.arc(e.x, e.y + bob, e.radius, 0, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = e.eye;
    ctx.beginPath();
    ctx.arc(e.x - 6, e.y - 3 + bob, 4, 0, Math.PI * 2);
    ctx.arc(e.x + 6, e.y - 3 + bob, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(e.x - 6 + e.dx * 1.5, e.y - 3 + bob + e.dy * 1.5, 2, 0, Math.PI * 2);
    ctx.arc(e.x + 6 + e.dx * 1.5, e.y - 3 + bob + e.dy * 1.5, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPlayer(p) {
    if (p.invulnTimer > 0 && Math.floor(p.invulnTimer * 12) % 2 === 0) return;

    const bob = Math.sin(p.walkPhase) * 1.5;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + p.radius - 1, p.radius * 0.85, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = '#2e86de';
    ctx.beginPath();
    ctx.arc(p.x, p.y + 4 + bob, p.radius * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Helmet
    ctx.fillStyle = '#f5f6fa';
    ctx.beginPath();
    ctx.arc(p.x, p.y - 4 + bob, p.radius * 0.82, 0, Math.PI * 2);
    ctx.fill();

    // Visor
    ctx.fillStyle = '#1e272e';
    ctx.fillRect(p.x - 9, p.y - 8 + bob, 18, 8);

    // Eyes inside visor
    ctx.fillStyle = '#48dbfb';
    const ex = p.dir === 'left' ? -2 : p.dir === 'right' ? 2 : 0;
    ctx.fillRect(p.x - 5 + ex, p.y - 6 + bob, 3, 4);
    ctx.fillRect(p.x + 2 + ex, p.y - 6 + bob, 3, 4);
  }

  // Mode & Overlay management
  function setMode(newMode) {
    state.mode = newMode;
    overlayScoreBox.classList.add('hidden');

    if (newMode === 'playing') {
      overlay.classList.remove('visible');
      btnPause.textContent = '⏸';
      return;
    }

    overlay.classList.add('visible');

    if (newMode === 'paused') {
      overlayTitle.textContent = 'DURAKLATILDI';
      overlaySubtitle.textContent = 'Devam etmek için aşağıdaki butona bas veya P tuşuna bas.';
      overlayBtn.textContent = 'DEVAM ET';
      btnPause.textContent = '▶';
    } else if (newMode === 'levelclear') {
      overlayTitle.textContent = `SEVİYE ${state.level} TAMAM!`;
      overlaySubtitle.textContent = 'Harika iş. Sıradaki seviyede daha hızlı ve akıllı düşmanlar seni bekliyor.';
      overlayFinalScore.textContent = state.score;
      overlayScoreBox.classList.remove('hidden');
      overlayBtn.textContent = 'SONRAKİ SEVİYE';
    } else if (newMode === 'gameover') {
      overlayTitle.textContent = 'OYUN BİTTİ';
      overlaySubtitle.textContent = 'Tekrar deneyip daha yüksek bir skor yapabilirsin.';
      overlayFinalScore.textContent = state.score;
      overlayScoreBox.classList.remove('hidden');
      overlayBtn.textContent = 'TEKRAR OYNA';
    } else if (newMode === 'victory') {
      overlayTitle.textContent = 'TEBRİKLER!';
      overlaySubtitle.textContent = 'Tüm seviyeleri temizledin ve gerçek bir Bomberman ustası oldun!';
      overlayFinalScore.textContent = state.score;
      overlayScoreBox.classList.remove('hidden');
      overlayBtn.textContent = 'YENİDEN OYNA';
    }
  }

  function startNewGame() {
    state.score = 0;
    state.player = null;
    buildLevel(1);
    setMode('playing');
  }

  let mobileControls = null;

  function handleOverlayAction() {
    sfx.ensureCtx();
    if (mobileControls) mobileControls.requestMobileFullscreen();
    if (state.mode === 'menu' || state.mode === 'gameover' || state.mode === 'victory') {
      startNewGame();
    } else if (state.mode === 'paused') {
      setMode('playing');
    } else if (state.mode === 'levelclear') {
      buildLevel(state.level + 1);
      setMode('playing');
    }
  }

  overlayBtn.addEventListener('click', handleOverlayAction);

  btnPause.addEventListener('click', () => {
    sfx.ensureCtx();
    if (state.mode === 'playing') setMode('paused');
    else if (state.mode === 'paused') setMode('playing');
  });

  if (btnRestart) {
    btnRestart.addEventListener('click', () => {
      sfx.ensureCtx();
      startNewGame();
    });
  }

  btnMute.addEventListener('click', () => {
    sfx.ensureCtx();
    sfx.muted = !sfx.muted;
    btnMute.textContent = sfx.muted ? '🔇' : '🔊';
  });

  window.addEventListener('blur', () => {
    state.keys.clear();
    state.touchDir = null;
  });

  if (typeof window.initMobileControls === 'function') {
    mobileControls = window.initMobileControls({
      joystickEl: document.getElementById('touch-joystick'),
      bombEl: document.getElementById('touch-bomb'),
      fullscreenBtn: document.getElementById('btn-fullscreen'),
      onDirChange: (dir) => {
        state.touchDir = dir;
      },
      onBomb: () => {
        if (state.mode === 'playing') {
          placeBomb();
        } else {
          handleOverlayAction();
        }
      },
      onAudioUnlock: () => sfx.ensureCtx(),
      onPortraitLock: () => {
        if (state.mode === 'playing') setMode('paused');
      },
    });
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    if (e.code === 'Space' && !e.repeat) {
      if (state.mode === 'playing') placeBomb();
    } else if (e.code === 'KeyP' && !e.repeat) {
      if (state.mode === 'playing') setMode('paused');
      else if (state.mode === 'paused') setMode('playing');
    } else if (e.code === 'KeyM' && !e.repeat) {
      sfx.muted = !sfx.muted;
      btnMute.textContent = sfx.muted ? '🔇' : '🔊';
    }

    state.keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    state.keys.delete(e.code);
  });

  // Main loop
  function loop(ts) {
    if (!state.lastTime) state.lastTime = ts;
    const dt = Math.min(0.05, (ts - state.lastTime) / 1000);
    state.lastTime = ts;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  // Initialize preview level in background
  buildLevel(1);
  requestAnimationFrame(loop);
})();
