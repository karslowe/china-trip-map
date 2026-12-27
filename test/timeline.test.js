// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const T = require("../timeline-tasks.js");
const find = (tasks, id) => tasks.find((t) => t.id === id);

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const mapData = (name) => {
  const from = html.indexOf(`const ${name} = [`);
  return eval(html.slice(html.indexOf("[", from), html.indexOf("\n    ];", from) + 6));
};
const STOPS = mapData("STOPS"), PHASES = mapData("PHASES"), SPOKES = mapData("SPOKES");
const page = fs.readFileSync(path.join(__dirname, "../timeline.html"), "utf8");
const YUAN_PER_USD = 6.7;
const usd = (yuan) => Math.round(yuan / YUAN_PER_USD);
const firstDay = (stop) => +stop.daysLabel.match(/\d+/)[0];

// The route the trip is planned around: stop, nights, first date.
const ROUTE = [
  ["hk", 4, "2027-06-24"], ["guilin", 2, "2027-06-28"], ["guangzhou", 3, "2027-06-30"],
  ["lijiang", 5, "2027-07-03"], ["shangrila", 2, "2027-07-08"], ["chongqing", 9, "2027-07-10"],
  ["zhangjiajie", 3, "2027-07-19"], ["xian", 4, "2027-07-22"], ["pingyao", 2, "2027-07-26"],
  ["datong", 4, "2027-07-28"], ["beijing", 6, "2027-08-01"], ["hangzhou", 4, "2027-08-07"],
  ["hongcun", 1, "2027-08-11"], ["shanghai", 10, "2027-08-12"]
];

test("both pages follow the 59-night route, in order and on the right dates", () => {
  const stays = [...T.STAYS].sort((a, b) => a.from - b.from);
  assert.deepEqual(stays.map((s) => [s.id, s.to - s.from, T.addDays("2027-06-23", s.from)]), ROUTE);
  assert.deepEqual(STOPS.map((s) => [s.id, T.addDays("2027-06-23", firstDay(s))]), ROUTE.map(([id, , date]) => [id, date]));
  assert.deepEqual(STOPS.map((s) => s.num), ROUTE.map((_, i) => i + 1));
  assert.equal(T.fmtDay(T.addDays("2027-06-23", T.TRIP_DAYS)), "Sun Aug 22");
});

test("stays match the map's days, order and nightly rates", () => {
  const stays = [...T.STAYS].sort((a, b) => a.from - b.from);
  assert.equal(stays.length, STOPS.length);
  STOPS.forEach((stop, i) => {
    assert.equal(stays[i].id, stop.id);
    assert.equal(stays[i].from, +stop.daysLabel.match(/\d+/)[0]);
    assert.equal(stays[i].to, i < STOPS.length - 1 ? stays[i + 1].from : T.TRIP_DAYS);
    assert.equal(stays[i].rate, stop.lodgingSolo);
    assert.equal(!!stays[i].dorm, !!stop.dorm, stop.id);
  });
  const total = (f) => stays.reduce((sum, s) => sum + f(s), 0);
  assert.equal(total((s) => s.to - s.from), 59);
  assert.equal(total((s) => (s.to - s.from) * s.rate), 1465);
});

test("solo dorm beds are only in Beijing and Shanghai, with notes on what to look for", () => {
  assert.deepEqual(STOPS.filter((s) => s.dorm).map((s) => [s.id, s.lodgingSolo]), [["beijing", 18], ["shanghai", 22]]);
  const tasks = T.buildTasks("2027-06-23");
  for (const stay of T.STAYS) {
    const task = find(tasks, `l-${stay.id}`);
    if (!stay.dorm) { assert.match(task.done, /refundable room/); continue; }
    assert.match(task.done, /dorm bed/);
    for (const need of [/security rating of 9 or higher/, /lockers/, /bed curtains/, /air conditioning/, /foreign guests/, /free cancellation/, /partner/]) assert.match(task.note, need, stay.id);
  }
});

test("rail legs match the map's rail stops", () => {
  const expected = STOPS.filter((s) => s.transitMode === "rail").map((s) => [s.id, firstDay(s)]);
  const legs = new Map(T.RAIL.map((r) => [r.stop || r.id, r.day]));
  assert.deepEqual([...legs], expected);
});

