# 💬 Offline Messenger

A WhatsApp-like messaging application that works entirely on your local network — **no cloud, no internet required**. Perfect for home/office networks.

## Features

- **Real-time messaging** via WebSocket (Socket.io)
- **Direct messages** between users
- **Group chats** with multiple members
- **Emoji picker** for quick emoji insertion
- **File & photo sharing** with preview
- **User profiles** with avatar support
- **Online/offline status** indicators
- **Responsive design** — works on desktop and mobile
- **SQLite database** — zero external dependencies
- **Docker ready** — deploy in seconds

## Quick Start (Docker)

```bash
# Build and start the container
docker-compose up -d --build

# Access at http://localhost:3100
```

## Portainer Stack Deployment

### Prerequisites

Create a Docker volume for persistent data:

```bash
docker volume create messenger-data
```

### Deploy via Portainer (Zero Config)

No environment variables are required — the app works out of the box with sensible defaults. `SESSION_SECRET` is auto-generated on first startup and persisted across restarts.

1. In Portainer, go to **Stacks** → **Add stack**
2. Name it `offline-messenger`
3. Choose **Git Repository** as the build source
4. Enter the repository URL: `https://github.com/cristianbisca/OfflineMessenger`
5. Set Build context to `.` and Docker compose file to `docker-compose.yml`
6. Click **Deploy the stack**
7. Access at `http://<your-host-ip>:3100`

### Optional Environment Variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3100` | Server port (uses `network_mode: host`) |
| `SESSION_SECRET` | Auto-generated | Session encryption secret. If not set, a random key is generated on first start and saved to `/app/data/.session_secret`. Override this only if you need a specific value. |
| `MAX_FILE_SIZE` | `52428800` | Max upload size in bytes (default 50MB) |

### Deploy via Web Editor

Copy the following into Portainer's Web Editor:

```yaml
version: "3"

services:
  offline-messenger:
    build: .
    container_name: offline-messenger
    network_mode: host
    environment:
      - NODE_ENV=production
      - PORT=${PORT:-3100}
      - MAX_FILE_SIZE=${MAX_FILE_SIZE:-52428800}
    volumes:
      - messenger-data:/app/data
    restart: unless-stopped

volumes:
  messenger-data:
    external: true
```

## Local Development

```bash
# Install backend dependencies
npm install

# Install frontend dependencies
cd client && npm install && cd ..

# Build frontend
cd client && npm run build && cd ..

# Start server
npm start
```

For hot-reload development:

```bash
# Terminal 1 - Backend
npm run dev

# Terminal 2 - Frontend
cd client && npm start
```

## Configuration

| Environment Variable | Default | Description |
|---|---|---|
| `PORT` | `3100` | Server port |
| `SESSION_SECRET` | Auto-generated | Session encryption secret (persisted in `/app/data/.session_secret`) |
| `MAX_FILE_SIZE` | `52428800` | Max upload size in bytes (50MB) |
| `DB_PATH` | `./data/messenger.db` | SQLite database path |

## Architecture

```
+---------------------------------------------------+
│              Browser (React SPA)                   │
│  +---------------------------------------------+   │
│  │         Socket.io Client (WebSocket)        │   │
│  +------------------------+----------------------+   │
│                           │ HTTP + WS               │
+---------------------------+--------------------------+
                            │
+---------------------------v--------------------------+
│              Express.js + Socket.io Server           │
│  +--------------+  +----------------------------+    │
│  │   REST API   │  │       WebSocket Events     │    │
│  +------+-------+  +-------------+--------------+    │
│         |                          |                  │
│  +------v--------------------------v----------------+ │
│  │               SQLite Database                    │ │
│  │            + Local File Storage                  │ │
│  +--------------------------------------------------+ │
+--------------------------------------------------------+
```

## API Endpoints

### Auth
- `POST /api/auth/register` — Create account
- `POST /api/auth/login` — Login
- `GET /api/auth/me` — Get current user
- `POST /api/auth/logout` — Logout

### Users
- `GET /api/users` — List all users
- `PUT /api/users/profile` — Update profile/avatar
- `PUT /api/users/password` — Change password

### Conversations
- `GET /api/conversations` — List user conversations
- `POST /api/conversations` — Create direct or group conversation

### Messages
- `GET /api/conversations/:id/messages` — Get messages
- `POST /api/conversations/:id/messages` — Send text or file message

### Health
- `GET /api/health` — Health check endpoint

## WebSocket Events

| Event | Direction | Description |
|---|---|---|
| `authenticate` | Client→Server | Authenticate socket with userId |
| `new_message` | Server→Client | New message received |
| `user_typing` | Server→Client | User typing indicator |
| `user_status` | Server→Client | User online/offline status |
| `group_created` | Server→Client | New group chat created |

## Data Persistence

All data is stored in the `messenger-data` Docker volume (`/app/data` inside container):
- `messenger.db` — SQLite database (users, conversations, messages)
- `uploads/` — Shared files and images
- `avatars/` — User profile pictures
- `.session_secret` — Auto-generated session secret (if not set via env var)

## Docker Build Notes

The frontend is pre-built before deployment (`client/build/` is included in the repository). The Dockerfile uses a single-stage build that only installs production backend dependencies and copies the ready-to-serve frontend. This eliminates build-time dependencies and reduces image build time significantly.

To rebuild the frontend after making changes:
```bash
cd client && npm install && npm run build && cd ..
```

## License

MIT