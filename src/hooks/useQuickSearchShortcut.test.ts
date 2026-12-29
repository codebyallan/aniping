import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useQuickSearchShortcut } from "@/hooks/useQuickSearchShortcut";

describe("useQuickSearchShortcut", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("toggles open with Ctrl+K and ignores modified, repeated, or Ctrl+B events", () => {
    const { result } = renderHook(() => useQuickSearchShortcut());
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, shiftKey: true });
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, altKey: true });
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true, repeat: true });
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(result.current.open).toBe(false);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(result.current.open).toBe(true);

    fireEvent.keyDown(window, { key: "K", ctrlKey: true });
    expect(result.current.open).toBe(false);
  });

  it("does not open when blocked or when another dialog is present", () => {
    const { result, rerender } = renderHook(
      ({ blocked }) => useQuickSearchShortcut({ blocked }),
      { initialProps: { blocked: true } },
    );

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(result.current.open).toBe(false);

    rerender({ blocked: false });
    const otherDialog = document.createElement("div");
    otherDialog.setAttribute("role", "dialog");
    document.body.appendChild(otherDialog);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(result.current.open).toBe(false);

    otherDialog.remove();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(result.current.open).toBe(true);
  });

  it("restores focus to the previously focused element unless suppressed", () => {
    const trigger = document.createElement("button");
    trigger.textContent = "Focus target";
    document.body.appendChild(trigger);
    trigger.focus();

    const { result } = renderHook(() => useQuickSearchShortcut());
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(result.current.open).toBe(true);

    trigger.blur();
    expect(document.activeElement).not.toBe(trigger);

    const closeEvent = new Event("closeAutoFocus", { cancelable: true });
    act(() => {
      result.current.handleCloseAutoFocus(closeEvent);
    });
    expect(closeEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(trigger);

    // When suppressed (e.g. opening details sheet), focus is not forced back.
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    trigger.blur();
    const suppressedEvent = new Event("closeAutoFocus", { cancelable: true });
    act(() => {
      result.current.suppressNextFocusRestore();
      result.current.handleCloseAutoFocus(suppressedEvent);
    });
    expect(suppressedEvent.defaultPrevented).toBe(true);
    expect(document.activeElement).not.toBe(trigger);
  });
});
