import type { Metadata } from "next";
import { YearGroupCountsView } from "@/components/admin/Reports/YearGroupCountsView";

export const metadata: Metadata = {
  title: "By year group - Nevo",
};

// D09d Year Group Counts (S122), under Reports. Counts of children by year
// group only - no child is named, and a year group under five is withheld.
export default function YearGroupCountsPage() {
  return <YearGroupCountsView />;
}
