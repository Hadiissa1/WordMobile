//! Étape 3 : serveur MCP distant et découverte OAuth (outils de lecture ;
//! l'écriture du profil de projet est testée dans project_profile.rs).

mod common;

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use common::{Res, TestApp, TestIdp, ISSUER};
use serde_json::{json, Value};
use uuid::Uuid;

async fn mcp(t: &TestApp, token: Option<&str>, body: &Value, headers: &[(&str, &str)]) -> Res {
    let mut b = Request::builder()
        .method(Method::POST)
        .uri("/mcp")
        .header(header::CONTENT_TYPE, "application/json")
        .header(header::ACCEPT, "application/json, text/event-stream");
    if let Some(tok) = token {
        b = b.header(header::AUTHORIZATION, format!("Bearer {tok}"));
    }
    for (k, v) in headers {
        b = b.header(*k, *v);
    }
    t.send(b.body(Body::from(body.to_string())).unwrap()).await
}

fn request(id: i64, method: &str, params: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })
}

async fn call_tool(t: &TestApp, token: &str, name: &str, args: Value) -> Value {
    let r = mcp(
        t,
        Some(token),
        &request(9, "tools/call", json!({ "name": name, "arguments": args })),
        &[("mcp-protocol-version", "2025-11-25")],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["id"], 9);
    r.json["result"].clone()
}

