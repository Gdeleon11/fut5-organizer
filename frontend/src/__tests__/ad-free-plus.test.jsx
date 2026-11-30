import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import AdBanner from "../components/AdBanner.jsx";

describe("AdBanner — PLUS sin anuncios", () => {
  it("renders the ad slot for groups without PLUS", () => {
    const { container } = render(<AdBanner dataAdSlot="123" sticky />);
    expect(container.querySelector("ins.adsbygoogle")).not.toBeNull();
  });
  it("renders nothing inside a PLUS group (group_plan.ad_free)", () => {
    const { container } = render(<AdBanner dataAdSlot="123" sticky adFree />);
    expect(container.innerHTML).toBe("");
  });
});
