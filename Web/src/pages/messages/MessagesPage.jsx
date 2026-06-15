import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import api from "../../services/api";
import { resolveAssetUrl } from "../../services/assetUrl";
import { getRealtimeChatSocket } from "../../services/realtimeChat";
import { getSession } from "../../services/session";

function statusIcon(status) {
  if (status === "read") {
    return <span className="chat-status chat-status-read">Seen</span>;
  }
  if (status === "delivered") {
    return <span className="chat-status chat-status-delivered">Delivered</span>;
  }
  return <span className="chat-status chat-status-sent">Sent</span>;
}

function formatConversationMeta(conversation) {
  if (!conversation) {
    return "";
  }

  if (conversation.conversation_type === "contract") {
    return `${conversation.contract_university_name || "University"} / ${conversation.contract_company_name || "Company"}`;
  }

  return conversation.other_user_role || "contact";
}

function formatRoleLabel(role) {
  if (role === "hr") {
    return "HR";
  }
  if (role === "university") {
    return "University";
  }
  if (role === "admin") {
    return "Admin";
  }
  return role || "Contact";
}

function getInitials(name) {
  return String(name || "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";
}

function formatConversationPreview(conversation, currentUserId) {
  if (!conversation) {
    return "";
  }

  if (conversation.last_message_deleted_at) {
    return "Message deleted";
  }

  if (conversation.last_message_text) {
    const prefix =
      Number(conversation.last_message_sender_user_id) === Number(currentUserId) ? "You: " : "";
    return `${prefix}${conversation.last_message_text}`;
  }

  if (conversation.conversation_type === "contract") {
    return "Contract conversation";
  }

  return "Open conversation";
}

function formatTimestamp(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }

  const now = new Date();
  const isSameDay = date.toDateString() === now.toDateString();

  if (isSameDay) {
    return new Intl.DateTimeFormat("en", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }

  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }).format(date);
}

function renderAttachment(attachment) {
  const fileUrl = resolveAssetUrl(attachment.file_path);
  const kind = attachment.attachment_kind;

  if (kind === "image") {
    return (
      <a key={attachment.id} href={fileUrl} download={attachment.original_name} className="chat-attachment chat-attachment-image">
        <img src={fileUrl} alt={attachment.original_name} />
      </a>
    );
  }

  if (kind === "video") {
    return (
      <div key={attachment.id} className="chat-attachment chat-attachment-video">
        <video controls src={fileUrl} />
        <a href={fileUrl} download={attachment.original_name}>Download {attachment.original_name}</a>
      </div>
    );
  }

  return (
    <a
      key={attachment.id}
      href={fileUrl}
      download={attachment.original_name}
      className="chat-attachment chat-attachment-file"
    >
      <strong>{attachment.original_name}</strong>
      <span>Download file</span>
    </a>
  );
}

function updateMessageStatus(items, nextStatus) {
  let updated = false;

  const nextItems = items.map((item) => {
    if (!item || item.status === "read" || item.status === nextStatus || !item.status) {
      return item;
    }

    updated = true;
    return { ...item, status: nextStatus };
  });

  return updated ? nextItems : items;
}