/// Un projet avec le design d'exemple (ShopyLine).
async fn project_with_design(t: &TestApp, user: &common::User) -> Uuid {
    let p = t.project(user, "ShopyLine").await;
    let r = t.put_design(p, &user.token, &common::example(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    p
}

#[tokio::test]
async fn claude_code_reads_a_screen_with_the_legacy_handshake() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;

    // Poignée de main de l'ancienne époque.
    let r = mcp(
        &t,
        Some(&a.token),
        &request(
            1,
            "initialize",
            json!({
                "protocolVersion": "2025-06-18",
                "capabilities": {},
                "clientInfo": { "name": "claude-code", "version": "2" }
            }),
        ),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["result"]["protocolVersion"], "2025-06-18");
    assert_eq!(r.json["result"]["serverInfo"]["name"], "wordmobile");
    assert!(r.json["result"]["instructions"]
        .as_str()
        .unwrap()
        .contains("get_design_guide une fois"));
    // Aucune session n'est créée : chaque requête se suffit.
    assert!(r.headers.get("mcp-session-id").is_none());
    assert!(r.result_type_absent());

    let r = mcp(
        &t,
        Some(&a.token),
        &json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
        &[("mcp-protocol-version", "2025-06-18")],
    )
    .await;
    assert_eq!(r.status, StatusCode::ACCEPTED);
    assert_eq!(r.json, Value::Null);

    let r = mcp(&t, Some(&a.token), &request(2, "ping", json!({})), &[]).await;
    assert_eq!(r.json["result"], json!({}));

    // Vingt outils dans un ordre fixe. Ceux qui écrivent le disent, et ceux
    // qui remplacent quelque chose aussi : l'application demande alors l'accord.
    let r = mcp(
        &t,
        Some(&a.token),
        &request(3, "tools/list", json!({})),
        &[],
    )
    .await;
    let tools = r.json["result"]["tools"].as_array().unwrap();
    let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
    assert_eq!(
        names,
        [
            "list_projects",
            "list_screens",
            "get_screen",
            "get_tokens",
            "list_targets",
            "get_target_profile",
            "get_project_profile",
            "push_project_profile",
            "push_sample_data",
            "get_design_contract",
            "push_implementation_screenshot",
            "get_design_guide",
            "create_project",
            "add_screen",
            "insert_element",
            "update_element",
            "link_element",
            "set_services",
            "list_photos",
            "get_photo"
        ]
    );
    for tool in tools {
        let name = tool["name"].as_str().unwrap();
        let reads = name.starts_with("get_") || name.starts_with("list_");
        let replaces = matches!(name, "update_element" | "link_element" | "set_services");
        assert_eq!(tool["annotations"]["readOnlyHint"], reads, "{tool}");
        assert_eq!(tool["annotations"]["destructiveHint"], replaces, "{tool}");
        assert_eq!(tool["inputSchema"]["additionalProperties"], false);
    }

    // Projet sans design, puis avec.
    let empty = t.project(&a, "Vide").await;
    let p = project_with_design(&t, &a).await;
    let r = call_tool(&t, &a.token, "list_projects", json!({})).await;
    assert_eq!(r["isError"], false);
    let projects = r["structuredContent"]["projects"].as_array().unwrap();
    assert_eq!(projects.len(), 2);
    let shop = projects.iter().find(|x| x["id"] == p.to_string()).unwrap();
    assert_eq!(shop["design_revision"], 1);
    assert_eq!(shop["role"], "owner");
    // Le texte contient le même JSON, pour les clients sans structuredContent.
    let text: Value = serde_json::from_str(r["content"][0]["text"].as_str().unwrap()).unwrap();
    assert_eq!(text, r["structuredContent"]);

    let r = call_tool(&t, &a.token, "list_screens", json!({ "project_id": empty })).await;
    assert_eq!(r["isError"], true);
    assert!(r["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("pas encore de design"));

    let r = call_tool(&t, &a.token, "list_screens", json!({ "project_id": p })).await;
    let s = &r["structuredContent"];
    assert_eq!(s["revision"], 1);
    assert_eq!(s["screens"][0]["id"], "home");
    assert_eq!(s["screens"][0]["device"], "iphone-15");
    assert!(s["screens"][0]["elements"].as_u64().unwrap() > 5);
    assert_eq!(
        s["targets"],
        json!([
            "react-native",
            "flutter",
            "swiftui",
            "jetpack-compose",
            "kotlin-multiplatform",
            "dotnet-maui",
            "ionic"
        ])
    );

    // L'écran, avec le profil Flutter.
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home", "target": "flutter" }),
    )
    .await;
    assert_eq!(r["isError"], false, "{r}");
    let s = &r["structuredContent"];
    assert_eq!(s["screen"]["root"]["id"], "page");
    assert_eq!(s["device"]["width"], 393);
    assert_eq!(s["tokens_used"]["color.primary"], "#FF6B00");
    assert_eq!(s["target"]["id"], "flutter");
    assert_eq!(s["target"]["elements"]["header"]["use"], "AppBar");
    assert!(s["brief"].as_str().unwrap().contains("Cible : Flutter"));

    // Sans cible : pas de profil, mais la liste des cibles.
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home" }),
    )
    .await;
    assert_eq!(r["structuredContent"]["target"], Value::Null);

    // Erreurs d'arguments rendues au modèle (isError), pas en erreur JSON-RPC.
    for (args, needle) in [
        (
            json!({ "project_id": p, "screen_id": "nope" }),
            "Écrans du projet : home",
        ),
        (
            json!({ "project_id": p, "screen_id": "home", "target": "cobol" }),
            "react-native, flutter",
        ),
        (
            json!({ "project_id": "pas-un-id", "screen_id": "home" }),
            "project_id",
        ),
        (
            json!({ "project_id": p, "screen_id": "home", "drop": true }),
            "argument inconnu",
        ),
    ] {
        let r = call_tool(&t, &a.token, "get_screen", args).await;
        assert_eq!(r["isError"], true);
        let msg = r["content"][0]["text"].as_str().unwrap();
        assert!(msg.contains(needle), "{msg}");
    }

    let r = call_tool(&t, &a.token, "get_tokens", json!({ "project_id": p })).await;
    assert_eq!(
        r["structuredContent"]["tokens"]["color"]["primary"],
        "#FF6B00"
    );

    let r = call_tool(&t, &a.token, "list_targets", json!({})).await;
    assert_eq!(r["structuredContent"]["targets"][0]["id"], "react-native");
    let r = call_tool(&t, &a.token, "list_targets", json!({ "x": 1 })).await;
    assert_eq!(r["isError"], true);

    let r = call_tool(
        &t,
        &a.token,
        "get_target_profile",
        json!({ "target": "react-native" }),
    )
    .await;
    assert_eq!(
        r["structuredContent"]["profile"]["elements"]["list"]["use"],
        "FlatList"
    );

    // Outil ou méthode inconnus : erreurs JSON-RPC.
    let r = mcp(
        &t,
        Some(&a.token),
        &request(4, "tools/call", json!({ "name": "delete_project" })),
        &[],
    )
    .await;
    assert_eq!(r.json["error"]["code"], -32602);
    let r = mcp(
        &t,
        Some(&a.token),
        &request(5, "resources/list", json!({})),
        &[],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    assert_eq!(r.json["error"]["code"], -32601);
    t.cleanup().await;
}

trait ResultType {
    fn result_type_absent(&self) -> bool;
}

impl ResultType for Res {
    fn result_type_absent(&self) -> bool {
        self.json["result"].get("resultType").is_none()
    }
}

/// La techno choisie au démarrage du design donne le profil de cible, sans
/// que Claude Code ait à la préciser.
#[tokio::test]
async fn get_screen_follows_the_target_chosen_at_the_start() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    for (chosen, asked, profile, brief) in [
        ("flutter", None, json!("flutter"), "Cible : Flutter (profil"),
        (
            "flutter",
            Some("react-native"),
            json!("react-native"),
            "Cible : React Native",
        ),
        ("swiftui", None, json!("swiftui"), "pas encore servi"),
        ("cobol", None, Value::Null, "Cible : cobol. "),
    ] {
        let p = t.project(&a, "ShopyLine").await;
        let mut design: Value = serde_json::from_str(&common::example()).unwrap();
        design["target"] = json!(chosen);
        let r = t.put_design(p, &a.token, &design.to_string(), None).await;
        assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
        let mut args = json!({ "project_id": p, "screen_id": "home" });
        if let Some(asked) = asked {
            args["target"] = json!(asked);
        }
        let r = call_tool(&t, &a.token, "get_screen", args).await;
        let s = &r["structuredContent"];
        assert_eq!(s["target"]["id"], profile, "{chosen}");
        assert!(s["brief"].as_str().unwrap().contains(brief), "{chosen}");
    }
}

#[tokio::test]
async fn projects_of_other_teams_stay_invisible() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let b = t.user("B").await;
    let p = project_with_design(&t, &a).await;

    let r = call_tool(&t, &b.token, "list_projects", json!({})).await;
    assert_eq!(r["structuredContent"]["projects"], json!([]));
    let r = call_tool(&t, &b.token, "get_tokens", json!({ "project_id": p })).await;
    assert_eq!(r["isError"], true);
    assert!(r["content"][0]["text"]
        .as_str()
        .unwrap()
        .contains("introuvable"));

    // Un lecteur de l'équipe peut lire.
    t.add_member(a.org, b.id, "viewer").await;
    let r = call_tool(&t, &b.token, "get_tokens", json!({ "project_id": p })).await;
    assert_eq!(r["isError"], false);
    t.cleanup().await;
}

