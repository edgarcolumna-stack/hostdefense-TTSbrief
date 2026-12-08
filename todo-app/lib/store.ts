import { accessSync, mkdirSync, readFileSync, writeFileSync, constants } from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient, type QueryResult } from "pg";
import { SEED_META, SEED_TODOS } from "./seed";
import {
  bumpCarriedDays,
  formatDayLabel,
  isBrand,
  isTier,
  parseBrands,
  TIMEZONE,
  todayInMountain,
} from "./brands";
import type { Brand, Meta, StoreState, Tier, Todo, TodoInput, TodoPatch } from "./types";

type Queryable = Pick<Pool, "query"> | PoolClient;

declare global {
  var __todoPool: Pool | undefined;
  var __todoWriteLock: Promise<void> | undefined;
}

function databaseUrl(): string | undefined {
  const value = process.env.DATABASE_URL;
  return value && value.length > 0 ? value : undefined;
}

function getPool(): Pool | null {
  const url = databaseUrl();
  if (!url) return null;
  if (!globalThis.__todoPool) {
    globalThis.__todoPool = new Pool({
      connectionString: url,
      max: 4,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? false : true,
    });
  }
  return globalThis.__todoPool;
}

function jsonPath(): string {
  const preferred = join(process.cwd(), "data", "todos.json");
  try {
    mkdirSync(dirname(preferred), { recursive: true });
    accessSync(dirname(preferred), constants.W_OK);
    return preferred;
  } catch {
    return join("/tmp", "eddy-todos.json");
  }
}

