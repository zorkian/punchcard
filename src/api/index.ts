import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { authMiddleware } from './middleware';
import items from './items';
import tasks from './tasks';
import completions from './completions';
import readings from './readings';

type Bindings = {
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT: string;
};

type Variables = {
  userEmail: string;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

// CORS for local development
app.use('/api/*', cors());

// Health check (before auth middleware)
app.get('/api/health', (c) => {
  return c.json({ status: 'ok', environment: c.env.ENVIRONMENT });
});

// Auth middleware for all other API routes
app.use('/api/*', authMiddleware);

// Mount route handlers
app.route('/api', items);
app.route('/api', tasks);
app.route('/api', completions);
app.route('/api', readings);

export default app;