test("Xi'an is reached by a soft sleeper from Chongqing, with the room booked from the night before", () => {
  const legs = T.RAIL.filter((r) => (r.stop || r.id) === "xian");
  assert.deepEqual(legs.map((r) => [r.from, r.to]), [["Zhangjiajie West", "Chongqing East"], ["Chongqing West", "Xi'an East"]]);
  const stay = find(T.buildTasks("2027-06-23"), "l-xian");
  assert.match(stay.title, /4 nights/);
  assert.match(stay.done, /Jul 22 to Jul 26/);
  assert.match(stay.note, /6:15 AM on Fri Jul 23/);
  const berth = find(T.buildTasks("2027-06-23"), "r-xian");
  assert.match(berth.note, /soft lower berth/);
  assert.equal(legs[1].yuan, 274);
  const stop = STOPS.find((s) => s.id === "xian");
  for (const text of [berth.note, stop.transitDetail]) assert.match(text, /9h49[^.]*¥683/);
  assert.doesNotMatch(html + page + JSON.stringify(T.buildTasks("2027-06-23")), /hard sleeper/i);
});

test("rail sales open 14 days before travel, a day earlier in California", () => {
  assert.deepEqual(T.railSale("2027-06-23", 5), { opens: "2027-06-14", fromHome: true, act: "2027-06-13" });
  assert.deepEqual(T.railSale("2027-06-23", 27), { opens: "2027-07-06", fromHome: false, act: "2027-07-06" });
});

test("Forbidden City visit is never a Monday, and is booked 7 days ahead", () => {
  assert.equal(T.forbiddenCityVisit("2027-06-23"), "2027-08-03");
  assert.equal(find(T.buildTasks("2027-06-23"), "a-forbidden").by, "2027-07-27");
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) assert.notEqual(T.weekday(T.forbiddenCityVisit(s)), 1);
});

test("every task has valid dates, a done condition and a stream, for every start date", () => {
  const streams = new Set(T.STREAMS.map((s) => s.id));
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    const tasks = T.buildTasks(s);
    assert.equal(new Set(tasks.map((t) => t.id)).size, tasks.length);
    for (const t of tasks) {
      assert.match(t.by, /^\d{4}-\d{2}-\d{2}$/, t.id);
      if (t.from) assert.ok(t.from <= t.by, t.id);
      assert.ok(t.title && t.done && streams.has(t.stream), t.id);
    }
    for (const step of T.PATH) for (const id of step.ids) assert.ok(find(tasks, id), id);
  }
});

test("moving the start date moves trip tasks but not planning tasks", () => {
  const a = T.buildTasks("2027-06-23"), b = T.buildTasks("2027-06-25");
  assert.equal(find(b, "r-beijing").by, T.addDays(find(a, "r-beijing").by, 2));
  assert.equal(find(b, "f-early").by, find(a, "f-early").by);
});

test("the default flight search link matches the handoff's link", () => {
  assert.ok(T.flightSearchUrl("2027-06-23").endsWith(
    "tfs=GhoSCjIwMjctMDYtMjNqBRIDU0ZPcgUSA0hLRxoaEgoyMDI3LTA4LTIyagUSA1BWR3IFEgNTRk9AAUgBmAED"));
});

test("start dates outside the window are rejected", () => {
  assert.ok(T.isValidStart("2027-06-12"));
  for (const bad of ["2027-06-11", "2027-07-16", "", null, "soon"]) assert.ok(!T.isValidStart(bad));
});

test("every leg's fare on the map comes from its yuan price, and the timeline agrees", () => {
  for (const stop of STOPS.slice(1)) assert.ok(stop.transitSummary.includes(`(~$${usd(stop.legYuan)}`), `${stop.id}: ${stop.transitSummary}`);
  for (const stop of STOPS.filter((s) => s.transitMode === "rail")) {
    const booked = T.RAIL.filter((r) => (r.stop || r.id) === stop.id).reduce((sum, r) => sum + r.yuan, 0);
    // Xi'an's leg also has a 3 yuan metro ride between the two Chongqing stations.
    assert.equal(stop.legYuan - booked, stop.id === "xian" ? 3 : 0, stop.id);
  }
  const tasks = T.buildTasks(T.DEFAULT_START);
  for (const leg of T.RAIL) assert.ok(find(tasks, `r-${leg.id}`).note.includes(`about $${usd(leg.yuan)}`), leg.id);
});

