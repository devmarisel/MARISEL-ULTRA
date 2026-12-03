import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users, workspaceBookmarks } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, role = 'user') {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        role,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database upsert user failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function getUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function listUserBookmarks(userId: number) {
  try {
    return await db
      .select()
      .from(workspaceBookmarks)
      .where(eq(workspaceBookmarks.userId, userId))
      .orderBy(desc(workspaceBookmarks.createdAt));
  } catch (error) {
    console.error('Database query failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function createUserBookmark(
  userId: number,
  title: string,
  targetTab: string,
  notes: string,
  pinned = false
) {
  try {
    const result = await db
      .insert(workspaceBookmarks)
      .values({
        userId,
        title: title.slice(0, 120),
        targetTab: targetTab.slice(0, 64),
        notes: notes.slice(0, 500),
        pinned,
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database insert failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}

export async function deleteUserBookmark(userId: number, bookmarkId: number) {
  try {
    await db
      .delete(workspaceBookmarks)
      .where(
        and(
          eq(workspaceBookmarks.id, bookmarkId),
          eq(workspaceBookmarks.userId, userId)
        )
      );
  } catch (error) {
    console.error('Database delete failed:', error);
    throw new Error('Database query failed. Please try again later.', {
      cause: error,
    });
  }
}