#[tokio::test]
async fn modern_requests_carry_their_version_and_matching_headers() {
    let t = TestApp::new().await;
    let a = t.user("A").await;
    let meta = json!({
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { "name": "test", "version": "1" },
        "io.modelcontextprotocol/clientCapabilities": {}
    });
    let modern = [
        ("mcp-protocol-version", "2026-07-28"),
        ("mcp-method", "tools/call"),
        ("mcp-name", "list_targets"),
    ];
    let body = request(
        1,
        "tools/call",
        json!({ "name": "list_targets", "arguments": {}, "_meta": meta }),
    );
    let r = mcp(&t, Some(&a.token), &body, &modern).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["result"]["resultType"], "complete");
    assert_eq!(
        r.json["result"]["_meta"]["io.modelcontextprotocol/serverInfo"]["name"],
        "wordmobile"
    );
    assert_eq!(r.json["result"]["isError"], false);

    // Nom encodé en base64 (forme prévue par la spécification).
    let encoded = [
        ("mcp-protocol-version", "2026-07-28"),
        ("mcp-method", "tools/call"),
        ("mcp-name", "=?base64?bGlzdF90YXJnZXRz?="),
    ];
    let r = mcp(&t, Some(&a.token), &body, &encoded).await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);

    // En-tête absent ou différent du corps : 400, HeaderMismatch.
    for headers in [
        &modern[..2],
        &[modern[0], modern[1], ("mcp-name", "get_screen")][..],
        &[modern[0], ("mcp-method", "tools/list"), modern[2]][..],
        &[("mcp-protocol-version", "2025-11-25"), modern[1], modern[2]][..],
    ] {
        let r = mcp(&t, Some(&a.token), &body, headers).await;
        assert_eq!(r.status, StatusCode::BAD_REQUEST, "{headers:?}");
        assert_eq!(r.json["error"]["code"], -32020);
    }

    // Version inconnue : 400 avec la liste des versions acceptées.
    let mut old = body.clone();
    old["params"]["_meta"]["io.modelcontextprotocol/protocolVersion"] = json!("2030-01-01");
    let r = mcp(&t, Some(&a.token), &old, &modern).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.json["error"]["code"], -32022);
    assert_eq!(r.json["error"]["data"]["requested"], "2030-01-01");
    assert_eq!(r.json["error"]["data"]["supported"][0], "2026-07-28");

    // En-tête moderne sans _meta : refusé.
    let bare = request(2, "tools/list", json!({}));
    let r = mcp(
        &t,
        Some(&a.token),
        &bare,
        &[
            ("mcp-protocol-version", "2026-07-28"),
            ("mcp-method", "tools/list"),
        ],
    )
    .await;
    assert_eq!(r.json["error"]["code"], -32020);

    // Ancienne version inconnue dans l'en-tête : refusée aussi.
    let r = mcp(
        &t,
        Some(&a.token),
        &bare,
        &[("mcp-protocol-version", "2024-11-05")],
    )
    .await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.json["error"]["code"], -32022);

    // Découverte et liste d'outils modernes, avec indications de cache.
    let discover = request(3, "server/discover", json!({ "_meta": meta }));
    let r = mcp(
        &t,
        Some(&a.token),
        &discover,
        &[
            ("mcp-protocol-version", "2026-07-28"),
            ("mcp-method", "server/discover"),
        ],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK, "{}", r.json);
    assert_eq!(r.json["result"]["supportedVersions"][3], "2025-03-26");
    assert_eq!(r.json["result"]["capabilities"], json!({ "tools": {} }));
    assert_eq!(r.json["result"]["cacheScope"], "public");

    let list = request(4, "tools/list", json!({ "_meta": meta }));
    let r = mcp(
        &t,
        Some(&a.token),
        &list,
        &[
            ("mcp-protocol-version", "2026-07-28"),
            ("mcp-method", "tools/list"),
        ],
    )
    .await;
    assert_eq!(r.json["result"]["ttlMs"], 300_000);
    assert_eq!(r.json["result"]["tools"].as_array().unwrap().len(), 20);

    // Méthode inconnue en moderne : 404 avec -32601.
    let unknown = request(5, "subscriptions/listen", json!({ "_meta": meta }));
    let r = mcp(
        &t,
        Some(&a.token),
        &unknown,
        &[
            ("mcp-protocol-version", "2026-07-28"),
            ("mcp-method", "subscriptions/listen"),
        ],
    )
    .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    assert_eq!(r.json["error"]["code"], -32601);
    t.cleanup().await;
}

