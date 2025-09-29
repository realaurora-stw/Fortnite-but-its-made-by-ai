const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');

// Game Server Setup
const app = express();
const server = http.createServer(app);

// Increase max listeners to prevent memory leak warnings
server.setMaxListeners(20);

const io = socketIo(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const PORT = 3067;

// Game State Management
class GameServer {
  constructor() {
    this.players = new Map(); // socketId -> player data
    this.bots = new Map(); // botId -> bot data
    this.bullets = [];
    this.builds = new Map(); // buildId -> build data
    this.gameState = 'lobby'; // lobby, matchmaking, playing, ended
    this.gameMode = 'battle-royale';
    this.zone = {
      center: { x: 0, y: 0, z: 0 },
      radius: 1000,
      shrinkTo: 50,
      startedAt: 5.0,
      duration: 420.0,
      dmgPerSec: 6.0
    };
    this.worldSize = 2000;
    this.lastUpdate = Date.now();
    
    // Matchmaking system
    this.matchmakingPlayers = new Set(); // Players waiting for match
    this.matchStartTimer = null;
    this.matchStartTime = null;
    this.minPlayersToStart = 1; // Minimum players needed to start (allow solo with bots)
    this.maxPlayers = 100; // Maximum players per match
    this.matchWaitTime = 10; // Seconds to wait for match
    
    // Username generation
    this.usernameAdjectives = [
      'Epic', 'Legendary', 'Mystic', 'Shadow', 'Storm', 'Fire', 'Ice', 'Thunder',
      'Lightning', 'Dark', 'Bright', 'Swift', 'Steel', 'Golden', 'Silver', 'Crystal',
      'Diamond', 'Ruby', 'Sapphire', 'Emerald', 'Amber', 'Crimson', 'Azure', 'Violet'
    ];
    this.usernameNouns = [
      'Warrior', 'Hunter', 'Assassin', 'Ninja', 'Soldier', 'Commando', 'Ranger',
      'Scout', 'Guardian', 'Defender', 'Champion', 'Hero', 'Legend', 'Master',
      'Elite', 'Pro', 'Ace', 'Star', 'Phoenix', 'Dragon', 'Tiger', 'Wolf', 'Eagle'
    ];
    this.usedUsernames = new Set();
    
    // Game loop
    this.gameLoop = setInterval(() => this.update(), 1000/60); // 60 FPS
  }

  generateRandomUsername() {
    let username;
    let attempts = 0;
    do {
      const adjective = this.usernameAdjectives[Math.floor(Math.random() * this.usernameAdjectives.length)];
      const noun = this.usernameNouns[Math.floor(Math.random() * this.usernameNouns.length)];
      const number = Math.floor(Math.random() * 999) + 1;
      username = `${adjective}${noun}${number}`;
      attempts++;
    } while (this.usedUsernames.has(username) && attempts < 100);
    
    this.usedUsernames.add(username);
    return username;
  }

  addPlayer(socketId, playerData) {
    const username = this.generateRandomUsername();
    const player = {
      id: socketId,
      name: username,
      position: { x: 0, y: 0, z: 0 },
      rotation: { yaw: 0, pitch: 0 },
      health: 100,
      armor: 0,
      weapons: [],
      currentWeapon: 0,
      ammo: [],
      isAlive: true,
      kills: 0,
      deaths: 0,
      lastUpdate: Date.now(),
      isInMatchmaking: false
    };
    
    this.players.set(socketId, player);
    this.spawnPlayer(socketId);
    return player;
  }

  removePlayer(socketId) {
    const player = this.players.get(socketId);
    if (player) {
      this.matchmakingPlayers.delete(socketId);
      this.usedUsernames.delete(player.name);
    }
    this.players.delete(socketId);
  }

  joinMatchmaking(socketId) {
    let player = this.players.get(socketId);
    // If the player record is missing (e.g., reconnect), auto-create it
    if (!player) {
      player = this.addPlayer(socketId, { name: `Player_${socketId.substring(0, 6)}` });
    }

    // Always allow joining matchmaking. If not already in matchmaking, transition into it.
    player.isInMatchmaking = true;
    this.matchmakingPlayers.add(socketId);

    if (this.gameState !== 'matchmaking') {
      // If we're currently playing, perform a soft reset of transient entities
      if (this.gameState === 'playing') {
        this.bullets = [];
        // Do not clear players; they'll be respawned on match start
        // Clear bots so a fresh set is spawned for the next match
        this.bots.clear();
      }
      this.startMatchmaking();
    }

    return true;
  }

  startMatchmaking() {
    this.gameState = 'matchmaking';
    this.matchStartTime = Date.now();
    
    // Notify all players that matchmaking has started
    io.emit('matchmakingStarted', {
      playersInQueue: this.matchmakingPlayers.size,
      timeRemaining: this.matchWaitTime,
      scheduledStartAt: this.matchStartTime + this.matchWaitTime * 1000
    });

    // Start the match timer
    this.matchStartTimer = setTimeout(() => {
      this.startMatch();
    }, this.matchWaitTime * 1000);
  }

  startMatch() {
    if (this.matchStartTimer) {
      clearTimeout(this.matchStartTimer);
      this.matchStartTimer = null;
    }

    // Proceed to start the match regardless of player count (bots will fill)

    // Start the match
    this.gameState = 'playing';
    this.gameStartTime = Date.now();
    
    // Spawn all matchmaking players
    this.matchmakingPlayers.forEach(socketId => {
      const player = this.players.get(socketId);
      if (player) {
        player.isInMatchmaking = false;
        this.spawnPlayer(socketId);
      }
    });

    // Spawn bots to fill remaining slots
    const totalPlayers = this.matchmakingPlayers.size;
    const botCount = Math.min(this.maxPlayers - totalPlayers, 50); // Max 50 bots
    this.spawnBots(botCount);
    
    // Clear matchmaking
    this.matchmakingPlayers.clear();
    
    io.emit('gameStarted', {
      gameMode: this.gameMode,
      playerCount: totalPlayers,
      botCount: botCount,
      totalPlayers: totalPlayers + botCount
    });
  }

  getMatchmakingStatus() {
    const timeRemaining = this.matchStartTime ? 
      Math.max(0, this.matchWaitTime - (Date.now() - this.matchStartTime) / 1000) : 0;
    
    return {
      gameState: this.gameState,
      playersInQueue: this.matchmakingPlayers.size,
      timeRemaining: Math.floor(timeRemaining),
      minPlayers: this.minPlayersToStart,
      maxPlayers: this.maxPlayers,
      scheduledStartAt: this.matchStartTime ? this.matchStartTime + this.matchWaitTime * 1000 : null
    };
  }

  spawnPlayer(socketId) {
    const player = this.players.get(socketId);
    if (!player) return;

    // Random spawn position
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * 200 + 100;
    player.position.x = Math.cos(angle) * distance;
    player.position.z = Math.sin(angle) * distance;
    player.position.y = 50; // Ground level
    player.health = 100;
    player.isAlive = true;
  }

  spawnBots(count) {
    for (let i = 0; i < count; i++) {
      const botId = `bot_${Date.now()}_${i}`;
      const bot = {
        id: botId,
        name: `Bot_${i + 1}`,
        position: { x: 0, y: 0, z: 0 },
        rotation: { yaw: 0, pitch: 0 },
        health: 100,
        armor: 0,
        weapons: [],
        currentWeapon: 0,
        ammo: [],
        isAlive: true,
        kills: 0,
        deaths: 0,
        lastUpdate: Date.now(),
        isBot: true,
        ai: {
          target: null,
          state: 'patrol', // patrol, chase, attack, flee
          lastAction: Date.now(),
          path: []
        }
      };
      
      this.spawnBot(botId);
      this.bots.set(botId, bot);
    }
  }

  spawnBot(botId) {
    const bot = this.bots.get(botId);
    if (!bot) return;

    // Random spawn position
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.random() * 200 + 100;
    bot.position.x = Math.cos(angle) * distance;
    bot.position.z = Math.sin(angle) * distance;
    bot.position.y = 50;
    bot.health = 100;
    bot.isAlive = true;
  }

  update() {
    const now = Date.now();
    const deltaTime = (now - this.lastUpdate) / 1000;
    this.lastUpdate = now;

    // Update matchmaking status
    if (this.gameState === 'matchmaking') {
      this.updateMatchmaking();
    }

    // Update bots AI
    this.updateBots(deltaTime);
    
    // Update bullets
    this.updateBullets(deltaTime);
    
    // Update zone
    this.updateZone(deltaTime);
    
    // Broadcast game state to all clients
    this.broadcastGameState();
  }

  updateMatchmaking() {
    // Send periodic matchmaking updates
    if (this.matchStartTime) {
      const timeRemaining = Math.max(0, this.matchWaitTime - (Date.now() - this.matchStartTime) / 1000);
      
      // Send update every second
      if (Math.floor(timeRemaining) !== this.lastMatchmakingUpdate) {
        this.lastMatchmakingUpdate = Math.floor(timeRemaining);
        io.emit('matchmakingUpdate', {
          playersInQueue: this.matchmakingPlayers.size,
          timeRemaining: Math.floor(timeRemaining),
          minPlayers: this.minPlayersToStart,
          scheduledStartAt: this.matchStartTime + this.matchWaitTime * 1000
        });
      }
    }
  }

  updateBots(deltaTime) {
    this.bots.forEach((bot, botId) => {
      if (!bot.isAlive) return;

      // Simple AI: move towards nearest player
      let nearestPlayer = null;
      let nearestDistance = Infinity;

      this.players.forEach(player => {
        if (!player.isAlive) return;
        
        const distance = this.getDistance(bot.position, player.position);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestPlayer = player;
        }
      });

      if (nearestPlayer && nearestDistance < 500) {
        // Move towards player
        const dx = nearestPlayer.position.x - bot.position.x;
        const dz = nearestPlayer.position.z - bot.position.z;
        const distance = Math.sqrt(dx * dx + dz * dz);
        
        if (distance > 0) {
          const moveSpeed = 5; // units per second
          bot.position.x += (dx / distance) * moveSpeed * deltaTime;
          bot.position.z += (dz / distance) * moveSpeed * deltaTime;
          bot.rotation.yaw = Math.atan2(dz, dx);
        }

        // Attack if close enough
        if (distance < 50) {
          this.botAttack(botId, nearestPlayer);
        }
      }
    });
  }

  updateBullets(deltaTime) {
    this.bullets = this.bullets.filter(bullet => {
      bullet.position.x += bullet.velocity.x * deltaTime;
      bullet.position.y += bullet.velocity.y * deltaTime;
      bullet.position.z += bullet.velocity.z * deltaTime;
      
      // Apply gravity
      bullet.velocity.y -= 9.8 * deltaTime;
      
      // Check for hits
      const hit = this.checkBulletHit(bullet);
      if (hit) {
        this.handleBulletHit(bullet, hit);
        return false; // Remove bullet
      }
      
      // Remove bullet if it hits ground or goes too far
      return bullet.position.y > 0 && bullet.life > 0;
    });
  }

  updateZone(deltaTime) {
    const gameTime = (Date.now() - this.gameStartTime) / 1000;
    
    if (gameTime > this.zone.startedAt) {
      const shrinkProgress = Math.min((gameTime - this.zone.startedAt) / this.zone.duration, 1);
      this.zone.radius = this.zone.radius * (1 - shrinkProgress) + this.zone.shrinkTo * shrinkProgress;
      
      // Damage players outside zone
      this.players.forEach(player => {
        if (!player.isAlive) return;
        
        const distance = this.getDistance(player.position, this.zone.center);
        if (distance > this.zone.radius) {
          player.health -= this.zone.dmgPerSec * deltaTime;
          if (player.health <= 0) {
            this.killPlayer(player.id);
          }
        }
      });
    }
  }

  checkBulletHit(bullet) {
    // Check hits against players
    for (const [socketId, player] of this.players) {
      if (!player.isAlive) continue;
      
      const distance = this.getDistance(bullet.position, player.position);
      if (distance < 1.0) { // Hit radius
        return { type: 'player', target: player, socketId };
      }
    }
    
    // Check hits against bots
    for (const [botId, bot] of this.bots) {
      if (!bot.isAlive) continue;
      
      const distance = this.getDistance(bullet.position, bot.position);
      if (distance < 1.0) {
        return { type: 'bot', target: bot, botId };
      }
    }
    
    return null;
  }

  handleBulletHit(bullet, hit) {
    if (hit.type === 'player') {
      hit.target.health -= bullet.damage;
      if (hit.target.health <= 0) {
        // Determine killer details from bullet owner
        let killerType = 'unknown';
        let killerName = 'Unknown';
        let killerId = bullet.owner;
        if (this.players.has(bullet.owner)) {
          killerType = 'player';
          killerName = this.players.get(bullet.owner).name;
        } else if (this.bots.has(bullet.owner)) {
          killerType = 'bot';
          killerName = this.bots.get(bullet.owner).name;
        }
        this.killPlayer(hit.socketId, { killerId, killerName, killerType });
      }
    } else if (hit.type === 'bot') {
      hit.target.health -= bullet.damage;
      if (hit.target.health <= 0) {
        this.killBot(hit.botId);
      }
    }
  }

  killPlayer(socketId, killer) {
    const player = this.players.get(socketId);
    if (player) {
      player.isAlive = false;
      player.deaths++;
      
      // Notify all clients
      io.emit('playerEliminated', {
        playerId: socketId,
        playerName: player.name,
        killerId: killer && killer.killerId ? killer.killerId : null,
        killerName: killer && killer.killerName ? killer.killerName : null,
        killerType: killer && killer.killerType ? killer.killerType : null
      });
    }
  }

  killBot(botId) {
    const bot = this.bots.get(botId);
    if (bot) {
      bot.isAlive = false;
      bot.deaths++;
      
      // Notify all clients
      io.emit('botEliminated', {
        botId: botId,
        botName: bot.name
      });
    }
  }

  getDistance(pos1, pos2) {
    const dx = pos1.x - pos2.x;
    const dy = pos1.y - pos2.y;
    const dz = pos1.z - pos2.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  botAttack(botId, target) {
    const bot = this.bots.get(botId);
    if (!bot || !bot.isAlive) return;

    // Create bullet from bot
    const bullet = {
      id: `bullet_${Date.now()}_${Math.random()}`,
      position: { ...bot.position },
      velocity: {
        x: (target.position.x - bot.position.x) * 0.1,
        y: 0,
        z: (target.position.z - bot.position.z) * 0.1
      },
      damage: 25,
      owner: botId,
      life: 3.0
    };
    
    this.bullets.push(bullet);
    
    // Notify all clients about bot shot
    io.emit('bulletFired', bullet);
  }

  addWeapon(playerId, weaponType) {
    const player = this.players.get(playerId);
    if (player) {
      const weapon = {
        type: weaponType,
        ammo: 30,
        damage: 30,
        range: 200
      };
      player.weapons.push(weapon);
    }
  }

  respawnPlayer(socketId) {
    const player = this.players.get(socketId);
    if (player) {
      player.isAlive = true;
      player.health = 100;
      this.spawnPlayer(socketId);
    }
  }

  getPlayerStats() {
    const stats = {
      totalPlayers: this.players.size,
      alivePlayers: Array.from(this.players.values()).filter(p => p.isAlive).length,
      totalBots: this.bots.size,
      aliveBots: Array.from(this.bots.values()).filter(b => b.isAlive).length,
      gameTime: this.gameStartTime ? (Date.now() - this.gameStartTime) / 1000 : 0
    };
    return stats;
  }

  cleanup() {
    // Clear all timers
    if (this.gameLoop) {
      clearInterval(this.gameLoop);
      this.gameLoop = null;
    }
    
    if (this.matchStartTimer) {
      clearTimeout(this.matchStartTimer);
      this.matchStartTimer = null;
    }
    
    // Clear all data
    this.players.clear();
    this.bots.clear();
    this.bullets = [];
    this.matchmakingPlayers.clear();
    
    console.log('🧹 Game server cleaned up');
  }

  broadcastGameState() {
    const gameState = {
      players: Array.from(this.players.values()),
      bots: Array.from(this.bots.values()),
      bullets: this.bullets,
      builds: Array.from(this.builds.values()),
      zone: this.zone,
      gameState: this.gameState,
      gameMode: this.gameMode
    };
    
    io.emit('gameState', gameState);
  }

  startGame() {
    this.gameState = 'playing';
    this.gameStartTime = Date.now();
    this.spawnBots(50); // Spawn 50 bots for battle royale
    
    io.emit('gameStarted', {
      gameMode: this.gameMode,
      playerCount: this.players.size,
      botCount: this.bots.size
    });
  }

  endGame() {
    this.gameState = 'ended';
    
    // Find winner
    let winner = null;
    this.players.forEach(player => {
      if (player.isAlive) {
        winner = player;
      }
    });
    
    io.emit('gameEnded', {
      winner: winner,
      finalStats: {
        players: Array.from(this.players.values()),
        bots: Array.from(this.bots.values())
      }
    });
  }
}

// Initialize game server
const gameServer = new GameServer();

// Socket.IO connection handling
io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);
  
  // Add player to game
  const player = gameServer.addPlayer(socket.id, { name: `Player_${socket.id.substring(0, 6)}` });
  
  // Send initial game state
  socket.emit('gameState', {
    players: Array.from(gameServer.players.values()),
    bots: Array.from(gameServer.bots.values()),
    bullets: gameServer.bullets,
    zone: gameServer.zone,
    gameState: gameServer.gameState,
    gameMode: gameServer.gameMode
  });

  // Handle player movement
  socket.on('playerMove', (data) => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isAlive) {
      player.position = data.position;
      player.rotation = data.rotation;
      player.lastUpdate = Date.now();
    }
  });

  // Handle shooting
  socket.on('shoot', (data) => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isAlive) {
      const bullet = {
        id: `bullet_${Date.now()}_${Math.random()}`,
        position: { ...data.position },
        velocity: { ...data.velocity },
        damage: data.damage || 30,
        owner: socket.id,
        life: 5.0 // 5 seconds max life
      };
      
      gameServer.bullets.push(bullet);
      
      // Notify all clients about the shot
      io.emit('bulletFired', bullet);
    }
  });

  // Handle game mode selection
  socket.on('selectGameMode', (gameMode) => {
    gameServer.gameMode = gameMode;
    io.emit('gameModeSelected', gameMode);
  });

  // Handle join matchmaking request
  socket.on('joinMatchmaking', () => {
    const success = gameServer.joinMatchmaking(socket.id);
    if (success) {
      socket.emit('matchmakingJoined', {
        status: gameServer.getMatchmakingStatus()
      });
    } else {
      socket.emit('matchmakingError', {
        message: 'Cannot join matchmaking at this time'
      });
    }
  });

  // Handle leave matchmaking request
  socket.on('leaveMatchmaking', () => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isInMatchmaking) {
      player.isInMatchmaking = false;
      gameServer.matchmakingPlayers.delete(socket.id);
      socket.emit('matchmakingLeft');

      // If no one is left in queue, cancel matchmaking cleanly
      if (gameServer.gameState === 'matchmaking' && gameServer.matchmakingPlayers.size === 0) {
        if (gameServer.matchStartTimer) {
          clearTimeout(gameServer.matchStartTimer);
          gameServer.matchStartTimer = null;
        }
        gameServer.matchStartTime = null;
        gameServer.gameState = 'lobby';
        io.emit('matchmakingCancelled', { reason: 'Queue empty' });
      }
    }
  });

  // Handle get matchmaking status
  socket.on('getMatchmakingStatus', () => {
    socket.emit('matchmakingStatus', gameServer.getMatchmakingStatus());
  });

  // Handle building placement
  socket.on('placeBuild', (buildData) => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isAlive) {
      // Validate build placement (basic checks)
      if (buildData && buildData.type && buildData.position) {
        // Add server timestamp and ensure unique ID
        buildData.id = `build_${Date.now()}_${socket.id}_${Math.random()}`;
        buildData.owner = socket.id;
        buildData.timestamp = Date.now();
        
        // Store build on server
        gameServer.builds.set(buildData.id, buildData);
        
        // Broadcast to all clients
        io.emit('buildPlaced', buildData);
      }
    }
  });

  // Handle building destruction
  socket.on('destroyBuild', (data) => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isAlive && data.buildId) {
      const build = gameServer.builds.get(data.buildId);
      if (build) {
        gameServer.builds.delete(data.buildId);
        
        // Broadcast destruction to all clients
        io.emit('buildDestroyed', {
          buildId: data.buildId,
          position: data.position,
          destroyedBy: socket.id
        });
      }
    }
  });

  // Handle building damage
  socket.on('damageBuild', (data) => {
    const player = gameServer.players.get(socket.id);
    if (player && player.isAlive && data.buildId && data.damage) {
      const build = gameServer.builds.get(data.buildId);
      if (build) {
        build.health -= data.damage;
        
        if (build.health <= 0) {
          // Building destroyed
          gameServer.builds.delete(data.buildId);
          io.emit('buildDestroyed', {
            buildId: data.buildId,
            position: build.position,
            destroyedBy: socket.id
          });
        } else {
          // Building damaged but not destroyed
          io.emit('buildDamaged', {
            buildId: data.buildId,
            health: build.health,
            maxHealth: build.maxHealth,
            damagedBy: socket.id
          });
        }
      }
    }
  });

  // Handle disconnect
  socket.on('disconnect', () => {
    console.log(`Player disconnected: ${socket.id}`);
    const wasInQueue = gameServer.matchmakingPlayers.has(socket.id);
    gameServer.removePlayer(socket.id);
    // If we were in matchmaking and this was the last player, cancel it
    if (gameServer.gameState === 'matchmaking' && gameServer.matchmakingPlayers.size === 0) {
      if (gameServer.matchStartTimer) {
        clearTimeout(gameServer.matchStartTimer);
        gameServer.matchStartTimer = null;
      }
      gameServer.matchStartTime = null;
      gameServer.gameState = 'lobby';
      io.emit('matchmakingCancelled', { reason: 'Queue empty' });
    }
  });
});

