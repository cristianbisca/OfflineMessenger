const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const compression = require('compression');
const fs = require('fs-extra');
const { v4: uuidv4 } = require('uuid');

const db = require('./database');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// Middleware
app.use(compression());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Auto-generate SESSION_SECRET if not provided, and persist it for consistency across restarts
let sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  const SECRET_FILE = path.join(__dirname, '..', 'data', '.session_secret');
  if (fs.existsSync(SECRET_FILE)) {
    sessionSecret = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    sessionSecret = require('crypto').randomBytes(32).toString('hex');
    fs.mkdirSync(path.dirname(SECRET_FILE), { recursive: true });
    fs.writeFileSync(SECRET_FILE, sessionSecret);
    console.log('[Session] Auto-generated SESSION_SECRET (no env var set)');
  }
}

// Session configuration
app.use(session({
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production' && false, // Set true if using HTTPS
    maxAge: 30 * 24 * 60 * 60 * 1000 // 30 days
  }
}));

// Ensure directories exist
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'data', 'uploads');
const AVATAR_DIR = process.env.AVATAR_DIR || path.join(__dirname, '..', 'data', 'avatars');

fs.ensureDirSync(UPLOAD_DIR);
fs.ensureDirSync(AVATAR_DIR);

// File storage configuration
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'avatar') {
      cb(null, AVATAR_DIR);
    } else {
      cb(null, UPLOAD_DIR);
    }
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    cb(null, uniqueName);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 50 * 1024 * 1024 // Default 50MB
  },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'avatar') {
      if (file.mimetype.startsWith('image/')) {
        cb(null, true);
      } else {
        cb(new Error('Only image files allowed for avatar'));
      }
    } else {
      // Allow all file types for messages
      cb(null, true);
    }
  }
});

// Serve static files
app.use('/uploads', express.static(UPLOAD_DIR));
app.use('/avatars', express.static(AVATAR_DIR));
app.use(express.static(path.join(__dirname, '..', 'client', 'build')));

// Auth middleware
const requireAuth = (req, res, next) => {
  if (req.session && req.session.userId) {
    next();
  } else {
    res.status(401).json({ error: 'Authentication required' });
  }
};

