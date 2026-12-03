import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { JobFitAnalyzer } from "@/components/analysis/JobFitAnalyzer";

export default async function AnalyzePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return <JobFitAnalyzer />;
}
