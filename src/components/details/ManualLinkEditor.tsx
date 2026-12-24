import { Loader2, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/i18n";
import { isSafeHttpsUrl } from "@/services/url";
import type { ManualWatchLink } from "@/types/domain";

interface ManualLinkEditorProps {
  initialUrl: string | null;
  initialLabel: string | null;
  onSave: (link: ManualWatchLink | null) => Promise<void>;
}

/**
 * Editor for the anime's manual watch link. The parent remounts this component
 * with a new `key` whenever the stored link changes, so the drafts start from
 * the persisted value without an effect.
 */
export function ManualLinkEditor({ initialUrl, initialLabel, onSave }: ManualLinkEditorProps) {
  const nameId = useId();
  const urlId = useId();
  const errorId = useId();
  const [draftLabel, setDraftLabel] = useState(initialLabel ?? "");
  const [draftUrl, setDraftUrl] = useState(initialUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function persist(link: ManualWatchLink | null): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await onSave(link);
      toast.success(link === null ? ui.details.manualLinkRemoved : ui.details.manualLinkSaved);
    } catch (cause: unknown) {
      console.error("Failed to save manual watch link", cause);
      toast.error(ui.details.manualLinkSaveError);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const candidate = draftUrl.trim();
    if (!isSafeHttpsUrl(candidate)) {
      setError(ui.details.manualLinkInvalid);
      return;
    }
    const label = draftLabel.trim();
    void persist({ url: candidate, label: label.length > 0 ? label : null });
  }

  return (
    <section className="mt-6 border-t border-white/[0.06] pt-5">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {ui.details.manualLinkTitle}
      </h3>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{ui.details.manualLinkDescription}</p>

      <form
        className="mt-3 space-y-3"
        onSubmit={(event) => {
          handleSubmit(event);
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor={nameId} className="text-xs text-muted-foreground">
            {ui.details.manualLinkNameLabel}
          </Label>
          <Input
            id={nameId}
            type="text"
            autoComplete="off"
            maxLength={80}
            placeholder={ui.details.manualLinkNamePlaceholder}
            value={draftLabel}
            disabled={busy}
            onChange={(event) => {
              setDraftLabel(event.target.value);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={urlId} className="text-xs text-muted-foreground">
            {ui.details.manualLinkLabel}
          </Label>
          <div className="flex gap-2">
            <Input
              id={urlId}
              type="text"
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              maxLength={2048}
              placeholder={ui.details.manualLinkPlaceholder}
              value={draftUrl}
              disabled={busy}
              aria-invalid={error !== null}
              aria-describedby={error !== null ? errorId : undefined}
              onChange={(event) => {
                setDraftUrl(event.target.value);
                setError(null);
              }}
            />
            <Button type="submit" size="default" disabled={busy} aria-busy={busy} className="shrink-0">
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
              {ui.details.manualLinkSave}
            </Button>
          </div>
        </div>
        {error !== null ? (
          <p id={errorId} role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </form>

      {initialUrl !== null ? (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {initialLabel !== null ? (
              <p className="truncate text-xs font-medium text-foreground">{initialLabel}</p>
            ) : null}
            <p className="truncate text-xs text-muted-foreground" title={initialUrl}>
              {initialUrl}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            onClick={() => {
              void persist(null);
            }}
          >
            <Trash2 aria-hidden="true" />
            {ui.details.manualLinkRemove}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
