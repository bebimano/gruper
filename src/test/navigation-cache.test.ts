import { describe, expect, it, vi } from "vitest";
import { getRouter } from "@/router";

describe("Navigation cache", () => {
  it("reuses a recent result instead of fetching it again on navigation", async () => {
    const client = getRouter().options.context.queryClient;
    const queryFn = vi.fn().mockResolvedValue([{ id: "machine-1" }]);
    const options = { queryKey: ["navigation-test"], queryFn };

    await client.fetchQuery(options);
    await client.fetchQuery(options);

    expect(queryFn).toHaveBeenCalledTimes(1);
    client.clear();
  });

  it("fetches updated results after an explicit invalidation", async () => {
    const client = getRouter().options.context.queryClient;
    const queryFn = vi.fn().mockResolvedValueOnce("before").mockResolvedValueOnce("after");
    const options = { queryKey: ["navigation-test"], queryFn };

    await client.fetchQuery(options);
    await client.invalidateQueries({ queryKey: options.queryKey });

    expect(await client.fetchQuery(options)).toBe("after");
    expect(queryFn).toHaveBeenCalledTimes(2);
    client.clear();
  });

  it("does not share cached data between router instances", async () => {
    const first = getRouter().options.context.queryClient;
    const second = getRouter().options.context.queryClient;
    first.setQueryData(["me"], { id: "first-user" });

    expect(second.getQueryData(["me"])).toBeUndefined();
    first.clear();
    second.clear();
  });
});