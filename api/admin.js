/**
 * 管理员 API
 * GET/POST /api/admin?action=xxx
 * v7.5.2 - 完整版，支持所有前端 action
 */
const { kv, crypto } = require('./_db.js');
const { setCorsHeaders, isEnabled } = require('./utils/helpers.js');

// 默认管理员密码
const DEFAULT_ADMIN_PASSWORD = 'Bao12345678..';

module.exports = async function handler(req, res) {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const action = req.query.action;
  const body = req.body || {};
  const query = req.query;

  try {
    // 管理员登录（不需要token验证）
    if (action === 'adminLogin') {
      return await handleAdminLogin(body, res);
    }

    // 检查管理员认证状态
    if (action === 'checkAdminAuth') {
      return await handleCheckAdminAuth(query, res);
    }

    // 需要管理员权限的操作列表
    const adminActions = [
      'users', 'getUsers', 'updateUser', 'deleteUser', 'removeUser', 'kickUser', 'kickAll',
      'toggleUser', 'setExpire', 'setQuota', 'resetExport', 'setAdminForceGuest',
      'batchSetLine', 'batchSetExpire', 'batchSetQuota', 'batchResetExport', 'batchSetAdminForceGuest',
      'lines', 'getLines', 'addLine', 'createLine', 'updateLine', 'deleteLine', 'removeLine',
      'lineMembers', 'kickFromLine', 'disableLineMember', 'setLineQuota', 'setLineExpire',
      'setLineUsersExpire', 'resetLineUsage', 'resetLineMembersUsage', 'resetLineCsvExport',
      'config', 'getConfig', 'setConfig', 'updateConfig', 'stats', 'getStats',
      'setMaintenance', 'setAnnouncement',
      'pending', 'getPendingUsers', 'approve', 'approveUser', 'reject', 'rejectUser',
      'changeAdminPassword', 'versionControl', 'setVersionControl'
    ];

    if (adminActions.includes(action)) {
      // 验证管理员身份
      const adminToken = query.token || body.token;
      if (!adminToken) {
        return res.status(401).json({ ok: false, msg: '需要管理员权限' });
      }

      // 查找管理员
      const adminUser = await kv.hgetall('user:admin');
      if (!adminUser || adminUser.currentToken !== adminToken) {
        return res.status(401).json({ ok: false, msg: '管理员验证失败' });
      }
    }

    switch (action) {
      // ========== 用户管理 ==========
      case 'users':
      case 'getUsers':
        return await handleGetUsers(query, res);
      
      case 'toggleUser':
        return await handleToggleUser(body, res);
      
      case 'setExpire':
        return await handleSetExpire(body, res);
      
      case 'setQuota':
        return await handleSetQuota(body, res);
      
      case 'resetExport':
        return await handleResetExport(body, res);
      
      case 'setAdminForceGuest':
        return await handleSetAdminForceGuest(body, res);
      
      case 'removeUser':
      case 'deleteUser':
        return await handleDeleteUser(body, res);
      
      case 'kickUser':
        return await handleKickUser(body, res);
      
      case 'kickAll':
        return await handleKickAll(res);

      // ========== 批量操作 ==========
      case 'batchSetLine':
        return await handleBatchSetLine(body, res);
      
      case 'batchSetExpire':
        return await handleBatchSetExpire(body, res);
      
      case 'batchSetQuota':
        return await handleBatchSetQuota(body, res);
      
      case 'batchResetExport':
        return await handleBatchResetExport(body, res);
      
      case 'batchSetAdminForceGuest':
        return await handleBatchSetAdminForceGuest(body, res);

      // ========== 待审核用户 ==========
      case 'pending':
      case 'getPendingUsers':
        return await handleGetPendingUsers(res);
      
      case 'approve':
      case 'approveUser':
        return await handleApproveUser(body, res);
      
      case 'reject':
      case 'rejectUser':
        return await handleRejectUser(body, res);

      // ========== 团队/线路管理 ==========
      case 'lines':
      case 'getLines':
        return await handleGetLines(res);
      
      case 'addLine':
      case 'createLine':
        return await handleCreateLine(body, res);
      
      case 'removeLine':
      case 'deleteLine':
        return await handleDeleteLine(body, res);
      
      case 'lineMembers':
        return await handleGetLineMembers(query, res);
      
      case 'kickFromLine':
        return await handleKickFromLine(body, res);
      
      case 'disableLineMember':
        return await handleDisableLineMember(body, res);
      
      case 'setLineQuota':
        return await handleSetLineQuota(body, res);
      
      case 'setLineExpire':
        return await handleSetLineExpire(body, res);
      
      case 'setLineUsersExpire':
        return await handleSetLineUsersExpire(body, res);
      
      case 'resetLineUsage':
        return await handleResetLineUsage(body, res);
      
      case 'resetLineMembersUsage':
        return await handleResetLineMembersUsage(body, res);
      
      case 'resetLineCsvExport':
        return await handleResetLineCsvExport(body, res);

      // ========== 系统配置 ==========
      case 'config':
      case 'getConfig':
        return await handleGetConfig(res);
      
      case 'setConfig':
      case 'updateConfig':
        return await handleUpdateConfig(body, res);
      
      case 'stats':
      case 'getStats':
        return await handleGetStats(res);
      
      case 'setMaintenance':
        return await handleSetMaintenance(body, res);
      
      case 'setAnnouncement':
        return await handleSetAnnouncement(body, res);
      
      case 'changeAdminPassword':
        return await handleChangeAdminPassword(body, res);
      
      case 'versionControl':
        return await handleGetVersionControl(res);
      
      case 'setVersionControl':
        return await handleSetVersionControl(body, res);

      default:
        return res.status(400).json({ ok: false, msg: '无效的操作' });
    }
  } catch (error) {
    console.error('Admin API error:', error);
    return res.status(500).json({ ok: false, msg: '服务器错误: ' + error.message });
  }
};