// Runs the map's own updateBudgetUI() against a stand-in page.
function mapBudget(mode) {
  const start = html.indexOf("function updateBudgetUI()");
  const source = html.slice(start, html.indexOf("\n    }\n", start) + 6);
  const els = {};
  const document = { getElementById: (id) => (els[id] ??= { style: {} }) };
  new Function("document", "state", "STOPS", `${source}\nupdateBudgetUI();`)(document, { budgetMode: mode }, STOPS);
  return els;
}

test("the map's solo budget matches the timeline's", () => {
  const amount = (label) => page.match(new RegExp(`<td>${label}[^<]*</td><td class="num">(\\$[\\d,]+)</td>`))[1];
  const total = amount("Total"), cap = page.match(/against a (\$[\d,]+) cap/)[1];
  const rows = ["Flight", "China visa", "Lodging", "Food", "Between cities", "Local transport", "Attractions", "Wulong and Dazu"].map(amount);
  assert.deepEqual(rows, ["$1,285", "$140", "$1,465", "$960", "$698", "$268", "$440", "$85"]);
  assert.equal(total, "$5,341");
  assert.equal(cap, "$5,100");
  assert.match(page, /\$241 over/);
  assert.equal(usd(STOPS.reduce((sum, s) => sum + (s.legYuan || 0), 0)), 698);
  assert.equal(usd(STOPS.reduce((sum, s) => sum + s.localYuan, 0)), 268);
  const num = (s) => +s.replace(/[$,]/g, "");
  assert.equal(rows.reduce((sum, r) => sum + num(r), 0), num(total));

  // The numbers written in the map's HTML, before any script runs.
  const widget = html.slice(html.indexOf('id="budgetPillTotal"'), html.indexOf('id="budgetNote"'));
  for (const row of rows) assert.ok(widget.includes(`>${row}<`), row);
  const written = (id) => html.match(new RegExp(`id="${id}"[^>]*>([^<]*)<`))[1];

  const live = mapBudget("solo");
  const expected = {
    budgetPillTotal: total,
    lodgingLabel: "Lodging (Dorms in Beijing & Shanghai, 59 nts)",
    budgetNote: live.budgetNote.textContent,
    budgetTotalValue: `${total} / ${cap}`,
    budgetStatusText: `$${Math.abs(num(cap) - num(total))} ${num(total) > num(cap) ? "over" : "under"} ${cap}`
  };
  for (const [id, text] of Object.entries(expected)) {
    assert.equal(live[id].textContent, text);
    assert.equal(written(id).trim(), text);
  }
});

test("the map's partner budget uses the same cap", () => {
  const live = mapBudget("partner");
  assert.equal(live.lodgingCost.textContent, "$1,454"); // private rooms everywhere, plus the extra Xi'an night
  assert.equal(live.transportCost.textContent, "$698");
  assert.equal(live.budgetTotalValue.textContent, "$5,330 / $5,100");
  assert.equal(live.budgetStatusText.textContent, "$230 over $5,100");
  assert.match(page, /\$5,330/);
});

test("the map doesn't send you to Tianmen's suspended cable car", () => {
  const stop = STOPS.find((s) => s.id === "zhangjiajie");
  assert.doesNotMatch(JSON.stringify(stop), /Line A|Skyway/);
  assert.match(stop.summerTip, /Route C/);
});

test("Tianmen Mountain is a must-do on a full day, well clear of the train to Xi'an", () => {
  const task = find(T.buildTasks("2027-06-23"), "a-tianmen");
  assert.match(task.done, /Tue Jul 20/);
  assert.ok(task.by <= "2027-07-13");
  assert.match(STOPS.find((s) => s.id === "zhangjiajie").experiences.join(" "), /Tianmen.*must-do/);
  assert.doesNotMatch(page + html, /skip(ping)? Tianmen/i);
});

