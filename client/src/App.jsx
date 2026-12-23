import React, { createContext, useContext, useCallback, useEffect, useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import Dashboard from './pages/Dashboard.jsx';
import MyReport from './pages/MyReport.jsx';
import MyTeam from './pages/MyTeam.jsx';
import Browse from './pages/Browse.jsx';
import WorkLog from './pages/WorkLog.jsx';
import { jiraApi } from './jiraApi.js';
import { teamApi } from './teamApi.js';
import { hasCredentials } from './credentials.js';

const JiraContext = createContext(null);
export const useJira = () => useContext(JiraContext);

const TeamContext = createContext(null);
export const useTeam = () => useContext(TeamContext);

const MemberFilterContext = createContext(null);
export const useMemberFilter = () => useContext(MemberFilterContext);

/** True when the shared member filter shows this account (all mode = everyone). */
export function isMemberShown(filter, accountId) {
  if (!filter || !filter.mode || filter.mode === 'all') return true;
  return (filter.ids || []).includes(accountId);
}

export default function App() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [team, setTeam] = useState([]);
  // First run (nothing in localStorage yet) opens the connection drawer
  // automatically; it can be reopened any time via the sidebar pill.
  const [settingsOpen, setSettingsOpen] = useState(() => !hasCredentials());
  // Shared "which teammates am I looking at" filter (Dashboard / Team / Work Log).
  // Default: ALL members. The selection is shared across pages for the
  // session, so picking people once filters every relevant page.
  const [memberFilter, setMemberFilter] = useState({ mode: 'all', ids: [] });

  const selectAllMembers = useCallback(() => setMemberFilter({ mode: 'all', ids: [] }), []);

  const toggleMember = useCallback((accountId, allIds = []) => {
    setMemberFilter((prev) => {
      let ids;
      if (prev.mode === 'all') {
        ids = allIds.filter((id) => id !== accountId); // uncheck one from "all"
      } else if (prev.ids.includes(accountId)) {
        ids = prev.ids.filter((id) => id !== accountId);
      } else {
        ids = [...prev.ids, accountId];
      }
      // If everyone ends up selected, snap back to "all" mode.
      const allSelected = allIds.length > 0 && allIds.every((id) => ids.includes(id));
      return allSelected ? { mode: 'all', ids: [] } : { mode: 'some', ids };
    });
  }, []);

  const memberFilterValue = {
    mode: memberFilter.mode,
    ids: memberFilter.ids,
    selectAll: selectAllMembers,
    toggle: toggleMember,
    isShown: (accountId) => isMemberShown(memberFilter, accountId),
  };

  const refreshStatus = useCallback(async () => {
    try {
      const s = await jiraApi.status();
      setStatus(s);
    } catch (err) {
      setStatus({ configured: false, connected: false, reason: 'error', message: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const openSettings = useCallback(() => setSettingsOpen(true), []);

  // After the drawer saves (or removes) credentials: re-check the connection
  // and make every mounted page refetch its data.
  const afterCredentialsChange = useCallback(async () => {
    setSettingsOpen(false);
    await refreshStatus();
    window.dispatchEvent(new Event('jira-refresh'));
  }, [refreshStatus]);

  // Load the user's saved team once on mount.
  useEffect(() => {
    teamApi
      .list()
      .then(setTeam)
      .catch(() => setTeam([]));
  }, []);

  const addMember = useCallback(async (member) => {
    const saved = await teamApi.add(member);
    setTeam((prev) =>
      prev.some((m) => m.accountId === saved.accountId)
        ? prev.map((m) => (m.accountId === saved.accountId ? saved : m))
        : [...prev, saved]
    );
    return saved;
  }, []);

  const removeMember = useCallback(async (accountId) => {
    await teamApi.remove(accountId);
    setTeam((prev) => prev.filter((m) => m.accountId !== accountId));
  }, []);

  const value = { status, loading, refreshStatus, openSettings };
  const teamValue = { team, addMember, removeMember };

  return (
    <JiraContext.Provider value={value}>
      <TeamContext.Provider value={teamValue}>
        <MemberFilterContext.Provider value={memberFilterValue}>
          <Layout>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/my-report" element={<MyReport />} />
              <Route path="/team" element={<MyTeam />} />
              <Route path="/browse" element={<Browse />} />
              <Route path="/work-log" element={<WorkLog />} />
              {/* Old URLs keep working — send them to the new pages. */}
              <Route path="/boards" element={<Navigate to="/browse" replace />} />
              <Route path="/issues" element={<Navigate to="/browse" replace />} />
              <Route path="/reports" element={<Navigate to="/team" replace />} />
              <Route path="*" element={<Dashboard />} />
            </Routes>
          </Layout>
          <SettingsDrawer
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            onSaved={afterCredentialsChange}
            onRemoved={afterCredentialsChange}
          />
        </MemberFilterContext.Provider>
      </TeamContext.Provider>
    </JiraContext.Provider>
  );
}
