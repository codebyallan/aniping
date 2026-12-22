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
    render(<Sidebar currentPage="home" onNavigate={() => undefined} unreadCount={4} />);

    expect(screen.getByRole("button", { name: "Início" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notificações/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configurações" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Recolher barra lateral" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );

    act(() => {
      setLanguage("en-US");
    });

    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });

  it("collapses and expands with the header toggle button and persists the state", async () => {
    const user = userEvent.setup();
    render(<Sidebar currentPage="home" onNavigate={() => undefined} unreadCount={3} />);

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "expanded");
    expect(screen.getByText(ui.app.tagline)).toBeInTheDocument();
    expect(screen.getByText(ui.sidebar.footer)).toBeInTheDocument();

    const collapseButton = screen.getByRole("button", { name: ui.sidebar.collapse });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");

    await user.click(collapseButton);

    expect(aside).toHaveAttribute("data-state", "collapsed");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("true");
    expect(screen.queryByText(ui.app.tagline)).not.toBeInTheDocument();
    expect(screen.queryByText(ui.sidebar.footer)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(3) })).toBeVisible();
    expect(screen.getByRole("button", { name: ui.nav.home })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.search })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.settings })).toBeInTheDocument();

    const expandButton = screen.getByRole("button", { name: ui.sidebar.expand });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");

    await user.click(expandButton);

    expect(aside).toHaveAttribute("data-state", "expanded");
    expect(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY)).toBe("false");
    expect(screen.getByText(ui.app.tagline)).toBeInTheDocument();
    expect(screen.getByText(ui.sidebar.footer)).toBeInTheDocument();
  });

  it("toggles with Ctrl+B and ignores modified or repeated shortcuts", () => {
    render(<Sidebar currentPage="home" onNavigate={() => undefined} unreadCount={0} />);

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
    render(<Sidebar currentPage="search" onNavigate={() => undefined} unreadCount={2} />);

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "collapsed");
    expect(screen.getByRole("button", { name: ui.sidebar.expand })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.queryByText(ui.app.tagline)).not.toBeInTheDocument();
    expect(screen.queryByText(ui.sidebar.footer)).not.toBeInTheDocument();
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(2) })).toBeVisible();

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

  it("handles localStorage errors gracefully", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage full");
    });

    render(<Sidebar currentPage="home" onNavigate={() => undefined} unreadCount={0} />);

    const aside = screen.getByRole("complementary");
    expect(aside).toHaveAttribute("data-state", "expanded");

    await user.click(screen.getByRole("button", { name: ui.sidebar.collapse }));
    expect(aside).toHaveAttribute("data-state", "collapsed");
  });
});
