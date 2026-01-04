/**
 * 统一认证 API
 * POST /api/auth?action=register|login|verify|check
 * v7.5.0 - CommonJS 语法
 * 
 * 【核心规则】
 * 1. 团队优先：先检查团队时间/积分，再检查个人
 * 2. 积分 >= 100 才是正常用户，< 100 变为访客
 * 3. 保留管理员强制访客功能（adminForceGuest字段）
 */
const { kv, crypto } = require('./_db.js');
const { 
  isEnabled, 
  setCorsHeaders, 
  calculateUserMode, 
  getGuestReasonMessage, 
  getUserResourceDisplay, 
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
      case 'register':
        return await handleRegister(body, res);
      case 'login':
        return await handleLogin(body, res);
      case 'verify':
        return await handleVerify(body, res);
      case 'check':
        return await handleCheck(body, res);
      default:
        return res.status(400).json({ ok: false, msg: '无效的操作' });
    }
  } catch (error) {
    console.error('Auth API error:', error);
    return res.status(500).json({ ok: false, msg: '服务器错误' });
  }
};

// 用户注册
async function handleRegister(body, res) {
  const { username, password } = body;
  
  if (!username || !password) {
    return res.status(400).json({ ok: false, msg: '用户名和密码不能为空' });
  }
  
  if (username.length < 3 || username.length > 20) {
    return res.status(400).json({ ok: false, msg: '用户名长度需要在3-20个字符之间' });
  }
  
  if (password.length < 6) {
    return res.status(400).json({ ok: false, msg: '密码长度至少6个字符' });
  }

  // 检查用户是否已存在
  const existingUser = await kv.hgetall(`user:${username}`);
  if (existingUser) {
    return res.status(400).json({ ok: false, msg: '用户名已存在' });
  }

  // 创建新用户
  const token = crypto.generateToken();
  const now = Date.now();
  
  await kv.hset(`user:${username}`, {
    username,
    password,
    role: 'user',
    credits: '0',
    personalQuota: '0',
    status: 'active',
    enabled: 'true',
    adminForceGuest: 'false',
    expireAt: '0',
    line: '',
    maxDevices: '1',
    currentToken: token,
    tokenCreatedAt: now.toString(),
    lastActiveAt: now.toString(),
    createdAt: now.toString(),
    exportCount: '0'
  });

  // 添加到用户列表
  await kv.sadd('users', username);

  return res.status(200).json({
    ok: true,
    msg: '注册成功',
    token,
    user: {
      username,
      role: 'user'
    }
  });
}

// 用户登录
async function handleLogin(body, res) {
  const { username, password } = body;
  
  if (!username || !password) {
    return res.status(400).json({ ok: false, msg: '用户名和密码不能为空' });
  }

  // 检查系统维护状态
  const config = await kv.hgetall('system:config') || {};
  if (config.maintenance === 'true') {
    return res.status(503).json({ 
      ok: false, 
      msg: config.maintenanceMessage || '系统维护中',
      code: 'MAINTENANCE'
    });
  }

  // 获取用户信息
  const user = await kv.hgetall(`user:${username}`);
  if (!user) {
    return res.status(401).json({ ok: false, msg: '用户名或密码错误' });
  }

  // 验证密码
  if (user.password !== password) {
    return res.status(401).json({ ok: false, msg: '用户名或密码错误' });
  }

  // 检查账号是否启用
  if (!isEnabled(user.enabled)) {
    return res.status(403).json({ ok: false, msg: '账号已被禁用', code: 'DISABLED' });
  }

  // 生成新 Token
  const token = crypto.generateToken();
  const now = Date.now();

  await kv.hset(`user:${username}`, {
    currentToken: token,
    tokenCreatedAt: now.toString(),
    lastActiveAt: now.toString()
  });

  // 获取团队数据
  let lineData = null;
  if (user.line) {
    lineData = await kv.hgetall(`line:${user.line}`);
  }

  // 计算用户模式
  const modeResult = calculateUserMode(user, lineData);
  
  // 获取资源显示信息
  const resourceDisplay = getUserResourceDisplay(user, lineData);

  // 获取公告信息
  let announcement = null;
  if (isEnabled(config.announcementEnabled) && config.announcement) {
    announcement = config.announcement;
  }

  return res.status(200).json({
    ok: true,
    msg: '登录成功',
    token,
    user: {
      username,
      role: user.role || 'user',
      line: user.line || '',
      resourceInfo: resourceDisplay,
      expireAt: resourceDisplay.timeExpireAt,
      usedCount: parseInt(user.exportCount) || 0,
      personalCredits: parseInt(user.personalQuota) || 0
    },
    modeInfo: {
      mode: modeResult.mode,
      reason: modeResult.reason,
      resourceType: modeResult.resourceType,
      resourceSource: modeResult.resourceSource,
      message: modeResult.mode === 'guest' ? getGuestReasonMessage(modeResult.reason) : null
    },
    creditsInfo: {
      type: resourceDisplay.creditsSource || 'personal',
      lineName: resourceDisplay.creditsSource === 'line' ? user.line : null,
      credits: resourceDisplay.creditsTotal,
      quota: resourceDisplay.creditsTotal,
      total: resourceDisplay.creditsTotal,
      used: resourceDisplay.creditsUsed,
      remaining: resourceDisplay.creditsRemaining,
      unlimited: resourceDisplay.creditsUnlimited || false,
      threshold: CREDITS_MIN_THRESHOLD,
      belowThreshold: resourceDisplay.creditsBelowThreshold || false
    },
    announcement
  });
}

