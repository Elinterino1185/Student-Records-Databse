export interface CurrentBuildInfo {
  isDesktop: boolean;
  version: string;
  commit: string;
  builtAt: string;
  githubRepo: string;
  updateSource: 'in-app' | 'bundled' | 'web';
}

export interface UpdateCheckOutcome {
  updateAvailable: boolean;
  repo: string;
  currentVersion: string;
  currentCommit: string;
  currentBuiltAt: string;
  latestVersion: string;
  latestCommit: string;
  latestBuiltAt: string;
  downloadUrl: string;
  mode: 'desktop' | 'web';
}

const REPO_STORAGE_KEY = 'tnhs_update_github_repo_v1';

export function normalizeRepoSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function getSavedUpdateRepo(bakedRepo = ''): string {
  try {
    const stored = localStorage.getItem(REPO_STORAGE_KEY);
    if (stored && normalizeRepoSlug(stored)) {
      return normalizeRepoSlug(stored);
    }
  } catch {
    // storage unavailable
  }
  return normalizeRepoSlug(bakedRepo);
}

export function saveUpdateRepo(repo: string): string {
  const normalized = normalizeRepoSlug(repo);
  try {
    if (normalized) {
      localStorage.setItem(REPO_STORAGE_KEY, normalized);
    } else {
      localStorage.removeItem(REPO_STORAGE_KEY);
    }
  } catch {
    // storage unavailable
  }
  return normalized;
}

export async function getCurrentBuildInfo(): Promise<CurrentBuildInfo> {
  if (typeof window !== 'undefined' && window.tnhsDesktop?.isDesktop) {
    try {
      const info = await window.tnhsDesktop.getBuildInfo();
      return {
        isDesktop: true,
        version: info.version || __APP_VERSION__,
        commit: info.commit || __BUILD_COMMIT__,
        builtAt: info.builtAt || __BUILD_TIME__,
        githubRepo: getSavedUpdateRepo(info.githubRepo || __GITHUB_REPO__),
        updateSource: info.updateSource,
      };
    } catch {
      // fall back to compiled constants
    }
  }

  return {
    isDesktop: false,
    version: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0-dev',
    commit: typeof __BUILD_COMMIT__ !== 'undefined' ? __BUILD_COMMIT__ : 'local',
    builtAt: typeof __BUILD_TIME__ !== 'undefined' ? __BUILD_TIME__ : '',
    githubRepo: getSavedUpdateRepo(typeof __GITHUB_REPO__ !== 'undefined' ? __GITHUB_REPO__ : ''),
    updateSource: 'web',
  };
}

export function cleanUpdateErrorMessage(err: unknown, fallback = 'Unable to check for updates.'): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const cleaned = raw
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '')
    .trim();
  return cleaned || fallback;
}

export async function checkForLatestBuild(repoInput?: string): Promise<UpdateCheckOutcome> {
  if (typeof window !== 'undefined' && window.tnhsDesktop?.isDesktop) {
    const repoToCheck = normalizeRepoSlug(repoInput || getSavedUpdateRepo(__GITHUB_REPO__));
    try {
      const res = await window.tnhsDesktop.checkForUpdate(repoToCheck);
      if (res.repo) {
        saveUpdateRepo(res.repo);
      }
      return {
        ...res,
        mode: 'desktop',
      };
    } catch (err) {
      throw new Error(cleanUpdateErrorMessage(err, 'Unable to check for updates.'));
    }
  }

  // Web / PWA update check: ask service worker to check + probe /version.json
  const current = await getCurrentBuildInfo();
  let swHasWaiting = false;

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
        swHasWaiting = Boolean(reg.waiting || reg.installing);
      }
    } catch {
      // ignore SW update check failures in dev/sandbox
    }
  }

  let remoteVersion = current.version;
  let remoteCommit = current.commit;
  let remoteBuiltAt = current.builtAt;
  let remoteDiffers = false;

  try {
    const response = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (response.ok) {
      const data = (await response.json()) as {
        version?: string;
        commit?: string;
        builtAt?: string;
      };
      remoteVersion = data.version || current.version;
      remoteCommit = (data.commit || current.commit).slice(0, 7);
      remoteBuiltAt = data.builtAt || current.builtAt;
      const currentTs = Date.parse(current.builtAt || '') || 0;
      const remoteTs = Date.parse(remoteBuiltAt || '') || 0;
      remoteDiffers =
        (remoteTs > currentTs + 1000 && currentTs > 0) ||
        (Boolean(remoteCommit) && remoteCommit !== current.commit) ||
        (Boolean(remoteVersion) && remoteVersion !== current.version);
    }
  } catch {
    // offline or version.json not served in dev
  }

  return {
    updateAvailable: swHasWaiting || remoteDiffers,
    repo: current.githubRepo,
    currentVersion: current.version,
    currentCommit: current.commit,
    currentBuiltAt: current.builtAt,
    latestVersion: remoteVersion,
    latestCommit: remoteCommit,
    latestBuiltAt: remoteBuiltAt,
    downloadUrl: '',
    mode: 'web',
  };
}

export async function applyLatestBuild(outcome: UpdateCheckOutcome): Promise<void> {
  if (outcome.mode === 'desktop' && window.tnhsDesktop?.isDesktop) {
    try {
      await window.tnhsDesktop.installUpdate(outcome.downloadUrl);
      await window.tnhsDesktop.reloadApp();
      return;
    } catch (err) {
      throw new Error(cleanUpdateErrorMessage(err, 'Failed to install update.'));
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      if (reg) {
        await reg.update();
      }
    } catch {
      // proceed with reload
    }
  }
  window.location.reload();
}

export async function installUpdateFromLocalZip(): Promise<{
  canceled: boolean;
  version: string;
  commit: string;
}> {
  if (typeof window === 'undefined' || !window.tnhsDesktop?.isDesktop) {
    throw new Error('Installing a local .zip bundle is only needed in the Windows desktop app.');
  }
  if (!window.tnhsDesktop.installUpdateFromZip) {
    throw new Error(
      'This installed .exe version predates local .zip updates. Install the newest .exe once to enable this feature.'
    );
  }
  try {
    const res = await window.tnhsDesktop.installUpdateFromZip();
    if (res.canceled) {
      return { canceled: true, version: '', commit: '' };
    }
    await window.tnhsDesktop.reloadApp();
    return { canceled: false, version: res.version, commit: res.commit };
  } catch (err) {
    throw new Error(cleanUpdateErrorMessage(err, 'Failed to install update from .zip.'));
  }
}

export function formatBuildDate(iso: string): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
