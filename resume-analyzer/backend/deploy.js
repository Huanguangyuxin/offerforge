#!/usr/bin/env node
/**
 * OfferForge — One-Click Deploy
 * Starts server + public tunnel. Auto-prints public URL.
 * Usage: node deploy.js
 */
const { execSync, spawn } = require('child_process');
const http = require('http');

// Start the Express server
require('./server.js');

// Wait for server to be ready
function waitForServer() {
  return new Promise((resolve) => {
    const check = () => {
      http.get('http://localhost:3000/api/health', (res) => {
        if (res.statusCode === 200) resolve();
        else setTimeout(check, 500);
      }).on('error', () => setTimeout(check, 500));
    };
    check();
  });
}

async function main() {
  console.log('⏳ Starting OfferForge server...');
  await waitForServer();
  console.log('✅ Server ready on http://localhost:3000');
  console.log('🌐 Creating public tunnel...\n');

  // Start localtunnel
  const lt = spawn('npx', ['--yes', 'localtunnel', '--port', '3000'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: true,
  });

  lt.stderr.on('data', (d) => {
    const str = d.toString();
    if (str.includes('your url is:')) {
      console.log('\n🔗 Public URL:', str.match(/https:\/\/[^\s]+/)?.[0] || 'check output above');
    }
  });

  lt.stdout.on('data', (d) => {
    const str = d.toString();
    const match = str.match(/https:\/\/[^\s]+/);
    if (match) {
      console.log('\n🔗 Public URL:', match[0]);
      console.log('   (First visit: enter your IP shown on the page)\n');
    }
  });

  lt.on('close', () => {
    console.log('\n⚠️  Tunnel closed. Restart with: node deploy.js');
    process.exit(0);
  });

  process.on('SIGINT', () => { lt.kill(); process.exit(); });
}

main().catch(e => { console.error(e); process.exit(1); });