#[tokio::test]
async fn transport_rules_are_enforced() {
    let t = TestApp::with(|c| c.cors_origins = vec!["https://app.wordmobile.dev".into()]).await;
    let a = t.user("A").await;
    let list = request(1, "tools/list", json!({}));

    // Pas de flux GET ni de session à fermer.
    for m in [Method::GET, Method::DELETE] {
        let r = t.call(m, "/mcp", Some(&a.token), None).await;
        assert_eq!(r.status, StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(r.headers[header::ALLOW], "POST");
    }

    // Lots, JSON cassé, mauvais type de contenu.
    let r = mcp(&t, Some(&a.token), &json!([list]), &[]).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.json["error"]["code"], -32600);
    let req = Request::builder()
        .method(Method::POST)
        .uri("/mcp")
        .header(header::AUTHORIZATION, format!("Bearer {}", a.token))
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from("{\"jsonrpc\":"))
        .unwrap();
    let r = t.send(req).await;
    assert_eq!(r.status, StatusCode::BAD_REQUEST);
    assert_eq!(r.json["error"]["code"], -32700);
    let req = Request::builder()
        .method(Method::POST)
        .uri("/mcp")
        .header(header::AUTHORIZATION, format!("Bearer {}", a.token))
        .header(header::CONTENT_TYPE, "text/plain")
        .body(Body::from(list.to_string()))
        .unwrap();
    assert_eq!(t.send(req).await.status, StatusCode::UNSUPPORTED_MEDIA_TYPE);
    let r = mcp(
        &t,
        Some(&a.token),
        &json!({ "jsonrpc": "1.0", "id": 1, "method": "ping" }),
        &[],
    )
    .await;
    assert_eq!(r.json["error"]["code"], -32600);
    let r = mcp(
        &t,
        Some(&a.token),
        &json!({ "jsonrpc": "2.0", "id": [1], "method": "ping" }),
        &[],
    )
    .await;
    assert_eq!(r.json["error"]["code"], -32600);

    // Corps trop gros (256 Kio au plus).
    let mut big = list.clone();
    big["params"]["pad"] = json!("x".repeat(300 * 1024));
    let r = mcp(&t, Some(&a.token), &big, &[]).await;
    assert_eq!(r.status, StatusCode::PAYLOAD_TOO_LARGE);

    // Origine : seulement les sites autorisés (DNS rebinding).
    let r = mcp(
        &t,
        Some(&a.token),
        &list,
        &[("origin", "https://evil.example")],
    )
    .await;
    assert_eq!(r.status, StatusCode::FORBIDDEN);
    let r = mcp(
        &t,
        Some(&a.token),
        &list,
        &[("origin", "https://app.wordmobile.dev")],
    )
    .await;
    assert_eq!(r.status, StatusCode::OK);
    t.cleanup().await;
}

