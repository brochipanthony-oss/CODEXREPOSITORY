const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const feed = document.getElementById('feed');
const startButton = document.getElementById('startButton');
const restartButton = document.getElementById('restartButton');

const WORLD_W = canvas.width;
const WORLD_H = canvas.height;
const TWO_PI = Math.PI * 2;

const rarityPalette = {
  common: '#d4dee8',
  rare: '#4ca6ff',
  epic: '#b95dff',
  mythic: '#ffcf44',
};

const weaponTable = {
  common: { name: 'Ranger AR', damage: 10, fireRate: 210, speed: 10 },
  rare: { name: 'Pulse AR', damage: 14, fireRate: 180, speed: 11 },
  epic: { name: 'Nova SMG', damage: 9, fireRate: 100, speed: 12 },
  mythic: { name: 'Tempest Rifle', damage: 18, fireRate: 160, speed: 13 },
};

let keys = new Set();
let mouse = { x: WORLD_W / 2, y: WORLD_H / 2, down: false };
let game = null;
let frameHandle = null;

function random(min, max) {
  return Math.random() * (max - min) + min;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function addFeed(message) {
  const line = document.createElement('p');
  line.textContent = message;
  feed.prepend(line);
  while (feed.children.length > 25) {
    feed.removeChild(feed.lastChild);
  }
}

function makeLoot(x = random(30, WORLD_W - 30), y = random(30, WORLD_H - 30)) {
  const roll = Math.random();
  let rarity = 'common';
  if (roll > 0.9) rarity = 'mythic';
  else if (roll > 0.75) rarity = 'epic';
  else if (roll > 0.45) rarity = 'rare';

  return {
    x,
    y,
    rarity,
    weapon: weaponTable[rarity],
    ammo: Math.floor(random(18, 55)),
    size: 10,
  };
}

function createGame() {
  const player = {
    name: 'You',
    x: WORLD_W * 0.5,
    y: WORLD_H * 0.55,
    size: 12,
    hp: 100,
    shield: 50,
    speed: 3,
    materials: 120,
    inventory: [
      { rarity: 'common', ...weaponTable.common, ammo: 90 },
      null,
    ],
    activeSlot: 0,
    lastShot: 0,
    kills: 0,
    alive: true,
  };

  const bots = Array.from({ length: 19 }, (_, i) => ({
    id: i + 1,
    x: random(80, WORLD_W - 80),
    y: random(70, WORLD_H - 70),
    size: 11,
    hp: 100,
    shield: 30,
    speed: random(1.35, 2.25),
    rarity: Math.random() > 0.7 ? 'rare' : 'common',
    weapon: Math.random() > 0.75 ? weaponTable.rare : weaponTable.common,
    ammo: 999,
    alive: true,
    heading: random(0, TWO_PI),
    turnTimer: random(500, 1400),
    lastShot: 0,
  }));

  const loot = Array.from({ length: 26 }, () => makeLoot());

  return {
    player,
    bots,
    bullets: [],
    walls: [],
    loot,
    time: 0,
    storm: {
      x: WORLD_W / 2,
      y: WORLD_H / 2,
      radius: 520,
      minRadius: 92,
      shrinkRate: 0.022,
      dps: 7,
    },
    running: true,
  };
}

function spawnBullet(shooter, angle, friendly, weapon) {
  game.bullets.push({
    x: shooter.x,
    y: shooter.y,
    vx: Math.cos(angle) * weapon.speed,
    vy: Math.sin(angle) * weapon.speed,
    damage: weapon.damage,
    friendly,
    life: 120,
    color: friendly ? '#f7ff6b' : '#ff8c66',
  });
}

function firePlayer(now) {
  const w = game.player.inventory[game.player.activeSlot];
  if (!w || w.ammo <= 0) return;
  if (now - game.player.lastShot < w.fireRate) return;

  const angle = Math.atan2(mouse.y - game.player.y, mouse.x - game.player.x);
  game.player.lastShot = now;
  w.ammo -= 1;
  spawnBullet(game.player, angle, true, w);
}

function applyDamage(target, damage) {
  if (!target.alive) return;
  const shieldHit = Math.min(target.shield || 0, damage);
  target.shield = (target.shield || 0) - shieldHit;
  const hpHit = damage - shieldHit;
  target.hp -= hpHit;
  if (target.hp <= 0) {
    target.alive = false;
  }
}

function pickupLoot() {
  for (let i = game.loot.length - 1; i >= 0; i -= 1) {
    const drop = game.loot[i];
    if (dist(game.player, drop) < 18) {
      const emptySlot = game.player.inventory.findIndex((slot) => slot === null);
      const payload = { rarity: drop.rarity, ...drop.weapon, ammo: drop.ammo };
      if (emptySlot !== -1) {
        game.player.inventory[emptySlot] = payload;
        addFeed(`Picked up ${drop.rarity.toUpperCase()} ${drop.weapon.name}.`);
      } else {
        game.player.inventory[game.player.activeSlot] = payload;
        addFeed(`Swapped to ${drop.rarity.toUpperCase()} ${drop.weapon.name}.`);
      }
      game.loot.splice(i, 1);
    }
  }
}

function createWall() {
  const p = game.player;
  if (!p.alive || p.materials < 20) return;
  p.materials -= 20;
  game.walls.push({
    x: p.x + Math.cos(Math.atan2(mouse.y - p.y, mouse.x - p.x)) * 35,
    y: p.y + Math.sin(Math.atan2(mouse.y - p.y, mouse.x - p.x)) * 35,
    w: 34,
    h: 18,
    hp: 65,
    ttl: 6200,
  });
}

function movePlayer() {
  const p = game.player;
  if (!p.alive) return;
  let dx = 0;
  let dy = 0;
  if (keys.has('w')) dy -= 1;
  if (keys.has('s')) dy += 1;
  if (keys.has('a')) dx -= 1;
  if (keys.has('d')) dx += 1;

  const mag = Math.hypot(dx, dy) || 1;
  p.x += (dx / mag) * p.speed;
  p.y += (dy / mag) * p.speed;
  p.x = Math.max(0, Math.min(WORLD_W, p.x));
  p.y = Math.max(0, Math.min(WORLD_H, p.y));

  if (mouse.down) firePlayer(performance.now());
}

function moveBots(dt, now) {
  const aliveTargets = game.bots.filter((b) => b.alive);

  for (const bot of game.bots) {
    if (!bot.alive) continue;

    bot.turnTimer -= dt;
    const playerDistance = dist(bot, game.player);

    if (playerDistance < 260 && game.player.alive) {
      bot.heading = Math.atan2(game.player.y - bot.y, game.player.x - bot.x);
      if (now - bot.lastShot > bot.weapon.fireRate + random(110, 260)) {
        bot.lastShot = now;
        spawnBullet(bot, bot.heading + random(-0.08, 0.08), false, bot.weapon);
      }
    } else {
      if (bot.turnTimer <= 0) {
        bot.heading = random(0, TWO_PI);
        bot.turnTimer = random(450, 1500);
      }
      if (aliveTargets.length > 2 && Math.random() < 0.012) {
        const rival = aliveTargets[Math.floor(random(0, aliveTargets.length))];
        if (rival !== bot && dist(bot, rival) < 210) {
          bot.heading = Math.atan2(rival.y - bot.y, rival.x - bot.x);
          if (now - bot.lastShot > bot.weapon.fireRate + 250) {
            bot.lastShot = now;
            spawnBullet(bot, bot.heading, false, bot.weapon);
          }
        }
      }
    }

    bot.x += Math.cos(bot.heading) * bot.speed;
    bot.y += Math.sin(bot.heading) * bot.speed;
    bot.x = Math.max(0, Math.min(WORLD_W, bot.x));
    bot.y = Math.max(0, Math.min(WORLD_H, bot.y));
  }
}

function updateBullets(dt) {
  for (let i = game.bullets.length - 1; i >= 0; i -= 1) {
    const bullet = game.bullets[i];
    bullet.x += bullet.vx;
    bullet.y += bullet.vy;
    bullet.life -= dt / 16.67;

    let removed = false;

    for (const wall of game.walls) {
      if (
        bullet.x > wall.x - wall.w / 2 &&
        bullet.x < wall.x + wall.w / 2 &&
        bullet.y > wall.y - wall.h / 2 &&
        bullet.y < wall.y + wall.h / 2
      ) {
        wall.hp -= bullet.damage;
        removed = true;
        break;
      }
    }

    if (!removed && bullet.friendly) {
      for (const bot of game.bots) {
        if (bot.alive && dist(bullet, bot) < bot.size + 3) {
          applyDamage(bot, bullet.damage);
          if (!bot.alive) {
            game.player.kills += 1;
            game.player.materials += 25;
            game.loot.push(makeLoot(bot.x, bot.y));
            addFeed(`You eliminated Bot ${bot.id}.`);
          }
          removed = true;
          break;
        }
      }
    } else if (!removed && game.player.alive && dist(bullet, game.player) < game.player.size + 3) {
      applyDamage(game.player, bullet.damage);
      removed = true;
      if (!game.player.alive) {
        addFeed('You were eliminated.');
      }
    }

    if (
      removed ||
      bullet.life <= 0 ||
      bullet.x < -5 ||
      bullet.x > WORLD_W + 5 ||
      bullet.y < -5 ||
      bullet.y > WORLD_H + 5
    ) {
      game.bullets.splice(i, 1);
    }
  }
}

function updateWalls(dt) {
  for (let i = game.walls.length - 1; i >= 0; i -= 1) {
    game.walls[i].ttl -= dt;
    if (game.walls[i].ttl <= 0 || game.walls[i].hp <= 0) {
      game.walls.splice(i, 1);
    }
  }
}

function updateStorm(dt) {
  const storm = game.storm;
  storm.radius = Math.max(storm.minRadius, storm.radius - storm.shrinkRate * dt);

  const entities = [game.player, ...game.bots];
  for (const unit of entities) {
    if (!unit.alive) continue;
    const d = Math.hypot(unit.x - storm.x, unit.y - storm.y);
    if (d > storm.radius) {
      applyDamage(unit, storm.dps * (dt / 1000));
      if (!unit.alive && unit !== game.player) {
        game.loot.push(makeLoot(unit.x, unit.y));
      }
    }
  }
}

function livingCount() {
  return (game.player.alive ? 1 : 0) + game.bots.filter((b) => b.alive).length;
}

function renderArena() {
  ctx.clearRect(0, 0, WORLD_W, WORLD_H);

  ctx.fillStyle = '#4a8e56';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  for (let x = 0; x <= WORLD_W; x += 62) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, WORLD_H);
    ctx.stroke();
  }
  for (let y = 0; y <= WORLD_H; y += 62) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WORLD_W, y);
    ctx.stroke();
  }

  const storm = game.storm;
  ctx.save();
  ctx.fillStyle = 'rgba(164, 68, 255, 0.24)';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(storm.x, storm.y, storm.radius, 0, TWO_PI);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = 'rgba(212, 120, 255, 0.92)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(storm.x, storm.y, storm.radius, 0, TWO_PI);
  ctx.stroke();

  for (const drop of game.loot) {
    ctx.fillStyle = rarityPalette[drop.rarity];
    ctx.beginPath();
    ctx.arc(drop.x, drop.y, drop.size, 0, TWO_PI);
    ctx.fill();
  }

  for (const wall of game.walls) {
    ctx.fillStyle = '#8d6d4a';
    ctx.fillRect(wall.x - wall.w / 2, wall.y - wall.h / 2, wall.w, wall.h);
    ctx.fillStyle = '#0f1322';
    ctx.fillRect(wall.x - wall.w / 2, wall.y - wall.h / 2 - 6, wall.w * (wall.hp / 65), 3);
  }

  for (const b of game.bots) {
    if (!b.alive) continue;
    ctx.fillStyle = b.rarity === 'rare' ? '#5cb3ff' : '#eceef8';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.size, 0, TWO_PI);
    ctx.fill();
  }

  if (game.player.alive) {
    ctx.fillStyle = '#ffe36d';
    ctx.beginPath();
    ctx.arc(game.player.x, game.player.y, game.player.size, 0, TWO_PI);
    ctx.fill();

    ctx.strokeStyle = '#ffffffbb';
    ctx.beginPath();
    ctx.moveTo(game.player.x, game.player.y);
    ctx.lineTo(mouse.x, mouse.y);
    ctx.stroke();
  }

  for (const bullet of game.bullets) {
    ctx.fillStyle = bullet.color;
    ctx.beginPath();
    ctx.arc(bullet.x, bullet.y, 3, 0, TWO_PI);
    ctx.fill();
  }
}

