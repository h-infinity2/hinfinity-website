#!/usr/bin/env node
// Staff-only: generate signed Final Pitching availability links dynamically from Notion.
// Never commit generated links or participant contact details into git.
//
// Dry-run using a local roster JSON (no NOTION_API_KEY needed):
//   PARTICIPANT_ONBOARDING_SIGNING_SECRET=... \
//   node scripts/create-final-pitching-invites.mjs --roster /tmp/final-pitching-roster.json --out /tmp/final-pitching-invites.md
//
// Dry-run directly from Notion API (requires real NOTION_API_KEY, not Vercel "[SENSITIVE]"):
//   NOTION_API_KEY=... FINAL_PITCHING_DATABASE_ID=... PARTICIPANT_ONBOARDING_SIGNING_SECRET=... \
//   node scripts/create-final-pitching-invites.mjs
//
// Save WhatsApp-friendly copy list locally (outside git):
//   ... node scripts/create-final-pitching-invites.mjs --out /tmp/final-pitching-invites.md
//
// Send individual emails via Resend (only when explicitly intended):
//   ... RESEND_API_KEY=... node scripts/create-final-pitching-invites.mjs --send-emails

import crypto from "node:crypto";
import fs from "node:fs/promises";

const NOTION_VERSION = "2026-03-11";
const NOTION_BASE = "https://api.notion.com/v1";

function getArgValue(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return null;
  return process.argv[idx + 1] || null;
}

const COMMITTEE_GROUP = "Committee (Testing)";
const sendEmails = process.argv.includes("--send-emails");
const includeCommittee = process.argv.includes("--include-committee");
const rosterPath = getArgValue("--roster");
const outPath = getArgValue("--out");
const expiryDate = getArgValue("--expiry") || "2027-03-31";
const siteBase = (process.env.NEXT_PUBLIC_SITE_URL || "https://hinfinityhk.com").replace(/\/$/, "");
const rawDeadline = process.env.FINAL_PITCHING_DEADLINE?.trim();
const deadlineText =
  rawDeadline && rawDeadline !== "[SENSITIVE]" && Number.isFinite(Date.parse(rawDeadline))
    ? rawDeadline
    : "2027-02-01T23:59:59+08:00";

const notionKey = process.env.NOTION_API_KEY?.trim();
const databaseId = process.env.FINAL_PITCHING_DATABASE_ID?.trim();
const signingSecret = (
  process.env.FINAL_PITCHING_SIGNING_SECRET ||
  process.env.PARTICIPANT_ONBOARDING_SIGNING_SECRET ||
  ""
).trim();

if (!rosterPath) {
  if (!notionKey || notionKey === "[SENSITIVE]") {
    throw new Error(
      'NOTION_API_KEY is missing or still set to Vercel placeholder "[SENSITIVE]". Replace it with the real token or pass --roster <json-path>.'
    );
  }
  if (!databaseId || databaseId === "[SENSITIVE]") {
    throw new Error(
      'FINAL_PITCHING_DATABASE_ID is missing or still set to Vercel placeholder "[SENSITIVE]". Provide the database ID or pass --roster <json-path>.'
    );
  }
}
if (signingSecret.length < 32 || signingSecret === "[SENSITIVE]") {
  throw new Error("FINAL_PITCHING_SIGNING_SECRET (or PARTICIPANT_ONBOARDING_SIGNING_SECRET) must be >= 32 characters.");
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) {
  throw new Error("Invalid --expiry date. Use YYYY-MM-DD.");
}
const expMs = Date.parse(`${expiryDate}T23:59:59+08:00`);
if (!Number.isFinite(expMs) || expMs <= Date.now()) {
  throw new Error("--expiry must be a future date.");
}
const expSec = Math.floor(expMs / 1000);

