export type FinalPitchingSlot = {
  id: string;
  label: string;
  displayDate: string;
  period: "AM" | "PM";
  timeRange: string;
  fullLabel: string;
  weekend: 1 | 2 | 3 | 4;
  weekendTitle: string;
  weekendSubtitle: string;
};

export const DEFAULT_FINAL_PITCHING_DEADLINE = "2027-02-01T23:59:59+08:00";

export const FINAL_PITCHING_SLOTS: FinalPitchingSlot[] = [
  {
    id: "mar-06-am",
    label: "3/6 (Sat) AM",
    displayDate: "3月6日 (Sat)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月6日 (Sat) AM (10:00-13:00)",
    weekend: 1,
    weekendTitle: "Weekend 1",
    weekendSubtitle: "3月6日 – 3月7日",
  },
  {
    id: "mar-06-pm",
    label: "3/6 (Sat) PM",
    displayDate: "3月6日 (Sat)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月6日 (Sat) PM (14:00-18:00)",
    weekend: 1,
    weekendTitle: "Weekend 1",
    weekendSubtitle: "3月6日 – 3月7日",
  },
  {
    id: "mar-07-am",
    label: "3/7 (Sun) AM",
    displayDate: "3月7日 (Sun)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月7日 (Sun) AM (10:00-13:00)",
    weekend: 1,
    weekendTitle: "Weekend 1",
    weekendSubtitle: "3月6日 – 3月7日",
  },
  {
    id: "mar-07-pm",
    label: "3/7 (Sun) PM",
    displayDate: "3月7日 (Sun)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月7日 (Sun) PM (14:00-18:00)",
    weekend: 1,
    weekendTitle: "Weekend 1",
    weekendSubtitle: "3月6日 – 3月7日",
  },
  {
    id: "mar-13-am",
    label: "3/13 (Sat) AM",
    displayDate: "3月13日 (Sat)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月13日 (Sat) AM (10:00-13:00)",
    weekend: 2,
    weekendTitle: "Weekend 2",
    weekendSubtitle: "3月13日 – 3月14日",
  },
  {
    id: "mar-13-pm",
    label: "3/13 (Sat) PM",
    displayDate: "3月13日 (Sat)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月13日 (Sat) PM (14:00-18:00)",
    weekend: 2,
    weekendTitle: "Weekend 2",
    weekendSubtitle: "3月13日 – 3月14日",
  },
  {
    id: "mar-14-am",
    label: "3/14 (Sun) AM",
    displayDate: "3月14日 (Sun)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月14日 (Sun) AM (10:00-13:00)",
    weekend: 2,
    weekendTitle: "Weekend 2",
    weekendSubtitle: "3月13日 – 3月14日",
  },
  {
    id: "mar-14-pm",
    label: "3/14 (Sun) PM",
    displayDate: "3月14日 (Sun)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月14日 (Sun) PM (14:00-18:00)",
    weekend: 2,
    weekendTitle: "Weekend 2",
    weekendSubtitle: "3月13日 – 3月14日",
  },
  {
    id: "mar-20-am",
    label: "3/20 (Sat) AM",
    displayDate: "3月20日 (Sat)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月20日 (Sat) AM (10:00-13:00)",
    weekend: 3,
    weekendTitle: "Weekend 3",
    weekendSubtitle: "3月20日 – 3月21日",
  },
  {
    id: "mar-20-pm",
    label: "3/20 (Sat) PM",
    displayDate: "3月20日 (Sat)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月20日 (Sat) PM (14:00-18:00)",
    weekend: 3,
    weekendTitle: "Weekend 3",
    weekendSubtitle: "3月20日 – 3月21日",
  },
  {
    id: "mar-21-am",
    label: "3/21 (Sun) AM",
    displayDate: "3月21日 (Sun)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月21日 (Sun) AM (10:00-13:00)",
    weekend: 3,
    weekendTitle: "Weekend 3",
    weekendSubtitle: "3月20日 – 3月21日",
  },
  {
    id: "mar-21-pm",
    label: "3/21 (Sun) PM",
    displayDate: "3月21日 (Sun)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月21日 (Sun) PM (14:00-18:00)",
    weekend: 3,
    weekendTitle: "Weekend 3",
    weekendSubtitle: "3月20日 – 3月21日",
  },
  {
    id: "mar-27-am",
    label: "3/27 (Sat) AM",
    displayDate: "3月27日 (Sat)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月27日 (Sat) AM (10:00-13:00)",
    weekend: 4,
    weekendTitle: "Weekend 4",
    weekendSubtitle: "3月27日 – 3月28日",
  },
  {
    id: "mar-27-pm",
    label: "3/27 (Sat) PM",
    displayDate: "3月27日 (Sat)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月27日 (Sat) PM (14:00-18:00)",
    weekend: 4,
    weekendTitle: "Weekend 4",
    weekendSubtitle: "3月27日 – 3月28日",
  },
  {
    id: "mar-28-am",
    label: "3/28 (Sun) AM",
    displayDate: "3月28日 (Sun)",
    period: "AM",
    timeRange: "10:00–13:00",
    fullLabel: "3月28日 (Sun) AM (10:00-13:00)",
    weekend: 4,
    weekendTitle: "Weekend 4",
    weekendSubtitle: "3月27日 – 3月28日",
  },
  {
    id: "mar-28-pm",
    label: "3/28 (Sun) PM",
    displayDate: "3月28日 (Sun)",
    period: "PM",
    timeRange: "14:00–18:00",
    fullLabel: "3月28日 (Sun) PM (14:00-18:00)",
    weekend: 4,
    weekendTitle: "Weekend 4",
    weekendSubtitle: "3月27日 – 3月28日",
  },
];

export const SLOT_LABELS: string[] = FINAL_PITCHING_SLOTS.map((slot) => slot.label);

export const SLOT_BY_LABEL = new Map<string, FinalPitchingSlot>(
  FINAL_PITCHING_SLOTS.map((slot) => [slot.label, slot])
);

export const WEEKEND_GROUPS: Array<{
  weekend: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  slots: FinalPitchingSlot[];
}> = ([1, 2, 3, 4] as const).map((weekend) => {
  const slots = FINAL_PITCHING_SLOTS.filter((slot) => slot.weekend === weekend);
  return {
    weekend,
    title: slots[0].weekendTitle,
    subtitle: slots[0].weekendSubtitle,
    slots,
  };
});

export const NOTION_OPTION_PREFERRED = "⭐ Preferred";
export const NOTION_OPTION_AVAILABLE = "✅ Available";

export function sortSlotsChronologically(labels: string[]): string[] {
  const unique = new Set(labels.filter((label) => SLOT_BY_LABEL.has(label)));
  return SLOT_LABELS.filter((label) => unique.has(label));
}

export function getFinalPitchingDeadline(): string {
  const configured = process.env.FINAL_PITCHING_DEADLINE?.trim();
  if (configured && Number.isFinite(Date.parse(configured))) {
    return configured;
  }
  return DEFAULT_FINAL_PITCHING_DEADLINE;
}

export function isFinalPitchingClosed(nowMs = Date.now(), deadlineIso = getFinalPitchingDeadline()): boolean {
  const deadlineMs = Date.parse(deadlineIso);
  if (!Number.isFinite(deadlineMs)) return false;
  return nowMs > deadlineMs;
}

export function formatHongKongDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("zh-HK", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}
