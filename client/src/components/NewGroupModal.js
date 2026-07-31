import React, { useState } from 'react';
import { conversationsApi } from '../api';
import { useApp } from '../App';

function NewGroupModal({ users, onClose }) {
  const [groupName, setGroupName] = useState('');
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { fetchConversations } = useApp();

  const toggleMember = (userId) => {
    setSelectedMembers(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  const selectAll = () => {
    setSelectedMembers(users.map(u => u.id));
  };

  const deselectAll = () => {
    setSelectedMembers([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!groupName.trim()) {
      setError('Group name is required');
      return;
    }

    setLoading(true);
    setError('');

    try {
      await conversationsApi.createGroup(groupName, selectedMembers);
      fetchConversations();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create group');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-group" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Create New Group</h2>
          <button className="btn-icon modal-close" onClick={onClose}>&times;</button>
        </div>

        {error && (
          <div className="auth-error" role="alert">&nbsp;&nbsp;{error}</div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Group Name *</label>
            <input
              type="text"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="Enter group name"
              autoFocus
            />
          </div>

          {users.length > 0 && (
            <div className="form-group">
              <div className="members-header">
                <label>Add Members</label>
                <div className="members-actions">
                  <button type="button" className="btn-link btn-sm" onClick={selectAll}>Select All</button>
                  <button type="button" className="btn-link btn-sm" onClick={deselectAll}>Clear</button>
                </div>
              </div>

              <div className="members-list">
                {users.map(user => (
                  <label key={user.id} className="member-checkbox">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(user.id)}
                      onChange={() => toggleMember(user.id)}
                    />
                    <span className="member-avatar">
                      {user.avatar_path ? (
                        <img src={`/avatars/${user.avatar_path}`} alt="" className="avatar avatar-xs" />
                      ) : (
                        <div className="avatar avatar-xs avatar-placeholder">{user.display_name[0]?.toUpperCase() || '?'}</div>
                      )}
                    </span>
                    <span className="member-name">{user.display_name}</span>
                    <span className={`status-dot ${user.status === 'online' ? 'online' : ''}`}></span>
                  </label>
                ))}
              </div>

              {selectedMembers.length > 0 && (
                <div className="selected-count">
                  {selectedMembers.length} member(s) selected
                </div>
              )}
            </div>
          )}

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={loading || !groupName.trim()}>
              {loading ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default NewGroupModal;