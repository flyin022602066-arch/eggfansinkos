#!/usr/bin/env node
/**
 * InkOS 全量审计 + 修订管线
 * 严格按照原版 37 维度审计 + 修订循环（最多3轮）
 */
import { execSync } from "child_process";
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from "fs";
import { join } from "path";

const BOOK_ID = "全球降温100度-审计重写版";
const PROJECT_ROOT = join(process.env.HOME, "inkos-hub/writing-hub");
const BOOK_DIR = join(PROJECT_ROOT, "books", BOOK_ID);
const CHAPTERS_DIR = join(BOOK_DIR, "chapters");
const REPORT_DIR = join(BOOK_DIR, "audit-reports-full");
const LOG_FILE = join(REPORT_DIR, "progress.log");
const TOTAL_CHAPTERS = 30;
const MAX_REVISE_ITERATIONS = 3;

mkdirSync(REPORT_DIR, { recursive: true });

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  appendFileSync(LOG_FILE, line + "\n");
}

function extractJson(raw) {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try { return JSON.parse(raw.slice(start, end + 1)); } catch { return null; }
}

function auditChapter(ch) {
  log(`🔍 审计第 ${ch} 章...`);
  try {
    const result = execSync(
      `inkos audit "${BOOK_ID}" ${ch} --json 2>&1`,
      { encoding: "utf8", timeout: 600_000, maxBuffer: 100 * 1024 * 1024, cwd: PROJECT_ROOT }
    );
    return extractJson(result);
  } catch (err) {
    const out = err.stdout || err.stderr || err.message;
    log(`  ❌ 审计异常: ${out.slice(0, 200)}`);
    return extractJson(out);
  }
}

function reviseChapter(ch, mode = "auto") {
  log(`  🔧 修订第 ${ch} 章（模式: ${mode}）...`);
  try {
    const result = execSync(
      `inkos revise "${BOOK_ID}" ${ch} --mode ${mode} --json 2>&1`,
      { encoding: "utf8", timeout: 600_000, maxBuffer: 100 * 1024 * 1024, cwd: PROJECT_ROOT }
    );
    return extractJson(result);
  } catch (err) {
    const out = err.stdout || err.stderr || err.message;
    log(`  ❌ 修订异常: ${out.slice(0, 200)}`);
    return extractJson(out);
  }
}

function discoverChapters() {
  const files = execSync(`ls "${CHAPTERS_DIR}"/*.md 2>/dev/null`, { encoding: "utf8" })
    .trim().split("\n").filter(Boolean)
    .map(f => f.split("/").pop());
  return files.map(f => { const m = f.match(/^0*(\d+)_/); return m ? parseInt(m[1]) : null; })
    .filter(n => n !== null).sort((a, b) => a - b);
}

async function main() {
  const chapters = discoverChapters();
  log(`📚 发现 ${chapters.length} 章: ${chapters.join(", ")}`);
  log("=" .repeat(60));

  const allResults = {};

  // Phase 1: 全量审计
  log("📋 Phase 1: 全量 37 维度审计");
  for (const ch of chapters) {
    const audit = auditChapter(ch);
    if (audit) {
      allResults[ch] = { initial: audit };
      const issues = audit.issues || [];
      const criticals = issues.filter(i => i.severity === "critical").length;
      const warnings = issues.filter(i => i.severity === "warning").length;
      const infos = issues.filter(i => i.severity === "info").length;
      log(`  第${ch}章: passed=${audit.passed} critical=${criticals} warning=${warnings} info=${infos}`);
    } else {
      allResults[ch] = { initial: { passed: false, issues: [], error: "审计失败" } };
      log(`  第${ch}章: ❌ 审计无结果`);
    }
  }

  // Phase 2: 修订未通过的章节
  const failedChapters = Object.entries(allResults)
    .filter(([_, r]) => !r.initial.passed)
    .map(([ch]) => parseInt(ch));

  if (failedChapters.length > 0) {
    log(`\n📋 Phase 2: 修订 ${failedChapters.length} 章: ${failedChapters.join(", ")}`);

    for (const ch of failedChapters) {
      let currentAudit = allResults[ch].initial;
      for (let iter = 1; iter <= MAX_REVISE_ITERATIONS; iter++) {
        if (currentAudit.passed) break;
        log(`\n  📖 第${ch}章 第${iter}轮修订 (当前passed=${currentAudit.passed}, issues=${currentAudit.issues?.length || 0})`);

        const revised = reviseChapter(ch, "auto");
        if (!revised) { log(`  ⚠️ 修订无结果`); break; }

        const newAudit = auditChapter(ch);
        if (newAudit) {
          const issues = newAudit.issues || [];
          const criticals = issues.filter(i => i.severity === "critical").length;
          const warnings = issues.filter(i => i.severity === "warning").length;
          log(`  📊 修订后: passed=${newAudit.passed} critical=${criticals} warning=${warnings} total=${issues.length}`);
          currentAudit = newAudit;
        }
      }
      allResults[ch].revisions = currentAudit;
    }
  } else {
    log("\n🎉 所有章节首次审计即通过！");
  }

  // Phase 3: 最终汇总
  log("\n" + "=".repeat(60));
  log("📋 Phase 3: 最终汇总");
  let passedCount = 0, failedCount = 0;
  const summary = [];

  for (const ch of chapters) {
    const final = allResults[ch].revisions || allResults[ch].initial;
    const passed = final.passed;
    const issues = final.issues || [];
    const criticals = issues.filter(i => i.severity === "critical").length;
    const warnings = issues.filter(i => i.severity === "warning").length;

    if (passed) passedCount++; else failedCount++;
    summary.push({ chapter: ch, passed, critical: criticals, warning: warnings, totalIssues: issues.length });
    log(`  第${ch}章: ${passed ? "✅ PASSED" : "❌ FAILED"} critical=${criticals} warning=${warnings}`);
  }

  const report = {
    bookId: BOOK_ID, date: new Date().toISOString(),
    totalChapters: chapters.length, passed: passedCount, failed: failedCount,
    summary, allResults
  };
  const reportPath = join(REPORT_DIR, "full-book-audit-final.json");
  writeFileSync(reportPath, JSON.stringify(report, null, 2));

  log(`\n📊 最终: ${passedCount} 通过 / ${failedCount} 失败`);
  log(`📁 报告: ${reportPath}`);

  if (failedCount > 0) {
    const failed = summary.filter(s => !s.passed);
    log(`⚠️ 未通过: ${failed.map(s => `第${s.chapter}章(critical=${s.critical} warning=${s.warning})`).join(", ")}`);
  } else {
    log("🎉🎉🎉 全书全部通过 InkOS 原版审计！");
  }
}

main().catch(err => { log("Fatal: " + err); process.exit(1); });
