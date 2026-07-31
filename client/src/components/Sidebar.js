import React, { useState, useRef, useEffect } from 'react';
import { format } from 'date-fns';

function Sidebar({
  conversations,
  users,
  activeConversation,
  onSelectConversation,
  onStartConversation,
  onShowProfile,
  onShowNewGroup,
  onLogout,
  currentUser,
  getConversationName,
  getConversationAvatar,
  otherUserMap,
  mobileShowChat,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showUserList, setShowUserList] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const searchRef = useRef(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowUserList(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredConversations = conversations.filter(conv => {
    const name = getConversationName(conv).toLowerCase();
    return name.includes(searchQuery.toLowerCase());
  });

  const availableUsers = users.filter(user => {
    // Check if conversation already exists with this user
    const existingConv = conversations.find(conv => {
      if (conv.type === 'direct') {
        const other = otherUserMap[conv.id];
        return other?.id === user.id;
      }
      return false;
    });
    return !existingConv && 
           user.display_name.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const handleUserClick = (user) => {
    if (onStartConversation) {
      onStartConversation(user.id);
    }
    setShowUserList(false);
    setSearchQuery('');
  };

  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-user" onClick={onShowProfile} role="button" tabIndex={0}>
          {currentUser?.avatar_path ? (
            <img 
              src={`/avatars/${currentUser.avatar_path}`} 
              alt="" 
              className="avatar avatar-sm"
            />
          ) : (
            <div className="avatar avatar-sm avatar-placeholder">
              {currentUser?.display_name?.[0]?.toUpperCase() || '?'}
            </div>
          )}
          <span className="user-name">{currentUser?.display_name || currentUser?.username}</span>
        </div>
        
        <div className="sidebar-actions">
          <button 
            className="btn-icon" 
            onClick={onShowNewGroup}
            title="New Group"
          >
            👥
          </button>
          
          <div className="dropdown">
            <button 
              className="btn-icon" 
              onClick={() => setShowMenu(!showMenu)}
              title="Menu"
            >
              ⋮
            </button>
            {showMenu && (
              <div className="dropdown-menu">
                <button onClick={onShowProfile} className="dropdown-item">
                  👤 Profile
                </button>
                <button onClick={onLogout} className="dropdown-item dropdown-danger">
                  🚪 Logout
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="sidebar-search" ref={searchRef}>
        <input
          type="text"
          placeholder="Search conversations or users..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setShowUserList(true);
          }}
          onFocus={() => searchQuery && setShowUserList(true)}
        />
        
        {showUserList && searchQuery && availableUsers.length > 0 && (
          <div className="user-list-dropdown">
            <div className="dropdown-header">Start new conversation</div>
            {availableUsers.map(user => (
              <button
                key={user.id}
                className="user-list-item"
                onClick={() => handleUserClick(user)}
              >
                {user.avatar_path ? (
                  <img src={`/avatars/${user.avatar_path}`} alt="" className="avatar avatar-xs" />
                ) : (
                  <div className="avatar avatar-xs avatar-placeholder">
                    {user.display_name[0]?.toUpperCase() || '?'}
                  </div>
                )}
                <span className="user-list-name">{user.display_name}</span>
                <span className={`status-indicator ${user.status === 'online' ? 'online' : 'offline'}`}>
                  {user.status === 'online' ? 'Online' : 'Offline'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="conversation-list">
        {filteredConversations.length === 0 && !searchQuery && (
          <div className="empty-state">
            <p>No conversations yet</p>
            <p className="empty-hint">Search for a user above to start chatting</p>
          </div>
        )}
        
        {filteredConversations.length === 0 && searchQuery && (
          <div className="empty-state">
            <p>No conversations found</p>
          </div>
        )}

        {filteredConversations.map(conv => {
          const isActive = conv.id === activeConversation;
          const avatarUrl = getConversationAvatar(conv);
          const name = getConversationName(conv);
          
          return (
            <button
              key={conv.id}
              className={`conversation-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectConversation(conv)}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="" className="avatar" />
              ) : (
                <div className="avatar avatar-placeholder">
                  {conv.type === 'group' ? '👥' : name[0]?.toUpperCase() || '?'}
                </div>
              )}
              
              <div className="conversation-info">
                <div className="conversation-header">
                  <span className="conversation-name">{name}</span>
                  {conv.last_message_at && (
                    <span className="conversation-time">
                      {format(new Date(conv.last_message_at || conv.updated_at), 'HH:mm')}
                    </span>
                  )}
                </div>
                <div className="conversation-preview">
                  {conv.unread_count > 0 && (
                    <span className="unread-badge">{conv.unread_count}</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default Sidebar;