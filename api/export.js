/**
 * 导出/积分扣除 API
 * POST /api/export?action=deduct|report
 * v7.5.0 - CommonJS 语法
 */
const { kv } = require('./_db.js');
const { 
  isEnabled, 
  setCorsHeaders, 
  calculateUserMode,
  CREDITS_MIN_THRESHOLD 
} = require('./utils/helpers.js');

module.exports = async function handler(req, res) {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, msg: '方法不允许' });
  }

  const action = req.query.action;
  const body = req.body || {};

  try {
    switch (action) {
      case 'deduct':
        return await handleDeduct(body, res);
      case 'report':
        return await handleReport(body, res);
      default:
        return res.status(400).json({ ok: false, msg: '无效的操作' });
    }
  } catch (error) {
    console.error('Export API error:', error);
    return res.status(500).json({ ok: false, msg: '服务器错误' });
  }
};

// 扣除积分（提取标签）
async function handleDeduct(body, res) {
  const { username, token, count, type } = body;
  
  if (!username || !token) {
    return res.status(400).json({ ok: false, msg: '参数不完整' });
  }

  const deductCount = parseInt(count) || 1;
  if (deductCount < 1) {
    return res.status(400).json({ ok: false, msg: '扣除数量无效' });
  }

  // 获取用户信息
  const user = await kv.hgetall(`user:${username}`);
  if (!user) {
    return res.status(401).json({ ok: false, msg: '用户不存在' });
  }

  // 验证 Token
  if (user.currentToken !== token) {
    return res.status(401).json({ ok: false, msg: 'Token 无效', code: 'INVALID_TOKEN' });
  }

  if (!isEnabled(user.enabled)) {
    return res.status(403).json({ ok: false, msg: '账号已被禁用' });
  }

  // 获取团队数据
  let lineData = null;
  if (user.line) {
    lineData = await kv.hgetall(`line:${user.line}`);
  }

  // 计算用户模式
  const modeResult = calculateUserMode(user, lineData);

  // 时间模式不扣积分
  if (modeResult.mode === 'time') {
    // 更新使用统计
    await kv.hincrby(`user:${username}`, 'exportCount', deductCount);
    
    // 更新全局统计
    await kv.hincrby('stats:global', 'totalExtractions', deductCount);
    
    return res.status(200).json({
      ok: true,
      msg: '时间模式，不扣除积分',
      mode: 'time',
      deducted: 0,
      remaining: -1 // -1 表示无限
    });
  }

  // 访客模式不能操作
  if (modeResult.mode === 'guest') {
    return res.status(403).json({ 
      ok: false, 
      msg: '访客模式无法执行此操作',
      code: 'GUEST_MODE'
    });
  }

  // 积分模式 - 扣除积分
  let creditsSource = modeResult.resourceSource;
  let currentCredits = 0;
  let targetKey = '';

  if (creditsSource === 'line' && lineData) {
    currentCredits = parseInt(lineData.credits) || 0;
    targetKey = `line:${user.line}`;
  } else {
    currentCredits = parseInt(user.personalQuota) || 0;
    targetKey = `user:${username}`;
    creditsSource = 'personal';
  }

  // 检查积分是否足够
  if (currentCredits < deductCount) {
    return res.status(400).json({ 
      ok: false, 
      msg: '积分不足',
      code: 'INSUFFICIENT_CREDITS',
      required: deductCount,
      available: currentCredits
    });
  }

  // 扣除积分
  const fieldName = creditsSource === 'line' ? 'credits' : 'personalQuota';
  const newCredits = await kv.hincrby(targetKey, fieldName, -deductCount);

  // 更新使用统计
  await kv.hincrby(`user:${username}`, 'exportCount', deductCount);
  
  // 更新全局统计
  await kv.hincrby('stats:global', 'totalExtractions', deductCount);
  await kv.hincrby('stats:global', 'totalCreditsUsed', deductCount);

  // 检查是否低于阈值
  const belowThreshold = newCredits < CREDITS_MIN_THRESHOLD;

  return res.status(200).json({
    ok: true,
    msg: '扣除成功',
    mode: 'credits',
    source: creditsSource,
    deducted: deductCount,
    remaining: newCredits,
    belowThreshold,
    threshold: CREDITS_MIN_THRESHOLD
  });
}

// 报告导出（CSV导出）
async function handleReport(body, res) {
  const { username, token, count, type } = body;
  
  if (!username || !token) {
    return res.status(400).json({ ok: false, msg: '参数不完整' });
  }

  const exportCount = parseInt(count) || 1;

  // 获取用户信息
  const user = await kv.hgetall(`user:${username}`);
  if (!user) {
    return res.status(401).json({ ok: false, msg: '用户不存在' });
  }

  // 验证 Token
  if (user.currentToken !== token) {
    return res.status(401).json({ ok: false, msg: 'Token 无效' });
  }

  // 获取团队数据
  let lineData = null;
  if (user.line) {
    lineData = await kv.hgetall(`line:${user.line}`);
  }

  // 计算用户模式
  const modeResult = calculateUserMode(user, lineData);

  // 时间模式不扣积分
  if (modeResult.mode === 'time') {
    // 记录导出统计
    await kv.hincrby(`user:${username}`, 'csvExportCount', exportCount);
    await kv.hincrby('stats:global', 'totalCsvExports', exportCount);
    
    return res.status(200).json({
      ok: true,
      msg: '导出记录已保存',
      mode: 'time',
      deducted: 0
    });
  }

  // 访客模式
  if (modeResult.mode === 'guest') {
    return res.status(403).json({ 
      ok: false, 
      msg: '访客模式无法导出',
      code: 'GUEST_MODE'
    });
  }

  // 积分模式 - 扣除积分
  let creditsSource = modeResult.resourceSource;
  let currentCredits = 0;
  let targetKey = '';

  if (creditsSource === 'line' && lineData) {
    currentCredits = parseInt(lineData.credits) || 0;
    targetKey = `line:${user.line}`;
  } else {
    currentCredits = parseInt(user.personalQuota) || 0;
    targetKey = `user:${username}`;
    creditsSource = 'personal';
  }

  // 检查积分
  if (currentCredits < exportCount) {
    return res.status(400).json({ 
      ok: false, 
      msg: '积分不足',
      code: 'INSUFFICIENT_CREDITS'
    });
  }

  // 扣除积分
  const fieldName = creditsSource === 'line' ? 'credits' : 'personalQuota';
  const newCredits = await kv.hincrby(targetKey, fieldName, -exportCount);

  // 记录统计
  await kv.hincrby(`user:${username}`, 'csvExportCount', exportCount);
  await kv.hincrby('stats:global', 'totalCsvExports', exportCount);
  await kv.hincrby('stats:global', 'totalCreditsUsed', exportCount);

  return res.status(200).json({
    ok: true,
    msg: '导出成功',
    mode: 'credits',
    source: creditsSource,
    deducted: exportCount,
    remaining: newCredits
  });
}
