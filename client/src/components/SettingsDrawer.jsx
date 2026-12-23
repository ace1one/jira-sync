import React, { useEffect, useState } from 'react';
import { jiraApi } from '../jiraApi.js';
import { getCredentials, setCredentials, clearCredentials } from '../credentials.js';

// Right-side drawer for entering the Jira connection.
// Opens automatically on the first visit (nothing saved in localStorage yet)
// and can be reopened any time from the sidebar pill / setup screens.
// Credentials are stored in THIS browser only and sent to the app's own
// server as headers on every API call (see credentials.js).
export default function SettingsDrawer({ open, onClose, onSaved, onRemoved }) {
  const [baseUrl, setBaseUrl] = useState('');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const existing = getCredentials();

  // (Re)initialize the form each time the drawer opens.
  useEffect(() => {
    if (!open) return;
    const c = getCredentials();
    setBaseUrl(c?.baseUrl || '');
    setEmail(c?.email || '');
    setToken(c?.token || '');
    setError('');
    setSaving(false);
  }, [open]);

  if (!open) return null;

  const save = async () => {
    setError('');
    if (!baseUrl.trim() || !email.trim() || !token.trim()) {
      setError('All three fields are required.');
      return;
    }
    setSaving(true);
    try {
      // Apply first so the test call below carries the new credentials.
      setCredentials({ baseUrl, email, token });
      const st = await jiraApi.status();
      if (st.connected) {
        onSaved?.(st);
      } else {
        // Bad credentials — don't leave them in localStorage.
        clearCredentials();
        setError(st.message || 'Jira rejected these credentials. Check the email and API token, then try again.');
      }
    } catch (err) {
      clearCredentials();
      setError(err.message || 'Could not reach the server. Try again.');
    } finally {
      setSaving(false);
    }
  };

  const remove = () => {
    clearCredentials();
    onRemoved?.();
  };

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside
        className="drawer"
        role="dialog"
        aria-label="Jira connection settings"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <h2>
            <i className="fa-solid fa-plug-circle-bolt" aria-hidden="true" /> Connect Jira
          </h2>
          <button className="drawer-close" onClick={onClose} aria-label="Close">
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>

        <p className="drawer-lead">
          Enter your Jira connection details. They are stored <strong>only in this
          browser</strong> (localStorage) and sent to this app&rsquo;s server to proxy
          Jira calls — never saved in the repo or on the server.
        </p>

        <label className="drawer-field">
          <span>Jira site URL</span>
          <input
            type="url"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://your-company.atlassian.net"
            autoFocus
            spellCheck={false}
          />
        </label>

        <label className="drawer-field">
          <span>Atlassian account email</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@your-company.com"
            spellCheck={false}
          />
        </label>

        <label className="drawer-field">
          <span>API token</span>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Your API token"
            autoComplete="off"
          />
          <span className="drawer-hint">
            Create one at{' '}
            <a
              href="https://id.atlassian.com/manage-profile/security/api-tokens"
              target="_blank"
              rel="noreferrer"
            >
              id.atlassian.com → Security → API tokens
            </a>
            .
          </span>
        </label>

        {error && <div className="drawer-error">{error}</div>}

        <div className="drawer-actions">
          <button className="btn btn-primary" onClick={save} disabled={saving}>
            {saving ? (
              <>
                <i className="fa-solid fa-circle-notch fa-spin" aria-hidden="true" /> Testing…
              </>
            ) : existing ? (
              'Test & update'
            ) : (
              'Test & save'
            )}
          </button>
          {existing && (
            <button className="btn btn-ghost" onClick={remove} disabled={saving}>
              Remove saved credentials
            </button>
          )}
        </div>

        {existing && (
          <p className="drawer-existing">
            Saved for <strong>{existing.email}</strong> at{' '}
            {existing.baseUrl.replace(/^https?:\/\//, '')}
          </p>
        )}
      </aside>
    </div>
  );
}