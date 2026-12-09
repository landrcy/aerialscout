/**
 * AerialScout — Listing Data Source Providers, Settings Storage & CSV/JSON Importers
 * Supports:
 *   1. Built-in Demo Mode (6 local sample listings)
 *   2. RapidAPI (real-time-real-estate-data.p.rapidapi.com)
 *   3. SimplyRETS MLS API (defaults to public sandbox simplyrets / simplyrets)
 *   4. Custom JSON Endpoint ({location}, {minPrice}, {limit})
 * Plus optional Cloudflare Worker CORS & Image Proxy URL.
 */

import { getDemoListings } from './sample-data.js';

const SETTINGS_STORAGE_KEY = 'aerialscout_settings_v1';
const PROFILE_STORAGE_KEY = 'aerialscout_pilot_profile_v1';

export const DEFAULT_SETTINGS = {
  provider: 'demo', // 'demo' | 'rapidapi' | 'simplyrets' | 'custom'
  proxyUrl: '',
  rapidApiKey: '',
  rapidApiHost: 'real-time-real-estate-data.p.rapidapi.com',
  simplyRetsUser: 'simplyrets',
  simplyRetsPass: 'simplyrets',
  customEndpointUrl: '',
  customAuthHeaderName: '',
  customAuthHeaderValue: '',
};

export const DEFAULT_PILOT_PROFILE = {
  pilotName: 'Alex Mercer',
  companyName: 'Skyline Aerial Media (FAA Part 107)',
  packagePrice: '$225',
  turnaround: '24-hour turnaround',
  portfolioUrl: 'https://your-drone-portfolio.example',
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings };
  merged.proxyUrl = (merged.proxyUrl || '').trim().replace(/\/+$/, '');
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

export function loadPilotProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PILOT_PROFILE };
    return { ...DEFAULT_PILOT_PROFILE, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PILOT_PROFILE };
  }
}

export function savePilotProfile(profile) {
  const merged = { ...DEFAULT_PILOT_PROFILE, ...profile };
  localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(merged));
  return merged;
}

export function getProviderDisplayName(provider) {
  switch (provider) {
    case 'rapidapi':
      return 'RapidAPI Real Estate';
    case 'simplyrets':
      return 'SimplyRETS MLS';
    case 'custom':
      return 'Custom JSON API';
    case 'demo':
    default:
      return 'Demo Mode';
  }
}

export function buildApiFetchUrl(targetUrl, proxyUrl) {
  const cleanProxy = (proxyUrl || '').trim().replace(/\/+$/, '');
  if (!cleanProxy) return targetUrl;
  return `${cleanProxy}/proxy?url=${encodeURIComponent(targetUrl)}`;
}

export function resolveImageUrlForBrowser(rawUrl, proxyUrl, useProxyForCrossOrigin = true) {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }

  let absolute;
  try {
    absolute = new URL(url, window.location.href).href;
  } catch {
    return url;
  }

  const sameOrigin = new URL(absolute).origin === window.location.origin;
  const cleanProxy = (proxyUrl || '').trim().replace(/\/+$/, '');

  if (!sameOrigin && useProxyForCrossOrigin && cleanProxy) {
    return `${cleanProxy}/image?url=${encodeURIComponent(absolute)}`;
  }
  return absolute;
}

function makePhotoEntry(listingId, url, idx, label = '') {
  return {
    id: `${listingId}-p${idx}`,
    url: String(url).trim(),
    label: label || `Photo ${idx + 1}`,
    status: 'unscanned',
    scores: null,
    topBucket: null,
    manualOverride: null,
    error: null,
  };
}

function parseNumber(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : 0;
  }
  return 0;
}

function extractPhotoUrls(raw) {
  const urls = [];
  const push = (val) => {
    if (!val) return;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed && !urls.includes(trimmed)) urls.push(trimmed);
    } else if (typeof val === 'object') {
      const candidate =
        val.url || val.href || val.src || val.photoUrl || val.photo_url || val.mixedSources?.jpeg?.[0]?.url;
      if (candidate) push(candidate);
    }
  };

  if (Array.isArray(raw)) {
    raw.forEach(push);
  } else if (typeof raw === 'string') {
    if (raw.includes('|')) {
      raw.split('|').forEach(push);
    } else if (raw.includes(';')) {
      raw.split(';').forEach(push);
    } else {
      push(raw);
    }
  } else if (raw && typeof raw === 'object') {
    push(raw);
  }

  return urls;
}

