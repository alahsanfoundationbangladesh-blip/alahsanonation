// Minimal in-memory stand-in for the parts of supabase-js used by api/lib/executive.js.
// Used only by tests; supports select/insert/update/delete with eq/in/is/or/ilike filters,
// ordering, limits, simple embedded selects ("*, task:executive_tasks(*)") and rpc("executive_rate_hit").
import crypto from "crypto";

export function createFakeDb({ uniques = {}, defaults = {} } = {}) {
  const tables = new Map();
  const storage = new Map();
  let identity = 0;
  const table = (name) => { if (!tables.has(name)) tables.set(name, []); return tables.get(name); };

  function builder(name) {
    const state = { op: "select", filters: [], order: [], limit: null, single: null, payload: null, returning: false, columns: "*" };
    const api = {
      select(columns = "*") { if (state.op === "select") state.columns = columns; else state.returning = columns; return api; },
      insert(payload) { state.op = "insert"; state.payload = payload; return api; },
      update(payload) { state.op = "update"; state.payload = payload; return api; },
      delete() { state.op = "delete"; return api; },
      eq(col, val) { state.filters.push((r) => r[col] === val); return api; },
      ilike(col, val) { state.filters.push((r) => String(r[col] ?? "").toLowerCase() === String(val).toLowerCase()); return api; },
      in(col, vals) { state.filters.push((r) => vals.includes(r[col])); return api; },
      is(col, val) { state.filters.push((r) => (r[col] ?? null) === val); return api; },
      or(expr) {
        const parts = expr.split(",").map((p) => { const [c, , ...v] = p.split("."); return [c, v.join(".")]; });
        state.filters.push((r) => parts.some(([c, v]) => String(r[c]) === v));
        return api;
      },
      order(col, { ascending = true } = {}) { state.order.push([col, ascending]); return api; },
      limit(n) { state.limit = n; return api; },
      maybeSingle() { state.single = "maybe"; return api; },
      single() { state.single = "one"; return api; },
      then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
    };

    const project = (row) => {
      const out = { ...row };
      const embed = /(\w+):(\w+)\(\*\)/.exec(String(state.columns));
      if (embed) {
        const [, alias, other] = embed;
        const fk = `${alias}_id`;
        out[alias] = table(other).find((r) => r.id === row[fk]) || null;
      }
      return structuredClone(out);
    };

    function checkUnique(rows, candidate, self) {
      for (const cols of uniques[name] || []) {
        const key = (r) => cols.map((c) => String(r[c] ?? "").toLowerCase()).join("|");
        if (cols.some((c) => candidate[c] == null)) continue;
        if (rows.some((r) => r !== self && key(r) === key(candidate))) return { code: "23505", message: `duplicate key value violates unique constraint "${name}_${cols.join("_")}_key"` };
      }
      return null;
    }

    function run() {
      const rows = table(name);
      let matched = rows.filter((r) => state.filters.every((f) => f(r)));
      if (state.op === "insert") {
        const list = Array.isArray(state.payload) ? state.payload : [state.payload];
        const created = [];
        for (const item of list) {
          const row = { ...(defaults[name] || {}), id: item.id ?? (name.endsWith("audit_log") || name.endsWith("login_history") ? ++identity : crypto.randomUUID()), created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...structuredClone(item) };
          const err = checkUnique(rows, row, null);
          if (err) return { data: null, error: err };
          rows.push(row);
          created.push(row);
        }
        matched = created;
      } else if (state.op === "update") {
        for (const row of matched) {
          const next = { ...row, ...structuredClone(state.payload) };
          const err = checkUnique(rows, next, row);
          if (err) return { data: null, error: err };
        }
        for (const row of matched) Object.assign(row, structuredClone(state.payload), { updated_at: new Date().toISOString() });
      } else if (state.op === "delete") {
        tables.set(name, rows.filter((r) => !matched.includes(r)));
        // cascade like the real schema
        if (name === "executive_members") {
          const ids = new Set(matched.map((m) => m.id));
          for (const t of ["executive_task_assignments", "executive_messages", "executive_login_history"]) tables.set(t, table(t).filter((r) => !ids.has(r.member_id)));
        }
      }
      if (state.op !== "select" && !state.returning) return { data: null, error: null };
      for (const [col, asc] of [...state.order].reverse()) matched = [...matched].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
      if (state.limit != null) matched = matched.slice(0, state.limit);
      const data = matched.map(project);
      if (state.single === "one") return data.length === 1 ? { data: data[0], error: null } : { data: null, error: { message: "not single" } };
      if (state.single === "maybe") return { data: data[0] ?? null, error: null };
      return { data, error: null };
    }
    return api;
  }

  const rate = new Map();
  return {
    tables,
    resetRateLimits: () => rate.clear(),
    from: builder,
    rpc: async (fn, args) => {
      if (fn !== "executive_rate_hit") return { data: null, error: { message: "unknown rpc" } };
      const hits = (rate.get(args.p_key) || 0) + 1;
      rate.set(args.p_key, hits);
      return { data: hits <= args.p_limit, error: null };
    },
    storage: {
      from: (bucket) => ({
        upload: async (path, buffer) => { storage.set(`${bucket}/${path}`, buffer); return { error: null }; },
        createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}` })), error: null }),
        getPublicUrl: (path) => ({ data: { publicUrl: `https://public/${bucket}/${path}` } }),
      }),
    },
  };
}