// ========== 管理员认证 ==========

async function handleAdminLogin(body, res) {
  const { password } = body;
  
  if (!password) {
    return res.status(400).json({ ok: false, msg: '请输入密码' });
  }

  // 获取或创建管理员账号
  let adminUser = await kv.hgetall('user:admin');
  
  if (!adminUser || !adminUser.password) {
    // 首次使用，创建管理员账号
    const token = crypto.randomUUID();
    adminUser = {
      username: 'admin',
      password: DEFAULT_ADMIN_PASSWORD,
      currentToken: token,
      createdAt: Date.now().toString(),
      isAdmin: 'true'
    };
    await kv.hset('user:admin', adminUser);
    
    if (password === DEFAULT_ADMIN_PASSWORD) {
      return res.status(200).json({ 
        ok: true, 
        token,
        msg: '登录成功（首次使用，请尽快修改密码）'
      });
    }
  }

  // 验证密码
  if (password !== adminUser.password) {
    return res.status(401).json({ ok: false, msg: '密码错误' });
  }

  // 生成新 token
  const token = crypto.randomUUID();
  await kv.hset('user:admin', { currentToken: token });

  return res.status(200).json({ 
    ok: true, 
    token,
    msg: '登录成功'
  });
}

async function handleCheckAdminAuth(query, res) {
  const { token } = query;
  
  if (!token) {
    return res.status(200).json({ ok: false, msg: '未登录' });
  }

  const adminUser = await kv.hgetall('user:admin');
  if (!adminUser || adminUser.currentToken !== token) {
    return res.status(200).json({ ok: false, msg: '登录已过期' });
  }

  return res.status(200).json({ ok: true });
}

async function handleChangeAdminPassword(body, res) {
  const { oldPassword, newPassword } = body;
  
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ ok: false, msg: '请输入旧密码和新密码' });
  }

  const adminUser = await kv.hgetall('user:admin');
  if (!adminUser || adminUser.password !== oldPassword) {
    return res.status(401).json({ ok: false, msg: '旧密码错误' });
  }

  await kv.hset('user:admin', { password: newPassword });
  return res.status(200).json({ ok: true, msg: '密码修改成功' });
}

