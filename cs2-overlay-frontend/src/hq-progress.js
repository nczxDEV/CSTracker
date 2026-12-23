/* Pure calculations for the signed-in player's saved FACEIT history. */
((root, create) => {
  if (typeof module === 'object') module.exports = create(require('./player-hq-model.js'));
  else root.HQProgress = create(root.PlayerHQModel);
})(globalThis, M => {
  const valid = value => Number.isFinite(value) && value >= 0;
  const completed = rows => rows.filter(row => row.result === 'W' || row.result === 'L');
  const played = (rows, now) => completed(rows).filter(r => Date.parse(r.playedAt) <= now);
  const winCount = rows => rows.filter(row => row.result === 'W').length;
  function lastPlayed(rows, now = Date.now()) {
    return played(rows,now).reduce((latest,row)=>Math.max(latest, Date.parse(row.playedAt)),0) || null;
  }
  function report(rows, now = Date.now()) {
    const source = played(rows, now);
    const from = M.dayOffset(now, -6), to = M.localDay(now);
    const current = M.filter(source, {from});
    const {recent, baseline} = M.compare(source, 7, now);
    const wins = winCount(current);
    const feature = best(current, 'rating');
    return {from, to, wins, losses:current.length - wins, recent, baseline, feature};
  }

  function calendar(rows, now = Date.now()) {
    const days = Array.from({length:30}, (_, i) => ({
      date:M.dayOffset(now, i - 29), wins:0, losses:0, count:0
    }));
    const byDate = new Map(days.map(day => [day.date,day]));
    for (const row of played(rows, now)) {
      const day = byDate.get(M.localDay(row.playedAt));
      if (!day) continue;
      day.count++;
      if (row.result === 'W') day.wins++;
      else day.losses++;
    }
    return days;
  }

  function best(rows, key) {
    let record = null, sample = 0;
    for (const row of rows) {
      if (!valid(row[key])) continue;
      sample++;
      if (!record || row[key] > record.value ||
          (row[key] === record.value && Date.parse(row.playedAt) > Date.parse(record.row.playedAt))) {
        record = {row, value:row[key]};
      }
    }
    return record && {...record, sample};
  }

  function records(rows) {
    const games = completed(rows);
    return ['kills','adr','rating'].map(key => ({key, ...best(games, key)}));
  }

  function groupResults(rows) {
    const maps = new Map(), mates = new Map();
    function add(groups, id, name, row) {
      if (!groups.has(id)) groups.set(id, {id, name, rows:[]});
      const group = groups.get(id);
      if (Date.parse(row.playedAt) > (Date.parse(group.rows[0]?.playedAt) || 0)) {
        group.name = name;
        group.rows.unshift(row);
      } else group.rows.push(row);
    }
    for (const row of completed(rows)) {
      if (row.map) add(maps,row.map,row.map,row);
      // A repeated name or a renamed player must never join two different profiles.
      const seen = new Set();
      for (const mate of row.teammateProfiles || []) {
        if (!mate?.id || !mate.name || mate.id === row.identifier || seen.has(mate.id)) continue;
        seen.add(mate.id);
        add(mates,mate.id,mate.name,row);
      }
    }
    function rank(groups) {
      return Array.from(groups.values(), g => ({
        id:g.id, name:g.name, wins:winCount(g.rows), ...M.aggregate(g.rows)
      })).sort((a,b) => b.winRate - a.winRate || b.matches - a.matches || a.name.localeCompare(b.name));
    }
    const mapList = rank(maps), allMates = rank(mates);
    const eligibleMaps = mapList.filter(g => g.matches >= 3);
    const repeated = allMates.filter(g => g.matches >= 2);
    return { maps:mapList, teammates:repeated, singles:allMates.length - repeated.length,
      strongest:eligibleMaps[0], weakest:eligibleMaps.at(-1), bestMate:repeated[0], worstMate:repeated.at(-1) };
  }

  function trend(history, rows, days, now = Date.now()) {
    const from = days ? M.dayOffset(now, 1-days) : '';
    function prepare(points) {
      return points.filter(p => valid(p.value) && Number.isFinite(p.time) &&
        p.time <= now && M.localDay(p.time) >= from).sort((a,b) => a.time-b.time);
    }
    const elo = prepare((Array.isArray(history) ? history : []).map(h => ({value:h?.elo,time:Date.parse(h?.recordedAt)})))
      .filter(p=>p.value>0);
    const rating = prepare(completed(rows).map(row => ({value:row.rating,time:Date.parse(row.playedAt),row})));
    return {elo, rating};
  }

  // Avoid an empty initial chart on a first install or after a long break.
  // An explicit choice of metric or period always wins over this suggestion.
  function defaultChart(history,rows,now=Date.now()) {
    let days=30, data=trend(history,rows,days,now);
    if (data.elo.length<2 && data.rating.length<2) {
      const all=trend(history,rows,0,now);
      if (all.elo.length>=2 || all.rating.length>=2) {days=0;data=all;}
    }
    return {days,series:data.elo.length<2 && data.rating.length>data.elo.length?'rating':'elo'};
  }

  function sessions(data, steamId) {
    if (!steamId || data?.steamId !== steamId || !Array.isArray(data.history)) return [];
    return data.history.filter(row => row && row.id !== data.active?.id &&
      valid(row.started) && valid(row.ended) && row.ended >= row.started)
      .sort((a,b) => b.ended-a.ended).slice(0,3).map(row => ({
        ...row, duration:row.ended-row.started,
        kd:valid(row.kills) && valid(row.deaths) && row.deaths>0 ? row.kills / row.deaths : null,
        hs:valid(row.headshots) && row.kills>0 && row.headshots<=row.kills ? row.headshots*100/row.kills : null
      }));
  }
  return {report,calendar,records,groupResults,trend,sessions,lastPlayed,defaultChart};
});
