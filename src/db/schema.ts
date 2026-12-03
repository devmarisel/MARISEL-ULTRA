import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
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
