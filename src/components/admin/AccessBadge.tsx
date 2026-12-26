import { Badge } from "@/components/ui/Badge";

/** What a learner may open while payments are on: paid, free because they joined early, or the free previews only. */
export function AccessBadge({ paid, earlyAccess }: { paid: boolean; earlyAccess: boolean }) {
  if (paid) return <Badge tone="success">Full Access</Badge>;
  if (earlyAccess) return <Badge tone="success">Early Access</Badge>;
  return <Badge>Free</Badge>;
}
