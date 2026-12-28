const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const http = require('http');
const https = require('https');
const path = require('path');

const PREFERRED_PORT = 47821;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

let server = null;
let mainWindow = null;
let serverPort = PREFERRED_PORT;
let activeDistDir = path.join(__dirname, '..', 'dist');

function getBundledDistDir() {
  return path.join(__dirname, '..', 'dist');
}

function getOverrideDistDir() {
  return path.join(app.getPath('userData'), 'web-dist');
}

function readVersionMeta(dirPath) {
  try {
    const raw = fs.readFileSync(path.join(dirPath, 'version.json'), 'utf8');
    const parsed = JSON.parse(raw);
    return {
      version: String(parsed.version || app.getVersion() || '1.0.0'),
      commit: String(parsed.commit || ''),
      builtAt: String(parsed.builtAt || ''),
      githubRepo: String(parsed.githubRepo || ''),
    };
  } catch {
    return {
      version: app.getVersion() || '1.0.0',
      commit: '',
      builtAt: '',
      githubRepo: '',
    };
  }
}

function parseTimestampMs(iso) {
  const ms = Date.parse(iso || '');
  return Number.isFinite(ms) ? ms : 0;
}

function resolveInitialDistDir() {
  const bundledDir = getBundledDistDir();
  const overrideDir = getOverrideDistDir();
  const overrideIndex = path.join(overrideDir, 'index.html');

  if (!fs.existsSync(overrideIndex)) {
    return bundledDir;
  }

  const bundledMeta = readVersionMeta(bundledDir);
  const overrideMeta = readVersionMeta(overrideDir);

  // If the installed .exe has a strictly newer build timestamp than the cached web override,
  // discard the older override so a newer .exe always takes precedence.
  const bundledTs = parseTimestampMs(bundledMeta.builtAt);
  const overrideTs = parseTimestampMs(overrideMeta.builtAt);
  if (bundledTs > 0 && overrideTs > 0 && bundledTs >= overrideTs) {
    try {
      fs.rmSync(overrideDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
    return bundledDir;
  }

  return overrideDir;
}

function createHttpHandler() {
  return (req, res) => {
    const currentDistDir = activeDistDir;
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const safePath = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(currentDistDir, safePath === '/' ? 'index.html' : safePath);

    if (!filePath.startsWith(currentDistDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        filePath = path.join(currentDistDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      fs.readFile(filePath, (readErr, data) => {
        if (readErr) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        });
        res.end(data);
      });
    });
  };
}

function listenOnPort(srv, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      srv.removeListener('error', onError);
      reject(err);
    };
    srv.once('error', onError);
    srv.listen(port, '127.0.0.1', () => {
      srv.removeListener('error', onError);
      const addr = srv.address();
      resolve(addr.port);
    });
  });
}

async function startStaticServer() {
  const srv = http.createServer(createHttpHandler());
  try {
    const port = await listenOnPort(srv, PREFERRED_PORT);
    return { server: srv, port };
  } catch {
    const port = await listenOnPort(srv, 0);
    return { server: srv, port };
  }
}

function fetchBufferWithRedirects(url, maxRedirects = 8) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith('https://') ? https : http;
    const req = client.get(
      url,
      {
        headers: {
          'User-Agent': 'TNHS-Student-Records-Desktop-Updater',
          'Cache-Control': 'no-cache',
        },
        timeout: 25000,
      },
      (res) => {
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (maxRedirects <= 0) {
            reject(new Error('Too many redirects while downloading update.'));
            return;
          }
          const nextUrl = new URL(res.headers.location, url).toString();
          resolve(fetchBufferWithRedirects(nextUrl, maxRedirects - 1));
          return;
        }

        if (status < 200 || status >= 300) {
          res.resume();
          reject(new Error(`HTTP ${status} while fetching update resource.`));
          return;
        }

        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Update request timed out.'));
    });
    req.on('error', reject);
  });
}

function runCommand(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { windowsHide: true }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
        return;
      }
      resolve(stdout);
    });
  });
}

async function extractZipToDirectory(zipPath, destDir) {
  if (process.platform === 'win32') {
    const escapedZip = zipPath.replace(/'/g, "''");
    const escapedDest = destDir.replace(/'/g, "''");
    await runCommand('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `Expand-Archive -LiteralPath '${escapedZip}' -DestinationPath '${escapedDest}' -Force`,
    ]);
    return;
  }
  await runCommand('unzip', ['-o', zipPath, '-d', destDir]);
}

function normalizeGithubRepo(input) {
  const cleaned = String(input || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function fetchJsonWithStatus(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': 'TNHS-Student-Records-Desktop-Updater',
          Accept: 'application/vnd.github+json',
          'Cache-Control': 'no-cache',
        },
        timeout: 15000,
      },
      (res) => {
        const status = res.statusCode || 0;
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let data = null;
          try {
            data = text ? JSON.parse(text) : null;
          } catch {
            data = null;
          }
          resolve({ status, data });
        });
        res.on('error', reject);
      }
    );
    req.on('timeout', () => req.destroy(new Error('GitHub API request timed out.')));
    req.on('error', reject);
  });
}

