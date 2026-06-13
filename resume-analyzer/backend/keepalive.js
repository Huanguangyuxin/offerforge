#!/usr/bin/env node
/**
 * OfferForge — Persistent Tunnel
 * Keeps the tunnel alive. Auto-restarts if it drops.
 * Usage: node keepalive.js
 */
const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 3000;
const TUNNEL_URL_FILE = path.join(__dirname, 'tunnel_url.txt');

function log(msg) {
  const time = new Date().toLocaleTimeString();
  console.log(`[${time}] ${msg}`);
}

function checkServer() {
  return new Promise((resolve) => {
    http.get(`http://localhost:${PORT}/api/health`, (res) => {
      resolve(res.statusCode === 200);
    }).on('error', () => resolve(false));
  });
}

function startTunnel() {
  return new Promise((resolve, reject) => {
    log('Creating tunnel...');
    const lt = spawn('npx', ['--yes', 'localtunnel', '--port', String(PORT)], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: true,
    });

    let url = null;
    const timeout = setTimeout(() => {
      if (!url) { lt.kill(); reject(new Error('Tunnel startup timeout')); }
    }, 30000);

    lt.stdout.on('data', (d) => {
      const match = d.toString().match(/https:\/\/[^\s]+\.loca\.lt/);
      if (match && !url) {
        url = match[0];
        clearTimeout(timeout);
        fs.writeFileSync(TUNNEL_URL_FILE, url);
        log(`✅ Tunnel: ${url}`);
        resolve({ process: lt, url });
      }
    });

    lt.stderr.on('data', (d) => {
      const match = d.toString().match(/https:\/\/[^\s]+\.loca\.lt/);
      if (match && !url) {
        url = match[0];
        clearTimeout(timeout);
        fs.writeFileSync(TUNNEL_URL_FILE, url);
        log(`✅ Tunnel: ${url}`);
        resolve({ process: lt, url });
      }
    });

    lt.on('error', (e) => { clearTimeout(timeout); reject(e); });
    lt.on('close', () => { clearTimeout(timeout); if (!url) reject(new Error('Tunnel closed before URL')) });
  });
}

async function keepaliveCheck(tunnelProc, url) {
  try {
    const resp = await new Promise((resolve, reject) => {
      const req = http.get(`${url}/api/health`, (res) => {
        let data = ''; res.on('data', d => data += d);
        res.on('end', () => resolve(res.statusCode === 200));
      });
      req.on('error', () => resolve(false));
      req.setTimeout(8000, () => { req.destroy(); resolve(false); });
    });
    return resp;
  } catch { return false; }
}

async function main() {
  log('🔄 OfferForge Tunnel Keepalive');

  // Ensure server is running
  const serverOk = await checkServer();
  if (!serverOk) {
    log('⚠️  Server not running! Start with: node server.js');
    log('   Starting server...');
    require('./server.js');
    await new Promise(r => setTimeout(r, 3000));
    const ok = await checkServer();
    if (!ok) { log('❌ Server failed to start'); process.exit(1); }
  }
  log('✅ Server healthy');

  // Start tunnel
  let tunnel = await startTunnel();
  
  // Keepalive loop — check every 60 seconds, restart if dead
  let failures = 0;
  setInterval(async () => {
    const alive = await keepaliveCheck(tunnel.process, tunnel.url);
    if (!alive) {
      failures++;
      log(`⚠️  Health check failed (${failures}/3)`);
      if (failures >= 3) {
        log('🔄 Restarting tunnel...');
        try { tunnel.process.kill(); } catch {}
        try {
          tunnel = await startTunnel();
          failures = 0;
        } catch (e) {
          log(`❌ Restart failed: ${e.message}`);
        }
      }
    } else {
      failures = 0;
    }
  }, 60000);

  log('📌 Tunnel keepalive active. Current URL in tunnel_url.txt');
}

main().catch(e => { console.error(e); process.exit(1); });
