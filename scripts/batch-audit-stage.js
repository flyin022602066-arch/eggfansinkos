#!/usr/bin/env node
/**
 * 批量阶段审计脚本
 * 用法：node batch-audit-stage.js <book-dir> <stage-start> <stage-end>
 * 示例：node batch-audit-stage.js "全球降温100度-审计重写版" 1 5
 * 
 * 功能：
 * 1. 读取阶段内所有章节（如1-5章）
 * 2. 进行跨章审计（主角名、人设、场景边界、连续性）
 * 3. 如果有 critical 违规，输出报告
 * 4. 返回审计结果
 */

import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const booksDir = join(__dirname, '..', 'books');

function parseArgs() {
  const args = process.argv.slice(2);
  if (args.length < 3) {
    console.error('用法：node batch-audit-stage.js <book-dir> <stage-start> <stage-end>');
    console.error('示例：node batch-audit-stage.js "全球降温100度-审计重写版" 1 5');
    process.exit(1);
  }
  return {
    bookDir: args[0],
    stageStart: parseInt(args[1]),
    stageEnd: parseInt(args[2]),
  };
}

function readChapter(chaptersDir, chapterNum) {
  const files = readdirSync(chaptersDir);
  const pattern = new RegExp(`^${String(chapterNum).padStart(4, '0')}_.*\\.md$`);
  const match = files.find(f => pattern.test(f));
  if (!match) return null;
  return {
    number: chapterNum,
    file: match,
    content: readFileSync(join(chaptersDir, match), 'utf-8'),
  };
}

function validateProtagonistName(content, expectedName, chapterNum) {
  const issues = [];
  // 检查是否出现主角名
  const namePattern = new RegExp(expectedName, 'g');
  const matches = content.match(namePattern);
  if (!matches || matches.length === 0) {
    issues.push({
      severity: 'critical',
      rule: '主角名缺失',
      chapter: chapterNum,
      description: `第${chapterNum}章中未出现主角名"${expectedName}"`,
      suggestion: `确保主角名"${expectedName}"在章节中正确出现`,
    });
  }
  // 检查常见混淆名
  const confusedNames = ['林寒', '林凡', '陈凡', '李默', '张默'];
  for (const name of confusedNames) {
    if (content.includes(name)) {
      issues.push({
        severity: 'critical',
        rule: '混淆名',
        chapter: chapterNum,
        description: `第${chapterNum}章出现混淆名"${name}"，应为"${expectedName}"`,
        suggestion: `将"${name}"全部替换为"${expectedName}"`,
      });
    }
  }
  return issues;
}

function validatePersonalityLock(content, personalityLock, chapterNum) {
  const issues = [];
  const lowerContent = content.toLowerCase();
  
  // 检查"拒绝圣母"是否被违反
  if (personalityLock.includes('拒绝圣母')) {
    const saintPatterns = [
      '无偿施舍', '无条件帮助', '免费给予', '白给',
      '毫不犹豫地把.*给', '把所有.*都给了',
      '牺牲自己.*成全', '宁可.*也要.*别人',
    ];
    for (const pattern of saintPatterns) {
      const regex = new RegExp(pattern, 'g');
      if (regex.test(content)) {
        issues.push({
          severity: 'critical',
          rule: '人设违反-拒绝圣母',
          chapter: chapterNum,
          description: `第${chapterNum}章出现圣母行为模式（匹配：${pattern}）`,
          suggestion: '主角应坚持等价交换原则，不接受或进行无偿施舍',
        });
      }
    }
  }
  
  // 检查"热量精算师"是否完全没有热量/资源计算
  if (personalityLock.includes('热量精算师')) {
    const heatPatterns = ['热量', '大卡', '温度', '能耗', '耗能', '代谢', '热容'];
    const hasHeatContent = heatPatterns.some(p => content.includes(p));
    if (!hasHeatContent) {
      issues.push({
        severity: 'warning',
        rule: '热量精算缺失',
        chapter: chapterNum,
        description: `第${chapterNum}章缺少热量/资源计算描写`,
        suggestion: '作为热量精算师，主角应在决策中包含热量/资源的量化计算',
      });
    }
  }
  
  return issues;
}

function validateCrossChapterConsistency(chapters) {
  const issues = [];
  
  if (chapters.length < 2) return issues;
  
  // 检查主角名在各章的一致性
  const protagonistNames = {};
  for (const ch of chapters) {
    const namePattern = /陈默|林寒|林凡|陈凡|李默|张默/g;
    const names = ch.content.match(namePattern) || [];
    const uniqueNames = [...new Set(names)];
    protagonistNames[ch.number] = uniqueNames;
  }
  
  // 检查是否有章节使用了错误的主角名
  const wrongNames = ['林寒', '林凡', '陈凡', '李默', '张默'];
  for (const [num, names] of Object.entries(protagonistNames)) {
    const wrongFound = names.filter(n => wrongNames.includes(n));
    if (wrongFound.length > 0) {
      issues.push({
        severity: 'critical',
        rule: '跨章主角名不一致',
        chapter: parseInt(num),
        description: `第${num}章使用了错误的主角名：${wrongFound.join(', ')}，应为"陈默"`,
        suggestion: '统一使用"陈默"作为主角名',
      });
    }
  }
  
  return issues;
}

