import { cleanup, fireEvent, render, screen } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { mockNavigate, mockSignInEmail, mockSignUpEmail, mockSignOut, mockSessionRefetch } =
  vi.hoisted(() => ({
    mockNavigate: vi.fn(),
    mockSignInEmail: vi.fn(),
    mockSignUpEmail: vi.fn(),
    mockSignOut: vi.fn(),
    mockSessionRefetch: vi.fn(),
  }));

type SessionSnapshot = {
  data: { user: { id: string; name: string; email: string } } | null;
  error: { message: string } | null;
  isPending: boolean;
  refetch: () => Promise<void>;
};

let currentSessionState: SessionSnapshot = {
  data: null,
  error: null,
  isPending: false,
  refetch: mockSessionRefetch,
};

const [mockSessionSignal, setMockSessionSignal] =
  createSignal<SessionSnapshot>(currentSessionState);

vi.mock("@solidjs/router", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("~/lib/auth-client", () => ({
  authClient: {
    signIn: {
      email: mockSignInEmail,
    },
    signUp: {
      email: mockSignUpEmail,
    },
    signOut: mockSignOut,
    useSession: {
      get: () => currentSessionState,
      subscribe: (listener: (value: SessionSnapshot) => void) => {
        listener(currentSessionState);
        return () => {};
      },
    },
  },
  useSession: () => mockSessionSignal,
}));

import SignInForm from "./sign-in-form";
import SignUpForm from "./sign-up-form";
import UserMenu from "./user-menu";

function setSession(partial: Partial<SessionSnapshot>) {
  currentSessionState = {
    data: null,
    error: null,
    isPending: false,
    refetch: mockSessionRefetch,
    ...partial,
  };
  setMockSessionSignal(currentSessionState);
}

beforeEach(() => {
  mockNavigate.mockReset();
  mockSignInEmail.mockReset();
  mockSignUpEmail.mockReset();
  mockSignOut.mockReset();
  mockSessionRefetch.mockReset().mockResolvedValue(undefined);
  setSession({ data: null, error: null, isPending: false });
});

afterEach(() => {
  cleanup();
});

describe("SignInForm", () => {
  it("renders accessible UI SDK fields and switches to sign up", () => {
    const onSwitchToSignUp = vi.fn();
    render(() => <SignInForm onSwitchToSignUp={onSwitchToSignUp} />);
    flush();

    expect(screen.getByRole("heading", { name: "Welcome Back" })).toBeTruthy();

    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    expect(emailInput.getAttribute("data-slot")).toBe("input");
    expect(passwordInput.getAttribute("data-slot")).toBe("input");

    const switchButton = screen.getByRole("button", { name: "Need an account? Sign Up" });
    fireEvent.click(switchButton);
    flush();
    expect(onSwitchToSignUp).toHaveBeenCalledTimes(1);
  });

  it("shows a validation alert when submitted with invalid input", async () => {
    render(() => <SignInForm onSwitchToSignUp={vi.fn()} />);
    flush();

    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    emailInput.value = "reader@example.test";
    passwordInput.value = "short";

    const form = emailInput.closest("form")!;
    fireEvent.submit(form);
    await Promise.resolve();
    flush();

    expect(screen.getByRole("alert").textContent).toContain(
      "Password must be at least 8 characters",
    );
    expect(mockSignInEmail).not.toHaveBeenCalled();
  });

  it("submits credentials via Better Auth and navigates to /dashboard on success", async () => {
    mockSignInEmail.mockImplementation(
      async (
        _credentials: { email: string; password: string },
        callbacks: { onSuccess: () => Promise<void> },
      ) => {
        setSession({
          data: {
            user: {
              id: "test-user-1",
              name: "Test Reader",
              email: "reader@example.test",
            },
          },
        });
        await callbacks.onSuccess();
      },
    );

    render(() => <SignInForm onSwitchToSignUp={vi.fn()} />);
    flush();

    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    emailInput.value = "reader@example.test";
    passwordInput.value = "password123";

    const form = emailInput.closest("form")!;
    fireEvent.submit(form);
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
    });

    expect(mockSignInEmail).toHaveBeenCalledWith(
      { email: "reader@example.test", password: "password123" },
      expect.any(Object),
    );
    expect(mockSessionRefetch).toHaveBeenCalledTimes(1);
  });

  it("displays an error alert when Better Auth rejects credentials", async () => {
    mockSignInEmail.mockImplementation(
      async (
        _credentials: { email: string; password: string },
        callbacks: { onError: (ctx: { error: { message: string } }) => void },
      ) => {
        callbacks.onError({ error: { message: "Invalid email or password" } });
      },
    );

    render(() => <SignInForm onSwitchToSignUp={vi.fn()} />);
    flush();

    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    emailInput.value = "reader@example.test";
    passwordInput.value = "wrongpass1";

    fireEvent.submit(emailInput.closest("form")!);
    await vi.waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Invalid email or password");
    });
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe("SignUpForm", () => {
  it("renders name, email, and password fields and switches to sign in", () => {
    const onSwitchToSignIn = vi.fn();
    render(() => <SignUpForm onSwitchToSignIn={onSwitchToSignIn} />);
    flush();

    expect(screen.getByRole("heading", { name: "Create Account" })).toBeTruthy();
    expect((screen.getByLabelText("Name") as HTMLInputElement).getAttribute("data-slot")).toBe(
      "input",
    );
    expect((screen.getByLabelText("Email") as HTMLInputElement).getAttribute("data-slot")).toBe(
      "input",
    );
    expect((screen.getByLabelText("Password") as HTMLInputElement).getAttribute("data-slot")).toBe(
      "input",
    );

    fireEvent.click(screen.getByRole("button", { name: "Already have an account? Sign In" }));
    flush();
    expect(onSwitchToSignIn).toHaveBeenCalledTimes(1);
  });

  it("validates minimum name length before calling Better Auth", async () => {
    render(() => <SignUpForm onSwitchToSignIn={vi.fn()} />);
    flush();

    const nameInput = screen.getByLabelText("Name") as HTMLInputElement;
    const emailInput = screen.getByLabelText("Email") as HTMLInputElement;
    const passwordInput = screen.getByLabelText("Password") as HTMLInputElement;
    nameInput.value = "A";
    emailInput.value = "reader@example.test";
    passwordInput.value = "password123";

    fireEvent.submit(nameInput.closest("form")!);
    await Promise.resolve();
    flush();

    expect(screen.getByRole("alert").textContent).toContain("Name must be at least 2 characters");
    expect(mockSignUpEmail).not.toHaveBeenCalled();
  });

  it("registers a new user and navigates to /dashboard on success", async () => {
    mockSignUpEmail.mockImplementation(
      async (
        _payload: { name: string; email: string; password: string },
        callbacks: { onSuccess: () => Promise<void> },
      ) => {
        setSession({
          data: {
            user: {
              id: "test-user-2",
              name: "Manga Fan",
              email: "fan@example.test",
            },
          },
        });
        await callbacks.onSuccess();
      },
    );

    render(() => <SignUpForm onSwitchToSignIn={vi.fn()} />);
    flush();

    (screen.getByLabelText("Name") as HTMLInputElement).value = "Manga Fan";
    (screen.getByLabelText("Email") as HTMLInputElement).value = "fan@example.test";
    (screen.getByLabelText("Password") as HTMLInputElement).value = "password123";

    fireEvent.submit(screen.getByLabelText("Name").closest("form")!);
    await vi.waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith("/dashboard");
    });

    expect(mockSignUpEmail).toHaveBeenCalledWith(
      { name: "Manga Fan", email: "fan@example.test", password: "password123" },
      expect.any(Object),
    );
  });
});