async function withJsonLock<T>(fn: () => Promise<T> | T): Promise<T> {
  const prev = globalThis.__todoWriteLock ?? Promise.resolve();
  let release: () => void = () => {};
  globalThis.__todoWriteLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

function asTodo(row: Record<string, unknown>): Todo {
  const brandsRaw = row.brands;
  const brands =
    typeof brandsRaw === "string" ? parseBrands(JSON.parse(brandsRaw)) : parseBrands(brandsRaw);
  const createdAt =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : String(row.created_at ?? new Date().toISOString());
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : String(row.updated_at ?? createdAt);
  const doneAtRaw = row.done_at;
  const doneAt =
    doneAtRaw instanceof Date
      ? doneAtRaw.toISOString()
      : doneAtRaw
        ? String(doneAtRaw)
        : null;
  const tier = isTier(row.tier) ? row.tier : "must";
  return {
    id: String(row.id),
    title: String(row.title),
    detail: row.detail == null ? null : String(row.detail),
    tier,
    brands,
    done: Boolean(row.done),
    carriedOver: Boolean(row.carried_over),
    carriedDays: row.carried_days == null ? null : String(row.carried_days),
    isNew: Boolean(row.is_new),
    day: row.day == null ? null : String(row.day),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt,
    updatedAt,
    doneAt,
  };
}

function emptyState(): StoreState {
  return {
    todos: structuredClone(SEED_TODOS),
    meta: { ...SEED_META },
  };
}

function readJsonFile(): StoreState {
  try {
    const raw = readFileSync(jsonPath(), "utf8");
    const parsed = JSON.parse(raw) as StoreState;
    if (!Array.isArray(parsed.todos) || !parsed.meta) return emptyState();
    return parsed;
  } catch {
    const state = emptyState();
    writeJsonFile(state);
    return state;
  }
}

function writeJsonFile(state: StoreState): void {
  mkdirSync(dirname(jsonPath()), { recursive: true });
  writeFileSync(jsonPath(), JSON.stringify(state, null, 2));
}

async function query<T extends Record<string, unknown>>(
  db: Queryable,
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  return db.query<T>(text, params);
}

async function ensurePostgres(db: Queryable): Promise<void> {
  await query(
    db,
    `
    CREATE TABLE IF NOT EXISTS todos (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      detail TEXT,
      tier TEXT NOT NULL,
      brands JSONB NOT NULL DEFAULT '[]'::jsonb,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      carried_over BOOLEAN NOT NULL DEFAULT FALSE,
      carried_days TEXT,
      is_new BOOLEAN NOT NULL DEFAULT FALSE,
      day TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      done_at TIMESTAMPTZ
    )
    `,
  );
  await query(
    db,
    `
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    )
    `,
  );
  const count = await query<{ count: string }>(db, "SELECT COUNT(*)::text AS count FROM todos");
  if (Number(count.rows[0]?.count ?? 0) === 0) {
    await seedPostgres(db);
  }
}

async function seedPostgres(db: Queryable): Promise<void> {
  for (const todo of SEED_TODOS) {
    await insertPostgres(db, todo);
  }
  await upsertMeta(db, SEED_META);
}

async function insertPostgres(db: Queryable, todo: Todo): Promise<void> {
  await query(
    db,
    `
    INSERT INTO todos (
      id, title, detail, tier, brands, done, carried_over, carried_days,
      is_new, day, sort_order, created_at, updated_at, done_at
    ) VALUES (
      $1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10,$11,$12,$13,$14
    )
    `,
    [
      todo.id,
      todo.title,
      todo.detail,
      todo.tier,
      JSON.stringify(todo.brands),
      todo.done,
      todo.carriedOver,
      todo.carriedDays,
      todo.isNew,
      todo.day,
      todo.sortOrder,
      todo.createdAt,
      todo.updatedAt,
      todo.doneAt,
    ],
  );
}

async function upsertMeta(db: Queryable, meta: Meta): Promise<void> {
  for (const [key, value] of Object.entries(meta)) {
    await query(
      db,
      `
      INSERT INTO meta (key, value) VALUES ($1, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `,
      [key, value],
    );
  }
}

async function readMeta(db: Queryable): Promise<Meta> {
  const result = await query<{ key: string; value: string }>(db, "SELECT key, value FROM meta");
  const map = Object.fromEntries(result.rows.map((row) => [row.key, row.value]));
  return {
    currentDay: map.currentDay ?? SEED_META.currentDay,
    currentDayLabel: map.currentDayLabel ?? SEED_META.currentDayLabel,
    weekLabel: map.weekLabel ?? SEED_META.weekLabel,
    timezone: map.timezone ?? TIMEZONE,
  };
}

async function listPostgres(db: Queryable): Promise<StoreState> {
  await ensurePostgres(db);
  const result = await query<Record<string, unknown>>(
    db,
    "SELECT * FROM todos ORDER BY sort_order ASC, created_at ASC",
  );
  return {
    todos: result.rows.map(asTodo),
    meta: await readMeta(db),
  };
}

function applyInput(input: TodoInput, existing?: Todo): Todo {
  const now = new Date().toISOString();
  const done = input.done ?? existing?.done ?? false;
  return {
    id: existing?.id ?? randomUUID(),
    title: input.title.trim(),
    detail: input.detail === undefined ? (existing?.detail ?? null) : input.detail,
    tier: input.tier ?? existing?.tier ?? "must",
    brands: input.brands ?? existing?.brands ?? [],
    done,
    carriedOver: input.carriedOver ?? existing?.carriedOver ?? false,
    carriedDays:
      input.carriedDays === undefined ? (existing?.carriedDays ?? null) : input.carriedDays,
    isNew: input.isNew ?? existing?.isNew ?? true,
    day: input.day === undefined ? (existing?.day ?? todayInMountain()) : input.day,
    sortOrder: input.sortOrder ?? existing?.sortOrder ?? Date.now(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    doneAt: done ? (existing?.doneAt ?? now) : null,
  };
}

export async function listState(): Promise<StoreState> {
  const pool = getPool();
  if (pool) return listPostgres(pool);
  return withJsonLock(() => readJsonFile());
}

export async function createTodo(input: TodoInput): Promise<Todo> {
  if (!input.title?.trim()) throw new Error("title is required");
  const todo = applyInput(input);
  const pool = getPool();
  if (pool) {
    await ensurePostgres(pool);
    await insertPostgres(pool, todo);
    return todo;
  }
  return withJsonLock(() => {
    const state = readJsonFile();
    state.todos.push(todo);
    writeJsonFile(state);
    return todo;
  });
}

export async function createMany(inputs: TodoInput[]): Promise<Todo[]> {
  const created: Todo[] = [];
  for (const input of inputs) {
    created.push(await createTodo(input));
  }
  return created;
}

export async function updateTodo(id: string, patch: TodoPatch): Promise<Todo | null> {
  const pool = getPool();
  if (pool) {
    await ensurePostgres(pool);
    const existing = await query<Record<string, unknown>>(pool, "SELECT * FROM todos WHERE id = $1", [
      id,
    ]);
    if (!existing.rows[0]) return null;
    const current = asTodo(existing.rows[0]);
    const next = applyInput({ title: patch.title ?? current.title, ...patch }, current);
    await query(
      pool,
      `
      UPDATE todos SET
        title = $2,
        detail = $3,
        tier = $4,
        brands = $5::jsonb,
        done = $6,
        carried_over = $7,
        carried_days = $8,
        is_new = $9,
        day = $10,
        sort_order = $11,
        updated_at = $12,
        done_at = $13
      WHERE id = $1
      `,
      [
        id,
        next.title,
        next.detail,
        next.tier,
        JSON.stringify(next.brands),
        next.done,
        next.carriedOver,
        next.carriedDays,
        next.isNew,
        next.day,
        next.sortOrder,
        next.updatedAt,
        next.doneAt,
      ],
    );
    return next;
  }
  return withJsonLock(() => {
    const state = readJsonFile();
    const index = state.todos.findIndex((todo) => todo.id === id);
    if (index < 0) return null;
    const next = applyInput({ title: patch.title ?? state.todos[index].title, ...patch }, state.todos[index]);
    state.todos[index] = next;
    writeJsonFile(state);
    return next;
  });
}

export async function deleteTodo(id: string): Promise<boolean> {
  const pool = getPool();
  if (pool) {
    await ensurePostgres(pool);
    const result = await query(pool, "DELETE FROM todos WHERE id = $1", [id]);
    return (result.rowCount ?? 0) > 0;
  }
  return withJsonLock(() => {
    const state = readJsonFile();
    const next = state.todos.filter((todo) => todo.id !== id);
    if (next.length === state.todos.length) return false;
    state.todos = next;
    writeJsonFile(state);
    return true;
  });
}

export async function carryOver(): Promise<StoreState> {
  const today = todayInMountain();
  const label = formatDayLabel(today);
  const pool = getPool();
  if (pool) {
    await ensurePostgres(pool);
    const state = await listPostgres(pool);
    const fromDay = state.meta.currentDay;
    if (fromDay === today) return state;
    const open = state.todos.filter(
      (todo) => !todo.done && todo.tier !== "week" && todo.tier !== "backlog" && todo.day === fromDay,
    );
    const now = new Date().toISOString();
    for (const todo of open) {
      await query(
        pool,
        `
        UPDATE todos SET
          day = $2,
          carried_over = TRUE,
          carried_days = $3,
          is_new = FALSE,
          updated_at = $4
        WHERE id = $1
        `,
        [todo.id, today, bumpCarriedDays(todo.carriedDays), now],
      );
    }
    const weekItems = state.todos.filter((todo) => todo.tier === "week" && todo.day === fromDay);
    for (const todo of weekItems) {
      await query(pool, "UPDATE todos SET day = $2, updated_at = $3 WHERE id = $1", [
        todo.id,
        today,
        now,
      ]);
    }
    await upsertMeta(pool, {
      ...state.meta,
      currentDay: today,
      currentDayLabel: label,
    });
    return listPostgres(pool);
  }
  return withJsonLock(() => {
    const state = readJsonFile();
    const fromDay = state.meta.currentDay;
    if (fromDay === today) return state;
    const now = new Date().toISOString();
    for (const todo of state.todos) {
      if (todo.tier === "backlog") continue;
      if (todo.tier === "week" && todo.day === fromDay) {
        todo.day = today;
        todo.updatedAt = now;
        continue;
      }
      if (!todo.done && todo.day === fromDay) {
        todo.day = today;
        todo.carriedOver = true;
        todo.carriedDays = bumpCarriedDays(todo.carriedDays);
        todo.isNew = false;
        todo.updatedAt = now;
      }
    }
    state.meta.currentDay = today;
    state.meta.currentDayLabel = label;
    writeJsonFile(state);
    return state;
  });
}

export function parseTodoInput(body: unknown): TodoInput {
  if (!body || typeof body !== "object") throw new Error("invalid body");
  const data = body as Record<string, unknown>;
  if (typeof data.title !== "string" || !data.title.trim()) throw new Error("title is required");
  const brands = parseBrands(data.brands);
  if (data.brand !== undefined) {
    if (data.brand === null || data.brand === "") {
      // explicit empty tag
    } else if (isBrand(data.brand)) {
      brands.push(data.brand);
    } else {
      throw new Error("unknown brand");
    }
  }
  const uniqueBrands = Array.from(new Set(brands)) as Brand[];
  if (data.tier !== undefined && !isTier(data.tier)) throw new Error("unknown tier");
  return {
    title: data.title,
    detail: data.detail === undefined || data.detail === null ? null : String(data.detail),
    tier: data.tier as Tier | undefined,
    brands: uniqueBrands,
    done: typeof data.done === "boolean" ? data.done : undefined,
    carriedOver: typeof data.carriedOver === "boolean" ? data.carriedOver : undefined,
    carriedDays:
      data.carriedDays === undefined || data.carriedDays === null
        ? data.carriedDays === null
          ? null
          : undefined
        : String(data.carriedDays),
    isNew: typeof data.isNew === "boolean" ? data.isNew : undefined,
    day: data.day === undefined || data.day === null ? (data.day as null | undefined) : String(data.day),
    sortOrder: typeof data.sortOrder === "number" ? data.sortOrder : undefined,
  };
}

export function parseTodoPatch(body: unknown): TodoPatch {
  if (!body || typeof body !== "object") throw new Error("invalid body");
  const data = body as Record<string, unknown>;
  const patch: TodoPatch = {};
  if (data.title !== undefined) {
    if (typeof data.title !== "string" || !data.title.trim()) throw new Error("title is required");
    patch.title = data.title;
  }
  if (data.detail !== undefined) {
    patch.detail = data.detail === null ? null : String(data.detail);
  }
  if (data.tier !== undefined) {
    if (!isTier(data.tier)) throw new Error("unknown tier");
    patch.tier = data.tier;
  }
  if (data.brands !== undefined) patch.brands = parseBrands(data.brands);
  if (data.brand !== undefined) {
    if (data.brand === null || data.brand === "") patch.brands = [];
    else if (isBrand(data.brand)) patch.brands = [data.brand];
    else throw new Error("unknown brand");
  }
  if (data.done !== undefined) {
    if (typeof data.done !== "boolean") throw new Error("done must be boolean");
    patch.done = data.done;
  }
  if (data.carriedOver !== undefined) {
    if (typeof data.carriedOver !== "boolean") throw new Error("carriedOver must be boolean");
    patch.carriedOver = data.carriedOver;
  }
  if (data.carriedDays !== undefined) {
    patch.carriedDays = data.carriedDays === null ? null : String(data.carriedDays);
  }
  if (data.isNew !== undefined) {
    if (typeof data.isNew !== "boolean") throw new Error("isNew must be boolean");
    patch.isNew = data.isNew;
  }
  if (data.day !== undefined) {
    patch.day = data.day === null ? null : String(data.day);
  }
  return patch;
}