function auditStage(bookDir, stageStart, stageEnd) {
  const bookPath = join(booksDir, bookDir);
  const chaptersDir = join(bookPath, 'chapters');
  
  console.log(`\n🔍 批量审计：第${stageStart}-${stageEnd}章（共${stageEnd - stageStart + 1}章）`);
  console.log(`📂 书籍目录：${bookPath}`);
  
  // 读取所有章节
  const chapters = [];
  for (let i = stageStart; i <= stageEnd; i++) {
    const ch = readChapter(chaptersDir, i);
    if (ch) {
      chapters.push(ch);
      console.log(`  ✓ 第${i}章: ${ch.file} (${ch.content.length} 字符)`);
    } else {
      console.log(`  ✗ 第${i}章: 未找到`);
    }
  }
  
  if (chapters.length === 0) {
    console.error('❌ 没有找到任何章节');
    process.exit(1);
  }
  
  // 执行审计
  const allIssues = [];
  
  // 1. 逐章硬性规则检查
  for (const ch of chapters) {
    // 主角名检查
    const nameIssues = validateProtagonistName(ch.content, '陈默', ch.number);
    allIssues.push(...nameIssues);
    
    // 人设检查
    const personalityIssues = validatePersonalityLock(ch.content, ['务实', '规则至上', '底线清醒', '热量精算师', '拒绝圣母'], ch.number);
    allIssues.push(...personalityIssues);
  }
  
  // 2. 跨章一致性检查
  const crossIssues = validateCrossChapterConsistency(chapters);
  allIssues.push(...crossIssues);
  
  // 汇总结果
  const criticalIssues = allIssues.filter(i => i.severity === 'critical');
  const warningIssues = allIssues.filter(i => i.severity === 'warning');
  
  console.log(`\n📊 审计结果：`);
  console.log(`  🔴 Critical: ${criticalIssues.length}`);
  console.log(`  🟡 Warning: ${warningIssues.length}`);
  
  if (criticalIssues.length > 0) {
    console.log(`\n❌ 审计不通过！存在 ${criticalIssues.length} 个严重问题：\n`);
    for (const issue of criticalIssues) {
      console.log(`  [${issue.rule}] 第${issue.chapter}章: ${issue.description}`);
      console.log(`    建议：${issue.suggestion}\n`);
    }
    
    // 保存审计报告
    const reportDir = join(bookPath, 'audit-reports');
    mkdirSync(reportDir, { recursive: true });
    const reportFile = join(reportDir, `stage-${stageStart}-${stageEnd}-FAILED.json`);
    writeFileSync(reportFile, JSON.stringify({
      stage: `${stageStart}-${stageEnd}`,
      timestamp: new Date().toISOString(),
      passed: false,
      criticalCount: criticalIssues.length,
      warningCount: warningIssues.length,
      issues: allIssues,
    }, null, 2));
    console.log(`📝 审计报告已保存：${reportFile}`);
    
    return { passed: false, issues: allIssues };
  } else {
    console.log(`\n✅ 审计通过！\n`);
    if (warningIssues.length > 0) {
      console.log(`⚠️ 有 ${warningIssues.length} 个警告（不影响通过）：\n`);
      for (const issue of warningIssues) {
        console.log(`  [${issue.rule}] 第${issue.chapter}章: ${issue.description}`);
      }
    }
    
    // 保存审计报告
    const reportDir = join(bookPath, 'audit-reports');
    mkdirSync(reportDir, { recursive: true });
    const reportFile = join(reportDir, `stage-${stageStart}-${stageEnd}-PASSED.json`);
    writeFileSync(reportFile, JSON.stringify({
      stage: `${stageStart}-${stageEnd}`,
      timestamp: new Date().toISOString(),
      passed: true,
      criticalCount: 0,
      warningCount: warningIssues.length,
      issues: allIssues,
    }, null, 2));
    console.log(`📝 审计报告已保存：${reportFile}`);
    
    return { passed: true, issues: allIssues };
  }
}

// 执行
const { bookDir, stageStart, stageEnd } = parseArgs();
const result = auditStage(bookDir, stageStart, stageEnd);

// 返回结果给调用者
process.exit(result.passed ? 0 : 1);
