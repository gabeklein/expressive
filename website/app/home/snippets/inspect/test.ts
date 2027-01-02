import { inspect } from "@expressive/inspect/bridge";

const api = inspect(page); // Playwright, or anything with evaluate()

const frames = await api.act(() => page.click("text=Send"), {
  until: { "Composer.status": "sent" }
});

expect(frames[0].events[0].key).toBe("status");
expect(await api.get("Composer.draft")).toBe("");
