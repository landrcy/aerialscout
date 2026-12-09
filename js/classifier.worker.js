/**
 * AerialScout — In-Browser CLIP Vision AI Web Worker
 * Runs @huggingface/transformers@3.3.3 (Xenova/clip-vit-base-patch32) via
 * zero-shot-image-classification with 6 prompts aggregated into 4 buckets.
 */

const TRANSFORMERS_CDN_URLS = [
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3',
  'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.3.3/dist/transformers.min.mjs',
];

const MODEL_ID = 'Xenova/clip-vit-base-patch32';

const PROMPT_DEFINITIONS = [
  {
    bucket: 'aerial',
    label:
      'an aerial drone photograph of a house, roof, and yard taken from high in the sky looking down',
  },
  {
    bucket: 'aerial',
    label:
      'a high-altitude bird eye view overhead drone shot of a residential home and neighborhood from above',
  },
  {
    bucket: 'ground',
    label:
      'a ground-level street view photograph of the front exterior of a house taken from eye level',
  },
  {
    bucket: 'ground',
    label:
      'an eye-level outdoor ground photograph of a house backyard, deck, patio, or driveway',
  },
  {
    bucket: 'interior',
    label:
      'an indoor real estate photograph of a room inside a house such as a kitchen, living room, or bedroom',
  },
  {
    bucket: 'map',
    label: 'a flat 2D architectural floor plan diagram or satellite parcel map graphic',
  },
];

const CANDIDATE_LABELS = PROMPT_DEFINITIONS.map((p) => p.label);
const LABEL_TO_BUCKET = new Map(PROMPT_DEFINITIONS.map((p) => [p.label, p.bucket]));

let transformersModulePromise = null;
let classifierPromise = null;
const fileDownloadState = new Map();

async function loadTransformersModule() {
  if (!transformersModulePromise) {
    transformersModulePromise = (async () => {
      let lastError = null;
      for (const cdnUrl of TRANSFORMERS_CDN_URLS) {
        try {
          const mod = await import(cdnUrl);
          if (mod?.pipeline && mod?.env && mod?.RawImage) {
            mod.env.allowLocalModels = false;
            mod.env.useBrowserCache = true;
            if (mod.env?.backends?.onnx?.wasm && !self.crossOriginIsolated) {
              mod.env.backends.onnx.wasm.numThreads = 1;
            }
            return mod;
          }
        } catch (err) {
          lastError = err;
        }
      }
      transformersModulePromise = null;
      throw new Error(
        `Failed to load @huggingface/transformers@3.3.3 from CDN (${lastError?.message || 'network blocked or offline'})`
      );
    })();
  }
  return transformersModulePromise;
}

function summarizeDownloadProgress(info) {
  if (!info || typeof info !== 'object') return null;

  const file = info.file || info.name || 'model';
  if (info.status === 'initiate' || info.status === 'download') {
    if (!fileDownloadState.has(file)) {
      fileDownloadState.set(file, { loaded: 0, total: 0, progress: 0, done: false });
    }
  } else if (info.status === 'progress') {
    const loaded = Number(info.loaded) || 0;
    const total = Number(info.total) || 0;
    const pct =
      typeof info.progress === 'number'
        ? info.progress
        : total > 0
          ? (loaded / total) * 100
          : 0;
    fileDownloadState.set(file, { loaded, total, progress: pct, done: false });
  } else if (info.status === 'done') {
    const prev = fileDownloadState.get(file) || { loaded: 0, total: 0 };
    const size = prev.total || prev.loaded || 1;
    fileDownloadState.set(file, { loaded: size, total: size, progress: 100, done: true });
  }

  let totalBytes = 0;
  let loadedBytes = 0;
  let pctSum = 0;
  let count = 0;

  for (const state of fileDownloadState.values()) {
    count += 1;
    pctSum += Math.min(100, Math.max(0, state.progress || 0));
    if (state.total > 0) {
      totalBytes += state.total;
      loadedBytes += Math.min(state.total, state.loaded);
    }
  }

  const overallPercent =
    totalBytes > 0
      ? Math.round((loadedBytes / totalBytes) * 100)
      : count > 0
        ? Math.round(pctSum / count)
        : 0;

  return {
    status: info.status || 'progress',
    file,
    loadedBytes,
    totalBytes,
    percent: Math.min(100, Math.max(0, overallPercent)),
  };
}

async function getClassifier() {
  if (!classifierPromise) {
    fileDownloadState.clear();
    self.postMessage({
      type: 'model-status',
      status: 'loading',
      message: 'Loading CLIP Vision model (Xenova/clip-vit-base-patch32)…',
    });

    classifierPromise = (async () => {
      const { pipeline } = await loadTransformersModule();
      const instance = await pipeline('zero-shot-image-classification', MODEL_ID, {
        progress_callback: (info) => {
          const summary = summarizeDownloadProgress(info);
          if (summary) {
            self.postMessage({ type: 'model-progress', ...summary });
          }
        },
      });
      self.postMessage({
        type: 'model-ready',
        modelId: MODEL_ID,
      });
      return instance;
    })().catch((error) => {
      classifierPromise = null;
      const errMsg = error?.message || String(error);
      self.postMessage({
        type: 'model-error',
        error: errMsg,
      });
      throw error;
    });
  }
  return classifierPromise;
}

async function fetchRawImage(url) {
  const { RawImage } = await loadTransformersModule();
  // Only pass { mode: 'cors' } for http(s) URLs; use plain fetch() for blob:/data: URLs
  const isHttp = /^https?:\/\//i.test(url);
  const response = isHttp ? await fetch(url, { mode: 'cors' }) : await fetch(url);
  if (!response.ok) {
    throw new Error(`Image fetch failed (HTTP ${response.status})`);
  }
  const blob = await response.blob();
  if (!blob || blob.size === 0) {
    throw new Error('Fetched image was empty');
  }
  return await RawImage.fromBlob(blob);
}

function aggregateScores(rawResults) {
  const buckets = {
    aerial: 0,
    ground: 0,
    interior: 0,
    map: 0,
  };

  for (const item of rawResults || []) {
    const bucket = LABEL_TO_BUCKET.get(item.label);
    if (bucket && Number.isFinite(item.score)) {
      buckets[bucket] += item.score;
    }
  }

  const sum = buckets.aerial + buckets.ground + buckets.interior + buckets.map;
  if (sum > 0) {
    buckets.aerial /= sum;
    buckets.ground /= sum;
    buckets.interior /= sum;
    buckets.map /= sum;
  }

  let topBucket = 'ground';
  let topScore = -1;
  for (const [key, val] of Object.entries(buckets)) {
    if (val > topScore) {
      topScore = val;
      topBucket = key;
    }
  }

  return { scores: buckets, topBucket };
}

self.addEventListener('message', async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'preload') {
    try {
      await getClassifier();
    } catch {
      // model-error already posted
    }
    return;
  }

  if (msg.type === 'classify') {
    const { requestId, listingId, photoIndex, url } = msg;
    try {
      const classifier = await getClassifier();
      const image = await fetchRawImage(url);
      const rawResults = await classifier(image, CANDIDATE_LABELS);
      const { scores, topBucket } = aggregateScores(rawResults);

      self.postMessage({
        type: 'classify-result',
        requestId,
        listingId,
        photoIndex,
        scores,
        topBucket,
      });
    } catch (error) {
      self.postMessage({
        type: 'classify-error',
        requestId,
        listingId,
        photoIndex,
        error: error?.message || String(error),
      });
    }
  }
});
