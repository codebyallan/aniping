import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ui } from "@/i18n";

interface PaginationControlsProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

export function PaginationControls({
  page,
  pageSize,
  totalItems,
  onPageChange,
}: PaginationControlsProps) {
  const pageCount = Math.ceil(totalItems / pageSize);
  if (pageCount <= 1) {
    return null;
  }

  const firstItem = (page - 1) * pageSize + 1;
  const lastItem = Math.min(page * pageSize, totalItems);

  return (
    <nav
      aria-label={ui.pagination.navigation}
      className="mt-5 flex flex-wrap items-center justify-between gap-3"
    >
      <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
        {ui.pagination.range(firstItem, lastItem, totalItems)}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={ui.pagination.previous}
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft aria-hidden="true" />
          {ui.pagination.previous}
        </Button>
        <span aria-live="polite" className="min-w-[5rem] text-center text-xs text-muted-foreground">
          {ui.pagination.page(page, pageCount)}
        </span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label={ui.pagination.next}
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          {ui.pagination.next}
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}
