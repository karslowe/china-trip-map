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
    assert.equal(stays[i].trainNights || 0, stop.trainNights || 0);
  });
  const total = (f) => stays.reduce((sum, s) => sum + f(s), 0);
  assert.equal(total((s) => s.to - s.from), 59);
  const paid = (s) => s.to - s.from - (s.trainNights || 0);
  assert.equal(total(paid), 58);
  assert.equal(total((s) => paid(s) * s.rate), 1612);
});

test("rail legs match the map's rail stops", () => {
  const expected = STOPS.filter((s) => s.transitMode === "rail").map((s) => [s.id, firstDay(s)]);
  const legs = new Map(T.RAIL.map((r) => [r.stop || r.id, r.day]));
  assert.deepEqual([...legs], expected);
});

test("Xi'an is reached by a sleeper from Chongqing, and its first night isn't a hotel", () => {
  const legs = T.RAIL.filter((r) => (r.stop || r.id) === "xian");
  assert.deepEqual(legs.map((r) => [r.from, r.to]), [["Zhangjiajie West", "Chongqing East"], ["Chongqing West", "Xi'an East"]]);
  const stay = find(T.buildTasks("2027-06-23"), "l-xian");
  assert.match(stay.title, /3 nights/);
  assert.match(stay.done, /Jul 23 to Jul 26/);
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
  assert.equal(find(b, "f-book").by, find(a, "f-book").by);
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
  assert.deepEqual(rows, ["$1,285", "$140", "$1,612", "$960", "$641", "$268", "$440", "$85"]);
  assert.equal(total, "$5,431");
  assert.equal(cap, "$5,100");
  assert.match(page, /\$331 over/);
  assert.equal(usd(STOPS.reduce((sum, s) => sum + (s.legYuan || 0), 0)), 641);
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
    budgetTotalValue: `${total} / ${cap}`,
    budgetStatusText: `$${Math.abs(num(cap) - num(total))} ${num(total) > num(cap) ? "over" : "under"} ${cap}`
  };
  for (const [id, text] of Object.entries(expected)) {
    assert.equal(live[id].textContent, text);
    assert.equal(written(id), text);
  }
});

test("the map's partner budget uses the same cap", () => {
  const live = mapBudget("partner");
  assert.equal(live.budgetTotalValue.textContent, "$5,251 / $5,100");
  assert.equal(live.budgetStatusText.textContent, "$151 over $5,100");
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
  assert.ok(html.includes(">1 Flight<"));
  assert.equal(STOPS.filter((s) => s.transitMode === "flight").length, 1);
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
  mentions("t-gorge", day("shangrila"));
  mentions("a-jade", day("lijiang", 2));
  mentions("a-park", day("zhangjiajie", 2));
  mentions("a-terracotta", day("xian", 2));
  mentions("a-yungang", day("datong", 1));
  mentions("a-hanging", day("datong", 2));
  for (const id of ["t-wulong", "t-dazu"]) assert.ok(find(tasks, id).by < T.addDays(start, stay("chongqing").to), id);
  // Tickets that open seven days ahead.
  assert.equal(find(tasks, "a-jade").by, "2027-06-28");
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
});

test("the gorge stop is optional and says the high trail is closed", () => {
  const gorge = SPOKES.find((s) => s.id === "tlg");
  assert.ok(gorge.optional);
  assert.match(gorge.transitDetail + gorge.summerTip, /high trail[^.]*closed/i);
  assert.match(find(T.buildTasks(T.DEFAULT_START), "t-gorge").note, /high trail[^.]*closed/i);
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
