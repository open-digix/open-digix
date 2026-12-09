import { describe, expect, it } from "vitest";
import { appIdFromUrlSegment, appUrlSegment } from "./app-url";

const id = "11111111-1111-4111-8111-111111111111";

describe("app URLs", () => {
  it("pairs immutable id with the tenant-scoped app key", () => {
    expect(appUrlSegment(id, "nhan-su")).toBe(`${id}--nhan-su`);
    expect(appIdFromUrlSegment(`${id}--nhan-su`)).toBe(id);
  });

  it("keeps old UUID and sample links working without trusting arbitrary suffixes", () => {
    expect(appIdFromUrlSegment(id)).toBe(id);
    expect(appUrlSegment("erp-a", "erp")).toBe("erp-a");
    expect(appIdFromUrlSegment(`${id}--INVALID`)).toBe(`${id}--INVALID`);
    expect(appIdFromUrlSegment(`${id}--other--slug`)).toBe(id);
  });
});
