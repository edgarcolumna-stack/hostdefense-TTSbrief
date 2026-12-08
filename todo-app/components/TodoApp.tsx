"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BRAND_LABEL, BRAND_SHORT, TIER_LABEL } from "../lib/brands";
import { BRANDS } from "../lib/types";
import type { Brand, Meta, Tier, Todo } from "../lib/types";

type StatusFilter = "open" | "done" | "all";
type BrandFilter = "all" | Brand;
type Viewer = { name: string; kind: string; simulated: boolean };

const DAY_TIERS: Tier[] = ["must", "should", "if_time"];
const PILL_CLASS: Record<Brand, string> = {
  "optimum-nutrition": "pill-on",
  "gat-sport": "pill-gat",
  "host-defense": "pill-hd",
  "live-durable": "pill-ld",
  nutrex: "pill-nutrex",
  ballboyz: "pill-ballboyz",
  misc: "pill-misc",
};

const EMPTY_FORM = {
  title: "",
  detail: "",
  tier: "must" as Tier,
  brand: "" as "" | Brand,
};

function leadId(todo: Todo): string | null {
  if (/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(todo.id)) return null;
  return todo.id.replace(/^(must|should|if|backlog|w)-?/, "").toUpperCase();
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}

export default function TodoApp() {
  const [items, setItems] = useState<Todo[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [viewer, setViewer] = useState<Viewer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brand, setBrand] = useState<BrandFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("open");
  const [tierFilter, setTierFilter] = useState<"all" | "must" | "should" | "if_time">("all");
  const [modal, setModal] = useState<"add" | "edit" | "carry" | null>(null);
  const [editing, setEditing] = useState<Todo | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [todos, me] = await Promise.all([
      api<{ meta: Meta; items: Todo[] }>("/api/todos"),
      api<Viewer>("/api/me"),
    ]);
    setMeta(todos.meta);
    setItems(todos.items);
    setViewer(me);
    setError(null);
  }, []);

  useEffect(() => {
    load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Could not load the list");
    });
  }, [load]);

  const currentDay = meta?.currentDay;
  const dayItems = useMemo(
    () => items.filter((item) => item.tier !== "week" && item.tier !== "backlog" && item.day === currentDay),
    [items, currentDay],
  );
  const weekItems = useMemo(
    () => items.filter((item) => item.tier === "week").sort((a, b) => a.sortOrder - b.sortOrder),
    [items],
  );
  const backlog = useMemo(
    () => items.filter((item) => item.tier === "backlog").sort((a, b) => a.sortOrder - b.sortOrder),
    [items],
  );

  const filteredDay = useMemo(() => {
    return dayItems.filter((item) => {
      if (brand !== "all" && !item.brands.includes(brand)) return false;
      if (status === "open" && item.done) return false;
      if (status === "done" && !item.done) return false;
      if (tierFilter !== "all" && item.tier !== tierFilter) return false;
      return true;
    });
  }, [dayItems, brand, status, tierFilter]);

  const shownBacklog = useMemo(() => {
    return backlog.filter((item) => {
      if (brand !== "all" && !item.brands.includes(brand)) return false;
      if (status === "open" && item.done) return false;
      if (status === "done" && !item.done) return false;
      return true;
    });
  }, [backlog, brand, status]);

  const count = (tier: Tier) => filteredDay.filter((item) => item.tier === tier).length;
  const carriedCount = filteredDay.filter((item) => item.carriedOver && !item.done).length;
  const mustOpen = dayItems.filter((item) => item.tier === "must" && !item.done).length;
  const weekDone = weekItems.filter((item) => item.done).length;
  const openDay = dayItems.filter((item) => !item.done).length;

  async function toggle(item: Todo) {
    const next = !item.done;
    setItems((prev) =>
      prev.map((row) =>
        row.id === item.id ? { ...row, done: next, doneAt: next ? new Date().toISOString() : null } : row,
      ),
    );
    try {
      const result = await api<{ item: Todo }>(`/api/todos/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ done: next }),
      });
      setItems((prev) => prev.map((row) => (row.id === item.id ? result.item : row)));
    } catch (err) {
      setItems((prev) => prev.map((row) => (row.id === item.id ? item : row)));
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  function openAdd() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModal("add");
  }

  function openEdit(item: Todo) {
    setEditing(item);
    setForm({
      title: item.title,
      detail: item.detail ?? "",
      tier: item.tier,
      brand: item.brands[0] ?? "",
    });
    setModal("edit");
  }

  async function saveForm() {
    if (!form.title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        title: form.title.trim(),
        detail: form.detail.trim() || null,
        tier: form.tier,
        brands: form.brand ? [form.brand] : [],
        day: form.tier === "backlog" ? null : currentDay,
        isNew: true,
      };
      if (editing) {
        const result = await api<{ item: Todo }>(`/api/todos/${encodeURIComponent(editing.id)}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setItems((prev) => prev.map((row) => (row.id === editing.id ? result.item : row)));
      } else {
        const result = await api<{ item: Todo }>("/api/todos", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setItems((prev) => [...prev, result.item]);
      }
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: Todo) {
    if (!window.confirm("Delete this item?")) return;
    try {
      await api(`/api/todos/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      setItems((prev) => prev.filter((row) => row.id !== item.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  async function doCarryOver() {
    setBusy(true);
    try {
      const result = await api<{ meta: Meta; items: Todo[] }>("/api/carry-over", { method: "POST" });
      setMeta(result.meta);
      setItems(result.items);
      setModal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not carry over");
    } finally {
      setBusy(false);
    }
  }

  function renderRow(item: Todo) {
    const lead = leadId(item);
    return (
      <div className={`row${item.done ? " done" : ""}`} key={item.id}>
        <input
          className="check"
          type="checkbox"
          checked={item.done}
          onChange={() => toggle(item)}
          aria-label={item.done ? "Mark open" : "Mark done"}
        />
        <div className="row-id">{lead ?? ""}</div>
        <div className="row-main">
          <p className="row-title">{item.title}</p>
          {item.detail ? <p className="row-detail">{item.detail}</p> : null}
          <div className="row-meta">
            {item.brands.map((tag) => (
              <span className={`pill ${PILL_CLASS[tag]}`} key={tag}>
                {BRAND_SHORT[tag]}
              </span>
            ))}
            {item.carriedOver ? (
              <span className="badge badge-warn">
                Carried{item.carriedDays ? `, day ${item.carriedDays}` : ""}
              </span>
            ) : item.done ? (
              <span className="badge badge-done">Done</span>
            ) : item.isNew ? (
              <span className="badge badge-new">New</span>
            ) : (
              <span className="badge badge-open">Open</span>
            )}
          </div>
        </div>
        <div className="row-actions">
          <button className="icon-btn" type="button" onClick={() => openEdit(item)}>
            Edit
          </button>
          <button className="icon-btn" type="button" onClick={() => remove(item)}>
            Delete
          </button>
        </div>
      </div>
    );
  }

  if (!meta && !error) {
    return (
      <div className="app">
        <p className="lede">Loading the list...</p>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Eddy&apos;s To-Do List: {meta?.currentDayLabel ?? ""}</h1>
          <p className="lede">
            This week&apos;s 5 priorities, then today&apos;s list by tier. Tick items off; they save on the
            server so they stay checked on reload and on other devices.
          </p>
          {viewer ? (
            <p className="meta-line">
              Signed in as {viewer.name}
              {viewer.simulated ? " (simulated local viewer, not a live sign-in)" : ""}. Mountain Time.
            </p>
          ) : null}
        </div>
        <div className="header-actions">
          <button className="btn" type="button" onClick={() => setModal("carry")}>
            Carry over
          </button>
          <button className="btn btn-primary" type="button" onClick={openAdd}>
            Add item
          </button>
        </div>
      </header>

      {error ? (
        <p className="lede" role="alert">
          {error}
        </p>
      ) : null}

      <section className="section">
        <h2>This week&apos;s priorities</h2>
        <div className="grid">
          <div className="card">
            {weekItems.map((item) => (
              <div className="week-item" key={item.id}>
                <label>
                  <input
                    className="check"
                    type="checkbox"
                    checked={item.done}
                    onChange={() => toggle(item)}
                  />
                  <span>
                    <strong>{item.id.toUpperCase()}.</strong> {item.title}
                    {item.detail ? <div className="row-detail">{item.detail}</div> : null}
                  </span>
                </label>
              </div>
            ))}
          </div>
          <div className="card">
            <div className="props">
              <div>
                <span className="prop-label">Progress</span>
                <div className="prop-value">
                  {weekDone} of {weekItems.length} done
                </div>
              </div>
              <div>
                <span className="prop-label">Must do today</span>
                <div className="prop-value">{mustOpen} open</div>
              </div>
              <div>
                <span className="prop-label">Carried over</span>
                <div className="prop-value">
                  {dayItems.filter((item) => item.carriedOver && !item.done).length} items
                </div>
              </div>
              <div>
                <span className="prop-label">Hard deadline</span>
                <div className="prop-value">LD IPPC code expires Thu Dec 10</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>Today</h2>
        <div className="filters">
          <div className="field">
            <label htmlFor="brand">Brand</label>
            <select
              id="brand"
              value={brand}
              onChange={(event) => setBrand(event.target.value as BrandFilter)}
            >
              <option value="all">All brands</option>
              {BRANDS.map((tag) => (
                <option value={tag} key={tag}>
                  {BRAND_LABEL[tag]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label>Status</label>
            <div className="segmented" role="tablist">
              {(["open", "done", "all"] as StatusFilter[]).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={status === value ? "on" : ""}
                  onClick={() => setStatus(value)}
                >
                  {value === "open" ? "Open" : value === "done" ? "Done" : "All"}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <label>Tier</label>
            <div className="segmented">
              <button
                type="button"
                className={tierFilter === "all" ? "on" : ""}
                onClick={() => setTierFilter("all")}
              >
                All<span className="count">{filteredDay.length}</span>
              </button>
              {(["must", "should", "if_time"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  className={tierFilter === tier ? "on" : ""}
                  onClick={() => setTierFilter(tier)}
                >
                  {tier === "if_time" ? "If time" : tier === "must" ? "Must" : "Should"}
                  <span className="count">{count(tier)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="count-line">
          {filteredDay.length} items shown, {carriedCount} carried over. {openDay} open today.
        </p>
        {DAY_TIERS.filter((tier) => (tierFilter === "all" || tierFilter === tier) && count(tier) > 0).map(
          (tier) => (
            <div className={`tier-block tier-${tier}`} key={tier}>
              <h3>{TIER_LABEL[tier]}</h3>
              <div className="card" style={{ padding: 0 }}>
                {filteredDay.filter((item) => item.tier === tier).map(renderRow)}
              </div>
            </div>
          ),
        )}
        {filteredDay.length === 0 ? <p className="empty">No items match these filters.</p> : null}
      </section>

      {(brand === "all" || shownBacklog.length > 0) && shownBacklog.length > 0 ? (
        <section className="section">
          <h2>Eventually / backlog</h2>
          <div className="card" style={{ padding: 0 }}>
            {shownBacklog.map(renderRow)}
          </div>
        </section>
      ) : null}

      {modal === "add" || modal === "edit" ? (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>{modal === "edit" ? "Edit item" : "Add item"}</h2>
            <div className="field">
              <label htmlFor="title">Item</label>
              <textarea
                id="title"
                rows={4}
                value={form.title}
                onChange={(event) => setForm({ ...form, title: event.target.value })}
              />
            </div>
            <div className="field" style={{ marginTop: 12 }}>
              <label htmlFor="detail">Detail (optional)</label>
              <textarea
                id="detail"
                rows={2}
                value={form.detail}
                onChange={(event) => setForm({ ...form, detail: event.target.value })}
              />
            </div>
            <div className="filters" style={{ marginTop: 12 }}>
              <div className="field">
                <label htmlFor="tier">Tier</label>
                <select
                  id="tier"
                  value={form.tier}
                  onChange={(event) => setForm({ ...form, tier: event.target.value as Tier })}
                >
                  <option value="must">Must</option>
                  <option value="should">Should</option>
                  <option value="if_time">If time</option>
                  <option value="backlog">Backlog</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="item-brand">Brand tag</label>
                <select
                  id="item-brand"
                  value={form.brand}
                  onChange={(event) => setForm({ ...form, brand: event.target.value as "" | Brand })}
                >
                  <option value="">None</option>
                  {BRANDS.map((tag) => (
                    <option value={tag} key={tag}>
                      {BRAND_LABEL[tag]}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={saveForm}>
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {modal === "carry" ? (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Carry over open items</h2>
            <p>
              This moves every unchecked Must / Should / If time item onto today in Mountain Time and
              flags them as carried over. Done items stay on the previous day. Week priorities move with
              the new day. Backlog is left as is.
            </p>
            <div className="modal-actions">
              <button className="btn" type="button" onClick={() => setModal(null)}>
                Cancel
              </button>
              <button className="btn btn-primary" type="button" disabled={busy} onClick={doCarryOver}>
                Carry over
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