// Middleware to parse JSON bodies
app.use(express.json());

// Serve static files
app.use(express.static(path.join(__dirname)));

// Serve fortnite.html at root route
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'fortnite.html'));
});

// API Routes
app.get('/api/gameState', (req, res) => {
  res.json({
    players: Array.from(gameServer.players.values()),
    bots: Array.from(gameServer.bots.values()),
    gameState: gameServer.gameState,
    gameMode: gameServer.gameMode
  });
});

app.get('/api/players', (req, res) => {
  res.json(Array.from(gameServer.players.values()));
});

app.get('/api/bots', (req, res) => {
  res.json(Array.from(gameServer.bots.values()));
});

app.get('/api/stats', (req, res) => {
  res.json(gameServer.getPlayerStats());
});

app.post('/api/respawn/:playerId', (req, res) => {
  const playerId = req.params.playerId;
  gameServer.respawnPlayer(playerId);
  res.json({ success: true, message: 'Player respawned' });
});

app.post('/api/addBot', (req, res) => {
  const count = req.body.count || 1;
  gameServer.spawnBots(count);
  res.json({ success: true, message: `Added ${count} bots` });
});

app.post('/api/removeBot/:botId', (req, res) => {
  const botId = req.params.botId;
  gameServer.bots.delete(botId);
  res.json({ success: true, message: 'Bot removed' });
});

