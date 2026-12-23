import * as db from './db.js';

// Wipe existing data and seed a realistic sample team.
const state = db.getState();
state.teammates = [];
state.boards = [];
state.tasks = [];

const tm = (name, role, email, color) =>
  db.createTeammate({ name, role, email, color });

const alice = tm('Alice Johnson', 'Frontend Engineer', 'alice@team.dev', '#6366f1');
const bob = tm('Bob Smith', 'Backend Engineer', 'bob@team.dev', '#14b8a6');
const carol = tm('Carol Davis', 'QA Engineer', 'carol@team.dev', '#f59e0b');
const david = tm('David Lee', 'Full-stack Developer', 'david@team.dev', '#ec4899');

const boardWeb = db.createBoard({
  name: 'Web App Revamp',
  description: 'Redesign and rebuild the customer web app.',
  teammateId: alice.id,
  color: '#6366f1',
});
const boardApi = db.createBoard({
  name: 'API Platform',
  description: 'Core services and infrastructure.',
  teammateId: bob.id,
  color: '#14b8a6',
});
const boardQA = db.createBoard({
  name: 'QA & Stability',
  description: 'Bug triage and regression coverage.',
  teammateId: carol.id,
  color: '#f59e0b',
});
const boardMobile = db.createBoard({
  name: 'Mobile Sync',
  description: 'Offline-first mobile experience.',
  teammateId: david.id,
  color: '#ec4899',
});

const task = (title, type, status, priority, teammateId, boardId, description = '') =>
  db.createTask({ title, type, status, priority, teammateId, boardId, description });

// Alice — Web App Revamp
task('Build responsive dashboard layout', 'task', 'in_progress', 'high', alice.id, boardWeb.id, 'Grid + cards for the main view.');
task('Implement dark mode toggle', 'task', 'todo', 'medium', alice.id, boardWeb.id);
task('Fix chart rendering on Safari', 'bug', 'in_progress', 'urgent', alice.id, boardWeb.id, 'Charts clip on resize.');
task('Add loading skeletons', 'task', 'done', 'low', alice.id, boardWeb.id);
task('Navbar overflows on mobile', 'bug', 'todo', 'high', alice.id, boardWeb.id);

// Bob — API Platform
task('Design auth service schema', 'task', 'done', 'high', bob.id, boardApi.id);
task('Implement rate limiting', 'task', 'in_progress', 'medium', bob.id, boardApi.id);
task('Memory leak in worker pool', 'bug', 'todo', 'urgent', bob.id, boardApi.id, 'OOM after ~6h under load.');
task('Write OpenAPI docs', 'task', 'todo', 'low', bob.id, boardApi.id);
task('Cache invalidation race', 'bug', 'in_progress', 'high', bob.id, boardApi.id);

// Carol — QA & Stability
task('Create regression test suite', 'task', 'in_progress', 'high', carol.id, boardQA.id);
task('Triage incoming bug reports', 'task', 'in_progress', 'medium', carol.id, boardQA.id);
task('Flaky login test', 'bug', 'todo', 'medium', carol.id, boardQA.id);
task('Document QA process', 'task', 'done', 'low', carol.id, boardQA.id);

// David — Mobile Sync
task('Offline storage layer', 'task', 'in_progress', 'high', david.id, boardMobile.id);
task('Sync conflict resolution', 'task', 'todo', 'urgent', david.id, boardMobile.id);
task('Push notifications not firing', 'bug', 'todo', 'high', david.id, boardMobile.id);
task('App crashes on cold start', 'bug', 'in_progress', 'urgent', david.id, boardMobile.id);

db.commit();

const stats = db.getStats();
console.log('🌱 Seeded sample data:');
console.log(`   Teammates: ${stats.totals.teammates}`);
console.log(`   Boards:    ${stats.totals.boards}`);
console.log(`   Tasks:     ${stats.totals.tasks}`);
console.log(`   Bugs:      ${stats.totals.bugs} (${stats.totals.openBugs} open)`);
console.log('\nRun the app with: npm run dev');