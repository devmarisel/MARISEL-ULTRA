import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('user'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const workspaceBookmarks = pgTable('workspace_bookmarks', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  targetTab: text('target_tab').notNull().default('overview'),
  notes: text('notes').notNull().default(''),
  pinned: boolean('pinned').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cloudWorkspaceEntries = pgTable('cloud_workspace_entries', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  folder: text('folder').notNull().default('projects'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const whatsappAuthEntries = pgTable(
  'whatsapp_auth_entries',
  {
    id: serial('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    authKey: text('auth_key').notNull(),
    dataJson: text('data_json').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_auth_tenant_key_idx').on(
      table.tenantId,
      table.authKey
    ),
  ]
);

export const whatsappTenantStates = pgTable('whatsapp_tenant_states', {
  id: serial('id').primaryKey(),
  tenantId: text('tenant_id').notNull().unique(),
  configJson: text('config_json'),
  knownChatsJson: text('known_chats_json'),
  chatbotChatsJson: text('chatbot_chats_json'),
  statsJson: text('stats_json'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const dashboardAccounts = pgTable('dashboard_accounts', {
  id: serial('id').primaryKey(),
  accountId: text('account_id').notNull().unique(),
  email: text('email').notNull(),
  accountJson: text('account_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  bookmarks: many(workspaceBookmarks),
  cloudEntries: many(cloudWorkspaceEntries),
}));

export const workspaceBookmarksRelations = relations(
  workspaceBookmarks,
  ({ one }) => ({
    owner: one(users, {
      fields: [workspaceBookmarks.userId],
      references: [users.id],
    }),
  })
);

export const cloudWorkspaceEntriesRelations = relations(
  cloudWorkspaceEntries,
  ({ one }) => ({
    owner: one(users, {
      fields: [cloudWorkspaceEntries.userId],
      references: [users.id],
    }),
  })
);