function renderHud() {
  const p = game.player;
  ctx.fillStyle = 'rgba(9, 14, 24, 0.7)';
  ctx.fillRect(14, 14, 270, 118);

  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px Inter, sans-serif';
  ctx.fillText(`Players Left: ${livingCount()}`, 24, 36);

  ctx.font = '13px Inter, sans-serif';
  ctx.fillText(`Elims: ${p.kills}   Materials: ${p.materials}`, 24, 56);

  const hpWidth = 210;
  ctx.fillStyle = '#2f3b5f';
  ctx.fillRect(24, 67, hpWidth, 10);
  ctx.fillStyle = '#f76363';
  ctx.fillRect(24, 67, hpWidth * Math.max(0, p.hp) / 100, 10);
  ctx.fillStyle = '#8bd0ff';
  ctx.fillRect(24, 81, hpWidth * Math.max(0, p.shield) / 50, 8);

  const active = p.inventory[p.activeSlot];
  const spare = p.inventory[1 - p.activeSlot];
  ctx.fillStyle = '#d8e4ff';
  ctx.fillText(`Slot ${p.activeSlot + 1}: ${active ? active.name : 'Empty'} (${active ? active.ammo : 0})`, 24, 106);
  ctx.fillText(`Other: ${spare ? spare.name : 'Empty'} (${spare ? spare.ammo : 0})`, 24, 124);

  if (!p.alive || livingCount() === 1) {
    ctx.fillStyle = 'rgba(7, 10, 18, 0.76)';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 48px Inter, sans-serif';
    const won = p.alive && livingCount() === 1;
    ctx.fillText(won ? 'Victory Royale!' : 'Eliminated', WORLD_W / 2, WORLD_H / 2 - 20);
    ctx.font = '20px Inter, sans-serif';
    ctx.fillText(`Elims: ${p.kills} | Press Restart`, WORLD_W / 2, WORLD_H / 2 + 20);
    ctx.textAlign = 'start';

    game.running = false;
    restartButton.disabled = false;
    startButton.disabled = false;
  }
}

