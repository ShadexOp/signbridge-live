import assert from "node:assert/strict";
import { buildStandardUrl } from "./expand-srv.mjs";

const srv = [
  { name: "ac-xyz-shard-00-02.abcde.mongodb.net", port: 27017 },
  { name: "ac-xyz-shard-00-00.abcde.mongodb.net.", port: 27017 }, // DNS often returns a trailing dot
  { name: "ac-xyz-shard-00-01.abcde.mongodb.net", port: 27017 },
];
const txt = [["authSource=admin&replicaSet=atlas-xyz-shard-0"]];

const out = buildStandardUrl("mongodb+srv://classroom:MyPass%40123@cluster0.abcde.mongodb.net/classroom?retryWrites=true&w=majority", srv, txt);
// Multi-host MongoDB strings aren't valid WHATWG URLs, so pick the pieces apart by hand.
const parts = (str) => {
  const [head, query = ""] = str.split("?");
  return { scheme: head.split("://")[0], path: "/" + head.split("://")[1].split("/").slice(1).join("/"), params: new URLSearchParams(query) };
};
const u = { ...parts(out), get protocol() { return this.scheme + ":"; }, get pathname() { return this.path; }, get searchParams() { return this.params; } };
assert.equal(u.protocol, "mongodb:");
assert.ok(out.includes("classroom:MyPass%40123@"), "credentials keep their encoding");
assert.ok(out.includes("ac-xyz-shard-00-00.abcde.mongodb.net:27017,ac-xyz-shard-00-01.abcde.mongodb.net:27017,ac-xyz-shard-00-02.abcde.mongodb.net:27017"), "three hosts, sorted, no trailing dots");
assert.equal(u.pathname, "/classroom", "database name kept");
assert.equal(u.searchParams.get("replicaSet"), "atlas-xyz-shard-0", "replicaSet comes from TXT");
assert.equal(u.searchParams.get("authSource"), "admin");
assert.equal(u.searchParams.get("tls"), "true", "TLS is made explicit");
assert.equal(u.searchParams.get("retryWrites"), "true", "original options kept");

// explicit options in the URL win over TXT
assert.equal(parts(buildStandardUrl("mongodb+srv://u:p@c.mongodb.net/db?authSource=other", srv, txt)).params.get("authSource"), "other");
assert.throws(() => buildStandardUrl("mongodb://x/db", srv, txt), /Not a mongodb\+srv/);
assert.throws(() => buildStandardUrl("mongodb+srv://u:p@c.mongodb.net/db", [], txt), /no servers/);
console.log("srv expansion: all tests passed");
