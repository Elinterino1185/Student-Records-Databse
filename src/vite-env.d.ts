/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __APP_VERSION__: string;
declare const __BUILD_COMMIT__: string;
declare const __BUILD_TIME__: string;
declare const __GITHUB_REPO__: string;

interface DesktopBuildInfo {
  isDesktop: true;
  version: string;
  commit: string;
  builtAt: string;
  githubRepo: string;
  updateSource: 'in-app' | 'bundled';
}

interface DesktopUpdateCheckResult {
  updateAvailable: boolean;
  repo: string;
  currentVersion: string;
  currentCommit: string;
  currentBuiltAt: string;
  latestVersion: string;
  latestCommit: string;
  latestBuiltAt: string;
  downloadUrl: string;
}

interface DesktopInstallResult {
  ok: boolean;
  version: string;
  commit: string;
  builtAt: string;
}

interface Window {
  tnhsDesktop?: {
    isDesktop: boolean;
    getBuildInfo: () => Promise<DesktopBuildInfo>;
    checkForUpdate: (repo?: string) => Promise<DesktopUpdateCheckResult>;
    installUpdate: (downloadUrl: string) => Promise<DesktopInstallResult>;
    installUpdateFromZip?: () => Promise<DesktopInstallResult & { canceled?: boolean }>;
    reloadApp: () => Promise<void>;
  };
}
