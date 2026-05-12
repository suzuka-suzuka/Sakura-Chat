import type { ArtifactKind } from "@/components/chat/artifact";
import type { VisibilityType } from "@/components/chat/visibility-selector";
import { generateUUID } from "../utils";
import type {
  Chat,
  DBMessage,
  Document,
  Stream,
  Suggestion,
  User,
  Vote,
} from "./schema";
import { generateHashedPassword } from "./utils";

type MemoryState = {
  users: User[];
  chats: Chat[];
  messages: DBMessage[];
  votes: Vote[];
  documents: Document[];
  suggestions: Suggestion[];
  streams: Stream[];
};

const globalForMemoryDb = globalThis as typeof globalThis & {
  __sakuraMemoryDb?: MemoryState;
};

const store: MemoryState = globalForMemoryDb.__sakuraMemoryDb ?? {
  users: [],
  chats: [],
  messages: [],
  votes: [],
  documents: [],
  suggestions: [],
  streams: [],
};

globalForMemoryDb.__sakuraMemoryDb = store;

function createUserRecord({
  email,
  password,
  isAnonymous = false,
}: {
  email: string;
  password: string;
  isAnonymous?: boolean;
}): User {
  const now = new Date();

  return {
    id: generateUUID(),
    email,
    password,
    name: null,
    emailVerified: false,
    image: null,
    isAnonymous,
    createdAt: now,
    updatedAt: now,
  };
}

export function getUser(email: string): User[] {
  return store.users.filter((user) => user.email === email);
}

export function createUser(email: string, password: string) {
  const selectedUser = createUserRecord({
    email,
    password: generateHashedPassword(password),
  });

  store.users.push(selectedUser);
  return selectedUser;
}

export function createGuestUser() {
  const selectedUser = createUserRecord({
    email: `guest-${Date.now()}`,
    password: generateHashedPassword(generateUUID()),
    isAnonymous: true,
  });

  store.users.push(selectedUser);
  return [{ id: selectedUser.id, email: selectedUser.email }];
}

export function saveChat({
  id,
  userId,
  title,
  visibility,
}: {
  id: string;
  userId: string;
  title: string;
  visibility: VisibilityType;
}) {
  const selectedChat: Chat = {
    id,
    userId,
    title,
    visibility,
    createdAt: new Date(),
  };

  store.chats.push(selectedChat);
  return selectedChat;
}

export function deleteChatById({ id }: { id: string }) {
  const selectedChat = store.chats.find((chat) => chat.id === id);
  store.votes = store.votes.filter((vote) => vote.chatId !== id);
  store.messages = store.messages.filter((message) => message.chatId !== id);
  store.streams = store.streams.filter((stream) => stream.chatId !== id);
  store.chats = store.chats.filter((chat) => chat.id !== id);

  return selectedChat;
}

export function deleteAllChatsByUserId({ userId }: { userId: string }) {
  const chatIds = new Set(
    store.chats.filter((chat) => chat.userId === userId).map((chat) => chat.id)
  );

  if (chatIds.size === 0) {
    return { deletedCount: 0 };
  }

  store.votes = store.votes.filter((vote) => !chatIds.has(vote.chatId));
  store.messages = store.messages.filter(
    (message) => !chatIds.has(message.chatId)
  );
  store.streams = store.streams.filter((stream) => !chatIds.has(stream.chatId));
  store.chats = store.chats.filter((chat) => chat.userId !== userId);

  return { deletedCount: chatIds.size };
}

export function getChatsByUserId({
  id,
  limit,
  startingAfter,
  endingBefore,
}: {
  id: string;
  limit: number;
  startingAfter: string | null;
  endingBefore: string | null;
}) {
  const selectedChat = startingAfter
    ? store.chats.find((chat) => chat.id === startingAfter)
    : endingBefore
      ? store.chats.find((chat) => chat.id === endingBefore)
      : null;

  let filteredChats = store.chats.filter((chat) => chat.userId === id);

  if (startingAfter && selectedChat) {
    filteredChats = filteredChats.filter(
      (chat) => chat.createdAt > selectedChat.createdAt
    );
  }

  if (endingBefore && selectedChat) {
    filteredChats = filteredChats.filter(
      (chat) => chat.createdAt < selectedChat.createdAt
    );
  }

  filteredChats = filteredChats.sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );

  const extendedLimit = limit + 1;
  const page = filteredChats.slice(0, extendedLimit);
  const hasMore = page.length > limit;

  return {
    chats: hasMore ? page.slice(0, limit) : page,
    hasMore,
  };
}

export function getChatById({ id }: { id: string }) {
  return store.chats.find((chat) => chat.id === id) ?? null;
}

export function saveMessages({ messages }: { messages: DBMessage[] }) {
  store.messages.push(...messages);
  return messages;
}

export function updateMessage({
  id,
  parts,
}: {
  id: string;
  parts: DBMessage["parts"];
}) {
  const selectedMessage = store.messages.find((message) => message.id === id);

  if (selectedMessage) {
    selectedMessage.parts = parts;
  }

  return selectedMessage;
}

