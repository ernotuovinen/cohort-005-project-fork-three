import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { toast } from "sonner";
import { NotebookPen, Pencil, Trash2 } from "lucide-react";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";
import { cn, formatRelativeTime } from "~/lib/utils";
import { MAX_NOTE_LENGTH } from "~/modules/lesson-notes";

export type LessonNoteView = {
  body: string;
  updatedAt: string;
};

// The forms unmount as soon as the loader revalidates (a first save swaps the
// form for the saved note; a delete removes the saved note), so their fetchers
// are keyed and watched from LessonNotes, which stays mounted.
const SAVE_NOTE_FETCHER = "lesson-note-save";
const DELETE_NOTE_FETCHER = "lesson-note-delete";

/** Runs onSuccess once each time the fetcher settles with `{ ok: true }`. */
function useFetcherSuccess(
  fetcher: { state: string; data?: { ok?: boolean } },
  onSuccess: () => void
) {
  const wasBusy = useRef(false);
  const latestOnSuccess = useRef(onSuccess);
  latestOnSuccess.current = onSuccess;
  useEffect(() => {
    if (fetcher.state !== "idle") {
      wasBusy.current = true;
      return;
    }
    if (wasBusy.current && fetcher.data?.ok) latestOnSuccess.current();
    wasBusy.current = false;
  }, [fetcher.state, fetcher.data]);
}

function NoteForm({
  defaultValue,
  onCancel,
}: {
  defaultValue: string;
  onCancel?: () => void;
}) {
  const fetcher = useFetcher<{ ok?: boolean }>({ key: SAVE_NOTE_FETCHER });
  const [body, setBody] = useState(defaultValue);
  const saving = fetcher.state !== "idle";

  // The server stores the trimmed body, so the limit applies to that.
  const length = body.trim().length;
  const tooLong = length > MAX_NOTE_LENGTH;
  const empty = length === 0;

  return (
    <fetcher.Form method="post" className="space-y-2">
      <input type="hidden" name="intent" value="save-note" />
      <Textarea
        name="body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="Write a note for yourself about this lesson..."
        aria-label="Your note"
        rows={4}
      />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={saving || empty || tooLong}>
          {saving ? "Saving..." : "Save"}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <span
          className={cn(
            "ml-auto text-xs",
            tooLong ? "text-destructive" : "text-muted-foreground"
          )}
        >
          {length} / {MAX_NOTE_LENGTH}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        Only you can see your notes.
      </p>
    </fetcher.Form>
  );
}

function SavedNote({
  note,
  onEdit,
}: {
  note: LessonNoteView;
  onEdit: () => void;
}) {
  const deleteFetcher = useFetcher<{ ok?: boolean }>({
    key: DELETE_NOTE_FETCHER,
  });

  return (
    <div>
      <p className="whitespace-pre-wrap text-sm">{note.body}</p>
      <div className="mt-2 flex items-center gap-1">
        <span className="mr-2 text-xs text-muted-foreground">
          Saved {formatRelativeTime(note.updatedAt)}
        </span>
        <Button variant="ghost" size="sm" onClick={onEdit}>
          <Pencil className="mr-1 size-3.5" />
          Edit
        </Button>
        <deleteFetcher.Form
          method="post"
          onSubmit={(event) => {
            if (!confirm("Delete your note?")) event.preventDefault();
          }}
        >
          <input type="hidden" name="intent" value="delete-note" />
          <Button
            type="submit"
            variant="ghost"
            size="sm"
            disabled={deleteFetcher.state !== "idle"}
          >
            <Trash2 className="mr-1 size-3.5" />
            Delete
          </Button>
        </deleteFetcher.Form>
      </div>
    </div>
  );
}

/** The signed-in user's private note on the lesson: write, edit, delete. */
export function LessonNotes({ note }: { note: LessonNoteView | null }) {
  const [editing, setEditing] = useState(false);
  const saveFetcher = useFetcher<{ ok?: boolean }>({ key: SAVE_NOTE_FETCHER });
  const deleteFetcher = useFetcher<{ ok?: boolean }>({
    key: DELETE_NOTE_FETCHER,
  });

  useFetcherSuccess(saveFetcher, () => {
    toast.success("Note saved");
    setEditing(false);
  });
  useFetcherSuccess(deleteFetcher, () => toast.success("Note deleted"));

  return (
    <Card className="mb-8">
      <CardContent className="p-6">
        <div className="mb-4 flex items-center gap-2">
          <NotebookPen className="size-5" />
          <h2 className="text-xl font-semibold">Your notes</h2>
        </div>
        {note && !editing ? (
          <SavedNote note={note} onEdit={() => setEditing(true)} />
        ) : (
          <NoteForm
            defaultValue={note?.body ?? ""}
            onCancel={note ? () => setEditing(false) : undefined}
          />
        )}
      </CardContent>
    </Card>
  );
}
