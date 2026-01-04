/**
 * 辅助函数模块
 * v7.5.0 - CommonJS 语法
 */

// 100积分阈值常量
const CREDITS_MIN_THRESHOLD = 100;

/**
 * 设置 CORS 响应头
 */
function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
}

/**
 * 检查字段是否启用
 */
function isEnabled(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return value.toLowerCase() !== 'false' && value !== '0';
  }
  return Boolean(value);
}

/**
 * 计算用户模式（包含100积分阈值检查）
 * 
 * 规则：
 * 1. 管理员强制访客 → 访客
 * 2. 检查团队时间 → 时间模式
 * 3. 检查个人时间 → 时间模式
 * 4. 检查团队积分（>= 100）→ 积分模式
 * 5. 检查个人积分（>= 100）→ 积分模式
 * 6. 否则 → 访客模式
 */
function calculateUserMode(user, lineData) {
  const now = Date.now();
  
  // 1. 检查管理员强制访客
  if (user.adminForceGuest === 'true' || user.adminForceGuest === true) {
    return {
      mode: 'guest',
      reason: 'admin_forced',
      resourceType: 'none',
      resourceSource: 'admin'
    };
  }
  
  // 2. 检查团队时间
  if (lineData) {
    const lineExpireAt = parseInt(lineData.expireAt) || 0;
    if (lineExpireAt > now) {
      return {
        mode: 'time',
        reason: 'line_time_valid',
        resourceType: 'time',
        resourceSource: 'line',
        expireAt: lineExpireAt
      };
    }
  }
  
  // 3. 检查个人时间
  const personalExpireAt = parseInt(user.expireAt) || 0;
  if (personalExpireAt > now) {
    return {
      mode: 'time',
      reason: 'personal_time_valid',
      resourceType: 'time',
      resourceSource: 'personal',
      expireAt: personalExpireAt
    };
  }
  
  // 4. 检查团队积分（>= 100 阈值）
  if (lineData) {
    const lineCredits = parseInt(lineData.credits) || 0;
    if (lineCredits >= CREDITS_MIN_THRESHOLD) {
      return {
        mode: 'credits',
        reason: 'line_credits_valid',
        resourceType: 'credits',
        resourceSource: 'line',
        credits: lineCredits
      };
    }
  }
  
  // 5. 检查个人积分（>= 100 阈值）
  const personalCredits = parseInt(user.personalQuota) || 0;
  if (personalCredits >= CREDITS_MIN_THRESHOLD) {
    return {
      mode: 'credits',
      reason: 'personal_credits_valid',
      resourceType: 'credits',
      resourceSource: 'personal',
      credits: personalCredits
    };
  }
  
  // 6. 默认访客模式
  // 判断是因为没有资源还是因为积分低于阈值
  const totalCredits = (lineData ? parseInt(lineData.credits) || 0 : 0) + personalCredits;
  if (totalCredits > 0 && totalCredits < CREDITS_MIN_THRESHOLD) {
    return {
      mode: 'guest',
      reason: 'credits_below_threshold',
      resourceType: 'none',
      resourceSource: 'none',
      currentCredits: totalCredits,
      threshold: CREDITS_MIN_THRESHOLD
    };
  }
  
  return {
    mode: 'guest',
    reason: 'no_resources',
    resourceType: 'none',
    resourceSource: 'none'
  };
}

/**
 * 获取访客原因的友好消息
 */
function getGuestReasonMessage(reason) {
  const messages = {
    'admin_forced': '管理员已将您设为访客模式',
    'credits_below_threshold': `积分不足 ${CREDITS_MIN_THRESHOLD}，已切换为访客模式`,
    'no_resources': '没有可用的时间或积分资源',
    'disabled': '账号已被禁用'
  };
  return messages[reason] || '访客模式';
}

/**
 * 获取用户资源显示信息（团队优先）
 */
function getUserResourceDisplay(user, lineData) {
  const now = Date.now();
  const result = {
    // 时间资源
    timeSource: 'none',
    timeExpireAt: 0,
    timeRemaining: 0,
    timeValid: false,
    
    // 积分资源
    creditsSource: 'none',
    creditsTotal: 0,
    creditsUsed: 0,
    creditsRemaining: 0,
    creditsUnlimited: false,
    creditsBelowThreshold: false
  };
  
  // 检查团队时间
  if (lineData) {
    const lineExpireAt = parseInt(lineData.expireAt) || 0;
    if (lineExpireAt > now) {
      result.timeSource = 'line';
      result.timeExpireAt = lineExpireAt;
      result.timeRemaining = lineExpireAt - now;
      result.timeValid = true;
    }
  }
  
  // 如果没有团队时间，检查个人时间
  if (!result.timeValid) {
    const personalExpireAt = parseInt(user.expireAt) || 0;
    if (personalExpireAt > now) {
      result.timeSource = 'personal';
      result.timeExpireAt = personalExpireAt;
      result.timeRemaining = personalExpireAt - now;
      result.timeValid = true;
    }
  }
  
  // 检查团队积分
  if (lineData) {
    const lineCredits = parseInt(lineData.credits) || 0;
    const lineUsed = parseInt(lineData.usedCredits) || 0;
    if (lineCredits > 0 || lineUsed > 0) {
      result.creditsSource = 'line';
      result.creditsTotal = lineCredits;
      result.creditsUsed = lineUsed;
      result.creditsRemaining = lineCredits;
      result.creditsUnlimited = lineCredits >= 999999;
      result.creditsBelowThreshold = lineCredits < CREDITS_MIN_THRESHOLD && !result.creditsUnlimited;
    }
  }
  
  // 如果没有团队积分，使用个人积分
  if (result.creditsSource === 'none') {
    const personalCredits = parseInt(user.personalQuota) || 0;
    const personalUsed = parseInt(user.exportCount) || 0;
    result.creditsSource = 'personal';
    result.creditsTotal = personalCredits;
    result.creditsUsed = personalUsed;
    result.creditsRemaining = personalCredits;
    result.creditsUnlimited = personalCredits >= 999999;
    result.creditsBelowThreshold = personalCredits < CREDITS_MIN_THRESHOLD && !result.creditsUnlimited;
  }
  
  return result;
}

module.exports = {
  CREDITS_MIN_THRESHOLD,
  setCorsHeaders,
  isEnabled,
  calculateUserMode,
  getGuestReasonMessage,
  getUserResourceDisplay
};