function normalizeGenericListing(raw, index, sourceLabel) {
  const id =
    String(
      raw.id ||
        raw.mlsId ||
        raw.property_id ||
        raw.zpid ||
        raw.listing_id ||
        `${sourceLabel.toLowerCase().replace(/\W+/g, '-')}-${Date.now()}-${index}`
    );

  // Address extraction across common real-estate APIs
  let address = '';
  let city = '';
  let state = '';
  let zip = '';

  if (raw.address && typeof raw.address === 'object') {
    address =
      raw.address.full ||
      raw.address.streetAddress ||
      raw.address.line ||
      [raw.address.streetNumber, raw.address.streetName].filter(Boolean).join(' ') ||
      '';
    city = raw.address.city || '';
    state = raw.address.state || raw.address.stateCode || '';
    zip = String(raw.address.postalCode || raw.address.zip || raw.address.zipcode || '');
  } else if (raw.location?.address) {
    const a = raw.location.address;
    address = a.line || a.street || '';
    city = a.city || '';
    state = a.state_code || a.state || '';
    zip = String(a.postal_code || a.zip || '');
  } else {
    address =
      raw.address ||
      raw.streetAddress ||
      raw.street_address ||
      raw.street ||
      raw.property_address ||
      raw.title ||
      `Listing #${index + 1}`;
    city = raw.city || '';
    state = raw.state || raw.state_code || '';
    zip = String(raw.zip || raw.zipcode || raw.postal_code || raw.postalCode || '');
  }

  const price = parseNumber(
    raw.price ?? raw.listPrice ?? raw.list_price ?? raw.unformattedPrice ?? raw.askingPrice
  );

  const prop = raw.property || raw.description || {};
  const beds = parseNumber(raw.beds ?? raw.bedrooms ?? prop.bedrooms ?? prop.beds);
  const baths = parseNumber(
    raw.baths ??
      raw.bathrooms ??
      (prop.bathsFull != null
        ? Number(prop.bathsFull) + Number(prop.bathsHalf || 0) * 0.5
        : prop.baths ?? prop.bathrooms)
  );
  const sqft = parseNumber(
    raw.sqft ?? raw.livingArea ?? raw.square_feet ?? prop.area ?? prop.sqft
  );
  const lotSqft = parseNumber(
    raw.lotSqft ?? raw.lot_sqft ?? raw.lotAreaValue ?? prop.lotSize ?? prop.lot_sqft
  );
  const daysOnMarket = parseNumber(raw.daysOnMarket ?? raw.days_on_market ?? raw.mls?.daysOnMarket);

  // Agent details
  let agentName = '';
  let agentEmail = '';
  let agentPhone = '';
  let brokerage = '';

  if (raw.agent && typeof raw.agent === 'object') {
    agentName =
      raw.agent.name ||
      [raw.agent.firstName, raw.agent.lastName].filter(Boolean).join(' ') ||
      '';
    agentEmail = raw.agent.contact?.email || raw.agent.email || '';
    agentPhone = raw.agent.contact?.cell || raw.agent.contact?.office || raw.agent.phone || '';
  } else {
    agentName = raw.agent_name || raw.agentName || raw.listingAgent || raw.brokerName || '';
    agentEmail = raw.agent_email || raw.agentEmail || '';
    agentPhone = raw.agent_phone || raw.agentPhone || '';
  }

  brokerage =
    raw.brokerage ||
    raw.office?.name ||
    raw.branding?.[0]?.name ||
    raw.brokerage_name ||
    '';

  const listingUrl =
    raw.listingUrl ||
    raw.listing_url ||
    raw.detailUrl ||
    raw.href ||
    raw.url ||
    '';

  // Photos extraction
  let photoUrls = [
    ...extractPhotoUrls(raw.photos),
    ...extractPhotoUrls(raw.carouselPhotos),
    ...extractPhotoUrls(raw.photo_urls),
    ...extractPhotoUrls(raw.image_urls),
    ...extractPhotoUrls(raw.images),
    ...extractPhotoUrls(raw.primary_photo),
    ...extractPhotoUrls(raw.imgSrc),
    ...extractPhotoUrls(raw.photo),
  ];
  // Deduplicate while preserving order
  photoUrls = [...new Set(photoUrls)].slice(0, 24);

  return {
    id,
    address: String(address || `Listing #${index + 1}`).trim(),
    city: String(city || '').trim(),
    state: String(state || '').trim(),
    zip: String(zip || '').trim(),
    price,
    beds,
    baths,
    sqft,
    lotSqft,
    daysOnMarket,
    propertyType: raw.propertyType || raw.homeType || prop.type || 'Residential',
    agentName: String(agentName || '').trim(),
    agentEmail: String(agentEmail || '').trim(),
    agentPhone: String(agentPhone || '').trim(),
    brokerage: String(brokerage || '').trim(),
    listingUrl: String(listingUrl || '').trim(),
    source: sourceLabel,
    photos: photoUrls.map((u, idx) => makePhotoEntry(id, u, idx)),
  };
}

