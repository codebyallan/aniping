import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import App from "@/App";
import { ui } from "@/i18n/pt-BR";

describe("App shell", () => {
  it("renders the sidebar and navigates between pages", async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByRole("navigation", { name: ui.nav.ariaLabel })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.search }));
    expect(screen.getByRole("heading", { level: 1, name: ui.pages.search.title })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: ui.nav.search })).toHaveAttribute("aria-current", "page");

    await user.click(screen.getByRole("button", { name: ui.nav.settings }));
    expect(screen.getByRole("heading", { level: 1, name: ui.pages.settings.title })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ui.nav.home }));
    expect(screen.getByRole("heading", { level: 1, name: ui.pages.home.title })).toBeInTheDocument();
  });
});
