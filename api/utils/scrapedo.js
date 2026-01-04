/**
 * Scrape.do API 集成模块
 * v7.16.4 - 极速流水线版（移除 Super Proxy）
 * 
 * 基于实际测试数据优化：
 * - 并发数: 10（测试显示最优，平均 356ms/个）
 * - 流水线处理：搜索和获取详情并行
 * - 预取下一页：处理当前页时预取下一页
 * - 零延迟：移除所有人为延迟
 */

const cheerio = require('cheerio');

const SCRAPEDO_API_TOKEN = process.env.SCRAPEDO_API_TOKEN || '';
const SCRAPEDO_BASE_URL = 'http://api.scrape.do';

// 极速配置 - v7.16.0 匹配 Scrape.do Pro Plan
const CONFIG = {
  CONCURRENCY: 15,              // 匹配 Pro Plan 15 并发
  TIMEOUT: 15000,               // 请求超时
  MAX_RETRIES: 1,               // 最大重试
  BATCH_SIZE: 15                // 每批处理数量
};

// 睡眠函数
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 通过 Scrape.do 代理获取页面内容 - 极速版
 */
async function fetchViaProxy(targetUrl, options = {}) {
  if (!SCRAPEDO_API_TOKEN) {
    return { ok: false, error: 'Scrape.do API Token 未配置' };
  }

  const retries = options.retries || 0;
  const timeout = options.timeout || CONFIG.TIMEOUT;
  
  try {
    const encodedUrl = encodeURIComponent(targetUrl);
    // v7.16.4: 移除 super=true 参数（Pro Plan 不包含 Super Proxy）
    const proxyUrl = `${SCRAPEDO_BASE_URL}/?url=${encodedUrl}&token=${SCRAPEDO_API_TOKEN}&geoCode=us`;
    
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    const response = await fetch(proxyUrl, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'en-US,en;q=0.5'
      },
      signal: controller.signal
    });
    
    clearTimeout(timeoutId);

    if (!response.ok) {
      if (retries < CONFIG.MAX_RETRIES) {
        return fetchViaProxy(targetUrl, { ...options, retries: retries + 1 });
      }
      return { ok: false, error: `HTTP ${response.status}` };
    }

    const html = await response.text();
    
    if (!html || html.length < 100) {
      return { ok: false, error: '返回内容为空' };
    }
    
    if (html.includes('rate limited') || html.includes('Too Many Requests')) {
      if (retries < CONFIG.MAX_RETRIES) {
        await sleep(500);
        return fetchViaProxy(targetUrl, { ...options, retries: retries + 1 });
      }
      return { ok: false, error: '请求被限速' };
    }
    
    return { ok: true, html };
  } catch (error) {
    if (error.name === 'AbortError') {
      if (retries < CONFIG.MAX_RETRIES) {
        return fetchViaProxy(targetUrl, { ...options, retries: retries + 1 });
      }
      return { ok: false, error: '请求超时' };
    }
    
    if (retries < CONFIG.MAX_RETRIES) {
      return fetchViaProxy(targetUrl, { ...options, retries: retries + 1 });
    }
    
    return { ok: false, error: error.message };
  }
}

/**
 * 使用 Cheerio 解析搜索结果页面
 */
function parseSearchResults(html) {
  const results = [];
  const seen = new Set();
  
  try {
    const $ = cheerio.load(html);
    
    // 解析总记录数
    const bodyText = $('body').text();
    const recordsMatch = bodyText.match(/(\d+)\s*records?\s*found/i);
    const totalRecords = recordsMatch ? parseInt(recordsMatch[1]) : 0;
    
    // 检查翻页按钮
    const hasNextPage = $('#btnNextPage').length > 0 || $('a:contains("Next")').length > 0;
    const hasPrevPage = $('#btnPrevPage').length > 0 || $('a:contains("Prev")').length > 0;
    
    // 解析每个人员卡片
    $('[data-detail-link]').each((i, el) => {
      const $el = $(el);
      const detailLink = $el.attr('data-detail-link');
      
      if (!detailLink || seen.has(detailLink)) return;
      seen.add(detailLink);
      
      // 提取姓名
      let name = $el.find('.h4').first().text().trim() ||
                 $el.find('[class*="content-header"]').first().text().trim() ||
                 $el.find('a[href*="/find/person/"]').first().text().trim();
      
      // 提取年龄
      const cardText = $el.text();
      const ageMatch = cardText.match(/Age\s*(\d+)/i);
      const age = ageMatch ? parseInt(ageMatch[1]) : null;
      
      // 检查是否去世
      const isDeceased = cardText.toLowerCase().includes('deceased');
      
      // 提取位置
      let location = $el.find('[class*="content-value"]').first().text().trim();
      
      results.push({
        name: name || '',
        age,
        location: location || '',
        link: `https://www.truepeoplesearch.com${detailLink}`,
        isDeceased
      });
    });
    
    return { results, totalRecords, hasNextPage, hasPrevPage, currentPageCount: results.length };
  } catch (e) {
    return { results: [], totalRecords: 0, hasNextPage: false, hasPrevPage: false, currentPageCount: 0 };
  }
}

