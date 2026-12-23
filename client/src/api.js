import { credsHeaders } from './credentials.js';

const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...credsHeaders() },
    ...options,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data.error) message = data.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.json();
}

export const api = {
  // Teammates
  getTeammates: () => request('/teammates'),
  createTeammate: (body) => request('/teammates', { method: 'POST', body: JSON.stringify(body) }),
  updateTeammate: (id, body) => request(`/teammates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteTeammate: (id) => request(`/teammates/${id}`, { method: 'DELETE' }),

  // Boards
  getBoards: (teammateId) => request(`/boards${teammateId ? `?teammateId=${teammateId}` : ''}`),
  createBoard: (body) => request('/boards', { method: 'POST', body: JSON.stringify(body) }),
  updateBoard: (id, body) => request(`/boards/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  deleteBoard: (id) => request(`/boards/${id}`, { method: 'DELETE' }),

  // Tasks & bugs
  getTasks: (params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ).toString();
    return request(`/tasks${qs ? `?${qs}` : ''}`);
  },
  createTask: (body) => request('/tasks', { method: 'POST', body: JSON.stringify(body) }),
  updateTask: (id, body) => request(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
  updateTaskStatus: (id, status) => request(`/tasks/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),

  // Stats
  getStats: () => request('/stats'),
};
