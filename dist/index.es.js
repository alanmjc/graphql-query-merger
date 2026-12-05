import { assertName as f, parse as u, Kind as o, print as d, visit as v } from "graphql";
function w(p, n, m, s) {
  const r = new Map(
    (n.variableDefinitions ?? []).map(({ variable: e }) => [
      e.name.value,
      `${e.name.value}_${s}`
    ])
  ), t = p.definitions.filter(
    (e) => e.kind === o.FRAGMENT_DEFINITION
  ), l = new Map(
    t.map(({ name: e }) => [e.value, `${e.value}_${s}`])
  );
  if (r.size !== (n.variableDefinitions ?? []).length)
    throw new Error("Duplicate variable definition in the provided operation.");
  if (l.size !== t.length)
    throw new Error("Duplicate fragment definition in the provided document.");
  const h = new Set(r.values()), c = v(p, {
    [o.VARIABLE](e) {
      const a = r.get(e.name.value);
      if (!a)
        throw new Error(`Variable "$${e.name.value}" is not defined in the operation.`);
      return { ...e, name: { ...e.name, value: a } };
    },
    [o.FRAGMENT_DEFINITION](e) {
      const a = l.get(e.name.value);
      return a ? { ...e, name: { ...e.name, value: a } } : void 0;
    },
    [o.FRAGMENT_SPREAD](e) {
      const a = l.get(e.name.value);
      if (!a)
        throw new Error(`Fragment "${e.name.value}" is not defined in the document.`);
      return { ...e, name: { ...e.name, value: a } };
    }
  }), i = Object.entries(m).map(([e, a]) => [
    r.get(e) ?? e,
    a
  ]);
  if (new Set(i.map(([e]) => e)).size !== i.length || Object.keys(m).some(
    (e) => !r.has(e) && h.has(e)
  ))
    throw new Error("Variable names collide after renaming.");
  return { document: c, variables: Object.fromEntries(i) };
}
class E {
  constructor(n) {
    this.documents = [], this.variableNames = /* @__PURE__ */ new Set(), this.operationType = null, n && f(n), this.operationName = n;
  }
  push(n, m = {}) {
    var c;
    const s = typeof n == "string" ? u(n) : n, r = s.definitions.filter(
      (i) => i.kind === o.OPERATION_DEFINITION
    );
    if (r.length === 0)
      throw new Error("No operation definition found in the provided document.");
    if (r.length > 1)
      throw new Error("Cannot merge a document containing multiple operations.");
    const t = r[0];
    if ((c = t.directives) != null && c.length)
      throw new Error("Cannot merge an operation with directives.");
    if (this.operationType && this.operationType !== t.operation)
      throw new Error(
        `Cannot merge different operation types: ${this.operationType} and ${t.operation}.`
      );
    if (this.operationType === "subscription")
      throw new Error("Cannot merge multiple subscription operations.");
    const l = w(
      s,
      t,
      m,
      this.documents.length + 1
    ), h = /* @__PURE__ */ new Set([
      ...Object.keys(l.variables),
      ...(t.variableDefinitions ?? []).map(
        ({ variable: i }) => `${i.name.value}_${this.documents.length + 1}`
      )
    ]);
    for (const i of h)
      if (this.variableNames.has(i))
        throw new Error(`Variable name "${i}" collides with an existing variable.`);
    this.operationType = t.operation, this.documents.push(l);
    for (const i of h)
      this.variableNames.add(i);
    return this;
  }
  get query() {
    if (!this.operationType)
      throw new Error("Cannot create a query without an operation.");
    const n = [], m = [], s = [];
    for (const { document: r } of this.documents)
      for (const t of r.definitions)
        t.kind === o.OPERATION_DEFINITION ? (n.push(...t.variableDefinitions ?? []), m.push(...t.selectionSet.selections)) : t.kind === o.FRAGMENT_DEFINITION && s.push(t);
    return {
      kind: o.DOCUMENT,
      definitions: [
        {
          kind: o.OPERATION_DEFINITION,
          operation: this.operationType,
          ...this.operationName && {
            name: { kind: o.NAME, value: this.operationName }
          },
          variableDefinitions: n,
          selectionSet: { kind: o.SELECTION_SET, selections: m }
        },
        ...s
      ]
    };
  }
  getQueryString() {
    return d(this.query);
  }
  get variables() {
    return Object.fromEntries(
      this.documents.flatMap(({ variables: n }) => Object.entries(n))
    );
  }
}
const N = (p = "") => new E(p);
export {
  N as mergeQueries
};
