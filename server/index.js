// Node process entry point (Render blueprint / local `npm start`).
// The Express app itself lives in app.js so the same code can also run as
// the Vercel "server" service (entrypoint in vercel.json) without listen().
import app from './app.js';

const PORT = process.env.PORT || 4000;

app.listen(PORT, () => {
  console.log(`✅ API server running at http://localhost:${PORT}`);
});