// ========== 用户管理 ==========

async function handleGetUsers(query, res) {
  const sortBy = query.sortBy || 'createdAt';
  const sortOrder = query.sortOrder || 'desc';
  
  const usernames = await kv.smembers('users');
  const users = [];

  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.status === 'approved') {
      users.push({
        username,
        ...userData,
        enabled: isEnabled(userData.enabled),
        personalQuota: parseInt(userData.personalQuota) || 0,
        exportCount: parseInt(userData.exportCount) || 0,
        csvExportCount: parseInt(userData.csvExportCount) || 0,
        timeUsageCount: parseInt(userData.timeUsageCount) || 0,
        expireAt: parseInt(userData.expireAt) || 0,
        createdAt: parseInt(userData.createdAt) || 0,
        lastActiveAt: parseInt(userData.lastActiveAt) || 0,
        adminForceGuest: userData.adminForceGuest === 'true'
      });
    }
  }

  // 排序
  users.sort((a, b) => {
    if (sortBy === 'username') {
      return sortOrder === 'asc' 
        ? a.username.localeCompare(b.username)
        : b.username.localeCompare(a.username);
    }
    return sortOrder === 'asc'
      ? (a[sortBy] || 0) - (b[sortBy] || 0)
      : (b[sortBy] || 0) - (a[sortBy] || 0);
  });

  return res.status(200).json({ ok: true, users });
}

async function handleToggleUser(body, res) {
  const { username, enabled } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { enabled: enabled ? 'true' : 'false' });
  return res.status(200).json({ ok: true, msg: enabled ? '已启用' : '已禁用' });
}

async function handleSetExpire(body, res) {
  const { username, expireDays } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  const expireAt = expireDays > 0 
    ? Date.now() + expireDays * 24 * 60 * 60 * 1000 
    : 0;
  
  await kv.hset(`user:${username}`, { expireAt: expireAt.toString() });
  return res.status(200).json({ ok: true, msg: '有效期设置成功' });
}

async function handleSetQuota(body, res) {
  const { username, personalQuota } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { personalQuota: (personalQuota || 0).toString() });
  return res.status(200).json({ ok: true, msg: '积分设置成功' });
}

async function handleResetExport(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { 
    exportCount: '0',
    csvExportCount: '0'
  });
  return res.status(200).json({ ok: true, msg: '导出数已清零' });
}

async function handleSetAdminForceGuest(body, res) {
  const { username, forceGuest } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { adminForceGuest: forceGuest ? 'true' : 'false' });
  return res.status(200).json({ ok: true, msg: forceGuest ? '已设为访客' : '已恢复正常' });
}

async function handleDeleteUser(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.del(`user:${username}`);
  await kv.srem('users', username);
  return res.status(200).json({ ok: true, msg: '用户已删除' });
}

async function handleKickUser(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  // 清除用户 token，强制重新登录
  await kv.hset(`user:${username}`, { currentToken: '' });
  return res.status(200).json({ ok: true, msg: '已踢出用户' });
}

async function handleKickAll(res) {
  const usernames = await kv.smembers('users');
  
  for (const username of usernames) {
    await kv.hset(`user:${username}`, { currentToken: '' });
  }
  
  return res.status(200).json({ ok: true, msg: `已踢出 ${usernames.length} 个用户` });
}

// ========== 批量操作 ==========

async function handleBatchSetLine(body, res) {
  const { usernames, line } = body;
  
  if (!usernames || !Array.isArray(usernames)) {
    return res.status(400).json({ ok: false, msg: '用户列表不能为空' });
  }

  for (const username of usernames) {
    await kv.hset(`user:${username}`, { line: line || '' });
  }
  
  return res.status(200).json({ ok: true, msg: `已设置 ${usernames.length} 个用户的线路` });
}

