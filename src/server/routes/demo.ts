import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { db } from "../../db";
import { schools, users } from "../../db/schema";
import { asc, inArray, ne } from "drizzle-orm";
import { runDemoSeed } from "../seed";
import { accessErrorResponse, requireCentralAdmin, resolveLogisticsActor, resolveRequestActor } from "../services/access-scope";
import { idSchema } from "../lib/validators";
import { SCHOOL_IDS } from "../lib/school-constants";
import {
  overrideBookStock,
  overridePackageStock,
  AllocationViolationError,
} from "../services/stock/book-stock-override";
import {
  overrideUniformVariantStock,
  overrideUniformPackageStock,
} from "../services/uniform/uniform-stock-override";
import { DemoStockOverrideDisabledError } from "../services/demo-stock-override";

export const demoRouter = new Hono();

demoRouter.get("/quick-login-schools", async (c) => {
  if (process.env.NODE_ENV === "production") {
    return c.json({ error: "Not found" }, 404);
  }

  const allSchools = await db
    .select({ id: schools.id, name: schools.name, code: schools.code, type: schools.type })
    .from(schools)
    .where(ne(schools.id, SCHOOL_IDS.WAREHOUSE))
    .orderBy(asc(schools.code), asc(schools.name));

  const allUsers = await db
    .select({ email: users.email, name: users.name, role: users.role, schoolId: users.schoolId })
    .from(users)
    .where(inArray(users.role, ["branch_admin", "school_admin"]))
    .limit(200);

  const adminBySchool = new Map<string, { email: string; label: string }>();
  for (const u of allUsers) {
    if (!u.schoolId) continue;
    if (!adminBySchool.has(u.schoolId)) {
      adminBySchool.set(u.schoolId, { email: u.email, label: u.name });
    }
  }

  const result = allSchools
    .filter((s) => s.type !== "warehouse" && adminBySchool.has(s.id))
    .map((s) => {
      const admin = adminBySchool.get(s.id)!;
      return {
        id: s.id,
        name: s.name,
        code: s.code,
        email: admin.email,
        label: admin.label,
      };
    });

  return c.json({ success: true, data: { schools: result }, schools: result });
});

const bookStockOverrideSchema = z.object({
  schoolId: idSchema,
  bookId: idSchema,
  targetQuantity: z.number().int().min(0, "Jumlah stok minimal 0"),
});

const packageStockOverrideSchema = z.object({
  schoolId: idSchema,
  packageId: idSchema,
  targetQuantity: z.number().int().min(0, "Jumlah stok minimal 0"),
});

const uniformVariantStockOverrideSchema = z.object({
  variantId: idSchema,
  size: z.string().optional(),
  targetQuantity: z.number().int().min(0, "Jumlah stok minimal 0"),
});

const uniformPackageStockOverrideSchema = z.object({
  packageId: idSchema,
  targetQuantity: z.number().int().min(0, "Jumlah stok minimal 0"),
});

demoRouter.post("/seed", async (c) => {
  try {
    requireCentralAdmin(await resolveRequestActor(c));
    const result = await runDemoSeed();
    return c.json({
      success: true,
      message: "Data demo operasional Al Wildan berhasil dirombak total dan diperbarui secara komprehensif!",
      data: result.data,
    });
  } catch (err) {
    return accessErrorResponse(c, err);
  }
});

// POST /api/demo/stock/book-override (khusus admin logistik / central saat demo mode aktif)
demoRouter.post("/stock/book-override", zValidator("json", bookStockOverrideSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const body = c.req.valid("json");
    const result = await overrideBookStock(db, body);
    return c.json({
      success: true,
      message: `Stok buku berhasil diatur menjadi ${result.newQuantity}.`,
      data: result,
    });
  } catch (err) {
    if (err instanceof DemoStockOverrideDisabledError) {
      return c.json({ success: false, message: err.message }, 403);
    }
    if (err instanceof AllocationViolationError) {
      return c.json({ success: false, message: err.message }, 400);
    }
    return accessErrorResponse(c, err);
  }
});

// POST /api/demo/stock/package-override (khusus admin logistik / central saat demo mode aktif)
demoRouter.post("/stock/package-override", zValidator("json", packageStockOverrideSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const body = c.req.valid("json");
    const result = await overridePackageStock(db, body);
    return c.json({
      success: true,
      message: `Stok paket berhasil diatur menjadi ${result.newQuantity}.`,
      data: result,
    });
  } catch (err) {
    if (err instanceof DemoStockOverrideDisabledError) {
      return c.json({ success: false, message: err.message }, 403);
    }
    if (err instanceof AllocationViolationError) {
      return c.json({ success: false, message: err.message }, 400);
    }
    return accessErrorResponse(c, err);
  }
});

// POST /api/demo/stock/uniform-override (khusus admin logistik / central saat demo mode aktif)
demoRouter.post("/stock/uniform-override", zValidator("json", uniformVariantStockOverrideSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const body = c.req.valid("json");
    const result = await overrideUniformVariantStock(db, body);
    return c.json({
      success: true,
      message: `Stok seragam berhasil diatur menjadi ${result.newQuantity}.`,
      data: result,
    });
  } catch (err) {
    if (err instanceof DemoStockOverrideDisabledError) {
      return c.json({ success: false, message: err.message }, 403);
    }
    if (err instanceof AllocationViolationError) {
      return c.json({ success: false, message: err.message }, 400);
    }
    return accessErrorResponse(c, err);
  }
});

// POST /api/demo/stock/uniform-package-override (khusus admin logistik / central saat demo mode aktif)
demoRouter.post("/stock/uniform-package-override", zValidator("json", uniformPackageStockOverrideSchema), async (c) => {
  try {
    await resolveLogisticsActor(c);
    const body = c.req.valid("json");
    const result = await overrideUniformPackageStock(db, body);
    return c.json({
      success: true,
      message: `Stok paket seragam berhasil diatur menjadi ${result.newQuantity}.`,
      data: result,
    });
  } catch (err) {
    if (err instanceof DemoStockOverrideDisabledError) {
      return c.json({ success: false, message: err.message }, 403);
    }
    if (err instanceof AllocationViolationError) {
      return c.json({ success: false, message: err.message }, 400);
    }
    return accessErrorResponse(c, err);
  }
});

