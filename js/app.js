/**
 * AerialScout — Main Application Controller
 * Zero-build native ES module frontend + Module Web Worker CLIP Vision AI.
 */

import { SAMPLE_CSV_TEMPLATE } from './sample-data.js';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  loadPilotProfile,
  savePilotProfile,
  getProviderDisplayName,
  resolveImageUrlForBrowser,
  fetchListingsFromProvider,
  parseImportedText,
} from './providers.js';

const state = {
  settings: loadSettings(),
  pilotProfile: loadPilotProfile(),
  listings: [],
  filter: 'all', // 'all' | 'lead' | 'has-aerial' | 'unscanned'
  sortBy: 'leads-first',
  threshold: 0.55, // 0.35 - 0.85
  activeTab: 'search',
  activeModalListingId: null,
  isScanning: false,
  scanAborted: false,
  scanningListingId: null,
  modelState: 'idle', // 'idle' | 'loading' | 'ready' | 'error'
  blobUrls: [],
};

// Worker management
let worker = null;
let requestCounter = 0;
const pendingRequests = new Map();

const $ = (id) => document.getElementById(id);

const els = {
  modelStatusPill: $('modelStatusPill'),
  modelStatusText: $('modelStatusText'),
  activeSourceLabel: $('activeSourceLabel'),
  openSettingsBtn: $('openSettingsBtn'),
  inlineSettingsLink: $('inlineSettingsLink'),
  exportCsvBtn: $('exportCsvBtn'),

  searchForm: $('searchForm'),
  locationInput: $('locationInput'),
  minPriceSelect: $('minPriceSelect'),
  maxListingsSelect: $('maxListingsSelect'),
  searchAreaBtn: $('searchAreaBtn'),
  scanAllBtn: $('scanAllBtn'),
  stopScanBtn: $('stopScanBtn'),
  providerHintLine: $('providerHintLine'),

  dropZone: $('dropZone'),
  folderPickerInput: $('folderPickerInput'),
  photoPickerInput: $('photoPickerInput'),
  looseListingNameInput: $('looseListingNameInput'),
  autoScanDropCheck: $('autoScanDropCheck'),
  appendDropCheck: $('appendDropCheck'),

  importFileInput: $('importFileInput'),
  loadSampleCsvBtn: $('loadSampleCsvBtn'),
  downloadSampleCsvBtn: $('downloadSampleCsvBtn'),
  autoScanImportCheck: $('autoScanImportCheck'),
  runImportBtn: $('runImportBtn'),
  importTextarea: $('importTextarea'),

  progressBanner: $('progressBanner'),
  progressBadge: $('progressBadge'),
  progressMessage: $('progressMessage'),
  progressPercent: $('progressPercent'),
  progressFill: $('progressFill'),
  bannerStopBtn: $('bannerStopBtn'),

  kpiTotal: $('kpiTotal'),
  kpiPhotosSub: $('kpiPhotosSub'),
  kpiLeads: $('kpiLeads'),
  kpiLeadRateSub: $('kpiLeadRateSub'),
  kpiAerials: $('kpiAerials'),
  kpiAerialSub: $('kpiAerialSub'),
  kpiUnscanned: $('kpiUnscanned'),

  pillCountAll: $('pillCountAll'),
  pillCountLead: $('pillCountLead'),
  pillCountAerial: $('pillCountAerial'),
  pillCountUnscanned: $('pillCountUnscanned'),

  thresholdSlider: $('thresholdSlider'),
  thresholdValue: $('thresholdValue'),
  sortSelect: $('sortSelect'),

  listingsGrid: $('listingsGrid'),
  emptyState: $('emptyState'),
  emptyStateText: $('emptyStateText'),
  resetFilterBtn: $('resetFilterBtn'),
  toastContainer: $('toastContainer'),

  // Audit Modal
  auditModal: $('auditModal'),
  auditModalTitle: $('auditModalTitle'),
  auditStatusBadge: $('auditStatusBadge'),
  auditModalSubtitle: $('auditModalSubtitle'),
  rescanSingleBtn: $('rescanSingleBtn'),
  auditExternalLink: $('auditExternalLink'),
  closeAuditModalBtn: $('closeAuditModalBtn'),
  auditThresholdNote: $('auditThresholdNote'),
  auditPhotosList: $('auditPhotosList'),
  regeneratePitchBtn: $('regeneratePitchBtn'),
  outreachVerdictBox: $('outreachVerdictBox'),
  pitchAgentName: $('pitchAgentName'),
  pitchAgentEmail: $('pitchAgentEmail'),
  pilotNameInput: $('pilotNameInput'),
  pilotCompanyInput: $('pilotCompanyInput'),
  pilotPriceInput: $('pilotPriceInput'),
  pilotPortfolioInput: $('pilotPortfolioInput'),
  pitchSubjectInput: $('pitchSubjectInput'),
  pitchBodyTextarea: $('pitchBodyTextarea'),
  copyPitchBtn: $('copyPitchBtn'),
  mailtoPitchLink: $('mailtoPitchLink'),

  // Settings Modal
  settingsModal: $('settingsModal'),
  settingsForm: $('settingsForm'),
  closeSettingsModalBtn: $('closeSettingsModalBtn'),
  cancelSettingsBtn: $('cancelSettingsBtn'),
  resetSettingsBtn: $('resetSettingsBtn'),
  settingsGroupRapidApi: $('settingsGroupRapidApi'),
  settingsGroupSimplyRets: $('settingsGroupSimplyRets'),
  settingsGroupCustom: $('settingsGroupCustom'),
  rapidApiKeyInput: $('rapidApiKeyInput'),
  rapidApiHostInput: $('rapidApiHostInput'),
  simplyRetsUserInput: $('simplyRetsUserInput'),
  simplyRetsPassInput: $('simplyRetsPassInput'),
  customEndpointUrlInput: $('customEndpointUrlInput'),
  customHeaderNameInput: $('customHeaderNameInput'),
  customHeaderValueInput: $('customHeaderValueInput'),
  proxyUrlInput: $('proxyUrlInput'),
  testProxyBtn: $('testProxyBtn'),
};

/* ============================================================================
 * Utilities & Formatting
 * ========================================================================== */

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPrice(price) {
  const num = Number(price);
  if (!num || num <= 0) return 'Price N/A';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(num);
}

function formatNumber(n) {
  const num = Number(n);
  if (!num || num <= 0) return '';
  return new Intl.NumberFormat('en-US').format(Math.round(num));
}

function formatAcres(lotSqft) {
  const sq = Number(lotSqft);
  if (!sq || sq < 1000) return '';
  const acres = sq / 43560;
  return acres >= 0.1 ? `${acres.toFixed(2)} ac` : `${formatNumber(sq)} sqft lot`;
}