async function handleBatchSetExpire(body, res) {
  const { usernames, expireDays } = body;
  
  if (!usernames || !Array.isArray(usernames)) {
    return res.status(400).json({ ok: false, msg: '用户列表不能为空' });
  }

  const expireAt = expireDays > 0 
    ? Date.now() + expireDays * 24 * 60 * 60 * 1000 
    : 0;

  for (const username of usernames) {
    await kv.hset(`user:${username}`, { expireAt: expireAt.toString() });
  }
  
  return res.status(200).json({ ok: true, msg: `已设置 ${usernames.length} 个用户的有效期` });
}

async function handleBatchSetQuota(body, res) {
  const { usernames, personalQuota } = body;
  
  if (!usernames || !Array.isArray(usernames)) {
    return res.status(400).json({ ok: false, msg: '用户列表不能为空' });
  }

  for (const username of usernames) {
    await kv.hset(`user:${username}`, { personalQuota: (personalQuota || 0).toString() });
  }
  
  return res.status(200).json({ ok: true, msg: `已设置 ${usernames.length} 个用户的积分` });
}

async function handleBatchResetExport(body, res) {
  const { usernames } = body;
  
  if (!usernames || !Array.isArray(usernames)) {
    return res.status(400).json({ ok: false, msg: '用户列表不能为空' });
  }

  for (const username of usernames) {
    await kv.hset(`user:${username}`, { exportCount: '0', csvExportCount: '0' });
  }
  
  return res.status(200).json({ ok: true, msg: `已清零 ${usernames.length} 个用户的导出数` });
}

async function handleBatchSetAdminForceGuest(body, res) {
  const { usernames, forceGuest } = body;
  
  if (!usernames || !Array.isArray(usernames)) {
    return res.status(400).json({ ok: false, msg: '用户列表不能为空' });
  }

  for (const username of usernames) {
    await kv.hset(`user:${username}`, { adminForceGuest: forceGuest ? 'true' : 'false' });
  }
  
  return res.status(200).json({ ok: true, msg: `已设置 ${usernames.length} 个用户的模式` });
}

// ========== 待审核用户 ==========

async function handleGetPendingUsers(res) {
  const usernames = await kv.smembers('users');
  const pending = [];

  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.status === 'pending') {
      pending.push({
        username,
        createdAt: parseInt(userData.createdAt) || 0
      });
    }
  }

  pending.sort((a, b) => b.createdAt - a.createdAt);
  return res.status(200).json({ ok: true, pending });
}

async function handleApproveUser(body, res) {
  const { username, line } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { 
    status: 'approved',
    line: line || '',
    approvedAt: Date.now().toString()
  });
  
  return res.status(200).json({ ok: true, msg: '用户已通过审核' });
}

async function handleRejectUser(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.del(`user:${username}`);
  await kv.srem('users', username);
  return res.status(200).json({ ok: true, msg: '用户已拒绝' });
}

// ========== 团队/线路管理 ==========

async function handleGetLines(res) {
  const lineNames = await kv.smembers('lines');
  const lines = [];

  for (const name of lineNames) {
    const lineData = await kv.hgetall(`line:${name}`);
    if (lineData) {
      // 统计成员数
      const usernames = await kv.smembers('users');
      let memberCount = 0;
      let totalUsage = 0;
      
      for (const username of usernames) {
        const userData = await kv.hgetall(`user:${username}`);
        if (userData && userData.line === name && userData.status === 'approved') {
          memberCount++;
          totalUsage += parseInt(userData.timeUsageCount) || 0;
        }
      }

      lines.push({
        name,
        quota: parseInt(lineData.quota) || 0,
        quotaMode: lineData.quotaMode || 'shared',
        memberCount,
        totalUsage,
        expireAt: parseInt(lineData.expireAt) || 0,
        createdAt: parseInt(lineData.createdAt) || 0
      });
    }
  }

  return res.status(200).json({ ok: true, lines });
}