async function fetchRapidApiListings(settings, { location, minPrice, limit }) {
  const apiKey = (settings.rapidApiKey || '').trim();
  const host = (settings.rapidApiHost || 'real-time-real-estate-data.p.rapidapi.com').trim();
  if (!apiKey) {
    throw new Error('RapidAPI Key is missing. Open Data Source Settings and enter your RapidAPI key.');
  }
  const searchLocation = (location || '').trim() || 'Fort Lauderdale, FL';
  const params = new URLSearchParams({
    location: searchLocation,
    status: 'forSale',
    limit: String(limit || 12),
  });
  if (minPrice > 0) params.set('min_price', String(minPrice));

  const targetUrl = `https://${host}/search?${params.toString()}`;
  const fetchUrl = buildApiFetchUrl(targetUrl, settings.proxyUrl);

  const response = await fetch(fetchUrl, {
    method: 'GET',
    headers: {
      'x-rapidapi-key': apiKey,
      'x-rapidapi-host': host,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`RapidAPI error (HTTP ${response.status}): ${text.slice(0, 180) || response.statusText}`);
  }

  const payload = await response.json();
  const list =
    payload?.data?.home_search?.results ||
    payload?.data?.results ||
    payload?.results ||
    (Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []);

  const listings = list
    .slice(0, Number(limit) || 12)
    .map((item, idx) => normalizeGenericListing(item, idx, 'RapidAPI'))
    .filter((item) => item.photos.length > 0);

  return {
    listings,
    note:
      listings.length === 0
        ? 'No listings with photos were returned for that query.'
        : `Loaded ${listings.length} live listing(s) from RapidAPI.`,
  };
}

async function fetchSimplyRetsListings(settings, { location, minPrice, limit }) {
  const user = (settings.simplyRetsUser || 'simplyrets').trim();
  const pass = (settings.simplyRetsPass || 'simplyrets').trim();
  const authToken = btoa(`${user}:${pass}`);

  const buildUrl = (includeLocation) => {
    const params = new URLSearchParams({
      limit: String(limit || 12),
    });
    if (includeLocation && location && location.trim()) {
      params.set('q', location.trim());
    }
    if (minPrice > 0) {
      params.set('minprice', String(minPrice));
    }
    return `https://api.simplyrets.com/properties?${params.toString()}`;
  };

  const runFetch = async (targetUrl) => {
    const fetchUrl = buildApiFetchUrl(targetUrl, settings.proxyUrl);
    const resp = await fetch(fetchUrl, {
      method: 'GET',
      headers: {
        Authorization: `Basic ${authToken}`,
        Accept: 'application/json',
      },
    });
    if (!resp.ok) {
      const text = await resp.text().catch(() => '');
      throw new Error(`SimplyRETS error (HTTP ${resp.status}): ${text.slice(0, 180) || resp.statusText}`);
    }
    return await resp.json();
  };

  let data = await runFetch(buildUrl(true));
  let note = '';

  // SimplyRETS public sandbox only contains test Houston/TX records; auto-fallback if query is empty
  if (
    Array.isArray(data) &&
    data.length === 0 &&
    location &&
    location.trim() &&
    user === 'simplyrets'
  ) {
    data = await runFetch(buildUrl(false));
    note =
      'SimplyRETS public sandbox only hosts sample Houston-area MLS listings, so sandbox results are shown.';
  }

  const listings = (Array.isArray(data) ? data : [])
    .slice(0, Number(limit) || 12)
    .map((item, idx) => normalizeGenericListing(item, idx, 'SimplyRETS'))
    .filter((item) => item.photos.length > 0);

  return {
    listings,
    note:
      note ||
      `Loaded ${listings.length} listing(s) from SimplyRETS MLS${user === 'simplyrets' ? ' (public sandbox)' : ''}.`,
  };
}

async function fetchCustomEndpointListings(settings, { location, minPrice, limit }) {
  const template = (settings.customEndpointUrl || '').trim();
  if (!template) {
    throw new Error(
      'Custom JSON Endpoint URL is empty. Open Data Source Settings and enter an endpoint URL.'
    );
  }

  const resolvedTarget = template
    .replace(/\{location\}/gi, encodeURIComponent((location || '').trim()))
    .replace(/\{minPrice\}/gi, encodeURIComponent(String(minPrice || 0)))
    .replace(/\{limit\}/gi, encodeURIComponent(String(limit || 12)));

  const fetchUrl = buildApiFetchUrl(resolvedTarget, settings.proxyUrl);
  const headers = { Accept: 'application/json' };
  if (settings.customAuthHeaderName && settings.customAuthHeaderValue) {
    headers[settings.customAuthHeaderName.trim()] = settings.customAuthHeaderValue.trim();
  }

  const response = await fetch(fetchUrl, { method: 'GET', headers });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Custom Endpoint error (HTTP ${response.status}): ${text.slice(0, 180) || response.statusText}`);
  }

  const payload = await response.json();
  const rawList = Array.isArray(payload)
    ? payload
    : payload.listings || payload.results || payload.properties || payload.homes || payload.data || [];

  if (!Array.isArray(rawList)) {
    throw new Error('Custom JSON response did not contain an array of listings.');
  }

  const listings = rawList
    .slice(0, Number(limit) || 20)
    .map((item, idx) => normalizeGenericListing(item, idx, 'Custom API'))
    .filter((item) => item.photos.length > 0);

  return {
    listings,
    note: `Loaded ${listings.length} listing(s) from Custom JSON Endpoint.`,
  };
}

export async function fetchListingsFromProvider(settings, query) {
  switch (settings.provider) {
    case 'rapidapi':
      return await fetchRapidApiListings(settings, query);
    case 'simplyrets':
      return await fetchSimplyRetsListings(settings, query);
    case 'custom':
      return await fetchCustomEndpointListings(settings, query);
    case 'demo':
    default: {
      const listings = getDemoListings(query);
      return {
        listings,
        note: `Loaded ${listings.length} built-in demo listings (local bundled sample photos).`,
      };
    }
  }
}

/**
 * RFC-4180 compliant CSV parser (handles quoted commas, escaped quotes, CRLF/LF)
 */
function parseCsvMatrix(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function parseImportedText(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error('Paste CSV or JSON content, or upload a file first.');
  }

  // Try JSON first if it begins with [ or {
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      throw new Error(`Invalid JSON syntax: ${err.message}`);
    }
    const rawList = Array.isArray(parsed)
      ? parsed
      : parsed.listings || parsed.results || parsed.properties || parsed.data || [parsed];

    const listings = rawList
      .map((item, idx) => normalizeGenericListing(item, idx, 'JSON Import'))
      .filter((item) => item.photos.length > 0);

    if (listings.length === 0) {
      throw new Error(
        'JSON parsed successfully, but no listings had photo URLs in a "photos" or "images" field.'
      );
    }
    return listings;
  }

  // Otherwise parse as CSV
  const matrix = parseCsvMatrix(trimmed);
  if (matrix.length < 2) {
    throw new Error('CSV must include a header row and at least one listing row.');
  }

  const headers = matrix[0].map((h) =>
    h
      .trim()
      .toLowerCase()
      .replace(/^\ufeff/, '')
      .replace(/[\s-]+/g, '_')
  );

  const records = matrix.slice(1).map((cells) => {
    const obj = {};
    headers.forEach((key, idx) => {
      obj[key] = (cells[idx] || '').trim();
    });
    // Support Redfin / Zillow CSV column aliases
    if (!obj.address && obj.street) obj.address = obj.street;
    if (!obj.zip && obj.zip_or_postal_code) obj.zip = obj.zip_or_postal_code;
    if (!obj.state && obj.state_or_province) obj.state = obj.state_or_province;
    if (!obj.sqft && obj.square_feet) obj.sqft = obj.square_feet;
    if (!obj.lot_sqft && obj.lot_size) obj.lot_sqft = obj.lot_size;
    if (!obj.listing_url && obj.url) obj.listing_url = obj.url;
    if (!obj.photos && obj.photo_urls) obj.photos = obj.photo_urls;
    if (!obj.photos && obj.image_urls) obj.photos = obj.image_urls;
    return obj;
  });

  const listings = records
    .map((rec, idx) => normalizeGenericListing(rec, idx, 'CSV Import'))
    .filter((item) => item.photos.length > 0);

  if (listings.length === 0) {
    throw new Error(
      'No rows with photo URLs were found. Make sure your CSV includes a "photos" column (e.g. url1|url2).'
    );
  }

  return listings;
}
