import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../App';
import Sidebar from './Sidebar';
import MessageList from './MessageList';
import MessageInput from './MessageInput';
import ProfileModal from './ProfileModal';
import NewGroupModal from './NewGroupModal';

function Chat() {
  const {
    currentUser,
    conversations,
    activeConversation,
    messages,
    users,
    handleLogout,
    loadConversation,
    sendMessage,
    sendFiles,
    createDirectConversation,
    getOtherUser,
    getConversationName,
    getConversationAvatar,
  } = useApp();

  const [showProfile, setShowProfile] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const messagesEndRef = useRef(null);
  const chatMainRef = useRef(null);

  // Find the active conversation object
  const currentConv = conversations.find(c => c.id === activeConversation);
  const otherUser = getOtherUser(currentConv);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Handle keyboard appearing on mobile - scroll input into view
  useEffect(() => {
    const handleFocus = () => {
      // Small delay to allow keyboard to appear and viewport to adjust
      setTimeout(() => {
        const inputEl = document.querySelector('.message-textarea');
        if (inputEl) {
          inputEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
      }, 300);
    };

    const handleTouchStart = () => {
      // On touch devices, when touching the input area, ensure it's visible
      setTimeout(() => {
        const activeEl = document.activeElement;
        if (activeEl && activeEl.classList.contains('message-textarea')) {
          activeEl.scrollIntoView({ behavior: 'smooth', block: 'end' });
        }
      }, 500);
    };

    window.addEventListener('focusin', handleFocus);
    document.addEventListener('touchstart', handleTouchStart, true);

    return () => {
      window.removeEventListener('focusin', handleFocus);
      document.removeEventListener('touchstart', handleTouchStart, true);
    };
  }, [activeConversation]);

  // Handle mobile view switching
  const handleSelectConversation = useCallback((conv) => {
    loadConversation(conv);
    setMobileShowChat(true);
  }, [loadConversation]);

  const handleBackToSidebar = () => {
    setMobileShowChat(false);
  };

  const handleSendMessage = useCallback((content, replyToId = null) => {
    sendMessage(content, replyToId);
  }, [sendMessage]);

  const handleSendFiles = useCallback((files, content = '', replyToId = null) => {
    sendFiles(files, content, replyToId);
  }, [sendFiles]);

  const handleStartConversation = useCallback((userId) => {
    createDirectConversation(userId);
    setMobileShowChat(true);
  }, [createDirectConversation]);

  return (
    <div className={`chat-container ${mobileShowChat ? 'mobile-show-chat' : ''}`}>
      <Sidebar
        conversations={conversations}
        users={users.filter(u => u.id !== currentUser?.id)}
        activeConversation={activeConversation}
        onSelectConversation={handleSelectConversation}
        onStartConversation={handleStartConversation}
        onShowProfile={() => setShowProfile(true)}
        onShowNewGroup={() => setShowNewGroup(true)}
        onLogout={handleLogout}
        currentUser={currentUser}
        getConversationName={getConversationName}
        getConversationAvatar={getConversationAvatar}
        otherUserMap={conversations.reduce((acc, conv) => {
          const other = getOtherUser(conv);
          if (other) acc[conv.id] = other;
          return acc;
        }, {})}
        onBackToSidebar={handleBackToSidebar}
        mobileShowChat={mobileShowChat}
      />

      <div ref={chatMainRef} className={`chat-main ${!mobileShowChat && !activeConversation ? 'hidden' : ''}`}>
        {activeConversation && currentConv ? (
          <>
            <div className="chat-header">
              <button 
                className="btn-icon mobile-back"
                onClick={handleBackToSidebar}
                aria-label="Back to conversations"
              >
                ←
              </button>
              
              <div className="chat-header-info">
                {getConversationAvatar(currentConv) ? (
                  <img 
                    src={getConversationAvatar(currentConv)} 
                    alt="" 
                    className="avatar avatar-sm"
                  />
                ) : (
                  <div className="avatar avatar-sm avatar-placeholder">
                    {currentConv.type === 'group' ? '👥' : otherUser?.display_name?.[0]?.toUpperCase() || '?'}
                  </div>
                )}
                <div className="chat-header-text">
                  <h3>{getConversationName(currentConv)}</h3>
                  <span className="chat-status">
                    {currentConv.type === 'group' 
                      ? `${currentConv.members?.length || 0} members`
                      : otherUser?.status === 'online' ? 'Online' : 'Offline'
                    }
                  </span>
                </div>
              </div>
            </div>

            <MessageList
              messages={messages}
              currentUserId={currentUser.id}
              conversationType={currentConv.type}
            />

            <MessageInput
              onSendMessage={handleSendMessage}
              onSendFiles={handleSendFiles}
              conversationId={activeConversation}
            />
          </>
        ) : (
          <div className="no-conversation">
            <div className="no-conversation-content">
              <div className="no-chat-logo">💬</div>
              <h2>Offline Messenger</h2>
              <p>Select a conversation or start a new one</p>
              <div className="no-chat-features">
                <div className="feature-item">
                  <span className="feature-icon">🔒</span>
                  <span>Local Network Only</span>
                </div>
                <div className="feature-item">
                  <span className="feature-icon">⚡</span>
                  <span>Real-time Messaging</span>
                </div>
                <div className="feature-item">
                  <span className="feature-icon">📎</span>
                  <span>File Sharing</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {showProfile && (
        <ProfileModal 
          user={currentUser} 
          onClose={() => setShowProfile(false)} 
        />
      )}

      {showNewGroup && (
        <NewGroupModal 
          users={users.filter(u => u.id !== currentUser?.id)}
          onClose={() => setShowNewGroup(false)}
        />
      )}
    </div>
  );
}

export default Chat;