function MessagesPage() {
  const session = getSession();
  const currentUserId = session?.user?.id;
  const [searchParams, setSearchParams] = useSearchParams();
  const [contacts, setContacts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [conversationSearch, setConversationSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [threadLoading, setThreadLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [autoOpenKey, setAutoOpenKey] = useState("");
  const listEndRef = useRef(null);

  const filteredConversations = useMemo(() => {
    const query = conversationSearch.trim().toLowerCase();
    if (!query) {
      return conversations;
    }

    return conversations.filter((conversation) => {
      const haystack = [
        conversation.other_user_name,
        conversation.other_user_role,
        conversation.contract_company_name,
        conversation.contract_university_name,
        conversation.last_message_text,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [conversationSearch, conversations]);

  const availableContacts = useMemo(() => {
    const openConversationUserIds = new Set(
      conversations.map((conversation) => Number(conversation.other_user_id))
    );

    return contacts.filter((contact) => !openConversationUserIds.has(Number(contact.id)));
  }, [contacts, conversations]);

  const markConversationAsRead = useCallback(async (conversationId) => {
    if (!conversationId) {
      return;
    }

    await api.post(`/messages/conversations/${conversationId}/read`);
  }, []);

  const loadBootstrap = useCallback(async () => {
    const response = await api.get("/messages/bootstrap");
    const nextContacts = response.data.contacts || [];
    const nextConversations = response.data.conversations || [];
    setContacts(nextContacts);
    setConversations(nextConversations);

    setSelectedConversation((current) => {
      if (!current?.id) {
        return current;
      }
      return nextConversations.find((item) => Number(item.id) === Number(current.id)) || current;
    });

    return response.data;
  }, []);

  const loadConversationMessages = useCallback(async (conversationId) => {
    setThreadLoading(true);
    try {
      const response = await api.get(`/messages/conversations/${conversationId}/messages`);
      setSelectedConversation(response.data.conversation || null);
      setMessages(response.data.messages || []);
      await markConversationAsRead(conversationId);
    } finally {
      setThreadLoading(false);
    }
  }, [markConversationAsRead]);

  const ensureConversationFromQuery = useCallback(async () => {
    const contractId = searchParams.get("contractId");
    const contactUserId = searchParams.get("contactUserId");
    const directConversationId = searchParams.get("conversationId");
    const modeKey = `${contractId || ""}:${contactUserId || ""}:${directConversationId || ""}`;

    if (!modeKey || modeKey === "::" || modeKey === autoOpenKey) {
      return null;
    }

    if (directConversationId) {
      const targetId = Number(directConversationId);
      if (targetId) {
        setSelectedConversationId(targetId);
        setAutoOpenKey(modeKey);
        setSearchParams({}, { replace: true });
        return { id: targetId };
      }
    }

    if (contractId) {
      const response = await api.post(`/messages/contracts/${contractId}/conversation`);
      const conversation = response.data.conversation || null;
      setSelectedConversationId(conversation?.id || null);
      setSelectedConversation(conversation);
      setAutoOpenKey(modeKey);
      setSearchParams({}, { replace: true });
      return conversation;
    }

    if (contactUserId) {
      const response = await api.post("/messages/conversations/direct", {
        otherUserId: Number(contactUserId),
      });
      const conversation = response.data.conversation || null;
      setSelectedConversationId(conversation?.id || null);
      setSelectedConversation(conversation);
      setAutoOpenKey(modeKey);
      setSearchParams({}, { replace: true });
      return conversation;
    }

    return null;
  }, [autoOpenKey, searchParams, setSearchParams]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      setLoading(true);
      setError("");
      try {
        const data = await loadBootstrap();
        if (!mounted) {
          return;
        }

        const queryConversation = await ensureConversationFromQuery();
        if (!mounted) {
          return;
        }

        const initialConversationId =
          queryConversation?.id ||
          data.conversations?.[0]?.id ||
          null;

        setSelectedConversationId((current) => current || initialConversationId);
      } catch (err) {
        if (mounted) {
          setError(err.response?.data?.message || "Failed to load messages.");
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    init();
    return () => {
      mounted = false;
    };
  }, [ensureConversationFromQuery, loadBootstrap]);

  useEffect(() => {
    if (loading) {
      return undefined;
    }

    const socket = getRealtimeChatSocket(session?.token);
    if (!socket) {
      return undefined;
    }

    function handleNewMessage(payload) {
      if (Number(payload?.conversationId) === Number(selectedConversationId)) {
        setMessages((current) => {
          const exists = current.some((item) => Number(item.id) === Number(payload.message?.id));
          return exists ? current : [...current, payload.message];
        });

        if (Number(payload?.message?.sender_user_id) !== Number(currentUserId)) {
          markConversationAsRead(payload.conversationId).catch(() => {});
        }
      }

      loadBootstrap().catch(() => {});
    }

    function handleDeletedMessage(payload) {
      if (Number(payload?.conversationId) === Number(selectedConversationId)) {
        setMessages((current) =>
          current.map((item) =>
            Number(item.id) === Number(payload.message?.id) ? { ...item, ...payload.message } : item
          )
        );
      }
      loadBootstrap().catch(() => {});
    }

    function handleRead(payload) {
      if (Number(payload?.conversationId) === Number(selectedConversationId)) {
        setMessages((current) => updateMessageStatus(current, "read"));
      }
      loadBootstrap().catch(() => {});
    }

    function handleDelivered(payload) {
      if (Number(payload?.conversationId) === Number(selectedConversationId)) {
        setMessages((current) => updateMessageStatus(current, "delivered"));
      }
      loadBootstrap().catch(() => {});
    }

    function handleConversationUpdated() {
      loadBootstrap().catch(() => {});
    }

    socket.on("message:new", handleNewMessage);
    socket.on("message:deleted", handleDeletedMessage);
    socket.on("message:delivered", handleDelivered);
    socket.on("message:read", handleRead);
    socket.on("conversation:updated", handleConversationUpdated);

    return () => {
      socket.off("message:new", handleNewMessage);
      socket.off("message:deleted", handleDeletedMessage);
      socket.off("message:delivered", handleDelivered);
      socket.off("message:read", handleRead);
      socket.off("conversation:updated", handleConversationUpdated);
    };
  }, [
    currentUserId,
    loadBootstrap,
    loading,
    markConversationAsRead,
    selectedConversationId,
    session?.token,
  ]);

  useEffect(() => {
    if (!selectedConversationId) {
      setSelectedConversation(null);
      setMessages([]);
      return undefined;
    }

    const socket = getRealtimeChatSocket(session?.token);
    function joinConversationRoom() {
      socket?.emit("conversation:join", selectedConversationId);
    }

    if (socket?.connected) {
      joinConversationRoom();
    } else {
      socket?.once("connect", joinConversationRoom);
    }

    loadConversationMessages(selectedConversationId).catch((err) => {
      setError(err.response?.data?.message || "Failed to load conversation messages.");
    });

    return () => {
      socket?.off("connect", joinConversationRoom);
      socket?.emit("conversation:leave", selectedConversationId);
    };
  }, [loadConversationMessages, selectedConversationId, session?.token]);

  useEffect(() => {
    if (!loading) {
      ensureConversationFromQuery()
        .then((conversation) => {
          if (conversation?.id) {
            setSelectedConversationId(conversation.id);
          }
        })
        .catch(() => {});
    }
  }, [ensureConversationFromQuery, loading, searchParams]);

  useEffect(() => {
    if (!selectedConversationId && conversations.length > 0) {
      setSelectedConversationId(conversations[0].id);
    }
  }, [conversations, selectedConversationId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function handleSendMessage(event) {
    event.preventDefault();
    if (!selectedConversation?.id) {
      return;
    }

    const trimmedDraft = draft.trim();
    if (!trimmedDraft && attachments.length === 0) {
      return;
    }

    setSending(true);
    setError("");
    try {
      const body = new FormData();
      body.append("textContent", trimmedDraft);
      attachments.forEach((file) => body.append("attachments", file));

      const response = await api.post(
        `/messages/conversations/${selectedConversation.id}/messages`,
        body,
        { headers: { "Content-Type": "multipart/form-data" } }
      );

      setMessages((current) => {
        const exists = current.some((item) => Number(item.id) === Number(response.data.message?.id));
        return exists ? current : [...current, response.data.message];
      });
      setDraft("");
      setAttachments([]);
      await loadBootstrap();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  async function handleDeleteMessage(messageId) {
    if (!selectedConversation?.id) {
      return;
    }

    try {
      await api.delete(`/messages/conversations/${selectedConversation.id}/messages/${messageId}`);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to delete message.");
    }
  }

  async function handleOpenDirectConversation(otherUserId) {
    try {
      const response = await api.post("/messages/conversations/direct", { otherUserId });
      const conversation = response.data.conversation || null;
      setSelectedConversationId(conversation?.id || null);
      setSelectedConversation(conversation);
      await loadBootstrap();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to open conversation.");
    }
  }

  return (
    <section className="chat-page">
      <div className="panel chat-shell">
        <aside className="chat-sidebar">
          <div className="chat-sidebar-top">
            <div>
              <p className="admin-kicker">Messages</p>
              <h2>All Conversations</h2>
              <p className="chat-sidebar-copy">
                Pick any conversation from the list to open it.
              </p>
            </div>
            <div className="chat-sidebar-search">
              <input
                type="search"
                placeholder="Search conversations"
                value={conversationSearch}
                onChange={(event) => setConversationSearch(event.target.value)}
              />
            </div>
          </div>

          {error ? <div className="error-text">{error}</div> : null}

          <div className="chat-conversation-list">
            {loading ? <p className="chat-sidebar-empty">Loading conversations...</p> : null}
            {!loading && filteredConversations.length === 0 ? (
              <p className="chat-sidebar-empty">No conversations found.</p>
            ) : null}
            {filteredConversations.map((conversation) => {
              const isActive = Number(selectedConversationId) === Number(conversation.id);
              return (
                <button
                  type="button"
                  key={conversation.id}
                  className={`chat-conversation-item ${isActive ? "active" : ""}`}
                  onClick={() => setSelectedConversationId(conversation.id)}
                >
                  <div className="chat-conversation-avatar">
                    {getInitials(conversation.other_user_name)}
                  </div>
                  <div className="chat-conversation-main">
                    <div className="chat-conversation-head">
                      <strong>{conversation.other_user_name}</strong>
                      <span>{formatTimestamp(conversation.last_message_created_at || conversation.updated_at)}</span>
                    </div>
                    <div className="chat-conversation-subhead">
                      <span>{formatConversationMeta(conversation)}</span>
                      {conversation.unread_count > 0 ? <em>{conversation.unread_count}</em> : null}
                    </div>
                    <p>{formatConversationPreview(conversation, currentUserId)}</p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="chat-contact-panel">
            <div className="chat-contact-panel-head">
              <h3>Start New Chat</h3>
              <span>{availableContacts.length} available</span>
            </div>
            <div className="chat-contact-list">
              {availableContacts.length === 0 ? (
                <p className="chat-sidebar-empty">All available contacts already have conversations.</p>
              ) : null}
              {availableContacts.map((contact) => (
                <button
                  type="button"
                  key={contact.id}
                  className="chat-contact-item"
                  onClick={() => handleOpenDirectConversation(contact.id)}
                >
                  <div className="chat-contact-avatar">{getInitials(contact.full_name)}</div>
                  <div className="chat-contact-content">
                    <strong>{contact.full_name}</strong>
                    <span>{formatRoleLabel(contact.role)}</span>
                    <small>{contact.company_name || contact.university_name || contact.email}</small>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <article className="chat-thread">
          {!selectedConversation ? (
            <div className="chat-thread-empty">
              <div className="chat-thread-empty-card">
                <strong>No conversation selected</strong>
                <p>Choose a conversation from the left side to view its messages.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="chat-thread-header">
                <div className="chat-thread-person">
                  <div className="chat-thread-avatar">
                    {getInitials(selectedConversation.other_user_name)}
                  </div>
                  <div>
                    <h3>{selectedConversation.other_user_name}</h3>
                    <p>{formatConversationMeta(selectedConversation)}</p>
                  </div>
                </div>
                <div className="chat-thread-badges">
                  <span className="role-pill">{formatRoleLabel(selectedConversation.other_user_role)}</span>
                  {selectedConversation.conversation_type === "contract" ? (
                    <span className="chat-contract-badge">
                      Contract: {selectedConversation.contract_status || "active"}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="chat-message-list">
                {threadLoading ? <p className="chat-sidebar-empty">Loading messages...</p> : null}
                {!threadLoading && messages.length === 0 ? (
                  <div className="chat-thread-empty-card slim">
                    <strong>No messages yet</strong>
                    <p>Start the conversation from the composer below.</p>
                  </div>
                ) : null}
                {messages.map((message) => {
                  const isMine = Number(message.sender_user_id) === Number(currentUserId);
                  const hasDeleted = Boolean(message.deleted_at);
                  return (
                    <div key={message.id} className={`chat-row ${isMine ? "mine" : "their"}`}>
                      <div className={`chat-bubble ${isMine ? "mine" : "their"}`}>
                        <div className="chat-bubble-meta">
                          <strong>{isMine ? "You" : message.sender_name}</strong>
                          <span>{String(message.created_at).replace("T", " ").slice(0, 16)}</span>
                        </div>

                        {hasDeleted ? (
                          <p className="chat-deleted-text">This message was deleted.</p>
                        ) : (
                          <>
                            {message.text_content ? <p>{message.text_content}</p> : null}
                            {(message.attachments || []).length > 0 ? (
                              <div className="chat-attachment-grid">
                                {message.attachments.map((attachment) => renderAttachment(attachment))}
                              </div>
                            ) : null}
                          </>
                        )}

                        <div className="chat-bubble-actions">
                          <span>{isMine ? statusIcon(message.status) : null}</span>
                          {isMine && !hasDeleted ? (
                            <button type="button" onClick={() => handleDeleteMessage(message.id)}>
                              Delete
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={listEndRef} />
              </div>

              <form className="chat-composer" onSubmit={handleSendMessage}>
                <textarea
                  className="text-area chat-composer-input"
                  placeholder={`Message ${selectedConversation.other_user_name}`}
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                />
                <div className="chat-composer-actions">
                  <label className="chat-upload">
                    <span>Attach files</span>
                    <input
                      type="file"
                      multiple
                      accept=".png,.jpg,.jpeg,.gif,.webp,.mp4,.mov,.avi,.mkv,.webm,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar"
                      onChange={(event) => setAttachments(Array.from(event.target.files || []))}
                    />
                  </label>
                  <button type="submit" disabled={sending}>
                    {sending ? "Sending..." : "Send"}
                  </button>
                </div>
                {attachments.length > 0 ? (
                  <div className="chat-selected-files">
                    {attachments.map((file) => (
                      <span key={`${file.name}-${file.lastModified}`}>{file.name}</span>
                    ))}
                  </div>
                ) : null}
              </form>
            </>
          )}
        </article>
      </div>
    </section>
  );
}

export default MessagesPage;
