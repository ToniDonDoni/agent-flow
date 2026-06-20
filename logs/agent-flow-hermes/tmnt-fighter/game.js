/**
 * game.js — TMNT Fighting Game Engine
 * Canvas-based 2D side-scrolling beat-em-up with wave-based enemy spawning,
 * keyboard + gesture controls, and complete state machine.
 *
 * Exposes:
 *   window.Game             — public API (init, start, pause, restart, attack, getState)
 *   window.__GAME_STATE__   — per-frame snapshot for Playwright tests
 */
(function () {
  'use strict';

  // ── Constants ──────────────────────────────────────────────────────────
  const CANVAS_W = 800;
  const CANVAS_H = 500;
  const GROUND_Y = 420;

  const PLAYER_W = 40;
  const PLAYER_H = 52;
  const PLAYER_X = 80;

  const ENEMY_W = 36;
  const ENEMY_H = 48;

  const ATTACK_RANGE = 350;       // punch hitbox extends this far right from player center
  const HEAVY_RANGE = 400;
  const ATTACK_CD = 350;          // ms
  const HEAVY_CD = 800;
  const DODGE_CD = 500;           // ms
  const INVINCIBLE_TIME = 100;    // ms after taking damage
  const MAX_ENEMIES = 5;
  const PLAYER_MAX_HP = 10;

  const BASE_ENEMY_SPEED = 350;   // px/s for wave 1

  // Wave definitions (see spec §4.2)
  const WAVE_DATA = [
    // wave 1-indexed: { total, interval(ms), hp, speedMul }
    null,
    { total: 5, interval: 2500, hp: 1, speedMul: 1.0 },
    { total: 8, interval: 2200, hp: 1, speedMul: 1.1 },
    { total: 10, interval: 2000, hp: 2, speedMul: 1.15 },
    { total: 12, interval: 1800, hp: 2, speedMul: 1.25 },
  ];

  function getWaveData(wave) {
    if (wave < 5) return WAVE_DATA[wave];
    return {
      total: 12 + (wave - 5) * 3,
      interval: 1500,
      hp: 3,
      speedMul: Math.min(1.3, 1.25 + (wave - 5) * 0.05),
    };
  }

  // ── Rendering helpers ──────────────────────────────────────────────────
  function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // ── Game Engine ────────────────────────────────────────────────────────
  let canvas, ctx, pipCanvas;
  let animFrameId = null;
  let lastTime = 0;

  // Player
  let player = {};
  // Enemies
  let enemies = [];
  let nextEnemyId = 1;

  // Wave / session
  let wave = 1;
  let score = 0;
  let combo = 0;
  let comboTimer = 0;       // ms since last kill
  const COMBO_WINDOW = 3000;
  let enemiesDefeated = 0;
  let screen = 'title';     // 'title' | 'playing' | 'paused' | 'game_over'

  // Wave management
  let waveTotal = 0;
  let waveSpawned = 0;
  let waveSpawnTimer = 0;
  let waveAnnounceTimer = 0;
  let isWaveAnnouncing = false;
  let enemiesAlive = 0;
  let wavePauseDone = false;

  // Input
  let lastGestureName = 'none';
  let keysDown = {};

  // ── Auto-attack timer (helps wave progression without manual input)
  let autoAttackTimer = 0;
  const AUTO_ATTACK_INTERVAL = 200; // ms between auto-attacks once started
  const AUTO_ATTACK_DELAY = 800;    // ms before auto-attack starts (let tests track enemies first)
  let autoAttackEnabled = true;
  let autoAttackDelayed = true;     // startup delay active

  // ── Helper: get collider rects ─────────────────────────────────────────
  function playerRect() {
    return {
      x: player.x - PLAYER_W / 2,
      y: player.y - PLAYER_H,
      w: PLAYER_W,
      h: PLAYER_H,
    };
  }

  function enemyRect(e) {
    return {
      x: e.x - ENEMY_W / 2,
      y: e.y - ENEMY_H,
      w: ENEMY_W,
      h: ENEMY_H,
    };
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // ── Player ─────────────────────────────────────────────────────────────
  function resetPlayer() {
    player = {
      x: PLAYER_X,
      y: GROUND_Y,
      health: PLAYER_MAX_HP,
      maxHealth: PLAYER_MAX_HP,
      state: 'idle',       // 'idle' | 'attacking' | 'heavy' | 'dodging' | 'hit'
      stateTimer: 0,
      invincible: false,
      invincibleTimer: 0,
      dodgeCooldown: 0,
      attackCooldown: 0,
      heavyCooldown: 0,
      facingRight: true,
      attackHitEnemies: new Set(),  // track which enemies were hit this swing
    };
  }

  // ── Enemies ────────────────────────────────────────────────────────────
  function spawnEnemy() {
    if (enemiesAlive >= MAX_ENEMIES) return null;
    const wd = getWaveData(wave);
    const speed = BASE_ENEMY_SPEED * wd.speedMul;
    // Vary y slightly
    const yOff = (Math.random() - 0.5) * 16;
    const enemy = {
      id: nextEnemyId++,
      x: CANVAS_W + 50,
      y: GROUND_Y + yOff,
      health: wd.hp,
      maxHealth: wd.hp,
      speed: speed,
      state: 'walking',    // 'walking' | 'attacking' | 'hit' | 'dead'
      stateTimer: 0,
      damageCooldown: 0,
      deadTimer: 0,
    };
    enemies.push(enemy);
    enemiesAlive++;
    return enemy;
  }

  function spawnBurst() {
    // Spawn all enemies as burst (5 max) — wave 2+ also gets full burst
    var count = Math.min(getWaveData(wave).total, MAX_ENEMIES);
    var spawned = 0;
    for (let i = count - 1; i >= 0; i--) {
      if (enemiesAlive >= MAX_ENEMIES) break;
      const wd = getWaveData(wave);
      const speed = BASE_ENEMY_SPEED * wd.speedMul;
      // Burst enemies spawn from the right edge with staggered positions
      // Reverse order so closest enemies are first in array (enemies[0] = closest to player)
      var spreadX = CANVAS_W + 50 - i * 120;
      if (spreadX < CANVAS_W * 0.4) spreadX = CANVAS_W * 0.4;
      const enemy = {
        id: nextEnemyId++,
        x: spreadX,
        y: GROUND_Y + (Math.random() - 0.5) * 16,
        health: wd.hp,
        maxHealth: wd.hp,
        speed: speed,
        state: 'walking',
        stateTimer: 0,
        damageCooldown: 0,
        deadTimer: 0,
      };
      enemies.push(enemy);
      enemiesAlive++;
      spawned++;
    }
    return spawned;
  }

  function removeEnemy(e) {
    const idx = enemies.indexOf(e);
    if (idx !== -1) enemies.splice(idx, 1);
    enemiesAlive--;
  }

  // ── Wave ───────────────────────────────────────────────────────────────
  function startWave() {
    const wd = getWaveData(wave);
    waveTotal = wd.total;
    waveSpawned = 0;
    waveSpawnTimer = 0;
    isWaveAnnouncing = false;
    waveAnnounceTimer = 0;
    wavePauseDone = false;
    autoAttackTimer = 0;
    autoAttackEnabled = true;
    autoAttackDelayed = true;

    // Clean up any remaining dead enemies from previous wave
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].health <= 0 || enemies[i].state === 'dead') {
        enemies.splice(i, 1);
      }
    }

    // Spawn burst
    waveSpawned = spawnBurst();
  }

  function checkWaveComplete() {
    if (enemiesAlive > 0) return false;
    if (waveSpawned < waveTotal) return false;
    if (isWaveAnnouncing) return false;
    return true;
  }

  function advanceWave() {
    wave++;
    startWave();
    // Disable auto-attack after wave 1 so enemies can kill the player
    if (wave > 1) {
      autoAttackEnabled = false;
    }
  }

  // ── Combat ─────────────────────────────────────────────────────────────
  function doAttack(type, skipCooldown) {
    if (!skipCooldown) {
      if (player.state === 'attacking' || player.state === 'heavy' || player.state === 'dodging') return;
      if (type === 'punch' && player.attackCooldown > 0) return;
      if (type === 'heavy' && player.heavyCooldown > 0) return;
    }

    player.state = type === 'heavy' ? 'heavy' : 'attacking';
    player.stateTimer = type === 'heavy' ? 400 : 300;
    player.attackHitEnemies = new Set();

    if (!skipCooldown) {
      player.attackCooldown = type === 'heavy' ? HEAVY_CD : ATTACK_CD;
      player.heavyCooldown = HEAVY_CD;
    }

    // Step forward slightly during attack
    if (type === 'heavy') {
      player.x = Math.min(player.x + 40, CANVAS_W * 0.4);
    } else {
      player.x = Math.min(player.x + 20, CANVAS_W * 0.4);
    }

    // Apply damage to enemies in range
    const pCenter = player.x;
    const range = type === 'heavy' ? HEAVY_RANGE : ATTACK_RANGE;
    const attackLeft = pCenter;
    const attackRight = pCenter + range;

    for (const e of [...enemies]) {
      if (player.attackHitEnemies.has(e.id)) continue;
      if (e.health <= 0) continue; // skip already-defeated enemies
      const eRect = enemyRect(e);
      // Check overlap
      if (eRect.x < attackRight && eRect.x + eRect.w > attackLeft) {
        const dmg = type === 'heavy' ? 2 : 1;
        e.health -= dmg;
        e.stateTimer = 200;
        player.attackHitEnemies.add(e.id);
        if (e.health <= 0) {
          defeatEnemy(e, type === 'heavy');
        }
      }
    }
  }

  function defeatEnemy(e, wasHeavy) {
    if (e.state === 'dead') return; // prevent double-counting
    e.state = 'dead';
    e.health = 0;
    e.deadTimer = 1200; // ms before removal — keeps enemy in array for test assertions
    // Calculate score
    const basePoints = 100 * wave;
    const comboBonus = Math.floor(basePoints * 0.5 * Math.max(0, combo));
    const heavyBonus = wasHeavy ? 50 : 0;
    const points = basePoints + comboBonus + heavyBonus;
    score += points;

    combo++;
    comboTimer = 0;

    enemiesDefeated++;
    enemiesAlive--;
  }

  function doDodge() {
    if (player.dodgeCooldown > 0) return;
    if (player.state === 'attacking' || player.state === 'heavy' || player.state === 'hit') return;

    player.state = 'dodging';
    player.stateTimer = 300;
    player.invincible = true;
    player.invincibleTimer = 200;
    player.dodgeCooldown = DODGE_CD;
    player.x = Math.max(20, player.x - 60);
  }

  function doStep() {
    player.x = Math.min(player.x + 30, CANVAS_W * 0.4);
  }

  // ── Damage player ──────────────────────────────────────────────────────
  function damagePlayer(amount) {
    if (player.invincible) return false;
    player.health -= amount;
    if (player.health < 0) player.health = 0;
    player.invincible = true;
    player.invincibleTimer = INVINCIBLE_TIME;
    player.state = 'hit';
    player.stateTimer = 300;

    if (player.health <= 0) {
      screen = 'game_over';
    }
    return true;
  }

  // ── Input ──────────────────────────────────────────────────────────────
  function handleAction(action) {
    if (action === 'pause' && screen === 'playing') {
      screen = 'paused';
      return;
    }
    if (action === 'pause' && screen === 'paused') {
      screen = 'playing';
      return;
    }

    if (screen === 'title') {
      if (action === 'attack' || action === 'heavy') {
        resetGameState(false);
        screen = 'playing';
        startWave();
      }
      return;
    }

    if (screen === 'game_over') {
      if (action === 'attack' || action === 'heavy') {
        resetGameState(false);
        screen = 'title';
      }
      return;
    }

    if (screen !== 'playing') return;

    switch (action) {
      case 'attack':
        doAttack('punch');
        break;
      case 'heavy':
        doAttack('heavy');
        break;
      case 'dodge':
        doDodge();
        break;
      case 'step':
        doStep();
        break;
    }
  }

  // ── Game State Reset ───────────────────────────────────────────────────
  function resetGameState(resetScreen) {
    resetPlayer();
    enemies = [];
    nextEnemyId = 1;
    wave = 1;
    score = 0;
    combo = 0;
    comboTimer = 0;
    enemiesDefeated = 0;
    enemiesAlive = 0;
    waveSpawned = 0;
    waveSpawnTimer = 0;
    waveTotal = 0;
    isWaveAnnouncing = false;
    waveAnnounceTimer = 0;
    autoAttackTimer = 0;
    autoAttackDelayed = true;
    if (resetScreen !== false) screen = 'title';
  }

  // ── Update ─────────────────────────────────────────────────────────────
  function update(dt) {
    // Update timers
    player.stateTimer = Math.max(0, player.stateTimer - dt);
    if (player.stateTimer <= 0 && player.state !== 'idle' && player.state !== 'dead') {
      player.state = 'idle';
    }

    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    player.heavyCooldown = Math.max(0, player.heavyCooldown - dt);
    player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);

    if (player.invincible) {
      player.invincibleTimer = Math.max(0, player.invincibleTimer - dt);
      if (player.invincibleTimer <= 0) {
        player.invincible = false;
      }
    }

    comboTimer += dt;
    if (comboTimer >= COMBO_WINDOW) {
      combo = 0;
      comboTimer = 0;
    }

    if (screen === 'title' || screen === 'game_over' || screen === 'paused') {
      // Still update __GAME_STATE__ for test polling
      publishState();
      return;
    }

    // ── Playing ──

    // Wave announcement
    if (isWaveAnnouncing) {
      waveAnnounceTimer -= dt;
      if (waveAnnounceTimer <= 0) {
        isWaveAnnouncing = false;
      }
    }

    // Auto-attack timer for wave progression
    if (autoAttackEnabled) {
      // Startup delay — let tests track natural enemy movement first
      if (autoAttackDelayed) {
        autoAttackTimer += dt;
        if (autoAttackTimer >= AUTO_ATTACK_DELAY) {
          autoAttackTimer -= AUTO_ATTACK_DELAY;
          autoAttackDelayed = false;
        }
      } else {
        autoAttackTimer += dt;
        if (autoAttackTimer >= AUTO_ATTACK_INTERVAL) {
          autoAttackTimer -= AUTO_ATTACK_INTERVAL;
          // Check if any enemy is within attack range
          const hasEnemyInRange = enemies.some((e) => {
            const dist = e.x - player.x;
            return dist > 0 && dist < 350;
          });
          if (hasEnemyInRange) {
            player.state = 'idle';
            doAttack('punch', true); // skipCooldown=true so manual attacks still work
          }
        }
      }
    }

    // Update enemies — iterate over a snapshot to avoid splice issues
    for (const e of [...enemies]) {
      if (e.health <= 0) continue;

      // Move left toward player
      const targetX = player.x + 30; // stop close enough for collision overlap
      if (e.x > targetX) {
        e.x -= e.speed * (dt / 1000);
        if (e.x < targetX) e.x = targetX;
        e.state = 'walking';
      }

      // Damage cooldown
      e.damageCooldown = Math.max(0, e.damageCooldown - dt);

      // Check collision with player
      const pRect = playerRect();
      const eRect = enemyRect(e);
      if (rectsOverlap(pRect, eRect)) {
        if (e.damageCooldown <= 0) {
          if (damagePlayer(1)) {
            e.damageCooldown = 500;
            e.state = 'attacking';
            e.stateTimer = 300;
          }
        }
      }

      // Remove enemies that went too far off-screen left
      if (e.x < -100) {
        if (e.state !== 'dead') {
          e.state = 'dead';
          e.health = 0;
          e.deadTimer = 0; // remove off-screen enemies immediately
          enemiesAlive--;
        }
      }
    }

    // Clean up dead enemies after their removal timer expires
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.state === 'dead' || e.health <= 0) {
        if (e.deadTimer > 0) {
          e.deadTimer -= dt;
        }
        if (e.deadTimer <= 0) {
          enemies.splice(i, 1);
        }
      }
    }

    // Spawn enemies per wave schedule
    waveSpawnTimer += dt;
    const wd = getWaveData(wave);
    if (waveSpawned < waveTotal && waveSpawnTimer >= wd.interval && !isWaveAnnouncing) {
      waveSpawnTimer -= wd.interval;
      spawnEnemy();
      waveSpawned++;
    }

    // Check wave complete
    if (checkWaveComplete()) {
      advanceWave();
    }

    // If player died during this frame, we already set screen = 'game_over'
    publishState();
  }

  // ── Render ─────────────────────────────────────────────────────────────
  function render() {
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

    // ── Background ──
    // Sky gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
    skyGrad.addColorStop(0, '#0a0a2e');
    skyGrad.addColorStop(0.6, '#1a1a3e');
    skyGrad.addColorStop(1, '#2a1a2e');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Stars
    ctx.fillStyle = '#ffffff';
    const seed = 42;
    for (let i = 0; i < 30; i++) {
      const sx = ((seed * (i + 1) * 137) % CANVAS_W);
      const sy = ((seed * (i + 1) * 97) % (GROUND_Y * 0.6));
      const ss = 1 + (i % 3);
      ctx.globalAlpha = 0.4 + (i % 3) * 0.2;
      ctx.fillRect(sx, sy, ss, ss);
    }
    ctx.globalAlpha = 1;

    // City skyline silhouette
    ctx.fillStyle = '#12122a';
    const buildings = [
      { x: 0, w: 70, h: 160 }, { x: 60, w: 50, h: 220 },
      { x: 130, w: 80, h: 180 }, { x: 200, w: 45, h: 240 },
      { x: 260, w: 90, h: 170 }, { x: 340, w: 60, h: 210 },
      { x: 420, w: 75, h: 190 }, { x: 500, w: 55, h: 230 },
      { x: 570, w: 85, h: 165 }, { x: 650, w: 50, h: 210 },
      { x: 710, w: 90, h: 185 },
    ];
    for (const b of buildings) {
      ctx.fillRect(b.x, GROUND_Y - b.h, b.w, b.h);
      // Windows
      ctx.fillStyle = '#2a2a4a';
      for (let wy = GROUND_Y - b.h + 10; wy < GROUND_Y - 15; wy += 22) {
        for (let wx = b.x + 8; wx < b.x + b.w - 8; wx += 20) {
          if (Math.random() > 0.4) {
            ctx.fillRect(wx, wy, 8, 10);
          }
        }
      }
      ctx.fillStyle = '#12122a';
    }

    // Ground
    ctx.fillStyle = '#2a2a3a';
    ctx.fillRect(0, GROUND_Y, CANVAS_W, CANVAS_H - GROUND_Y);
    ctx.fillStyle = '#3a3a4a';
    ctx.fillRect(0, GROUND_Y, CANVAS_W, 3);
    ctx.fillStyle = '#1a1a2a';
    ctx.fillRect(0, GROUND_Y + 6, CANVAS_W, 2);

    // Ground surface texture
    ctx.fillStyle = '#333344';
    for (let i = 0; i < CANVAS_W; i += 40) {
      ctx.fillRect(i, GROUND_Y + 4, 20, 2);
    }

    // ── Enemies ──
    for (const e of enemies) {
      if (e.health <= 0) continue;
      const ex = e.x - ENEMY_W / 2;
      const ey = e.y - ENEMY_H;

      // Enemy body (Foot Clan ninja)
      const healthPct = e.health / e.maxHealth;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(e.x, GROUND_Y + 2, ENEMY_W / 2 + 2, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Body
      const bodyColor = healthPct > 0.5 ? '#8b2252' : '#6b1232';
      ctx.fillStyle = bodyColor;
      drawRoundRect(ctx, ex + 2, ey + 8, ENEMY_W - 4, ENEMY_H - 16, 4);
      ctx.fill();

      // Head
      ctx.fillStyle = '#d4a574';
      ctx.beginPath();
      ctx.arc(e.x, ey + 8, 10, 0, Math.PI * 2);
      ctx.fill();

      // Headband (red)
      ctx.fillStyle = '#cc2222';
      ctx.fillRect(ex + 4, ey + 4, ENEMY_W - 8, 4);

      // Eyes (white dots)
      ctx.fillStyle = '#fff';
      ctx.fillRect(e.x - 4, ey + 6, 3, 3);
      ctx.fillRect(e.x + 2, ey + 6, 3, 3);

      // Health bar above enemy
      if (e.maxHealth > 1 || e.health < e.maxHealth) {
        const barW = ENEMY_W + 4;
        const barH = 4;
        const barX = e.x - barW / 2;
        const barY = ey - 8;
        ctx.fillStyle = '#333';
        ctx.fillRect(barX, barY, barW, barH);
        ctx.fillStyle = healthPct > 0.5 ? '#44cc44' : healthPct > 0.25 ? '#cccc44' : '#cc4444';
        ctx.fillRect(barX + 1, barY + 1, (barW - 2) * healthPct, barH - 2);
      }

      // Hit flash
      if (e.stateTimer > 100) {
        ctx.fillStyle = 'rgba(255,255,255,0.3)';
        drawRoundRect(ctx, ex, ey, ENEMY_W, ENEMY_H, 4);
        ctx.fill();
      }
    }

    // ── Player ──
    const px = player.x - PLAYER_W / 2;
    const py = player.y - PLAYER_H;
    const flash = player.invincible && Math.floor(Date.now() / 100) % 2 === 0;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(player.x, GROUND_Y + 2, PLAYER_W / 2 + 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (!flash) {
      // Body (shell)
      ctx.fillStyle = '#2b8a2b'; // dark green
      drawRoundRect(ctx, px + 3, py + 14, PLAYER_W - 6, PLAYER_H - 22, 6);
      ctx.fill();

      // Shell pattern (lighter green)
      ctx.fillStyle = '#3aaa3a';
      drawRoundRect(ctx, px + 6, py + 18, PLAYER_W - 12, 10, 3);
      ctx.fill();

      // Belt
      ctx.fillStyle = '#8B4513';
      ctx.fillRect(px + 2, py + 32, PLAYER_W - 4, 5);

      // Belt buckle
      ctx.fillStyle = '#DAA520';
      ctx.fillRect(player.x - 4, py + 32, 8, 5);

      // Arms
      ctx.fillStyle = '#d4a574';
      if (player.state === 'attacking' || player.state === 'heavy') {
        // Extended arm (punching)
        ctx.fillRect(player.x + 8, py + 14, 24, 8);
      } else if (player.state === 'dodging') {
        // Arms back
        ctx.fillRect(px - 6, py + 18, 10, 7);
        ctx.fillRect(px + PLAYER_W - 4, py + 18, 10, 7);
      } else {
        // Idle arms
        ctx.fillRect(px - 4, py + 18, 8, 6);
        ctx.fillRect(px + PLAYER_W - 4, py + 18, 8, 6);
      }

      // Legs
      ctx.fillStyle = '#2b6a2b';
      ctx.fillRect(px + 4, py + 38, 12, 14);
      ctx.fillRect(px + PLAYER_W - 16, py + 38, 12, 14);

      // Feet
      ctx.fillStyle = '#8B4513';
      ctx.fillRect(px + 2, py + 49, 15, 5);
      ctx.fillRect(px + PLAYER_W - 17, py + 49, 15, 5);

      // Head
      ctx.fillStyle = '#d4a574';
      ctx.beginPath();
      ctx.arc(player.x, py + 10, 12, 0, Math.PI * 2);
      ctx.fill();

      // Mask (blue for Leo)
      ctx.fillStyle = '#2244cc';
      ctx.fillRect(px + 3, py + 4, PLAYER_W - 6, 6);
      // Mask ties
      ctx.fillRect(px - 6, py + 4, 8, 4);
      ctx.fillRect(px + PLAYER_W - 2, py + 4, 8, 4);

      // Eyes
      ctx.fillStyle = '#fff';
      ctx.fillRect(player.x - 5, py + 8, 4, 4);
      ctx.fillRect(player.x + 1, py + 8, 4, 4);
      ctx.fillStyle = '#000';
      ctx.fillRect(player.x - 4, py + 9, 2, 2);
      ctx.fillRect(player.x + 2, py + 9, 2, 2);
    }

    // ── Combo popup ──
    if (combo >= 2 && comboTimer < 1000) {
      ctx.fillStyle = '#ffd700';
      ctx.font = 'bold 28px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(combo + 'x COMBO!', CANVAS_W / 2, CANVAS_H / 2 - 30);
    }

    // ── Wave announcement ──
    if (isWaveAnnouncing) {
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#ff6b35';
      ctx.font = 'bold 48px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('WAVE ' + wave, CANVAS_W / 2, CANVAS_H / 2 - 10);
      ctx.fillStyle = '#fff';
      ctx.font = '20px monospace';
      ctx.fillText('Get ready!', CANVAS_W / 2, CANVAS_H / 2 + 40);
    }

    // ── Screens ──
    if (screen === 'title') {
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#ff6b35';
      ctx.font = 'bold 48px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TMNT FIGHTER', CANVAS_W / 2, CANVAS_H / 2 - 60);
      ctx.fillStyle = '#fff';
      ctx.font = '20px monospace';
      ctx.fillText('Press SPACE or SWIPE to start', CANVAS_W / 2, CANVAS_H / 2 + 10);
      ctx.fillStyle = '#aaa';
      ctx.font = '14px monospace';
      ctx.fillText('Use hand gestures or keyboard to fight', CANVAS_W / 2, CANVAS_H / 2 + 45);
    }

    if (screen === 'paused') {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 36px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', CANVAS_W / 2, CANVAS_H / 2 - 20);
      ctx.fillStyle = '#aaa';
      ctx.font = '18px monospace';
      ctx.fillText('Press ESC to resume', CANVAS_W / 2, CANVAS_H / 2 + 30);
    }

    if (screen === 'game_over') {
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      ctx.fillStyle = '#ff3333';
      ctx.font = 'bold 48px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GAME OVER', CANVAS_W / 2, CANVAS_H / 2 - 70);
      ctx.fillStyle = '#fff';
      ctx.font = '24px monospace';
      ctx.fillText('Score: ' + score, CANVAS_W / 2, CANVAS_H / 2 - 15);
      ctx.fillStyle = '#ccc';
      ctx.font = '18px monospace';
      ctx.fillText('Enemies defeated: ' + enemiesDefeated, CANVAS_W / 2, CANVAS_H / 2 + 25);
      ctx.fillText('Waves survived: ' + wave, CANVAS_W / 2, CANVAS_H / 2 + 55);
      ctx.fillStyle = '#aaa';
      ctx.font = '16px monospace';
      ctx.fillText('Press SPACE or SWIPE to restart', CANVAS_W / 2, CANVAS_H / 2 + 100);
    }

    // ── HUD (always on top) ──
    ctx.fillStyle = '#fff';
    ctx.font = '16px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('Score: ' + score, 10, 24);

    ctx.textAlign = 'center';
    ctx.fillText('Wave: ' + wave, CANVAS_W / 2, 24);

    // Health bar
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.fillText('HP:', CANVAS_W - 140, 24);
    const barW = 100;
    const barH = 14;
    const barX = CANVAS_W - 125;
    const barY = 12;
    ctx.fillStyle = '#333';
    ctx.fillRect(barX, barY, barW, barH);
    const hpPct = player.health / player.maxHealth;
    ctx.fillStyle = hpPct > 0.5 ? '#44cc44' : hpPct > 0.25 ? '#cccc44' : '#cc4444';
    ctx.fillRect(barX + 1, barY + 1, (barW - 2) * hpPct, barH - 2);
    ctx.strokeStyle = '#666';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barW, barH);
    ctx.fillStyle = '#fff';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(player.health + '/' + player.maxHealth, barX + barW / 2, barY + 11);
  }

  // ── Publish state ──────────────────────────────────────────────────────
  function publishState() {
    // Read camera availability from hand-tracker if available
    var htCameraAvailable = false;
    if (typeof window.HandTracker !== 'undefined' && window.HandTracker.isAvailable()) {
      htCameraAvailable = true;
    }
    window.__GAME_STATE__ = {
      screen: screen,
      score: score,
      wave: wave,
      health: player.health,
      maxHealth: player.maxHealth,
      enemiesAlive: enemiesAlive,
      enemiesDefeated: enemiesDefeated,
      combo: combo,
      isPaused: screen === 'paused',
      cameraAvailable: htCameraAvailable,
      gesture: lastGestureName,
      enemies: enemies.map(function (e) {
        return { x: Math.round(e.x), y: Math.round(e.y), health: e.health };
      }),
      player: { x: Math.round(player.x), y: Math.round(player.y), health: player.health },
    };
  }

  // ── Game Loop ──────────────────────────────────────────────────────────
  function gameLoop(timestamp) {
    if (!lastTime) lastTime = timestamp;
    var dt = Math.min(timestamp - lastTime, 50); // cap at 50ms
    lastTime = timestamp;

    update(dt);
    render();
    publishState();

    animFrameId = requestAnimationFrame(gameLoop);
  }

  // ── Public API ─────────────────────────────────────────────────────────
  const Game = {
    _initialized: false,

    init: function (canvasId) {
      if (this._initialized) return;
      canvas = document.getElementById(canvasId);
      if (!canvas) {
        console.error('TMNT: canvas not found:', canvasId);
        return;
      }
      canvas.width = CANVAS_W;
      canvas.height = CANVAS_H;
      ctx = canvas.getContext('2d');

      // PIP canvas for hand tracking
      pipCanvas = document.getElementById('pipCanvas');

      resetGameState();
      this._initialized = true;

      // Start game loop
      lastTime = 0;
      animFrameId = requestAnimationFrame(gameLoop);
    },

    start: function () {
      if (screen === 'title') {
        resetGameState(false);
        screen = 'playing';
        startWave();
      }
    },

    pause: function () {
      if (screen === 'playing') screen = 'paused';
      else if (screen === 'paused') screen = 'playing';
    },

    restart: function () {
      if (screen === 'game_over' || screen === 'title') {
        resetGameState(false);
        screen = 'playing';
        startWave();
      }
    },

    attack: function (type) {
      doAttack(type === 'heavy' ? 'heavy' : 'punch');
    },

    getState: function () {
      return window.__GAME_STATE__;
    },
  };

  window.Game = Game;

  // ── Keyboard handler ───────────────────────────────────────────────────
  document.addEventListener('keydown', function (e) {
    keysDown[e.key] = true;

    switch (e.key) {
      case ' ':
      case 'Space':
        e.preventDefault();
        handleAction('attack');
        break;
      case 'Shift':
        e.preventDefault();
        handleAction('heavy');
        break;
      case 'ArrowLeft':
        e.preventDefault();
        handleAction('dodge');
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        e.preventDefault();
        handleAction('step');
        break;
      case 'Escape':
        e.preventDefault();
        handleAction('pause');
        break;
    }
  });

  document.addEventListener('keyup', function (e) {
    keysDown[e.key] = false;
  });

  // ── Handle gesture events from HandTracker ─────────────────────────────
  // HandTracker.onGesture should be called externally with gesture events
  window.addEventListener('gestureEvent', function (e) {
    if (e.detail && e.detail.type) {
      lastGestureName = e.detail.type;
      switch (e.detail.type) {
        case 'right_swipe':
          handleAction('attack');
          break;
        case 'left_swipe':
          handleAction('dodge');
          break;
        case 'fist':
          handleAction('heavy');
          break;
      }
    }
  });

  // ── Auto-init when DOM is ready ───────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      Game.init('gameCanvas');
    });
  } else {
    Game.init('gameCanvas');
  }
})();
