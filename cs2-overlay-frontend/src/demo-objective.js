// Rebuild the objective from recorded events on each seek, including backward seeks.
(function (root) {
  const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);
  const labels = {
    pickup: "Picked up", drop: "Dropped", start_plant: "Planting",
    interrupt_plant: "Plant cancelled", finish_plant: "Planted",
    start_defuse: "Defusing", interrupt_defuse: "Defuse cancelled",
    defuse: "Defused", explode: "Exploded"
  };
  function siteOf(event) {
    return /^[AB]$/.test(event.site) ? event.site : event.label?.match(/ · site ([AB])$/)?.[1] || null;
  }
  function bombLabel(e, name) {
    if (e.kind !== "bomb" || !labels[e.action]) return e.label;
    const site = siteOf(e);
    const actor = name || (e.actorId && e.label?.includes(" · ") ? e.label.split(" · ")[0] : "");
    return ["C4", labels[e.action], site && "Site " + site,
      actor && actor !== "Bomb" && actor !== "Unknown" && e.action !== "explode" && actor].filter(Boolean).join(" · ");
  }
  function hasBomb(player) {
    return player.health > 0 && player.side === "terrorist" &&
      (player.hasBomb || /(?:^|,)\s*(?:weapon_)?c4\s*(?:,|$)/i.test([player.inventory,player.activeWeapon].join(",")));
  }
  function atTick(events, tick, players, frameTick, summary) {
    let carrierId = null, position = null, site = null, phase = "", plantTick = null;
    let actorId = null, lastChange = -Infinity;
    for (const e of events) {
      if (e.tick > tick) break;
      if (e.kind === "kill" && e.targetId && e.targetId === carrierId) {
        carrierId = null; phase = "Dropped"; position = point(e) ? e : null; lastChange = e.tick;
      }
      if (e.kind !== "bomb") continue;
      if (plantTick != null && !["start_defuse","interrupt_defuse","defuse","explode"].includes(e.action)) continue;
      switch (e.action) {
        case "pickup": case "start_plant": case "interrupt_plant":
          carrierId = e.actorId || null;
          phase = e.action === "start_plant" ? "Planting" : "Carried";
          site = phase === "Planting" ? siteOf(e) : null;
          position = null;
          break;
        case "drop": case "ground":
          carrierId = null; phase = "Dropped"; site = null;
          position = point(e) ? e : null;
          break;
        case "finish_plant": case "start_defuse": case "interrupt_defuse": case "defuse": case "explode":
          carrierId = null;
          phase = e.action === "interrupt_defuse" ? "Planted" : labels[e.action];
          site = siteOf(e) || site;
          if (e.action === "finish_plant") {
            plantTick = e.tick;
            position = point(e) ? e : null;
          } else if (e.positionSource === "entity" && point(e) && position?.positionSource !== "entity") {
            position = e;
          }
          actorId = e.action === "interrupt_defuse" || e.action === "explode" ? null : e.actorId;
          break;
        default: continue;
      }
      lastChange = e.tick;
    }
    if (tick >= summary.endTick && ["target_bombed","bomb_defused"].includes(summary.reason)) {
      phase = summary.reason === "target_bombed" ? "Exploded" : "Defused";
      carrierId = null;
      if (plantTick == null && !["defuse","explode","start_defuse"].includes(position?.action)) position = null;
    }
    if (!["Planted","Defusing","Defused","Exploded"].includes(phase)) {
      const observed = players.filter(hasBomb);
      if (observed.length === 1 && (frameTick > lastChange || !phase || phase === "Carried" && !carrierId)) {
        carrierId = observed[0].id;
        if (phase !== "Planting") phase = "Carried";
      }
    }
    if (carrierId) {
      const player = players.find(p => p.id === carrierId);
      if (player?.health <= 0) { carrierId = null; phase = "Dropped"; }
      position = point(player) ? player : null;
    }
    return {phase, carrierId, position, actorId, site, plantTick,
      approximate: !!position && !carrierId && position.positionSource !== "entity"};
  }
  const reasons = {
    target_bombed:"Bomb exploded", bomb_defused:"Bomb defused", target_saved:"Time expired",
    ct_win:"Terrorists eliminated", terrorists_win:"Counter-Terrorists eliminated",
    hostages_rescued:"Hostages rescued", hostages_not_rescued:"Time expired",
    terrorists_surrender:"Terrorists surrendered", ct_surrender:"Counter-Terrorists surrendered",
    terrorists_planted:"Bomb planted", draw:"Draw"
  };
  function result(summary, events, tick) {
    if (tick < summary.endTick) return null;
    const side = summary.winnerSide === "counter-terrorist" ? "CT" : summary.winnerSide === "terrorist" ? "T" : "";
    const mvp = summary.mvp;
    let award = "";
    if (mvp?.id) {
      const kills=events.filter(e=>e.kind==="kill" && e.actorId===mvp.id && e.targetId!==mvp.id &&
        e.targetSide && e.actorSide && e.targetSide!==e.actorSide).length;
      const actions=events.filter(e=>e.kind==="bomb" && e.actorId===mvp.id).map(e=>e.action);
      const contribution=actions.includes("defuse") ? "Defuser" : actions.includes("finish_plant") ? "Planter" : "";
      award=[kills && (kills===1 ? "1 kill" : kills+" kills"),contribution].filter(Boolean).join(" · ");
    }
    return {side, title:side ? side + " won the round" : "Round over",
      reason: reasons[summary.reason] || "", mvp, award};
  }
  const api = { atTick, result, bombLabel };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DemoObjective = api;
})(globalThis);
