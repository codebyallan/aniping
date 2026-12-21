import { Loader2, Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ui } from "@/i18n";
import { isSafeHttpsUrl } from "@/services/url";

interface ManualLinkEditorProps {
  initialUrl: string | null;
  onSave: (url: string | null) => Promise<void>;
}

/**
 * Editor for the anime's manual watch link. The parent remounts this component
 * with a new `key` whenever the stored link changes, so the draft starts from
 * the persisted value without an effect.
 */
export function ManualLinkEditor({ initialUrl, onSave }: ManualLinkEditorProps) {
  const inputId = useId();
  const errorId = useId();
  const [draft, setDraft] = useState(initialUrl ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function persist(url: string | null): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await onSave(url);
      toast.success(url === null ? ui.details.manualLinkRemoved : ui.details.manualLinkSaved);
    } catch (cause: unknown) {
      console.error("Failed to save manual watch link", cause);
      toast.error(ui.details.manualLinkSaveError);
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    const candidate = draft.trim();
    if (!isSafeHttpsUrl(candidate)) {
      setError(ui.details.manualLinkInvalid);
      return;
    }
    void persist(candidate);
  }

  return (
    <section className="mt-6 border-t border-white/[0.06] pt-5">
      <h3 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {ui.details.manualLinkTitle}
      </h3>
      <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{ui.details.manualLinkDescription}</p>

      <form
        className="mt-3 space-y-2"
        onSubmit={(event) => {
          handleSubmit(event);
        }}
      >
        <Label htmlFor={inputId} className="text-xs text-muted-foreground">
          {ui.details.manualLinkLabel}
        </Label>
        <div className="flex gap-2">
          <Input
            id={inputId}
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            maxLength={2048}
            placeholder={ui.details.manualLinkPlaceholder}
            value={draft}
            disabled={busy}
            aria-invalid={error !== null}
            aria-describedby={error !== null ? errorId : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              setError(null);
            }}
          />
          <Button type="submit" size="default" disabled={busy} aria-busy={busy} className="shrink-0">
            {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
            {ui.details.manualLinkSave}
          </Button>
        </div>
        {error !== null ? (
          <p id={errorId} role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </form>

      {initialUrl !== null ? (
        <div className="mt-2.5 flex items-center justify-between gap-3">
          <p className="min-w-0 truncate text-xs text-muted-foreground" title={initialUrl}>
            {initialUrl}
          </p>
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