// 验证 Token
async function handleVerify(body, res) {
  const { username, token } = body;
  
  if (!username || !token) {
    return res.status(400).json({ ok: false, msg: '参数不完整' });
  }

  // 检查系统维护状态
  const config = await kv.hgetall('system:config') || {};
  if (config.maintenance === 'true') {
    return res.status(503).json({ 
      ok: false, 
      msg: config.maintenanceMessage || '系统维护中',
      code: 'MAINTENANCE'
    });
  }

  // 获取用户信息
  const user = await kv.hgetall(`user:${username}`);
  if (!user) {
    return res.status(401).json({ ok: false, msg: 'Token 无效', code: 'INVALID_TOKEN' });
  }

  // 验证 Token
  if (user.currentToken !== token) {
    return res.status(401).json({ ok: false, msg: '登录已失效，请重新登录', code: 'KICKED' });
  }

  // 检查全局踢出时间
  const lastGlobalKick = parseInt(config.lastGlobalKick) || 0;
  const tokenCreatedAt = parseInt(user.tokenCreatedAt) || 0;
  if (lastGlobalKick > 0 && tokenCreatedAt < lastGlobalKick) {
    return res.status(401).json({ ok: false, msg: '登录已失效，请重新登录', code: 'KICKED' });
  }

  if (!isEnabled(user.enabled)) {
    return res.status(403).json({ ok: false, msg: '账号已被禁用', code: 'DISABLED' });
  }

  // 更新最后活动时间
  await kv.hset(`user:${username}`, {
    lastActiveAt: Date.now().toString()
  });

  // 获取团队数据
  let lineData = null;
  if (user.line) {
    lineData = await kv.hgetall(`line:${user.line}`);
  }

  // 计算用户模式
  const modeResult = calculateUserMode(user, lineData);
  
  // 获取资源显示信息
  const resourceDisplay = getUserResourceDisplay(user, lineData);

  // 获取公告信息
  let announcement = null;
  if (isEnabled(config.announcementEnabled) && config.announcement) {
    announcement = config.announcement;
  }

  return res.status(200).json({
    ok: true,
    msg: '验证成功',
    user: {
      username,
      line: user.line || '',
      resourceInfo: resourceDisplay,
      expireAt: resourceDisplay.timeExpireAt,
      usedCount: parseInt(user.exportCount) || 0,
      personalCredits: parseInt(user.personalQuota) || 0
    },
    modeInfo: {
      mode: modeResult.mode,
      reason: modeResult.reason,
      resourceType: modeResult.resourceType,
      resourceSource: modeResult.resourceSource,
      message: modeResult.mode === 'guest' ? getGuestReasonMessage(modeResult.reason) : null
    },
    creditsInfo: {
      type: resourceDisplay.creditsSource || 'personal',
      lineName: resourceDisplay.creditsSource === 'line' ? user.line : null,
      credits: resourceDisplay.creditsTotal,
      quota: resourceDisplay.creditsTotal,
      total: resourceDisplay.creditsTotal,
      used: resourceDisplay.creditsUsed,
      remaining: resourceDisplay.creditsRemaining,
      unlimited: resourceDisplay.creditsUnlimited || false,
      threshold: CREDITS_MIN_THRESHOLD,
      belowThreshold: resourceDisplay.creditsBelowThreshold || false
    },
    announcement
  });
}

// 检查用户状态
async function handleCheck(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  const user = await kv.hgetall(`user:${username}`);
  if (!user) {
    return res.status(404).json({ ok: false, msg: '用户不存在' });
  }

  // 获取团队数据
  let lineData = null;
  if (user.line) {
    lineData = await kv.hgetall(`line:${user.line}`);
  }

  // 计算用户模式
  const modeResult = calculateUserMode(user, lineData);
  
  // 获取资源显示信息
  const resourceDisplay = getUserResourceDisplay(user, lineData);

  return res.status(200).json({
    ok: true,
    status: user.status,
    enabled: isEnabled(user.enabled),
    line: user.line || '',
    modeInfo: {
      mode: modeResult.mode,
      reason: modeResult.reason,
      resourceType: modeResult.resourceType,
      resourceSource: modeResult.resourceSource
    },
    resourceInfo: resourceDisplay,
    creditsInfo: {
      type: resourceDisplay.creditsSource || 'personal',
      lineName: resourceDisplay.creditsSource === 'line' ? user.line : null,
      credits: resourceDisplay.creditsTotal,
      quota: resourceDisplay.creditsTotal,
      total: resourceDisplay.creditsTotal,
      used: resourceDisplay.creditsUsed,
      remaining: resourceDisplay.creditsRemaining,
      unlimited: resourceDisplay.creditsUnlimited || false,
      threshold: CREDITS_MIN_THRESHOLD,
      belowThreshold: resourceDisplay.creditsBelowThreshold || false
    }
  });
}