#[tokio::test]
async fn missing_tokens_point_to_the_authorization_server() {
    let idp = TestIdp::new("k1");
    let cfg = idp.config(wordmobile_server::oidc::JwksSource::Static(TestIdp::jwks(
        &[&idp],
    )));
    let t = TestApp::with(move |c| {
        c.oidc = Some(cfg);
        c.public_url = Some("https://api.wordmobile.test".into());
    })
    .await;
    let list = request(1, "tools/list", json!({}));

    let r = mcp(&t, None, &list, &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    let www = r.headers[header::WWW_AUTHENTICATE].to_str().unwrap();
    assert!(
        www.contains(
            "resource_metadata=\"https://api.wordmobile.test/.well-known/oauth-protected-resource/mcp\""
        ),
        "{www}"
    );
    assert!(!www.contains("invalid_token"));
    let r = mcp(&t, Some("wm_faux"), &list, &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    assert!(r.headers[header::WWW_AUTHENTICATE]
        .to_str()
        .unwrap()
        .contains("error=\"invalid_token\""));

    // Métadonnées de la ressource (RFC 9728), aux deux adresses.
    for path in [
        "/.well-known/oauth-protected-resource",
        "/.well-known/oauth-protected-resource/mcp",
    ] {
        let r = t.call(Method::GET, path, None, None).await;
        assert_eq!(r.status, StatusCode::OK);
        assert_eq!(r.json["resource"], "https://api.wordmobile.test/mcp");
        assert_eq!(r.json["authorization_servers"], json!([ISSUER]));
        assert_eq!(r.json["bearer_methods_supported"], json!(["header"]));
    }
    t.cleanup().await;

    // Sans PUBLIC_URL : rien à annoncer.
    let t = TestApp::new().await;
    let r = t
        .call(
            Method::GET,
            "/.well-known/oauth-protected-resource",
            None,
            None,
        )
        .await;
    assert_eq!(r.status, StatusCode::NOT_FOUND);
    let r = mcp(&t, None, &list, &[]).await;
    assert!(!r.headers[header::WWW_AUTHENTICATE]
        .to_str()
        .unwrap()
        .contains("resource_metadata"));
    t.cleanup().await;
}

#[tokio::test]
async fn oauth_app_tokens_only_open_the_mcp_server() {
    let idp = TestIdp::new("k1");
    let t = TestApp::with_idp(&idp).await;
    // Jeton donné à Claude Code par OAuth (Supabase ajoute client_id).
    let app = idp.token("hadi", |c| c["client_id"] = json!("9a8b7c6d-claude-code"));
    let session = idp.token("hadi", |_| {});

    let r = call_tool(&t, &app, "list_projects", json!({})).await;
    assert_eq!(r["isError"], false);

    for (method, uri, body) in [
        (Method::GET, "/v1/me", None),
        (Method::GET, "/v1/orgs", None),
        (Method::POST, "/v1/tokens", Some(json!({ "name": "vol" }))),
    ] {
        let r = t.call(method, uri, Some(&app), body).await;
        assert_eq!(r.status, StatusCode::FORBIDDEN, "{uri}");
        assert_eq!(r.json["error"]["code"], "mcp_only");
    }
    // La connexion directe de l'éditeur, elle, garde l'accès à l'API.
    assert_eq!(t.get("/v1/me", &session).await.status, StatusCode::OK);

    // Un client_id illisible fait refuser le jeton.
    let weird = idp.token("hadi", |c| c["client_id"] = json!("a b\u{0007}"));
    let r = mcp(&t, Some(&weird), &request(1, "ping", json!({})), &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);

    // « Déconnecter partout » coupe aussi les applications.
    let r = t
        .call(Method::POST, "/v1/me/logout-all", Some(&session), None)
        .await;
    assert!(r.status.is_success(), "{}", r.json);
    let r = mcp(&t, Some(&app), &request(2, "ping", json!({})), &[]).await;
    assert_eq!(r.status, StatusCode::UNAUTHORIZED);
    t.cleanup().await;
}

/// Étape 9 : les notes à faire arrivent dans le brief, pas les réglées.
#[tokio::test]
async fn open_notes_reach_claude_code_and_settled_ones_do_not() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "ShopyLine").await;
    let mut d: Value = serde_json::from_str(&common::example()).unwrap();
    d["screens"][0]["root"]["children"][0]["notes"] = json!([
        { "text": "Logo plus grand" },
        { "text": "Ombre retirée", "done": true }
    ]);
    let r = t.put_design(p, &a.token, &d.to_string(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);

    let r = call_tool(&t, &a.token, "list_screens", json!({ "project_id": p })).await;
    let screens = &r["structuredContent"]["screens"];
    assert_eq!(screens[0]["open_notes"], 1);
    assert_eq!(screens[1]["open_notes"], 0);

    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home" }),
    )
    .await;
    let s = &r["structuredContent"];
    assert_eq!(s["open_notes"], 1);
    assert_eq!(
        s["screen"]["root"]["children"][0]["notes"],
        json!([{ "text": "Logo plus grand" }])
    );
    assert!(s["brief"].as_str().unwrap().contains("> Logo plus grand"));
    assert!(!s.to_string().contains("Ombre retirée"));

    // Le design enregistré garde les deux.
    let r = t.get(&format!("/v1/projects/{p}/design"), &a.token).await;
    assert_eq!(r.json["document"], d);
}

