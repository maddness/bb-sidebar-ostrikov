type ProgressEvent = { type: string; data: unknown; scope?: { turnId?: string; kind: string } };

// Use only public assistant prose. Never pass through user prompts, tool
// arguments, command output, file contents, or reasoning items.
function excerpt(message: string) {
  const text = message
    .slice(0, 2000)
    .split("```")[0]!
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`[^`]*`|\S*[:/@=\\]\S*|\S{30,}|[A-Za-z0-9_-]{16,}/g, " ")
    .replace(/[*#_~<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (/токен|парол|секрет|bearer|password|api.key|oauth|credential|private.key/iu.test(text)) return "";
  return text.slice(0, 450);
}

/** Events in descending sequence order. Never reuse a previous turn. */
export function progressInput(events: readonly ProgressEvent[], running: boolean) {
  let turn: string | undefined;
  let action = "";
  for (const event of events) {
    const data = event.data as {
      parentToolCallId?: string;
      status?: string;
      item?: { type?: string; text?: string; command?: string; parentToolCallId?: string };
    };
    if (data.parentToolCallId || data.item?.parentToolCallId) continue;
    const id = event.scope?.turnId;
    if (turn && id && turn !== id) break;
    turn ??= id;
    const item = data.item;
    if (event.type === "turn/started" || item?.type === "userMessage") break;
    if (event.type === "turn/completed") {
      if (running) break;
      if (data.status === "interrupted") return { fallback: "Работа остановлена", text: "" };
      if (data.status === "failed") return { fallback: "Завершилось с ошибкой", text: "" };
    }
    if (!item) continue;
    if (item.type === "agentMessage" && event.type === "item/completed" && item.text) {
      const text = excerpt(item.text);
      const short = text.split(/[.!?]/)[0]?.trim() ?? "";
      const fallback =
        action || (short.length <= 46 && /[а-яё]/iu.test(short) && short.split(" ").length <= 6 ? short : null);
      return {
        text: text && action ? text + " Последний шаг: " + action : text,
        fallback: fallback || (running ? "Работаем над задачей" : "Ответ готов"),
      };
    }
    if (!running || action) continue;
    if (item.type === "fileChange") action = "Вносим изменения";
    if (item.type === "webSearch") action = "Ищем информацию";
    if (item.type === "commandExecution") {
      const command = item.command?.slice(0, 200) ?? "";
      if (/\b(?:vitest|pytest|jest|go test|npm (?:run )?(?:test|check)|playwright test)\b/.test(command))
        action = "Запускаем проверки";
      else if (/\b(?:npm run build|bb plugin build|ya make)\b/.test(command)) action = "Собираем проект";
      else if (/\b(?:rg|grep)\s/.test(command)) action = "Ищем в коде";
    }
  }
  return { text: "", fallback: action || null };
}
