import { describe, it, expect, mock, afterEach } from "bun:test";
import { fetchUniformOrderPayments } from "./uniform-admin-api";

describe("uniform-admin-api", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("reads top-level payments and pendingCount from GET /api/uniforms/orders/:id", async () => {
    globalThis.fetch = mock(async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: {
            order: {
              id: "ord-1",
              orderNumber: "USO-1",
              studentId: "stu-1",
              studentName: "Siswa Test",
              nis: "123",
              gradeLevel: "1",
              schoolId: "school-alw-20",
              schoolName: "Al Wildan 20",
              shipmentStatus: "belum_dikirim",
              shippedAt: null,
              receivedAt: null,
              shippingCost: 0,
              shippingResi: null,
              invoiceSentAt: null,
              paymentStatus: "unpaid",
              orderType: "regular",
              totalAmount: 100000,
              paidAmount: 0,
              homeAddressSnapshot: "Jl. Test",
              createdAt: "2026-12-08T00:00:00Z",
              academicYear: "2026/2027",
              notes: null,
            },
            items: [],
            payments: [
              {
                id: "pay-1",
                status: "pending",
                transferAmount: 100000,
                allocationAmount: 100000,
                bankName: "BCA",
                referenceNumber: "REF-1",
                transferDate: "2026-12-08",
                proofUrl: null,
                createdAt: "2026-12-08T00:00:00Z",
              },
            ],
            pendingCount: 1,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;

    const snapshot = await fetchUniformOrderPayments("ord-1");
    expect(snapshot.payments).toHaveLength(1);
    expect(snapshot.payments[0]?.id).toBe("pay-1");
    expect(snapshot.pendingCount).toBe(1);
  });
});
