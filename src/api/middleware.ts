import type { Context, Next } from 'hono';
import { ulid } from 'ulid';

type Env = {
  Bindings: {
    DB: D1Database;
    FILES: R2Bucket;
    ENVIRONMENT: string;
  };
  Variables: {
    userEmail: string;
  };
};

/**
 * Extract user email from Cloudflare Access JWT.
 * In development, falls back to a default dev user.
 */
export async function authMiddleware(c: Context<Env>, next: Next) {
  const jwt = c.req.header('CF-Access-JWT-Assertion');

  let email: string;

  if (jwt) {
    // Decode JWT payload (second segment, base64url encoded)
    try {
      const payload = JSON.parse(atob(jwt.split('.')[1]));
      email = payload.email;
    } catch {
      return c.json({ error: 'Invalid JWT' }, 401);
    }
  } else if (c.env.ENVIRONMENT === 'development') {
    // Development fallback
    email = 'dev@localhost';
  } else {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  if (!email) {
    return c.json({ error: 'No email in token' }, 401);
  }

  // Ensure user exists in database
  await ensureUser(c.env.DB, email);

  c.set('userEmail', email);
  await next();
}

/**
 * Create user record if it doesn't exist.
 */
async function ensureUser(db: D1Database, email: string): Promise<void> {
  const existing = await db
    .prepare('SELECT id FROM users WHERE email = ?')
    .bind(email)
    .first();

  if (!existing) {
    await db
      .prepare('INSERT INTO users (id, email, created_at) VALUES (?, ?, ?)')
      .bind(ulid(), email, new Date().toISOString())
      .run();
  }
}
