import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { Resend } from "resend";
import { z } from "zod";
import { heading3, notionJson, paragraph, richText } from "@/lib/notion-applications";
import {
  FINAL_PITCHING_SLOTS,
  NOTION_OPTION_AVAILABLE,
  NOTION_OPTION_PREFERRED,
  SLOT_BY_LABEL,
  SLOT_LABELS,
  formatHongKongDateTime,
  getFinalPitchingDeadline,
  isFinalPitchingClosed,
  sortSlotsChronologically,
} from "@/lib/final-pitching-slots";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SignedInvite = {
  fellowId: string;
  pageId: string;
  email: string;
  chineseName: string;
  englishName: string;
  group: string;
  exp: number;
};

type NotionProperty = {
  type?: string;
  title?: Array<{ plain_text?: string; text?: { content?: string } }>;
  rich_text?: Array<{ plain_text?: string; text?: { content?: string } }>;
  select?: { name?: string } | null;
  multi_select?: Array<{ name?: string }>;
  email?: string | null;
  phone_number?: string | null;
  checkbox?: boolean;
  date?: { start?: string } | null;
};

type NotionPageRow = {
  id: string;
  archived?: boolean;
  properties?: Record<string, NotionProperty>;
};

const requestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check"),
    token: z.string().min(1).max(2000),
  }),
  z.object({
    action: z.literal("lookup"),
    email: z.string().trim().min(3).max(200),
    phone: z.string().trim().min(6).max(40),
  }),
  z.object({
    action: z.literal("submit"),
    token: z.string().min(1).max(2000),
    availableSlots: z.array(z.string()).max(16),
    preferredSlots: z.array(z.string()).max(16),
    noneAvailable: z.boolean(),
    notes: z.string().max(1000).default(""),
  }),
]);

const LOOKUP_WINDOW_MS = 60_000;
const LOOKUP_MAX_ATTEMPTS = 10;
const LOOKUP_TOKEN_TTL_SEC = 2 * 60 * 60;
const lookupAttempts = new Map<string, number[]>();

function isLookupRateLimited(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const key = forwarded || realIp || "unknown";
  const now = Date.now();
  const recent = (lookupAttempts.get(key) || []).filter((ts) => now - ts < LOOKUP_WINDOW_MS);
  if (recent.length >= LOOKUP_MAX_ATTEMPTS) {
    lookupAttempts.set(key, recent);
    return true;
  }
  recent.push(now);
  lookupAttempts.set(key, recent);
  if (lookupAttempts.size > 500) {
    for (const [ip, timestamps] of lookupAttempts.entries()) {
      const kept = timestamps.filter((ts) => now - ts < LOOKUP_WINDOW_MS);
      if (kept.length === 0) lookupAttempts.delete(ip);
      else lookupAttempts.set(ip, kept);
    }
  }
  return false;
}

function normalizeHkPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("852")) {
    return digits.slice(3);
  }
  if (digits.length > 8) {
    return digits.slice(-8);
  }
  return digits;
}

function signInvite(invite: SignedInvite): string {
  const secret = getSigningSecret();
  if (!secret) throw new Error("Signing secret is not configured.");
  const encoded = Buffer.from(JSON.stringify(invite), "utf8").toString("base64url");
  const mac = crypto.createHmac("sha256", secret).update(encoded).digest("hex");
  return `${encoded}.${mac}`;
}

