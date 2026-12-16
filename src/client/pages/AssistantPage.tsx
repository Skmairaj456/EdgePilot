import { MessagesSquare } from "lucide-react";
import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { useApi, useResource } from "../api/context.ts";
import { Composer } from "../components/chat/Composer.tsx";
import { ConversationList } from "../components/chat/ConversationList.tsx";
import { MessageList } from "../components/chat/MessageList.tsx";
import { Welcome } from "../components/chat/Welcome.tsx";
import { Page } from "../components/layout/Page.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Dialog } from "../components/ui/Dialog.tsx";
import { Load } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toasts.tsx";

const titleFrom = (content: string) => {
  const line = content.split("\n").find((l) => l.trim()) ?? "New conversation";
  return line.length > 60 ? `${line.slice(0, 57).trimEnd()}...` : line;
};

export default function AssistantPage() {
  const { conversationId } = useParams();
  const api = useApi();
  const toast = useToast();
  const navigate = useNavigate();
  const [listAt, setListAt] = useState<string | null>(null);
  // Unsent text for each conversation, so that switching or a failure never loses it.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const setDraft = (key: string, text: string) =>
    setDrafts((current) => ({ ...current, [key]: text }));
  const [waitingIn, setWaitingIn] = useState<string | null>(null);
  const resource = useResource(`conversation:${conversationId ?? "new"}`, async (a) =>
    conversationId ? a.getConversation(conversationId) : null,
  );
  const here = conversationId ?? "new";
  const waiting = waitingIn !== null && waitingIn === here;

  async function send(content: string) {
    setWaitingIn(here);
    setDraft(here, "");
    let id = conversationId;
    try {
      if (!id) {
        id = (await api.createConversation(titleFrom(content))).id;
        setWaitingIn(id);
        void navigate(`/assistant/${id}`);
      }
      await api.sendMessage(id, content);
    } catch {
      toast("The message was not sent. Your text is still in the box.");
      setDraft(id ?? "new", content);
    } finally {
      setWaitingIn(null);
    }
  }

  return (
    <Page
      full
      title={resource.data?.title ?? "AI Assistant"}
      crumbs={conversationId ? [{ to: "/assistant", label: "AI Assistant" }] : undefined}
    >
      <div className="flex h-full">
        <aside
          aria-label="Conversation history"
          className="hidden w-64 shrink-0 border-r border-line md:block"
        >
          <ConversationList />
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="border-b border-line px-4 py-2 md:hidden">
            <Button icon={MessagesSquare} onClick={() => setListAt(here)}>
              Conversations
            </Button>
          </div>
          {conversationId ? (
            <Load resource={resource} back={{ to: "/assistant", label: "New conversation" }}>
              {(conversation) =>
                conversation && <MessageList conversation={conversation} waiting={waiting} />
              }
            </Load>
          ) : (
            <Welcome disabled={waiting} onPick={(prompt) => void send(prompt)} />
          )}
          {!resource.error && (
            <Composer
              key={here}
              busy={waitingIn !== null}
              note={
                api.source === "demo"
                  ? "Demo mode: no AI model is connected, and messages stay in this tab."
                  : "EdgePilot can be wrong. Check the evidence before you act."
              }
              text={drafts[here] ?? ""}
              onChange={(text) => setDraft(here, text)}
              onSend={() => void send((drafts[here] ?? "").trim())}
            />
          )}
        </div>
      </div>
      {listAt === here && (
        <Dialog title="Conversations" onClose={() => setListAt(null)}>
          <div className="h-[60dvh]">
            <ConversationList />
          </div>
        </Dialog>
      )}
    </Page>
  );
}
