import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it } from "vite-plus/test";

import Loader from "./loader";

afterEach(() => {
  cleanup();
});

describe("Loader", () => {
  it("renders an accessible loading status indicator", () => {
    render(() => <Loader />);

    const status = screen.getByRole("status");
    expect(status).toBeTruthy();
    expect(status.textContent).toContain("Loading");
  });

  it("supports Solid 2 reactive updates inside happy-dom", () => {
    function ToggleLoader() {
      const [loading, setLoading] = createSignal(true);
      return (
        <div>
          <button type="button" onClick={() => setLoading((prev) => !prev)}>
            Toggle
          </button>
          {loading() ? <Loader /> : <p>Ready</p>}
        </div>
      );
    }

    render(() => <ToggleLoader />);

    expect(screen.getByRole("status")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
    flush();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText("Ready")).toBeTruthy();
  });
});