function reject(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

function getSigningSecret(): string | null {
  const secret =
    process.env.FINAL_PITCHING_SIGNING_SECRET?.trim() ||
    process.env.PARTICIPANT_ONBOARDING_SIGNING_SECRET?.trim();
  if (!secret || secret.length < 32) return null;
  return secret;
}

function verifyInvite(raw: unknown): SignedInvite | null {
  const secret = getSigningSecret();
  if (!secret || typeof raw !== "string" || raw.length > 2000) return null;
  const pieces = raw.split(".");
  if (pieces.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(pieces[0]) || !/^[a-f0-9]{64}$/.test(pieces[1])) {
    return null;
  }
  const expected = crypto.createHmac("sha256", secret).update(pieces[0]).digest("hex");
  if (!crypto.timingSafeEqual(Buffer.from(pieces[1], "hex"), Buffer.from(expected, "hex"))) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.from(pieces[0], "base64url").toString("utf8"));
    if (!parsed || typeof parsed !== "object") return null;
    const x = parsed as Record<string, unknown>;
    if (
      typeof x.fellowId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(x.fellowId) ||
      typeof x.pageId !== "string" || !/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(x.pageId) ||
      typeof x.email !== "string" || !z.email().safeParse(x.email).success ||
      typeof x.chineseName !== "string" || !z.string().trim().min(1).max(100).safeParse(x.chineseName).success ||
      typeof x.englishName !== "string" || !z.string().trim().min(1).max(100).safeParse(x.englishName).success ||
      typeof x.group !== "string" || !z.string().trim().min(1).max(100).safeParse(x.group).success ||
      typeof x.exp !== "number" || !Number.isSafeInteger(x.exp) ||
      x.exp * 1000 <= Date.now()
    ) {
      return null;
    }
    return {
      fellowId: x.fellowId.trim(),
      pageId: x.pageId.trim(),
      email: x.email.trim(),
      chineseName: x.chineseName.trim(),
      englishName: x.englishName.trim(),
      group: x.group.trim(),
      exp: x.exp,
    };
  } catch {
    return null;
  }
}

function secureOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const local = new URL(request.url).origin;
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  return origin === local || (!!configured && origin === new URL(configured).origin);
}

function readTextProp(prop?: NotionProperty): string {
  const list = prop?.title || prop?.rich_text || [];
  return list.map((item) => item.plain_text || item.text?.content || "").join("").trim();
}

function truncateText(value: string, maxLength = 1800): string {
  const text = value || "";
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - 1) + "…";
}

function formatDisplayName(row: NotionPageRow): string {
  const cn = readTextProp(row.properties?.["Chinese Name"]);
  const alias = readTextProp(row.properties?.["Alias"]);
  const group = row.properties?.["Group"]?.select?.name || "";
  const base = cn || readTextProp(row.properties?.["Fellow"]) || "未命名";
  const aliasPart = alias ? ` (${alias})` : "";
  const groupPart = group ? `｜${group}` : "";
  return `${base}${aliasPart}${groupPart}`;
}

function shortDisplayName(row: NotionPageRow): string {
  const cn = readTextProp(row.properties?.["Chinese Name"]);
  const alias = readTextProp(row.properties?.["Alias"]);
  if (cn && alias && alias !== cn) return `${cn}(${alias})`;
  return cn || readTextProp(row.properties?.["Fellow"]) || "未命名";
}

async function resolveDataSourceId(): Promise<string> {
  const override = process.env.FINAL_PITCHING_DATA_SOURCE_ID?.trim();
  if (override) return override;
  const databaseId = process.env.FINAL_PITCHING_DATABASE_ID?.trim();
  if (!databaseId) throw new Error("FINAL_PITCHING_DATABASE_ID is not configured.");
  const db = await notionJson<{ data_sources?: Array<{ id: string }> }>(`/databases/${databaseId}`);
  const id = db.data_sources?.[0]?.id;
  if (!id) throw new Error("No data source found under FINAL_PITCHING_DATABASE_ID.");
  return id;
}

async function findFellowRow(dataSourceId: string, fellowId: string): Promise<NotionPageRow | null> {
  const response = await notionJson<{ results?: NotionPageRow[] }>(`/data_sources/${dataSourceId}/query`, {
    method: "POST",
    body: JSON.stringify({
      filter: {
        property: "Fellow ID",
        rich_text: { equals: fellowId },
      },
      page_size: 5,
    }),
  });
  const active = (response.results || []).filter((row) => !row.archived);
  return active[0] || null;
}