async function installUpdateFromZipPath(zipPath) {
  const userDataDir = app.getPath('userData');
  const stagingDir = path.join(userDataDir, 'web-dist-staging');
  const targetDir = getOverrideDistDir();

  try {
    fs.rmSync(stagingDir, { recursive: true, force: true });
    fs.mkdirSync(stagingDir, { recursive: true });

    await extractZipToDirectory(zipPath, stagingDir);

    let extractedRoot = stagingDir;
    if (!fs.existsSync(path.join(extractedRoot, 'index.html'))) {
      const nestedDist = path.join(stagingDir, 'dist');
      if (fs.existsSync(path.join(nestedDist, 'index.html'))) {
        extractedRoot = nestedDist;
      } else {
        throw new Error(
          'Selected archive is missing index.html. Choose the tnhs-web-build.zip file generated by GitHub Actions.'
        );
      }
    }

    fs.rmSync(targetDir, { recursive: true, force: true });
    if (extractedRoot === stagingDir) {
      fs.renameSync(stagingDir, targetDir);
    } else {
      fs.cpSync(extractedRoot, targetDir, { recursive: true, force: true });
    }

    activeDistDir = targetDir;
    const newMeta = readVersionMeta(targetDir);

    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.webContents.session.clearCache();
    }

    return {
      ok: true,
      ...newMeta,
    };
  } finally {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // ignore staging cleanup error
    }
  }
}

