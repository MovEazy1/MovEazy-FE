/** A Priority client's need, to prefill "Ask partners for a flat" (RequestInventorySheet). Kept apart so the sheet stays lazy. */
import { normalizeCity } from "../../lib/cities";

/** What a client wants, from the Priority page's facts and their requirement row. */
export function needFromClient(client, facts, req) {
  return {
    clientId: client?.id ?? null,
    clientName: client?.name || client?.phone || "",
    city: normalizeCity(client?.city) || "Bengaluru",
    areas: facts?.localities?.value ?? req?.localities ?? [],
    flatTypes: facts?.flat_types?.value ?? req?.flat_types ?? [],
    budgetMin: facts?.budget?.min ?? req?.budget_min ?? "",
    budgetMax: facts?.budget?.max ?? req?.budget_max ?? "",
    moveIn: req?.move_in && /^\d{4}-\d{2}-\d{2}/.test(String(req.move_in)) ? String(req.move_in).slice(0, 10) : "",
    furnishing: req?.furnishing || "",
  };
}
