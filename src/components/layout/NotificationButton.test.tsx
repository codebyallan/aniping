import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationButton } from "@/components/layout/NotificationButton";
import { setLanguage, ui } from "@/i18n";

describe("NotificationButton", () => {
  beforeEach(() => {
    setLanguage("en-US");
  });

  it("announces translated unread counts and opens the notifications page", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(
      <NotificationButton unreadCount={1} active onClick={onClick} />,
    );

    const button = screen.getByRole("button", { name: ui.nav.notificationsButtonLabel(1) });
    expect(button).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("status", { name: ui.nav.unreadCount(1) })).toHaveTextContent("1");
    expect(button).toHaveClass("focus-visible:ring-2");

    act(() => {
      setLanguage("pt-BR");
    });
    expect(
      screen.getByRole("button", { name: "Notificações, 1 notificação não lida" }),
    ).toBeInTheDocument();

    rerender(<NotificationButton unreadCount={2} active={false} onClick={onClick} />);
    const increasedBadge = screen.getByRole("status", { name: ui.nav.unreadCount(2) });
    expect(increasedBadge).toHaveTextContent("2");
    expect(increasedBadge).toHaveClass("animate-badge-pop");
    expect(
      screen.getByRole("button", { name: "Notificações, 2 notificações não lidas" }),
    ).not.toHaveAttribute("aria-current");

    await user.click(screen.getByRole("button", { name: ui.nav.notificationsButtonLabel(2) }));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(<NotificationButton unreadCount={0} active={false} onClick={onClick} />);
    expect(screen.getByRole("button", { name: "Notificações" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
