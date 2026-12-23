import React, { useState } from 'react';
import { useJira } from '../App.jsx';
import { jiraApi } from '../jiraApi.js';

export default function ConnectBanner() {
  const { status, refreshStatus } = useJira();
  const [refreshing, setRefreshing] = useState(false);

  if (!status) return null;

  const user = status.user;

  const refresh = async () => {
    setRefreshing(true);
    try {
      await jiraApi.refresh();
      await refreshStatus();
      // Force pages to refetch by reloading data via a custom event.
      window.dispatchEvent(new Event('jira-refresh'));
    } catch (err) {
      alert(err.message);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="connect-banner">
      <div className="connect-left">
        <span className="connect-dot" />
        <span className="connect-text">
          Connected to Jira
          {user?.name ? (
            <>
              {' '}as <strong>{user.name}</strong>
            </>
          ) : null}
          {status.baseUrl ? <span className="connect-url"> · {status.baseUrl.replace('https://', '')}</span> : null}
        </span>
      </div>
      <button className="btn btn-sm" onClick={refresh} disabled={refreshing}>
        {refreshing ? (<><i className="fa-solid fa-rotate fa-spin" aria-hidden="true" /> Refreshing…</>) : (<><i className="fa-solid fa-rotate" aria-hidden="true" /> Refresh</>)}
      </button>
    </div>
  );
}