import { Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/** The violet label beside a Premium member's name (users.plan = 'premium'). Achievement badges keep their own colours. */
export function PremiumBadge({ className }: { className?: string }) {
  return (
    <Badge className={cn("bg-premium text-premium-foreground", className)}>
      <Sparkles aria-hidden /> Premium
    </Badge>
  );
}
