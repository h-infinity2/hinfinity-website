import type { Metadata } from "next";
import { FinalPitchingForm } from "./final-pitching-form";

export const metadata: Metadata = {
  title: "Cohort 02｜Final Pitching 時段調查",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function FinalPitchingPage() {
  return <FinalPitchingForm />;
}
