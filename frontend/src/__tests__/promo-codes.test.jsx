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
  it("resuelve con el dato del código cuando es válido y disponible", async () => {
    const data = await api.validatePromoCode("F5-AMIGO30");
    expect(supabase.from).toHaveBeenCalledWith("promo_codes");
    expect(chainMock.eq).toHaveBeenCalledWith("code", "F5-AMIGO30");
    expect(chainMock.eq).toHaveBeenCalledWith("is_active", true);
    expect(data.code).toBe("F5-AMIGO30");
  });

  it("rechaza un código que no existe", async () => {
    chainMock.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(api.validatePromoCode("NOEXISTE")).rejects.toThrow(/no existe o no está disponible/);
  });

  it("rechaza un código ya agotado (used_count >= max_redemptions)", async () => {
    chainMock.maybeSingle.mockResolvedValueOnce({
      data: { ...PROMO_CODE_ROW, used_count: 1 },
      error: null,
    });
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
    await expect(api.redeemPromoCode("F5-AMIGO30", "g-123")).rejects.toThrow(/promo_code_expired/);
  });

  it("rechaza cuando el grupo ya tiene suscripción activa", async () => {
    supabase.rpc.mockResolvedValueOnce({ data: null, error: { message: "group_already_subscribed" } });
    await expect(api.redeemPromoCode("F5-AMIGO30", "g-123")).rejects.toThrow(/group_already_subscribed/);
  });
});
