// Radio Browser (https://api.radio-browser.info): server discovery with failover, throttled and cached queries.
import type { Station } from "../data/stations";

const DISCOVERY = "https://all.api.radio-browser.info/json/servers";
const FALLBACK_SERVERS = ["de1.api.radio-browser.info", "de2.api.radio-browser.info", "fi1.api.radio-browser.info"];
const TIMEOUT_MS = 10000;
const CACHE_MS = 10 * 60 * 1000;
const PLAYABLE_CODECS = new Set(["MP3", "AAC", "AAC+"]);

interface RadioBrowserStation {
  stationuuid: string;
  name: string;
  url_resolved: string;
  homepage: string;
  country: string;
  countrycode: string;
  state: string;
  tags: string;
  codec: string;
  bitrate: number;
  lastcheckok: number;
  geo_lat: number | null;
  geo_long: number | null;
}

let servers: string[] | null = null;
const cache = new Map<string, { at: number; stations: Station[] }>();

async function withTimeout(url: string, outer?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const forward = () => controller.abort();
  outer?.addEventListener("abort", forward);
  try {
    return await fetch(url, { signal: controller.signal, headers: { "User-Agent": "Roveband/1.0 (NSH)" } });
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", forward);
  }
}

async function serverList(signal?: AbortSignal): Promise<string[]> {
  if (servers) return servers;
  try {
    const response = await withTimeout(DISCOVERY, signal);
    const list = ((await response.json()) as { name: string }[]).map((s) => s.name).filter((n) => n.endsWith(".api.radio-browser.info"));
    servers = [...new Set(list)].sort(() => Math.random() - 0.5);
  } catch {
    servers = [];
  }
  if (!servers.length) servers = [...FALLBACK_SERVERS];
  return servers;
}

/** GETs a path on the first server that answers, moving a failing server to the back. */
async function request(path: string, signal?: AbortSignal): Promise<RadioBrowserStation[]> {
  const list = await serverList(signal);
  let lastError: unknown = null;
  for (const host of [...list]) {
    if (signal?.aborted) throw new Error("aborted");
    try {
      const response = await withTimeout(`https://${host}${path}`, signal);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as RadioBrowserStation[];
    } catch (error) {
      lastError = error;
      servers = [...list.filter((h) => h !== host), host];
    }
  }
  throw lastError ?? new Error("Radio Browser unavailable");
}

// The directory names some regions in its own way ("Taiwan, Republic Of China"); these are the names Roveband uses.
const REGION_NAMES: Record<string, string> = { HK: "Hong Kong, China", MO: "Macao, China", TW: "Taiwan, China" };

// Broadcasters run for political advocacy, and the stations of movements of that kind, are left out of the directory's
// results: Roveband carries music, culture and city radio, not advocacy. Matched on the name, homepage and stream.
const LEFT_OUT =
  /\b(voa|rfa|ntd)\b|voice of america|美[国國]之音|radio free asia|自由[亚亞]洲|希望之[声聲]|sound ?of ?hope|大[纪紀]元|epoch ?times|新唐人|ntdtv|法[轮輪]|falun|明慧|minghui|[热熱]血[时時][报報]|passion ?times|[台臺][湾灣]之音|radio taiwan international|rti\.org\.tw|民本[电電][台臺]|supreme master|清海无上[师師]|清海無上師/i;

const titleCase = (tag: string) => tag.replace(/\b\w/g, (c) => c.toUpperCase());

function toStation(raw: RadioBrowserStation): Station | null {
  const stream = raw.url_resolved?.trim();
  if (!stream?.startsWith("https://") || raw.lastcheckok !== 1) return null;
  if (raw.codec && !PLAYABLE_CODECS.has(raw.codec.toUpperCase())) return null;
  const name = raw.name.trim().replace(/\s+/g, " ");
  if (!name || LEFT_OUT.test(`${name} ${raw.homepage ?? ""} ${stream}`)) return null;
  const firstTag = raw.tags.split(",").map((t) => t.trim()).find(Boolean);
  const country = REGION_NAMES[raw.countrycode?.toUpperCase()] ?? raw.country;
  const city = raw.state?.trim() || country;
  return {
    id: raw.stationuuid,
    name,
    city,
    place: raw.state?.trim() ? `${country} · ${raw.state.trim()}` : country,
    country,
    countryCode: raw.countrycode,
    genre: firstTag ? titleCase(firstTag) : "Radio",
    code: name.replace(/[^A-Za-z0-9]/g, "").slice(0, 5).toUpperCase() || "FM",
    lon: raw.geo_long ?? Number.NaN,
    lat: raw.geo_lat ?? Number.NaN,
    stream,
    homepage: raw.homepage || undefined,
    codec: raw.codec || undefined,
    bitrate: raw.bitrate || undefined,
  };
}

async function query(params: Record<string, string>, signal?: AbortSignal): Promise<Station[]> {
  const search = new URLSearchParams({
    hidebroken: "true",
    is_https: "true",
    order: "clickcount",
    reverse: "true",
    limit: "40",
    ...params,
  }).toString();
  const hit = cache.get(search);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.stations;
  const raw = await request(`/json/stations/search?${search}`, signal);
  const seen = new Set<string>();
  const stations = raw
    .map(toStation)
    .filter((s): s is Station => !!s && !seen.has(s.id) && (seen.add(s.id), true))
    .slice(0, 30);
  cache.set(search, { at: Date.now(), stations });
  return stations;
}

/** Stations whose name matches, most listened first; HTTPS and playable codecs only. */
export const searchStations = (text: string, signal?: AbortSignal) => query({ name: text.trim() }, signal);

/** The most listened stations of a country (ISO 3166-1 alpha-2). */
export const stationsOfCountry = (countryCode: string, signal?: AbortSignal) => query({ countrycode: countryCode }, signal);
