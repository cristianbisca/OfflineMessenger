const initSqlJs = require('sql.js');
const fs = require('fs-extra');
const path = require('path');

let SQL;
let db;

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'messenger.db');

async function initializeDatabase() {
  // Ensure data directory exists
  const dataDir = path.dirname(DB_PATH);
  await fs.ensureDir(dataDir);

  // Initialize sql.js
  SQL = await initSqlJs();

  // Load existing database or create new one
  let existingDb;
  try {
    const fileBuffer = fs.readFileSync(DB_PATH);
    existingDb = new SQL.Database(fileBuffer);
  } catch (err) {
    existingDb = new SQL.Database();
  }

  db = existingDb;

  // Enable WAL mode for better concurrent access
  db.run('PRAGMA journal_mode = WAL');
  db.run('PRAGMA foreign_keys = ON');

  // Create tables if they don't exist
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      avatar_path TEXT,
      status TEXT DEFAULT 'offline',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('direct', 'group')),
      name TEXT,
      created_by TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (created_by) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS conversation_members (
      conversation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (conversation_id, user_id),
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      sender_id TEXT NOT NULL,
      message_type TEXT NOT NULL CHECK(message_type IN ('text', 'image', 'file')),
      content TEXT,
      file_path TEXT,
      file_name TEXT,
      file_size INTEGER,
      file_type TEXT,
      reply_to_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id),
      FOREIGN KEY (reply_to_id) REFERENCES messages(id)
    )
  `);

  // Create indexes for performance
  db.run('CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, created_at)');
  db.run('CREATE INDEX IF NOT EXISTS idx_conv_members_user ON conversation_members(user_id)');

  saveDatabase();

  return db;
}

function saveDatabase() {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  } catch (err) {
    console.error('Failed to save database:', err.message);
  }
}

// Periodic auto-save
setInterval(saveDatabase, 5000);

function getDb() {
  return db;
}

// Helper functions for common queries
const dbHelpers = {
  // Users
  createUser(id, username, passwordHash, displayName) {
    db.run(`
      INSERT INTO users (id, username, password_hash, display_name)
      VALUES (?, ?, ?, ?)
    `, [id, username.toLowerCase(), passwordHash, displayName || username]);
    saveDatabase();
  },

  getUserByUsername(username) {
    const result = db.exec(`SELECT * FROM users WHERE username = ?`, [username.toLowerCase()]);
    return result.length > 0 && result[0].values.length > 0 
      ? this.mapRow(result[0], result[0].values[0]) 
      : null;
  },

  getUserById(id) {
    const result = db.exec(`SELECT * FROM users WHERE id = ?`, [id]);
    return result.length > 0 && result[0].values.length > 0
      ? this.mapRow(result[0], result[0].values[0])
      : null;
  },

  getAllUsers() {
    const result = db.exec(`SELECT id, username, display_name, avatar_path, status, created_at FROM users`);
    if (result.length === 0 || result[0].values.length === 0) return [];
    return result[0].values.map(row => this.mapRow(result[0], row));
  },

  updateUserProfile(userId, displayName, avatarPath) {
    const fields = [];
    const values = [];
    
    if (displayName !== undefined) {
      fields.push('display_name = ?');
      values.push(displayName);
    }
    if (avatarPath !== undefined) {
      fields.push('avatar_path = ?');
      values.push(avatarPath);
    }
    
    if (fields.length > 0) {
      fields.push("updated_at = CURRENT_TIMESTAMP");
      values.push(userId);
      db.run(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
      saveDatabase();
    }
  },

  updateUserStatus(userId, status) {
    db.run(`UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [status, userId]);
    saveDatabase();
  },

  verifyPassword(userId, passwordHash) {
    const result = db.exec(`SELECT password_hash FROM users WHERE id = ?`, [userId]);
    return result.length > 0 && result[0].values.length > 0 
      ? result[0].values[0][0] 
      : null;
  },

  // Conversations
  createConversation(id, type, name, createdBy) {
    db.run(`
      INSERT INTO conversations (id, type, name, created_by)
      VALUES (?, ?, ?, ?)
    `, [id, type, name || null, createdBy || null]);
    saveDatabase();
  },

  addConversationMember(conversationId, userId) {
    try {
      db.run(`
        INSERT OR IGNORE INTO conversation_members (conversation_id, user_id)
        VALUES (?, ?)
      `, [conversationId, userId]);
      // Update conversation updated_at
      db.run(`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [conversationId]);
      saveDatabase();
    } catch (err) {
      // Ignore duplicate key errors
    }
  },

  getConversation(id) {
    const result = db.exec(`SELECT * FROM conversations WHERE id = ?`, [id]);
    return result.length > 0 && result[0].values.length > 0
      ? this.mapRow(result[0], result[0].values[0])
      : null;
  },

  getConversationMembers(conversationId) {
    const result = db.exec(`
      SELECT u.* FROM users u
      INNER JOIN conversation_members cm ON u.id = cm.user_id
      WHERE cm.conversation_id = ?
    `, [conversationId]);
    if (result.length === 0 || result[0].values.length === 0) return [];
    return result[0].values.map(row => this.mapRow(result[0], row));
  },

  getUserConversations(userId) {
    const result = db.exec(`
      SELECT DISTINCT c.*, 
        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) as message_count,
        (SELECT m.created_at FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message_at
      FROM conversations c
      INNER JOIN conversation_members cm ON c.id = cm.conversation_id
      WHERE cm.user_id = ?
      ORDER BY c.updated_at DESC
    `, [userId]);
    if (result.length === 0 || result[0].values.length === 0) return [];
    return result[0].values.map(row => this.mapRow(result[0], row));
  },

  getDirectConversation(userId1, userId2) {
    const result = db.exec(`
      SELECT c.* FROM conversations c
      WHERE c.type = 'direct'
      AND c.id IN (
        SELECT cm.conversation_id FROM conversation_members cm
        WHERE cm.user_id = ?
      )
      LIMIT 1
    `, [userId1]);
    
    if (result.length === 0 || result[0].values.length === 0) return null;
    
    // Verify both users are members
    const convId = result[0].values[0][0];
    const membersResult = db.exec(`
      SELECT COUNT(*) as count FROM conversation_members
      WHERE conversation_id = ? AND user_id IN (?, ?)
    `, [convId, userId1, userId2]);
    
    if (membersResult.length > 0 && membersResult[0].values[0][0] >= 2) {
      return this.mapRow(result[0], result[0].values[0]);
    }
    return null;
  },

  // Messages
  createMessage(id, conversationId, senderId, messageType, content, filePath, fileName, fileSize, fileType, replyToId) {
    db.run(`
      INSERT INTO messages (id, conversation_id, sender_id, message_type, content, file_path, file_name, file_size, file_type, reply_to_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, conversationId, senderId, messageType, content || null, filePath || null, fileName || null, fileSize || null, fileType || null, replyToId || null]);
    
    // Update conversation timestamp
    db.run(`UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?`, [conversationId]);
    saveDatabase();
  },

  getMessages(conversationId, limit = 50, offset = 0) {
    const result = db.exec(`
      SELECT m.*, u.display_name as sender_display_name, u.username as sender_username
      FROM messages m
      INNER JOIN users u ON m.sender_id = u.id
      WHERE m.conversation_id = ?
      ORDER BY m.created_at DESC
      LIMIT ? OFFSET ?
    `, [conversationId, limit, offset]);
    
    if (result.length === 0 || result[0].values.length === 0) return [];
    return result[0].values.map(row => this.mapRow(result[0], row)).reverse();
  },

  // Utility: Map SQL result columns to object properties
  mapRow(info, values) {
    const row = {};
    info.columns.forEach((col, i) => {
      row[col] = values[i];
    });
    return row;
  }
};

module.exports = {
  initializeDatabase,
  getDb,
  saveDatabase,
  ...dbHelpers
};