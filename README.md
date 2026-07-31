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

### Raspberry Pi / Portainer Deployment

1. In Portainer, go to **Stacks** → **Add stack**
2. Name it `offline-messenger`
3. Choose **Git Repository** or **Web Editor**
4. Paste the `docker-compose.yml` content (or point to your repo)
5. Set resource limits if needed:
   ```yaml
   deploy:
     resources:
       limits:
         memory: 512M
   ```
6. Click **Deploy the stack**
7. Access at `http://<your-pi-ip>:3100`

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
| `MAX_FILE_SIZE` | `10485760` | Max upload size in bytes (10MB) |
| `DB_PATH` | `./data/messenger.db` | SQLite database path |

## Architecture

```
┌─────────────────────────────────────┐
│         Browser (React SPA)          │
│  ┌───────────────────────────────┐   │
│  │  Socket.io Client (WebSocket) │   │
│  └──────────────┬────────────────┘   │
│                 │ HTTP + WS           │
└─────────────────┼─────────────────────┘
                  │
┌─────────────────▼─────────────────────┐
│      Express.js + Socket.io Server    │
│  ┌──────────┐  ┌──────────────────┐   │
│  │ REST API │  │ WebSocket Events │   │
│  └────┬─────┘  └────────┬─────────┘   │
│       │                  │             │
│  ┌────▼──────────────────▼─────────┐   │
│  │        SQLite Database          │   │
│  │    + Local File Storage         │   │
│  └─────────────────────────────────┘   │
└────────────────────────────────────────┘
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
- `POST /api/conversations/direct` — Start direct conversation
- `POST /api/conversations/group` — Create group chat

### Messages
- `GET /api/messages/:conversationId` — Get messages
- `POST /api/messages/:conversationId` — Send text message
- `POST /api/files/:conversationId` — Upload file/image

## WebSocket Events

| Event | Direction | Description |
|---|---|---|
| `message:send` | Client→Server | Send a message |
| `message:new` | Server→Client | New message received |
| `typing:start` | Client→Server | User started typing |
| `typing:stop` | Client→Server | User stopped typing |
| `user:online` | Server→Client | User came online |
| `user:offline` | Server→Client | User went offline |

## Data Persistence

All data is stored in the `/app/data` volume:
- `messenger.db` — SQLite database (users, conversations, messages)
- `uploads/` — Shared files and images
- `avatars/` — User profile pictures

## License

MIT