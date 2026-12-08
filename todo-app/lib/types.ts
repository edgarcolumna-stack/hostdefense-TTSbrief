export const TIERS = ["must", "should", "if_time", "backlog", "week"] as const;
export type Tier = (typeof TIERS)[number];

export const BRANDS = [
  "optimum-nutrition",
  "gat-sport",
  "host-defense",
  "live-durable",
  "nutrex",
  "ballboyz",
  "misc",
] as const;
export type Brand = (typeof BRANDS)[number];

export type Todo = {
  id: string;
  title: string;
  detail: string | null;
  tier: Tier;
  brands: Brand[];
  done: boolean;
  carriedOver: boolean;
  carriedDays: string | null;
  isNew: boolean;
  day: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  doneAt: string | null;
};

export type Meta = {
  currentDay: string;
  currentDayLabel: string;
  weekLabel: string;
  timezone: string;
};

export type StoreState = {
  todos: Todo[];
  meta: Meta;
};

export type TodoInput = {
  title: string;
  detail?: string | null;
  tier?: Tier;
  brands?: Brand[];
  done?: boolean;
  carriedOver?: boolean;
  carriedDays?: string | null;
  isNew?: boolean;
  day?: string | null;
  sortOrder?: number;
};

export type TodoPatch = Partial<TodoInput>;
