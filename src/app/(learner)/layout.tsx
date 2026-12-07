import { LearnerShell } from "@/components/shell/LearnerShell";
import { getViewer } from "@/lib/access";

export default async function LearnerLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  return <LearnerShell viewer={viewer}>{children}</LearnerShell>;
}
