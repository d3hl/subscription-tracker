import type { MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';

import type { SessionStore } from './sessions.js';

export const SESSION_COOKIE = 'subtrack_session';

export interface GuardDeps {
  sessions: SessionStore;
  publicUrl: string;
  now: () => Date;
}

const NO_PASSWORD_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>subtrack</title>
  </head>
  <body>
    <p>No password is set. Run "subtrack set-password" on the server, then reload this page.</p>
  </body>
</html>`;

function originOf(value: string | undefined): string | null {
  if (value === undefined || value === '') {
    return null;
  }
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function requestOrigin(
  origin: string | undefined,
  referer: string | undefined,
): string | null {
  if (origin !== undefined) {
    return originOf(origin);
  }
  return originOf(referer);
}

export function createGuard(deps: GuardDeps): MiddlewareHandler {
  const expectedOrigin = new URL(deps.publicUrl).origin;

  return async (c, next) => {
    if (deps.sessions.getPasswordHash() === null) {
      return c.html(NO_PASSWORD_PAGE, 503);
    }

    const method = c.req.method;
    const safe = method === 'GET' || method === 'HEAD';
    if (!safe) {
      const origin = requestOrigin(
        c.req.header('Origin'),
        c.req.header('Referer'),
      );
      if (origin !== expectedOrigin) {
        return c.text('Forbidden', 403);
      }
    }

    if (c.req.path === '/login' || c.req.path === '/app.js') {
      return next();
    }

    const token = getCookie(c, SESSION_COOKIE);
    if (token === undefined || !deps.sessions.check(token, deps.now())) {
      if (safe) {
        return c.redirect('/login', 302);
      }
      return c.text('Unauthorized', 401);
    }

    return next();
  };
}
