import React, { useEffect, useRef, useState } from 'react';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import { teamApi } from '../teamApi.js';
import { useTeam } from '../App.jsx';
import { colorFor } from '../utils.js';

export default function AddMemberModal({ open, onClose }) {
  const { team, addMember } = useTeam();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const [addedIds, setAddedIds] = useState(new Set());
  const inputRef = useRef(null);

  // Clear the search box (and results) and keep focus in the input.
  const clearSearch = () => {
    setQuery('');
    setResults([]);
    setError(null);
    inputRef.current?.focus();
  };

  // Debounced user search.
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      teamApi
        .searchUsers(q)
        .then((r) => {
          setResults(r);
          setError(null);
        })
        .catch((err) => setError(err.message))
        .finally(() => setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [query, open]);

  // Reset when the modal closes.
  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setError(null);
      setAddedIds(new Set());
    }
  }, [open]);

  const teamIds = new Set(team.map((m) => m.accountId));

  const handleAdd = async (u) => {
    try {
      await addMember({ accountId: u.accountId, name: u.name, email: u.email, avatarUrl: u.avatarUrl });
      setAddedIds((prev) => new Set(prev).add(u.accountId));
      // Clear the search right away so the next teammate can be typed
      // without backspacing through the previous name.
      setQuery('');
      setResults([]);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <Modal open={open} title="Add team member" onClose={onClose}>
      <div className="add-member">
        <div className="input-wrap">
          <input
            ref={inputRef}
            className="input"
            placeholder="Search by name or email…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
          {query && (
            <button
              type="button"
              className="input-clear"
              onClick={clearSearch}
              aria-label="Clear search"
              title="Clear"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true" />
            </button>
          )}
        </div>

        {error && <div className="form-error">{error}</div>}

        {query.trim().length < 2 ? (
          <div className="empty add-member-hint">Type at least 2 letters to search your Jira directory.</div>
        ) : searching ? (
          <div className="page-loading">Searching…</div>
        ) : results.length === 0 ? (
          <div className="empty">No users found for “{query}”.</div>
        ) : (
          <div className="user-results">
            {results.map((u) => {
              const inTeam = teamIds.has(u.accountId);
              const justAdded = addedIds.has(u.accountId);
              return (
                <div className="user-result" key={u.accountId}>
                  <Avatar name={u.name} color={colorFor(u.accountId)} size={36} />
                  <div className="user-result-info">
                    <div className="user-result-name">{u.name}</div>
                    <div className="user-result-email">{u.email || '—'}</div>
                  </div>
                  {inTeam || justAdded ? (
                    <span className="badge status-done"><i className="fa-solid fa-check" aria-hidden="true" /> Added</span>
                  ) : (
                    <button className="btn btn-sm btn-primary" onClick={() => handleAdd(u)}>
                      + Add
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
