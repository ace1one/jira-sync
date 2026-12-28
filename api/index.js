// Vercel serverless entry point.
//
// vercel.json rewrites every /api/* request to this function, which hands it
// to the same Express app the Node process uses (server/app.js). The app is
// fully stateless — Jira credentials and the team list arrive as per-request
// headers from the browser's localStorage — so it runs on serverless as-is.
import app from '../server/app.js';

export default app;