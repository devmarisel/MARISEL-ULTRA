import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataTypeMap,
} from '@whiskeysockets/baileys';
import { and, eq, inArray } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import { db, isCloudSqlConfigured } from '../../src/db/index.ts';
import { whatsappAuthEntries } from '../../src/db/schema.ts';

const fixFileName = (file: string): string =>
  file.replace(/\//g, '__').replace(/:/g, '-');

const tenantMemoryMaps = new Map<string, Map<string, string>>();
const tenantWriteQueues = new Map<string, Promise<void>>();
const registeredCredsCache = new Map<string, boolean>();

function enqueueTenantDbOp(tenantId: string, fn: () => Promise<void>): Promise<void> {
  const prev = tenantWriteQueues.get(tenantId) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(fn)
    .catch((err) => {
      console.error(`[AuthStore:${tenantId}] DB persistence warning:`, err);
    });
  tenantWriteQueues.set(tenantId, next);
  return next;
}

async function upsertAuthKeyInDb(
  tenantId: string,
  authKey: string,
  dataJson: string
): Promise<void> {
  if (!isCloudSqlConfigured()) return;
  await db
    .insert(whatsappAuthEntries)
    .values({
      tenantId,
      authKey,
      dataJson,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [whatsappAuthEntries.tenantId, whatsappAuthEntries.authKey],
      set: {
        dataJson,
        updatedAt: new Date(),
      },
    });
}

async function deleteAuthKeysInDb(tenantId: string, authKeys: string[]): Promise<void> {
  if (!isCloudSqlConfigured() || authKeys.length === 0) return;
  await db
    .delete(whatsappAuthEntries)
    .where(
      and(
        eq(whatsappAuthEntries.tenantId, tenantId),
        inArray(whatsappAuthEntries.authKey, authKeys)
      )
    );
}

function writeDiskAuthFile(authDir: string, authKey: string, dataJson: string): void {
  try {
    if (!fs.existsSync(authDir)) {
      fs.mkdirSync(authDir, { recursive: true });
    }
    const filePath = path.join(authDir, `${fixFileName(authKey)}.json`);
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, dataJson, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch {
    // Non-fatal if container disk is ephemeral or read-only
  }
}

function removeDiskAuthFile(authDir: string, authKey: string): void {
  try {
    const filePath = path.join(authDir, `${fixFileName(authKey)}.json`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Ignore
  }
}

function loadDiskEntries(authDir: string): Map<string, string> {
  const result = new Map<string, string>();
  try {
    if (!fs.existsSync(authDir)) return result;
    for (const file of fs.readdirSync(authDir)) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(authDir, file);
      if (!fs.statSync(fullPath).isFile()) continue;
      const key = file.slice(0, -5);
      const raw = fs.readFileSync(fullPath, 'utf8');
      if (raw) {
        result.set(key, raw);
      }
    }
  } catch {
    // Ignore disk scan failure
  }
  return result;
}

function isCredsRegistered(rawCredsJson: string | undefined): boolean {
  if (!rawCredsJson) return false;
  try {
    const parsed = JSON.parse(rawCredsJson, BufferJSON.reviver) as Partial<AuthenticationCreds>;
    return Boolean(parsed?.registered === true && parsed?.me?.id);
  } catch {
    return false;
  }
}

export async function hydrateAuthCacheFromDb(): Promise<string[]> {
  const registeredTenants = new Set<string>();
  if (!isCloudSqlConfigured()) return [];

  try {
    const rows = await db
      .select({
        tenantId: whatsappAuthEntries.tenantId,
        authKey: whatsappAuthEntries.authKey,
        dataJson: whatsappAuthEntries.dataJson,
      })
      .from(whatsappAuthEntries);

    for (const row of rows) {
      let map = tenantMemoryMaps.get(row.tenantId);
      if (!map) {
        map = new Map<string, string>();
        tenantMemoryMaps.set(row.tenantId, map);
      }
      map.set(row.authKey, row.dataJson);
      if (row.authKey === 'creds') {
        const reg = isCredsRegistered(row.dataJson);
        registeredCredsCache.set(row.tenantId, reg);
        if (reg) {
          registeredTenants.add(row.tenantId);
        }
      }
    }
  } catch (err) {
    console.error('[AuthStore] Failed to hydrate auth sessions from Cloud SQL:', err);
  }

  return Array.from(registeredTenants);
}

export function hasRegisteredSessionCached(tenantId: string, authDir: string): boolean {
  const mem = tenantMemoryMaps.get(tenantId)?.get('creds');
  if (mem) {
    const reg = isCredsRegistered(mem);
    registeredCredsCache.set(tenantId, reg);
    return reg;
  }
  const cached = registeredCredsCache.get(tenantId);
  if (typeof cached === 'boolean') return cached;

  try {
    const credsPath = path.join(authDir, 'creds.json');
    if (fs.existsSync(credsPath)) {
      const raw = fs.readFileSync(credsPath, 'utf8');
      const reg = isCredsRegistered(raw);
      registeredCredsCache.set(tenantId, reg);
      return reg;
    }
  } catch {
    // Ignore
  }
  return false;
}

export async function clearPersistentAuthState(
  tenantId: string,
  authDir: string
): Promise<void> {
  tenantMemoryMaps.delete(tenantId);
  registeredCredsCache.set(tenantId, false);

  try {
    if (fs.existsSync(authDir)) {
      fs.rmSync(authDir, { recursive: true, force: true });
    }
  } catch {
    // Ignore disk delete error
  }

  if (isCloudSqlConfigured()) {
    await enqueueTenantDbOp(tenantId, async () => {
      await db
        .delete(whatsappAuthEntries)
        .where(eq(whatsappAuthEntries.tenantId, tenantId));
    });
  }
}

export async function usePersistentAuthState(
  tenantId: string,
  authDir: string
): Promise<{
  state: AuthenticationState;
  saveCreds: () => Promise<void>;
}> {
  let mem = tenantMemoryMaps.get(tenantId);
  if (!mem) {
    mem = new Map<string, string>();
    tenantMemoryMaps.set(tenantId, mem);
  }

  // Load any rows from Cloud SQL for this tenant
  if (isCloudSqlConfigured()) {
    try {
      const rows = await db
        .select({
          authKey: whatsappAuthEntries.authKey,
          dataJson: whatsappAuthEntries.dataJson,
        })
        .from(whatsappAuthEntries)
        .where(eq(whatsappAuthEntries.tenantId, tenantId));

      for (const row of rows) {
        mem.set(row.authKey, row.dataJson);
      }
    } catch (err) {
      console.error(`[AuthStore:${tenantId}] DB read warning:`, err);
    }
  }

  // One-time migration or sync with local disk authDir
  const diskEntries = loadDiskEntries(authDir);
  const dbHasRegistered = isCredsRegistered(mem.get('creds'));
  const diskHasRegistered = isCredsRegistered(diskEntries.get('creds'));

  if (!dbHasRegistered && diskHasRegistered) {
    // Migrate active local session into Cloud SQL so future updates never lose it
    for (const [k, v] of diskEntries.entries()) {
      mem.set(k, v);
      void enqueueTenantDbOp(tenantId, () => upsertAuthKeyInDb(tenantId, k, v));
    }
  } else if (dbHasRegistered) {
    // Ensure disk mirror stays synced with DB
    for (const [k, v] of mem.entries()) {
      writeDiskAuthFile(authDir, k, v);
    }
  } else {
    for (const [k, v] of diskEntries.entries()) {
      if (!mem.has(k)) {
        mem.set(k, v);
      }
    }
  }

  const rawCreds = mem.get('creds');
  const creds: AuthenticationCreds = rawCreds
    ? (JSON.parse(rawCreds, BufferJSON.reviver) as AuthenticationCreds)
    : initAuthCreds();

  registeredCredsCache.set(
    tenantId,
    Boolean(creds.registered === true && creds.me?.id)
  );

  const saveCreds = async (): Promise<void> => {
    const serialized = JSON.stringify(creds, BufferJSON.replacer);
    mem!.set('creds', serialized);
    registeredCredsCache.set(
      tenantId,
      Boolean(creds.registered === true && creds.me?.id)
    );
    writeDiskAuthFile(authDir, 'creds', serialized);
    await enqueueTenantDbOp(tenantId, () =>
      upsertAuthKeyInDb(tenantId, 'creds', serialized)
    );
  };

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(
          type: T,
          ids: string[]
        ): Promise<{ [id: string]: SignalDataTypeMap[T] }> => {
          const data: { [id: string]: SignalDataTypeMap[T] } = {};
          for (const id of ids) {
            const authKey = fixFileName(`${type}-${id}`);
            const raw = mem!.get(authKey);
            if (!raw) continue;
            try {
              let value = JSON.parse(raw, BufferJSON.reviver);
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value;
            } catch {
              // Skip corrupted key entry
            }
          }
          return data;
        },
        set: async (data): Promise<void> => {
          const toUpsert: Array<{ authKey: string; dataJson: string }> = [];
          const toDelete: string[] = [];

          for (const category of Object.keys(data) as Array<keyof SignalDataTypeMap>) {
            const bucket = data[category];
            if (!bucket) continue;
            for (const id of Object.keys(bucket)) {
              const value = bucket[id];
              const authKey = fixFileName(`${category}-${id}`);
              if (value) {
                const serialized = JSON.stringify(value, BufferJSON.replacer);
                mem!.set(authKey, serialized);
                writeDiskAuthFile(authDir, authKey, serialized);
                toUpsert.push({ authKey, dataJson: serialized });
              } else {
                mem!.delete(authKey);
                removeDiskAuthFile(authDir, authKey);
                toDelete.push(authKey);
              }
            }
          }

          if (toUpsert.length > 0 || toDelete.length > 0) {
            await enqueueTenantDbOp(tenantId, async () => {
              if (toUpsert.length > 0 && isCloudSqlConfigured()) {
                for (const item of toUpsert) {
                  await upsertAuthKeyInDb(tenantId, item.authKey, item.dataJson);
                }
              }
              if (toDelete.length > 0) {
                await deleteAuthKeysInDb(tenantId, toDelete);
              }
            });
          }
        },
      },
    },
    saveCreds,
  };
}

export async function flushAllAuthWrites(): Promise<void> {
  await Promise.allSettled(Array.from(tenantWriteQueues.values()));
}
