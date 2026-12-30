import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ReleaseNotesMarkdown } from "@/components/updates/ReleaseNotesMarkdown";

describe("ReleaseNotesMarkdown", () => {
  it("renders headings, lists, emphasis, inline code, code blocks, and https links", async () => {
    const user = userEvent.setup();
    const onOpenLink = vi.fn();
    const notes = [
      "### Added",
      "",
      "- Add **bold** and *italic* notes with `inline-code`",
      "  - Nested bullet item",
      "",
      "1. First step",
      "2. Second step",
      "",
      "```ts",
      "const version = '0.5.0';",
      "```",
      "",
      "See the [release notes](https://github.com/codebyallan/aniping/releases).",
    ].join("\n");

    const { container } = render(
      <ReleaseNotesMarkdown notes={notes} onOpenLink={onOpenLink} />,
    );

    expect(screen.getByRole("heading", { level: 3, name: "Added" })).toBeInTheDocument();

    const bold = screen.getByText("bold");
    expect(bold.tagName).toBe("STRONG");

    const italic = screen.getByText("italic");
    expect(italic.tagName).toBe("EM");

    const inlineCode = screen.getByText("inline-code");
    expect(inlineCode.tagName).toBe("CODE");
    expect(inlineCode.closest("pre")).toBeNull();

    expect(screen.getByText("Nested bullet item").closest("ul")).not.toBeNull();
    expect(screen.getByText("First step").closest("ol")).not.toBeNull();
    expect(screen.getByText("Second step").closest("ol")).not.toBeNull();

    const pre = container.querySelector("pre");
    expect(pre).not.toBeNull();
    expect(pre).toHaveClass("overflow-x-auto");
    expect(pre?.querySelector("code")).toHaveTextContent("const version = '0.5.0';");

    const link = screen.getByRole("link", { name: "release notes" });
    expect(link).toHaveAttribute("href", "https://github.com/codebyallan/aniping/releases");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute(
      "title",
      "https://github.com/codebyallan/aniping/releases",
    );

    const clickEvent = new MouseEvent("click", { bubbles: true, cancelable: true });
    const notCancelled = link.dispatchEvent(clickEvent);
    expect(notCancelled).toBe(false);
    expect(onOpenLink).toHaveBeenCalledWith(
      "https://github.com/codebyallan/aniping/releases",
    );

    onOpenLink.mockClear();
    await user.click(link);
    expect(onOpenLink).toHaveBeenCalledWith(
      "https://github.com/codebyallan/aniping/releases",
    );

    onOpenLink.mockClear();
    const auxClick = new MouseEvent("auxclick", {
      bubbles: true,
      cancelable: true,
      button: 1,
    });
    const auxNotCancelled = link.dispatchEvent(auxClick);
    expect(auxNotCancelled).toBe(false);
    expect(onOpenLink).toHaveBeenCalledWith(
      "https://github.com/codebyallan/aniping/releases",
    );

    onOpenLink.mockClear();
    fireEvent(
      link,
      new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }),
    );
    expect(onOpenLink).not.toHaveBeenCalled();
  });

  it("ignores raw HTML and markdown images", () => {
    const onOpenLink = vi.fn();
    const notes = [
      "Safe text.",
      "",
      "<script>alert(1)</script>",
      '<img src="https://evil.example/raw.png" onerror="alert(1)" />',
      '<div onclick="alert(1)">injected html</div>',
      '<a href="https://evil.example">raw anchor</a>',
      '<iframe src="https://evil.example/frame"></iframe>',
      "",
      "![tracker](https://evil.example/pixel.png)",
    ].join("\n");

    const { container } = render(
      <ReleaseNotesMarkdown notes={notes} onOpenLink={onOpenLink} />,
    );

    expect(screen.getByText("Safe text.")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).not.toContain("<script>");
    expect(container.textContent).not.toContain("<img");
    expect(container.textContent).not.toContain("injected html");
    expect(container.textContent).not.toContain("raw anchor");
    expect(container.textContent).not.toContain("evil.example");
    expect(onOpenLink).not.toHaveBeenCalled();
  });

  it.each([
    ["http", "http://example.com/notes"],
    ["javascript", "javascript:alert(1)"],
    ["data", "data:text/html,<script>alert(1)</script>"],
    ["file", "file:///etc/passwd"],
    ["mailto", "mailto:test@example.com"],
    ["credentials", "https://user:pass@example.com/notes"],
    ["relative", "/releases/v0.5.0"],
  ])("blocks unsafe %s links", async (_label, href) => {
    const user = userEvent.setup();
    const onOpenLink = vi.fn();

    const { container } = render(
      <ReleaseNotesMarkdown
        notes={`Read [unsafe link](${href}).`}
        onOpenLink={onOpenLink}
      />,
    );

    expect(container.querySelector("a")).toBeNull();
    const label = screen.getByText("unsafe link");
    await user.click(label);
    expect(onOpenLink).not.toHaveBeenCalled();
  });
});
