import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { syncStoredUser } from "./storedUser";

const signedIn = {
  id: "uuid-1",
  email: "amara@example.com",
  firstname: "Amara",
  level: "200",
  xp_total: 40,
  university: { id: 1, name: "Fourah Bay College" },
};

const stored = () => JSON.parse(localStorage.getItem("user") ?? "null");

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("user", JSON.stringify(signedIn));
});
afterEach(() => vi.restoreAllMocks());

describe("syncStoredUser", () => {
  it("copies the fields other pages read and keeps everything else", () => {
    syncStoredUser({ level: "300", firstname: "Mariama", department: { id: 4, name: "Civil" } });

    expect(stored()).toEqual({
      ...signedIn,
      level: "300",
      firstname: "Mariama",
      department: { id: 4, name: "Civil" },
    });
  });

  it("clears what the server returned as null, and keeps what it didn't return", () => {
    syncStoredUser({ university: null as never });

    expect(stored().university).toBeNull();
    expect(stored().level).toBe("200");
  });

  it("never rewrites who is signed in", () => {
    syncStoredUser({ id: "someone-else", email: "other@example.com", status: "x" });

    expect(stored()).toEqual(signedIn);
  });

  it("doesn't create a signed-in user when there is none", () => {
    localStorage.clear();

    syncStoredUser({ level: "300" });

    expect(localStorage.getItem("user")).toBeNull();
  });

  it("does nothing for an empty response", () => {
    syncStoredUser(undefined);

    expect(stored()).toEqual(signedIn);
  });

  it("survives unreadable or blocked storage", () => {
    localStorage.setItem("user", "{not json");
    expect(() => syncStoredUser({ level: "300" })).not.toThrow();
    expect(localStorage.getItem("user")).toBe("{not json");

    localStorage.setItem("user", JSON.stringify(signedIn));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(() => syncStoredUser({ level: "300" })).not.toThrow();
  });
});
