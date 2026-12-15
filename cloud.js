// Online mode: Supabase login (email + password) and one portfolio row per user.
// It is on when SUPABASE_URL and SUPABASE_KEY are set. Without them the app runs locally:
// no login, data in data/assets.json.
const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_KEY = (process.env.SUPABASE_KEY || '').trim();
const ACCESS_COOKIE = 'tm_access';
const REFRESH_COOKIE = 'tm_refresh';
const REFRESH_MAX_AGE = 60 * 60 * 24 * 60;
const USER_CACHE_MS = 5 * 60 * 1000;

export const isHosted = Boolean(process.env.HOSTED);
export const isCloud = Boolean(SUPABASE_URL && SUPABASE_KEY);

const userCache = new Map();

async function supabase(path, { token, headers, ...options } = {}) {
  let response;

  try {
    response = await fetch(`${SUPABASE_URL}${path}`, {
      ...options,
      headers: {
        apikey: SUPABASE_KEY,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      }
    });
  } catch {
    throw Object.assign(new Error('Could not reach Supabase. Try again.'), { status: 502 });
  }

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const message = body?.msg || body?.error_description || body?.message || `Supabase error: ${response.status}`;
    throw Object.assign(new Error(message), { status: 502, upstreamStatus: response.status });
  }

  return body;
}

// 429 and 5xx are temporary, so they must not end the session.
function isRejected(error) {
  return [400, 401, 403].includes(error.upstreamStatus);
}

function readCookies(req) {
  const cookies = {};

  for (const part of (req.headers.cookie || '').split(';')) {
    const index = part.indexOf('=');

    if (index > 0) {
      try {
        cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        // Skip a malformed cookie.
      }
    }
  }

  return cookies;
}

// The browser code never sees the tokens: HttpOnly, and Strict keeps other sites from using them.
const cookieOptions = { httpOnly: true, sameSite: 'strict', secure: isHosted, path: '/' };

function setSession(res, session) {
  res.cookie(ACCESS_COOKIE, session.access_token, {
    ...cookieOptions,
    maxAge: Math.max((session.expires_in || 3600) - 60, 1) * 1000
  });
  res.cookie(REFRESH_COOKIE, session.refresh_token, { ...cookieOptions, maxAge: REFRESH_MAX_AGE * 1000 });
}

function clearSession(res) {
  res.clearCookie(ACCESS_COOKIE, cookieOptions);
  res.clearCookie(REFRESH_COOKIE, cookieOptions);
}

async function getUser(token) {
  const cached = userCache.get(token);

  if (cached && cached.until > Date.now()) {
    return cached.user;
  }

  const user = await supabase('/auth/v1/user', { token });

  if (userCache.size > 200) {
    userCache.clear();
  }

  userCache.set(token, { user, until: Date.now() + USER_CACHE_MS });
  return user;
}

async function loadSession(req, res) {
  const cookies = readCookies(req);

  if (cookies[ACCESS_COOKIE]) {
    try {
      return { token: cookies[ACCESS_COOKIE], user: await getUser(cookies[ACCESS_COOKIE]) };
    } catch (error) {
      if (!isRejected(error)) {
        throw error;
      }
    }
  }

  if (!cookies[REFRESH_COOKIE]) {
    return null;
  }

  try {
    const session = await supabase('/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: cookies[REFRESH_COOKIE] })
    });
    setSession(res, session);
    return { token: session.access_token, user: session.user };
  } catch (error) {
    if (!isRejected(error)) {
      throw error;
    }

    clearSession(res);
    return null;
  }
}

// Registers the login routes, then guards every /api route added after this call.
export function setupAuth(app, route) {
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');

    // A hosted copy without login must refuse to work, not run open to everyone.
    if (isHosted && !isCloud) {
      res.status(500).json({ error: 'Set SUPABASE_URL and SUPABASE_KEY in the hosting settings.' });
      return;
    }

    next();
  });

  app.get('/api/session', route(async (req, res) => {
    const session = isCloud ? await loadSession(req, res) : null;
    res.json({ loginRequired: isCloud, email: session?.user.email || null });
  }));

  if (!isCloud) {
    return;
  }

  app.post('/api/login', route(async (req, res) => {
    const email = String(req.body?.email || '').trim();
    const password = String(req.body?.password || '');

    if (!email || !password) {
      res.status(400).json({ error: 'Enter your email and password.' });
      return;
    }

    try {
      const session = await supabase('/auth/v1/token?grant_type=password', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setSession(res, session);
      res.json({ email: session.user.email });
    } catch (error) {
      if (!isRejected(error)) {
        throw error;
      }

      res.status(400).json({ error: error.message });
    }
  }));

  app.post('/api/logout', route(async (req, res) => {
    const token = readCookies(req)[ACCESS_COOKIE];

    if (token) {
      userCache.delete(token);
      // scope=local: stay signed in on other devices.
      await supabase('/auth/v1/logout?scope=local', { method: 'POST', token }).catch(() => {});
    }

    clearSession(res);
    res.json({ ok: true });
  }));

  app.use('/api', route(async (req, res, next) => {
    req.session = await loadSession(req, res);

    if (!req.session) {
      res.status(401).json({ error: 'Please sign in.' });
      return;
    }

    next();
  }));
}

export async function readCloudData(req) {
  const { token, user } = req.session;
  const rows = await supabase(`/rest/v1/portfolio?select=data&user_id=eq.${encodeURIComponent(user.id)}`, { token });

  // No row yet means a new user. Any failure has already thrown, so it cannot look like an empty portfolio.
  return rows.length ? rows[0].data : { assets: [], buyTargets: [] };
}

export async function writeCloudData(req, data) {
  const { token, user } = req.session;

  await supabase('/rest/v1/portfolio?on_conflict=user_id', {
    method: 'POST',
    token,
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: user.id, data })
  });
}
