(() => {
  'use strict';

  // --- GRID VE OYUN SABİTLERİ ---
  const COLS = 13;
  const ROWS = 11;
  const TILE = 64;
  const WIDTH = COLS * TILE;  // 832
  const HEIGHT = ROWS * TILE; // 704

  const TILE_EMPTY = 0;
  const TILE_SOLID = 1;
  const TILE_BRICK = 2;

  const POWER_BOMB = 'bomb';
  const POWER_RANGE = 'range';
  const POWER_SPEED = 'speed';
  const POWER_KICK = 'kick';

  // --- PROSEDÜREL SES EFEKTLERİ (WEB AUDIO API) ---
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      return this.muted;
    }

    tone(freq, endFreq, duration, type = 'sine', vol = 0.18) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    }

    placeBomb() {
      this.tone(240, 110, 0.12, 'triangle', 0.22);
    }

    kickBomb() {
      this.tone(180, 420, 0.1, 'square', 0.16);
    }

    powerup() {
      if (this.muted || !this.ctx) return;
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => {
        setTimeout(() => this.tone(f, f * 1.05, 0.09, 'triangle', 0.16), idx * 45);
      });
    }

    enemyDie() {
      this.tone(460, 90, 0.24, 'sawtooth', 0.16);
    }

    playerHit() {
      this.tone(300, 55, 0.45, 'sawtooth', 0.25);
    }

    levelWin() {
      if (this.muted || !this.ctx) return;
      const melody = [523, 659, 784, 1046, 784, 1046];
      melody.forEach((f, i) => {
        setTimeout(() => this.tone(f, f, 0.13, 'square', 0.15), i * 95);
      });
    }

    explosion() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const duration = 0.42;
      const bufferSize = Math.floor(this.ctx.sampleRate * duration);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.6);
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(650, now);
      filter.frequency.exponentialRampToValueAtTime(75, now + duration);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.38, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);

      // Alt bas vuruşu
      this.tone(110, 32, 0.35, 'sine', 0.32);
    }
  }

  // --- DOM ELEMANLARI ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const hudLevel = document.getElementById('hud-level');
  const hudScore = document.getElementById('hud-score');
  const hudTimer = document.getElementById('hud-timer');
  const hudLives = document.getElementById('hud-lives');
  const pwrBombs = document.getElementById('pwr-bombs');
  const pwrRange = document.getElementById('pwr-range');
  const pwrSpeed = document.getElementById('pwr-speed');
  const pillKick = document.getElementById('pill-kick');

  const overlay = document.getElementById('overlay');
  const overlayBadge = document.getElementById('overlay-badge');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayDesc = document.getElementById('overlay-desc');
  const modeSelector = document.getElementById('mode-selector');
  const btnStart = document.getElementById('btn-start');
  const btnMute = document.getElementById('btn-mute');
  const btnPause = document.getElementById('btn-pause');
  const btnRestart = document.getElementById('btn-restart');

  const sfx = new SoundFX();

  // --- OYUN DURUMU ---
  let gameMode = '1p'; // '1p' veya '2p'
  let state = 'menu';  // 'menu', 'playing', 'paused', 'levelclear', 'gameover', 'victory'
  let level = 1;
  let score = 0;
  let timeLeft = 180;
  let screenShake = 0;

  let grid = [];
  let hiddenItems = {}; // "c,r" -> tip ('door' veya powerup)
  let revealedItems = []; // { c, r, type, bob }
  let bombs = [];
  let flames = [];
  let brickBreaks = [];
  let particles = [];
  let floatingTexts = [];
  let players = [];
  let enemies = [];

  // Klavye ve Dokunmatik Giriş
  const keys = {};
  const touchDirs = { up: false, down: false, left: false, right: false };

  // --- YARDIMCI FONKSİYONLAR ---
  function keyCR(c, r) {
    return `${c},${r}`;
  }

  function inBounds(c, r) {
    return c >= 0 && c < COLS && r >= 0 && r < ROWS;
  }

  function bombAt(c, r) {
    return bombs.find(b => !b.sliding && Math.round(b.c) === c && Math.round(b.r) === r) ||
           bombs.find(b => Math.round(b.x / TILE - 0.5) === c && Math.round(b.y / TILE - 0.5) === r);
  }

  function flameAt(c, r) {
    return flames.some(f => f.c === c && f.r === r);
  }

  function isCellDanger(c, r) {
    if (flameAt(c, r)) return true;
    for (const b of bombs) {
      const bc = Math.floor(b.x / TILE);
      const br = Math.floor(b.y / TILE);
      if (bc === c && br === r) return true;
      if (bc === c && Math.abs(br - r) <= b.range) {
        let blocked = false;
        const step = r > br ? 1 : -1;
        for (let rr = br + step; rr !== r; rr += step) {
          if (grid[rr][bc] !== TILE_EMPTY) { blocked = true; break; }
        }
        if (!blocked) return true;
      }
      if (br === r && Math.abs(bc - c) <= b.range) {
        let blocked = false;
        const step = c > bc ? 1 : -1;
        for (let cc = bc + step; cc !== c; cc += step) {
          if (grid[br][cc] !== TILE_EMPTY) { blocked = true; break; }
        }
        if (!blocked) return true;
      }
    }
    return false;
  }

  function spawnParticles(x, y, color, count = 12, speed = 150) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: 3 + Math.random() * 5,
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7
      });
    }
  }

  function addFloatingText(x, y, text, color = '#fff') {
    floatingTexts.push({ x, y, text, color, life: 1.0 });
  }

  // --- OYUNCU OLUŞTURMA ---
  function createPlayer(id, startC, startR, palette) {
    return {
      id,
      x: (startC + 0.5) * TILE,
      y: (startR + 0.5) * TILE,
      radius: 20,
      alive: true,
      lives: gameMode === '2p' ? 2 : 3,
      invuln: 0,
      maxBombs: 1,
      activeBombs: 0,
      range: 2,
      speedLevel: 1,
      canKick: false,
      dir: 'down',
      walkCycle: 0,
      palette
    };
  }

  function resetPlayerPosition(p, startC, startR) {
    p.x = (startC + 0.5) * TILE;
    p.y = (startR + 0.5) * TILE;
    p.dir = 'down';
    p.invuln = 2.5;
  }

  // --- DÜŞMAN OLUŞTURMA ---
  // Tip 1: Balloon (Turuncu - rastgele devriye)
  // Tip 2: Chaser (Mor - oyuncuyu kovalayan ve tehlikeden kaçan)
  // Tip 3: Ghost/Sprinter (Kırmızı - hızlı ve agresif)
  function createEnemy(c, r, type) {
    const configs = {
      1: { speed: 95, color: '#fb923c', eyeColor: '#1e293b', points: 100, smart: 0.25 },
      2: { speed: 125, color: '#c084fc', eyeColor: '#fef08a', points: 250, smart: 0.75 },
      3: { speed: 158, color: '#f43f5e', eyeColor: '#ffffff', points: 450, smart: 0.92 }
    };
    const cfg = configs[type] || configs[1];
    return {
      x: (c + 0.5) * TILE,
      y: (r + 0.5) * TILE,
      c,
      r,
      targetC: c,
      targetR: r,
      dir: { dc: 0, dr: 0 },
      type,
      speed: cfg.speed + (level - 1) * 6,
      color: cfg.color,
      eyeColor: cfg.eyeColor,
      points: cfg.points,
      smart: cfg.smart,
      bob: Math.random() * Math.PI * 2,
      alive: true
    };
  }

  // --- HARİTA VE BÖLÜM KURULUMU ---
  function initMatch(fullReset = true) {
    if (fullReset) {
      level = 1;
      score = 0;
      players = [
        createPlayer(1, 1, 1, {
          suit: '#f8fafc',
          helmet: '#ffffff',
          visor: '#f97316',
          trim: '#38bdf8',
          antenna: '#ef4444'
        })
      ];
      if (gameMode === '2p') {
        players.push(
          createPlayer(2, COLS - 2, ROWS - 2, {
            suit: '#38bdf8',
            helmet: '#0284c7',
            visor: '#fde047',
            trim: '#f8fafc',
            antenna: '#22c55e'
          })
        );
      }
    }

    setupLevel();
  }

  function setupLevel() {
    grid = [];
    hiddenItems = {};
    revealedItems = [];
    bombs = [];
    flames = [];
    brickBreaks = [];
    particles = [];
    floatingTexts = [];
    enemies = [];
    timeLeft = 180;

    // Güvenli başlangıç bölgeleri
    const safeZones = new Set([
      keyCR(1, 1), keyCR(2, 1), keyCR(1, 2),
      keyCR(COLS - 2, ROWS - 2), keyCR(COLS - 3, ROWS - 2), keyCR(COLS - 2, ROWS - 3),
      keyCR(COLS - 2, 1), keyCR(1, ROWS - 2)
    ]);

    const brickCoords = [];

    for (let r = 0; r < ROWS; r++) {
      const row = [];
      for (let c = 0; c < COLS; c++) {
        if (r === 0 || r === ROWS - 1 || c === 0 || c === COLS - 1 || (r % 2 === 0 && c % 2 === 0)) {
          row.push(TILE_SOLID);
        } else if (!safeZones.has(keyCR(c, r)) && Math.random() < 0.68) {
          row.push(TILE_BRICK);
          brickCoords.push([c, r]);
        } else {
          row.push(TILE_EMPTY);
        }
      }
      grid.push(row);
    }

    // Tuğla karıştır ve içine Çıkış Kapısı + Güçlendirmeler sakla
    for (let i = brickCoords.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [brickCoords[i], brickCoords[j]] = [brickCoords[j], brickCoords[i]];
    }

    let idx = 0;
    if (gameMode === '1p' && brickCoords.length > 0) {
      const [dc, dr] = brickCoords[idx++];
      hiddenItems[keyCR(dc, dr)] = 'door';
    }

    const powerPool = [
      POWER_BOMB, POWER_BOMB,
      POWER_RANGE, POWER_RANGE,
      POWER_SPEED, POWER_SPEED,
      POWER_KICK
    ];

    for (const pType of powerPool) {
      if (idx < brickCoords.length) {
        const [pc, pr] = brickCoords[idx++];
        hiddenItems[keyCR(pc, pr)] = pType;
      }
    }

    // Oyuncuları köşelere yerleştir
    if (players[0]) {
      players[0].activeBombs = 0;
      players[0].alive = true;
      resetPlayerPosition(players[0], 1, 1);
      players[0].invuln = 1.5;
    }
    if (players[1]) {
      players[1].activeBombs = 0;
      players[1].alive = true;
      resetPlayerPosition(players[1], COLS - 2, ROWS - 2);
      players[1].invuln = 1.5;
    }

    // Boş hücrelere düşman yerleştir (oyunculardan uzakta)
    const emptyCells = [];
    for (let r = 1; r < ROWS - 1; r++) {
      for (let c = 1; c < COLS - 1; c++) {
        if (grid[r][c] === TILE_EMPTY) {
          const distP1 = Math.hypot(c - 1, r - 1);
          const distP2 = gameMode === '2p' ? Math.hypot(c - (COLS - 2), r - (ROWS - 2)) : 99;
          if (distP1 >= 4 && distP2 >= 4) {
            emptyCells.push([c, r]);
          }
        }
      }
    }

    // Yeterli boş hücre yoksa güvenli olmayan kenarlardan birkaç tuğla aç
    if (emptyCells.length < 4) {
      const fallbacks = [[COLS - 2, 1], [1, ROWS - 2], [COLS - 4, 1], [1, ROWS - 4]];
      for (const [fc, fr] of fallbacks) {
        if (grid[fr][fc] === TILE_BRICK && !hiddenItems[keyCR(fc, fr)]) {
          grid[fr][fc] = TILE_EMPTY;
        }
        if (grid[fr][fc] === TILE_EMPTY) emptyCells.push([fc, fr]);
      }
    }

    for (let i = emptyCells.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [emptyCells[i], emptyCells[j]] = [emptyCells[j], emptyCells[i]];
    }

    const enemyCount = gameMode === '2p' ? 3 : Math.min(3 + level * 2, 10);
    for (let i = 0; i < enemyCount && i < emptyCells.length; i++) {
      const [ec, er] = emptyCells[i];
      let eType = 1;
      if (level >= 2 && i % 2 === 1) eType = 2;
      if (level >= 3 && i % 3 === 0) eType = 3;
      enemies.push(createEnemy(ec, er, eType));
    }

    updateHUD();
  }

  // --- BOMBA BIRAKMA VE PATLAMA ---
  function placeBomb(player) {
    if (!player.alive) return;
    if (player.activeBombs >= player.maxBombs) return;

    const c = Math.floor(player.x / TILE);
    const r = Math.floor(player.y / TILE);
    if (!inBounds(c, r) || grid[r][c] !== TILE_EMPTY) return;
    if (bombAt(c, r)) return;

    player.activeBombs++;
    // Oyuncunun içinde bulunduğu bombadan çıkabilmesi için passThrough listesi tut
    const overlappingIds = players
      .filter(p => p.alive && Math.hypot(p.x - (c + 0.5) * TILE, p.y - (r + 0.5) * TILE) < TILE * 0.78)
      .map(p => p.id);

    bombs.push({
      c,
      r,
      x: (c + 0.5) * TILE,
      y: (r + 0.5) * TILE,
      owner: player,
      range: player.range,
      timer: 2.6,
      maxTimer: 2.6,
      passIds: new Set(overlappingIds),
      sliding: false,
      vx: 0,
      vy: 0
    });

    sfx.placeBomb();
    updateHUD();
  }

  function triggerBomb(bomb) {
    const idx = bombs.indexOf(bomb);
    if (idx === -1) return;
    bombs.splice(idx, 1);

    if (bomb.owner) {
      bomb.owner.activeBombs = Math.max(0, bomb.owner.activeBombs - 1);
    }

    const bc = Math.floor(bomb.x / TILE);
    const br = Math.floor(bomb.y / TILE);

    sfx.explosion();
    screenShake = Math.max(screenShake, 8);

    addFlame(bc, br, 'center');

    const dirs = [
      { dc: 0, dr: -1, axis: 'vert', end: 'up' },
      { dc: 0, dr: 1, axis: 'vert', end: 'down' },
      { dc: -1, dr: 0, axis: 'horiz', end: 'left' },
      { dc: 1, dr: 0, axis: 'horiz', end: 'right' }
    ];

    for (const d of dirs) {
      for (let step = 1; step <= bomb.range; step++) {
        const nc = bc + d.dc * step;
        const nr = br + d.dr * step;
        if (!inBounds(nc, nr)) break;

        const tile = grid[nr][nc];
        if (tile === TILE_SOLID) break;

        if (tile === TILE_BRICK) {
          destroyBrick(nc, nr);
          break; // Tuğla patlamayı bu yönde durdurur
        }

        // Açıkta duran güçlendirmeyi yak (kapı yanmaz)
        const itemIdx = revealedItems.findIndex(it => it.c === nc && it.r === nr);
        if (itemIdx !== -1 && revealedItems[itemIdx].type !== 'door') {
          spawnParticles((nc + 0.5) * TILE, (nr + 0.5) * TILE, '#38bdf8', 10);
          revealedItems.splice(itemIdx, 1);
        }

        // Zincirleme bomba patlaması
        const otherBomb = bombs.find(
          ob => Math.floor(ob.x / TILE) === nc && Math.floor(ob.y / TILE) === nr
        );
        if (otherBomb) {
          otherBomb.timer = Math.min(otherBomb.timer, 0.04);
        }

        addFlame(nc, nr, step === bomb.range ? d.end : d.axis);
      }
    }

    updateHUD();
  }

  function addFlame(c, r, part) {
    const existing = flames.find(f => f.c === c && f.r === r);
    if (existing) {
      existing.timer = 0.45;
      existing.part = 'center';
    } else {
      flames.push({ c, r, part, timer: 0.45, maxTimer: 0.45 });
    }
    spawnParticles((c + 0.5) * TILE, (r + 0.5) * TILE, '#fb923c', 5, 130);
  }

  function destroyBrick(c, r) {
    grid[r][c] = TILE_EMPTY;
    brickBreaks.push({ c, r, timer: 0.35, maxTimer: 0.35 });
    spawnParticles((c + 0.5) * TILE, (r + 0.5) * TILE, '#b45309', 14, 160);
    score += 15;

    const k = keyCR(c, r);
    if (hiddenItems[k]) {
      revealedItems.push({
        c,
        r,
        type: hiddenItems[k],
        bob: 0
      });
      delete hiddenItems[k];
    }
  }

  // --- OYUNCU HAREKETİ VE KÖŞE KAYDIRMA FİZİĞİ ---
  function getPlayerInput(p) {
    let dx = 0;
    let dy = 0;

    if (p.id === 1) {
      const up = keys['KeyW'] || (gameMode === '1p' && keys['ArrowUp']) || touchDirs.up;
      const down = keys['KeyS'] || (gameMode === '1p' && keys['ArrowDown']) || touchDirs.down;
      const left = keys['KeyA'] || (gameMode === '1p' && keys['ArrowLeft']) || touchDirs.left;
      const right = keys['KeyD'] || (gameMode === '1p' && keys['ArrowRight']) || touchDirs.right;
      if (up) dy -= 1;
      if (down) dy += 1;
      if (left) dx -= 1;
      if (right) dx += 1;
    } else if (p.id === 2) {
      if (keys['ArrowUp']) dy -= 1;
      if (keys['ArrowDown']) dy += 1;
      if (keys['ArrowLeft']) dx -= 1;
      if (keys['ArrowRight']) dx += 1;
    }

    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }
    return { dx, dy };
  }

  function isTileBlockedForPlayer(c, r, player) {
    if (!inBounds(c, r)) return true;
    if (grid[r][c] !== TILE_EMPTY) return true;
    const b = bombs.find(bm => Math.floor(bm.x / TILE) === c && Math.floor(bm.y / TILE) === r);
    if (b && !b.passIds.has(player.id)) {
      return b; // Bomba nesnesini döndür (tekmeleme kontrolü için)
    }
    return false;
  }

  function movePlayer(p, dt) {
    if (!p.alive) return;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);

    const { dx, dy } = getPlayerInput(p);
    const speedPx = (165 + (p.speedLevel - 1) * 32);

    if (dx !== 0 || dy !== 0) {
      p.walkCycle += dt * 12;
      if (Math.abs(dx) >= Math.abs(dy)) {
        p.dir = dx > 0 ? 'right' : 'left';
      } else {
        p.dir = dy > 0 ? 'down' : 'up';
      }
    } else {
      p.walkCycle = 0;
    }

    // X ekseni hareketi + köşe hizalama (corner assist)
    if (dx !== 0) {
      const nextX = p.x + dx * speedPx * dt;
      const checkCol = Math.floor((nextX + Math.sign(dx) * p.radius) / TILE);
      const topRow = Math.floor((p.y - p.radius + 4) / TILE);
      const botRow = Math.floor((p.y + p.radius - 4) / TILE);

      const blockTop = isTileBlockedForPlayer(checkCol, topRow, p);
      const blockBot = isTileBlockedForPlayer(checkCol, botRow, p);

      if (!blockTop && !blockBot) {
        p.x = nextX;
      } else {
        // Bomba tekmeleme kontrolü
        const hitBomb = (typeof blockTop === 'object' && blockTop) || (typeof blockBot === 'object' && blockBot);
        if (hitBomb && p.canKick && !hitBomb.sliding && dy === 0) {
          tryKickBomb(hitBomb, Math.sign(dx), 0, p);
        }
        // Köşe kaydırma: sadece bir köşe takılıyorsa boş koridora doğru hizala
        if (blockTop && !blockBot && grid[botRow][checkCol] === TILE_EMPTY) {
          const targetCenterY = (botRow + 0.5) * TILE;
          p.y += Math.sign(targetCenterY - p.y) * Math.min(Math.abs(targetCenterY - p.y), speedPx * dt * 0.9);
        } else if (!blockTop && blockBot && grid[topRow][checkCol] === TILE_EMPTY) {
          const targetCenterY = (topRow + 0.5) * TILE;
          p.y += Math.sign(targetCenterY - p.y) * Math.min(Math.abs(targetCenterY - p.y), speedPx * dt * 0.9);
        }
        // Duvara tam yasla
        if (dx > 0) p.x = Math.min(p.x, checkCol * TILE - p.radius - 0.01);
        else p.x = Math.max(p.x, (checkCol + 1) * TILE + p.radius + 0.01);
      }
    }

    // Y ekseni hareketi + köşe hizalama
    if (dy !== 0) {
      const nextY = p.y + dy * speedPx * dt;
      const checkRow = Math.floor((nextY + Math.sign(dy) * p.radius) / TILE);
      const leftCol = Math.floor((p.x - p.radius + 4) / TILE);
      const rightCol = Math.floor((p.x + p.radius - 4) / TILE);

      const blockLeft = isTileBlockedForPlayer(leftCol, checkRow, p);
      const blockRight = isTileBlockedForPlayer(rightCol, checkRow, p);

      if (!blockLeft && !blockRight) {
        p.y = nextY;
      } else {
        const hitBomb = (typeof blockLeft === 'object' && blockLeft) || (typeof blockRight === 'object' && blockRight);
        if (hitBomb && p.canKick && !hitBomb.sliding && dx === 0) {
          tryKickBomb(hitBomb, 0, Math.sign(dy), p);
        }
        if (blockLeft && !blockRight && grid[checkRow][rightCol] === TILE_EMPTY) {
          const targetCenterX = (rightCol + 0.5) * TILE;
          p.x += Math.sign(targetCenterX - p.x) * Math.min(Math.abs(targetCenterX - p.x), speedPx * dt * 0.9);
        } else if (!blockLeft && blockRight && grid[checkRow][leftCol] === TILE_EMPTY) {
          const targetCenterX = (leftCol + 0.5) * TILE;
          p.x += Math.sign(targetCenterX - p.x) * Math.min(Math.abs(targetCenterX - p.x), speedPx * dt * 0.9);
        }
        if (dy > 0) p.y = Math.min(p.y, checkRow * TILE - p.radius - 0.01);
        else p.y = Math.max(p.y, (checkRow + 1) * TILE + p.radius + 0.01);
      }
    }

    // Bombadan çıktıysa passIds listesinden kaldır
    for (const b of bombs) {
      if (b.passIds.has(p.id)) {
        const distX = Math.abs(p.x - b.x);
        const distY = Math.abs(p.y - b.y);
        if (distX >= TILE * 0.78 || distY >= TILE * 0.78) {
          b.passIds.delete(p.id);
        }
      }
    }

    // Eşya ve Kapı toplama
    const pc = Math.floor(p.x / TILE);
    const pr = Math.floor(p.y / TILE);
    for (let i = revealedItems.length - 1; i >= 0; i--) {
      const it = revealedItems[i];
      if (it.c === pc && it.r === pr) {
        if (it.type === 'door') {
          if (enemies.length === 0) {
            completeLevel();
            return;
          }
        } else {
          applyPowerup(p, it.type);
          revealedItems.splice(i, 1);
        }
      }
    }

    // Ateş veya düşman teması
    if (p.invuln <= 0) {
      if (flameAt(pc, pr)) {
        damagePlayer(p);
        return;
      }
      for (const e of enemies) {
        if (Math.hypot(p.x - e.x, p.y - e.y) < p.radius + 16) {
          damagePlayer(p);
          return;
        }
      }
    }
  }

  function tryKickBomb(bomb, dirX, dirY, player) {
    if (bomb.passIds.has(player.id)) return;
    const bc = Math.floor(bomb.x / TILE);
    const br = Math.floor(bomb.y / TILE);
    const nc = bc + dirX;
    const nr = br + dirY;
    if (!inBounds(nc, nr) || grid[nr][nc] !== TILE_EMPTY || bombAt(nc, nr)) return;

    bomb.sliding = true;
    bomb.vx = dirX * 340;
    bomb.vy = dirY * 340;
    sfx.kickBomb();
  }

  function applyPowerup(p, type) {
    sfx.powerup();
    score += 50;
    let label = '';
    if (type === POWER_BOMB) {
      p.maxBombs = Math.min(8, p.maxBombs + 1);
      label = '+1 BOMBA';
    } else if (type === POWER_RANGE) {
      p.range = Math.min(8, p.range + 1);
      label = '+1 MENZİL';
    } else if (type === POWER_SPEED) {
      p.speedLevel = Math.min(5, p.speedLevel + 1);
      label = '+HIZ';
    } else if (type === POWER_KICK) {
      p.canKick = true;
      label = 'TEKME AKTİF!';
    }
    addFloatingText(p.x, p.y - 24, label, '#fde047');
    spawnParticles(p.x, p.y, '#38bdf8', 14, 140);
    updateHUD();
  }

  function damagePlayer(p) {
    sfx.playerHit();
    screenShake = 10;
    spawnParticles(p.x, p.y, p.palette.visor, 22, 200);
    p.lives -= 1;

    if (p.lives <= 0) {
      p.alive = false;
      addFloatingText(p.x, p.y - 20, 'ELENDİ!', '#ef4444');
    } else {
      const spawnC = p.id === 1 ? 1 : COLS - 2;
      const spawnR = p.id === 1 ? 1 : ROWS - 2;
      resetPlayerPosition(p, spawnC, spawnR);
      addFloatingText(p.x, p.y - 20, '-1 CAN', '#f87171');
    }

    updateHUD();
    checkMatchEnd();
  }

  // --- BOMBA GÜNCELLEME ---
  function updateBombs(dt) {
    for (let i = bombs.length - 1; i >= 0; i--) {
      const b = bombs[i];
      if (!b) continue;

      if (b.sliding) {
        const nextX = b.x + b.vx * dt;
        const nextY = b.y + b.vy * dt;
        const dirX = Math.sign(b.vx);
        const dirY = Math.sign(b.vy);
        const leadC = Math.floor((nextX + dirX * (TILE * 0.45)) / TILE);
        const leadR = Math.floor((nextY + dirY * (TILE * 0.45)) / TILE);

        const hitWall = !inBounds(leadC, leadR) || grid[leadR][leadC] !== TILE_EMPTY;
        const hitOtherBomb = bombs.some(
          ob => ob !== b && Math.floor(ob.x / TILE) === leadC && Math.floor(ob.y / TILE) === leadR
        );
        const hitEntity = [...players.filter(p => p.alive), ...enemies].some(
          ent => Math.hypot(ent.x - nextX, ent.y - nextY) < TILE * 0.65 && !b.passIds.has(ent.id)
        );

        if (hitWall || hitOtherBomb || hitEntity) {
          b.sliding = false;
          b.vx = 0;
          b.vy = 0;
          b.c = Math.floor(b.x / TILE);
          b.r = Math.floor(b.y / TILE);
          b.x = (b.c + 0.5) * TILE;
          b.y = (b.r + 0.5) * TILE;
        } else {
          b.x = nextX;
          b.y = nextY;
          b.c = Math.floor(b.x / TILE);
          b.r = Math.floor(b.y / TILE);
        }
      }

      b.timer -= dt;
      if (b.timer <= 0) {
        triggerBomb(b);
      }
    }
  }

  // --- DÜŞMAN YAPAY ZEKASI ---
  function canEnemyEnter(c, r) {
    if (!inBounds(c, r)) return false;
    if (grid[r][c] !== TILE_EMPTY) return false;
    if (bombAt(c, r)) return false;
    return true;
  }

  function chooseEnemyDirection(e) {
    const dirs = [
      { dc: 0, dr: -1 },
      { dc: 0, dr: 1 },
      { dc: -1, dr: 0 },
      { dc: 1, dr: 0 }
    ];

    const valid = dirs.filter(d => canEnemyEnter(e.c + d.dc, e.r + d.dr));
    if (valid.length === 0) {
      e.dir = { dc: 0, dr: 0 };
      e.targetC = e.c;
      e.targetR = e.r;
      return;
    }

    // Tehlikeli olmayan komşuları tercih et
    const safeMoves = valid.filter(d => !isCellDanger(e.c + d.dc, e.r + d.dr));
    const pool = safeMoves.length > 0 ? safeMoves : valid;

    // Geriye dönmeyi mümkünse azalt
    const nonReverse = pool.filter(d => !(d.dc === -e.dir.dc && d.dr === -e.dir.dr));
    const candidates = nonReverse.length > 0 ? nonReverse : pool;

    let chosen = candidates[Math.floor(Math.random() * candidates.length)];

    // Akıllı takip davranışı
    const alivePlayers = players.filter(p => p.alive);
    if (alivePlayers.length > 0 && Math.random() < e.smart) {
      let nearest = alivePlayers[0];
      let bestDist = Infinity;
      for (const p of alivePlayers) {
        const d = Math.hypot(p.x - e.x, p.y - e.y);
        if (d < bestDist) {
          bestDist = d;
          nearest = p;
        }
      }
      const pc = Math.floor(nearest.x / TILE);
      const pr = Math.floor(nearest.y / TILE);

      candidates.sort((a, b) => {
        const da = Math.abs(e.c + a.dc - pc) + Math.abs(e.r + a.dr - pr);
        const db = Math.abs(e.c + b.dc - pc) + Math.abs(e.r + b.dr - pr);
        return da - db;
      });
      chosen = candidates[0];
    }

    e.dir = chosen;
    e.targetC = e.c + chosen.dc;
    e.targetR = e.r + chosen.dr;
  }

  function updateEnemies(dt) {
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.bob += dt * 7;

      const ec = Math.floor(e.x / TILE);
      const er = Math.floor(e.y / TILE);

      // Ateşle temas kontrolü
      if (flameAt(ec, er)) {
        enemies.splice(i, 1);
        sfx.enemyDie();
        score += e.points;
        spawnParticles(e.x, e.y, e.color, 20, 180);
        addFloatingText(e.x, e.y - 16, `+${e.points}`, '#fde047');
        updateHUD();

        if (enemies.length === 0) {
          if (gameMode === '1p') {
            addFloatingText(WIDTH / 2, 48, 'ÇIKIŞ KAPISI AÇILDI!', '#4ade80');
          } else {
            checkMatchEnd();
          }
        }
        continue;
      }

      // Hedef hücreye ilerleme
      const tx = (e.targetC + 0.5) * TILE;
      const ty = (e.targetR + 0.5) * TILE;

      // Hedef hücreye sonradan bomba konulduysa geri dön
      if ((e.targetC !== e.c || e.targetR !== e.r) && bombAt(e.targetC, e.targetR)) {
        e.targetC = e.c;
        e.targetR = e.r;
        e.dir = { dc: -e.dir.dc, dr: -e.dir.dr };
      }

      const dist = Math.hypot(tx - e.x, ty - e.y);
      if (dist <= e.speed * dt) {
        e.x = tx;
        e.y = ty;
        e.c = e.targetC;
        e.r = e.targetR;
        chooseEnemyDirection(e);
      } else {
        e.x += ((tx - e.x) / dist) * e.speed * dt;
        e.y += ((ty - e.y) / dist) * e.speed * dt;
      }
    }
  }

  // --- OYUN AKIŞI VE DURUM KONTROLLERİ ---
  function completeLevel() {
    sfx.levelWin();
    const timeBonus = Math.ceil(timeLeft) * 5;
    score += 500 + timeBonus;

    if (level >= 5) {
      state = 'victory';
      showOverlay(
        'ŞAMPİYON!',
        'TÜM BÖLÜMLER TAMAMLANDI',
        `Tebrikler! 5 bölümü de geçtiniz. Toplam Skor: ${score}`,
        'YENİDEN OYNA',
        true
      );
    } else {
      state = 'levelclear';
      showOverlay(
        `BÖLÜM ${level} GEÇİLDİ`,
        'HARİKA İŞ!',
        `Süre Bonusu: +${timeBonus} Puan | Toplam Skor: ${score}`,
        `BÖLÜM ${level + 1} BAŞLAT`,
        false
      );
    }
    updateHUD();
  }

  function checkMatchEnd() {
    if (gameMode === '1p') {
      if (!players[0].alive) {
        state = 'gameover';
        showOverlay(
          'OYUN BİTTİ',
          'PATLADIN!',
          `Ulaşılan Bölüm: ${level} | Toplam Skor: ${score}`,
          'TEKRAR DENE',
          true
        );
      }
    } else {
      const alivePlayers = players.filter(p => p.alive);
      if (alivePlayers.length <= 1) {
        state = 'gameover';
        const winnerText = alivePlayers.length === 1
          ? `${alivePlayers[0].id}. OYUNCU KAZANDI!`
          : 'BERABERE!';
        showOverlay(
          'VS ARENA SONUCU',
          winnerText,
          'Rövanş için hazır mısınız?',
          'RÖVANŞ BAŞLAT',
          true
        );
      }
    }
  }

  function showOverlay(badgeText, titleText, descText, btnText, showModes) {
    overlayBadge.textContent = badgeText;
    overlayTitle.textContent = titleText;
    overlayDesc.textContent = descText;
    btnStart.textContent = btnText;
    modeSelector.style.display = showModes ? 'grid' : 'none';
    overlay.classList.add('visible');
  }

  function hideOverlay() {
    overlay.classList.remove('visible');
  }

  function updateHUD() {
    hudLevel.textContent = gameMode === '2p' ? 'VS' : String(level);
    hudScore.textContent = String(score).padStart(5, '0');
    hudTimer.textContent = String(Math.max(0, Math.ceil(timeLeft)));

    if (players[0]) {
      const p1 = players[0];
      if (gameMode === '1p') {
        hudLives.textContent = p1.lives > 0 ? '❤️'.repeat(p1.lives) : '💀';
      } else {
        const p2 = players[1];
        hudLives.textContent = `P1:${p1.lives} | P2:${p2 ? p2.lives : 0}`;
      }
      pwrBombs.textContent = p1.maxBombs;
      pwrRange.textContent = p1.range;
      pwrSpeed.textContent = p1.speedLevel;
      if (p1.canKick) {
        pillKick.classList.remove('inactive');
        pillKick.classList.add('active-kick');
      } else {
        pillKick.classList.add('inactive');
        pillKick.classList.remove('active-kick');
      }
    }
  }

  // --- ANA GÜNCELLEME DÖNGÜSÜ ---
  function update(dt) {
    if (state !== 'playing') return;

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      // Süre bittiğinde yüksek hızlı hayalet düşmanlar sahaya iner ("Sudden Death")
      if (enemies.length < 6) {
        enemies.push(createEnemy(COLS - 2, 1, 3));
        addFloatingText(WIDTH / 2, HEIGHT / 2, 'SÜRE BİTTİ! ÖLÜM MODU!', '#ef4444');
        timeLeft = 15;
      }
    }

    if (screenShake > 0) {
      screenShake = Math.max(0, screenShake - dt * 28);
    }

    updateBombs(dt);

    for (let i = flames.length - 1; i >= 0; i--) {
      flames[i].timer -= dt;
      if (flames[i].timer <= 0) flames.splice(i, 1);
    }

    for (let i = brickBreaks.length - 1; i >= 0; i--) {
      brickBreaks[i].timer -= dt;
      if (brickBreaks[i].timer <= 0) brickBreaks.splice(i, 1);
    }

    for (const it of revealedItems) {
      it.bob += dt * 4;
    }

    for (const p of players) {
      movePlayer(p, dt);
    }

    updateEnemies(dt);

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 32 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }

    hudTimer.textContent = String(Math.max(0, Math.ceil(timeLeft)));
  }

  // --- ÇİZİM MOTORU (CANVAS 2D) ---
  function drawTileGrid() {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = c * TILE;
        const y = r * TILE;

        // Zemin daması
        ctx.fillStyle = (c + r) % 2 === 0 ? '#1b2638' : '#162030';
        ctx.fillRect(x, y, TILE, TILE);

        // Üstteki duvarın zemine düşen hafif gölgesi
        if (r > 0 && grid[r - 1][c] !== TILE_EMPTY && grid[r][c] === TILE_EMPTY) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
          ctx.fillRect(x, y, TILE, 9);
        }

        const tile = grid[r][c];
        if (tile === TILE_SOLID) {
          drawSolidBlock(x, y);
        } else if (tile === TILE_BRICK) {
          drawBrickBlock(x, y);
        }
      }
    }
  }

  function drawSolidBlock(x, y) {
    // Metalik çelik blok görünümü
    ctx.fillStyle = '#334155';
    ctx.fillRect(x, y, TILE, TILE);

    // Üst-sol parlama, alt-sağ gölge (3D bevel)
    ctx.fillStyle = '#64748b';
    ctx.fillRect(x, y, TILE, 5);
    ctx.fillRect(x, y, 5, TILE);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, y + TILE - 6, TILE, 6);
    ctx.fillRect(x + TILE - 6, y, 6, TILE);

    // İç plaka
    ctx.fillStyle = '#475569';
    ctx.fillRect(x + 8, y + 8, TILE - 16, TILE - 16);

    // Köşe perçinleri
    ctx.fillStyle = '#94a3b8';
    const rivets = [[13, 13], [TILE - 15, 13], [13, TILE - 15], [TILE - 15, TILE - 15]];
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(x + rx, y + ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBrickBlock(x, y) {
    // Harç arka planı
    ctx.fillStyle = '#451a03';
    ctx.fillRect(x, y, TILE, TILE);

    const rows = 3;
    const rowH = TILE / rows;
    for (let row = 0; row < rows; row++) {
      const by = y + row * rowH + 2;
      const bh = rowH - 4;
      const offset = row % 2 === 0 ? 0 : TILE / 2;

      ctx.fillStyle = '#c2410c';
      for (let col = -1; col <= 1; col++) {
        const bx = Math.max(x + 2, x + col * (TILE / 2) + offset + 2);
        const rightEdge = Math.min(x + TILE - 2, x + (col + 1) * (TILE / 2) + offset - 2);
        const bw = rightEdge - bx;
        if (bw > 2) {
          ctx.fillStyle = '#c2410c';
          ctx.fillRect(bx, by, bw, bh);
          ctx.fillStyle = '#ea580c';
          ctx.fillRect(bx, by, bw, 3);
        }
      }
    }
  }

  function drawBrickBreaks() {
    for (const br of brickBreaks) {
      const p = br.timer / br.maxTimer;
      const cx = (br.c + 0.5) * TILE;
      const cy = (br.r + 0.5) * TILE;
      ctx.save();
      ctx.globalAlpha = p;
      ctx.fillStyle = '#f97316';
      const s = TILE * 0.5 * p;
      ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
      ctx.restore();
    }
  }

  function drawItems() {
    for (const it of revealedItems) {
      const cx = (it.c + 0.5) * TILE;
      const cy = (it.r + 0.5) * TILE + Math.sin(it.bob) * 3;

      if (it.type === 'door') {
        const open = enemies.length === 0;
        ctx.save();
        ctx.fillStyle = open ? '#16a34a' : '#475569';
        ctx.strokeStyle = open ? '#86efac' : '#94a3b8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(it.c * TILE + 12, it.r * TILE + 8, TILE - 24, TILE - 14, [16, 16, 4, 4]);
        ctx.fill();
        ctx.stroke();

        if (open) {
          ctx.fillStyle = '#dcfce7';
          ctx.shadowColor = '#4ade80';
          ctx.shadowBlur = 14;
          ctx.beginPath();
          ctx.arc(cx, (it.r + 0.5) * TILE, 10 + Math.sin(it.bob * 1.5) * 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(cx - 4, (it.r + 0.5) * TILE - 4, 8, 10);
        }
        ctx.restore();
        continue;
      }

      // Güçlendirme kartı
      const colors = {
        [POWER_BOMB]: ['#0f172a', '#38bdf8', '💣'],
        [POWER_RANGE]: ['#431407', '#fb923c', '🔥'],
        [POWER_SPEED]: ['#064e3b', '#34d399', '⚡'],
        [POWER_KICK]: ['#3b0764', '#e879f9', '👟']
      };
      const [bg, border, icon] = colors[it.type] || ['#1e293b', '#fff', '?'];

      ctx.save();
      ctx.shadowColor = border;
      ctx.shadowBlur = 12;
      ctx.fillStyle = bg;
      ctx.strokeStyle = border;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx - 20, cy - 20, 40, 40, 10);
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.font = '21px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, cx, cy + 1);
      ctx.restore();
    }
  }

  function drawBombs(now) {
    for (const b of bombs) {
      const pulse = 1 + Math.sin(now * 0.014) * 0.09;
      const urgent = b.timer < 0.8;
      const r = 21 * pulse;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Gölge
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(0, 18, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gövde
      const grad = ctx.createRadialGradient(-6, -6, 3, 0, 0, r);
      if (urgent && Math.floor(now / 90) % 2 === 0) {
        grad.addColorStop(0, '#fca5a5');
        grad.addColorStop(0.5, '#dc2626');
        grad.addColorStop(1, '#450a0a');
      } else {
        grad.addColorStop(0, '#64748b');
        grad.addColorStop(0.45, '#1e293b');
        grad.addColorStop(1, '#020617');
      }

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      // Fitil
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(4, -r + 3);
      ctx.quadraticCurveTo(12, -r - 10, 16, -r - 4);
      ctx.stroke();

      // Kıvılcım
      const sparkR = 4 + Math.random() * 4;
      ctx.fillStyle = Math.random() > 0.5 ? '#fde047' : '#f97316';
      ctx.beginPath();
      ctx.arc(16, -r - 4, sparkR, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  }

  function drawFlames() {
    for (const f of flames) {
      const ratio = f.timer / f.maxTimer;
      const cx = (f.c + 0.5) * TILE;
      const cy = (f.r + 0.5) * TILE;
      const size = TILE * (0.55 + 0.42 * Math.sin(ratio * Math.PI));

      ctx.save();
      ctx.globalAlpha = Math.min(1, ratio * 1.6);

      // Dış turuncu alev
      ctx.fillStyle = '#ea580c';
      if (f.part === 'vert' || f.part === 'up' || f.part === 'down') {
        ctx.fillRect(cx - size * 0.42, f.r * TILE, size * 0.84, TILE);
      } else if (f.part === 'horiz' || f.part === 'left' || f.part === 'right') {
        ctx.fillRect(f.c * TILE, cy - size * 0.42, TILE, size * 0.84);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }

      // İç sarı çekirdek
      ctx.fillStyle = '#fef08a';
      const inner = size * 0.48;
      if (f.part === 'vert' || f.part === 'up' || f.part === 'down') {
        ctx.fillRect(cx - inner * 0.42, f.r * TILE + 4, inner * 0.84, TILE - 8);
      } else if (f.part === 'horiz' || f.part === 'left' || f.part === 'right') {
        ctx.fillRect(f.c * TILE + 4, cy - inner * 0.42, TILE - 8, inner * 0.84);
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, inner * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawPlayer(p, now) {
    if (!p.alive) return;
    if (p.invuln > 0 && Math.floor(now / 80) % 2 === 0) return;

    const bobY = Math.sin(p.walkCycle) * 2.5;

    ctx.save();
    ctx.translate(p.x, p.y + bobY);

    // Gölge
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(0, 20 - bobY, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ayaklar
    const footSwing = Math.sin(p.walkCycle) * 5;
    ctx.fillStyle = p.palette.antenna;
    ctx.beginPath();
    ctx.arc(-7, 15 + footSwing * 0.5, 5.5, 0, Math.PI * 2);
    ctx.arc(7, 15 - footSwing * 0.5, 5.5, 0, Math.PI * 2);
    ctx.fill();

    // Gövde
    ctx.fillStyle = p.palette.trim;
    ctx.beginPath();
    ctx.roundRect(-12, 1, 24, 15, 6);
    ctx.fill();

    // Kask (Bomberman ikonik yuvarlak kafa)
    ctx.fillStyle = p.palette.helmet;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-18, -22, 36, 27, 13);
    ctx.fill();
    ctx.stroke();

    // Anten topuzu
    ctx.strokeStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(0, -28);
    ctx.stroke();
    ctx.fillStyle = p.palette.antenna;
    ctx.beginPath();
    ctx.arc(0, -29, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Vizör ve gözler (yöne duyarlı)
    let vx = 0;
    let vy = -8;
    if (p.dir === 'left') vx = -4;
    if (p.dir === 'right') vx = 4;
    if (p.dir === 'up') vy = -11;

    if (p.dir !== 'up') {
      ctx.fillStyle = p.palette.visor;
      ctx.beginPath();
      ctx.roundRect(vx - 11, vy - 6, 22, 12, 5);
      ctx.fill();

      // Gözler
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(vx - 6, vy - 4, 3, 7);
      ctx.fillRect(vx + 3, vy - 4, 3, 7);
    }

    ctx.restore();
  }

  function drawEnemies() {
    for (const e of enemies) {
      const floatY = Math.sin(e.bob) * 3.5;

      ctx.save();
      ctx.translate(e.x, e.y + floatY);

      // Gölge
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.ellipse(0, 20 - floatY, 15, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Gövde (Balon / Hayalet formu)
      ctx.fillStyle = e.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, -3, 19, Math.PI, 0);
      ctx.lineTo(19, 12);
      ctx.lineTo(11, 7);
      ctx.lineTo(4, 13);
      ctx.lineTo(-4, 7);
      ctx.lineTo(-11, 13);
      ctx.lineTo(-19, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Gözler
      ctx.fillStyle = e.eyeColor;
      ctx.beginPath();
      ctx.arc(-6 + e.dir.dc * 2, -4 + e.dir.dr * 2, 4.5, 0, Math.PI * 2);
      ctx.arc(6 + e.dir.dc * 2, -4 + e.dir.dr * 2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(-6 + e.dir.dc * 3, -4 + e.dir.dr * 3, 2, 0, Math.PI * 2);
      ctx.arc(6 + e.dir.dc * 3, -4 + e.dir.dr * 3, 2, 0, Math.PI * 2);
      ctx.fill();

      // Agresif düşmanlarda kaş çizgisi
      if (e.type >= 2) {
        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-11, -10);
        ctx.lineTo(-3, -7);
        ctx.moveTo(11, -10);
        ctx.lineTo(3, -7);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawEffects() {
    for (const pt of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    for (const ft of floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = 'bold 16px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }

  function render(now) {
    ctx.save();
    if (screenShake > 0) {
      const sx = (Math.random() * 2 - 1) * screenShake;
      const sy = (Math.random() * 2 - 1) * screenShake;
      ctx.translate(sx, sy);
    }

    drawTileGrid();
    drawBrickBreaks();
    drawItems();
    drawBombs(now);
    drawFlames();
    drawEnemies();
    for (const p of players) {
      drawPlayer(p, now);
    }
    drawEffects();

    ctx.restore();
  }

  // --- ANA ANİMASYON DÖNGÜSÜ ---
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render(now);

    requestAnimationFrame(loop);
  }

  // --- ETKİLEŞİM VE KONTROLLER ---
  let mobileControls = null;

  function handlePrimaryAction() {
    sfx.init();
    if (mobileControls) mobileControls.requestMobileFullscreen();
    if (state === 'menu' || state === 'gameover' || state === 'victory') {
      initMatch(true);
      state = 'playing';
      hideOverlay();
    } else if (state === 'levelclear') {
      level += 1;
      setupLevel();
      state = 'playing';
      hideOverlay();
    } else if (state === 'paused') {
      state = 'playing';
      hideOverlay();
    }
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      showOverlay('DURAKLATILDI', 'OYUN DURDU', 'Devam etmek için butona veya P tuşuna basın.', 'DEVAM ET', false);
    } else if (state === 'paused') {
      state = 'playing';
      hideOverlay();
    }
  }

  window.addEventListener('keydown', e => {
    keys[e.code] = true;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }

    if (state !== 'playing') {
      if (e.code === 'Enter' || e.code === 'Space') {
        handlePrimaryAction();
      }
      return;
    }

    if (e.code === 'Space' && players[0]) {
      sfx.init();
      placeBomb(players[0]);
    }

    if ((e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'Numpad0') && players[1]) {
      sfx.init();
      placeBomb(players[1]);
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      togglePause();
    }

    if (e.code === 'KeyR') {
      sfx.init();
      initMatch(true);
      state = 'playing';
      hideOverlay();
    }

    if (e.code === 'KeyM') {
      const muted = sfx.toggleMute();
      btnMute.textContent = muted ? '🔇' : '🔊';
    }
  });

  window.addEventListener('keyup', e => {
    keys[e.code] = false;
  });

  // Mod seçimi butonları
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      gameMode = btn.dataset.mode;
      initMatch(true);
    });
  });

  btnStart.addEventListener('click', handlePrimaryAction);

  btnPause.addEventListener('click', () => {
    sfx.init();
    togglePause();
  });

  btnRestart.addEventListener('click', () => {
    sfx.init();
    initMatch(true);
    state = 'playing';
    hideOverlay();
  });

  btnMute.addEventListener('click', () => {
    sfx.init();
    const muted = sfx.toggleMute();
    btnMute.textContent = muted ? '🔇' : '🔊';
  });

  window.addEventListener('blur', () => {
    Object.keys(keys).forEach(k => { keys[k] = false; });
    touchDirs.up = false;
    touchDirs.down = false;
    touchDirs.left = false;
    touchDirs.right = false;
  });

  // Mobil / Dokunmatik tuş bağlantıları (sanal analog joystick + Bomba + Tam Ekran)
  if (typeof window.initMobileControls === 'function') {
    mobileControls = window.initMobileControls({
      joystickEl: document.getElementById('touch-joystick'),
      bombEl: document.getElementById('touch-bomb'),
      fullscreenBtn: document.getElementById('btn-fullscreen'),
      onDirChange: dir => {
        touchDirs.up = dir === 'up';
        touchDirs.down = dir === 'down';
        touchDirs.left = dir === 'left';
        touchDirs.right = dir === 'right';
      },
      onBomb: () => {
        if (state === 'playing' && players[0]) {
          placeBomb(players[0]);
        } else {
          handlePrimaryAction();
        }
      },
      onAudioUnlock: () => sfx.init(),
      onPortraitLock: () => {
        if (state === 'playing') togglePause();
      },
    });
  }

  // Arka planda önizleme haritası hazırla ve döngüyü başlat
  initMatch(true);
  requestAnimationFrame(loop);
})();
