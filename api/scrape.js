/**
 * Scrape.do 代理 API
 * POST /api/scrape?action=search|searchAllPages|detail|batch|fullSearch&token=xxx
 * v7.7.0 - 完整分页、去世人员过滤、三种搜索模式
 * 
 * 通过 Scrape.do 代理服务访问 TruePeopleSearch
 */
const { kv } = require('./_db.js');
const { setCorsHeaders, isEnabled, calculateUserMode } = require('./utils/helpers.js');
const { 
  searchPersonPage,
  searchPersonAllPages,
  getDetail, 
  batchGetDetails,
  proxyFullSearch 
} = require('./utils/scrapedo.js');

module.exports = async function handler(req, res) {
  setCorsHeaders(res);
  
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, msg: '方法不允许' });
  }

  const action = req.query.action;
  const userToken = req.query.token;
  const body = req.body || {};

  // 验证用户 Token
  if (!userToken) {
    return res.status(401).json({ ok: false, msg: '缺少用户 Token', code: 'NO_TOKEN' });
  }

  try {
    // 查找用户
    const users = await kv.smembers('users');
    let currentUser = null;
    let username = null;

    for (const uname of users) {
      const userData = await kv.hgetall(`user:${uname}`);
      if (userData && userData.currentToken === userToken) {
        currentUser = userData;
        username = uname;
        break;
      }
    }

    if (!currentUser) {
      return res.status(401).json({ ok: false, msg: 'Token 无效', code: 'INVALID_TOKEN' });
    }

    if (!isEnabled(currentUser.enabled)) {
      return res.status(403).json({ ok: false, msg: '账号已被禁用', code: 'DISABLED' });
    }

    // 获取团队数据
    let lineData = null;
    if (currentUser.line) {
      lineData = await kv.hgetall(`line:${currentUser.line}`);
    }

    // 计算用户模式
    const modeResult = calculateUserMode(currentUser, lineData);

    // 访客模式不能使用代理功能
    if (modeResult.mode === 'guest') {
      return res.status(403).json({ 
        ok: false, 
        msg: '访客模式无法使用代理搜索功能',
        code: 'GUEST_MODE'
      });
    }

    // 更新最后活动时间
    await kv.hset(`user:${username}`, {
      lastActiveAt: Date.now().toString()
    });

    // 处理不同的操作
    switch (action) {
      case 'search':
        return await handleSearch(body, res, username);
      case 'searchPage':
        return await handleSearchPage(body, res, username);
      case 'searchAllPages':
        return await handleSearchAllPages(body, res, username);
      case 'detail':
        return await handleDetail(body, res, username);
      case 'batch':
        return await handleBatch(body, res, username);
      case 'fullSearch':
        return await handleFullSearch(body, res, username);
      default:
        return res.status(400).json({ ok: false, msg: '无效的操作' });
    }
  } catch (error) {
    console.error('Scrape API error:', error);
    return res.status(500).json({ ok: false, msg: '服务器错误', error: error.message });
  }
};

// 搜索人员 - 单页
async function handleSearch(body, res, username) {
  const { name, location, zip, cityState, page } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '姓名不能为空' });
  }

  const loc = location || zip || cityState || '';
  const pageNum = parseInt(page) || 1;

  const result = await searchPersonPage(name, loc, pageNum);

  // 记录搜索统计
  await kv.hincrby(`user:${username}`, 'proxySearchCount', 1);
  await kv.hincrby('stats:global', 'totalProxySearches', 1);

  if (!result.ok) {
    return res.status(500).json({ 
      ok: false, 
      msg: result.error || '搜索失败',
      code: 'SEARCH_FAILED'
    });
  }

  return res.status(200).json({
    ok: true,
    results: result.results,
    totalRecords: result.totalRecords,
    hasNextPage: result.hasNextPage,
    hasPrevPage: result.hasPrevPage,
    currentPage: result.currentPage,
    currentPageCount: result.currentPageCount
  });
}