let lastTime = 0;
function loop(now) {
  if (!game) return;

  const dt = Math.min(34, now - lastTime || 16.67);
  lastTime = now;

  if (game.running) {
    movePlayer();
    moveBots(dt, now);
    updateBullets(dt);
    updateWalls(dt);
    updateStorm(dt);
    pickupLoot();
    game.time += dt;
  }

  renderArena();
  renderHud();
  frameHandle = requestAnimationFrame(loop);
}

function boot() {
  if (frameHandle) cancelAnimationFrame(frameHandle);
  game = createGame();
  lastTime = performance.now();
  feed.textContent = '';
  addFeed('Bus launching. Reach the safe zone and outlast everyone.');
  restartButton.disabled = true;
  startButton.disabled = true;
  frameHandle = requestAnimationFrame(loop);
}

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  keys.add(key);

  if (key === 'b' && game?.running) {
    createWall();
  }

  if (key === '1') game.player.activeSlot = 0;
  if (key === '2') game.player.activeSlot = 1;
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((e.clientX - rect.left) / rect.width) * WORLD_W;
  mouse.y = ((e.clientY - rect.top) / rect.height) * WORLD_H;
});
canvas.addEventListener('mousedown', () => {
  mouse.down = true;
});
window.addEventListener('mouseup', () => {
  mouse.down = false;
});

startButton.addEventListener('click', boot);
restartButton.addEventListener('click', boot);

ctx.fillStyle = '#fff';
ctx.font = 'bold 34px Inter, sans-serif';
ctx.fillText('Storm Royale', WORLD_W / 2 - 120, WORLD_H / 2 - 10);
ctx.font = '18px Inter, sans-serif';
ctx.fillText('Press "Drop In" to start.', WORLD_W / 2 - 95, WORLD_H / 2 + 30);
