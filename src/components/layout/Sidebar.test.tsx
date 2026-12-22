import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Sidebar } from "@/components/layout/Sidebar";
import { setLanguage } from "@/i18n";

describe("Sidebar", () => {
  afterEach(() => {
    setLanguage("en-US");
  });

  it("uses the selected language at startup and when it changes", () => {
    setLanguage("pt-BR");
    render(<Sidebar currentPage="home" onNavigate={() => undefined} unreadCount={4} />);

    expect(screen.getByRole("button", { name: "Início" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notificações/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Configurações" })).toBeInTheDocument();

    act(() => {
      setLanguage("en-US");
    });

    expect(screen.getByRole("button", { name: "Home" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Notifications/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });
});
