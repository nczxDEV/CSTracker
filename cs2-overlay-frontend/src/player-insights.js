(() => {
  function identifier(raw) {
    const value = String(raw || '').trim();
    const steam = value.match(/^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com\/(profiles|id)\/([\w-]+)\/?(?:[?#].*)?$/i);
    if (steam) return 'steam:' + steam[2];
    const faceit = value.match(/^(?:https?:\/\/)?(?:www\.)?faceit\.com\/(?:[a-z-]+\/)?players\/([\w-]+)(?:[/?#].*)?$/i);
    if (faceit) return 'faceit:' + faceit[1];
    return /^(?:(?:steam|faceit):)?[\w-]{1,64}$/i.test(value) ? value : '';
  }
  const metrics = [
    ['kills','Kills'],['deaths','Deaths'],['assists','Assists'],['headshots','Headshots'],
    ['firstKills','First kills'],['firstDeaths','First deaths'],['trades','Trade kills'],['traded','Traded deaths'],
    ['oneVsOne','1v1 wins'],['oneVsTwo','1v2 wins'],['utility','Utility damage'],['flashes','Enemies flashed'],['flashAssists','Flash assists']
  ];
  function summarize(matches) {
    return metrics.map(([key,label]) => {
      const values = matches.map(m => m[key]).filter(n => Number.isFinite(n) && n >= 0);
      return {label, count:values.length, total:values.length ? values.reduce((a,b)=>a+b,0) : null};
    });
  }
  if (typeof module === 'object') {module.exports = {identifier,summarize};return;}
  function render(matches) {
    const area = document.getElementById('ps-impact');
    const stats = summarize(matches).filter(s=>s.count);
    area.innerHTML = stats.length ? '<h2>Round impact <span class="badge-optional">FACEIT</span></h2>' +
      '<p class="hint">Totals across the latest ' + matches.length + ' ' + (matches.length === 1 ? 'match' : 'matches') + '. Only matches reporting each stat count.</p>' +
      '<div class="impact-grid">' + stats.map(s=>'<div><span>'+s.label+'</span><b>'+s.total+'</b><small>'+s.count+' / '+matches.length+' reported</small></div>').join('') + '</div>' :
      'No detailed stats supplied for these matches.';
  }
  window.PlayerInsights={identifier,render};
})();
