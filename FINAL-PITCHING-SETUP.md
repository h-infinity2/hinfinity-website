# H Infinity Cohort 02 — Final Pitching Availability & Result Report

## 1. Notion 架構
位於 **9_Recruitment & Interview / Applications & Recruitment** 底下（與 `Participant Onboarding｜Profiles & Consent` 並列）：

- **主頁（Result Report 總覽）**：`Final Pitching｜Availability & Result Report`
  - Page ID：`4479c8b2-debf-817b-a8eb-c8fef1c1324b`
  - 內含固定 `callout` 區塊（標題含 `📊 Live Result Report｜Final Pitching 時段統計`），每次參加者提交或更新都會即時覆寫該區塊內的回覆進度、Top 5 最佳推薦時段、16 時段完整名單對照表及備註彙總。
- **內嵌資料庫（27 位 Fellow 展開表）**：`Cohort 02｜Final Pitching Availability`
  - Database ID：`4479c8b2-debf-8142-a293-c49c4623244b`
  - Data Source ID：`4479c8b2-debf-810b-b284-000b44224142`
  - 雙向 Relation 關聯回 `9_Applications`（對端欄位 `Cohort 02 Fellows`），保留原有收生／按金表結構不受影響。
  - 內建 Views：`Pending Follow-up`（待催填名單）、`By Group`（按組別看板）。

## 2. 必設 Vercel 環境變數
- `FINAL_PITCHING_DATABASE_ID` = `4479c8b2-debf-8142-a293-c49c4623244b`
- `FINAL_PITCHING_REPORT_PAGE_ID` = `4479c8b2-debf-817b-a8eb-c8fef1c1324b`
- `FINAL_PITCHING_DEADLINE` = `2027-02-01T23:59:59+08:00`
- （選填）`FINAL_PITCHING_SIGNING_SECRET`：如未設定，會自動沿用現有的 `PARTICIPANT_ONBOARDING_SIGNING_SECRET`。
- （選填）`FINAL_PITCHING_DATA_SOURCE_ID`：若 Database 日後加入多個 data source 才需設定。
- 以下變數沿用現有網站設定：`NOTION_API_KEY`、`RESEND_API_KEY`、`APPLICATION_CONFIRMATION_FROM`。

## 3. Notion 權限檢查（必做一次）
請在 Notion 打開 `Final Pitching｜Availability & Result Report`，點擊右上角 **`...` → Connections → Add connection**，加入網站使用的 **`H Infinity`** integration（Created by Kelvin LO，確保它可讀寫該頁與內嵌資料庫）。

## 4. 預覽與安全隔離
- 表單路由：`/final-pitching`（已設 `robots: noindex, nofollow`、`app/robots.ts` disallow、停用 `MetaPixel`）
- Demo 預覽（不寫入 Notion、不寄信）：
  - 填寫模式：`https://hinfinityhk.com/final-pitching?demo=1`
  - 已截止唯讀模式：`https://hinfinityhk.com/final-pitching?demo=1&closed=1`

## 5. 產生 / 發送 27 條專屬連結
**注意**：本 Repo 為公開倉庫，腳本不會儲存任何參加者個資，執行時會從 Notion 即時讀取。

### Dry-run 輸出到本地檔案（推薦先檢查）
> **提示**：`vercel env pull` 會將 `Secret` 類型變數（例如 `NOTION_API_KEY`、`RESEND_API_KEY`）下載為 `"[SENSITIVE]"` 佔位符，只有 `Config` 類型的 `PARTICIPANT_ONBOARDING_SIGNING_SECRET` 會是真實值。
> - **方式 A（推薦，無需本機貼 Notion token）**：直接傳入從 Notion 匯出的 roster JSON：
>   ```bash
>   vercel env pull /tmp/.env.final-pitching --scope h-infinity-website --project hinfinity-website --environment=production
>   set -a && source /tmp/.env.final-pitching && set +a
>   node scripts/create-final-pitching-invites.mjs --roster /tmp/final-pitching-roster.json --out /tmp/final-pitching-invites.md
>   ```
> - **方式 B（從 Notion API 即時讀取）**：請先於本機 shell 設定真實的 `NOTION_API_KEY` 與 `FINAL_PITCHING_DATABASE_ID` 再執行：
>   ```bash
>   NOTION_API_KEY=<real_token> FINAL_PITCHING_DATABASE_ID=4479c8b2-debf-8142-a293-c49c4623244b \
>   PARTICIPANT_ONBOARDING_SIGNING_SECRET=<secret> \
>   node scripts/create-final-pitching-invites.mjs --out /tmp/final-pitching-invites.md
>   ```

### 確認無誤後批次透過 Resend 寄送電郵（會 CC `info@hinfinityhk.com`）
```bash
RESEND_API_KEY=<real_resend_key> node scripts/create-final-pitching-invites.mjs --roster /tmp/final-pitching-roster.json --send-emails
```

連結預設有效期至 `2027-03-31`，但 **2027-02-01 23:59 (HKT)** 後表單會自動鎖定為唯讀模式，API 強制回傳 HTTP 410 拒絕修改。