async function handleCreateLine(body, res) {
  const { name, quota, quotaMode } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const exists = await kv.sismember('lines', name);
  if (exists) {
    return res.status(400).json({ ok: false, msg: '线路已存在' });
  }

  await kv.sadd('lines', name);
  await kv.hset(`line:${name}`, {
    name,
    quota: (quota || 0).toString(),
    quotaMode: quotaMode || 'shared',
    createdAt: Date.now().toString()
  });

  return res.status(200).json({ ok: true, msg: '线路创建成功' });
}

async function handleDeleteLine(body, res) {
  const { name } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  // 移除所有成员的线路关联
  const usernames = await kv.smembers('users');
  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.line === name) {
      await kv.hset(`user:${username}`, { line: '' });
    }
  }

  await kv.del(`line:${name}`);
  await kv.srem('lines', name);
  return res.status(200).json({ ok: true, msg: '线路已删除' });
}

async function handleGetLineMembers(query, res) {
  const { lineName } = query;
  
  if (!lineName) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const usernames = await kv.smembers('users');
  const members = [];

  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.line === lineName && userData.status === 'approved') {
      members.push({
        username,
        enabled: isEnabled(userData.enabled),
        timeUsageCount: parseInt(userData.timeUsageCount) || 0,
        csvExportCount: parseInt(userData.csvExportCount) || 0,
        lastActiveAt: parseInt(userData.lastActiveAt) || 0
      });
    }
  }

  return res.status(200).json({ ok: true, members });
}

async function handleKickFromLine(body, res) {
  const { username } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { line: '' });
  return res.status(200).json({ ok: true, msg: '已移出团队' });
}

async function handleDisableLineMember(body, res) {
  const { username, enabled } = body;
  
  if (!username) {
    return res.status(400).json({ ok: false, msg: '用户名不能为空' });
  }

  await kv.hset(`user:${username}`, { enabled: enabled ? 'true' : 'false' });
  return res.status(200).json({ ok: true, msg: enabled ? '已启用' : '已禁用' });
}

async function handleSetLineQuota(body, res) {
  const { name, quota } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  await kv.hset(`line:${name}`, { quota: (quota || 0).toString() });
  return res.status(200).json({ ok: true, msg: '团队积分设置成功' });
}

async function handleSetLineExpire(body, res) {
  const { lineName, expireDays } = body;
  
  if (!lineName) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const expireAt = expireDays > 0 
    ? Date.now() + expireDays * 24 * 60 * 60 * 1000 
    : 0;

  await kv.hset(`line:${lineName}`, { expireAt: expireAt.toString() });
  return res.status(200).json({ ok: true, msg: '团队有效期设置成功' });
}

async function handleSetLineUsersExpire(body, res) {
  const { lineName, expireDays } = body;
  
  if (!lineName) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const expireAt = expireDays > 0 
    ? Date.now() + expireDays * 24 * 60 * 60 * 1000 
    : 0;

  const usernames = await kv.smembers('users');
  let count = 0;
  
  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.line === lineName) {
      await kv.hset(`user:${username}`, { expireAt: expireAt.toString() });
      count++;
    }
  }

  return res.status(200).json({ ok: true, msg: `已设置 ${count} 个成员的有效期` });
}

async function handleResetLineUsage(body, res) {
  const { name } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  // 重置线路的使用统计
  await kv.hset(`line:${name}`, { totalUsage: '0' });
  return res.status(200).json({ ok: true, msg: '团队使用量已清零' });
}

async function handleResetLineMembersUsage(body, res) {
  const { lineName } = body;
  
  if (!lineName) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const usernames = await kv.smembers('users');
  let count = 0;
  
  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.line === lineName) {
      await kv.hset(`user:${username}`, { 
        personalQuota: '0',
        timeUsageCount: '0'
      });
      count++;
    }
  }

  return res.status(200).json({ ok: true, msg: `已清零 ${count} 个成员的积分` });
}

async function handleResetLineCsvExport(body, res) {
  const { name } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '线路名称不能为空' });
  }

  const usernames = await kv.smembers('users');
  let count = 0;
  
  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData && userData.line === name) {
      await kv.hset(`user:${username}`, { csvExportCount: '0' });
      count++;
    }
  }

  return res.status(200).json({ ok: true, msg: `已清零 ${count} 个成员的号码提取数` });
}

