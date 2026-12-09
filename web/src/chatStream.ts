export type ChatUpdate =
  | { type: "status"; stage: "waiting" | "starting" | "preparing" }
  | { type: "delta"; text: string };

export async function readChatStream(
  response: Response,
  update: (event: ChatUpdate) => void,
) {
  const reader = response.body?.getReader();
  if (!reader)
    throw new Error("The reply was interrupted. Please retry your message.");
  const decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split("\n");
      pending = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        switch (event.type) {
          case "status":
            if (
              event.stage === "waiting" ||
              event.stage === "starting" ||
              event.stage === "preparing"
            )
              update(event);
            break;
          case "delta":
            if (typeof event.text === "string") update(event);
            break;
          case "done":
            if (typeof event.reply !== "string" || !event.reply.trim()) {
              throw new Error(
                "AURA returned an empty answer. Please retry your message.",
              );
            }
            return { reply: event.reply };
          case "error":
            throw new Error(
              typeof event.detail === "string"
                ? event.detail
                : "AURA couldn’t finish this reply.",
            );
        }
      }
      if (done)
        throw new Error(
          "The reply was interrupted. Please retry your message.",
        );
    }
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError) {
      throw new Error("The reply was interrupted. Please retry your message.");
    }
    throw error;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