// 搜索人员 - 单页（支持 Name + Zip / Name + City/State 组合）
async function handleSearchPage(body, res, username) {
  const { name, zip, cityState, page } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '姓名不能为空' });
  }

  // 构建位置参数
  let location = '';
  if (zip) {
    location = zip;
  } else if (cityState) {
    location = cityState;
  }

  const pageNum = parseInt(page) || 1;

  const result = await searchPersonPage(name, location, pageNum);

  // 记录搜索统计
  await kv.hincrby(`user:${username}`, 'proxySearchCount', 1);
  await kv.hincrby('stats:global', 'totalProxySearches', 1);

  if (!result.ok) {
    return res.status(500).json({ 
      ok: false, 
      msg: result.error || '搜索失败',
      code: 'SEARCH_FAILED'
    });
  }

  return res.status(200).json({
    ok: true,
    results: result.results,
    totalRecords: result.totalRecords,
    hasNextPage: result.hasNextPage,
    hasPrevPage: result.hasPrevPage,
    currentPage: result.currentPage,
    currentPageCount: result.currentPageCount
  });
}

// 搜索人员 - 所有页面
async function handleSearchAllPages(body, res, username) {
  const { name, location, zip, cityState, maxPages } = body;
  
  if (!name) {
    return res.status(400).json({ ok: false, msg: '姓名不能为空' });
  }

  const loc = location || zip || cityState || '';

  const result = await searchPersonAllPages(name, loc, {
    maxPages: parseInt(maxPages) || 10
  });

  // 记录搜索统计
  await kv.hincrby(`user:${username}`, 'proxySearchCount', result.pagesSearched || 1);
  await kv.hincrby('stats:global', 'totalProxySearches', result.pagesSearched || 1);

  if (!result.ok) {
    return res.status(500).json({ 
      ok: false, 
      msg: result.error || '搜索失败',
      code: 'SEARCH_FAILED'
    });
  }

  return res.status(200).json({
    ok: true,
    results: result.results,
    totalRecords: result.totalRecords,
    pagesSearched: result.pagesSearched,
    hasMorePages: result.hasMorePages
  });
}

// 获取详情
async function handleDetail(body, res, username) {
  const { url, filters } = body;
  
  if (!url) {
    return res.status(400).json({ ok: false, msg: 'URL 不能为空' });
  }

  // 验证 URL 格式
  if (!url.includes('truepeoplesearch.com')) {
    return res.status(400).json({ ok: false, msg: '无效的 URL' });
  }

  const result = await getDetail(url, { filters });

  // 记录统计
  await kv.hincrby(`user:${username}`, 'proxyDetailCount', 1);
  await kv.hincrby('stats:global', 'totalProxyDetails', 1);

  if (!result.ok) {
    return res.status(500).json({ 
      ok: false, 
      msg: result.error || '获取详情失败',
      code: 'DETAIL_FAILED'
    });
  }

  if (result.filtered) {
    return res.status(200).json({
      ok: true,
      filtered: true,
      reason: result.reason,
      detail: result.detail
    });
  }

  return res.status(200).json({
    ok: true,
    detail: result.detail
  });
}