app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'healthy', 
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    players: gameServer.players.size,
    bots: gameServer.bots.size
  });
});

app.get('/api/matchmaking', (req, res) => {
  res.json(gameServer.getMatchmakingStatus());
});

app.post('/api/report', (req, res) => {
    const { player, reason } = req.body;
    console.log(`Player reported: ${player}, Reason: ${reason}`);
    res.json({ success: true, message: 'Player reported successfully' });
});

app.get('/api/players/online', (req, res) => {
  const onlinePlayers = Array.from(gameServer.players.values()).map(player => ({
    id: player.id,
    name: player.name,
    isInMatchmaking: player.isInMatchmaking,
    isAlive: player.isAlive
  }));
  res.json(onlinePlayers);
});

// Start server
server.listen(PORT, () => {
  console.log(`🎮 Fortnite Game Server running on port ${PORT}`);
  console.log(`🌐 Web interface: http://localhost:${PORT}`);
  console.log(`🔌 Socket.IO ready for connections`);
});

// Graceful shutdown
let isShuttingDown = false;

function shutdown() {
  if (isShuttingDown) return; // Prevent multiple shutdown attempts
  isShuttingDown = true;
  
  console.log('\n🛑 Shutting down game server...');
  
  // Cleanup game server
  gameServer.cleanup();
  
  // Close server
  server.close(() => {
    console.log('✅ Server closed');
    process.exit(0);
  });
  
  // Force exit after 3 seconds if graceful shutdown fails
  setTimeout(() => {
    console.log('⚠️ Forcing exit...');
    process.exit(1);
  }, 3000);
}

process.on('SIGTERM', shutdown);

// Force-quit immediately on Ctrl+C (SIGINT)
process.on('SIGINT', () => {
  console.log('\n🧨 Force exit on Ctrl+C (no graceful shutdown)');
  // Exit immediately with 130 (conventional exit code for SIGINT)
  process.exit(130);
});

// Handle Windows Ctrl+Break (SIGBREAK) as immediate exit too
process.on('SIGBREAK', () => {
  console.log('\n🧨 Force exit on Ctrl+Break (no graceful shutdown)');
  process.exit(130);
});
