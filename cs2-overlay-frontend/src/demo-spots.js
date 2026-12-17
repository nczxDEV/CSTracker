// Original hover regions measured against the packaged 1024-unit radars.
// [label, left, top, right, bottom]. Specific boxes precede broader approaches.
// Floors with overlapping positions have separate entries. Other areas fall
// through to the map's original place volumes.
(function(root) {
  const regions = {
    de_mirage: [
      ["Sandwich",566,621,597,669], ["Stairs",538,600,566,675],
      ["Tetris",597,621,642,672], ["A Ramp",642,619,745,692],
      ["Under Palace / Shadows",633,713,680,781], ["Palace Balcony",620,702,670,715],
      ["Palace Pillars",703,754,827,802], ["Triple",499,729,548,778],
      ["Firebox",483,770,521,811], ["Ninja",596,780,628,824],
      ["A Default",563,742,604,780], ["A Default",556,780,596,813],
      ["Open Plant",522,778,556,812], ["Ticket Booth",445,813,484,860],
      ["Trash",442,787,478,812], ["CT Stairs",356,788,438,842],
      ["Jungle",384,599,470,650], ["Connector",480,506,545,604],
      ["Window",388,432,428,505], ["Window Vent",354,497,392,528],
      ["Ladder Room",399,346,457,388], ["Mid Boost",428,445,469,482],
      ["Chair / Delpan",644,503,689,533], ["Top Mid Boxes",677,437,728,505],
      ["Catwalk",513,405,639,444], ["Mid Bench",460,483,497,505],
      ["Edward / Short Corner",443,276,501,326], ["Short Pillar",453,326,485,354],
      ["B Short",459,354,504,414], ["B Short",402,276,443,326],
      ["Arches",324,260,364,333], ["Get Right",340,227,401,266],
      ["B Plat",220,207,333,246], ["Van",158,170,219,232],
      ["B Apartments",225,162,352,207], ["Kitchen",352,171,404,209],
      ["TV",549,158,593,208], ["Back Alley",450,210,549,245],
      ["Bench",134,250,169,299], ["f0rest",107,289,166,323],
      ["Back B",166,252,195,324], ["B Default",200,264,248,316],
      ["Boost Boxes",248,287,278,335], ["B Pillar",194,245,226,265],
      ["Empty",186,307,224,345], ["E Box",316,321,342,360],
      ["Market Window",219,377,273,418], ["Market Door",163,379,190,420],
      ["Market",165,431,305,485], ["B Site",196,246,274,331]
    ],
    de_ancient: [
      ["Elbow",345,615,447,647], ["Elbow",345,647,370,730],
      ["Donut",262,421,364,510], ["Donut Entrance",369,442,401,485],
      ["Donut Exit",295,332,340,421], ["Red Room",443,245,512,291],
      ["Top Mid Stairs",456,399,515,455], ["Xbox",499,563,538,606],
      ["A Main",156,337,256,364], ["A Boost",167,207,202,240],
      ["A Big Box",208,233,251,276], ["A Default",304,244,330,293],
      ["Triple Box",330,246,353,294], ["A Open Plant",268,236,304,294],
      ["Temple",289,131,344,224], ["CT Lane",350,199,449,235],
      ["B Pillar",733,399,770,438], ["B Default",716,390,736,448],
      ["B Square",770,393,811,448], ["B Ramp",820,450,857,510],
      ["Cave",653,370,706,475], ["Cave Exit",701,421,720,461],
      ["B Short",706,277,751,384], ["B Long",818,240,875,387],
      ["Back Halls",750,237,818,280], ["Jaguar / Lamp Room",593,512,657,566],
      ["Ruins",537,564,626,615], ["B Boost",797,545,832,582]
    ],
    de_inferno: [
      ["B Fountain",469,192,528,253], ["First Oranges",481,265,535,295],
      ["Second Oranges",429,239,466,286], ["Quad / New Box",423,139,480,184],
      ["Dark",497,132,543,179], ["Coffins",542,179,579,232],
      ["Pool",536,230,573,265], ["Garden",545,109,603,173],
      ["B CT Boost",611,228,668,257], ["B Sandbags",545,381,590,413],
      ["Car",492,349,534,396], ["Logs",424,454,465,502],
      ["Banana Half Wall",495,398,536,433], ["Mexico",473,686,500,753],
      ["Boiler",601,723,634,785], ["A Balcony",694,779,743,817],
      ["Mini Pit",717,746,791,782], ["Truck",798,777,859,818],
      ["Graveyard",914,711,941,764], ["Moto",835,582,905,634],
      ["A Default",789,701,827,753], ["A Triple",829,708,870,754],
      ["A Site Box",815,676,852,715], ["A Back Site",791,637,865,675],
      ["A Short",694,645,750,749], ["Long Corner",682,533,743,584]
    ],
    de_dust2: [
      ["Goose",784,36,867,118], ["A Barrels",737,96,780,143],
      ["A Default",777,138,819,187], ["A Short Plant",796,186,850,210],
      ["A Ramp",852,135,928,215], ["A Car",921,222,974,316],
      ["A Cross",842,222,917,278], ["Elevator",684,180,737,223],
      ["Short Boost",681,98,735,139], ["Short Stairs",622,259,676,340],
      ["Xbox",476,387,505,440], ["Suicide",450,610,478,833],
      ["Top Mid Palm",402,563,470,609], ["Long Blue",690,448,787,513],
      ["Long Corner",817,460,872,518], ["Long Pit",845,569,925,700],
      ["Pit Platform",926,554,971,672], ["Long Doors",672,551,739,673],
      ["Back Plat",99,22,137,57], ["B Platform",77,16,136,157],
      ["B Default",171,83,225,137], ["B Double Stack",172,137,215,176],
      ["B Window",245,113,282,152], ["B Big Box",133,175,177,223],
      ["B Car",165,284,239,349], ["B Closet",65,267,110,324],
      ["B Doors",249,209,283,265], ["B Scaffolding",411,148,488,192],
      ["Mid Doors",424,340,484,389], ["Tunnel Stairs",247,436,335,505]
    ],
    de_anubis: [
      ["A Pillar",744,250,787,293], ["A Ninja",779,198,833,238],
      ["A Default",722,273,758,310], ["A Back Site",786,237,837,284],
      ["A Headshot",703,320,752,372], ["Plateau",672,318,704,398],
      ["Camera",587,363,668,404], ["A Heaven",686,185,741,252],
      ["Boat",701,452,775,548], ["Drop",675,559,719,613],
      ["Double Doors",528,478,598,529], ["B Pillar",315,484,355,525],
      ["B Default",348,469,377,519], ["Jail",367,518,402,559],
      ["B Ninja",228,480,272,528], ["B Back Site",273,464,309,530],
      ["Gate",211,530,267,598], ["B Long",177,600,319,666],
      ["B E Box",272,548,337,593], ["Palace",345,411,435,453]
    ],
    de_nuke: [
      ["A Silos",571,493,616,532], ["A Default",564,532,613,552],
      ["Hut / Mustang",531,538,562,583], ["Tetris",559,565,587,591],
      ["Main / Mini",562,625,618,668], ["A Vents",596,599,631,629],
      ["Squeaky Door",525,586,549,614], ["Heaven",634,450,684,494],
      ["Sandbags",536,407,568,449], ["Ramp Box",566,310,606,371],
      ["Outside Red",555,708,609,747], ["Blue Box",417,573,451,629],
      ["Outside Truck",665,603,697,657], ["Marshmallow / Silo",475,619,537,683],
      ["T Red",315,571,352,606], ["Lockers",447,451,497,506]
    ],
    de_nuke_lower: [
      ["B Reactor",570,563,599,599], ["B Default",558,534,603,565],
      ["B Dark",540,566,562,599], ["Double Doors",623,465,646,504],
      ["B Single Door",628,536,649,566], ["B Window",644,504,673,541],
      ["B Ramp",548,402,622,449], ["B Decon",506,598,538,634],
      ["Lower Vents",537,629,619,662], ["Secret Stairs",679,700,724,751]
    ],
    de_overpass: [
      ["A Truck / Optimus",407,185,466,224], ["A Default",476,200,508,236],
      ["A Dice",505,199,548,245], ["Bank",397,77,458,136],
      ["A Dumpster",380,129,433,161], ["A Stairs",406,249,484,302],
      ["A Long Rock",164,566,210,630], ["Long Tree",223,666,270,719],
      ["Party",312,538,373,663], ["Playground Slide",405,787,481,827],
      ["B Pillar",726,306,771,354], ["B Default",695,304,726,357],
      ["B Barrels",749,246,795,291], ["Graffiti",598,224,693,291],
      ["Heaven",553,215,612,282], ["B Short Boost",568,386,612,422],
      ["Toxic",733,399,770,469], ["Sandbags",570,431,620,489],
      ["Monster",808,475,871,550], ["Short Pipe",603,480,627,562],
      ["Water",542,338,675,385], ["B Bridge",642,376,726,399]
    ],
    de_vertigo: [
      ["B Default",218,206,282,248], ["B Single",185,250,228,297],
      ["B Back Site",133,166,200,245], ["B Generator",302,226,354,285],
      ["B Stairs",154,404,217,517], ["B Stairs Box",199,456,240,502],
      ["Mid Sandbags",391,292,440,341], ["Mid Boost",343,399,392,437],
      ["A Default",685,564,739,621], ["A Back Site",735,532,798,577],
      ["A Open Plant",739,579,779,625], ["A Sandbags",714,747,779,802],
      ["A Short",513,588,575,757], ["A Ramp",687,632,804,747],
      ["A Headshot",657,445,722,493]
    ],
    de_train: [
      ["A Red Train",482,432,601,465], ["A Yellow Train",643,376,750,411],
      ["A Default",646,516,678,555], ["A Bomb Train",601,508,726,563],
      ["E Box",468,547,505,588], ["A Spools",668,409,705,441],
      ["Z Connector",593,579,661,696], ["B Blue Train",492,743,600,790],
      ["B Oil Train",648,747,765,787], ["B Default",539,807,578,854],
      ["B Bomb Train",488,800,624,852], ["B Orange Train",565,869,696,912],
      ["B Spools",760,698,806,744], ["B Upper",343,695,446,749]
    ],
    de_cache: [
      ["A Default",309,275,342,318], ["A Red Container",335,264,362,314],
      ["A Quad",288,183,341,228], ["NBK",360,177,386,213],
      ["A Forklift",385,307,444,338], ["A Highway Box",335,338,373,387],
      ["A Truck",190,390,232,452], ["Mid White Box",365,566,457,627],
      ["Mid Vent",401,630,451,658], ["B Default",316,784,353,819],
      ["B Headshot",281,844,336,877], ["B Back Site",348,844,410,877],
      ["B Double Box",358,811,397,842], ["B Heaven",248,677,314,738],
      ["B Sun Room",447,808,573,856]
    ]
  };
  function lookup(map,x,y,lower=false) {
    const key = map.replace(/_night$/, "");
    const floor = lower && key !== "de_train" ? key + "_lower" : key;
    const boxes = Object.hasOwn(regions,floor) ? regions[floor] : [];
    return boxes.find(([,left,top,right,bottom]) =>
      x>=left && x<right && y>=top && y<bottom)?.[0] ?? null;
  }
  const api = {lookup};
  if (typeof module !== "undefined" && module.exports) module.exports = {...api,regions};
  else root.DemoSpots = api;
})(globalThis);