test("the map's days run from 1 to 60 with no gaps or overlaps", () => {
  // "Days 1–4" or, for a one-night stop, "Day 49".
  const range = (label) => {
    const [, first, last] = label.match(/^Days? (\d+)(?:–(\d+))?/);
    return [+first, +(last || first)];
  };
  let next = 1;
  for (const stop of STOPS) {
    const [first, last] = range(stop.daysLabel);
    assert.equal(first, next, stop.id);
    assert.equal(+stop.daysLabel.match(/• (\d+)d/)[1], last - first + 1, stop.id);
    next = last + 1;
  }
  assert.equal(next - 1, T.TRIP_DAYS);
  for (const phase of PHASES) {
    const stops = STOPS.filter((s) => s.phaseId === phase.id);
    assert.deepEqual(range(phase.days), [range(stops[0].daysLabel)[0], range(stops.at(-1).daysLabel)[1]], phase.title);
  }
  assert.match(STOPS.find((s) => s.id === "chongqing").daysLabel, /9d/);
  assert.match(STOPS.find((s) => s.id === "shanghai").daysLabel, /11d/); // 10 nights, plus the day you fly home
});

test("every day trip hangs off its hub, and the counters match", () => {
  const linked = STOPS.flatMap((s) => (s.spokeIds || []).map((id) => [id, s.id]));
  assert.deepEqual(linked.sort(), SPOKES.map((s) => [s.id, s.parentId]).sort());
  assert.ok(html.includes(`${STOPS.length} Hubs + ${SPOKES.length} Spokes`));
  assert.ok(html.includes(`Toggle ${SPOKES.length} Day-Trip Spokes`));
  assert.ok(html.includes(`>All (${STOPS.length})<`));
  assert.ok(html.includes(">2 Flights<"));
  assert.equal(STOPS.filter((s) => s.transitMode === "flight").length, 2);
  assert.doesNotMatch(html + page, /1 Flight|one flight/);
  assert.doesNotMatch(html, /of 14|\/14/);
  const km = STOPS.reduce((sum, s) => sum + s.distanceKm, 0);
  assert.ok(html.includes(`>~${km.toLocaleString("en-US")} km<`), `${km} km`);
});

test("flights, day trips and timed tickets follow the stays", () => {
  const start = "2027-06-23", tasks = T.buildTasks(start);
  const stay = (id) => T.STAYS.find((s) => s.id === id);
  const day = (id, plus = 0) => T.fmtDay(T.addDays(start, stay(id).from + plus));
  const mentions = (task, date) => assert.ok(find(tasks, task).done.includes(date), `${task}: ${find(tasks, task).done}`);
  mentions("t-check", day("lijiang"));
  mentions("t-check", day("chongqing"));
  mentions("t-fly1", day("lijiang"));
  mentions("t-fly2", day("chongqing"));
  mentions("a-jade", day("lijiang", 3));
  mentions("t-wulong", "Tue Jul 13");
  mentions("t-wall", "Wed Aug 4");
  mentions("a-park", day("zhangjiajie", 2));
  mentions("a-terracotta", day("xian", 2));
  mentions("a-yungang", day("datong", 1));
  mentions("a-hanging", day("datong", 2));
  for (const id of ["t-wulong", "t-dazu"]) assert.ok(find(tasks, id).by < T.addDays(start, stay("chongqing").to), id);
  // Tickets that open seven days ahead.
  assert.equal(find(tasks, "a-jade").by, "2027-06-29");
  assert.equal(find(tasks, "a-hanging").by, "2027-07-23");
  assert.ok(find(tasks, "a-yungang").by <= "2027-07-22");
});

test("the Suzhou day is Tue Aug 17, and never a Monday, when the museum is closed", () => {
  assert.deepEqual(T.suzhouDays("2027-06-23"), ["2027-08-17", "2027-08-18", "2027-08-19"]);
  const tasks = T.buildTasks("2027-06-23");
  for (const id of ["t-suzhou", "a-garden", "a-szmuseum"]) assert.match(find(tasks, id).done, /Tue Aug 17/);
  const shanghai = T.STAYS.find((s) => s.id === "shanghai");
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    for (const day of T.suzhouDays(s)) {
      assert.notEqual(T.weekday(day), 1);
      assert.ok(day > T.addDays(s, shanghai.from) && day < T.addDays(s, shanghai.to));
    }
  }
});

