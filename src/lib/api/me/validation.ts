/**
 * WHICH FIELDS A 422 NAMES, for a /me form that marks them.
 *
 * The backend's validation handler (e074d67, `nevo/main.py`) does not send
 * FastAPI's stock `{detail: [{loc}]}`. It sends
 *
 *     {detail: {code: "validation_error", message, errors: [{type, location, message}]}}
 *
 * where `location` is Pydantic's path, `["body", "<field>"]` for a field of
 * the body. `ApiError.detail` holds that whole body. This returns each field's
 * own name - the last string in its location - once, in the server's order,
 * and nothing for any other shape.
 *
 * Names arrive as the server spells them: the camel-cased alias the client
 * sent, or the snake-cased attribute when Pydantic reports it that way. A form
 * maps both.
 */
export function invalidFields(detail: unknown): string[] {
  const inner = (detail as { detail?: unknown } | null)?.detail;
  const errors = (inner as { errors?: unknown } | null)?.errors;
  if (!Array.isArray(errors)) return [];
  const names: string[] = [];
  for (const error of errors) {
    const location = (error as { location?: unknown } | null)?.location;
    if (!Array.isArray(location)) continue;
    const last = location[location.length - 1];
    if (typeof last === "string" && last !== "body" && !names.includes(last)) {
      names.push(last);
    }
  }
  return names;
}
