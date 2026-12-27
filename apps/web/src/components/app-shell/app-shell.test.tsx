import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { AppShell } from "./index";

afterEach(() => {
  cleanup();
});

describe("AppShell", () => {
  it("renders brand, navigation, and children inside main", () => {
    render(() => (
      <AppShell
        user={{ name: "Test Reader", email: "reader@example.test" }}
        currentPath="/dashboard"
      >
        <h1>My Volumes</h1>
      </AppShell>
    ));

    expect(screen.getByText("MangaVox")).toBeTruthy();
    const libraryLink = screen.getByRole("link", { name: "Library" });
    expect(libraryLink.getAttribute("href")).toBe("/dashboard");
    expect(libraryLink.getAttribute("aria-current")).toBe("page");

    const uploadLink = screen.getByRole("link", { name: "Upload" });
    expect(uploadLink.getAttribute("href")).toBe("/upload");
    expect(uploadLink.getAttribute("aria-current")).toBeNull();

    expect(screen.getByRole("main").textContent).toContain("My Volumes");
  });

  it("highlights the Upload navigation link when on /upload", () => {
    render(() => (
      <AppShell user={{ name: "Test Reader", email: "reader@example.test" }} currentPath="/upload">
        <h1>Upload Manga</h1>
      </AppShell>
    ));

    const libraryLink = screen.getByRole("link", { name: "Library" });
    expect(libraryLink.getAttribute("aria-current")).toBeNull();

    const uploadLink = screen.getByRole("link", { name: "Upload" });
    expect(uploadLink.getAttribute("aria-current")).toBe("page");
  });

  it("opens the account menu and calls onSignOut when Sign Out is selected", () => {
    const onSignOut = vi.fn();

    render(() => (
      <AppShell user={{ name: "Test Reader", email: "reader@example.test" }} onSignOut={onSignOut}>
        <p>Content</p>
      </AppShell>
    ));

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger.textContent).toContain("Test Reader");

    fireEvent.click(trigger);
    flush();

    expect(screen.getByText("reader@example.test")).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign Out" }));
    flush();

    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("renders a Sign In link when no user is provided", () => {
    render(() => (
      <AppShell user={null}>
        <p>Guest</p>
      </AppShell>
    ));

    const signIn = screen.getByRole("link", { name: "Sign In" });
    expect(signIn.getAttribute("href")).toBe("/login");
  });
});