function formatPercent(decimal) {
  if (typeof decimal !== 'number' || !Number.isFinite(decimal)) return '0%';
  return `${Math.round(decimal * 100)}%`;
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`;
}

function showToast(message, variant = 'default', durationMs = 3800) {
  const toast = document.createElement('div');
  toast.className = `toast${variant !== 'default' ? ` toast--${variant}` : ''}`;
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 200ms ease';
    setTimeout(() => toast.remove(), 220);
  }, durationMs);
}

function revokeManagedBlobUrls() {
  for (const url of state.blobUrls) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore
    }
  }
  state.blobUrls = [];
}

/* ============================================================================
 * Classification & Threshold Evaluation (Instant, Pure)
 * ========================================================================== */

function isPhotoAerial(photo, threshold = state.threshold) {
  if (photo.manualOverride === 'aerial') return true;
  if (photo.manualOverride === 'ground') return false;
  if (photo.scores && typeof photo.scores.aerial === 'number') {
    return photo.scores.aerial >= threshold;
  }
  return false;
}

function evaluateListing(listing, threshold = state.threshold) {
  const photos = listing.photos || [];
  let scannedCount = 0;
  let errorCount = 0;
  let aerialCount = 0;
  let manualOverrideCount = 0;
  let maxAerialScore = null;

  for (const photo of photos) {
    if (photo.manualOverride) manualOverrideCount += 1;
    if (photo.status === 'error' && !photo.manualOverride) {
      errorCount += 1;
    }
    const evaluated = Boolean(photo.scores || photo.manualOverride);
    if (evaluated) {
      scannedCount += 1;
      if (photo.scores && typeof photo.scores.aerial === 'number') {
        if (maxAerialScore === null || photo.scores.aerial > maxAerialScore) {
          maxAerialScore = photo.scores.aerial;
        }
      }
      if (isPhotoAerial(photo, threshold)) {
        aerialCount += 1;
      }
    }
  }

  let status = 'unscanned';
  if (scannedCount > 0) {
    status = aerialCount > 0 ? 'has-aerial' : 'lead';
  }

  return {
    status,
    scannedCount,
    totalPhotos: photos.length,
    errorCount,
    aerialCount,
    manualOverrideCount,
    maxAerialScore,
  };
}

/* ============================================================================
 * CLIP Module Web Worker Bridge
 * ========================================================================== */

function setModelStatusUI(mode, text) {
  state.modelState = mode;
  els.modelStatusPill.className = `status-chip status-chip--${mode}`;
  els.modelStatusText.textContent = text;
}

function showProgressBanner(badge, message, percent, showStop = true) {
  els.progressBanner.classList.remove('is-hidden');
  els.progressBadge.textContent = badge;
  els.progressMessage.textContent = message;
  const clamped = Math.min(100, Math.max(0, Math.round(percent)));
  els.progressPercent.textContent = `${clamped}%`;
  els.progressFill.style.width = `${clamped}%`;
  els.bannerStopBtn.classList.toggle('is-hidden', !showStop);
}

function hideProgressBanner() {
  els.progressBanner.classList.add('is-hidden');
}

function resetWorkerInstance() {
  if (worker) {
    try {
      worker.terminate();
    } catch {
      // ignore
    }
    worker = null;
  }
}

function rejectAllPending(errorObj) {
  for (const [, pending] of pendingRequests) {
    pending.reject(errorObj);
  }
  pendingRequests.clear();
}

function ensureWorker() {
  if (worker) return worker;

  worker = new Worker(new URL('./classifier.worker.js', import.meta.url), {
    type: 'module',
  });

  worker.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'model-status') {
      setModelStatusUI('loading', 'Downloading CLIP AI…');
      showProgressBanner('CLIP DOWNLOAD', msg.message || 'Loading CLIP model…', 4, true);
      return;
    }

    if (msg.type === 'model-progress') {
      const sizeStr =
        msg.totalBytes > 0
          ? ` (${formatBytes(msg.loadedBytes)} / ${formatBytes(msg.totalBytes)})`
          : '';
      const shortFile = String(msg.file || '').split('/').pop();
      setModelStatusUI('loading', `Downloading CLIP ${msg.percent}%`);
      showProgressBanner(
        'CLIP MODEL',
        `Downloading ${shortFile || 'weights'}${sizeStr} — cached locally for future scans`,
        msg.percent,
        true
      );
      return;
    }

    if (msg.type === 'model-ready') {
      setModelStatusUI('ready', 'CLIP AI Ready (Local)');
      return;
    }

    if (msg.type === 'model-error') {
      setModelStatusUI('error', 'CLIP Load Error');
      state.scanAborted = true;
      const err = new Error(msg.error || 'Model load failed');
      err.isFatalModelError = true;
      showToast(`CLIP model error: ${err.message}`, 'error', 6500);
      rejectAllPending(err);
      return;
    }

    if (msg.type === 'classify-result') {
      const pending = pendingRequests.get(msg.requestId);
      if (pending) {
        pendingRequests.delete(msg.requestId);
        pending.resolve({ scores: msg.scores, topBucket: msg.topBucket });
      }
      return;
    }

    if (msg.type === 'classify-error') {
      const pending = pendingRequests.get(msg.requestId);
      if (pending) {
        pendingRequests.delete(msg.requestId);
        pending.reject(new Error(msg.error || 'Classification error'));
      }
    }
  });

  worker.addEventListener('error', (err) => {
    setModelStatusUI('error', 'Worker Error');
    state.scanAborted = true;
    resetWorkerInstance();
    const workerErr = new Error(err?.message || 'Failed to start CLIP Web Worker');
    workerErr.isFatalModelError = true;
    showToast(`CLIP Worker error: ${workerErr.message}`, 'error', 6500);
    rejectAllPending(workerErr);
  });

  return worker;
}

function classifyPhotoInWorker(listingId, photoIndex, imageUrl) {
  const w = ensureWorker();
  const requestId = ++requestCounter;
  return new Promise((resolve, reject) => {
    pendingRequests.set(requestId, { resolve, reject });
    w.postMessage({
      type: 'classify',
      requestId,
      listingId,
      photoIndex,
      url: imageUrl,
    });
  });
}

function setScanningControls(active) {
  state.isScanning = active;
  els.scanAllBtn.classList.toggle('is-hidden', active);
  els.stopScanBtn.classList.toggle('is-hidden', !active);
  els.searchAreaBtn.disabled = active;
  els.rescanSingleBtn.disabled = active;
}

function stopCurrentScan() {
  if (!state.isScanning) return;
  state.scanAborted = true;
  const abortErr = new Error('Scan stopped by user');
  abortErr.isUserAbort = true;
  if (state.modelState !== 'ready') {
    resetWorkerInstance();
    setModelStatusUI('idle', 'CLIP Ready on Demand');
  }
  rejectAllPending(abortErr);
}

async function scanListings(targetListings, { forceRescan = false } = {}) {
  if (state.isScanning) {
    showToast('A CLIP scan is already in progress.');
    return;
  }

  const queue = [];
  for (const listing of targetListings) {
    for (let i = 0; i < listing.photos.length; i += 1) {
      const photo = listing.photos[i];
      if (forceRescan || !photo.scores) {
        queue.push({ listing, photoIndex: i, photo });
      }
    }
  }

  if (queue.length === 0) {
    showToast('All photos in this set are already scanned. Drag the Aerial Threshold slider to recalibrate instantly.');
    return;
  }

  state.scanAborted = false;
  setScanningControls(true);

  let completed = 0;
  let errorCount = 0;
  let fatalModelError = false;

  try {
    ensureWorker();
    showProgressBanner(
      'BATCH SCAN',
      state.modelState === 'ready'
        ? `Starting scan of ${queue.length} photo(s)…`
        : 'Preparing in-browser CLIP Vision AI (first run downloads model once)…',
      0,
      true
    );

    for (const item of queue) {
      if (state.scanAborted) break;

      state.scanningListingId = item.listing.id;
      item.photo.status = 'scanning';
      item.photo.error = null;

      if (state.modelState === 'ready') {
        showProgressBanner(
          'SCANNING',
          `Photo ${completed + 1} of ${queue.length} · ${item.listing.address}`,
          (completed / queue.length) * 100,
          true
        );
      }
      renderAll();

      const resolvedUrl = resolveImageUrlForBrowser(
        item.photo.url,
        state.settings.proxyUrl,
        true
      );

      try {
        const result = await classifyPhotoInWorker(
          item.listing.id,
          item.photoIndex,
          resolvedUrl
        );
        item.photo.scores = result.scores;
        item.photo.topBucket = result.topBucket;
        item.photo.status = 'scanned';
        item.photo.error = null;
      } catch (err) {
        if (err?.isUserAbort) {
          item.photo.status = item.photo.scores ? 'scanned' : 'unscanned';
          item.photo.error = null;
          break;
        }
        if (err?.isFatalModelError) {
          item.photo.status = item.photo.scores ? 'scanned' : 'unscanned';
          item.photo.error = null;
          fatalModelError = true;
          break;
        }
        errorCount += 1;
        item.photo.status = 'error';
        item.photo.error = err?.message || 'Unable to load image (CORS or network error)';
      }

      completed += 1;
      showProgressBanner(
        'SCANNING',
        `Scanned ${completed} of ${queue.length} photo(s) · ${item.listing.address}`,
        (completed / queue.length) * 100,
        true
      );
      renderAll();
    }
  } finally {
    state.scanningListingId = null;
    setScanningControls(false);
    hideProgressBanner();
    renderAll();
  }

  if (fatalModelError) {
    // Detailed model/worker toast already displayed
    return;
  }

  if (state.scanAborted) {
    showToast(`Scan stopped (${completed} of ${queue.length} photos scanned).`);
  } else if (errorCount > 0) {
    showToast(
      `Scan complete with ${errorCount} photo error(s). Configure a Cloudflare Worker Image Proxy in Settings for CORS-restricted MLS photos.`,
      'error',
      5500
    );
  } else {
    const leadsCount = state.listings.filter((l) => evaluateListing(l).status === 'lead').length;
    showToast(
      `Scan complete! Found ${leadsCount} no-aerial lead(s) at ${Math.round(state.threshold * 100)}% threshold.`,
      'success',
      4500
    );
  }
}

/* ============================================================================
 * Outreach Pitch Generation
 * ========================================================================== */

function buildOutreachDraft(listing) {
  const profile = state.pilotProfile;
  const firstName = listing.agentName ? listing.agentName.split(/\s+/)[0] : '';
  const greeting = firstName ? `Hi ${firstName},` : 'Hi there,';
  const cityState = [listing.city, listing.state].filter(Boolean).join(', ');
  const priceText = listing.price > 0 ? ` (${formatPrice(listing.price)})` : '';
  const lotText = formatAcres(listing.lotSqft);
  const photoCount = listing.photos.length;

  const subject = `Aerial drone photography for ${listing.address}${cityState ? ` — ${cityState}` : ''}`;

  const lotHook = lotText
    ? `With its ${lotText} lot and surrounding neighborhood layout, `
    : 'With the home’s curb appeal and surrounding neighborhood layout, ';

  const body = `${greeting}

I came across your listing at ${listing.address}${priceText} and noticed the current ${photoCount}-photo gallery focuses on ground-level and interior views without any aerial drone photography yet.

${lotHook}a few crisp high-altitude overhead and 45-degree twilight drone shots can help buyers immediately grasp the roof condition, backyard scale, and street setting — which consistently drives stronger listing engagement online.

I'm ${profile.pilotName} with ${profile.companyName}. I'm flying locally this week and can capture 8–10 edited high-res MLS-ready aerial photos (plus a short 4K orbit clip if helpful) for ${profile.packagePrice} with ${profile.turnaround}.

Portfolio samples: ${profile.portfolioUrl}

Would you like me to reserve a quick 20-minute flight slot for ${listing.address} in the next couple of days?

Best regards,
${profile.pilotName}
${profile.companyName}`;

  return { subject, body };
}

function updateMailtoHref(listing) {
  const email = (els.pitchAgentEmail.value || '').trim();
  const subject = els.pitchSubjectInput.value || '';
  const body = els.pitchBodyTextarea.value || '';
  const href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  els.mailtoPitchLink.setAttribute('href', href);

  if (listing) {
    listing.agentName = els.pitchAgentName.value.trim();
    listing.agentEmail = email;
    listing.customSubject = subject;
    listing.customPitch = body;
  }
}

/* ============================================================================
 * Rendering: KPIs, Filter Pills, Listings Grid, Audit Modal
 * ========================================================================== */

function updateProviderHint() {
  const name = getProviderDisplayName(state.settings.provider);
  els.activeSourceLabel.textContent = name;

  const proxyBadge = state.settings.proxyUrl ? ' · Proxy active' : '';
  if (state.settings.provider === 'demo') {
    els.providerHintLine.innerHTML = `Using <strong>Built-in Demo Mode</strong> (6 local listings: 4 ground-only leads &amp; 2 with aerial shots). Switch to RapidAPI, SimplyRETS MLS, or Custom JSON in <button id="inlineSettingsLinkDynamic" type="button" class="link-btn">Data Source Settings</button>.`;
  } else if (state.settings.provider === 'simplyrets') {
    const sandboxTag = state.settings.simplyRetsUser === 'simplyrets' ? ' (public sandbox)' : '';
    els.providerHintLine.innerHTML = `Connected to <strong>SimplyRETS MLS API${sandboxTag}</strong>${proxyBadge}. Click <strong>Search Area</strong> to pull MLS listings, or adjust credentials in <button id="inlineSettingsLinkDynamic" type="button" class="link-btn">Data Source Settings</button>.`;
  } else if (state.settings.provider === 'rapidapi') {
    els.providerHintLine.innerHTML = `Connected to <strong>RapidAPI</strong> (<code>${escapeHtml(state.settings.rapidApiHost)}</code>)${proxyBadge}. <button id="inlineSettingsLinkDynamic" type="button" class="link-btn">Configure Settings</button>.`;
  } else {
    els.providerHintLine.innerHTML = `Connected to <strong>Custom JSON Endpoint</strong>${proxyBadge}. <button id="inlineSettingsLinkDynamic" type="button" class="link-btn">Configure Settings</button>.`;
  }

  const dynBtn = $('inlineSettingsLinkDynamic');
  if (dynBtn) {
    dynBtn.addEventListener('click', openSettingsModal);
  }
}

function renderSummaryAndCounts() {
  let totalPhotos = 0;
  let scannedPhotos = 0;
  let leads = 0;
  let hasAerials = 0;
  let unscanned = 0;

  for (const listing of state.listings) {
    const ev = evaluateListing(listing);
    totalPhotos += ev.totalPhotos;
    scannedPhotos += ev.scannedCount;
    if (ev.status === 'lead') leads += 1;
    else if (ev.status === 'has-aerial') hasAerials += 1;
    else unscanned += 1;
  }

  const total = state.listings.length;
  const scannedListings = leads + hasAerials;
  const leadRate = scannedListings > 0 ? Math.round((leads / scannedListings) * 100) : 0;

  els.kpiTotal.textContent = String(total);
  els.kpiPhotosSub.textContent =
    scannedPhotos > 0
      ? `${scannedPhotos} of ${totalPhotos} photos scanned`
      : `${totalPhotos} photos loaded`;

  els.kpiLeads.textContent = String(leads);
  els.kpiLeadRateSub.textContent =
    scannedListings > 0 ? `${leadRate}% of scanned listings` : 'Run AI scan to identify leads';

  els.kpiAerials.textContent = String(hasAerials);
  els.kpiAerialSub.textContent =
    hasAerials > 0 ? `≥ ${Math.round(state.threshold * 100)}% aerial confidence` : 'Already have drone shots';

  els.kpiUnscanned.textContent = String(unscanned);

  els.pillCountAll.textContent = String(total);
  els.pillCountLead.textContent = String(leads);
  els.pillCountAerial.textContent = String(hasAerials);
  els.pillCountUnscanned.textContent = String(unscanned);

  document.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.filter === state.filter);
  });
}

function getFilteredAndSortedListings() {
  const enriched = state.listings.map((listing, idx) => ({
    listing,
    evalInfo: evaluateListing(listing),
    originalIndex: idx,
  }));

  const filtered = enriched.filter(({ evalInfo }) => {
    if (state.filter === 'all') return true;
    return evalInfo.status === state.filter;
  });

  const rankStatus = (s) => (s === 'lead' ? 0 : s === 'unscanned' ? 1 : 2);

  filtered.sort((a, b) => {
    if (state.sortBy === 'leads-first') {
      const rDiff = rankStatus(a.evalInfo.status) - rankStatus(b.evalInfo.status);
      if (rDiff !== 0) return rDiff;
      return (b.listing.price || 0) - (a.listing.price || 0);
    }
    if (state.sortBy === 'price-desc') {
      return (b.listing.price || 0) - (a.listing.price || 0);
    }
    if (state.sortBy === 'aerial-asc') {
      const sa = a.evalInfo.maxAerialScore ?? 2;
      const sb = b.evalInfo.maxAerialScore ?? 2;
      return sa - sb;
    }
    return a.originalIndex - b.originalIndex;
  });

  return filtered;
}

function getStatusBadgeMeta(evalInfo, isCurrentlyScanning) {
  if (isCurrentlyScanning) {
    return { cls: 'status-badge--scanning', label: 'Scanning…' };
  }
  if (evalInfo.status === 'lead') {
    return { cls: 'status-badge--lead', label: 'No Aerials · Lead' };
  }
  if (evalInfo.status === 'has-aerial') {
    return { cls: 'status-badge--aerial', label: 'Has Aerials' };
  }
  return { cls: 'status-badge--unscanned', label: 'Unscanned' };
}

function renderListingsGrid() {
  const items = getFilteredAndSortedListings();

  if (items.length === 0) {
    els.listingsGrid.innerHTML = '';
    els.emptyState.classList.remove('is-hidden');
    els.emptyStateText.textContent =
      state.listings.length === 0
        ? 'No listings loaded yet. Run Area Search, drop property photo folders, or import CSV/JSON.'
        : 'No listings match this filter. Try switching filter pills or adjusting the Aerial Threshold slider.';
    return;
  }

  els.emptyState.classList.add('is-hidden');

  const html = items
    .map(({ listing, evalInfo }) => {
      const isCurrent = state.scanningListingId === listing.id;
      const badge = getStatusBadgeMeta(evalInfo, isCurrent);
      const heroPhoto = listing.photos[0];
      const heroSrc = heroPhoto
        ? resolveImageUrlForBrowser(heroPhoto.url, state.settings.proxyUrl, true)
        : '';

      const cityLine = [listing.city, listing.state, listing.zip].filter(Boolean).join(', ');
      const specParts = [];
      if (listing.beds) specParts.push(`${listing.beds} bd`);
      if (listing.baths) specParts.push(`${listing.baths} ba`);
      if (listing.sqft) specParts.push(`${formatNumber(listing.sqft)} sqft`);
      const acres = formatAcres(listing.lotSqft);
      if (acres) specParts.push(acres);

      const scoreText =
        evalInfo.maxAerialScore !== null
          ? `Max Aerial: ${formatPercent(evalInfo.maxAerialScore)}`
          : evalInfo.manualOverrideCount > 0
            ? 'Manual Audit'
            : `${evalInfo.totalPhotos} photo${evalInfo.totalPhotos === 1 ? '' : 's'}`;

      const thumbsHtml = listing.photos
        .slice(0, 5)
        .map((p) => {
          const thumbSrc = resolveImageUrlForBrowser(p.url, state.settings.proxyUrl, true);
          const aerialCls = isPhotoAerial(p) ? ' mini-thumb--aerial' : '';
          return `<div class="mini-thumb${aerialCls}"><img src="${escapeHtml(thumbSrc)}" alt="" loading="lazy" /></div>`;
        })
        .join('');

      const agentLine = [listing.agentName, listing.brokerage].filter(Boolean).join(' · ') || 'Agent info editable in Pitch Modal';

      const primaryBtnCls = evalInfo.status === 'lead' ? 'btn-accent' : 'btn-secondary';
      const primaryBtnText = evalInfo.status === 'lead' ? 'Audit & Pitch Lead' : 'Audit & Outreach';

      return `
        <article class="listing-card${evalInfo.status === 'lead' ? ' listing-card--lead' : ''}" data-listing-id="${escapeHtml(listing.id)}">
          <div class="listing-media" data-action="open-audit">
            ${heroSrc ? `<img src="${escapeHtml(heroSrc)}" alt="${escapeHtml(listing.address)}" loading="lazy" />` : ''}
            <div class="media-overlay-top">
              <span class="status-badge ${badge.cls}">${escapeHtml(badge.label)}</span>
              <span class="score-pill">${escapeHtml(scoreText)}</span>
            </div>
            <div class="media-overlay-bottom">
              <span class="photo-count-pill">${evalInfo.scannedCount}/${evalInfo.totalPhotos} scanned</span>
            </div>
          </div>

          <div class="listing-body">
            <div class="listing-price-row">
              <span class="listing-price">${escapeHtml(formatPrice(listing.price))}</span>
              <span class="listing-source-tag">${escapeHtml(listing.source || 'Listing')}</span>
            </div>

            <h3 class="listing-address">${escapeHtml(listing.address)}</h3>
            ${cityLine ? `<div class="listing-location">${escapeHtml(cityLine)}</div>` : ''}

            ${specParts.length ? `<div class="listing-specs">${escapeHtml(specParts.join(' · '))}</div>` : ''}

            <div class="listing-thumb-strip">${thumbsHtml}</div>

            <div class="listing-agent" title="${escapeHtml(agentLine)}">${escapeHtml(agentLine)}</div>

            <div class="listing-actions">
              <button class="btn ${primaryBtnCls} btn-sm btn-audit" type="button" data-action="open-audit">
                ${escapeHtml(primaryBtnText)}
              </button>
              <button class="btn btn-secondary btn-sm" type="button" data-action="scan-one" ${state.isScanning ? 'disabled' : ''}>
                ${evalInfo.scannedCount > 0 ? 'Rescan' : 'Scan'}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  els.listingsGrid.innerHTML = html;
}