/// Étape 10 : les liens entre écrans arrivent à Claude Code, et un lien vers
/// un écran absent est refusé à l'enregistrement.
#[tokio::test]
async fn links_between_screens_reach_claude_code() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "ShopyLine").await;
    let mut d: Value = serde_json::from_str(&common::example()).unwrap();
    let cta = "/screens/0/root/children/1/children/2/children/1";
    d.pointer_mut(cta).unwrap()["action"] = json!({ "navigate": "panier" });
    let r = t.put_design(p, &a.token, &d.to_string(), None).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.json);
    assert!(r.json.to_string().contains("unknown_screen"));

    d.pointer_mut(cta).unwrap()["action"] = json!({ "navigate": "login" });
    let r = t.put_design(p, &a.token, &d.to_string(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    let r = call_tool(&t, &a.token, "list_screens", json!({ "project_id": p })).await;
    let screens = &r["structuredContent"]["screens"];
    assert_eq!(screens[0]["opens"], json!(["login"]));
    assert_eq!(screens[1]["opens"], json!([]));
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home", "target": "react-native" }),
    )
    .await;
    let s = &r["structuredContent"];
    assert!(s["brief"].as_str().unwrap().contains("## Navigation"));
    assert!(s["target"]["navigation"]["transitions"]["push"].is_string());

    // Une variante est un écran seul : son lien reste.
    let mut one = d.clone();
    one["screens"].as_array_mut().unwrap().truncate(1);
    let r = t
        .post(
            &format!("/v1/projects/{p}/variants"),
            &a.token,
            json!({ "name": "Avec lien", "document": one }),
        )
        .await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    t.cleanup().await;
}