/**
 * 使用 Cheerio 解析电话号码
 */
function parsePhoneNumbers(html) {
  const phones = [];
  const seen = new Set();
  
  try {
    const $ = cheerio.load(html);
    
    $('a[href^="/find/phone/"]').each((i, el) => {
      const $el = $(el);
      const href = $el.attr('href');
      
      const phoneMatch = href.match(/\/find\/phone\/(\d+)/);
      if (!phoneMatch) return;
      
      const phoneClean = phoneMatch[1];
      if (seen.has(phoneClean)) return;
      seen.add(phoneClean);
      
      const phoneText = $el.text().trim();
      const phoneFormatMatch = phoneText.match(/\((\d{3})\)\s*(\d{3})-(\d{4})/);
      if (!phoneFormatMatch) return;
      
      const areaCode = phoneFormatMatch[1];
      const prefix = phoneFormatMatch[2];
      const lineNum = phoneFormatMatch[3];
      
      const phone = `(${areaCode}) ${prefix}-${lineNum}`;
      const phoneFormatted = `+1${areaCode}${prefix}${lineNum}`;
      
      // 获取上下文
      const $section = $el.closest('div[class*="card"], div[class*="content"], section');
      const sectionText = $section.length ? $section.text() : $el.parent().text();
      
      // 电话类型
      let phoneType = '';
      if (sectionText.toLowerCase().includes('wireless')) phoneType = 'Wireless';
      else if (sectionText.toLowerCase().includes('landline')) phoneType = 'Landline';
      
      // Last reported 日期
      const lastReportedMatch = sectionText.match(/Last reported\s+(\w+\s+\d{4})/i);
      const lastReported = lastReportedMatch ? lastReportedMatch[1] : '';
      
      // 运营商
      let carrier = '';
      const carrierPatterns = [
        /T-Mobile/i, /AT&T/i, /Verizon/i, /Sprint/i, /Metro/i,
        /Cricket/i, /Boost/i, /US Cellular/i, /Tracfone/i
      ];
      for (const pattern of carrierPatterns) {
        if (pattern.test(sectionText)) {
          carrier = sectionText.match(pattern)[0];
          break;
        }
      }
      
      // 判断是否 T-Mobile
      const isTMobile = /T-Mobile|Metro|Sprint/i.test(carrier);
      const isLandline = phoneType === 'Landline';
      
      phones.push({
        phone,
        phoneClean,
        phoneFormatted,
        phoneType,
        carrier,
        lastReported,
        isTMobile,
        isLandline
      });
    });
    
    return phones;
  } catch (e) {
    return [];
  }
}

/**
 * 解析详情页 - 提取所有信息
 */
function parseDetailPage(html) {
  const detail = {
    name: '',
    age: null,
    phones: [],
    phoneDetails: [],
    propertyValue: null,
    validPhones: []
  };
  
  try {
    const $ = cheerio.load(html);
    
    // 提取姓名
    detail.name = $('h1').first().text().trim() ||
                  $('[class*="person-name"]').first().text().trim();
    
    // 提取年龄
    const bodyText = $('body').text();
    const ageMatch = bodyText.match(/Age\s*(\d+)/i);
    detail.age = ageMatch ? parseInt(ageMatch[1]) : null;
    
    // 提取电话
    detail.phoneDetails = parsePhoneNumbers(html);
    detail.phones = detail.phoneDetails.map(p => p.phoneClean);
    
    // 提取房产价值
    const propertyMatch = bodyText.match(/Property Value[:\s]*\$?([\d,]+)/i);
    if (propertyMatch) {
      detail.propertyValue = parseInt(propertyMatch[1].replace(/,/g, ''));
    }
    
    // 过滤 2025/2026 有效电话
    detail.validPhones = detail.phoneDetails.filter(p => {
      if (!p.lastReported) return false;
      return p.lastReported.includes('2025') || p.lastReported.includes('2026');
    });
    
  } catch (e) {
    // 解析错误，返回空结果
  }
  
  return detail;
}

/**
 * 搜索人员 - 单页
 */
