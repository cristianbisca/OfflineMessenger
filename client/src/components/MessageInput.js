import React, { useState, useRef, useCallback, useEffect } from 'react';

// Common emojis for quick access
const EMOJI_LIST = [
  '😀', '😂', '🤣', '😊', '😍', '🥰', '😘', '😉', '😎', '🤔',
  '😢', '😭', '😱', '😡', '😴', '😷', '🤮', '🤯', '😈', '👻',
  '👍', '👎', '👏', '🙌', '🤝', '✌️', '🤞', '👀', '💪', '🙏',
  '❤️', '🔥', '⭐', '🎉', '🎊', '💯', '✅', '❌', '⚡', '💬',
  '😊', '😁', '😆', '😅', '🤩', '😇', '🥳', '😋', '😛', '😜',
];

function MessageInput({ onSendMessage, onSendFiles, conversationId }) {
  const [text, setText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isTyping, setIsTyping] = useState(false);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const typingTimeoutRef = useRef(null);

  // Socket reference for typing indicators
  const socketRef = useRef(null);
  
  useEffect(() => {
    // Import socket dynamically to avoid issues
    import('../api').then(mod => {
      socketRef.current = mod.socket;
    });
  }, []);

  const handleTextChange = (e) => {
    setText(e.target.value);
    
    // Typing indicator
    if (!isTyping) {
      setIsTyping(true);
      socketRef.current?.typingStart(conversationId);
    }
    
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      setIsTyping(false);
      socketRef.current?.typingStop(conversationId);
    }, 2000);
  };

  const insertEmoji = (emoji) => {
    setText(prev => prev + emoji);
    inputRef.current?.focus();
  };

  const handleSubmit = useCallback((e) => {
    e.preventDefault();
    
    if ((text.trim() || selectedFiles.length > 0)) {
      if (selectedFiles.length > 0) {
        onSendFiles(selectedFiles, text.trim());
      } else {
        onSendMessage(text.trim());
      }
      
      setText('');
      setSelectedFiles([]);
      setShowEmojiPicker(false);
      inputRef.current?.focus();
    }
  }, [text, selectedFiles, onSendMessage, onSendFiles]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files || []);
    setSelectedFiles(prev => [...prev, ...files]);
  };

  const removeFile = (index) => {
    setSelectedFiles(prev => prev.filter((_, i) => i !== index));
  };

  const formatFileSize = (bytes) => {
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    if (bytes === 0) return 'Bytes';
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${sizes[i]}`;
  };

  const getFileIcon = (file) => {
    if (file.type.startsWith('image/')) return '🖼️';
    if (file.type.startsWith('video/')) return '🎬';
    if (file.type.startsWith('audio/')) return '🎵';
    if (file.type.includes('pdf')) return '📄';
    if (file.type.includes('zip') || file.type.includes('rar')) return '📦';
    return '📎';
  };

  return (
    <div className="message-input-container">
      {selectedFiles.length > 0 && (
        <div className="file-preview-area">
          {selectedFiles.map((file, idx) => (
            <div key={idx} className="file-preview-item">
              {file.type.startsWith('image/') ? (
                <img 
                  src={URL.createObjectURL(file)} 
                  alt="" 
                  className="file-preview-thumb"
                />
              ) : (
                <div className="file-preview-icon">{getFileIcon(file)}</div>
              )}
              <div className="file-preview-info">
                <span className="file-preview-name">{file.name}</span>
                <span className="file-preview-size">{formatFileSize(file.size)}</span>
              </div>
              <button 
                className="btn-remove-file"
                onClick={() => removeFile(idx)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="message-input-form">
        <div className="input-actions-left">
          <button
            type="button"
            className="btn-icon input-action"
            onClick={() => fileInputRef.current?.click()}
            title="Attach file"
          >
            📎
          </button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            style={{ display: 'none' }}
          />

          <div className="emoji-picker-wrapper">
            <button
              type="button"
              className="btn-icon input-action"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              title="Emoji"
            >
              😊
            </button>
            
            {showEmojiPicker && (
              <div className="emoji-picker">
                <div className="emoji-grid">
                  {EMOJI_LIST.map((emoji, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className="emoji-btn"
                      onClick={() => insertEmoji(emoji)}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <textarea
          ref={inputRef}
          value={text}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          placeholder="Type a message..."
          rows={1}
          className="message-textarea"
        />

        <button
          type="submit"
          className="btn btn-send"
          disabled={!text.trim() && selectedFiles.length === 0}
          title="Send"
        >
          📤
        </button>
      </form>
    </div>
  );
}

export default MessageInput;