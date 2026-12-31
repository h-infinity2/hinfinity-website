"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  DEFAULT_FINAL_PITCHING_DEADLINE,
  SLOT_BY_LABEL,
  SLOT_LABELS,
  WEEKEND_GROUPS,
  formatHongKongDateTime,
  sortSlotsChronologically,
} from "@/lib/final-pitching-slots";
import styles from "./final-pitching.module.css";

type FellowInfo = {
  fellowId: string;
  chineseName: string;
  englishName: string;
  alias: string;
  group: string;
  email: string;
};

type SavedSummary = {
  status: string;
  availableSlots: string[];
  preferredSlots: string[];
  noneAvailable: boolean;
  notes: string;
  lastSubmittedAt: string | null;
};

const DEMO_FELLOW: FellowInfo = {
  fellowId: "demo_f01",
  chineseName: "測試參加者",
  englishName: "Demo Participant",
  alias: "Demo",
  group: "示範組別",
  email: "demo@example.com",
};

export function FinalPitchingForm() {
  const [token, setToken] = useState("");
  const [demo, setDemo] = useState(false);
  const [status, setStatus] = useState<"loading" | "lookup" | "invalid" | "ready" | "submitted">("loading");
  const [enteredViaLookup, setEnteredViaLookup] = useState(false);
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [fellow, setFellow] = useState<FellowInfo | null>(null);
  const [deadlineFormatted, setDeadlineFormatted] = useState(
    formatHongKongDateTime(DEFAULT_FINAL_PITCHING_DEADLINE)
  );
  const [isClosed, setIsClosed] = useState(false);
  const [existingStatus, setExistingStatus] = useState<string>("Pending");
  const [lastSubmittedAt, setLastSubmittedAt] = useState<string | null>(null);

  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [preferredSlots, setPreferredSlots] = useState<string[]>([]);
  const [noneAvailable, setNoneAvailable] = useState(false);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastWasUpdate, setLastWasUpdate] = useState(false);
  const [receiptInfo, setReceiptInfo] = useState<{ emailSent: boolean; reportSynced: boolean } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") === "1") {
      const closedPreview = params.get("closed") === "1";
      const lookupPreview = params.get("lookup") === "1";
      setDemo(true);
      setIsClosed(closedPreview);
      if (lookupPreview) {
        setStatus("lookup");
        return;
      }
      setFellow(DEMO_FELLOW);
      if (closedPreview) {
        setExistingStatus("Submitted");
        setAvailableSlots(["3/13 (Sat) PM", "3/14 (Sun) PM", "3/20 (Sat) PM"]);
        setPreferredSlots(["3/13 (Sat) PM"]);
        setNotes("星期六下午時間最充裕（Demo 唯讀預覽）。");
        setLastSubmittedAt("2027-01-20T09:30:00.000Z");
      }
      setStatus("ready");
      return;
    }

    const rawHash = window.location.hash.replace(/^#/, "");
    const supplied = new URLSearchParams(rawHash).get("token") || "";
    window.history.replaceState(null, "", window.location.pathname);

    if (!supplied) {
      setStatus("lookup");
      return;
    }

    if (supplied.length > 2000) {
      setStatus("invalid");
      return;
    }

    setToken(supplied);
    fetch("/api/final-pitching", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "check", token: supplied }),
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        return { ok: response.ok, ...data };
      })
      .then((data) => {
        if (!data.ok || !data.valid || !data.fellow) {
          setStatus("invalid");
          return;
        }
        setFellow(data.fellow);
        if (data.deadlineFormatted) setDeadlineFormatted(data.deadlineFormatted);
        setIsClosed(Boolean(data.isClosed));
        const existing: SavedSummary | undefined = data.existing;
        if (existing) {
          setExistingStatus(existing.status || "Pending");
          setAvailableSlots(sortSlotsChronologically(existing.availableSlots || []));
          setPreferredSlots(sortSlotsChronologically(existing.preferredSlots || []));
          setNoneAvailable(Boolean(existing.noneAvailable));
          setNotes(existing.notes || "");
          setLastSubmittedAt(existing.lastSubmittedAt || null);
        }
        setStatus("ready");
      })
      .catch(() => setStatus("invalid"));
  }, []);

  const availableSet = useMemo(() => new Set(availableSlots), [availableSlots]);
  const preferredSet = useMemo(() => new Set(preferredSlots), [preferredSlots]);

  function toggleAvailable(label: string) {
    if (isClosed || noneAvailable) return;
    setError("");
    if (availableSet.has(label)) {
      setAvailableSlots((prev) => prev.filter((item) => item !== label));
      setPreferredSlots((prev) => prev.filter((item) => item !== label));
    } else {
      setAvailableSlots((prev) => sortSlotsChronologically([...prev, label]));
    }
  }

  function togglePreferred(label: string) {
    if (isClosed || noneAvailable) return;
    setError("");
    if (preferredSet.has(label)) {
      setPreferredSlots((prev) => prev.filter((item) => item !== label));
    } else {
      setPreferredSlots((prev) => sortSlotsChronologically([...prev, label]));
      setAvailableSlots((prev) => sortSlotsChronologically([...prev, label]));
    }
  }

  function selectWeekend(labels: string[]) {
    if (isClosed || noneAvailable) return;
    setError("");
    setAvailableSlots((prev) => sortSlotsChronologically([...prev, ...labels]));
  }

  function clearWeekend(labels: string[]) {
    if (isClosed || noneAvailable) return;
    const remove = new Set(labels);
    setAvailableSlots((prev) => prev.filter((item) => !remove.has(item)));
    setPreferredSlots((prev) => prev.filter((item) => !remove.has(item)));
  }

  function selectAllSlots() {
    if (isClosed || noneAvailable) return;
    setError("");
    setAvailableSlots([...SLOT_LABELS]);
  }

  function clearAllSlots() {
    if (isClosed) return;
    setError("");
    setAvailableSlots([]);
    setPreferredSlots([]);
  }

  function toggleNoneAvailable(checked: boolean) {
    if (isClosed) return;
    setError("");
    setNoneAvailable(checked);
    if (checked) {
      setAvailableSlots([]);
      setPreferredSlots([]);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isClosed || busy) return;
    setError("");

    const trimmedNotes = notes.trim();
    if (noneAvailable) {
      if (!trimmedNotes) {
        setError("你已勾選「以上 16 個時段全部未能出席」，請於備註欄簡單說明原因或其他可行安排。");
        return;
      }
    } else if (availableSlots.length === 0) {
      setError("請至少選擇一個可以出席嘅時段，或者勾選「以上 16 個時段全部未能出席」。");
      return;
    }

    if (demo) {
      const nowIso = new Date().toISOString();
      setLastWasUpdate(existingStatus !== "Pending");
      setExistingStatus(noneAvailable ? "None Available" : existingStatus !== "Pending" ? "Updated" : "Submitted");
      setLastSubmittedAt(nowIso);
      setReceiptInfo({ emailSent: false, reportSynced: false });
      setStatus("submitted");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/final-pitching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          token,
          availableSlots,
          preferredSlots,
          noneAvailable,
          notes: trimmedNotes,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "未能儲存時段選擇，請稍後再試。");
      }
      setLastWasUpdate(Boolean(result.isUpdate));
      setExistingStatus(result.summary?.status || (noneAvailable ? "None Available" : "Submitted"));
      setLastSubmittedAt(result.submittedAt || new Date().toISOString());
      setReceiptInfo({
        emailSent: result.emailSent !== false,
        reportSynced: result.reportSynced !== false,
      });
      setStatus("submitted");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "提交失敗，請保留畫面並稍後再試。");
    } finally {
      setBusy(false);
    }
  }

  function applyCheckedData(data: {
    token?: string;
    fellow: FellowInfo;
    deadlineFormatted?: string;
    isClosed?: boolean;
    existing?: SavedSummary;
  }) {
    if (data.token) setToken(data.token);
    setFellow(data.fellow);
    if (data.deadlineFormatted) setDeadlineFormatted(data.deadlineFormatted);
    setIsClosed(Boolean(data.isClosed));
    const existing = data.existing;
    setExistingStatus(existing?.status || "Pending");
    setAvailableSlots(sortSlotsChronologically(existing?.availableSlots || []));
    setPreferredSlots(sortSlotsChronologically(existing?.preferredSlots || []));
    setNoneAvailable(Boolean(existing?.noneAvailable));
    setNotes(existing?.notes || "");
    setLastSubmittedAt(existing?.lastSubmittedAt || null);
    setError("");
    setStatus("ready");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleLookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lookupBusy) return;
    setLookupError("");

    const email = lookupEmail.trim();
    const phone = lookupPhone.trim();
    if (!email || !phone) {
      setLookupError("請同時輸入你的登記電郵地址及 8 位手提電話號碼。");
      return;
    }

    if (demo) {
      setEnteredViaLookup(true);
      applyCheckedData({ fellow: DEMO_FELLOW, isClosed });
      return;
    }

    setLookupBusy(true);
    try {
      const response = await fetch("/api/final-pitching", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "lookup", email, phone }),
        cache: "no-store",
      });
      const result = await response.json();
      if (!response.ok || !result.valid || !result.fellow || !result.token) {
        setLookupError(result.error || "找不到符合的參加者紀錄，請核對後再試。");
        return;
      }
      setEnteredViaLookup(true);
      applyCheckedData(result);
    } catch {
      setLookupError("暫時未能連線核對資料，請稍後再試。");
    } finally {
      setLookupBusy(false);
    }
  }

  function switchParticipant() {
    setToken("");
    setFellow(null);
    setEnteredViaLookup(false);
    setExistingStatus("Pending");
    setAvailableSlots([]);
    setPreferredSlots([]);
    setNoneAvailable(false);
    setNotes("");
    setLastSubmittedAt(null);
    setError("");
    setLookupError("");
    setReceiptInfo(null);
    setStatus("lookup");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  if (status === "loading") {
    return (
      <section className={styles.center}>
        <p>正在驗證你的參加者資料…</p>
      </section>
    );
  }

  if (status === "lookup") {
    return (
      <div className={styles.wrap}>
        {demo && (
          <div className={styles.demoBanner} role="status">
            <strong>DEMO MODE｜身份核實頁預覽</strong>
            <p>輸入任何示範電郵及電話即可繼續預覽表單，不會查詢或寫入真實資料。</p>
          </div>
        )}

        <header className={styles.hero}>
          <span className={styles.kicker}>H INFINITY / COHORT 02 / FINAL PITCHING</span>
          <h1>
            Final Pitching 日期協調，
            <br />
            <strong>請選擇你的可出席時段。</strong>
          </h1>
          <p>
            為保障參加者資料，請輸入你於 Participant Onboarding 登記的
            <strong>電郵地址</strong>及<strong>手提電話號碼</strong>以核對身份。
          </p>
          <div className={styles.heroMeta}>
            <span className={isClosed ? styles.badgeClosed : styles.badgeOpen}>
              {isClosed ? `已於 ${deadlineFormatted} 截止（唯讀模式）` : `修改截止：${deadlineFormatted}（HKT）`}
            </span>
          </div>
        </header>

        <div className={styles.panel}>
          <form onSubmit={handleLookup} className={styles.lookupForm} noValidate>
            <div className={styles.lookupHead}>
              <span className={styles.stepTag}>01 / IDENTITY VERIFICATION</span>
              <h2>核對參加者身份</h2>
              <p className={styles.hint}>
                兩項資料須同時吻合方可進入；驗證後如先前已提交，系統會自動載入你上次的選擇。
              </p>
            </div>

            <div className={styles.lookupGrid}>
              <label className={styles.field} htmlFor="fp-lookup-email">
                <span>
                  登記電郵地址 Email <b>*</b>
                </span>
                <input
                  id="fp-lookup-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={lookupEmail}
                  onChange={(event) => setLookupEmail(event.target.value)}
                  placeholder="例如：name@example.com"
                  required
                />
              </label>

              <label className={styles.field} htmlFor="fp-lookup-phone">
                <span>
                  登記手提電話 Phone <b>*</b>
                </span>
                <input
                  id="fp-lookup-phone"
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  value={lookupPhone}
                  onChange={(event) => setLookupPhone(event.target.value)}
                  placeholder="例如：9123 4567（8 位數字）"
                  required
                />
              </label>
            </div>

            {lookupError && (
              <p className={styles.error} role="alert">
                {lookupError}
              </p>
            )}

            <div className={styles.actions}>
              <span className={styles.footerHint}>
                如忘記當時登記的資料，請聯絡 <a href="mailto:info@hinfinityhk.com">info@hinfinityhk.com</a>。
              </span>
              <button type="submit" className={styles.primary} disabled={lookupBusy}>
                {lookupBusy ? "核對中…" : "核對身份並繼續 →"}
              </button>
            </div>
          </form>
        </div>

        <p className={styles.footer}>H Infinity Cohort 02 · Hong Kong Culture Limited · PARTICIPANT ONLY</p>
      </div>
    );
  }

  if (status === "invalid" || !fellow) {
    return (
      <section className={styles.center}>
        <span className={styles.kicker}>LINK INVALID OR EXPIRED</span>
        <h1>邀請連結無效或已過期。</h1>
        <p>
          你可以改用登記電郵及手提電話核對身份繼續填寫，或聯絡{" "}
          <a href="mailto:info@hinfinityhk.com">info@hinfinityhk.com</a>。
        </p>
        <div className={styles.centerAction}>
          <button
            type="button"
            className={styles.primary}
            onClick={() => {
              setLookupError("");
              setStatus("lookup");
            }}
          >
            改用電郵及手提電話核對進入 →
          </button>
        </div>
      </section>
    );
  }

  const submittedTimeLabel = lastSubmittedAt ? formatHongKongDateTime(lastSubmittedAt) : "";

  if (status === "submitted") {
    return (
      <div className={styles.wrap}>
        {demo && (
          <div className={styles.demoBanner} role="status">
            <strong>DEMO MODE｜示範預覽完成</strong>
            <p>以上資料只作測試預覽，並沒有寫入 Notion 或寄出任何電郵。</p>
          </div>
        )}
        <section className={styles.successPanel}>
          <span className={styles.kicker}>
            {demo ? "DEMO COMPLETED / NO DATA SAVED" : lastWasUpdate ? "AVAILABILITY UPDATED" : "AVAILABILITY RECORDED"}
          </span>
          <h1>{lastWasUpdate ? "你嘅時段已成功更新！" : "收到你嘅 Final Pitching 時段！"}</h1>
          <p className={styles.successLead}>
            多謝 {fellow.chineseName}。
            {demo
              ? "如正式提交，系統會即時更新 Notion 統計報告並寄出確認電郵。"
              : "你嘅回覆已即時記錄，並同步更新團隊嘅統計報告。"}
          </p>

          <div className={styles.summaryBox}>
            <div className={styles.summaryRow}>
              <span className={styles.summaryLabel}>參加者</span>
              <strong>
                {fellow.chineseName}（{fellow.englishName}）· {fellow.group}
              </strong>
            </div>
            {submittedTimeLabel && (
              <div className={styles.summaryRow}>
                <span className={styles.summaryLabel}>最後提交（HKT）</span>
                <span>{submittedTimeLabel}</span>
              </div>
            )}
            <div className={styles.summaryRow}>
              <span className={styles.summaryLabel}>可出席時段</span>
              {noneAvailable ? (
                <strong className={styles.noneTag}>以上 16 個時段全部未能出席</strong>
              ) : (
                <ul className={styles.summaryList}>
                  {availableSlots.map((label) => {
                    const slot = SLOT_BY_LABEL.get(label);
                    const isPref = preferredSet.has(label);
                    return (
                      <li key={label} className={isPref ? styles.summaryItemPref : styles.summaryItem}>
                        <span>{isPref ? "⭐ 最優先" : "✓ 可以出席"}</span>
                        <strong>{slot?.fullLabel || label}</strong>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div className={styles.summaryRow}>
              <span className={styles.summaryLabel}>備註</span>
              <span>{notes.trim() || "（無）"}</span>
            </div>
          </div>

          {!demo && receiptInfo && (
            <p className={styles.metaNote}>
              {receiptInfo.emailSent
                ? `確認副本已寄送至 ${fellow.email}。`
                : "資料已成功儲存，但確認電郵暫時未能寄出；毋須重複提交。"}
              {!receiptInfo.reportSynced && "（統計頁稍後會再同步更新。）"}
            </p>
          )}

          <p className={styles.metaNote}>
            修改截止時間：<strong>{deadlineFormatted}（香港時間）</strong>。截止前可隨時重開個人專屬連結或按下方按鈕返回修改。
          </p>

          <div className={styles.actions}>
            {!isClosed && (
              <button
                type="button"
                className={styles.secondary}
                onClick={() => {
                  setError("");
                  setStatus("ready");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                ← 返回修改已選時段
              </button>
            )}
            {demo && (
              <a className={styles.secondaryLink} href="/final-pitching?demo=1">
                重新體驗 Demo →
              </a>
            )}
          </div>
        </section>
        <p className={styles.footer}>H Infinity Cohort 02 · Hong Kong Culture Limited · PARTICIPANT ONLY</p>
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      {demo && (
        <div className={styles.demoBanner} role="status">
          <strong>DEMO MODE｜示範表格{isClosed ? "（已截止唯讀預覽）" : ""}</strong>
          <p>只供預覽填寫與介面流程，所有操作均不會寫入 Notion 或寄出電郵。</p>
        </div>
      )}

      <header className={styles.hero}>
        <span className={styles.kicker}>H INFINITY / COHORT 02 / FINAL PITCHING</span>
        <h1>
          Final Pitching 日期協調，
          <br />
          <strong>請選擇你的可出席時段。</strong>
        </h1>
        <p>
          請勾選你在 2027 年 3 月四個週末所有可出席的時段（共 16 節）。如有較理想的時段，請同時標記
          <strong>「⭐ 最優先」</strong>，以便團隊協調最終安排。
        </p>

        <div className={styles.heroMeta}>
          <span className={isClosed ? styles.badgeClosed : styles.badgeOpen}>
            {isClosed ? `已於 ${deadlineFormatted} 截止（唯讀模式）` : `修改截止：${deadlineFormatted}（HKT）`}
          </span>
          <span className={styles.badgeCount} aria-live="polite">
            {noneAvailable
              ? "已標記：全部未能出席"
              : `已選 ${availableSlots.length} / 16 節可出席 · ⭐ ${preferredSlots.length} 節最優先`}
          </span>
        </div>
      </header>

      <div className={styles.panel}>
        <section className={styles.identityCard} aria-label="參加者資料">
          <div>
            <span className={styles.identityLabel}>
              {enteredViaLookup ? "已核對參加者身份" : "個人專屬連結"}
            </span>
            <h2>
              {fellow.chineseName}
              {fellow.alias && fellow.alias !== fellow.chineseName ? ` (${fellow.alias})` : ""}
            </h2>
            <p className={styles.identitySub}>
              {fellow.englishName} · <strong>{fellow.group}</strong> · {fellow.email}
            </p>
          </div>
          <div className={styles.statusPillWrap}>
            <span
              className={
                isClosed
                  ? styles.statusPillClosed
                  : existingStatus === "Pending"
                    ? styles.statusPillPending
                    : styles.statusPillSaved
              }
            >
              {isClosed
                ? "已鎖定 · 唯讀檢視"
                : existingStatus === "Pending"
                  ? "尚未提交"
                  : existingStatus === "None Available"
                    ? "已申報未能出席（可修改）"
                    : "已提交（截止前可修改）"}
            </span>
            {submittedTimeLabel && (
              <small className={styles.lastSaved}>上次提交：{submittedTimeLabel}</small>
            )}
            {enteredViaLookup && (
              <button type="button" className={styles.linkBtn} onClick={switchParticipant}>
                切換參加者
              </button>
            )}
          </div>
        </section>

        {isClosed && (
          <div className={styles.closedNotice} role="status">
            <strong>調查已於 {deadlineFormatted}（香港時間）截止。</strong>
            <p>
              以下為你最後記錄嘅回覆，目前已鎖定不能再更改。如有突發變動，請直接聯絡{" "}
              <a href="mailto:info@hinfinityhk.com">info@hinfinityhk.com</a>。
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.stepTag}>01 / SELECT YOUR AVAILABILITY</span>
              <h2>勾選可出席時段，並標記最優先時間</h2>
              <p className={styles.hint}>
                點擊時段主區域切換「可以出席」；點擊右側星號切換「⭐ 最優先」（會自動標記為可以出席）。
              </p>
            </div>
            {!isClosed && (
              <div className={styles.bulkActions}>
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={selectAllSlots}
                  disabled={noneAvailable}
                >
                  全選 16 節
                </button>
                <button
                  type="button"
                  className={styles.miniBtn}
                  onClick={() => {
                    if (noneAvailable) setNoneAvailable(false);
                    clearAllSlots();
                  }}
                >
                  清除全部
                </button>
              </div>
            )}
          </div>

          <div
            className={`${styles.weekendGrid} ${noneAvailable ? styles.weekendGridMuted : ""}`}
            aria-disabled={noneAvailable}
          >
            {WEEKEND_GROUPS.map((group) => {
              const groupLabels = group.slots.map((s) => s.label);
              const selectedInGroup = groupLabels.filter((l) => availableSet.has(l)).length;
              return (
                <section key={group.weekend} className={styles.weekendCard}>
                  <div className={styles.weekendHead}>
                    <div>
                      <span className={styles.weekendTag}>{group.title}</span>
                      <h3>{group.subtitle}</h3>
                    </div>
                    {!isClosed && (
                      <div className={styles.weekendTools}>
                        {selectedInGroup < groupLabels.length ? (
                          <button
                            type="button"
                            className={styles.linkBtn}
                            onClick={() => selectWeekend(groupLabels)}
                            disabled={noneAvailable}
                          >
                            全選週末
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.linkBtn}
                            onClick={() => clearWeekend(groupLabels)}
                            disabled={noneAvailable}
                          >
                            清除
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={styles.slotList}>
                    {group.slots.map((slot) => {
                      const isAvailable = availableSet.has(slot.label);
                      const isPreferred = preferredSet.has(slot.label);
                      return (
                        <div
                          key={slot.id}
                          className={`${styles.slotRow} ${isAvailable ? styles.slotRowAvailable : ""} ${
                            isPreferred ? styles.slotRowPreferred : ""
                          }`}
                        >
                          <button
                            type="button"
                            className={styles.slotToggle}
                            onClick={() => toggleAvailable(slot.label)}
                            disabled={isClosed || noneAvailable}
                            aria-pressed={isAvailable}
                          >
                            <span className={styles.slotCheck} aria-hidden="true">
                              {isAvailable ? "✓" : ""}
                            </span>
                            <span className={styles.slotText}>
                              <strong>
                                {slot.displayDate} · {slot.period}
                              </strong>
                              <small>{slot.timeRange}</small>
                            </span>
                          </button>

                          <button
                            type="button"
                            className={`${styles.prefBtn} ${isPreferred ? styles.prefBtnActive : ""}`}
                            onClick={() => togglePreferred(slot.label)}
                            disabled={isClosed || noneAvailable}
                            aria-pressed={isPreferred}
                            aria-label={`標記 ${slot.fullLabel} 為最優先時段`}
                          >
                            <span aria-hidden="true">{isPreferred ? "★" : "☆"}</span>
                            <span>最優先</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <label className={`${styles.noneCard} ${noneAvailable ? styles.noneCardActive : ""}`}>
            <input
              type="checkbox"
              checked={noneAvailable}
              onChange={(event) => toggleNoneAvailable(event.target.checked)}
              disabled={isClosed}
            />
            <span>
              <strong>以上 16 個時段全部未能出席</strong>
              <small>勾選後將清除以上時段，並請於下方備註欄簡單說明原因或其他可行安排。</small>
            </span>
          </label>

          <div className={styles.notesSection}>
            <span className={styles.stepTag}>02 / NOTES</span>
            <label className={styles.field}>
              <span>
                備註／其他時間安排 {noneAvailable ? <b>*（必填）</b> : <em className={styles.optional}>（選填）</em>}
              </span>
              <textarea
                rows={4}
                maxLength={1000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={isClosed}
                placeholder={
                  noneAvailable
                    ? "請簡述未能出席的原因，以及你三月其他可行時間（例如平日晚間或特定日期）。"
                    : "如有遲到／早退可能、場地或交通限制，或其他想讓團隊知道的安排，歡迎註明。"
                }
              />
              <small>{notes.length} / 1000 字</small>
            </label>
          </div>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          {!isClosed && (
            <div className={styles.actions}>
              <span className={styles.footerHint}>
                截止時間（{deadlineFormatted}）前隨時可以重開同一連結修改。
              </span>
              <button type="submit" className={styles.primary} disabled={busy}>
                {busy
                  ? "儲存中…"
                  : demo
                    ? "完成示範預覽（不會提交） →"
                    : existingStatus === "Pending"
                      ? "提交可出席時段 →"
                      : "更新已選時段 →"}
              </button>
            </div>
          )}
        </form>
      </div>

      <p className={styles.footer}>H Infinity Cohort 02 · Hong Kong Culture Limited · PARTICIPANT ONLY</p>
    </div>
  );
}
