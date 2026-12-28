const { app, BrowserWindow, ipcMain } = require('electron');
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

    const versionUrl = `https://github.com/${repo}/releases/download/latest-web/version.json?t=${Date.now()}`;
    let remoteMeta;
    try {
      const buf = await fetchBufferWithRedirects(versionUrl);
      remoteMeta = JSON.parse(buf.toString('utf8'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach GitHub.';
      if (msg.includes('HTTP 404')) {
        throw new Error(
          `No published update bundle found yet at github.com/${repo}. Push the latest code to main/master and wait for the "Build Windows Installer" workflow to finish.`
        );
      }
      throw new Error(`Could not check for updates: ${msg}`);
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
      downloadUrl: `https://github.com/${repo}/releases/download/latest-web/tnhs-web-build.zip?t=${Date.now()}`,
    };
  });

  ipcMain.handle('desktop:install-update', async (_event, downloadUrl) => {
    if (
      typeof downloadUrl !== 'string' ||
      !downloadUrl.startsWith('https://github.com/')
    ) {
      throw new Error('Invalid update package URL.');
    }

    const userDataDir = app.getPath('userData');
    const tempZipPath = path.join(app.getPath('temp'), `tnhs-web-build-${Date.now()}.zip`);
    const stagingDir = path.join(userDataDir, 'web-dist-staging');
    const targetDir = getOverrideDistDir();

    try {
      const zipBuffer = await fetchBufferWithRedirects(downloadUrl);
      fs.writeFileSync(tempZipPath, zipBuffer);

      fs.rmSync(stagingDir, { recursive: true, force: true });
      fs.mkdirSync(stagingDir, { recursive: true });

      await extractZipToDirectory(tempZipPath, stagingDir);

      if (!fs.existsSync(path.join(stagingDir, 'index.html'))) {
        throw new Error('Downloaded update archive is missing index.html.');
      }

      fs.rmSync(targetDir, { recursive: true, force: true });
      fs.renameSync(stagingDir, targetDir);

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
        fs.rmSync(tempZipPath, { force: true });
      } catch {
        // ignore temp cleanup error
      }
      try {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      } catch {
        // ignore staging cleanup error
      }
    }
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
