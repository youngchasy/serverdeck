import { describe, expect, it } from "vitest";
import { formatBytes, joinRemotePath, maskIp, parentRemotePath } from "./utils";

describe("utility formatting", () => {
  it("formats binary sizes", () => {
    expect(formatBytes(1024)).toBe("1.0 КБ");
    expect(formatBytes(1024 ** 3, 0)).toBe("1 ГБ");
  });

  it("masks IPv4 and IPv6 addresses", () => {
    expect(maskIp("192.168.10.42")).toBe("192.168.•••.•••");
    expect(maskIp("2001:db8:85a3::8a2e:370:7334")).toBe("2001:db8:••••:••••");
  });

  it("normalizes remote navigation", () => {
    expect(joinRemotePath("/var/www/", "app")).toBe("/var/www/app");
    expect(parentRemotePath("/var/www/app")).toBe("/var/www");
    expect(parentRemotePath("/")).toBe("/");
  });
});