async function searchPersonPage(name, location = '', page = 1, options = {}) {
  let searchUrl = `https://www.truepeoplesearch.com/results?name=${encodeURIComponent(name)}`;
  if (location) searchUrl += `&citystatezip=${encodeURIComponent(location)}`;
  if (page > 1) searchUrl += `&page=${page}`;
  
  const result = await fetchViaProxy(searchUrl, options);
  
  if (!result.ok) {
    return { ok: false, error: result.error, results: [], hasNextPage: false };
  }
  
  const parsed = parseSearchResults(result.html);
  
  return {
    ok: true,
    results: parsed.results,
    totalRecords: parsed.totalRecords,
    hasNextPage: parsed.hasNextPage,
    hasPrevPage: parsed.hasPrevPage,
    currentPage: page,
    currentPageCount: parsed.currentPageCount
  };
}

/**
 * 获取详情页
 */
async function getDetail(url, options = {}) {
  const result = await fetchViaProxy(url, options);
  
  if (!result.ok) {
    return { ok: false, error: result.error, phones: [] };
  }
  
  const detail = parseDetailPage(result.html);
  
  return { 
    ok: true, 
    phones: detail.validPhones,
    allPhones: detail.phoneDetails,
    propertyValue: detail.propertyValue,
    age: detail.age,
    name: detail.name,
    noValidPhones: detail.validPhones.length === 0
  };
}

/**
 * 并发获取多个详情页 - 极速版
 */
async function batchGetDetails(urls, options = {}) {
  const concurrency = options.concurrency || CONFIG.CONCURRENCY;
  const results = [];
  
  // 分批并发处理
  for (let i = 0; i < urls.length; i += concurrency) {
    const batch = urls.slice(i, i + concurrency);
    
    // 所有请求同时发起，无延迟
    const batchPromises = batch.map(url => getDetail(url, options));
    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);
    
    // 批次间无延迟
  }
  
  return results;
}

/**
 * 流水线搜索 - 边搜索边获取详情
 * 在获取当前页详情的同时，预取下一页搜索结果
 */
async function pipelineSearch(name, location = '', options = {}) {
  const maxPages = options.maxPages || 10;
  const filters = options.filters || {};
  const allPhones = [];
  const stats = {
    pagesSearched: 0,
    totalPersons: 0,
    deceasedFiltered: 0,
    ageFiltered: 0,
    detailsFetched: 0,
    phonesExtracted: 0
  };
  
  let currentPage = 1;
  let hasNextPage = true;
  let nextPagePromise = null;
  
  // 获取第一页
  let currentPageResult = await searchPersonPage(name, location, currentPage, options);
  
  while (currentPageResult.ok && currentPage <= maxPages) {
    stats.pagesSearched++;
    
    // 如果有下一页，立即开始预取
    if (currentPageResult.hasNextPage && currentPage < maxPages) {
      nextPagePromise = searchPersonPage(name, location, currentPage + 1, options);
    } else {
      nextPagePromise = null;
    }
    
    // 处理当前页结果
    const results = currentPageResult.results;
    stats.totalPersons += results.length;
    
    // 过滤去世人员
    const aliveResults = results.filter(r => !r.isDeceased);
    stats.deceasedFiltered += results.length - aliveResults.length;
    
    // 过滤年龄
    let filteredResults = aliveResults;
    if (filters.minAge || filters.maxAge) {
      filteredResults = aliveResults.filter(r => {
        if (!r.age) return true;
        if (filters.minAge && r.age < filters.minAge) return false;
        if (filters.maxAge && r.age > filters.maxAge) return false;
        return true;
      });
      stats.ageFiltered += aliveResults.length - filteredResults.length;
    }
    
    // 并发获取详情页
    if (filteredResults.length > 0) {
      const urls = filteredResults.map(r => r.link);
      const detailResults = await batchGetDetails(urls, options);
      stats.detailsFetched += detailResults.length;
      
      // 处理详情结果
      for (let i = 0; i < detailResults.length; i++) {
        const detail = detailResults[i];
        const person = filteredResults[i];
        
        if (detail.ok && detail.phones.length > 0) {
          for (const phone of detail.phones) {
            // 应用过滤器
            if (filters.excludeTMobile && phone.isTMobile) continue;
            if (filters.excludeLandline && phone.isLandline) continue;
            if (filters.minPropertyValue && detail.propertyValue < filters.minPropertyValue) continue;
            
            allPhones.push({
              ...phone,
              name: detail.name || person.name,
              age: detail.age || person.age,
              propertyValue: detail.propertyValue,
              sourceUrl: person.link
            });
            stats.phonesExtracted++;
          }
        }
      }
    }
    
    // 等待下一页结果
    if (nextPagePromise) {
      currentPageResult = await nextPagePromise;
      currentPage++;
    } else {
      break;
    }
  }
  
  return {
    ok: true,
    phones: allPhones,
    stats
  };
}

// 导出模块
module.exports = {
  fetchViaProxy,
  parseSearchResults,
  parsePhoneNumbers,
  parseDetailPage,
  searchPersonPage,
  getDetail,
  batchGetDetails,
  pipelineSearch,
  CONFIG
};
