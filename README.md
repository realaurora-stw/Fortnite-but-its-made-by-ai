# 🎮 Fortnite Game Server

A server-side implementation of a Fortnite-style battle royale game built with Node.js, Express, and Socket.IO.

## 🚀 Features

- **Real-time Multiplayer**: Support for multiple players with Socket.IO
- **AI Bots**: Intelligent bot system with pathfinding and combat
- **Battle Royale Mode**: Storm/zone system that shrinks over time
- **Weapon System**: Multiple weapons with different stats and mechanics
- **Server-side Game Logic**: All game state managed on the server
- **REST API**: HTTP endpoints for game state and player data

## 🛠️ Installation

### **Quick Start (Windows)**
1. **Double-click `install-dependencies.bat`** to install all dependencies
2. **Double-click `start-server.bat`** to start the server
3. **Open your browser** to `http://localhost:3067`

### **Manual Installation**
1. **Install Node.js** (version 14 or higher)

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Start the server**:
   ```bash
   node s.js
   ```

   Or for development with auto-restart:
   ```bash
   npm run dev
   ```

## 🌐 Usage

1. **Start the server** (runs on port 3067):
   ```bash
   node s.js
   ```

2. **Open your browser** and go to:
   ```
   http://localhost:3067
   ```

3. **Play the game**:
   - Click "PLAY" to connect to the server
   - Use WASD to move, mouse to look around
   - Left click to shoot
   - Survive the storm and eliminate other players!

## 🎯 Game Modes

- **Battle Royale**: 100 players (including bots) fight to be the last one standing
- **Creative**: Build and create your own maps
- **Competitive**: Ranked matches with skill-based matchmaking

## 🤖 Bot System

The server includes an advanced AI system:
- **Patrol**: Bots roam the map looking for players
- **Chase**: Bots pursue nearby players
- **Attack**: Bots engage in combat when in range
- **Flee**: Bots retreat when low on health

## 🔧 API Endpoints

- `GET /api/gameState` - Get current game state
- `GET /api/players` - Get all players
- `GET /api/bots` - Get all bots

## 🎮 Controls

- **WASD** - Move
- **Mouse** - Look around
- **Left Click** - Shoot
- **Right Click** - Aim
- **Space** - Jump
- **Shift** - Run
- **Tab** - Open map
- **1-3** - Switch weapons

## 🏗️ Architecture

### Server Components

- **GameServer Class**: Main game state management
- **Player Management**: Handle player connections and data
- **Bot AI System**: Intelligent bot behavior
- **Bullet Physics**: Server-side projectile simulation
- **Zone System**: Storm/zone mechanics
- **Socket.IO**: Real-time communication

### Client Components

- **WebGL Renderer**: 3D graphics rendering
- **Input System**: Keyboard and mouse handling
- **Socket Client**: Communication with server
- **UI System**: HUD and menus

## 🔄 Game Loop

1. **Server Update** (60 FPS):
   - Update bot AI
   - Process bullet physics
   - Update zone/storm
   - Broadcast game state

2. **Client Update** (60 FPS):
   - Render 3D graphics
   - Handle input
   - Send player data to server
   - Receive server updates

## 🎨 Graphics

- **WebGL 3D Rendering**: High-performance 3D graphics
- **Terrain System**: Procedurally generated landscapes
- **Character Models**: Detailed 3D character meshes
- **Weapon Models**: Realistic weapon representations
- **Particle Effects**: Muzzle flashes, impacts, trails

## 🚀 Performance

- **60 FPS Game Loop**: Smooth gameplay
- **Efficient Networking**: Optimized data transmission
- **Smart Culling**: Only render visible objects
- **LOD System**: Level-of-detail for distant objects

## 🛡️ Security

- **Server-side Validation**: All game logic on server
- **Anti-cheat**: Server validates all actions
- **Rate Limiting**: Prevent spam attacks
- **Input Sanitization**: Clean all user input

## 🔧 Configuration

Edit `s.js` to modify:
- Server port (default: 3067)
- Game settings (zone size, bot count, etc.)
- Weapon stats and mechanics
- Bot AI behavior

## 📝 Development

To contribute or modify:

1. **Fork the repository**
2. **Make your changes**
3. **Test thoroughly**
4. **Submit a pull request**

## 🐛 Troubleshooting

**Server won't start?**
- Check if port 3067 is available
- Ensure Node.js is installed
- Run `npm install` to install dependencies

**Game won't connect?**
- Make sure server is running
- Check browser console for errors
- Verify Socket.IO connection

**Performance issues?**
- Reduce bot count in server settings
- Lower graphics quality in browser
- Check server resources

## 📄 License

MIT License - feel free to use and modify!

## 🤝 Contributing

Contributions welcome! Please read the contributing guidelines and submit pull requests for any improvements.

---

**Enjoy your Fortnite server! 🎮**