// ========== 系统配置 ==========

async function handleGetConfig(res) {
  const config = await kv.hgetall('config:system') || {};
  
  return res.status(200).json({ 
    ok: true, 
    config: {
      maintenance: config.maintenance === 'true',
      maintenanceMessage: config.maintenanceMessage || '',
      announcement: config.announcement || '',
      maxDevices: parseInt(config.maxDevices) || 1,
      defaultQuota: parseInt(config.defaultQuota) || 0
    }
  });
}

async function handleUpdateConfig(body, res) {
  const { maintenance, maintenanceMessage, announcement, maxDevices, defaultQuota } = body;
  
  const updates = {};
  if (maintenance !== undefined) updates.maintenance = maintenance ? 'true' : 'false';
  if (maintenanceMessage !== undefined) updates.maintenanceMessage = maintenanceMessage;
  if (announcement !== undefined) updates.announcement = announcement;
  if (maxDevices !== undefined) updates.maxDevices = maxDevices.toString();
  if (defaultQuota !== undefined) updates.defaultQuota = defaultQuota.toString();

  if (Object.keys(updates).length > 0) {
    await kv.hset('config:system', updates);
  }

  return res.status(200).json({ ok: true, msg: '配置已更新' });
}

async function handleGetStats(res) {
  const usernames = await kv.smembers('users');
  const lineNames = await kv.smembers('lines');
  
  let totalUsers = 0;
  let activeUsers = 0;
  let pendingUsers = 0;
  let guestUsers = 0;
  
  const now = Date.now();
  const activeThreshold = now - 24 * 60 * 60 * 1000; // 24小时内活跃

  for (const username of usernames) {
    const userData = await kv.hgetall(`user:${username}`);
    if (userData) {
      if (userData.status === 'approved') {
        totalUsers++;
        if (parseInt(userData.lastActiveAt) > activeThreshold) {
          activeUsers++;
        }
        // 检查是否为访客模式
        const expireAt = parseInt(userData.expireAt) || 0;
        const personalQuota = parseInt(userData.personalQuota) || 0;
        if ((expireAt > 0 && expireAt < now) || (expireAt === 0 && personalQuota === 0)) {
          guestUsers++;
        }
      } else if (userData.status === 'pending') {
        pendingUsers++;
      }
    }
  }

  return res.status(200).json({
    ok: true,
    stats: {
      totalUsers,
      activeUsers,
      pendingUsers,
      guestUsers,
      totalLines: lineNames.length
    }
  });
}

async function handleSetMaintenance(body, res) {
  const { enabled, message } = body;
  
  await kv.hset('config:system', {
    maintenance: enabled ? 'true' : 'false',
    maintenanceMessage: message || ''
  });

  return res.status(200).json({ ok: true, msg: enabled ? '已开启维护模式' : '已关闭维护模式' });
}

async function handleSetAnnouncement(body, res) {
  const { announcement } = body;
  
  await kv.hset('config:system', { announcement: announcement || '' });
  return res.status(200).json({ ok: true, msg: '公告已更新' });
}

async function handleGetVersionControl(res) {
  const config = await kv.hgetall('config:version') || {};
  
  return res.status(200).json({
    ok: true,
    versionControl: {
      minVersion: config.minVersion || '7.0.0',
      latestVersion: config.latestVersion || '7.5.0',
      updateUrl: config.updateUrl || '',
      forceUpdate: config.forceUpdate === 'true'
    }
  });
}

async function handleSetVersionControl(body, res) {
  const { minVersion, latestVersion, updateUrl, forceUpdate } = body;
  
  await kv.hset('config:version', {
    minVersion: minVersion || '7.0.0',
    latestVersion: latestVersion || '7.5.0',
    updateUrl: updateUrl || '',
    forceUpdate: forceUpdate ? 'true' : 'false'
  });

  return res.status(200).json({ ok: true, msg: '版本控制已更新' });
}
