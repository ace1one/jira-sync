import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'data.json');

const EMPTY = { teammates: [], boards: [], tasks: [] };

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function load() {
  ensureDir();
  if (!fs.existsSync(DATA_FILE)) {
    save(EMPTY);
    return structuredClone(EMPTY);
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      teammates: parsed.teammates ?? [],
      boards: parsed.boards ?? [],
      tasks: parsed.tasks ?? [],
    };
  } catch (err) {
    console.error('Failed to read data.json, starting fresh:', err.message);
    return structuredClone(EMPTY);
  }
}

function save(data) {
  ensureDir();
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE);
}

let state = load();

export function getState() {
  return state;
}

export function commit() {
  save(state);
}

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

export function now() {
  return new Date().toISOString();
}

// ---- Teammates ----
export function listTeammates() {
  return state.teammates;
}

export function getTeammate(id) {
  return state.teammates.find((t) => t.id === id) || null;
}

export function createTeammate(input) {
  const teammate = {
    id: uid('tm'),
    name: (input.name || '').trim() || 'Unnamed',
    role: (input.role || '').trim(),
    email: (input.email || '').trim(),
    color: input.color || randomColor(),
    createdAt: now(),
  };
  state.teammates.push(teammate);
  commit();
  return teammate;
}

export function updateTeammate(id, input) {
  const teammate = getTeammate(id);
  if (!teammate) return null;
  if (input.name !== undefined) teammate.name = (input.name || '').trim() || teammate.name;
  if (input.role !== undefined) teammate.role = (input.role || '').trim();
  if (input.email !== undefined) teammate.email = (input.email || '').trim();
  if (input.color !== undefined) teammate.color = input.color;
  commit();
  return teammate;
}

export function deleteTeammate(id) {
  const before = state.teammates.length;
  state.teammates = state.teammates.filter((t) => t.id !== id);
  // Cascade: remove boards and tasks owned by this teammate.
  state.boards = state.boards.filter((b) => b.teammateId !== id);
  state.tasks = state.tasks.filter((t) => t.teammateId !== id);
  commit();
  return state.teammates.length < before;
}

// ---- Boards ----
export function listBoards(filter = {}) {
  let rows = state.boards;
  if (filter.teammateId) rows = rows.filter((b) => b.teammateId === filter.teammateId);
  return rows;
}

export function getBoard(id) {
  return state.boards.find((b) => b.id === id) || null;
}

export function createBoard(input) {
  const board = {
    id: uid('bd'),
    name: (input.name || '').trim() || 'Untitled board',
    description: (input.description || '').trim(),
    teammateId: input.teammateId || null,
    color: input.color || randomColor(),
    createdAt: now(),
  };
  state.boards.push(board);
  commit();
  return board;
}

export function updateBoard(id, input) {
  const board = getBoard(id);
  if (!board) return null;
  if (input.name !== undefined) board.name = (input.name || '').trim() || board.name;
  if (input.description !== undefined) board.description = (input.description || '').trim();
  if (input.teammateId !== undefined) board.teammateId = input.teammateId;
  if (input.color !== undefined) board.color = input.color;
  commit();
  return board;
}

export function deleteBoard(id) {
  const before = state.boards.length;
  state.boards = state.boards.filter((b) => b.id !== id);
  state.tasks = state.tasks.filter((t) => t.boardId !== id);
  commit();
  return state.boards.length < before;
}

// ---- Tasks (includes bugs; type distinguishes them) ----
const STATUSES = ['todo', 'in_progress', 'done'];
const TYPES = ['task', 'bug'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export function listTasks(filter = {}) {
  let rows = state.tasks;
  if (filter.teammateId) rows = rows.filter((t) => t.teammateId === filter.teammateId);
  if (filter.boardId) rows = rows.filter((t) => t.boardId === filter.boardId);
  if (filter.type && TYPES.includes(filter.type)) rows = rows.filter((t) => t.type === filter.type);
  if (filter.status && STATUSES.includes(filter.status)) rows = rows.filter((t) => t.status === filter.status);
  if (filter.priority && PRIORITIES.includes(filter.priority)) rows = rows.filter((t) => t.priority === filter.priority);
  if (filter.search) {
    const q = filter.search.toLowerCase();
    rows = rows.filter(
      (t) =>
        (t.title || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
    );
  }
  return rows;
}

export function getTask(id) {
  return state.tasks.find((t) => t.id === id) || null;
}

export function createTask(input) {
  const task = {
    id: uid('tk'),
    title: (input.title || '').trim() || 'Untitled',
    description: (input.description || '').trim(),
    type: TYPES.includes(input.type) ? input.type : 'task',
    status: STATUSES.includes(input.status) ? input.status : 'todo',
    priority: PRIORITIES.includes(input.priority) ? input.priority : 'medium',
    teammateId: input.teammateId || null,
    boardId: input.boardId || null,
    dueDate: input.dueDate || null,
    createdAt: now(),
    updatedAt: now(),
  };
  state.tasks.push(task);
  commit();
  return task;
}

export function updateTask(id, input) {
  const task = getTask(id);
  if (!task) return null;
  if (input.title !== undefined) task.title = (input.title || '').trim() || task.title;
  if (input.description !== undefined) task.description = (input.description || '').trim();
  if (input.type !== undefined && TYPES.includes(input.type)) task.type = input.type;
  if (input.status !== undefined && STATUSES.includes(input.status)) task.status = input.status;
  if (input.priority !== undefined && PRIORITIES.includes(input.priority)) task.priority = input.priority;
  if (input.teammateId !== undefined) task.teammateId = input.teammateId;
  if (input.boardId !== undefined) task.boardId = input.boardId;
  if (input.dueDate !== undefined) task.dueDate = input.dueDate || null;
  task.updatedAt = now();
  commit();
  return task;
}

export function deleteTask(id) {
  const before = state.tasks.length;
  state.tasks = state.tasks.filter((t) => t.id !== id);
  commit();
  return state.tasks.length < before;
}

// ---- Stats ----
export function getStats() {
  const byTeammate = state.teammates.map((tm) => {
    const tasks = state.tasks.filter((t) => t.teammateId === tm.id);
    const bugs = tasks.filter((t) => t.type === 'bug');
    const openBugs = bugs.filter((t) => t.status !== 'done');
    return {
      teammateId: tm.id,
      boards: state.boards.filter((b) => b.teammateId === tm.id).length,
      totalTasks: tasks.length,
      totalBugs: bugs.length,
      openBugs: openBugs.length,
      doneTasks: tasks.filter((t) => t.status === 'done').length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      todo: tasks.filter((t) => t.status === 'todo').length,
    };
  });

  const all = state.tasks;
  const totals = {
    teammates: state.teammates.length,
    boards: state.boards.length,
    tasks: all.filter((t) => t.type === 'task').length,
    bugs: all.filter((t) => t.type === 'bug').length,
    openBugs: all.filter((t) => t.type === 'bug' && t.status !== 'done').length,
    done: all.filter((t) => t.status === 'done').length,
    inProgress: all.filter((t) => t.status === 'in_progress').length,
    todo: all.filter((t) => t.status === 'todo').length,
  };

  return { byTeammate, totals };
}

const PALETTE = [
  '#6366f1', '#ec4899', '#14b8a6', '#f59e0b', '#8b5cf6',
  '#ef4444', '#0ea5e9', '#22c55e', '#f97316', '#a855f7',
];

export function randomColor() {
  return PALETTE[Math.floor(Math.random() * PALETTE.length)];
}

export { STATUSES, TYPES, PRIORITIES };