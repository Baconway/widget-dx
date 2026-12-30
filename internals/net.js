// taken from dxpi
import { error } from "console";
import { Agent, fetch as undiciFetch } from "undici";

const LOGIN_PAGE =
  "https://lng-tgk-aime-gw.am-all.net/common_auth/login?site_id=maimaidxex&redirect_url=https://maimaidx-eng.com/maimai-mobile/&back_url=https://maimai.sega.com/";
const LOGIN_URL = "https://lng-tgk-aime-gw.am-all.net/common_auth/login/sid";
const END_PAGE = "https://maimaidx-eng.com/maimai-mobile/home/";
const ERROR_PATH = "/maimai-mobile/error/";
const MAX_REDIRECTS = 10;

export const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  // undici 6 only auto-decompresses gzip, deflate, and br (not zstd).
  "Accept-Encoding": "gzip, deflate, br",
};

// Single keep-alive connection keeps login and subsequent scrapes on the same upstream network/backend.
export function createLoginAgent() {
  return new Agent({
    connections: 1,
    keepAliveTimeout: 60_000,
    keepAliveMaxTimeout: 60_000,
  });
}

export function sessionFetch(url, init = {}, agent) {
  return undiciFetch(url, agent ? { ...init, dispatcher: agent } : init);
}

export function parseSetCookies(cookieArr = []) {
  return cookieArr
    .map((header) => header.split(";")[0].trim())
    .filter(Boolean)
    .join("; ");
}

export function mergeCookies(current = "", incoming = "") {
  const jar = new Map();
  const left = Array.isArray(current) ? parseSetCookies(current) : current;
  const right = Array.isArray(incoming) ? parseSetCookies(incoming) : incoming;

  for (const part of `${left}; ${right}`.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) jar.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
  }

  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
}

export function get_clal(cookieArr) {
  if (!cookieArr || cookieArr.length <= 0) return;

  const extracted_cookie = cookieArr.find((cookie) =>
    cookie.startsWith("clal="),
  );

  if (extracted_cookie) {
    const extractedParts = extracted_cookie
      .split(";")
      .map((cookie_section) => cookie_section.trim());
    let clalValue = extractedParts[0];

    clalValue = clalValue?.split("=")[1];

    return {
      cookie: clalValue,
    };
  } else return;
}

async function networkCheck(loginPage = LOGIN_PAGE) {
  try {
    const statusCall = await sessionFetch(loginPage, {
      method: "GET",
      headers: DEFAULT_HEADERS,
    });

    if (statusCall.status !== 200) {
      await statusCall.arrayBuffer();
      return {
        status: 404,
        message: "Could not establish connection with server",
        cookies: [],
        retention: "1",
      };
    }

    const html = await statusCall.text();
    const retentionMatch = html.match(
      /name=["']retention["'][^>]*value=["']([^"']+)["']/i,
    );

    return {
      status: statusCall.status,
      message: "Server connection established",
      cookies: statusCall.headers.getSetCookie(),
      retention: retentionMatch?.[1] ?? "1",
    };
  } catch {
    error("Server went offline");

    return {
      status: 503,
      message: "Server connection could not be established",
      cookies: [],
      retention: "1",
    };
  }
}

export async function sid_login(sid, password, options = {}) {
  const { loginPage = LOGIN_PAGE, loginUrl = LOGIN_URL } = options;
  const sidValue = typeof sid === "string" ? sid : sid?.value;
  const passwordValue = typeof password === "string" ? password : password?.value;

  const { status, cookies, retention } = await networkCheck(loginPage);
  if (status !== 200 || !sidValue || !passwordValue) {
    return { cookie: null, cookies: null };
  }

  const form = new URLSearchParams({
    retention,
    sid: sidValue,
    password: passwordValue,
  });

  const call = await sessionFetch(loginUrl, {
    method: "POST",
    headers: {
      ...DEFAULT_HEADERS,
      "Content-Type": "application/x-www-form-urlencoded",
      Referer: loginPage,
      Cookie: parseSetCookies(cookies),
    },
    body: form.toString(),
    redirect: "manual",
  });
  await call.arrayBuffer();

  const clal = get_clal(call.headers.getSetCookie());
  if (!clal?.cookie) return { cookie: null, cookies: null };
  return { cookie: clal.cookie };
}

export async function NET_login(clal_cookie, agent, options = {}) {
  const { loginPage = LOGIN_PAGE, endPage = END_PAGE } = options;
  const cleanClal = String(clal_cookie ?? "")
    .trim()
    .replace(/^clal=/, "");
  if (!cleanClal) return null;

  const gatewayRes = await sessionFetch(loginPage, {
    method: "GET",
    headers: {
      ...DEFAULT_HEADERS,
      Cookie: `clal=${cleanClal}`,
    },
    redirect: "manual",
  });
  await gatewayRes.arrayBuffer();

  const firstLocation = gatewayRes.headers.get("location");
  if (gatewayRes.status !== 302 || !firstLocation) return null;

  const endUrl = new URL(endPage);
  let nextUrl = new URL(firstLocation, loginPage);
  if (nextUrl.origin !== endUrl.origin) return null;

  const ownAgent = agent ? null : createLoginAgent();
  const activeAgent = agent ?? ownAgent;
  let gameCookies = "";
  let refererUrl = loginPage;

  try {
    for (let hops = 0; hops < MAX_REDIRECTS; hops++) {
      const res = await sessionFetch(
        nextUrl.href,
        {
          method: "GET",
          headers: {
            ...DEFAULT_HEADERS,
            ...(gameCookies ? { Cookie: gameCookies } : {}),
            Referer: refererUrl,
          },
          redirect: "manual",
        },
        activeAgent,
      );
      // Draining keeps the single HTTP/1.1 keep-alive socket open in undici.
      await res.arrayBuffer();

      gameCookies = mergeCookies(gameCookies, res.headers.getSetCookie());

      const location = res.headers.get("location");
      if (!location) {
        if (nextUrl.href === endUrl.href && res.status === 200 && gameCookies) {
          return gameCookies;
        }
        return null;
      }

      const resolved = new URL(location, nextUrl.href);
      if (resolved.origin !== endUrl.origin || resolved.pathname === ERROR_PATH) {
        return null;
      }
      if (resolved.href === endUrl.href) {
        return gameCookies || null;
      }

      refererUrl = nextUrl.href;
      nextUrl = resolved;
    }

    return null;
  } finally {
    if (ownAgent) await ownAgent.close();
  }
}