async function listAllFellowRows(dataSourceId: string): Promise<NotionPageRow[]> {
  const rows: NotionPageRow[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 10; page++) {
    const response = await notionJson<{
      results?: NotionPageRow[];
      has_more?: boolean;
      next_cursor?: string | null;
    }>(`/data_sources/${dataSourceId}/query`, {
      method: "POST",
      body: JSON.stringify({
        page_size: 100,
        ...(cursor ? { start_cursor: cursor } : {}),
      }),
    });
    for (const row of response.results || []) {
      if (!row.archived) rows.push(row);
    }
    if (!response.has_more || !response.next_cursor) break;
    cursor = response.next_cursor;
  }
  return rows;
}

function bulletItem(content: string) {
  return {
    object: "block",
    type: "bulleted_list_item",
    bulleted_list_item: { rich_text: richText(truncateText(content, 1850)) },
  };
}

function tableCell(content: string) {
  return richText(truncateText(content || "—", 1800));
}

function tableRow(cells: string[]) {
  return {
    type: "table_row",
    table_row: {
      cells: cells.map((cell) => tableCell(cell)),
    },
  };
}

function extractBlockText(block: { type?: string; [key: string]: unknown }): string {
  if (!block.type) return "";
  const inner = block[block.type] as { rich_text?: Array<{ plain_text?: string; text?: { content?: string } }> } | undefined;
  return (inner?.rich_text || []).map((t) => t.plain_text || t.text?.content || "").join("");
}

