import { describe, expect, it, vi, beforeEach } from "vitest";

const PROMO_CODE_ROW = {
  code: "F5-AMIGO30",
  plan_tier: "basic",
  free_days: 30,
  max_redemptions: 1,
  used_count: 0,
  expires_at: "2027-12-31",
  is_active: true,
};

// Factory autocontenida: no referencia variables de módulo (evita TDZ por izado de vi.mock).
vi.mock("../supabaseClient.js", () => {
  const chain = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    gte: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn(),
  };
  return {
    supabase: {
      from: vi.fn(() => chain),
      rpc: vi.fn(),
    },
    __chain: chain,
  };
});

import { api } from "../api.js";
import { supabase, __chain } from "../supabaseClient.js";

let chainMock;

beforeEach(() => {
  vi.clearAllMocks();
  chainMock = supabase.from("promo_codes");
  chainMock.maybeSingle.mockResolvedValue({ data: PROMO_CODE_ROW, error: null });
  supabase.rpc.mockResolvedValue({
    data: { redeemed: true, code: "F5-AMIGO30", free_days: 30 },
    error: null,
  });
});

describe("api.validatePromoCode", () => {
  it("valida vía RPC puntual (sin leer la tabla) y normaliza el código", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: { valid: true, code: "F5-AMIGO30", plan_tier: "basic", free_days: 30 }, error: null });
    const data = await api.validatePromoCode("  f5-amigo30 ");
    expect(supabase.rpc).toHaveBeenCalledWith("validate_promo_code", { p_code: "F5-AMIGO30" });
    expect(data.free_days).toBe(30);
  });

  it("rechaza un código que no existe", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: { valid: false, reason: "not_found" }, error: null });
    await expect(api.validatePromoCode("NOEXISTE")).rejects.toThrow(/no existe o no está disponible/);
  });

  it("rechaza un código vencido", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: { valid: false, reason: "expired" }, error: null });
    await expect(api.validatePromoCode("F5-AMIGO30")).rejects.toThrow(/vencido/);
  });

  it("rechaza un código ya utilizado", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: { valid: false, reason: "fully_redeemed" }, error: null });
    await expect(api.validatePromoCode("F5-AMIGO30")).rejects.toThrow(/ya fue utilizado/);
  });
});

describe("api.redeemPromoCode", () => {
  it("canjea el código de forma atómica vía RPC y retorna el resultado", async () => {
    const data = await api.redeemPromoCode("F5-AMIGO30", "g-123");
    expect(supabase.rpc).toHaveBeenCalledWith("redeem_promo_code", {
      p_code: "F5-AMIGO30",
      p_group_id: "g-123",
    });
    expect(data.redeemed).toBe(true);
  });

  it("rechaza cuando el servidor devuelve un error de canje", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "promo_code_expired" } });
    await expect(api.redeemPromoCode("F5-AMIGO30", "g-123")).rejects.toThrow(/vencido/);
  });

  it("rechaza cuando el grupo ya tiene suscripción activa", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "group_already_subscribed" } });
    await expect(api.redeemPromoCode("F5-AMIGO30", "g-123")).rejects.toThrow(/solo para grupos nuevos/);
  });

  it("rechaza cuando el usuario no es admin del grupo", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "not_group_admin" } });
    await expect(api.redeemPromoCode("F5-AMIGO30", "g-123")).rejects.toThrow(/Solo un administrador/);
  });
});
