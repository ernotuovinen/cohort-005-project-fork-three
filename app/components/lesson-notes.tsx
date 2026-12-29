import { useEffect, useState } from "react";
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

function NoteForm({
  defaultValue,
  onDone,
  onCancel,
}: {
  defaultValue: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const fetcher = useFetcher<{ ok?: boolean }>();
  const [body, setBody] = useState(defaultValue);
  const saving = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      toast.success("Note saved");
      onDone();
    }
    // onDone is recreated each render by the caller; depending on it would loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher.state, fetcher.data]);

  const tooLong = body.length > MAX_NOTE_LENGTH;
  const empty = body.trim().length === 0;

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
          {body.length} / {MAX_NOTE_LENGTH}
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
  const deleteFetcher = useFetcher<{ ok?: boolean }>();

  useEffect(() => {
    if (deleteFetcher.state === "idle" && deleteFetcher.data?.ok) {
      toast.success("Note deleted");
    }
  }, [deleteFetcher.state, deleteFetcher.data]);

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
            onDone={() => setEditing(false)}
            onCancel={note ? () => setEditing(false) : undefined}
          />
        )}
      </CardContent>
    </Card>
  );
}
