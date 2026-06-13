#!/usr/bin/env node
/**
 * Daily Company DB Update Script
 * Run: node update_db.js
 * Updates company_db.json timestamp to mark latest refresh
 * In production, this would pull from a live data source
 */
const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, 'company_db.json');

try {
  const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
  db.updated_at = new Date().toISOString();
  db.total_companies = Object.keys(db.companies).length;
  fs.writeFileSync(dbPath, JSON.stringify(db, null, 2));
  console.log(`✅ 数据库已更新: ${db.total_companies} 家公司, ${new Date().toISOString()}`);
  
  // Log distribution
  const counts = {};
  Object.values(db.companies).forEach(c => {
    counts[c.type] = (counts[c.type] || 0) + 1;
  });
  console.log('📊 分布:', counts);
} catch (e) {
  console.error('❌ 更新失败:', e.message);
  process.exit(1);
}
