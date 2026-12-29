import { useCallback, useEffect, useRef, useState } from "react";

interface QuickSearchShortcutOptions {
  /** True when another modal/sheet (e.g. anime details) is open. */
  blocked?: boolean;
}

export interface QuickSearchShortcutController {
  open: boolean;
  setOpen: (nextOpen: boolean) => void;
  openPalette: () => void;
  closePalette: () => void;
  /** Call when closing the palette in order to open another modal/sheet. */
  suppressNextFocusRestore: () => void;
  /** Pass to DialogContent's onCloseAutoFocus to restore focus where it was. */
  handleCloseAutoFocus: (event: Event) => void;
}

function hasOtherOpenDialog(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"]') !== null;
}

/**
 * Global Ctrl+K shortcut for toggling the quick search palette without
 * conflicting with Ctrl+B or opening over another dialog.
 */
export function useQuickSearchShortcut({
  blocked = false,
}: QuickSearchShortcutOptions = {}): QuickSearchShortcutController {
  const [open, setOpenState] = useState(false);
  const openRef = useRef(open);
  const blockedRef = useRef(blocked);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const suppressFocusRestoreRef = useRef(false);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  useEffect(() => {
    blockedRef.current = blocked;
  }, [blocked]);

  const captureFocus = useCallback(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    suppressFocusRestoreRef.current = false;
  }, []);

  const openPalette = useCallback(() => {
    if (blockedRef.current || (!openRef.current && hasOtherOpenDialog())) {
      return;
    }
    captureFocus();
    setOpenState(true);
  }, [captureFocus]);

  const closePalette = useCallback(() => {
    setOpenState(false);
  }, []);

  const setOpen = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        openPalette();
      } else {
        setOpenState(false);
      }
    },
    [openPalette],
  );

  const suppressNextFocusRestore = useCallback(() => {
    suppressFocusRestoreRef.current = true;
  }, []);

  const handleCloseAutoFocus = useCallback((event: Event) => {
    if (suppressFocusRestoreRef.current) {
      suppressFocusRestoreRef.current = false;
      previousFocusRef.current = null;
      event.preventDefault();
      return;
    }
    const target = previousFocusRef.current;
    previousFocusRef.current = null;
    if (target?.isConnected) {
      event.preventDefault();
      target.focus();
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        !event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== "k"
      ) {
        return;
      }

      if (openRef.current) {
        event.preventDefault();
        setOpenState(false);
        return;
      }

      if (blockedRef.current || hasOtherOpenDialog()) {
        return;
      }

      if (event.target instanceof HTMLElement && event.target.isContentEditable) {
        return;
      }

      event.preventDefault();
      captureFocus();
      setOpenState(true);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [captureFocus]);

  return {
    open,
    setOpen,
    openPalette,
    closePalette,
    suppressNextFocusRestore,
    handleCloseAutoFocus,
  };
}