async function notionJson(path, init = {}) {
  const response = await fetch(`${NOTION_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${notionKey}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) {
    throw new Error(`Notion API error (${response.status}): ${data?.message || text}`);
  }
  return data;
}

function readText(prop) {
  const items = prop?.title || prop?.rich_text || [];
  return items.map((x) => x.plain_text || x.text?.content || "").join("").trim();
}

function signToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", signingSecret).update(encoded).digest("hex");
  return `${encoded}.${mac}`;
}

function formatHKT(iso) {
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

async function resolveDataSourceId() {
  if (process.env.FINAL_PITCHING_DATA_SOURCE_ID?.trim()) {
    return process.env.FINAL_PITCHING_DATA_SOURCE_ID.trim();
  }
  const db = await notionJson(`/databases/${databaseId}`);
  const id = db.data_sources?.[0]?.id;
  if (!id) throw new Error("No data source found under FINAL_PITCHING_DATABASE_ID.");
  return id;
}

async function fetchAllFellows(dataSourceId) {
  const fellows = [];
  let cursor;
  while (true) {
    const res = await notionJson(`/data_sources/${dataSourceId}/query`, {
      method: "POST",
      body: JSON.stringify({
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    for (const page of res.results || []) {
      if (page.archived) continue;
      const p = page.properties || {};
      const fellowId = readText(p["Fellow ID"]);
      const chineseName = readText(p["Chinese Name"]);
      const englishName = readText(p["English Name"]);
      const alias = readText(p["Alias"]);
      const group = p["Group"]?.select?.name || "未分組";
      const email = (p["Email"]?.email || "").trim();
      const phone = (p["Phone"]?.phone_number || "").trim();
      const status = p["Response Status"]?.select?.name || "Pending";
      if (!fellowId || !email || !chineseName || !englishName) {
        console.warn(`Skipping incomplete row ${page.id} (${chineseName || "unknown"})`);
        continue;
      }
      fellows.push({
        pageId: page.id,
        fellowId,
        chineseName,
        englishName,
        alias,
        group,
        email,
        phone,
        status,
      });
    }
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  fellows.sort((a, b) => a.fellowId.localeCompare(b.fellowId));
  return fellows;
}

async function sendInviteEmail(fellow, link, resendKey, sender) {
  const displayDeadline = formatHKT(deadlineText);
  const subject = `H Infinity Cohort 02｜請填寫 Final Pitching 可出席時段（截止：${displayDeadline}）`;
  const greetingName = fellow.alias && fellow.alias !== fellow.chineseName
    ? `${fellow.chineseName}（${fellow.alias}）`
    : fellow.chineseName;
  const text = [
    `${greetingName} 你好：`,
    "",
    "我哋現正統計 H Infinity Cohort 02 Final Pitching 的最佳日期。",
    "請透過以下專屬連結，揀選你 2027 年 3 月四個週末所有可以出席嘅 AM / PM 時段（共 16 節），亦可額外標記「最優先」時段：",
    "",
    link,
    "",
    `修改截止時間：${displayDeadline}（香港時間）`,
    "在截止前你都可以重開同一條連結更新選擇；此連結已綁定你個人資料，請勿轉寄予其他組員。",
    "",
    "如有任何查詢，請聯絡 info@hinfinityhk.com。",
    "",
    "H Infinity 團隊",
    "香港籽鷂文化 Hong Kong Culture Limited",
  ].join("\n");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `final-pitching-invite/${fellow.fellowId}/${expiryDate}`,
    },
    body: JSON.stringify({
      from: sender,
      to: fellow.email,
      cc: "info@hinfinityhk.com",
      reply_to: "info@hinfinityhk.com",
      subject,
      text,
    }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Resend failed for ${fellow.email}: HTTP ${response.status} ${body}`);
  }
}

async function loadRosterFromFile(path) {
  const raw = await fs.readFile(path, "utf8");
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) throw new Error("Roster JSON must be an array.");
  const fellows = parsed.map((row) => {
    const fellowId = String(row.fellowId || "").trim();
    const pageId = String(row.pageId || "").trim();
    const chineseName = String(row.chineseName || "").trim();
    const englishName = String(row.englishName || "").trim();
    const alias = String(row.alias || "").trim();
    const group = String(row.group || "未分組").trim();
    const email = String(row.email || "").trim();
    const phone = String(row.phone || "").trim();
    const status = String(row.status || "Pending").trim();
    if (!fellowId || !pageId || !chineseName || !englishName || !email) {
      throw new Error(`Invalid roster entry: ${JSON.stringify({ fellowId, chineseName, email })}`);
    }
    return { pageId, fellowId, chineseName, englishName, alias, group, email, phone, status };
  });
  fellows.sort((a, b) => a.fellowId.localeCompare(b.fellowId));
  return fellows;
}

