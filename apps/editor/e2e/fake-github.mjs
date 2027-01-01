// Un faux GitHub en mémoire, pour les essais de l'envoi (docs/48-github.md) :
// les vrais objets git (blobs, arbres, commits, branches) et leurs refus.
import { createHash } from "node:crypto";

const sha = (kind, text) => createHash("sha1").update(`${kind} ${Buffer.byteLength(text)}\0`).update(text).digest("hex");

export class FakeGitHub {
  /** `files` : null pour un dépôt sans commit. */
  constructor(files = { "README.md": "# Bonjour\n" }, { repo = "moi/mon-app", token = "github_pat_bon" } = {}) {
    Object.assign(this, { repo, token, blobs: new Map(), trees: new Map(), commits: new Map(), refs: new Map(), pulls: [], calls: [], /** Des dépôts choisis pour WordMobile (lien permanent). */ chosen: true });
    if (files) this.refs.set("main", this.commit(this.tree(files), []));
  }
  blob(text) {
    const id = sha("blob", text);
    this.blobs.set(id, text);
    return id;
  }
  tree(files) {
    const entries = Object.fromEntries(Object.entries(files).map(([p, text]) => [p, this.blob(text)]));
    return this.keepTree(entries);
  }
  keepTree(entries) {
    const id = sha("tree", JSON.stringify(Object.entries(entries).sort()));
    this.trees.set(id, entries);
    return id;
  }
  commit(tree, parents) {
    const id = sha("commit", JSON.stringify([tree, parents, this.commits.size]));
    this.commits.set(id, { tree, parents });
    return id;
  }
  /** Fichiers d'une branche : { chemin: texte }. */
  files(branch) {
    const entries = this.trees.get(this.commits.get(this.refs.get(branch)).tree);
    return Object.fromEntries(Object.entries(entries).map(([p, id]) => [p, this.blobs.get(id)]));
  }
  /** Quelqu'un change des fichiers d'une branche sur GitHub. */
  edit(branch, files) {
    this.refs.set(branch, this.commit(this.tree({ ...this.files(branch), ...files }), [this.refs.get(branch)]));
  }
  /** La personne accepte la pull request. */
  merge(pull) {
    pull.state = "closed";
    this.refs.set(pull.base.ref, this.refs.get(pull.head.ref));
    this.refs.delete(pull.head.ref);
  }

  /** Répond comme l'API : { status, body }. */
  handle(method, url, auth, body) {
    const { pathname, searchParams } = new URL(url);
    this.calls.push(`${method} ${pathname}`);
    if (auth !== `Bearer ${this.token}`) return { status: 401, body: { message: "Bad credentials" } };
    if (method === "GET" && pathname === "/user/installations") return { status: 200, body: { installations: this.chosen ? [{ id: 7, suspended_at: null }] : [] } };
    if (method === "GET" && pathname === "/user/installations/7/repositories")
      return { status: 200, body: { repositories: [{ full_name: this.repo, private: true, archived: false, permissions: { push: true } }, { full_name: "moi/vieux", private: false, archived: true, permissions: { push: true } }, { full_name: "ami/lu", private: false, archived: false, permissions: { push: false } }] } };
    const base = `/repos/${this.repo}`;
    if (pathname !== base && !pathname.startsWith(`${base}/`)) return { status: 404, body: { message: "Not Found" } };
    const path = decodeURIComponent(pathname.slice(base.length));
    const ok = (b, status = 200) => ({ status, body: b });
    const no = (status, message) => ({ status, body: { message } });
    let m;
    if (method === "GET" && path === "") return ok({ default_branch: "main", archived: false });
    if (method === "PUT" && path === "/contents/README.md") {
      const text = Buffer.from(body.content, "base64").toString("utf8");
      this.refs.set("main", this.commit(this.tree({ "README.md": text }), []));
      return ok({ commit: { sha: this.refs.get("main") } }, 201);
    }
    if (path.startsWith("/git/") && !this.refs.size) return no(409, "Git Repository is empty.");
    if (method === "GET" && (m = /^\/git\/ref\/heads\/(.+)$/.exec(path))) return this.refs.has(m[1]) ? ok({ object: { sha: this.refs.get(m[1]) } }) : no(404, "Not Found");
    if (method === "GET" && (m = /^\/git\/commits\/(\w+)$/.exec(path))) return ok({ tree: { sha: this.commits.get(m[1]).tree } });
    if (method === "GET" && (m = /^\/git\/blobs\/(\w+)$/.exec(path))) return ok({ encoding: "base64", content: Buffer.from(this.blobs.get(m[1])).toString("base64").replace(/.{60}/g, "$&\n") });
    if (method === "GET" && (m = /^\/git\/trees\/(\w+)$/.exec(path)) && searchParams.get("recursive")) {
      const entries = this.trees.get(m[1]);
      const dirs = new Set(Object.keys(entries).flatMap((p) => p.split("/").slice(0, -1).map((_, i, all) => all.slice(0, i + 1).join("/"))));
      return ok({ truncated: false, tree: [...[...dirs].map((p) => ({ path: p, type: "tree", sha: "0" })), ...Object.entries(entries).map(([p, id]) => ({ path: p, type: "blob", sha: id }))] });
    }
    if (method === "POST" && path === "/git/trees") {
      const entries = { ...this.trees.get(body.base_tree) };
      for (const e of body.tree) {
        if (e.sha === null) {
          if (!(e.path in entries)) return no(422, "GitRPC::BadObjectState");
          delete entries[e.path];
        } else if (e.sha && !this.blobs.has(e.sha)) return no(422, "GitRPC::BadObjectState");
        else entries[e.path] = e.sha ?? this.blob(e.content);
      }
      return ok({ sha: this.keepTree(entries) }, 201);
    }
    if (method === "POST" && path === "/git/blobs") return ok({ sha: this.blob(Buffer.from(body.content, body.encoding)) }, 201);
    if (method === "POST" && path === "/git/commits") return ok({ sha: this.commit(body.tree, body.parents) }, 201);
    if (method === "POST" && path === "/git/refs") {
      const name = body.ref.replace("refs/heads/", "");
      if (this.refs.has(name)) return no(422, "Reference already exists");
      this.refs.set(name, body.sha);
      return ok({ ref: body.ref }, 201);
    }
    if (method === "PATCH" && (m = /^\/git\/refs\/heads\/(.+)$/.exec(path))) {
      if (!body.force && !this.commits.get(body.sha).parents.includes(this.refs.get(m[1]))) return no(422, "Update is not a fast forward");
      this.refs.set(m[1], body.sha);
      return ok({ object: { sha: body.sha } });
    }
    if (method === "GET" && path === "/pulls") return ok(this.pulls.filter((p) => p.state === "open").map((p) => ({ ...p, head: { ...p.head, sha: this.refs.get(p.head.ref) } })));
    if (method === "POST" && path === "/pulls") {
      const pull = { state: "open", html_url: `https://github.com/${this.repo}/pull/${this.pulls.length + 1}`, title: body.title, body: body.body, base: { ref: body.base }, head: { ref: body.head, repo: { full_name: this.repo } } };
      this.pulls.push(pull);
      return ok(pull, 201);
    }
    return no(404, "Not Found");
  }
}
