const API_BASE = '';

// Generic fetch wrapper with auth handling
async function apiFetch(url, options = {}) {
  const config = {
    ...options,
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  // Remove Content-Type for FormData (file uploads)
  if (options.body instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  const response = await fetch(`${API_BASE}${url}`, config);

  if (response.status === 401) {
    // Session expired - throw error instead of redirecting to avoid SPA loop
    const data = await response.json().catch(() => ({ error: 'Session expired' }));
    throw new Error(data.error || 'Session expired');
  }
  
  const data = await response.json();
  
  if (!response.ok) {
    throw new Error(data.error || `API error: ${response.status}`);
  }
  
  return data;
}

// Auth API
export const authApi = {
  register: (username, password, displayName) =>
    apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, displayName }),
    }),

  login: (username, password) =>
    apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  logout: () =>
    apiFetch('/api/auth/logout', { method: 'POST' }),

  getMe: () =>
    apiFetch('/api/auth/me'),
};

// Users API
export const usersApi = {
  getAll: () =>
    apiFetch('/api/users'),

  updateProfile: (formData) =>
    apiFetch('/api/users/profile', {
      method: 'PUT',
      body: formData,
    }),

  changePassword: (currentPassword, newPassword) =>
    apiFetch('/api/users/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  deleteAccount: () =>
    apiFetch('/api/users/account', { method: 'DELETE' }),
};

// Conversations API
export const conversationsApi = {
  getAll: () =>
    apiFetch('/api/conversations'),

  createDirect: (memberId) =>
    apiFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'direct', memberId }),
    }),

  createGroup: (name, memberIds = []) =>
    apiFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ type: 'group', name, memberIds }),
    }),

  getById: (id) =>
    apiFetch(`/api/conversations/${id}`),

  updateName: (id, name) =>
    apiFetch(`/api/conversations/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ name }),
    }),

  addMember: (conversationId, userId) =>
    apiFetch(`/api/conversations/${conversationId}/members`, {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  removeMember: (conversationId, userId) =>
    apiFetch(`/api/conversations/${conversationId}/members/${userId}`, {
      method: 'DELETE',
    }),
};

// Messages API
export const messagesApi = {
  getConversationMessages: (conversationId, limit = 50, offset = 0) =>
    apiFetch(`/api/conversations/${conversationId}/messages?limit=${limit}&offset=${offset}`),

  sendText: (conversationId, content, replyToId = null) =>
    apiFetch(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, messageType: 'text', replyToId }),
    }),

  sendFiles: (conversationId, files, content = '', replyToId = null) => {
    const formData = new FormData();
    formData.append('content', content);
    formData.append('replyToId', replyToId || '');
    files.forEach(file => {
      formData.append('files', file);
    });
    
    return apiFetch(`/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: formData,
    });
  },

  deleteMessage: (messageId) =>
    apiFetch(`/api/messages/${messageId}`, { method: 'DELETE' }),
};

// Socket.io connection manager
export class SocketManager {
  constructor() {
    this.socket = null;
    this.connected = false;
    this.listeners = {};
  }

  connect(userId) {
    if (this.socket) {
      this.socket.disconnect();
    }

    const { io } = require('socket.io-client');
    this.socket = io(window.location.origin, {
      transports: ['websocket', 'polling'],
    });

    this.socket.on('connect', () => {
      this.connected = true;
      console.log('Socket connected');
      
      if (userId) {
        this.socket.emit('authenticate', userId);
      }
      
      this.trigger('connected');
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.trigger('disconnected');
    });

    // Set up event listeners
    this.socket.on('new_message', (data) => this.trigger('new_message', data));
    this.socket.on('message_deleted', (data) => this.trigger('message_deleted', data));
    this.socket.on('user_status', (data) => this.trigger('user_status', data));
    this.socket.on('user_typing', (data) => this.trigger('user_typing', data));
    this.socket.on('read_receipt', (data) => this.trigger('read_receipt', data));

    return this.socket;
  }

  disconnect() {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
      this.connected = false;
    }
  }

  on(event, callback) {
    if (!this.listeners[event]) {
      this.listeners[event] = [];
    }
    this.listeners[event].push(callback);
  }

  off(event, callback) {
    if (this.listeners[event]) {
      if (callback) {
        this.listeners[event] = this.listeners[event].filter(cb => cb !== callback);
      } else {
        delete this.listeners[event];
      }
    }
  }

  trigger(event, data) {
    if (this.listeners[event]) {
      this.listeners[event].forEach(cb => cb(data));
    }
  }

  // Socket emit helpers
  joinConversation(conversationId) {
    if (this.socket) {
      this.socket.emit('join_conversation', conversationId);
    }
  }

  leaveConversation(conversationId) {
    if (this.socket) {
      this.socket.emit('leave_conversation', conversationId);
    }
  }

  typingStart(conversationId) {
    if (this.socket) {
      this.socket.emit('typing_start', { conversationId });
    }
  }

  typingStop(conversationId) {
    if (this.socket) {
      this.socket.emit('typing_stop', { conversationId });
    }
  }

  messageRead(messageId, conversationId) {
    if (this.socket) {
      this.socket.emit('message_read', { messageId, conversationId });
    }
  }

  markAllRead(conversationId) {
    if (this.socket) {
      this.socket.emit('mark_all_read', { conversationId });
    }
  }
}

// Singleton socket instance
export const socket = new SocketManager();