function buildWhatsAppMessage(fellow, link, displayDeadline) {
  const greetingName =
    fellow.alias && fellow.alias !== fellow.chineseName
      ? `${fellow.chineseName}（${fellow.alias}）`
      : fellow.chineseName;
  return [
    `Hi ${greetingName}，我哋現正統計 H Infinity Cohort 02 Final Pitching 的最佳日期。`,
    `麻煩你透過以下專屬連結，揀選你 2027 年 3 月四個週末所有可以出席嘅 AM / PM 時段（共 16 節），亦可額外標記「⭐ 最優先」時段：`,
    link,
    `截止修改時間：${displayDeadline}（香港時間），截止前可重開同一條連結更新。此連結已綁定你個人資料，請勿轉寄 🙏`,
  ].join("\n");
}

async function main() {
  const allFellows = rosterPath
    ? await loadRosterFromFile(rosterPath)
    : await fetchAllFellows(await resolveDataSourceId());
  const fellows = includeCommittee
    ? allFellows
    : allFellows.filter((f) => f.group !== COMMITTEE_GROUP);
  const skippedCommittee = allFellows.length - fellows.length;
  console.log(
    `Loaded ${fellows.length} fellows from ${rosterPath ? `roster file (${rosterPath})` : "Notion API"}` +
      (skippedCommittee > 0 ? ` (skipped ${skippedCommittee} ${COMMITTEE_GROUP}; pass --include-committee to include)` : "") +
      ` (mode: ${sendEmails ? "SEND EMAILS" : "DRY-RUN"}).`
  );

  const displayDeadline = formatHKT(deadlineText);
  const lines = [
    "# Final Pitching 專屬邀請連結（內部專用，切勿上傳 Git）",
    "",
    `- 連結有效期至：${expiryDate} 23:59 (HKT)`,
    `- 調查修改截止：${displayDeadline} (HKT)`,
    `- 總人數：${fellows.length}`,
    "",
    "| Fellow ID | 姓名 | 組別 | Email | 電話 | 狀態 | 專屬連結 |",
    "| --- | --- | --- | --- | --- | --- | --- |",
  ];

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const sender = process.env.APPLICATION_CONFIRMATION_FROM || "H Infinity <info@hinfinityhk.com>";
  if (sendEmails && (!resendKey || resendKey === "[SENSITIVE]")) {
    throw new Error("A real RESEND_API_KEY is required when using --send-emails.");
  }

  const byGroup = new Map();

  for (const fellow of fellows) {
    const token = signToken({
      fellowId: fellow.fellowId,
      pageId: fellow.pageId,
      email: fellow.email,
      chineseName: fellow.chineseName,
      englishName: fellow.englishName,
      group: fellow.group,
      exp: expSec,
    });
    const link = `${siteBase}/final-pitching#token=${token}`;
    lines.push(
      `| ${fellow.fellowId} | ${fellow.chineseName} | ${fellow.group} | ${fellow.email} | ${fellow.phone} | ${fellow.status} | ${link} |`
    );

    const groupList = byGroup.get(fellow.group) || [];
    groupList.push({ fellow, link });
    byGroup.set(fellow.group, groupList);

    if (sendEmails) {
      await sendInviteEmail(fellow, link, resendKey, sender);
      console.log(`Sent invite to ${fellow.fellowId} (${fellow.email})`);
    }
  }

  lines.push("", "---", "", "## 按組別整理｜WhatsApp 個人發送文案", "");
  for (const [groupName, items] of byGroup.entries()) {
    lines.push(`### ${groupName}（${items.length} 人）`, "");
    for (const { fellow, link } of items) {
      const label =
        fellow.alias && fellow.alias !== fellow.chineseName
          ? `${fellow.chineseName}（${fellow.alias}）`
          : fellow.chineseName;
      lines.push(`**${fellow.fellowId}｜${label}** · ${fellow.phone || "未填電話"} · ${fellow.email}`, "");
      lines.push("```text", buildWhatsAppMessage(fellow, link, displayDeadline), "```", "");
    }
  }

  const output = lines.join("\n") + "\n";
  if (outPath) {
    await fs.writeFile(outPath, output, { encoding: "utf8", mode: 0o600 });
    console.log(`Saved private invite list to ${outPath}`);
  } else if (!sendEmails) {
    console.log("\n" + output);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
