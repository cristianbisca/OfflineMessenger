import React, { useRef, useEffect, useState } from 'react';
import { format, isToday, isYesterday } from 'date-fns';

function MessageList({ messages, currentUserId, conversationType }) {
  const [expandedMessages, setExpandedMessages] = useState(new Set());
  const messageContainerRef = useRef(null);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (messageContainerRef.current) {
      messageContainerRef.current.scrollTop = messageContainerRef.current.scrollHeight;
    }
  }, [messages]);

  const formatTime = (dateStr) => {
    const date = new Date(dateStr);
    return format(date, 'HH:mm');
  };

  const formatDateSeparator = (dateStr) => {
    const date = new Date(dateStr);
    if (isToday(date)) return 'Today';
    if (isYesterday(date)) return 'Yesterday';
    return format(date, 'MMM d, yyyy');
  };

  const formatFileSize = (bytes) => {
    if (!bytes) return '';
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`;
  };

  const toggleMessageExpand = (messageId) => {
    setExpandedMessages(prev => {
      const next = new Set(prev);
      if (next.has(messageId)) {
        next.delete(messageId);
      } else {
        next.add(messageId);
      }
      return next;
    });
  };

  const renderMessageContent = (content) => {
    // Simple emoji enhancement - replace common text emojis with larger versions
    if (!content) return null;
    
    // Handle basic line breaks
    return content.split('\n').map((line, i) => (
      <React.Fragment key={i}>
        {i > 0 && <br />}
        {line}
      </React.Fragment>
    ));
  };

  const renderMessage = (msg, prevMsg) => {
    const isMine = msg.sender_id === currentUserId;
    const showDate = !prevMsg || formatDateSeparator(msg.created_at) !== formatDateSeparator(prevMsg?.created_at);
    
    return (
      <React.Fragment key={msg.id}>
        {showDate && (
          <div className="date-separator">
            <span>{formatDateSeparator(msg.created_at)}</span>
          </div>
        )}
        
        <div className={`message-row ${isMine ? 'mine' : 'theirs'}`}>
          {!isMine && conversationType === 'direct' && (
            <div className="message-avatar">
              <div className="avatar avatar-xs avatar-placeholder">
                {msg.sender_display_name?.[0]?.toUpperCase() || '?'}
              </div>
            </div>
          )}
          
          <div className={`message-bubble ${isMine ? 'mine' : 'theirs'}`}>
            {!isMine && (conversationType === 'group' || !prevMsg) && (
              <div className="message-sender">
                {msg.sender_display_name || msg.sender_username}
              </div>
            )}
            
            {msg.message_type === 'text' && (
              <div className="message-content">
                {renderMessageContent(msg.content)}
              </div>
            )}
            
            {msg.message_type === 'image' && msg.file_path && (
              <div className="message-image" onClick={() => toggleMessageExpand(msg.id)}>
                <img 
                  src={`/uploads/${msg.file_path}`} 
                  alt={msg.file_name || 'Image'} 
                  className={expandedMessages.has(msg.id) ? 'expanded' : ''}
                />
                {msg.content && msg.content !== msg.file_name && (
                  <div className="message-content caption">
                    {renderMessageContent(msg.content)}
                  </div>
                )}
              </div>
            )}
            
            {msg.message_type === 'file' && msg.file_path && (
              <a 
                href={`/uploads/${msg.file_path}`} 
                download={msg.file_name}
                className="message-file"
              >
                <div className="file-icon">📎</div>
                <div className="file-info">
                  <div className="file-name">{msg.file_name}</div>
                  <div className="file-size">{formatFileSize(msg.file_size)}</div>
                </div>
              </a>
            )}
            
            <div className="message-meta">
              <span className="message-time">{formatTime(msg.created_at)}</span>
              {isMine && (
                <span className="message-status">✓</span>
              )}
            </div>
          </div>
        </div>
      </React.Fragment>
    );
  };

  if (!messages || messages.length === 0) {
    return (
      <div className="message-list empty">
        <div className="empty-messages">
          <p>No messages yet</p>
          <p className="empty-hint">Send a message to start the conversation!</p>
        </div>
      </div>
    );
  }

  return (
    <div className="message-list" ref={messageContainerRef}>
      {messages.map((msg, idx) => renderMessage(msg, messages[idx - 1]))}
      <div ref={(el) => {
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }} />
    </div>
  );
}

export default MessageList;