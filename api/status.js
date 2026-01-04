/**
 * 系统状态 API
 * GET /api/status
 * v7.5.0 - CommonJS 语法
 */
const { kv } = require('./_db.js');
const { setCorsHeaders } = require('./utils/helpers.js');

module.exports = async function handler(req, res) {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, msg: '方法不允许' });
  }
  
  try {
    const config = await kv.hgetall('system:config') || {};
    
    return res.status(200).json({
      ok: true,
      version: '7.5.0',
      versionDate: '2025-01-03',
      status: 'online',
      maintenance: config.maintenance === 'true',
      maintenanceMessage: config.maintenanceMessage || '',
      announcement: config.announcementEnabled === 'true' ? (config.announcement || '') : '',
      timestamp: Date.now(),
      serverTime: new Date().toISOString()
    });
  } catch (error) {
    console.error('Status API error:', error);
    return res.status(500).json({ ok: false, msg: '服务器错误' });
  }
};