/// Étape 14 : un état arrive à Claude Code relié à son écran, et un état d'un
/// écran absent est refusé à l'enregistrement.
#[tokio::test]
async fn states_reach_claude_code_with_their_screen() {
    let t = TestApp::new().await;
    let a = t.user("Hadi").await;
    let p = t.project(&a, "ShopyLine").await;
    let mut d: Value = serde_json::from_str(&common::example()).unwrap();
    let mut state = d["screens"][0].clone();
    state["id"] = json!("home-loading");
    state["state"] = json!({ "of": "absent", "kind": "loading" });
    d["screens"].as_array_mut().unwrap().push(state);
    let last = d["screens"].as_array().unwrap().len() - 1;
    let r = t.put_design(p, &a.token, &d.to_string(), None).await;
    assert_eq!(r.status, StatusCode::UNPROCESSABLE_ENTITY, "{}", r.json);
    assert!(r.json.to_string().contains("unknown_screen"));

    d["screens"][last]["state"]["of"] = json!("home");
    let r = t.put_design(p, &a.token, &d.to_string(), None).await;
    assert_eq!(r.status, StatusCode::CREATED, "{}", r.json);
    let r = call_tool(&t, &a.token, "list_screens", json!({ "project_id": p })).await;
    let screens = &r["structuredContent"]["screens"];
    assert_eq!(
        screens[last]["state"],
        json!({ "of": "home", "kind": "loading" })
    );
    assert!(screens[0].get("state").is_none());
    let r = call_tool(
        &t,
        &a.token,
        "get_screen",
        json!({ "project_id": p, "screen_id": "home" }),
    )
    .await;
    let brief = r["structuredContent"]["brief"].as_str().unwrap().to_owned();
    assert!(
        brief.contains("- **chargement** : `home-loading`"),
        "{brief}"
    );
    t.cleanup().await;
}