// 批量获取详情 - v7.11.0 优化版
async function handleBatch(body, res, username) {
  const { urls, filters, concurrency } = body;
  
  if (!urls || !Array.isArray(urls) || urls.length === 0) {
    return res.status(400).json({ ok: false, msg: 'URLs 不能为空' });
  }

  if (urls.length > 20) {
    return res.status(400).json({ ok: false, msg: '单次最多处理 20 个 URL' });
  }

  // 验证所有 URL
  for (const url of urls) {
    if (!url.includes('truepeoplesearch.com')) {
      return res.status(400).json({ ok: false, msg: `无效的 URL: ${url}` });
    }
  }

  const results = await batchGetDetails(urls, { 
    filters, 
    concurrency: Math.min(concurrency || 15, 15)  // v7.16.0: 匹配 Scrape.do Pro Plan 15 并发
  });

  // 记录统计
  await kv.hincrby(`user:${username}`, 'proxyBatchCount', 1);
  await kv.hincrby(`user:${username}`, 'proxyDetailCount', urls.length);
  await kv.hincrby('stats:global', 'totalProxyBatches', 1);
  await kv.hincrby('stats:global', 'totalProxyDetails', urls.length);

  // 统计结果
  const successful = results.filter(r => r.ok).length;
  const withPhones = results.filter(r => r.ok && r.phones && r.phones.length > 0).length;
  const noPhones = results.filter(r => r.ok && (!r.phones || r.phones.length === 0)).length;
  const failed = results.filter(r => !r.ok).length;

  console.log(`[Batch] Complete: ${successful} ok, ${withPhones} with phones, ${noPhones} no phones, ${failed} failed`);

  return res.status(200).json({
    ok: true,
    results: results.map((r, i) => ({
      url: urls[i],
      ok: r.ok,
      phones: r.phones || [],
      propertyValue: r.propertyValue,
      age: r.age,
      name: r.name,
      error: r.error
    })),
    summary: {
      total: urls.length,
      successful,
      withPhones,
      noPhones,
      failed
    }
  });
}

/**
 * 完整搜索流程 - 搜索并提取电话号码
 * 支持三种模式：Name Only, Name + Zip, Name + City/State
 * 
 * POST /api/scrape?action=fullSearch&token=xxx
 * Body: {
 *   names: ["John Smith", "Jane Doe"],
 *   locations: ["90210", "New York, NY"],  // Name + Zip 或 Name + City 模式需要
 *   mode: "nameOnly" | "nameZip" | "nameCityState",
 *   filters: {
 *     minPropertyValue: 200000,
 *     excludeTMobile: true,
 *     excludeLandline: true
 *   },
 *   maxResultsPerName: 50
 * }
 */
async function handleFullSearch(body, res, username) {
  const { 
    names,
    locations,
    mode = 'nameOnly',
    filters = {},
    maxResultsPerName = 50
  } = body;
  
  // 验证参数
  if (!names || !Array.isArray(names) || names.length === 0) {
    return res.status(400).json({ ok: false, msg: '名字列表不能为空' });
  }

  // 验证模式
  if (!['nameOnly', 'nameZip', 'nameCityState'].includes(mode)) {
    return res.status(400).json({ ok: false, msg: '无效的搜索模式' });
  }

  // 组合模式需要 locations
  if ((mode === 'nameZip' || mode === 'nameCityState') && 
      (!locations || !Array.isArray(locations) || locations.length === 0)) {
    return res.status(400).json({ ok: false, msg: `${mode} 模式需要位置列表` });
  }

  console.log(`Full search: mode=${mode}, names=${names.length}, locations=${locations?.length || 0}`);
  console.log(`Filters:`, filters);

  const result = await proxyFullSearch({
    names,
    locations: locations || [],
    mode,
    filters,
    maxResultsPerName: Math.min(maxResultsPerName, 100) // 最多 100 个结果
  });

  // 记录统计
  await kv.hincrby(`user:${username}`, 'proxyFullSearchCount', 1);
  await kv.hincrby('stats:global', 'totalProxyFullSearches', 1);
  
  if (result.stats) {
    await kv.hincrby(`user:${username}`, 'proxySearchCount', result.stats.completedSearches || 0);
    await kv.hincrby('stats:global', 'totalProxySearches', result.stats.completedSearches || 0);
  }

  if (!result.ok) {
    return res.status(500).json({ 
      ok: false, 
      msg: result.error || '搜索失败',
      code: 'SEARCH_FAILED'
    });
  }

  return res.status(200).json({
    ok: true,
    phones: result.phones,
    stats: result.stats
  });
}
