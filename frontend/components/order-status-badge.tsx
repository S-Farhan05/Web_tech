import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/lib/types";

const STATUS_STYLES: Record<OrderStatus, { label: string; className: string }> = {
  pending: {
    label: "Pending",
    className: "border-transparent bg-status-pending-bg text-status-pending-fg",
  },
  completed: {
    label: "Completed",
    className: "border-transparent bg-status-completed-bg text-status-completed-fg",
  },
  cancelled: {
    label: "Cancelled",
    className: "border-transparent bg-status-cancelled-bg text-status-cancelled-fg",
  },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const config = STATUS_STYLES[status];
  return (
    <Badge variant="outline" className={config.className}>
      {config.label}
    </Badge>
  );
}
