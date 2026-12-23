use super::*;
use serde_json::{json, Value};

fn rounds_for(demo: &ImportedDemo, id: &str) -> Vec<Value> {
    let mut rows = Vec::new();
    for r in &demo.rounds {
        if r.summary.is_knife_round {
            continue;
        }
        let Some(f) = r
            .frames
            .iter()
            .find(|f| f.players.iter().any(|p| p.id == id && p.health > 0))
        else {
            continue;
        };
        let me = f.players.iter().find(|p| p.id == id).unwrap();
        let side = &me.side;
        if !matches!(side.as_str(), "terrorist" | "counter-terrorist") {
            continue;
        }
        let mut alive: BTreeMap<_, _> = f
            .players
            .iter()
            .filter(|p| {
                p.health > 0 && matches!(p.side.as_str(), "terrorist" | "counter-terrorist")
            })
            .map(|p| (&p.id, &p.side))
            .collect();
        let mut complete = alive.len() == 10 && alive.values().filter(|s| **s == side).count() == 5;
        let mut clutch = None;
        let mut weapons = Vec::new();
        let mut assists = 0;
        let mut dead = false;
        let mut traded = false;
        let mut trades = 0;
        let mut opening = 0;
        let mut first = true;
        for e in r.events.iter().filter(|e| e.kind == "kill") {
            let attacker = e.actor_id.as_deref() == Some(id);
            let victim = e.target_id.as_deref() == Some(id);
            if victim {
                dead = true;
                traded = e.victim_traded;
            }
            if e.actor_side.is_some() && e.target_side.is_some() && e.actor_side != e.target_side {
                if first {
                    opening = if attacker {
                        1
                    } else if victim {
                        -1
                    } else {
                        0
                    };
                    first = false;
                }
                if attacker {
                    weapons.push(json!([
                        e.action.as_deref().unwrap_or("Unknown"),
                        e.label.ends_with(" · headshot")
                    ]));
                    if e.is_trade {
                        trades += 1;
                    }
                }
                if e.assist_id.as_deref() == Some(id) {
                    assists += 1;
                }
            }
            if e.target_id.as_ref().and_then(|k| alive.remove(k)).is_none() {
                complete = false;
            }
            if complete
                && !dead
                && clutch.is_none()
                && alive.len() > 1
                && alive.values().filter(|s| **s == side).count() == 1
            {
                clutch = Some(alive.len() - 1);
            }
        }
        let survived = !dead
            && r.frames
                .last()
                .is_some_and(|f| f.players.iter().any(|p| p.id == id && p.health > 0));
        let win = match r.summary.winner_side.as_str() {
            "terrorist" | "counter-terrorist" => Some(&r.summary.winner_side == side),
            _ => None,
        };
        rows.push(json!({"side":side,"weapons":weapons,"assists":assists,"dead":dead,"traded":traded,"survived":survived,"opening":opening,"trades":trades,"win":win,"clutch":if complete {clutch}else{None},"eligible":complete && win.is_some()}));
    }
    rows
}

#[tauri::command]
pub async fn player_round_stats(app: AppHandle, steam_id: String) -> Result<Value, String> {
    if steam_id.len() != 17 || !steam_id.bytes().all(|c| c.is_ascii_digit()) {
        return Err("Steam ID unavailable".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let dir = root(&app)?;
        let list = entries(&dir)?;
        let mut matches = Vec::new();
        let mut seen = HashSet::new();
        let mut failed = 0;
        for entry in list.iter().take(20) {
            let Ok(demo) = load(&dir, &entry.id) else {
                failed += 1;
                continue;
            };
            let rows = rounds_for(&demo, &steam_id);
            if rows.is_empty() {
                continue;
            }
            let key = (
                demo.summary.map_name.clone(),
                demo.rounds
                    .iter()
                    .map(|r| (r.summary.start_tick, r.summary.end_tick, r.summary.kills))
                    .collect::<Vec<_>>(),
                Value::Array(rows.clone()).to_string(),
            );
            if !seen.insert(key) {
                continue;
            }
            matches.push(json!({"map":entry.map_name,"rows":rows}));
        }
        Ok(json!({"matches":matches,"checked":list.len().min(20),"failed":failed}))
    })
    .await
    .map_err(|_| "Could not read local demos.".to_string())?
}
#[test]
#[ignore]
fn profile_rounds_from_cache() {
    let path=std::env::var("CSTRACKER_LIBRARY_TEST_FIXTURE").unwrap();
    let demo:ImportedDemo=serde_json::from_slice(&std::fs::read(path).unwrap()).unwrap();
    let id=&demo.rounds[0].frames[0].players[0].id;
    let rows=rounds_for(&demo,id);
    assert!(!rows.is_empty());
    assert!(rows.iter().any(|r|r["eligible"]==true));
    assert!(rows.iter().any(|r|!r["weapons"].as_array().unwrap().is_empty()));
    assert!(rounds_for(&demo,"00000000000000000").is_empty());
}
