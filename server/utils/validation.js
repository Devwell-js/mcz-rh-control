export function parseWithSchema(schema, payload) {
  const result = schema.safeParse(payload ?? {});
  if (!result.success) {
    const firstIssue = result.error.issues?.[0];
    const message = firstIssue?.message || 'Dados inválidos.';
    return { ok: false, error: message };
  }
  return { ok: true, data: result.data };
}
