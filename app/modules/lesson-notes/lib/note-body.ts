// Pure, so the note form can import the limit on the client.
export const MAX_NOTE_LENGTH = 5000;

/** The trimmed body to store, or null when it is empty or too long. */
export function validNoteBody(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_NOTE_LENGTH) return null;
  return trimmed;
}
