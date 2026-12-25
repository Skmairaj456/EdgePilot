import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router";
import { useApi, useResource } from "../../api/context.ts";
import type { ConversationSummary } from "../../api/types.ts";
import { usePreferences } from "../../app/preferences.tsx";
import { matches } from "../../lib/analytics.ts";
import { cx } from "../../lib/cx.ts";
import { ago } from "../../lib/format.ts";
import { Button, ButtonLink, IconButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { SearchInput } from "../ui/Fields.tsx";
import { Load } from "../ui/States.tsx";
import { useToast } from "../ui/Toasts.tsx";

function DeleteDialog({
  conversation,
  onClose,
}: {
  conversation: ConversationSummary;
  onClose: () => void;
}) {
  const api = useApi();
  const toast = useToast();
  const navigate = useNavigate();
  const { conversationId } = useParams();
  const remove = async () => {
    try {
      await api.deleteConversation(conversation.id);
      if (conversationId === conversation.id) void navigate("/assistant", { replace: true });
      toast("Conversation deleted");
    } catch {
      toast("The conversation could not be deleted");
    }
    onClose();
  };
  return (
    <Dialog
      title="Delete this conversation?"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button variant="danger" onClick={() => void remove()}>
            Delete conversation
          </Button>
        </>
      }
    >
      <p className="p-5 text-fg-2">
        “{conversation.title}” will be removed.
        {api.source === "demo"
          ? " Its incident stays in the list. Sample conversations return when you reload."
          : " Its incident stays, but the text copied from this conversation into the evidence is deleted. This cannot be undone."}
      </p>
    </Dialog>
  );
}

export function ConversationList() {
  const api = useApi();
  const { workspaceId } = usePreferences().preferences;
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<ConversationSummary | null>(null);
  const resource = useResource(
    `conversations:${workspaceId}`,
    (a) => a.listConversations(workspaceId),
    { keep: true },
  );
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-2 p-3">
        <ButtonLink to="/assistant" icon={Plus} className="w-full">
          New conversation
        </ButtonLink>
        <SearchInput label="Search conversations" value={query} onChange={setQuery} />
      </div>
      <nav aria-label="Conversations" className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <Load resource={resource}>
          {(all) => {
            const shown = all.filter((c) => matches(query, c.title));
            const groups = [
              {
                label: api.source === "demo" ? "This session" : "Recent",
                items: shown.filter((c) => !c.sample),
              },
              { label: "Sample conversations", items: shown.filter((c) => c.sample) },
            ].filter((group) => group.items.length);
            if (!groups.length) {
              return (
                <p role="status" className="px-2 pt-3 text-sm text-fg-3">
                  {query ? `Nothing matches “${query}”.` : "No conversations yet."}
                </p>
              );
            }
            return groups.map((group) => (
              <section key={group.label} aria-label={group.label}>
                <h2 className="px-2 pt-3 pb-1 text-xs text-fg-3">{group.label}</h2>
                <ul className="space-y-0.5">
                  {group.items.map((c) => (
                    <li key={c.id} className="group/row relative">
                      <NavLink
                        to={`/assistant/${c.id}`}
                        className={({ isActive }) =>
                          cx(
                            "block rounded-md py-1.5 pr-9 pl-2 transition-colors",
                            isActive ? "bg-hover" : "hover:bg-raised",
                          )
                        }
                      >
                        <span className="block truncate text-sm font-medium">{c.title}</span>
                        <span className="text-xs text-fg-3">{ago(c.updatedAt)}</span>
                      </NavLink>
                      <IconButton
                        label={`Delete ${c.title}`}
                        icon={Trash2}
                        className="absolute! top-1/2 right-1 -translate-y-1/2 opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:opacity-100"
                        onClick={() => setDeleting(c)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ));
          }}
        </Load>
      </nav>
      {deleting && <DeleteDialog conversation={deleting} onClose={() => setDeleting(null)} />}
    </div>
  );
}