export function getMessagesByChatId({ id }: { id: string }) {
  return store.messages
    .filter((message) => message.chatId === id)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export function voteMessage({
  chatId,
  messageId,
  type,
}: {
  chatId: string;
  messageId: string;
  type: "up" | "down";
}) {
  const existingVote = store.votes.find(
    (vote) => vote.chatId === chatId && vote.messageId === messageId
  );

  if (existingVote) {
    existingVote.isUpvoted = type === "up";
    return existingVote;
  }

  const selectedVote: Vote = {
    chatId,
    messageId,
    isUpvoted: type === "up",
  };

  store.votes.push(selectedVote);
  return selectedVote;
}

export function getVotesByChatId({ id }: { id: string }) {
  return store.votes.filter((vote) => vote.chatId === id);
}

export function saveDocument({
  id,
  title,
  kind,
  content,
  userId,
}: {
  id: string;
  title: string;
  kind: ArtifactKind;
  content: string;
  userId: string;
}) {
  const selectedDocument: Document = {
    id,
    title,
    kind,
    content,
    userId,
    createdAt: new Date(),
  };

  store.documents.push(selectedDocument);
  return [selectedDocument];
}

export function updateDocumentContent({
  id,
  content,
}: {
  id: string;
  content: string;
}) {
  const selectedDocument = [...store.documents]
    .filter((document) => document.id === id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

  if (!selectedDocument) {
    return [];
  }

  selectedDocument.content = content;
  return [selectedDocument];
}

export function getDocumentsById({ id }: { id: string }) {
  return store.documents
    .filter((document) => document.id === id)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
}

export function getDocumentById({ id }: { id: string }) {
  return [...store.documents]
    .filter((document) => document.id === id)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
}

export function deleteDocumentsByIdAfterTimestamp({
  id,
  timestamp,
}: {
  id: string;
  timestamp: Date;
}) {
  const deletedDocuments = store.documents.filter(
    (document) => document.id === id && document.createdAt > timestamp
  );

  store.suggestions = store.suggestions.filter(
    (suggestion) =>
      !(
        suggestion.documentId === id && suggestion.documentCreatedAt > timestamp
      )
  );
  store.documents = store.documents.filter(
    (document) => !(document.id === id && document.createdAt > timestamp)
  );

  return deletedDocuments;
}

export function saveSuggestions({
  suggestions,
}: {
  suggestions: Suggestion[];
}) {
  store.suggestions.push(...suggestions);
  return suggestions;
}

export function getSuggestionsByDocumentId({
  documentId,
}: {
  documentId: string;
}) {
  return store.suggestions.filter(
    (suggestion) => suggestion.documentId === documentId
  );
}

export function getMessageById({ id }: { id: string }) {
  return store.messages.filter((message) => message.id === id);
}

export function deleteMessagesByChatIdAfterTimestamp({
  chatId,
  timestamp,
}: {
  chatId: string;
  timestamp: Date;
}) {
  const deletedMessageIds = new Set(
    store.messages
      .filter(
        (message) => message.chatId === chatId && message.createdAt >= timestamp
      )
      .map((message) => message.id)
  );

  store.votes = store.votes.filter(
    (vote) => !(vote.chatId === chatId && deletedMessageIds.has(vote.messageId))
  );
  store.messages = store.messages.filter(
    (message) => !(message.chatId === chatId && message.createdAt >= timestamp)
  );
}

export function updateChatVisibilityById({
  chatId,
  visibility,
}: {
  chatId: string;
  visibility: "private" | "public";
}) {
  const selectedChat = store.chats.find((chat) => chat.id === chatId);

  if (selectedChat) {
    selectedChat.visibility = visibility;
  }

  return selectedChat;
}

export function updateChatTitleById({
  chatId,
  title,
}: {
  chatId: string;
  title: string;
}) {
  const selectedChat = store.chats.find((chat) => chat.id === chatId);

  if (selectedChat) {
    selectedChat.title = title;
  }
}

export function getMessageCountByUserId({
  id,
  differenceInHours,
}: {
  id: string;
  differenceInHours: number;
}) {
  const cutoffTime = new Date(Date.now() - differenceInHours * 60 * 60 * 1000);
  const userChatIds = new Set(
    store.chats.filter((chat) => chat.userId === id).map((chat) => chat.id)
  );

  return store.messages.filter(
    (message) =>
      userChatIds.has(message.chatId) &&
      message.createdAt >= cutoffTime &&
      message.role === "user"
  ).length;
}

export function createStreamId({
  streamId,
  chatId,
}: {
  streamId: string;
  chatId: string;
}) {
  const selectedStream: Stream = {
    id: streamId,
    chatId,
    createdAt: new Date(),
  };

  store.streams.push(selectedStream);
}

export function getStreamIdsByChatId({ chatId }: { chatId: string }) {
  return store.streams
    .filter((stream) => stream.chatId === chatId)
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map(({ id }) => id);
}

export const memoryDb = {
  createGuestUser,
  createStreamId,
  createUser,
  deleteAllChatsByUserId,
  deleteChatById,
  deleteDocumentsByIdAfterTimestamp,
  deleteMessagesByChatIdAfterTimestamp,
  getChatById,
  getChatsByUserId,
  getDocumentById,
  getDocumentsById,
  getMessageById,
  getMessageCountByUserId,
  getMessagesByChatId,
  getStreamIdsByChatId,
  getSuggestionsByDocumentId,
  getUser,
  getVotesByChatId,
  saveChat,
  saveDocument,
  saveMessages,
  saveSuggestions,
  updateChatTitleById,
  updateChatVisibilityById,
  updateDocumentContent,
  updateMessage,
  voteMessage,
};
