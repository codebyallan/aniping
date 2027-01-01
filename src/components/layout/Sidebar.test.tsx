import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Sidebar } from "@/components/layout/Sidebar";
import { setLanguage, ui } from "@/i18n";

const SIDEBAR_COLLAPSED_KEY = "aniping:sidebar-collapsed";

describe("Sidebar", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setLanguage("en-US");
  });

  afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    setLanguage("en-US");
  });

  it("uses the selected language at startup and when it changes", () => {
    setLanguage("pt-BR");
    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={4}
      />,
    );

    expect(screen.getByRole("button", { name: "Início" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acompanhando" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agenda" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descobrir" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Concluídos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notificações/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configurações" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Atualizações" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recolher menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    act(() => {
      setLanguage("en-US");
    });

    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Following" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Schedule" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discover" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Completed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Updates" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    const navLabels = screen
      .getAllByRole("button")
      .map((button) => button.textContent?.trim() ?? "");
    expect(navLabels.indexOf("Discover")).toBe(navLabels.indexOf("Search") + 1);
  });


  it("pops the unread badge when the count rises without restarting on unrelated rerenders", () => {
    const { rerender } = render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={1}
      />,
    );
    const initialBadge = screen.getByRole("status", { name: ui.nav.unreadCount(1) });
    expect(initialBadge).not.toHaveClass("animate-badge-pop");

    rerender(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={2}
      />,
    );
    const risenBadge = screen.getByRole("status", { name: ui.nav.unreadCount(2) });
    expect(risenBadge).toHaveClass("animate-badge-pop");
    expect(risenBadge).not.toBe(initialBadge);

    rerender(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={2}
      />,
    );
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(2) })).toBe(risenBadge);

    rerender(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={1}
      />,
    );
    const loweredBadge = screen.getByRole("status", { name: ui.nav.unreadCount(1) });
    expect(loweredBadge).toBe(risenBadge);
  });

  it("collapses and expands with the logo toggle button and persists the state", async () => {
    const user = userEvent.setup();
    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={3}
      />,
    );

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "expanded");
    const tagline = screen.getByText(ui.app.tagline);
    const brandTextBlock = tagline.parentElement;
    const footerText = screen.getByText(ui.sidebar.footer(null));
    const footerWrapper = footerText.parentElement;
    expect(brandTextBlock).not.toBeNull();
    expect(brandTextBlock).not.toHaveAttribute("aria-hidden", "true");
    expect(brandTextBlock).toHaveClass("w-[155px]", "shrink-0", "opacity-100", "motion-reduce:transition-none");
    expect(footerWrapper).not.toBeNull();
    expect(footerWrapper).not.toHaveAttribute("aria-hidden", "true");
    expect(footerWrapper).toHaveClass("min-w-0", "flex-1", "overflow-hidden", "opacity-100", "motion-reduce:transition-none");
    expect(footerText).toHaveClass("whitespace-nowrap");
    expect(screen.getAllByRole("button")).toHaveLength(10);

    const collapseButton = screen.getByRole("button", { name: ui.sidebar.collapse });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");
    expect(collapseButton).toHaveAttribute("aria-controls", screen.getByRole("navigation").id);
    const expandedHeader = collapseButton.parentElement;
    const expandedHeaderClass = expandedHeader?.className;
    expect(expandedHeader).toHaveClass("h-24", "shrink-0", "overflow-hidden");
    expect(collapseButton.querySelectorAll("svg")).toHaveLength(1);
    expect(collapseButton.querySelector('img[src="/app-icon.svg"]')).not.toBeNull();
    expect(collapseButton.querySelector("svg.lucide-panel-left-close")).not.toBeNull();
    for (const icon of collapseButton.querySelectorAll("img, svg")) {
      expect(icon).toHaveClass("motion-opacity", "motion-reduce:transition-none");
    }

    await user.hover(collapseButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.sidebar.collapse);
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-side", "bottom");
    await user.unhover(collapseButton);

    await user.click(collapseButton);

    expect(aside).toHaveAttribute("data-state", "collapsed");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("true");
    expect(screen.getAllByRole("button")).toHaveLength(10);
    expect(screen.getByText(ui.app.tagline)).toBe(tagline);
    expect(brandTextBlock).toHaveAttribute("aria-hidden", "true");
    expect(brandTextBlock).toHaveClass("opacity-0", "pointer-events-none");
    expect(screen.getByText(ui.sidebar.footer(null))).toBe(footerText);
    expect(footerWrapper).toHaveAttribute("aria-hidden", "true");
    expect(footerWrapper).toHaveClass("opacity-0", "pointer-events-none");
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(3) })).toBeVisible();
    expect(screen.getByRole("button", { name: ui.nav.home })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.following })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.schedule })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.search })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.discover })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.completed })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ui.nav.updates })).not.toBeInTheDocument();
    const collapsedSettingsButton = screen.getByRole("button", { name: ui.nav.settings });
    expect(collapsedSettingsButton).toBeVisible();
    await user.hover(collapsedSettingsButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.nav.settings);
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-side", "right");
    await user.unhover(collapsedSettingsButton);

    const expandButton = screen.getByRole("button", { name: ui.sidebar.expand });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    expect(expandButton.parentElement?.className).toBe(expandedHeaderClass);
    expect(expandButton.querySelectorAll("svg")).toHaveLength(1);
    expect(expandButton.querySelector('img[src="/app-icon.svg"]')).not.toBeNull();
    expect(expandButton.querySelector("svg.lucide-panel-left-open")).not.toBeNull();

    await user.click(expandButton);

    expect(aside).toHaveAttribute("data-state", "expanded");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("false");
    expect(screen.getByText(ui.app.tagline)).toBe(tagline);
    expect(brandTextBlock).not.toHaveAttribute("aria-hidden", "true");
    expect(brandTextBlock).toHaveClass("opacity-100");
    expect(screen.getByText(ui.sidebar.footer(null))).toBe(footerText);
    expect(footerWrapper).not.toHaveAttribute("aria-hidden", "true");
    expect(footerWrapper).toHaveClass("opacity-100");
  });

  it("shows crossfade and reduced-motion classes and supports focus tooltip on the logo button", () => {
    setLanguage("pt-BR");
    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
      />,
    );

    const toggleButton = screen.getByRole("button", { name: "Recolher menu" });
    const appIcon = toggleButton.querySelector('img[src="/app-icon.svg"]');
    const actionIcon = toggleButton.querySelector("svg");
    expect(toggleButton).toHaveClass(
      "cursor-pointer",
      "focus-visible:ring-2",
      "focus-visible:ring-ring",
      "motion-control",
      "motion-press",
      "motion-reduce:transition-none",
    );
    expect(appIcon).toHaveClass(
      "motion-opacity",
      "group-hover:opacity-0",
      "group-focus-visible:opacity-0",
      "motion-reduce:transition-none",
    );
    expect(actionIcon).toHaveClass(
      "opacity-0",
      "motion-opacity",
      "group-hover:opacity-100",
      "group-focus-visible:opacity-100",
      "motion-reduce:transition-none",
    );

    fireEvent.focus(toggleButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Recolher menu");
    expect(toggleButton).toHaveAttribute("aria-describedby", screen.getByRole("tooltip").id);

    fireEvent.keyDown(toggleButton, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("toggles with Ctrl+B and ignores modified or repeated shortcuts", () => {
    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
      />,
    );

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "expanded");

    fireEvent.keyDown(window, { key: "b", ctrlKey: true, shiftKey: true });
    expect(aside).toHaveAttribute("data-state", "expanded");

    fireEvent.keyDown(window, { key: "b", ctrlKey: true, repeat: true });
    expect(aside).toHaveAttribute("data-state", "expanded");

    fireEvent.keyDown(window, { key: "b", ctrlKey: true });
    expect(aside).toHaveAttribute("data-state", "collapsed");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("true");

    fireEvent.keyDown(window, { key: "B", ctrlKey: true });
    expect(aside).toHaveAttribute("data-state", "expanded");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("false");
  });

  it("restores the collapsed state from localStorage and shows tooltips on hover and focus", async () => {
    const user = userEvent.setup();
    window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, "true");
    render(
      <Sidebar
        currentPage="search"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={2}
      />,
    );

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "collapsed");
    const expandButton = screen.getByRole("button", { name: ui.sidebar.expand });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(ui.app.tagline).parentElement).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText(ui.sidebar.footer(null)).parentElement).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(2) })).toBeVisible();

    await user.hover(expandButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.sidebar.expand);
    expect(screen.getByRole("tooltip")).toHaveAttribute("data-side", "right");
    await user.unhover(expandButton);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    const searchButton = screen.getByRole("button", { name: ui.nav.search });
    await user.hover(searchButton);

    const tooltip = screen.getByRole("tooltip");
    expect(tooltip).toHaveTextContent(ui.nav.search);
    expect(searchButton).toHaveAttribute("aria-describedby", tooltip.id);

    await user.unhover(searchButton);
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    fireEvent.focus(searchButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.nav.search);

    fireEvent.keyDown(searchButton, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows the runtime version and marks Settings when an update is available", () => {
    const { rerender } = render(
      <Sidebar
        currentPage="settings"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
        version="0.2.2"
        hasUpdate
      />,
    );

    expect(screen.getByText(ui.sidebar.footer("0.2.2"))).toBeInTheDocument();
    const settingsButton = screen.getByRole("button", { name: ui.nav.settingsUpdateAvailable });
    expect(settingsButton).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("status", { name: ui.nav.updateAvailable })).toBeInTheDocument();

    rerender(
      <Sidebar
        currentPage="settings"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
        version="0.2.2"
      />,
    );
    expect(screen.getByRole("button", { name: ui.nav.settings })).toBeInTheDocument();
    expect(screen.queryByRole("status", { name: ui.nav.updateAvailable })).not.toBeInTheDocument();
  });

  it("opens Settings from the footer gear", async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    render(
      <Sidebar
        currentPage="home"
        onNavigate={onNavigate}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
      />,
    );

    await user.click(screen.getByRole("button", { name: ui.nav.settings }));
    expect(onNavigate).toHaveBeenCalledWith("settings");
  });

  it("handles localStorage errors gracefully", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage full");
    });

    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={() => undefined}
        unreadCount={0}
      />,
    );

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "expanded");

    await user.click(screen.getByRole("button", { name: ui.sidebar.collapse }));
    expect(aside).toHaveAttribute("data-state", "collapsed");
  });

  it("renders the quick search button with the Ctrl+K shortcut and opens it on click", async () => {
    const user = userEvent.setup();
    const onOpenQuickSearch = vi.fn();
    render(
      <Sidebar
        currentPage="home"
        onNavigate={() => undefined}
        onOpenQuickSearch={onOpenQuickSearch}
        unreadCount={0}
      />,
    );

    const quickSearchButton = screen.getByRole("button", {
      name: `${ui.sidebar.quickSearch} (${ui.sidebar.quickSearchShortcut})`,
    });
    expect(quickSearchButton).toHaveTextContent(ui.sidebar.quickSearchShortcut);
    expect(quickSearchButton).toHaveAttribute("aria-keyshortcuts", "Control+K");

    await user.click(quickSearchButton);
    expect(onOpenQuickSearch).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: ui.sidebar.collapse }));
    const collapsedButton = screen.getByRole("button", { name: ui.sidebar.quickSearchTooltip });
    await user.hover(collapsedButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent(ui.sidebar.quickSearchTooltip);
  });
});