test("nothing is left from the old route", () => {
  const all = html + page + JSON.stringify(T.buildTasks(T.DEFAULT_START));
  assert.doesNotMatch(all, /Dali\b|Chengdu|Leshan|Panda Base|High Trail Trek|2-Day|28 Bends|Halfway|Tea Horse|Tina's/);
  assert.doesNotMatch(all, /5,155|4,993|1,534|\$696|7,840/);
  assert.doesNotMatch(all, /5,431|5,251|5,562|5,597|1,612|1,432|\$641|8,665|58 (paid )?nights|58 nts/);
});

test("Tiger Leaping Gorge is gone", () => {
  assert.doesNotMatch(html + page + JSON.stringify(T.buildTasks(T.DEFAULT_START)), /Tiger Leaping|\btlg\b|t-gorge|high trail|上虎跳/i);
  assert.equal(SPOKES.length, 4);
  assert.match(STOPS.find((s) => s.id === "shangrila").transitDetail, /easy/);
});

test("estimates are labelled as estimates", () => {
  const lijiang = STOPS.find((s) => s.id === "lijiang");
  const fly = find(T.buildTasks(T.DEFAULT_START), "t-fly1");
  assert.match(lijiang.transitSummary, /estimate/i);
  for (const text of [lijiang.transitDetail, fly.note, page]) {
    assert.match(text, /\$330/);
    assert.match(text, /¥1,100/);
    assert.match(text, /¥1,300/);
  }
  assert.deepEqual(STOPS.filter((s) => s.lodgingAssumed).map((s) => s.id), ["guangzhou", "hangzhou", "hongcun"]);
});

test("the backup train to Lijiang has its own booking day, outside the budgeted legs", () => {
  const task = find(T.buildTasks("2027-06-23"), "t-lijiang-rail");
  assert.equal(task.by, "2027-06-18"); // the day before it opens in China
  assert.match(task.done, /Sat Jul 3/);
  assert.match(task.note, /Sat Jun 19/);
  assert.ok(!T.RAIL.some((r) => r.id === "lijiang"));
});

test("rest days are the agreed ones, and never clash with a plan or a move", () => {
  const dates = (start) => T.restDays(start).map((r) => r.date);
  assert.deepEqual(dates("2027-06-23"), ["2027-06-25", "2027-07-02", "2027-07-04", "2027-07-07", "2027-07-11",
    "2027-07-15", "2027-07-18", "2027-07-23", "2027-07-25", "2027-07-31", "2027-08-05", "2027-08-10",
    "2027-08-13", "2027-08-16", "2027-08-18", "2027-08-21"]);
  const note = (date) => T.restDays("2027-06-23").find((r) => r.date === date).note || "";
  for (const date of ["2027-07-02", "2027-07-07", "2027-08-10"]) assert.match(note(date), /laundry/i, date);
  assert.match(note("2027-07-23"), /sleep.*evening stroll/i);
  assert.match(note("2027-08-21"), /pack.*early night/i);
  assert.match(note("2027-08-18"), /Aug 17/);

  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    const rest = dates(s), plans = Object.values(T.plannedDays(s));
    assert.equal(new Set(rest).size, 16, s);
    for (const day of plans) assert.ok(!rest.includes(day), `${s}: plan on rest day ${day}`);
    assert.equal(new Set(plans).size, plans.length, `${s}: two plans on one day`);
    // The swap note only offers a day Suzhou can really move to.
    const swap = T.restDays(s).find((r) => /Suzhou slips/.test(r.note || ""));
    if (swap) assert.ok(T.suzhouDays(s).includes(swap.date), `${s}: Suzhou can't be on ${swap.date}`);
    // You move on the day a stay starts.
    for (const stay of T.STAYS) for (const day of [...rest, ...plans]) assert.notEqual(day, T.addDays(s, stay.from), `${s}: ${stay.id}`);
  }
});

test("the day-by-day plan has the agreed dates", () => {
  assert.deepEqual(T.plannedDays("2027-06-23"), {
    jade: "2027-07-06", wulong: "2027-07-13", tianmen: "2027-07-20", park: "2027-07-21", terracotta: "2027-07-24",
    yungang: "2027-07-29", hanging: "2027-07-30", forbidden: "2027-08-03", wall: "2027-08-04", suzhou: "2027-08-17"
  });
});