async function listAllChildren(blockId: string): Promise<Array<{ id: string; type?: string; [key: string]: unknown }>> {
  const out: Array<{ id: string; type?: string; [key: string]: unknown }> = [];
  let cursor: string | undefined;
  for (let i = 0; i < 20; i++) {
    const path = `/blocks/${blockId}/children?page_size=100` + (cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : "");
    const res = await notionJson<{
      results?: Array<{ id: string; type?: string; [key: string]: unknown }>;
      has_more?: boolean;
      next_cursor?: string | null;
    }>(path);
    out.push(...(res.results || []));
    if (!res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }
  return out;
}

async function findOrCreateReportContainer(reportPageId: string): Promise<string> {
  const topBlocks = await listAllChildren(reportPageId);
  const existing = topBlocks.find(
    (block) => block.type === "callout" && extractBlockText(block).includes("Live Result Report")
  );
  if (existing) return existing.id;

  const created = await notionJson<{ results?: Array<{ id: string }> }>(`/blocks/${reportPageId}/children`, {
    method: "PATCH",
    body: JSON.stringify({
      children: [
        {
          object: "block",
          type: "callout",
          callout: {
            icon: { type: "emoji", emoji: "📊" },
            color: "gray_bg",
            rich_text: richText("📊 Live Result Report｜Final Pitching 時段統計"),
          },
        },
      ],
    }),
  });
  const createdId = created.results?.[0]?.id;
  if (!createdId) throw new Error("Failed to create Live Result Report callout container.");
  return createdId;
}

const COMMITTEE_GROUP = "Committee (Testing)";

async function syncResultReport(dataSourceId: string, deadlineIso: string, updatedAtIso: string) {
  const reportPageId = process.env.FINAL_PITCHING_REPORT_PAGE_ID?.trim();
  if (!reportPageId) return;

  const rows = await listAllFellowRows(dataSourceId);
  const fellowRows = rows.filter(
    (row) => (row.properties?.["Group"]?.select?.name || "") !== COMMITTEE_GROUP
  );
  const committeeRows = rows.filter(
    (row) => (row.properties?.["Group"]?.select?.name || "") === COMMITTEE_GROUP
  );

  const totalFellows = fellowRows.length;
  const respondedRows = fellowRows.filter((row) => {
    const status = row.properties?.["Response Status"]?.select?.name || "Pending";
    return status !== "Pending";
  });
  const pendingRows = fellowRows.filter((row) => {
    const status = row.properties?.["Response Status"]?.select?.name || "Pending";
    return status === "Pending";
  });
  const committeeRespondedRows = committeeRows.filter((row) => {
    const status = row.properties?.["Response Status"]?.select?.name || "Pending";
    return status !== "Pending";
  });
  const noneAvailableRows = respondedRows.filter(
    (row) => row.properties?.["None Available"]?.checkbox === true
  );

  const slotStats = FINAL_PITCHING_SLOTS.map((slot) => {
    const availableNames: string[] = [];
    const preferredNames: string[] = [];
    const unavailableNames: string[] = [];

    for (const row of respondedRows) {
      const avail = (row.properties?.["Available Slots"]?.multi_select || []).map((o) => o.name || "");
      const pref = (row.properties?.["Preferred Slots"]?.multi_select || []).map((o) => o.name || "");
      const name = shortDisplayName(row);
      if (pref.includes(slot.label)) {
        preferredNames.push(name);
      }
      if (avail.includes(slot.label)) {
        availableNames.push(name);
      } else {
        unavailableNames.push(name);
      }
    }

    return {
      slot,
      availableCount: availableNames.length,
      preferredCount: preferredNames.length,
      availableNames,
      preferredNames,
      unavailableNames,
    };
  });

  const ranked = [...slotStats].sort((a, b) => {
    if (b.availableCount !== a.availableCount) return b.availableCount - a.availableCount;
    if (b.preferredCount !== a.preferredCount) return b.preferredCount - a.preferredCount;
    return SLOT_LABELS.indexOf(a.slot.label) - SLOT_LABELS.indexOf(b.slot.label);
  });

  const top5 = ranked.slice(0, 5);
  const notesEntries = respondedRows
    .map((row) => ({
      name: formatDisplayName(row),
      noneAvailable: row.properties?.["None Available"]?.checkbox === true,
      notes: readTextProp(row.properties?.["Notes"]),
    }))
    .filter((entry) => entry.noneAvailable || entry.notes.length > 0);

  const containerId = await findOrCreateReportContainer(reportPageId);
  const oldChildren = await listAllChildren(containerId);
  for (const child of oldChildren) {
    try {
      await notionJson(`/blocks/${child.id}`, { method: "DELETE" });
    } catch (err) {
      console.error("Failed to delete old report child", child.id, err instanceof Error ? err.message : "unknown");
    }
  }

  const pendingSummary =
    pendingRows.length === 0
      ? "全員已回覆 🎉"
      : pendingRows.map((row) => formatDisplayName(row)).join("、");

  const tableRows = [
    tableRow(["時段", "可出席", "⭐ 首選", "可出席名單", "⭐ 首選名單", "已覆未能出席"]),
    ...slotStats.map((stat) =>
      tableRow([
        stat.slot.fullLabel,
        `${stat.availableCount}/${respondedRows.length}`,
        `${stat.preferredCount}`,
        stat.availableNames.join("、") || "—",
        stat.preferredNames.join("、") || "—",
        stat.unavailableNames.join("、") || "—",
      ])
    ),
  ];

  const reportBlocks: Array<Record<string, unknown>> = [
    paragraph(
      `回覆進度：${respondedRows.length} / ${totalFellows} 人已回覆（全部未能出席：${noneAvailableRows.length} 人｜尚待回覆：${pendingRows.length} 人）`
    ),
    paragraph(
      `最後更新（香港時間）：${formatHongKongDateTime(updatedAtIso)}｜修改截止：${formatHongKongDateTime(deadlineIso)}`
    ),
    paragraph(`尚待回覆名單：${truncateText(pendingSummary, 1800)}`),
    heading3("🏆 最佳推薦時段（Top 5）"),
    ...top5.map((stat, idx) =>
      bulletItem(
        `#${idx + 1} ${stat.slot.fullLabel} — 可出席 ${stat.availableCount}/${totalFellows} 人（⭐ 首選 ${stat.preferredCount} 人）`
      )
    ),
    heading3("📅 16 個時段完整對照表"),
    {
      object: "block",
      type: "table",
      table: {
        table_width: 6,
        has_column_header: true,
        has_row_header: false,
        children: tableRows,
      },
    },
    heading3("📝 未能出席及備註彙總"),
    ...(notesEntries.length > 0
      ? notesEntries.map((entry) =>
          bulletItem(
            `${entry.noneAvailable ? "【全部未能出席】" : ""}${entry.name}：${entry.notes || "未填寫備註"}`
          )
        )
      : [paragraph("暫無特別備註或「全部未能出席」申報。")]),
    heading3("🧪 Committee 測試／回覆紀錄（不計入正式 27 人統計）"),
    ...(committeeRespondedRows.length > 0
      ? committeeRespondedRows.map((row) => {
          const status = row.properties?.["Response Status"]?.select?.name || "Pending";
          const avail = (row.properties?.["Available Slots"]?.multi_select || []).map((o) => o.name || "").filter(Boolean);
          const pref = (row.properties?.["Preferred Slots"]?.multi_select || []).map((o) => o.name || "").filter(Boolean);
          const note = readTextProp(row.properties?.["Notes"]);
          const parts = [
            `狀態：${status}`,
            avail.length > 0 ? `可出席：${avail.join("、")}` : "可出席：無",
            pref.length > 0 ? `⭐首選：${pref.join("、")}` : "",
            note ? `備註：${note}` : "",
          ].filter(Boolean);
          return bulletItem(`${shortDisplayName(row)}｜${parts.join("｜")}`);
        })
      : [paragraph("尚無 Committee 測試紀錄。")]),
  ];

  await notionJson(`/blocks/${containerId}/children`, {
    method: "PATCH",
    body: JSON.stringify({ children: reportBlocks }),
  });
}

async function sendReceiptEmail(
  invite: SignedInvite,
  params: {
    availableSlots: string[];
    preferredSlots: string[];
    noneAvailable: boolean;
    notes: string;
    isUpdate: boolean;
    submittedAtIso: string;
    deadlineIso: string;
  }
) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.error("Final Pitching receipt skipped: RESEND_API_KEY is not configured.");
    return;
  }

  const submittedAt = formatHongKongDateTime(params.submittedAtIso);
  const deadlineText = formatHongKongDateTime(params.deadlineIso);
  const formatSlotList = (labels: string[]) =>
    labels.length > 0
      ? labels.map((label) => `- ${SLOT_BY_LABEL.get(label)?.fullLabel || label}`).join("\n")
      : "（無）";

  const subjectPrefix = params.isUpdate ? "已更新" : "已收到";
  const subject = `H Infinity Cohort 02｜Final Pitching 時段調查${subjectPrefix}｜${invite.chineseName}`;
  const reportPageId = process.env.FINAL_PITCHING_REPORT_PAGE_ID?.trim();
  const reportUrl = reportPageId ? `https://www.notion.so/${reportPageId.replaceAll("-", "")}` : "";

  const lines = [
    `${invite.chineseName} 您好：`,
    "",
    `我們${subjectPrefix}您提交的 H Infinity Cohort 02 Final Pitching 可出席時段。`,
    "",
    `組別：${invite.group}`,
    `提交／更新時間（香港時間）：${submittedAt}`,
    `修改截止時間（香港時間）：${deadlineText}`,
    "",
    params.noneAvailable
      ? "選擇結果：以上 16 個時段全部未能出席"
      : "可出席時段（Available）：\n" + formatSlotList(params.availableSlots),
  ];

  if (!params.noneAvailable) {
    lines.push("", "⭐ 最優先時段（Preferred）：\n" + formatSlotList(params.preferredSlots));
  }
  lines.push("", `備註：${params.notes.trim() || "（無）"}`);
  lines.push(
    "",
    `在 ${deadlineText} 之前，您可隨時重開原本的個人專屬連結更新選擇。截止後將鎖定結果並由團隊公布最終安排。`,
    "如有任何查詢，請聯絡 info@hinfinityhk.com。",
    "",
    "H Infinity 團隊",
    "香港籽鷂文化 Hong Kong Culture Limited"
  );
  if (reportUrl) {
    lines.push("", "內部統計報告（工作人員專用）：", reportUrl);
  }

  const sender = process.env.APPLICATION_CONFIRMATION_FROM || "H Infinity <info@hinfinityhk.com>";
  const resend = new Resend(apiKey);
  const { error } = await resend.emails.send(
    {
      from: sender,
      to: invite.email,
      cc: "info@hinfinityhk.com",
      replyTo: "info@hinfinityhk.com",
      subject,
      text: lines.join("\n"),
    },
    {
      idempotencyKey: `final-pitching/${invite.fellowId}/${Date.parse(params.submittedAtIso)}`,
    }
  );
  if (error) throw new Error(`Resend final pitching receipt error: ${error.message}`);
}