// ==================== API ROUTES ====================

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const { username, password, displayName } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    if (username.length < 3 || username.length > 20) {
      return res.status(400).json({ error: 'Username must be 3-20 characters' });
    }

    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters' });
    }

    const existing = db.getUserByUsername(username);
    if (existing) {
      return res.status(409).json({ error: 'Username already taken' });
    }

    const id = uuidv4();
    const passwordHash = bcrypt.hashSync(password, 10);
    db.createUser(id, username, passwordHash, displayName || username);

    req.session.userId = id;
    req.session.username = username.toLowerCase();

    res.status(201).json({
      message: 'User created successfully',
      user: { id, username: username.toLowerCase(), display_name: displayName || username }
    });
  } catch (error) {
    console.error('Register error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username and password required' });
    }

    const user = db.getUserByUsername(username);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    req.session.userId = user.id;
    req.session.username = user.username;

    // Set online
    db.updateUserStatus(user.id, 'online');

    res.json({
      message: 'Login successful',
      user: {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        avatar_path: user.avatar_path,
        status: user.status
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  if (req.session.userId) {
    db.updateUserStatus(req.session.userId, 'offline');
  }
  req.session.destroy();
  res.json({ message: 'Logged out successfully' });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = db.getUserById(req.session.userId);
  if (!user) {
    req.session.destroy();
    return res.status(401).json({ error: 'Session expired' });
  }
  // Remove password hash from response
  const { password_hash, ...safeUser } = user;
  res.json(safeUser);
});

// User routes
app.put('/api/users/profile', requireAuth, upload.single('avatar'), (req, res) => {
  try {
    const { displayName } = req.body;

    if (displayName) {
      db.updateUserProfile(req.session.userId, displayName, null);
    }

    if (req.file) {
      // Delete old avatar
      const user = db.getUserById(req.session.userId);
      if (user?.avatar_path) {
        const oldPath = path.join(AVATAR_DIR, user.avatar_path);
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }
      db.updateUserProfile(req.session.userId, displayName || user.display_name, req.file.filename);
    }

    const user = db.getUserById(req.session.userId);
    const { password_hash, ...safeUser } = user;
    res.json(safeUser);
  } catch (error) {
    console.error('Profile update error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.put('/api/users/password', requireAuth, (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password required' });
    }

    if (newPassword.length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters' });
    }

    const user = db.getUserById(req.session.userId);
    if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    // Update password by re-creating with new hash (simple approach)
    db.updateUserProfile(req.session.userId, user.display_name, user.avatar_path);
    // Direct update via sql.js
    db.getDb().run('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.session.userId]);
    db.saveDatabase();

    res.json({ message: 'Password changed successfully' });
  } catch (error) {
    console.error('Password change error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Users list
app.get('/api/users', requireAuth, (req, res) => {
  const users = db.getAllUsers();
  res.json(users);
});

// Conversation routes
app.get('/api/conversations', requireAuth, (req, res) => {
  try {
    const conversations = db.getUserConversations(req.session.userId);

    // Enrich with member info and unread counts
    const enriched = conversations.map(conv => {
      const members = conv.type === 'group' ? db.getConversationMembers(conv.id) : [];
      
      let otherUser = null;
      if (conv.type === 'direct') {
        const directMembers = db.getConversationMembers(conv.id);
        otherUser = directMembers.find(m => m.id !== req.session.userId) || null;
      }

      return {
        ...conv,
        members: conv.type === 'group' ? members : [],
        other_user: otherUser,
        unread_count: 0 // Simplified for now
      };
    });

    res.json(enriched);
  } catch (error) {
    console.error('Get conversations error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/conversations', requireAuth, (req, res) => {
  try {
    const { type, name, memberId, memberIds } = req.body;

    if (type === 'direct') {
      if (!memberId) {
        return res.status(400).json({ error: 'Member ID required for direct conversation' });
      }

      // Check if conversation already exists
      let existingConv = null;
      const myConvs = db.getUserConversations(req.session.userId);
      for (const conv of myConvs) {
        if (conv.type === 'direct') {
          const members = db.getConversationMembers(conv.id);
          if (members.some(m => m.id === memberId)) {
            existingConv = conv;
            break;
          }
        }
      }

      if (existingConv) {
        return res.status(200).json(existingConv);
      }

      // Create new direct conversation
      const id = uuidv4();
      db.createConversation(id, 'direct', null, req.session.userId);
      db.addConversationMember(id, req.session.userId);
      db.addConversationMember(id, memberId);

      const conv = db.getConversation(id);
      res.status(201).json(conv);
    } else if (type === 'group') {
      if (!name) {
        return res.status(400).json({ error: 'Group name required' });
      }

      const id = uuidv4();
      db.createConversation(id, 'group', name, req.session.userId);
      db.addConversationMember(id, req.session.userId);

      // Add members
      (memberIds || []).forEach(mid => {
        db.addConversationMember(id, mid);
      });

      const conv = db.getConversation(id);
      
      // Notify new group created via socket
      io.emit('group_created', { conversationId: id, name });

      res.status(201).json(conv);
    } else {
      return res.status(400).json({ error: 'Invalid conversation type' });
    }
  } catch (error) {
    console.error('Create conversation error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Message routes
app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 50;
    const offset = parseInt(req.query.offset) || 0;

    const messages = db.getMessages(req.params.id, limit, offset);

    res.json({
      messages,
      total: messages.length,
      hasMore: false
    });
  } catch (error) {
    console.error('Get messages error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.post('/api/conversations/:id/messages', requireAuth, upload.array('files', 10), (req, res) => {
  try {
    const { content, replyToId } = req.body;

    if (req.files && req.files.length > 0) {
      // Handle file uploads
      const sentMessages = [];
      for (const file of req.files) {
        const isImage = file.mimetype.startsWith('image/');
        const msgId = uuidv4();
        
        db.createMessage(
          msgId,
          req.params.id,
          req.session.userId,
          isImage ? 'image' : 'file',
          content || file.originalname,
          file.filename,
          file.originalname,
          file.size,
          file.mimetype,
          replyToId
        );

        const user = db.getUserById(req.session.userId);
        const messageWithUser = {
          id: msgId,
          conversation_id: req.params.id,
          sender_id: req.session.userId,
          sender_username: user.username,
          sender_display_name: user.display_name,
          message_type: isImage ? 'image' : 'file',
          content: content || file.originalname,
          file_path: file.filename,
          file_name: file.originalname,
          file_size: file.size,
          file_type: file.mimetype,
          reply_to_id: replyToId,
          created_at: new Date().toISOString()
        };

        sentMessages.push(messageWithUser);
        
        // Emit directly to all conversation member sockets (not room-based, to reach offline users too)
        const members = db.getConversationMembers(req.params.id);
        for (const member of members) {
          const memberSockets = userSockets.get(member.id);
          if (memberSockets) {
            for (const sockId of memberSockets) {
              io.to(sockId).emit('new_message', messageWithUser);
            }
          }
        }
      }

      res.status(201).json(sentMessages.length === 1 ? sentMessages[0] : sentMessages);
    } else {
      // Text message
      if (!content?.trim()) {
        return res.status(400).json({ error: 'Message content required' });
      }

      const msgId = uuidv4();
      db.createMessage(msgId, req.params.id, req.session.userId, 'text', content, null, null, null, null, replyToId);

      const user = db.getUserById(req.session.userId);
      const messageWithUser = {
        id: msgId,
        conversation_id: req.params.id,
        sender_id: req.session.userId,
        sender_username: user.username,
        sender_display_name: user.display_name,
        message_type: 'text',
        content,
        reply_to_id: replyToId,
        created_at: new Date().toISOString()
      };

      // Emit directly to all conversation member sockets (not room-based, to reach users even if they haven't opened the chat)
      const members = db.getConversationMembers(req.params.id);
      for (const member of members) {
        const memberSockets = userSockets.get(member.id);
        if (memberSockets) {
          for (const sockId of memberSockets) {
            io.to(sockId).emit('new_message', messageWithUser);
          }
        }
      }

      res.status(201).json(messageWithUser);
    }
  } catch (error) {
    console.error('Send message error:', error);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Serve React app for all non-API routes
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'client', 'build', 'index.html'));
});

// ==================== SOCKET.IO ====================

const userSockets = new Map(); // userId -> Set of socketIds

io.on('connection', (socket) => {
  console.log(`Client connected: ${socket.id}`);

  // Authenticate socket connection
  socket.on('authenticate', (userId) => {
    if (userId) {
      socket.userId = userId;

      if (!userSockets.has(userId)) {
        userSockets.set(userId, new Set());
      }
      userSockets.get(userId).add(socket.id);

      // Update status to online
      db.updateUserStatus(userId, 'online');

      // Broadcast online status
      socket.broadcast.emit('user_status', { userId, status: 'online' });

      console.log(`User authenticated via socket: ${userId}`);
    }
  });

  // Join conversation room
  socket.on('join_conversation', (conversationId) => {
    socket.join(conversationId);
    console.log(`Socket ${socket.id} joined conversation ${conversationId}`);
  });

  // Leave conversation room
  socket.on('leave_conversation', (conversationId) => {
    socket.leave(conversationId);
  });

  // Typing indicator
  socket.on('typing_start', ({ conversationId }) => {
    if (socket.userId) {
      const user = db.getUserById(socket.userId);
      socket.to(conversationId).emit('user_typing', {
        userId: socket.userId,
        username: user?.username,
        displayName: user?.display_name,
        isTyping: true
      });
    }
  });

  socket.on('typing_stop', ({ conversationId }) => {
    if (socket.userId) {
      const user = db.getUserById(socket.userId);
      socket.to(conversationId).emit('user_typing', {
        userId: socket.userId,
        username: user?.username,
        displayName: user?.display_name,
        isTyping: false
      });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    console.log(`Client disconnected: ${socket.id}`);

    if (socket.userId) {
      const sockets = userSockets.get(socket.userId);
      if (sockets) {
        sockets.delete(socket.id);

        // If no more sockets for this user, set to offline
        if (sockets.size === 0) {
          userSockets.delete(socket.userId);
          db.updateUserStatus(socket.userId, 'offline');
          socket.broadcast.emit('user_status', { userId: socket.userId, status: 'offline' });
        }
      }
    }
  });
});

// ==================== START SERVER ====================

const PORT = process.env.PORT || 3100;

async function startServer() {
  try {
    // Initialize database (now async with sql.js)
    await db.initializeDatabase();
    console.log('✅ Database initialized');

    server.listen(PORT, '0.0.0.0', () => {
      console.log(`🚀 Offline Messenger running on port ${PORT}`);
      console.log(`📡 Access at: http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received. Shutting down gracefully...');
  db.saveDatabase();
  server.close(() => {
    console.log('Server closed.');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  console.log('SIGINT received. Shutting down gracefully...');
  db.saveDatabase();
  server.close(() => {
    console.log('Server closed.');
    process.exit(0);
  });
});

module.exports = { app, io };