import React from 'react';

// Shown when Jira is not configured or the token is invalid.
export default function SetupInstructions({ status }) {
  const configured = status?.configured;
  const connected = status?.connected;

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1>Connect your Jira</h1>
          <p className="page-sub">
            Link this app to <code>f1softinternational.atlassian.net</code> to see your real
            teammates, boards, tasks, and bugs.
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
                The server is missing Jira credentials. Add them to a <code>.env</code> file in the
                project root:
              </p>
              <pre className="code-block">{`JIRA_BASE_URL=https://f1softinternational.atlassian.net
JIRA_EMAIL=you@your-company.com
JIRA_API_TOKEN=your_api_token_here`}</pre>
              <ol className="setup-steps">
                <li>
                  Create an API token at{' '}
                  <a href="https://id.atlassian.com/manage-profile/security/api-tokens" target="_blank" rel="noreferrer">
                    id.atlassian.com → Security → API tokens
                  </a>
                </li>
                <li>
                  Copy the <code>.env.example</code> file to <code>.env</code> and fill in your email
                  and the token.
                </li>
                <li>Restart the server (<code>npm start</code> or <code>npm run dev</code>).</li>
              </ol>
            </>
          ) : (
            <>
              <p className="setup-lead">
                Credentials are set but Jira rejected the connection
                {status?.message ? ': ' : '.'}
              </p>
              {status?.message && <p className="setup-error">{status.message}</p>}
              <ul className="setup-steps">
                <li>Double-check your <code>JIRA_EMAIL</code> matches the account that owns the token.</li>
                <li>Make sure the API token is valid and not revoked.</li>
                <li>Confirm the token has access to this Jira site.</li>
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}