function registerUpdateIpcHandlers() {
  ipcMain.handle('desktop:get-info', () => {
    const meta = readVersionMeta(activeDistDir);
    const bundledMeta = readVersionMeta(getBundledDistDir());
    return {
      isDesktop: true,
      version: meta.version,
      commit: meta.commit,
      builtAt: meta.builtAt,
      githubRepo: meta.githubRepo || bundledMeta.githubRepo || '',
      updateSource: activeDistDir === getOverrideDistDir() ? 'in-app' : 'bundled',
    };
  });

  ipcMain.handle('desktop:check-update', async (_event, repoOverride) => {
    const activeMeta = readVersionMeta(activeDistDir);
    const bundledMeta = readVersionMeta(getBundledDistDir());
    const repo = normalizeGithubRepo(
      repoOverride || activeMeta.githubRepo || bundledMeta.githubRepo
    );

    if (!repo) {
      throw new Error(
        'Enter your GitHub repository (owner/repo) first so the app knows where to check for updates.'
      );
    }

    let downloadUrl = `https://github.com/${repo}/releases/download/latest-web/tnhs-web-build.zip?t=${Date.now()}`;
    const versionUrl = `https://github.com/${repo}/releases/download/latest-web/version.json?t=${Date.now()}`;
    let remoteMeta;

    try {
      const buf = await fetchBufferWithRedirects(versionUrl);
      remoteMeta = JSON.parse(buf.toString('utf8'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach GitHub.';
      if (!msg.includes('HTTP 404')) {
        throw new Error(`Could not check for updates: ${msg}`);
      }

      // Diagnose why the direct release URL returned 404 (private repo vs missing latest-web release)
      let repoCheck;
      try {
        repoCheck = await fetchJsonWithStatus(`https://api.github.com/repos/${repo}`);
      } catch {
        throw new Error(
          `No published update bundle found at github.com/${repo}. Make sure the repository is public and the "Build Windows Installer" workflow has published the latest-web release.`
        );
      }

      if (repoCheck.status === 404) {
        throw new Error(
          `github.com/${repo} is private or not publicly accessible. GitHub blocks automatic downloads from private repos. Either set the repository to Public for one-click updates, or download "tnhs-web-build.zip" from GitHub Actions and click "Install from .zip" below.`
        );
      }

      if (repoCheck.status === 200) {
        try {
          const relCheck = await fetchJsonWithStatus(
            `https://api.github.com/repos/${repo}/releases/tags/latest-web`
          );
          if (relCheck.status === 200 && Array.isArray(relCheck.data?.assets)) {
            const verAsset = relCheck.data.assets.find((a) => a.name === 'version.json');
            const zipAsset = relCheck.data.assets.find((a) => a.name === 'tnhs-web-build.zip');
            if (verAsset?.browser_download_url && zipAsset?.browser_download_url) {
              const buf = await fetchBufferWithRedirects(
                `${verAsset.browser_download_url}?t=${Date.now()}`
              );
              remoteMeta = JSON.parse(buf.toString('utf8'));
              downloadUrl = `${zipAsset.browser_download_url}?t=${Date.now()}`;
            } else {
              throw new Error(
                `The "latest-web" release at github.com/${repo} is missing version.json or tnhs-web-build.zip. Re-run the "Build Windows Installer" workflow on GitHub Actions.`
              );
            }
          } else {
            throw new Error(
              `Repository github.com/${repo} is public, but no "latest-web" update bundle has been published yet. Run the "Build Windows Installer" workflow on GitHub Actions (with Workflow permissions set to Read and write), or use "Install from .zip" below.`
            );
          }
        } catch (innerErr) {
          if (innerErr instanceof Error) throw innerErr;
          throw new Error(
            `No published "latest-web" update bundle found at github.com/${repo}.`
          );
        }
      } else {
        throw new Error(
          `Could not verify the update bundle at github.com/${repo} (GitHub API HTTP ${repoCheck.status}). You can also download "tnhs-web-build.zip" from GitHub Actions and use "Install from .zip".`
        );
      }
    }

    const latestVersion = String(remoteMeta.version || '');
    const latestCommit = String(remoteMeta.commit || '').slice(0, 7);
    const latestBuiltAt = String(remoteMeta.builtAt || '');

    const currentTs = parseTimestampMs(activeMeta.builtAt);
    const latestTs = parseTimestampMs(latestBuiltAt);

    const hasNewerCommit =
      Boolean(latestCommit) && Boolean(activeMeta.commit) && latestCommit !== activeMeta.commit;
    const hasNewerVersion = Boolean(latestVersion) && latestVersion !== activeMeta.version;
    const hasNewerTime = latestTs > currentTs;

    const updateAvailable =
      currentTs > 0 && latestTs > 0
        ? hasNewerTime && (hasNewerCommit || hasNewerVersion || latestTs > currentTs + 1000)
        : hasNewerCommit || hasNewerVersion;

    return {
      updateAvailable,
      repo,
      currentVersion: activeMeta.version,
      currentCommit: activeMeta.commit,
      currentBuiltAt: activeMeta.builtAt,
      latestVersion,
      latestCommit,
      latestBuiltAt,
      downloadUrl,
    };
  });

  ipcMain.handle('desktop:install-update', async (_event, downloadUrl) => {
    if (
      typeof downloadUrl !== 'string' ||
      (!downloadUrl.startsWith('https://github.com/') &&
        !downloadUrl.startsWith('https://objects.githubusercontent.com/'))
    ) {
      throw new Error('Invalid update package URL.');
    }

    const tempZipPath = path.join(app.getPath('temp'), `tnhs-web-build-${Date.now()}.zip`);
    try {
      const zipBuffer = await fetchBufferWithRedirects(downloadUrl);
      fs.writeFileSync(tempZipPath, zipBuffer);
      return await installUpdateFromZipPath(tempZipPath);
    } finally {
      try {
        fs.rmSync(tempZipPath, { force: true });
      } catch {
        // ignore temp cleanup error
      }
    }
  });

  ipcMain.handle('desktop:install-update-zip', async () => {
    const result = await dialog.showOpenDialog(mainWindow || undefined, {
      title: 'Select TNHS Web Update Bundle (.zip)',
      properties: ['openFile'],
      filters: [{ name: 'Web Update Bundle', extensions: ['zip'] }],
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, canceled: true, version: '', commit: '', builtAt: '' };
    }

    return await installUpdateFromZipPath(result.filePaths[0]);
  });

  ipcMain.handle('desktop:reload-app', async () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      await mainWindow.webContents.session.clearCache();
      await mainWindow.loadURL(`http://localhost:${serverPort}`);
    }
  });
}

async function createWindow() {
  activeDistDir = resolveInitialDistDir();
  const started = await startStaticServer();
  server = started.server;
  serverPort = started.port;

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: 'Tinawagan National High School — Student Records Database',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url === 'about:blank' ||
      url.startsWith('https://') ||
      url.startsWith(`http://localhost:${started.port}`)
    ) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 660,
          autoHideMenuBar: true,
          webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
          },
        },
      };
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('render-process-gone', async (_event, details) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (details.reason === 'clean-exit') return;
    const choice = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'Workspace Recovered',
      message: 'The records workspace ran out of memory or stopped unexpectedly.',
      detail: `Reason: ${details.reason}. If you were batch-uploading very large files, try uploading in smaller batches (e.g. 20–50 files at a time).`,
      buttons: ['Reload App', 'Close'],
      defaultId: 0,
      cancelId: 1,
    });
    if (choice.response === 0 && !mainWindow.isDestroyed()) {
      void mainWindow.loadURL(`http://localhost:${started.port}`);
    }
  });

  await mainWindow.loadURL(`http://localhost:${started.port}`);
}

app.whenReady().then(() => {
  registerUpdateIpcHandlers();
  return createWindow();
});

app.on('window-all-closed', () => {
  if (server) {
    server.close();
    server = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createWindow();
  }
});
