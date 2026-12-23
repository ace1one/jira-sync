import React from 'react';
import { useJira } from '../App.jsx';

// Shown when Jira is not configured (no credentials saved in this browser)
// or the saved token is invalid. The fix is always the same: open the
// connection drawer and (re-)enter the credentials.
export default function SetupInstructions({ status }) {
  const { openSettings } = useJira();
  const configured = status?.configured;
  const connected = status?.connected;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Connect your Jira</h1>
          <p className="page-sub">
            Link this app to your Jira site to see your real teammates, boards, tasks,
            and bugs.
          </p>
        </div>
      </div>

      <div className="panel" style={{ maxWidth: 720 }}>
        <div className="panel-header">
          <h2>{connected ? 'Connection problem' : configured ? 'Almost there…' : 'Setup required'}</h2>
          <span className={`badge ${connected ? 'status-done' : 'status-todo'}`}>
            {connected ? 'Connected' : configured ? 'Configured' : 'Not configured'}
          </span>
        </div>
        <div className="setup-body">
          {!configured ? (
            <>
              <p className="setup-lead">
                No Jira connection is saved <strong>in this browser</strong> yet. Open the
                connection drawer and enter:
              </p>
              <ol className="setup-steps">
                <li>
                  Your <strong>Jira site URL</strong> (e.g.{' '}
                  <code>https://f1softinternational.atlassian.net</code>)
                </li>
                <li>The <strong>email</strong> of your Atlassian account</li>
                <li>
                  An <strong>API token</strong> — create one at{' '}
                  <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer">
                    id.atlassian.com → Security → API tokens
                  </a>
                </li>
              </ol>
              <p className="setup-lead">
                They are kept only in your browser&rsquo;s localStorage and used by this
                app&rsquo;s server to proxy Jira calls — nothing is stored in the repo.
              </p>
              <button className="btn btn-primary" onClick={openSettings}>
                <i className="fa-solid fa-plug" aria-hidden="true" /> Open Jira settings
              </button>
            </>
          ) : (
            <>
              <p className="setup-lead">
                Credentials are saved but Jira rejected the connection
                {status?.message ? ': ' : '.'}
              </p>
              {status?.message && <p className="setup-error">{status.message}</p>}
              <ul className="setup-steps">
                <li>Double-check the email matches the account that owns the token.</li>
                <li>Make sure the API token is valid and not revoked.</li>
                <li>Confirm the token has access to this Jira site.</li>
              </ul>
              <button className="btn btn-primary" onClick={openSettings}>
                <i className="fa-solid fa-gear" aria-hidden="true" /> Update Jira settings
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}