export async function POST(request: Request) {
  if (!secureOrigin(request)) return reject("Invalid origin", 403);
  if (!process.env.NOTION_API_KEY || !process.env.FINAL_PITCHING_DATABASE_ID) {
    return reject("Final Pitching 時段調查尚未設定完成，請聯絡團隊。", 503);
  }
  if (!getSigningSecret()) {
    return reject("簽名驗證尚未設定完成，請聯絡團隊。", 503);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return reject("資料格式不正確。");
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return reject("請檢查提交資料格式是否正確。");
  }

  const data = parsed.data;
  const deadlineIso = getFinalPitchingDeadline();
  const deadlineFormatted = formatHongKongDateTime(deadlineIso);
  const isClosed = isFinalPitchingClosed(Date.now(), deadlineIso);

  if (data.action === "lookup") {
    if (isLookupRateLimited(request)) {
      return reject("嘗試次數過於頻繁，請稍候 1 分鐘後再試。", 429);
    }
    const emailParsed = z.email().safeParse(data.email.trim());
    const normalizedPhone = normalizeHkPhone(data.phone);
    if (!emailParsed.success || normalizedPhone.length !== 8) {
      return reject("請輸入有效的登記電郵地址及 8 位香港手提電話號碼。");
    }
    const targetEmail = emailParsed.data.toLowerCase();

    try {
      const dataSourceId = await resolveDataSourceId();
      const rows = await listAllFellowRows(dataSourceId);
      const match = rows.find((row) => {
        const rowEmail = (row.properties?.["Email"]?.email || "").trim().toLowerCase();
        const rowPhone = normalizeHkPhone(row.properties?.["Phone"]?.phone_number || "");
        return rowEmail === targetEmail && rowPhone.length === 8 && rowPhone === normalizedPhone;
      });
      if (!match) {
        return reject("找不到符合的參加者紀錄，請確認輸入的登記電郵及 8 位手提電話與 Onboarding 登記資料一致。", 401);
      }

      const fellowId = readTextProp(match.properties?.["Fellow ID"]);
      const chineseName = readTextProp(match.properties?.["Chinese Name"]);
      const englishName = readTextProp(match.properties?.["English Name"]);
      const alias = readTextProp(match.properties?.["Alias"]);
      const group = match.properties?.["Group"]?.select?.name || "未分組";
      const email = (match.properties?.["Email"]?.email || "").trim();
      if (!fellowId || !chineseName || !englishName || !email) {
        return reject("參加者資料尚未完整，請聯絡 H Infinity 團隊。", 500);
      }

      const sessionToken = signInvite({
        fellowId,
        pageId: match.id,
        email,
        chineseName,
        englishName,
        group,
        exp: Math.floor(Date.now() / 1000) + LOOKUP_TOKEN_TTL_SEC,
      });

      const existingStatus = match.properties?.["Response Status"]?.select?.name || "Pending";
      const existingAvailable = sortSlotsChronologically(
        (match.properties?.["Available Slots"]?.multi_select || []).map((o) => o.name || "")
      );
      const existingPreferred = sortSlotsChronologically(
        (match.properties?.["Preferred Slots"]?.multi_select || []).map((o) => o.name || "")
      );
      const existingNoneAvailable = match.properties?.["None Available"]?.checkbox === true;
      const existingNotes = readTextProp(match.properties?.["Notes"]);
      const existingSubmittedAt = match.properties?.["Last Submitted At"]?.date?.start || null;

      return NextResponse.json(
        {
          valid: true,
          token: sessionToken,
          fellow: {
            fellowId,
            chineseName,
            englishName,
            alias,
            group,
            email,
          },
          deadline: deadlineIso,
          deadlineFormatted,
          isClosed,
          existing: {
            status: existingStatus,
            availableSlots: existingAvailable,
            preferredSlots: existingPreferred,
            noneAvailable: existingNoneAvailable,
            notes: existingNotes,
            lastSubmittedAt: existingSubmittedAt,
          },
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    } catch (error) {
      console.error("Final Pitching lookup error", error instanceof Error ? error.message : "unknown");
      return reject("暫時未能核對參加者資料，請稍後再試或聯絡 H Infinity 團隊。", 500);
    }
  }

  const invite = verifyInvite(data.token);
  if (!invite) return reject("邀請連結無效或已過期，請聯絡團隊取得最新連結。", 403);

  try {
    const dataSourceId = await resolveDataSourceId();
    const row = await findFellowRow(dataSourceId, invite.fellowId);
    if (!row) return reject("找不到對應的參加者紀錄，請聯絡團隊。", 404);

    const rowEmail = (row.properties?.["Email"]?.email || "").trim().toLowerCase();
    if (rowEmail && rowEmail !== invite.email.toLowerCase()) {
      return reject("邀請連結資料與紀錄不一致，請聯絡團隊。", 403);
    }

    const existingStatus = row.properties?.["Response Status"]?.select?.name || "Pending";
    const existingAvailable = sortSlotsChronologically(
      (row.properties?.["Available Slots"]?.multi_select || []).map((o) => o.name || "")
    );
    const existingPreferred = sortSlotsChronologically(
      (row.properties?.["Preferred Slots"]?.multi_select || []).map((o) => o.name || "")
    );
    const existingNoneAvailable = row.properties?.["None Available"]?.checkbox === true;
    const existingNotes = readTextProp(row.properties?.["Notes"]);
    const existingSubmittedAt = row.properties?.["Last Submitted At"]?.date?.start || null;
    const alias = readTextProp(row.properties?.["Alias"]);
    const group = row.properties?.["Group"]?.select?.name || invite.group;

    if (data.action === "check") {
      return NextResponse.json(
        {
          valid: true,
          fellow: {
            fellowId: invite.fellowId,
            chineseName: readTextProp(row.properties?.["Chinese Name"]) || invite.chineseName,
            englishName: readTextProp(row.properties?.["English Name"]) || invite.englishName,
            alias,
            group,
            email: invite.email,
          },
          deadline: deadlineIso,
          deadlineFormatted,
          isClosed,
          existing: {
            status: existingStatus,
            availableSlots: existingAvailable,
            preferredSlots: existingPreferred,
            noneAvailable: existingNoneAvailable,
            notes: existingNotes,
            lastSubmittedAt: existingSubmittedAt,
          },
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // Submit / update flow
    if (isClosed) {
      return reject(`已過截止時間（${deadlineFormatted} 香港時間），表單已鎖定修改。`, 410);
    }

    const notes = data.notes.trim();
    const invalidAvailable = data.availableSlots.filter((label) => !SLOT_BY_LABEL.has(label));
    const invalidPreferred = data.preferredSlots.filter((label) => !SLOT_BY_LABEL.has(label));
    if (invalidAvailable.length > 0 || invalidPreferred.length > 0) {
      return reject("包含無效的時段選項，請重新選擇。");
    }

    const availableSlots = sortSlotsChronologically(data.availableSlots);
    const preferredSlots = sortSlotsChronologically(data.preferredSlots);

    if (data.noneAvailable) {
      if (availableSlots.length > 0 || preferredSlots.length > 0) {
        return reject("如選擇「全部未能出席」，請清除已選時段。");
      }
      if (!notes) {
        return reject("如以上時段全部未能出席，請在備註欄簡單說明原因或其他可行安排。");
      }
    } else {
      if (availableSlots.length === 0) {
        return reject("請至少選擇一個可出席時段，或勾選「以上 16 個時段全部未能出席」。");
      }
      const availableSet = new Set(availableSlots);
      if (preferredSlots.some((label) => !availableSet.has(label))) {
        return reject("「最優先時段」必須同時屬於可出席時段。");
      }
    }

    const submittedAtIso = new Date().toISOString();
    const isUpdate = existingStatus !== "Pending";
    const nextStatus = data.noneAvailable
      ? "None Available"
      : isUpdate
        ? "Updated"
        : "Submitted";

    const properties: Record<string, unknown> = {
      "Response Status": { select: { name: nextStatus } },
      "Available Slots": { multi_select: availableSlots.map((name) => ({ name })) },
      "Preferred Slots": { multi_select: preferredSlots.map((name) => ({ name })) },
      "Available Count": { number: availableSlots.length },
      "Preferred Count": { number: preferredSlots.length },
      "None Available": { checkbox: data.noneAvailable },
      Notes: { rich_text: richText(notes) },
      "Last Submitted At": { date: { start: submittedAtIso } },
    };

    const availableSet = new Set(availableSlots);
    const preferredSet = new Set(preferredSlots);
    for (const label of SLOT_LABELS) {
      if (preferredSet.has(label)) {
        properties[label] = { select: { name: NOTION_OPTION_PREFERRED } };
      } else if (availableSet.has(label)) {
        properties[label] = { select: { name: NOTION_OPTION_AVAILABLE } };
      } else {
        properties[label] = { select: null };
      }
    }

    await notionJson(`/pages/${row.id}`, {
      method: "PATCH",
      body: JSON.stringify({ properties }),
    });

    // Authoritative record is saved; sync report & send receipt without failing the save.
    let reportSynced = true;
    try {
      await syncResultReport(dataSourceId, deadlineIso, submittedAtIso);
    } catch (err) {
      reportSynced = false;
      console.error("Final Pitching report sync failed", err instanceof Error ? err.message : "unknown");
    }

    let emailSent = true;
    try {
      await sendReceiptEmail(invite, {
        availableSlots,
        preferredSlots,
        noneAvailable: data.noneAvailable,
        notes,
        isUpdate,
        submittedAtIso,
        deadlineIso,
      });
    } catch (err) {
      emailSent = false;
      console.error("Final Pitching receipt email failed", err instanceof Error ? err.message : "unknown");
    }

    return NextResponse.json(
      {
        submitted: true,
        isUpdate,
        submittedAt: submittedAtIso,
        submittedAtFormatted: formatHongKongDateTime(submittedAtIso),
        reportSynced,
        emailSent,
        summary: {
          status: nextStatus,
          availableSlots,
          preferredSlots,
          noneAvailable: data.noneAvailable,
          notes,
          lastSubmittedAt: submittedAtIso,
        },
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Final Pitching API error", error instanceof Error ? error.message : "unknown");
    return reject("暫時未能儲存資料，請稍後再試或聯絡 H Infinity 團隊。", 500);
  }
}