describe("UserMenu", () => {
  it("renders a loading skeleton while the session is pending", () => {
    setSession({ isPending: true, data: null });
    render(() => <UserMenu />);
    flush();

    expect(screen.getByRole("status", { name: "Loading account" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Sign In" })).toBeNull();
  });

  it("renders a Sign In link when signed out", () => {
    setSession({ isPending: false, data: null });
    render(() => <UserMenu />);
    flush();

    const signInLink = screen.getByRole("link", { name: "Sign In" });
    expect(signInLink.getAttribute("href")).toBe("/login");
  });

  it("opens the UI SDK Menu when signed in and signs out on selection", () => {
    mockSignOut.mockImplementation((options?: { fetchOptions?: { onSuccess?: () => void } }) => {
      options?.fetchOptions?.onSuccess?.();
    });

    setSession({
      isPending: false,
      data: {
        user: {
          id: "test-user-1",
          name: "Test Reader",
          email: "reader@example.test",
        },
      },
    });

    render(() => <UserMenu />);
    flush();

    const trigger = screen.getByRole("button", { name: "Account menu" });
    expect(trigger.textContent).toContain("Test Reader");
    expect(screen.queryByRole("menu")).toBeNull();

    fireEvent.click(trigger);
    flush();

    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByText("reader@example.test")).toBeTruthy();

    fireEvent.click(screen.getByRole("menuitem", { name: "Sign Out" }));
    flush();

    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith("/", { replace: true });
  });
});
