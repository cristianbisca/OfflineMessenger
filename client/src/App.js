import React, { useState, useEffect, useCallback, createContext, useContext } from 'react';
import { authApi, conversationsApi, messagesApi, usersApi, socket } from './api';
import Login from './components/Login';
import Register from './components/Register';
import Chat from './components/Chat';

// App Context for global state
const AppContext = createContext(null);

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within AppProvider');
  }
  return context;
};

function App() {
  const [currentUser, setCurrentUser] = useState(null);
  const [authView, setAuthView] = useState('login'); // 'login' or 'register'
  const [conversations, setConversations] = useState([]);
  const [activeConversation, setActiveConversation] = useState(null);
  const [messages, setMessages] = useState({});
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Check if user is logged in on mount
  useEffect(() => {
    authApi.getMe()
      .then(user => {
        setCurrentUser(user);
        socket.connect(user.id);
        fetchConversations();
        fetchUsers();
      })
      .catch(() => {
        // Not logged in
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const fetchConversations = useCallback(async () => {
    try {
      const data = await conversationsApi.getAll();
      setConversations(data);
    } catch (err) {
      console.error('Failed to fetch conversations:', err);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      const data = await usersApi.getAll();
      setUsers(data);
    } catch (err) {
      console.error('Failed to fetch users:', err);
    }
  }, []);

  // Periodically refresh users list
  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(fetchUsers, 10000);
    return () => clearInterval(interval);
  }, [currentUser, fetchUsers]);

  // Socket event handlers
  useEffect(() => {
    if (!currentUser) return;

    const handleNewMessage = (msg) => {
      setMessages(prev => {
        const convMessages = prev[msg.conversation_id] || [];
        // Avoid duplicates: check if message already exists (sender adds from API response)
        if (convMessages.some(m => m.id === msg.id)) {
          return prev;
        }
        return {
          ...prev,
          [msg.conversation_id]: [...convMessages, msg]
        };
      });
      
      // Update conversation list
      fetchConversations();
    };

    const handleMessageDeleted = ({ messageId }) => {
      setMessages(prev => {
        const newMsgs = {};
        for (const [convId, msgs] of Object.entries(prev)) {
          newMsgs[convId] = msgs.filter(m => m.id !== messageId);
        }
        return newMsgs;
      });
    };

    const handleUserStatus = ({ userId, status }) => {
      setUsers(prev => 
        prev.map(u => u.id === userId ? { ...u, status } : u)
      );
    };

    socket.on('new_message', handleNewMessage);
    socket.on('message_deleted', handleMessageDeleted);
    socket.on('user_status', handleUserStatus);

    return () => {
      socket.off('new_message');
      socket.off('message_deleted');
      socket.off('user_status');
    };
  }, [currentUser, fetchConversations]);

  const handleLogin = async (username, password) => {
    try {
      setError(null);
      const data = await authApi.login(username, password);
      setCurrentUser(data.user);
      socket.connect(data.user.id);
      fetchConversations();
      fetchUsers();
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const handleRegister = async (username, password, displayName) => {
    try {
      setError(null);
      const data = await authApi.register(username, password, displayName);
      setCurrentUser(data.user);
      socket.connect(data.user.id);
      fetchConversations();
      fetchUsers();
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const handleLogout = async () => {
    try {
      await authApi.logout();
    } finally {
      socket.disconnect();
      setCurrentUser(null);
      setConversations([]);
      setActiveConversation(null);
      setMessages({});
      setAuthView('login');
    }
  };

  const loadConversation = async (conv) => {
    setActiveConversation(conv.id);
    
    // Join socket room
    socket.joinConversation(conv.id);
    
    // Load messages if not already loaded
    if (!messages[conv.id]) {
      try {
        const data = await messagesApi.getConversationMessages(conv.id);
        setMessages(prev => ({ ...prev, [conv.id]: data.messages }));
        
        // Mark as read
        socket.markAllRead(conv.id);
      } catch (err) {
        console.error('Failed to load messages:', err);
      }
    }
    
    fetchConversations();
  };

  const sendMessage = async (content, replyToId = null) => {
    if (!activeConversation || !content.trim()) return;

    try {
      // Just send via API - the socket event will add it to state for all clients including sender
      await messagesApi.sendText(activeConversation, content, replyToId);
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  const sendFiles = async (files, content = '', replyToId = null) => {
    if (!activeConversation || !files.length) return;
    
    try {
      await messagesApi.sendFiles(activeConversation, files, content, replyToId);
    } catch (err) {
      console.error('Failed to send files:', err);
    }
  };

  const createDirectConversation = async (userId) => {
    try {
      const conv = await conversationsApi.createDirect(userId);
      // Refresh conversations list first so the new conv appears
      await fetchConversations();
      // Now load it properly (loads messages, marks read, sets mobile view)
      const updatedConv = conversations.find(c => c.id === conv.id) || conv;
      setActiveConversation(conv.id);
      socket.joinConversation(conv.id);
      // Load initial messages
      try {
        const data = await messagesApi.getConversationMessages(conv.id);
        setMessages(prev => ({ ...prev, [conv.id]: data.messages }));
        socket.markAllRead(conv.id);
      } catch {}
    } catch (err) {
      console.error('Failed to create conversation:', err);
    }
  };

  const createGroupConversation = async (name, memberIds = []) => {
    try {
      const conv = await conversationsApi.createGroup(name, memberIds);
      fetchConversations();
      setActiveConversation(conv.id);
      socket.joinConversation(conv.id);
    } catch (err) {
      console.error('Failed to create group:', err);
    }
  };

  // Get other user in direct conversation
  const getOtherUser = useCallback((conv) => {
    if (!conv || conv.type !== 'direct') return null;
    
    let otherUser = conv.other_user;
    if (otherUser) return otherUser;
    
    // Fallback: find from members
    if (conv.members?.length > 0) {
      return conv.members.find(m => m.user_id !== currentUser?.id);
    }
    
    // Last resort: find from users list
    const memberIds = conv.members?.map(m => m.user_id) || [];
    return users.find(u => memberIds.includes(u.id) && u.id !== currentUser?.id);
  }, [currentUser, users]);

  // Get conversation display name
  const getConversationName = useCallback((conv) => {
    if (!conv) return '';
    
    if (conv.type === 'group') {
      return conv.name || 'Group';
    }
    
    const otherUser = getOtherUser(conv);
    return otherUser?.display_name || otherUser?.username || 'Unknown';
  }, [getOtherUser]);

  // Get conversation avatar URL
  const getConversationAvatar = useCallback((conv) => {
    if (!conv) return null;
    
    if (conv.type === 'group') {
      return conv.avatar_path ? `/avatars/${conv.avatar_path}` : null;
    }
    
    const otherUser = getOtherUser(conv);
    return otherUser?.avatar_path ? `/avatars/${otherUser.avatar_path}` : null;
  }, [getOtherUser]);

  // Get online members for a conversation
  const getOnlineMembers = useCallback((conv) => {
    if (!conv || !conv.members?.length) return [];
    return conv.members.filter(m => m.status === 'online');
  }, []);

  const contextValue = {
    currentUser,
    authView,
    setAuthView,
    conversations,
    activeConversation,
    messages: messages[activeConversation] || [],
    users,
    loading,
    error,
    setError,
    handleLogin,
    handleRegister,
    handleLogout,
    loadConversation,
    sendMessage,
    sendFiles,
    createDirectConversation,
    createGroupConversation,
    getOtherUser,
    getConversationName,
    getConversationAvatar,
    getOnlineMembers,
    fetchConversations,
  };

  if (loading) {
    return (
      <div className="app-loading">
        <div className="spinner"></div>
        <p>Loading Offline Messenger...</p>
      </div>
    );
  }

  return (
    <AppContext.Provider value={contextValue}>
      {!currentUser ? (
        authView === 'login' 
          ? <Login />
          : <Register />
      ) : (
        <Chat />
      )}
    </AppContext.Provider>
  );
}

export default App;