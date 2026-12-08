import "../test-dom";
import { describe, expect, it, mock, beforeEach, afterEach } from "bun:test";

const { render, screen, fireEvent, waitFor, cleanup } = await import("@testing-library/react");

const mockSignInEmail = mock(async () => ({ error: null }));

mock.module("../lib/auth-client", () => ({
  signIn: {
    email: mockSignInEmail,
  },
}));

const { LoginView } = await import("./LoginView");

describe("LoginView", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockSignInEmail.mockClear();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("renders central role buttons and dynamic school dropdown for branch admin quick login", async () => {
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            schools: [
              { id: "school-alw-1", name: "Al Wildan 1", code: "ALW-01-HQ", email: "admin.pusat@alwildan.sch.id", label: "School Admin Al Wildan 1" },
              { id: "school-alw-5", name: "Al Wildan 5", code: "ALW-05", email: "admin.alw05@alwildan.sch.id", label: "Branch Admin Al Wildan 5" },
            ],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const onLoginSuccess = mock(() => {});
    render(<LoginView onLoginSuccess={onLoginSuccess} />);

    const select = await waitFor(() => screen.getByLabelText("Pilih Sekolah Branch Admin") as HTMLSelectElement);
    expect(screen.getByText("Central Admin (Logistik)")).toBeDefined();
    expect(screen.getByText("Admin Gudang Buku")).toBeDefined();
    expect(select.options.length).toBe(2);

    fireEvent.change(select, { target: { value: "admin.alw05@alwildan.sch.id" } });
    fireEvent.click(screen.getByRole("button", { name: "Quick Login" }));

    await waitFor(() => {
      expect(mockSignInEmail).toHaveBeenCalledWith({
        email: "admin.alw05@alwildan.sch.id",
        password: "password123",
      });
    });
  });

  it("hides quick login section when /api/demo/quick-login-schools returns 404", async () => {
    globalThis.fetch = mock(async () => new Response(JSON.stringify({ error: "Not found" }), { status: 404 })) as unknown as typeof fetch;

    render(<LoginView onLoginSuccess={() => {}} />);

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByText("Akses Demo Cepat")).toBeNull();
  });
});