test("the map takes its rest days from the timeline's list", () => {
  assert.match(html, /<script src="timeline-tasks\.js"><\/script>/);
  assert.match(html, /Timeline\.restDays\(/);
  assert.match(page, /T\.restDays\(/);
  // Every rest day belongs to exactly one stop.
  for (const rest of T.restDays("2027-06-23")) assert.ok(STOPS.some((s) => s.id === rest.stay), rest.date);
});

test("dates written into the map's text match the plan", () => {
  const text = (id) => JSON.stringify([...STOPS, ...SPOKES].find((s) => s.id === id));
  const plan = T.plannedDays("2027-06-23");
  const tripDay = (date) => (new Date(date) - new Date("2027-06-23")) / 864e5;
  for (const [id, key] of [["lijiang", "jade"], ["wulong", "wulong"], ["zhangjiajie", "tianmen"], ["zhangjiajie", "park"],
    ["xian", "terracotta"], ["jinshanling", "wall"], ["suzhou", "suzhou"]]) assert.ok(text(id).includes(`Day ${tripDay(plan[key])}`), key);
});

test("the Jul 10 flight is budgeted at its ¥900 limit, with the train as the fallback", () => {
  const all = html + page + JSON.stringify(T.buildTasks("2027-06-23"));
  assert.doesNotMatch(all, /No nonstop|but not Jul 10|Jul 11 and 12/i);
  const stop = STOPS.find((s) => s.id === "chongqing"), tasks = T.buildTasks("2027-06-23");
  const fly = find(tasks, "t-fly2"), rail = find(tasks, "t-chongqing-rail");
  assert.equal(stop.transitMode, "flight");
  assert.equal(stop.legYuan, 900);
  for (const text of [stop.transitDetail, fly.note]) {
    for (const fact of [/\$223/, /¥900/, /¥620/, new RegExp(`falls by about \\$${usd(900 - 620)}`)]) assert.match(text, fact);
  }
  assert.match(fly.title, /Sat Jul 10/);
  assert.equal(fly.by, "2027-05-31");
  assert.equal(rail.by, "2027-06-26");
  assert.match(rail.done, /Sat Jul 10/);
  assert.match(rail.note, /flight one last time[\s\S]*¥900/);
});

test("the uncertain fares add up against the total", () => {
  const list = page.match(/<h2>The two uncertain fares<\/h2>([\s\S]*?)<\/section>/)[1];
  assert.ok(list.includes(`falls by about $${usd(1100) - usd(720)}`));
  assert.ok(list.includes(`rises by about $${330 - usd(1100)}, to about $${(5341 + 330 - usd(1100)).toLocaleString("en-US")}`));
  assert.ok(list.includes(`falls by about $${usd(900 - 620)}, to about $${(5341 - usd(900 - 620)).toLocaleString("en-US")}`));
});

test("the hot cities say when to stay indoors", () => {
  for (const id of ["chongqing", "xian", "hangzhou", "shanghai"]) assert.match(STOPS.find((s) => s.id === id).summerTip, /indoors from about 12 to 4/, id);
});

test("comfort upgrades and trims only list what isn't already in the plan", () => {
  const section = (name) => page.match(new RegExp(`<h2>${name}</h2>([\\s\\S]*?)</section>`))[1];
  const upgrades = section("Comfort upgrades"), trims = section("Ways to trim");
  const prices = [...upgrades.matchAll(/<li>[^<]*?about \$(\d+)/g)].map((m) => +m[1]);
  // Private rooms at $32 for 10 nights in Shanghai and $30 for 6 in Beijing, and a heat allowance.
  const rate = (id) => STOPS.find((s) => s.id === id).lodgingSolo;
  assert.deepEqual(prices, [(32 - rate("shanghai")) * 10 + (30 - rate("beijing")) * 6, 50]);
  assert.ok(upgrades.includes(`$${(5341 + prices.reduce((a, b) => a + b, 0)).toLocaleString("en-US")}`));
  assert.match(upgrades, /None of these are in the total/);
  assert.match(upgrades, /private room in Beijing[\s\S]*\$54[\s\S]*\$144/i);
  assert.doesNotMatch(upgrades, /berth|Xi'an|flight|\b(Jun|Jul|Aug) \d/);
  assert.doesNotMatch(trims, /hostel|dorm|Hong Kong/i);
  assert.doesNotMatch(trims, /Tianmen/);

  // The night train to Hangzhou also saves the last night in Beijing.
  const saving = `about $${usd(580 - 491) + rate("beijing")}`;
  for (const text of [trims, STOPS.find((s) => s.id === "hangzhou").transitDetail, T.RAIL.find((r) => r.id === "hangzhou").note]) assert.ok(text.includes(saving), text);
});

test("optional extras have a price, and links are secure", () => {
  const extras = STOPS.flatMap((s) => s.extras || []);
  assert.ok(extras.length >= 5);
  for (const x of extras) {
    assert.match(x.text, /[$¥]\d/);
    if (x.link) assert.match(x.link, /^https:\/\//);
  }
});

test("Alipay is set up before Ctrip, which needs it to pay", () => {
  const tasks = T.buildTasks(T.DEFAULT_START);
  const alipay = find(tasks, "s-pay"), ctrip = find(tasks, "l-ctrip");
  assert.ok(alipay.by < ctrip.by);
  const firstHotel = find(tasks, "l-hk");
  assert.ok(ctrip.by < firstHotel.by);
});

test("every place on the map has one sourced drone label", () => {
  const rules = mapData("DRONE_RULES");
  const places = [...STOPS, ...SPOKES].map((p) => p.id);
  assert.deepEqual(rules.map((r) => r.id).sort(), [...places].sort());
  for (const r of rules) {
    assert.match(r.status, /^(banned|permission|partial|unknown)$/, r.id);
    assert.ok(r.note.length > 20, r.id);
    assert.match(r.source[1], /^https?:\/\//, r.id);
    assert.equal(typeof r.official, "boolean", r.id);
  }
});

test("the map warns that drones can't be carried into Beijing", () => {
  const beijing = mapData("DRONE_RULES").find((r) => r.id === "beijing");
  assert.equal(beijing.status, "banned");
  assert.match(beijing.note, /bring/i);
  assert.match(html, /id="droneLegend"[\s\S]{0,1500}Beijing/);
  // Both the legend and the rule say when the route gets there.
  const day = `Day ${T.STAYS.find((s) => s.id === "beijing").from}`;
  assert.ok(beijing.note.includes(day));
  assert.match(html, new RegExp(`id="droneLegend"[\\s\\S]{0,1600}${day}`));
});

test("the visa plan runs in order, and counts back from the day you enter mainland China", () => {
  const tasks = T.buildTasks("2027-06-23"), dates = (id) => [find(tasks, id).from, find(tasks, id).by];
  assert.deepEqual(dates("d-passport"), ["2026-12-26", "2027-01-02"]);
  assert.deepEqual(dates("d-bank"), ["2026-12-26", "2027-01-02"]);
  assert.deepEqual(dates("d-statement"), ["2027-01-08", "2027-01-10"]);
  assert.deepEqual(dates("d-photo"), ["2027-02-05", "2027-02-19"]);
  assert.deepEqual(dates("d-apply"), ["2027-03-30", "2027-04-06"]); // 90 days before Jun 28
  assert.deepEqual(dates("d-drop"), ["2027-04-06", "2027-04-16"]);
  assert.deepEqual(dates("d-visa"), ["2027-04-12", "2027-04-23"]);
  assert.deepEqual(dates("d-bank-back"), ["2027-06-01", "2027-06-07"]);
  assert.deepEqual(dates("d-card"), ["2027-06-24", "2027-06-27"]);
  assert.match(find(tasks, "d-apply").note, /Tue Mar 30[\s\S]*Mon Jun 28/);
  assert.match(find(tasks, "d-card").done, /Mon Jun 28/);
  assert.match(find(tasks, "d-card").note, /not the flight/);
  assert.doesNotMatch(JSON.stringify(tasks), /six months after|72.hour/);
});

test("a new start date moves the visa window and arrival card, but not the bank and holiday dates", () => {
  const a = T.buildTasks("2027-06-23"), b = T.buildTasks("2027-06-30");
  for (const id of ["d-apply", "d-status", "d-drop", "d-visa", "d-stay", "d-card", "f-book", "s-ins", "l-hk"]) {
    assert.equal(find(b, id).by, T.addDays(find(a, id).by, 7), id);
  }
  for (const id of ["d-passport", "d-bank", "d-statement", "d-photo", "d-bank-back", "f-early"]) {
    assert.deepEqual([find(b, id).from, find(b, id).by], [find(a, id).from, find(a, id).by], id);
  }
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    const visa = T.visaDates(s), stay = T.mainlandStay(s);
    assert.equal(T.addDays(visa.opens, 90), stay.enter, s);
    assert.equal(stay.days, 56, s);
    assert.ok(find(T.buildTasks(s), "d-visa").by < s, s);
  }
});

test("the mainland stay is checked against a 60-day visa", () => {
  assert.deepEqual(T.mainlandStay("2027-06-23"), { enter: "2027-06-28", leave: "2027-08-22", days: 56, limit: 60, spare: 4 });
  const task = find(T.buildTasks("2027-06-23"), "d-stay");
  assert.match(task.note, /Jun 28 to Aug 22 is 56 days/);
  assert.match(task.note, /4 to spare/);
  assert.match(task.note, /Plan for 60 days/);

  // Exactly 60 days still fits. One more doesn't.
  assert.match(T.stayText(T.mainlandStay("2027-06-23", 60, 64)), /60 days[\s\S]*0 to spare/);
  const over = T.mainlandStay("2027-06-23", 60, 65);
  assert.equal(over.spare, -1);
  assert.match(T.stayText(over), /61 days[\s\S]*1 too many[\s\S]*Hong Kong and back/);
  assert.doesNotMatch(T.stayText(over), /to spare/);
  assert.match(T.stayText(T.mainlandStay("2027-06-23", 30)), /26 too many/);
});

test("the flight waits for the visa, or is bought early on purpose", () => {
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    const tasks = T.buildTasks(s), by = (id) => find(tasks, id).by;
    assert.ok(find(tasks, "f-book").from >= find(tasks, "d-visa").from, s);
    assert.ok(by("f-book") > by("d-visa"), s);
    for (const id of ["f-confirm", "l-hk", "l-beijing", "l-shanghai", "f-sched-1"]) assert.ok(by(id) > by("f-book"), `${s} ${id}`);
    // Insurance is due within 14 days of the first day you could book, so it's in time whenever you do.
    assert.equal(by("s-ins"), T.addDays(find(tasks, "f-book").from, 14), s);
    for (const id of ["f-early", "f-book"]) assert.match(find(tasks, id).note, /insurance within 14 days/, id);
    // The steps along the top of the page stay in date order.
    const steps = T.PATH.map((step) => step.ids.map(by).sort().pop());
    assert.deepEqual(steps, [...steps].sort(), s);
  }
  const tasks = T.buildTasks("2027-06-23"), early = find(tasks, "f-early");
  assert.deepEqual([early.from, early.by], ["2027-03-01", "2027-03-07"]);
  assert.match(early.done + early.note, /cancel or change[\s\S]*Apr 12/);
  assert.equal(find(tasks, "f-book").by, "2027-04-26");
  const all = page + JSON.stringify(tasks) + JSON.stringify(T.STREAMS);
  assert.doesNotMatch(all, /Mar 31|early March|Mar 1 to 7/);
  assert.match(page, /data-visa="collect"/);
});

test("consulate visits start and end on days it's open, and the visa is checked before the flight", () => {
  for (let s = T.MIN_START; s <= T.MAX_START; s = T.addDays(s, 1)) {
    const tasks = T.buildTasks(s);
    for (const id of ["d-drop", "d-visa"]) for (const day of [find(tasks, id).from, find(tasks, id).by]) {
      assert.ok(![0, 6].includes(T.weekday(day)) && !["2027-04-05", "2027-05-31"].includes(day), `${s} ${id} ${day}`);
    }
    assert.match(find(tasks, "d-visa").done, /at least 56 days per stay/);
  }
});