function renderAuditModal() {
  if (!state.activeModalListingId) return;
  const listing = state.listings.find((l) => l.id === state.activeModalListingId);
  if (!listing) {
    closeAuditModal();
    return;
  }

  const evalInfo = evaluateListing(listing);
  const badge = getStatusBadgeMeta(evalInfo, state.scanningListingId === listing.id);

  els.auditModalTitle.textContent = listing.address;
  els.auditStatusBadge.className = `status-badge ${badge.cls}`;
  els.auditStatusBadge.textContent = badge.label;

  const metaParts = [
    formatPrice(listing.price),
    [listing.city, listing.state, listing.zip].filter(Boolean).join(', '),
    listing.beds ? `${listing.beds} bd` : '',
    listing.baths ? `${listing.baths} ba` : '',
    listing.sqft ? `${formatNumber(listing.sqft)} sqft` : '',
    formatAcres(listing.lotSqft),
  ].filter(Boolean);
  els.auditModalSubtitle.textContent = metaParts.join(' · ');

  if (listing.listingUrl) {
    els.auditExternalLink.href = listing.listingUrl;
    els.auditExternalLink.classList.remove('is-hidden');
  } else {
    els.auditExternalLink.classList.add('is-hidden');
  }

  els.auditThresholdNote.textContent = `Threshold: ${Math.round(state.threshold * 100)}%`;

  // Verdict banner
  if (evalInfo.status === 'lead') {
    els.outreachVerdictBox.className = 'verdict-box verdict-box--lead';
    els.outreachVerdictBox.innerHTML = `<strong>High-Value Drone Lead:</strong> None of the ${evalInfo.scannedCount} scanned photo(s) exceed the ${Math.round(state.threshold * 100)}% aerial threshold${evalInfo.maxAerialScore !== null ? ` (highest aerial score: ${formatPercent(evalInfo.maxAerialScore)})` : ''}. Ready to pitch!`;
  } else if (evalInfo.status === 'has-aerial') {
    els.outreachVerdictBox.className = 'verdict-box verdict-box--aerial';
    els.outreachVerdictBox.innerHTML = `<strong>Aerial Shot Detected:</strong> ${evalInfo.aerialCount} photo(s) classified as aerial at the ${Math.round(state.threshold * 100)}% threshold. Use <em>Mark Ground</em> on any false positive to reclassify this listing as a lead.`;
  } else {
    els.outreachVerdictBox.className = 'verdict-box';
    els.outreachVerdictBox.innerHTML = `<strong>Not Scanned Yet:</strong> Click <em>Scan Listing</em> above to run CLIP Vision AI across all ${listing.photos.length} photo(s), or classify photos manually.`;
  }

  // Render photos with 4 probability bars & overrides
  els.auditPhotosList.innerHTML = listing.photos
    .map((photo, idx) => {
      const imgSrc = resolveImageUrlForBrowser(photo.url, state.settings.proxyUrl, true);
      const aerialFlag = isPhotoAerial(photo);

      let tagCls = '';
      let tagText = 'Unscanned';
      if (photo.manualOverride === 'aerial') {
        tagCls = 'photo-tag--aerial';
        tagText = 'Manual: Aerial';
      } else if (photo.manualOverride === 'ground') {
        tagCls = 'photo-tag--ground';
        tagText = 'Manual: Ground';
      } else if (photo.status === 'error') {
        tagCls = 'photo-tag--error';
        tagText = 'Fetch Error';
      } else if (photo.status === 'scanning') {
        tagText = 'Scanning…';
      } else if (photo.scores) {
        if (aerialFlag) {
          tagCls = 'photo-tag--aerial';
          tagText = `Aerial (${formatPercent(photo.scores.aerial)})`;
        } else {
          const bucketNames = {
            aerial: 'Below Threshold',
            ground: 'Ground Exterior',
            interior: 'Interior Room',
            map: 'Map / Floor Plan',
          };
          tagText = bucketNames[photo.topBucket] || 'Ground / Other';
        }
      }

      const s = photo.scores || { aerial: 0, ground: 0, interior: 0, map: 0 };
      const barsHtml = `
        <div class="prob-bars">
          <div class="prob-row">
            <span class="prob-label">Aerial</span>
            <div class="prob-track"><div class="prob-fill prob-fill--aerial" style="width:${(s.aerial * 100).toFixed(1)}%"></div></div>
            <span class="prob-val">${photo.scores ? formatPercent(s.aerial) : '—'}</span>
          </div>
          <div class="prob-row">
            <span class="prob-label">Ground</span>
            <div class="prob-track"><div class="prob-fill prob-fill--ground" style="width:${(s.ground * 100).toFixed(1)}%"></div></div>
            <span class="prob-val">${photo.scores ? formatPercent(s.ground) : '—'}</span>
          </div>
          <div class="prob-row">
            <span class="prob-label">Interior</span>
            <div class="prob-track"><div class="prob-fill prob-fill--interior" style="width:${(s.interior * 100).toFixed(1)}%"></div></div>
            <span class="prob-val">${photo.scores ? formatPercent(s.interior) : '—'}</span>
          </div>
          <div class="prob-row">
            <span class="prob-label">Map/Plan</span>
            <div class="prob-track"><div class="prob-fill prob-fill--map" style="width:${(s.map * 100).toFixed(1)}%"></div></div>
            <span class="prob-val">${photo.scores ? formatPercent(s.map) : '—'}</span>
          </div>
        </div>
      `;

      const errorHtml = photo.error
        ? `<div class="helper-line" style="margin-top:0;color:var(--danger-ink)">${escapeHtml(photo.error)}</div>`
        : '';

      return `
        <div class="audit-photo-row${aerialFlag ? ' audit-photo-row--aerial' : ''}">
          <div class="audit-photo-thumb">
            <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(photo.label || `Photo ${idx + 1}`)}" />
          </div>
          <div class="audit-photo-info">
            <div class="audit-photo-head">
              <span class="audit-photo-title">#${idx + 1} · ${escapeHtml(photo.label || `Photo ${idx + 1}`)}</span>
              <span class="photo-tag ${tagCls}">${escapeHtml(tagText)}</span>
            </div>
            ${barsHtml}
            ${errorHtml}
            <div class="override-actions">
              <button
                type="button"
                class="override-btn${photo.manualOverride === 'aerial' ? ' is-active-aerial' : ''}"
                data-override="aerial"
                data-photo-index="${idx}"
              >
                Mark Aerial
              </button>
              <button
                type="button"
                class="override-btn${photo.manualOverride === 'ground' ? ' is-active-ground' : ''}"
                data-override="ground"
                data-photo-index="${idx}"
              >
                Mark Ground
              </button>
              ${
                photo.manualOverride
                  ? `<button type="button" class="override-btn" data-override="auto" data-photo-index="${idx}">Reset AI</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      `;
    })
    .join('');
}

function openAuditModal(listingId) {
  const listing = state.listings.find((l) => l.id === listingId);
  if (!listing) return;

  state.activeModalListingId = listingId;

  // Populate pilot profile fields
  els.pilotNameInput.value = state.pilotProfile.pilotName;
  els.pilotCompanyInput.value = state.pilotProfile.companyName;
  els.pilotPriceInput.value = state.pilotProfile.packagePrice;
  els.pilotPortfolioInput.value = state.pilotProfile.portfolioUrl;

  // Populate agent & pitch fields
  els.pitchAgentName.value = listing.agentName || '';
  els.pitchAgentEmail.value = listing.agentEmail || '';

  const generated = buildOutreachDraft(listing);
  els.pitchSubjectInput.value = listing.customSubject ?? generated.subject;
  els.pitchBodyTextarea.value = listing.customPitch ?? generated.body;
  updateMailtoHref(listing);

  renderAuditModal();
  els.auditModal.classList.remove('is-hidden');
  document.body.style.overflow = 'hidden';
}

function closeAuditModal() {
  state.activeModalListingId = null;
  els.auditModal.classList.add('is-hidden');
  if (els.settingsModal.classList.contains('is-hidden')) {
    document.body.style.overflow = '';
  }
}

function renderAll() {
  renderSummaryAndCounts();
  renderListingsGrid();
  if (state.activeModalListingId) {
    renderAuditModal();
  }
}

/* ============================================================================
 * Settings Modal
 * ========================================================================== */

function syncProviderFieldVisibility(provider) {
  els.settingsGroupRapidApi.classList.toggle('is-hidden', provider !== 'rapidapi');
  els.settingsGroupSimplyRets.classList.toggle('is-hidden', provider !== 'simplyrets');
  els.settingsGroupCustom.classList.toggle('is-hidden', provider !== 'custom');
}

function openSettingsModal() {
  const s = state.settings;
  const radio = els.settingsForm.querySelector(`input[name="provider"][value="${s.provider}"]`);
  if (radio) radio.checked = true;

  els.rapidApiKeyInput.value = s.rapidApiKey || '';
  els.rapidApiHostInput.value = s.rapidApiHost || 'real-time-real-estate-data.p.rapidapi.com';
  els.simplyRetsUserInput.value = s.simplyRetsUser || 'simplyrets';
  els.simplyRetsPassInput.value = s.simplyRetsPass || 'simplyrets';
  els.customEndpointUrlInput.value = s.customEndpointUrl || '';
  els.customHeaderNameInput.value = s.customAuthHeaderName || '';
  els.customHeaderValueInput.value = s.customAuthHeaderValue || '';
  els.proxyUrlInput.value = s.proxyUrl || '';

  syncProviderFieldVisibility(s.provider);
  els.settingsModal.classList.remove('is-hidden');
  document.body.style.overflow = 'hidden';
}

function closeSettingsModal() {
  els.settingsModal.classList.add('is-hidden');
  if (els.auditModal.classList.contains('is-hidden')) {
    document.body.style.overflow = '';
  }
}

/* ============================================================================
 * Area Search Action
 * ========================================================================== */

async function runAreaSearch({ silent = false } = {}) {
  if (state.isScanning) {
    showToast('Stop the active scan before fetching new listings.');
    return;
  }

  const query = {
    location: els.locationInput.value.trim(),
    minPrice: Number(els.minPriceSelect.value) || 0,
    limit: Number(els.maxListingsSelect.value) || 12,
  };

  els.searchAreaBtn.disabled = true;
  const prevLabel = els.searchAreaBtn.textContent;
  els.searchAreaBtn.textContent = 'Searching…';

  try {
    const { listings, note } = await fetchListingsFromProvider(state.settings, query);
    revokeManagedBlobUrls();
    state.listings = listings;
    state.filter = 'all';
    renderAll();
    if (!silent && note) {
      showToast(note, 'success');
    }
  } catch (err) {
    showToast(err?.message || 'Failed to fetch listings.', 'error', 6000);
  } finally {
    els.searchAreaBtn.disabled = false;
    els.searchAreaBtn.textContent = prevLabel;
  }
}

/* ============================================================================
 * Drop Photos / Multi-Folder Local Import
 * ========================================================================== */

function isImageFile(file) {
  if (!file) return false;
  if (file.type && file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|avif|gif|bmp)$/i.test(file.name || '');
}

async function readDirectoryEntriesRecursive(entry, pathPrefix = '') {
  const results = [];

  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    if (isImageFile(file)) {
      results.push({ file, relativePath: `${pathPrefix}${file.name}` });
    }
  } else if (entry.isDirectory) {
    const reader = entry.createReader();
    const readBatch = () =>
      new Promise((resolve, reject) => reader.readEntries(resolve, reject));

    let batch = await readBatch();
    while (batch.length > 0) {
      for (const child of batch) {
        const nested = await readDirectoryEntriesRecursive(child, `${pathPrefix}${entry.name}/`);
        results.push(...nested);
      }
      batch = await readBatch();
    }
  }

  return results;
}

function buildListingsFromLocalFiles(fileEntries) {
  // Group files by their immediate parent subfolder so each listing folder -> 1 listing card
  const groups = new Map();
  const looseLabel =
    els.looseListingNameInput.value.trim() ||
    `Local Photo Drop (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;

  for (const { file, relativePath } of fileEntries) {
    const cleanPath = String(relativePath || file.webkitRelativePath || file.name).replace(/^\/+/, '');
    const segments = cleanPath.split('/').filter(Boolean);
    const folderName = segments.length >= 2 ? segments[segments.length - 2] : looseLabel;

    if (!groups.has(folderName)) {
      groups.set(folderName, []);
    }
    groups.get(folderName).push(file);
  }

  const created = [];
  let idxCounter = 0;

  for (const [folderName, files] of groups.entries()) {
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const id = `local-${Date.now()}-${idxCounter++}`;
    const photos = files.map((file, idx) => {
      const blobUrl = URL.createObjectURL(file);
      state.blobUrls.push(blobUrl);
      return {
        id: `${id}-p${idx}`,
        url: blobUrl,
        label: file.name,
        status: 'unscanned',
        scores: null,
        topBucket: null,
        manualOverride: null,
        error: null,
      };
    });

    created.push({
      id,
      address: folderName,
      city: '',
      state: '',
      zip: '',
      price: 0,
      beds: 0,
      baths: 0,
      sqft: 0,
      lotSqft: 0,
      daysOnMarket: 0,
      propertyType: 'Local Folder',
      agentName: '',
      agentEmail: '',
      agentPhone: '',
      brokerage: '',
      listingUrl: '',
      source: 'Local Drop',
      photos,
    });
  }

  return created;
}

async function handleLocalListingsAdded(fileEntries) {
  const valid = fileEntries.filter((e) => isImageFile(e.file));
  if (valid.length === 0) {
    showToast('No image files found (.jpg, .png, .webp, .avif).', 'error');
    return;
  }

  const newListings = buildListingsFromLocalFiles(valid);
  if (!els.appendDropCheck.checked) {
    // Keep only newly created blob URLs
    const keepUrls = new Set(newListings.flatMap((l) => l.photos.map((p) => p.url)));
    for (const url of state.blobUrls) {
      if (!keepUrls.has(url)) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    }
    state.blobUrls = [...keepUrls];
    state.listings = newListings;
  } else {
    state.listings = [...newListings, ...state.listings];
  }

  state.filter = 'all';
  renderAll();
  showToast(
    `Added ${newListings.length} listing card(s) (${valid.length} local photos).`,
    'success'
  );

  if (els.autoScanDropCheck.checked && !state.isScanning) {
    await scanListings(newListings);
  }
}

/* ============================================================================
 * Export Leads CSV
 * ========================================================================== */

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportLeadsCsv() {
  const leads = state.listings
    .map((listing) => ({ listing, evalInfo: evaluateListing(listing) }))
    .filter(({ evalInfo }) => evalInfo.status === 'lead');

  if (leads.length === 0) {
    showToast(
      'No "No Aerials (Leads)" listings yet. Run "Scan All with AI" first to identify leads.',
      'error',
      4500
    );
    return;
  }

  const headers = [
    'Address',
    'City',
    'State',
    'ZIP',
    'Price',
    'Beds',
    'Baths',
    'SqFt',
    'Lot SqFt',
    'Agent Name',
    'Agent Email',
    'Agent Phone',
    'Brokerage',
    'Photos Scanned',
    'Max Aerial %',
    'Threshold %',
    'Listing URL',
    'Source',
  ];

  const rows = leads.map(({ listing, evalInfo }) => [
    listing.address,
    listing.city,
    listing.state,
    listing.zip,
    listing.price || '',
    listing.beds || '',
    listing.baths || '',
    listing.sqft || '',
    listing.lotSqft || '',
    listing.agentName,
    listing.agentEmail,
    listing.agentPhone,
    listing.brokerage,
    `${evalInfo.scannedCount}/${evalInfo.totalPhotos}`,
    evalInfo.maxAerialScore !== null ? `${Math.round(evalInfo.maxAerialScore * 100)}%` : 'Manual',
    `${Math.round(state.threshold * 100)}%`,
    listing.listingUrl,
    listing.source,
  ]);

  const csvContent =
    '\ufeff' +
    [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const today = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `aerialscout-leads-${today}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  showToast(`Exported ${leads.length} lead(s) to aerialscout-leads-${today}.csv`, 'success');
}

/* ============================================================================
 * Event Listeners & Initialization
 * ========================================================================== */

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.id === `tabPanel${tabName[0].toUpperCase()}${tabName.slice(1)}`);
  });
}

function bindEvents() {
  // Tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Topbar actions
  els.openSettingsBtn.addEventListener('click', openSettingsModal);
  if (els.inlineSettingsLink) {
    els.inlineSettingsLink.addEventListener('click', openSettingsModal);
  }
  els.exportCsvBtn.addEventListener('click', exportLeadsCsv);

  // Search form & scan buttons
  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runAreaSearch();
  });

  els.scanAllBtn.addEventListener('click', () => {
    if (state.listings.length === 0) {
      showToast('Load or drop listings first before scanning.');
      return;
    }
    const hasUnscanned = state.listings.some((l) => l.photos.some((p) => !p.scores));
    scanListings(state.listings, { forceRescan: !hasUnscanned });
  });

  els.stopScanBtn.addEventListener('click', stopCurrentScan);
  els.bannerStopBtn.addEventListener('click', stopCurrentScan);

  // KPI cards & filter pills
  document.querySelectorAll('.kpi-card, .filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filter = btn.dataset.filter || 'all';
      renderAll();
    });
  });

  els.resetFilterBtn.addEventListener('click', () => {
    state.filter = 'all';
    renderAll();
  });

  // Live Aerial Threshold Slider (instant recalculation without re-running CLIP)
  els.thresholdSlider.addEventListener('input', () => {
    const pct = Number(els.thresholdSlider.value);
    state.threshold = pct / 100;
    els.thresholdValue.textContent = `${pct}%`;
    renderAll();
  });

  els.sortSelect.addEventListener('change', () => {
    state.sortBy = els.sortSelect.value;
    renderListingsGrid();
  });

  // Listings Grid Delegation
  els.listingsGrid.addEventListener('click', (e) => {
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const card = actionEl.closest('.listing-card');
    if (!card) return;
    const listingId = card.dataset.listingId;
    const listing = state.listings.find((l) => l.id === listingId);
    if (!listing) return;

    const action = actionEl.dataset.action;
    if (action === 'open-audit') {
      openAuditModal(listingId);
    } else if (action === 'scan-one') {
      const hasUnscanned = listing.photos.some((p) => !p.scores);
      scanListings([listing], { forceRescan: !hasUnscanned });
    }
  });

  // Drop Photos / Folders Tab
  els.folderPickerInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      await handleLocalListingsAdded(
        files.map((file) => ({ file, relativePath: file.webkitRelativePath || file.name }))
      );
    }
    els.folderPickerInput.value = '';
  });

  els.photoPickerInput.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length > 0) {
      await handleLocalListingsAdded(files.map((file) => ({ file, relativePath: file.name })));
    }
    els.photoPickerInput.value = '';
  });

  els.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    els.dropZone.classList.add('is-dragover');
  });

  els.dropZone.addEventListener('dragleave', () => {
    els.dropZone.classList.remove('is-dragover');
  });

  els.dropZone.addEventListener('drop', async (e) => {
    e.preventDefault();
    els.dropZone.classList.remove('is-dragover');

    const items = Array.from(e.dataTransfer?.items || []);
    const entries = items
      .map((item) => (typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null))
      .filter(Boolean);

    if (entries.length > 0) {
      const collected = [];
      for (const entry of entries) {
        const found = await readDirectoryEntriesRecursive(entry);
        collected.push(...found);
      }
      await handleLocalListingsAdded(collected);
      return;
    }

    const fallbackFiles = Array.from(e.dataTransfer?.files || []);
    if (fallbackFiles.length > 0) {
      await handleLocalListingsAdded(
        fallbackFiles.map((file) => ({ file, relativePath: file.webkitRelativePath || file.name }))
      );
    }
  });

  // Import CSV / JSON Tab
  els.loadSampleCsvBtn.addEventListener('click', () => {
    els.importTextarea.value = SAMPLE_CSV_TEMPLATE;
    showToast('Loaded sample CSV template (uses bundled local sample photos).');
  });

  els.downloadSampleCsvBtn.addEventListener('click', () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aerialscout-sample-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  els.importFileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    els.importTextarea.value = text;
    showToast(`Loaded ${file.name}. Click "Import Listings" to parse.`);
    els.importFileInput.value = '';
  });

  els.runImportBtn.addEventListener('click', async () => {
    try {
      const imported = parseImportedText(els.importTextarea.value);
      revokeManagedBlobUrls();
      state.listings = imported;
      state.filter = 'all';
      renderAll();
      showToast(`Imported ${imported.length} listing(s) successfully.`, 'success');

      if (els.autoScanImportCheck.checked && !state.isScanning) {
        await scanListings(imported);
      }
    } catch (err) {
      showToast(err?.message || 'Import failed.', 'error', 5000);
    }
  });

  // Audit Modal Events
  els.closeAuditModalBtn.addEventListener('click', closeAuditModal);
  els.auditModal.addEventListener('click', (e) => {
    if (e.target === els.auditModal) closeAuditModal();
  });

  els.rescanSingleBtn.addEventListener('click', () => {
    const listing = state.listings.find((l) => l.id === state.activeModalListingId);
    if (!listing) return;
    scanListings([listing], { forceRescan: true });
  });

  els.auditPhotosList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-override]');
    if (!btn) return;
    const listing = state.listings.find((l) => l.id === state.activeModalListingId);
    if (!listing) return;
    const idx = Number(btn.dataset.photoIndex);
    const photo = listing.photos[idx];
    if (!photo) return;

    const mode = btn.dataset.override;
    if (mode === 'auto' || photo.manualOverride === mode) {
      photo.manualOverride = null;
    } else {
      photo.manualOverride = mode;
    }
    renderAll();
  });

  const syncOutreachInputs = () => {
    const listing = state.listings.find((l) => l.id === state.activeModalListingId);
    updateMailtoHref(listing);
  };

  els.pitchAgentName.addEventListener('input', syncOutreachInputs);
  els.pitchAgentEmail.addEventListener('input', syncOutreachInputs);
  els.pitchSubjectInput.addEventListener('input', syncOutreachInputs);
  els.pitchBodyTextarea.addEventListener('input', syncOutreachInputs);

  const syncPilotProfile = () => {
    state.pilotProfile = savePilotProfile({
      pilotName: els.pilotNameInput.value.trim() || state.pilotProfile.pilotName,
      companyName: els.pilotCompanyInput.value.trim() || state.pilotProfile.companyName,
      packagePrice: els.pilotPriceInput.value.trim() || state.pilotProfile.packagePrice,
      portfolioUrl: els.pilotPortfolioInput.value.trim() || state.pilotProfile.portfolioUrl,
    });
  };

  [els.pilotNameInput, els.pilotCompanyInput, els.pilotPriceInput, els.pilotPortfolioInput].forEach(
    (input) => input.addEventListener('change', syncPilotProfile)
  );

  els.regeneratePitchBtn.addEventListener('click', () => {
    const listing = state.listings.find((l) => l.id === state.activeModalListingId);
    if (!listing) return;
    syncPilotProfile();
    listing.agentName = els.pitchAgentName.value.trim();
    listing.agentEmail = els.pitchAgentEmail.value.trim();
    const fresh = buildOutreachDraft(listing);
    els.pitchSubjectInput.value = fresh.subject;
    els.pitchBodyTextarea.value = fresh.body;
    updateMailtoHref(listing);
    showToast('Pitch template regenerated.');
  });

  els.copyPitchBtn.addEventListener('click', async () => {
    const fullText = `Subject: ${els.pitchSubjectInput.value}\n\n${els.pitchBodyTextarea.value}`;
    try {
      await navigator.clipboard.writeText(fullText);
      const prev = els.copyPitchBtn.textContent;
      els.copyPitchBtn.textContent = 'Copied!';
      setTimeout(() => {
        els.copyPitchBtn.textContent = prev;
      }, 1500);
      showToast('Outreach pitch copied to clipboard.', 'success');
    } catch {
      els.pitchBodyTextarea.select();
      document.execCommand('copy');
      showToast('Outreach pitch copied to clipboard.', 'success');
    }
  });

  // Settings Modal Events
  els.closeSettingsModalBtn.addEventListener('click', closeSettingsModal);
  els.cancelSettingsBtn.addEventListener('click', closeSettingsModal);
  els.settingsModal.addEventListener('click', (e) => {
    if (e.target === els.settingsModal) closeSettingsModal();
  });

  els.settingsForm.querySelectorAll('input[name="provider"]').forEach((radio) => {
    radio.addEventListener('change', () => syncProviderFieldVisibility(radio.value));
  });

  els.testProxyBtn.addEventListener('click', async () => {
    const raw = els.proxyUrlInput.value.trim().replace(/\/+$/, '');
    if (!raw) {
      showToast('Enter a Cloudflare Worker Proxy URL first.', 'error');
      return;
    }
    els.testProxyBtn.disabled = true;
    try {
      const resp = await fetch(`${raw}/health`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      if (json.ok) {
        showToast('Cloudflare Worker proxy is healthy and CORS-ready!', 'success');
      } else {
        throw new Error('Unexpected response from /health');
      }
    } catch (err) {
      showToast(`Proxy check failed: ${err?.message || 'Unable to reach proxy'}`, 'error', 5000);
    } finally {
      els.testProxyBtn.disabled = false;
    }
  });

  els.resetSettingsBtn.addEventListener('click', () => {
    state.settings = saveSettings({ ...DEFAULT_SETTINGS });
    openSettingsModal();
    updateProviderHint();
    showToast('Settings reset to Built-in Demo Mode defaults.');
  });

  els.settingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const checkedProvider =
      els.settingsForm.querySelector('input[name="provider"]:checked')?.value || 'demo';

    state.settings = saveSettings({
      provider: checkedProvider,
      proxyUrl: els.proxyUrlInput.value.trim(),
      rapidApiKey: els.rapidApiKeyInput.value.trim(),
      rapidApiHost:
        els.rapidApiHostInput.value.trim() || 'real-time-real-estate-data.p.rapidapi.com',
      simplyRetsUser: els.simplyRetsUserInput.value.trim() || 'simplyrets',
      simplyRetsPass: els.simplyRetsPassInput.value.trim() || 'simplyrets',
      customEndpointUrl: els.customEndpointUrlInput.value.trim(),
      customAuthHeaderName: els.customHeaderNameInput.value.trim(),
      customAuthHeaderValue: els.customHeaderValueInput.value.trim(),
    });

    updateProviderHint();
    closeSettingsModal();
    showToast(`Data source saved: ${getProviderDisplayName(state.settings.provider)}`, 'success');
    runAreaSearch({ silent: false });
  });

  // Escape key closes open modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!els.auditModal.classList.contains('is-hidden')) closeAuditModal();
      if (!els.settingsModal.classList.contains('is-hidden')) closeSettingsModal();
    }
  });
}

async function init() {
  bindEvents();
  updateProviderHint();
  els.thresholdSlider.value = String(Math.round(state.threshold * 100));
  els.thresholdValue.textContent = `${Math.round(state.threshold * 100)}%`;

  // Load initial listings for the active provider (defaults to Built-in Demo Mode)
  await runAreaSearch({ silent: true });
}

init();
