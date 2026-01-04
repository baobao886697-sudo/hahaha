/**
 * 版本检查 API
 * GET /api/version-check?v=xxx
 * v7.5.0 - CommonJS 语法
 */
const { setCorsHeaders } = require('./utils/helpers.js');

const CURRENT_VERSION = '7.5.0';
const MIN_SUPPORTED_VERSION = '7.0.0';

module.exports = async function handler(req, res) {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  
  if (req.method !== 'GET') {
    return res.status(405).json({ ok: false, msg: '方法不允许' });
  }

  const clientVersion = req.query.v || '0.0.0';

  // 解析版本号
  const parseVersion = (v) => {
    const parts = v.split('.').map(n => parseInt(n) || 0);
    return {
      major: parts[0] || 0,
      minor: parts[1] || 0,
      patch: parts[2] || 0
    };
  };

  const client = parseVersion(clientVersion);
  const current = parseVersion(CURRENT_VERSION);
  const minSupported = parseVersion(MIN_SUPPORTED_VERSION);

  // 比较版本
  const compareVersions = (a, b) => {
    if (a.major !== b.major) return a.major - b.major;
    if (a.minor !== b.minor) return a.minor - b.minor;
    return a.patch - b.patch;
  };

  const isOutdated = compareVersions(client, current) < 0;
  const isSupported = compareVersions(client, minSupported) >= 0;
  const needsUpdate = !isSupported;

  return res.status(200).json({
    ok: true,
    currentVersion: CURRENT_VERSION,
    clientVersion,
    isOutdated,
    isSupported,
    needsUpdate,
    minSupportedVersion: MIN_SUPPORTED_VERSION,
    updateMessage: needsUpdate 
      ? `您的版本 ${clientVersion} 已不再支持，请更新到 ${CURRENT_VERSION}` 
      : (isOutdated ? `有新版本 ${CURRENT_VERSION} 可用` : null)
  });
};
