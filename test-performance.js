/**
 * TPS Helper 性能测试脚本
 * 测试每个环节的耗时，找出瓶颈
 */

const {
  fetchViaProxy,
  parseSearchResults,
  parsePhoneNumbers,
  parseDetailPage,
  searchPersonPage,
  searchPersonAllPages,
  getDetail,
  batchGetDetails,
  CONFIG
} = require('./api/utils/scrapedo.js');

// 测试配置
const TEST_NAMES = [
  'John Smith',
  'Michael Johnson',
  'David Williams'
];

const TEST_LOCATION = '90210';

// 计时工具
function timer(label) {
  const start = Date.now();
  return {
    end: () => {
      const elapsed = Date.now() - start;
      console.log(`⏱️  ${label}: ${elapsed}ms`);
      return elapsed;
    }
  };
}

// 测试 1: 单个搜索页面请求
async function testSingleSearch() {
  console.log('\n========== 测试 1: 单个搜索页面请求 ==========');
  
  const t = timer('搜索 "John Smith" 第 1 页');
  const result = await searchPersonPage('John Smith', '', 1);
  const elapsed = t.end();
  
  if (result.ok) {
    console.log(`   找到 ${result.results.length} 个结果`);
    console.log(`   有下一页: ${result.hasNextPage}`);
    console.log(`   总记录数: ${result.totalRecords}`);
  } else {
    console.log(`   ❌ 失败: ${result.error}`);
  }
  
  return { elapsed, result };
}

// 测试 2: 单个详情页请求
async function testSingleDetail(url) {
  console.log('\n========== 测试 2: 单个详情页请求 ==========');
  
  const t = timer('获取详情页');
  const result = await getDetail(url);
  const elapsed = t.end();
  
  if (result.ok) {
    console.log(`   姓名: ${result.name}`);
    console.log(`   年龄: ${result.age}`);
    console.log(`   房产价值: $${result.propertyValue || 'N/A'}`);
    console.log(`   有效号码数: ${result.phones?.length || 0}`);
    console.log(`   全部号码数: ${result.allPhones?.length || 0}`);
  } else {
    console.log(`   ❌ 失败: ${result.error}`);
  }
  
  return { elapsed, result };
}

// 测试 3: 批量详情页请求（不同并发数）
async function testBatchDetails(urls, concurrency) {
  console.log(`\n========== 测试 3: 批量详情页 (并发=${concurrency}) ==========`);
  
  const t = timer(`批量获取 ${urls.length} 个详情页`);
  const results = await batchGetDetails(urls, { concurrency });
  const elapsed = t.end();
  
  const successful = results.filter(r => r.ok).length;
  const withPhones = results.filter(r => r.ok && r.phones?.length > 0).length;
  
  console.log(`   成功: ${successful}/${urls.length}`);
  console.log(`   有号码: ${withPhones}`);
  console.log(`   平均每个: ${Math.round(elapsed / urls.length)}ms`);
  
  return { elapsed, results, avgPerUrl: elapsed / urls.length };
}

// 测试 4: 完整搜索流程
async function testFullSearch() {
  console.log('\n========== 测试 4: 完整搜索流程 ==========');
  
  const totalTimer = timer('完整搜索流程');
  
  // Step 1: 搜索
  const searchTimer = timer('  1. 搜索页面');
  const searchResult = await searchPersonPage('John Smith', '', 1);
  searchTimer.end();
  
  if (!searchResult.ok) {
    console.log('   ❌ 搜索失败');
    return;
  }
  
  console.log(`   找到 ${searchResult.results.length} 个结果`);
  
  // Step 2: 过滤去世人员
  const filterTimer = timer('  2. 过滤去世人员');
  const aliveResults = searchResult.results.filter(r => !r.isDeceased);
  filterTimer.end();
  console.log(`   存活: ${aliveResults.length}`);
  
  // Step 3: 批量获取详情（取前 10 个测试）
  const testUrls = aliveResults.slice(0, 10).map(r => r.link);
  
  if (testUrls.length > 0) {
    const batchTimer = timer('  3. 批量获取详情');
    const detailResults = await batchGetDetails(testUrls, { concurrency: 10 });
    batchTimer.end();
    
    // Step 4: 统计号码
    let totalPhones = 0;
    for (const r of detailResults) {
      if (r.ok && r.phones) {
        totalPhones += r.phones.length;
      }
    }
    console.log(`   提取号码: ${totalPhones}`);
  }
  
  const totalElapsed = totalTimer.end();
  return totalElapsed;
}

// 测试 5: 不同并发数对比
async function testConcurrencyComparison(urls) {
  console.log('\n========== 测试 5: 并发数对比 ==========');
  
  const concurrencies = [1, 3, 5, 10, 15, 20];
  const results = [];
  
  for (const c of concurrencies) {
    // 等待一下避免被限速
    await new Promise(r => setTimeout(r, 2000));
    
    const t = timer(`并发=${c}`);
    const batchResults = await batchGetDetails(urls.slice(0, 10), { concurrency: c });
    const elapsed = t.end();
    
    const successful = batchResults.filter(r => r.ok).length;
    results.push({ concurrency: c, elapsed, successful, avgPerUrl: elapsed / 10 });
  }
  
  console.log('\n📊 并发数对比结果:');
  console.log('| 并发数 | 总耗时 | 平均每个 | 成功率 |');
  console.log('|--------|--------|----------|--------|');
  for (const r of results) {
    console.log(`| ${r.concurrency.toString().padStart(6)} | ${r.elapsed.toString().padStart(6)}ms | ${r.avgPerUrl.toFixed(0).padStart(8)}ms | ${((r.successful / 10) * 100).toFixed(0).padStart(5)}% |`);
  }
  
  return results;
}

// 测试 6: HTML 解析性能
async function testParsePerformance() {
  console.log('\n========== 测试 6: HTML 解析性能 ==========');
  
  // 获取一个真实页面
  const searchUrl = 'https://www.truepeoplesearch.com/results?name=John+Smith';
  const fetchResult = await fetchViaProxy(searchUrl);
  
  if (!fetchResult.ok) {
    console.log('   ❌ 获取页面失败');
    return;
  }
  
  const html = fetchResult.html;
  console.log(`   HTML 大小: ${(html.length / 1024).toFixed(1)} KB`);
  
  // 测试解析速度（多次取平均）
  const iterations = 100;
  
  const t = timer(`解析搜索结果 x${iterations}`);
  for (let i = 0; i < iterations; i++) {
    parseSearchResults(html);
  }
  const elapsed = t.end();
  
  console.log(`   平均每次: ${(elapsed / iterations).toFixed(2)}ms`);
  
  return elapsed / iterations;
}

// 测试 7: 延迟敏感性测试
async function testDelayImpact() {
  console.log('\n========== 测试 7: 延迟影响测试 ==========');
  
  // 获取一些 URL
  const searchResult = await searchPersonPage('John Smith', '', 1);
  if (!searchResult.ok || searchResult.results.length < 5) {
    console.log('   ❌ 无法获取测试 URL');
    return;
  }
  
  const testUrls = searchResult.results.slice(0, 5).map(r => r.link);
  
  // 测试不同延迟
  const delays = [0, 50, 100, 200, 500];
  const results = [];
  
  for (const delay of delays) {
    // 临时修改配置
    const originalDelay = CONFIG.DELAY_BETWEEN_REQUESTS;
    CONFIG.DELAY_BETWEEN_REQUESTS = delay;
    
    await new Promise(r => setTimeout(r, 1000)); // 等待避免限速
    
    const t = timer(`延迟=${delay}ms`);
    const batchResults = await batchGetDetails(testUrls, { concurrency: 5 });
    const elapsed = t.end();
    
    const successful = batchResults.filter(r => r.ok).length;
    results.push({ delay, elapsed, successful });
    
    CONFIG.DELAY_BETWEEN_REQUESTS = originalDelay;
  }
  
  console.log('\n📊 延迟影响结果:');
  console.log('| 延迟 | 总耗时 | 成功率 |');
  console.log('|------|--------|--------|');
  for (const r of results) {
    console.log(`| ${r.delay.toString().padStart(4)}ms | ${r.elapsed.toString().padStart(6)}ms | ${((r.successful / 5) * 100).toFixed(0).padStart(5)}% |`);
  }
  
  return results;
}

// 主测试函数
async function runAllTests() {
  console.log('🚀 TPS Helper 性能测试开始');
  console.log('================================\n');
  
  try {
    // 测试 1: 单个搜索
    const search1 = await testSingleSearch();
    
    if (!search1.result.ok || search1.result.results.length === 0) {
      console.log('\n❌ 搜索失败，无法继续测试');
      return;
    }
    
    // 获取一些详情页 URL
    const detailUrls = search1.result.results
      .filter(r => !r.isDeceased)
      .slice(0, 20)
      .map(r => r.link);
    
    console.log(`\n📋 获取到 ${detailUrls.length} 个详情页 URL 用于测试`);
    
    // 测试 2: 单个详情页
    if (detailUrls.length > 0) {
      await testSingleDetail(detailUrls[0]);
    }
    
    // 测试 3: 批量详情页
    if (detailUrls.length >= 5) {
      await testBatchDetails(detailUrls.slice(0, 5), 5);
    }
    
    // 测试 4: 完整流程
    await testFullSearch();
    
    // 测试 5: 并发数对比
    if (detailUrls.length >= 10) {
      await testConcurrencyComparison(detailUrls);
    }
    
    // 测试 6: 解析性能
    await testParsePerformance();
    
    // 测试 7: 延迟影响
    await testDelayImpact();
    
    console.log('\n================================');
    console.log('✅ 性能测试完成');
    
  } catch (error) {
    console.error('\n❌ 测试出错:', error);
  }
}

// 运行测试
runAllTests();
