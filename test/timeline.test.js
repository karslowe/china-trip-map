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

test("stays match the map's days, order and nightly rates", () => {
  const stays = [...T.STAYS].sort((a, b) => a.from - b.from);
  assert.equal(stays.length, STOPS.length);
  STOPS.forEach((stop, i) => {
    assert.equal(stays[i].id, stop.id);
    assert.equal(stays[i].from, +stop.daysLabel.match(/\d+/)[0]);
    assert.equal(stays[i].to, i < STOPS.length - 1 ? stays[i + 1].from : T.TRIP_DAYS);
    assert.equal(stays[i].rate, stop.lodgingSolo);
  });
  const total = (f) => stays.reduce((sum, s) => sum + f(s), 0);
  assert.equal(total((s) => s.to - s.from), 59);
  assert.ok(total((s) => (s.to - s.from) * s.rate) <= 1540);
});

test("rail legs match the map's rail stops", () => {
  const expected = STOPS.filter((s) => s.transitMode === "rail").map((s) => [s.id, +s.daysLabel.match(/\d+/)[0]]);
  assert.deepEqual(T.RAIL.map((r) => [r.id, r.day]), expected);
});

test("rail sales open 14 days before travel, a day earlier in California", () => {
  assert.deepEqual(T.railSale("2027-06-23", 5), { opens: "2027-06-14", fromHome: true, act: "2027-06-13" });
  assert.deepEqual(T.railSale("2027-06-23", 27), { opens: "2027-07-06", fromHome: false, act: "2027-07-06" });
});

test("Forbidden City visit is never a Monday, and is booked 7 days ahead", () => {
  assert.equal(T.forbiddenCityVisit("2027-06-23"), "2027-08-10");
  assert.equal(find(T.buildTasks("2027-06-23"), "a-forbidden").by, "2027-08-03");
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

test("rail fares match the map", () => {
  for (const leg of T.RAIL) {
    const stop = STOPS.find((s) => s.id === leg.id);
    assert.ok(stop.transitSummary.includes(`(~${leg.cost})`), `${leg.id}: ${stop.transitSummary}`);
  }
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
  const page = fs.readFileSync(path.join(__dirname, "../timeline.html"), "utf8");
  const amount = (label) => page.match(new RegExp(`<td>${label}[^<]*</td><td class="num">(\\$[\\d,]+)</td>`))[1];
  const total = amount("Total"), cap = page.match(/against a (\$[\d,]+) cap/)[1];
  const rows = ["Flight", "China visa", "Lodging", "Food", "Trains and domestic flights", "Attractions", "Chongqing day trips"].map(amount);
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
  assert.equal(live.budgetTotalValue.textContent, "$4,993 / $5,100");
  assert.equal(live.budgetStatusText.textContent, "$107 under $5,100");
});

test("the map doesn't send you to Tianmen's suspended cable car", () => {
  const stop = STOPS.find((s) => s.id === "zhangjiajie");
  assert.doesNotMatch(JSON.stringify(stop), /Line A|Skyway/);
  assert.match(stop.summerTip, /Route C/);
});

test("the map's days run from 1 to 60 with no gaps or overlaps", () => {
  const range = (label) => label.match(/(\d+)–(\d+)/).slice(1).map(Number);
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
  assert.match(STOPS.find((s) => s.id === "chongqing").daysLabel, /7d/);
});

test("every day trip hangs off its hub, and the counters match", () => {
  const linked = STOPS.flatMap((s) => (s.spokeIds || []).map((id) => [id, s.id]));
  assert.deepEqual(linked.sort(), SPOKES.map((s) => [s.id, s.parentId]).sort());
  assert.ok(html.includes(`${STOPS.length} Hubs + ${SPOKES.length} Spokes`));
  assert.ok(html.includes(`Toggle ${SPOKES.length} Day-Trip Spokes`));
});

test("domestic flights and nearby bookings follow the stays", () => {
  const start = "2027-06-23", tasks = T.buildTasks(start);
  const day = (id, plus = 0) => T.fmtDay(T.addDays(start, T.STAYS.find((s) => s.id === id).from + plus));
  const mentions = (task, date) => assert.ok(find(tasks, task).done.includes(date), `${task}: ${find(tasks, task).done}`);
  mentions("t-check", day("chengdu"));
  mentions("t-check", day("xian"));
  mentions("t-fly1", day("chengdu"));
  mentions("t-fly2", day("xian"));
  mentions("t-shuttle", day("tlg"));
  mentions("t-bus", day("shangrila"));
  mentions("a-panda", day("chengdu", 1));
  for (const id of ["t-wulong", "t-dazu"]) assert.ok(find(tasks, id).by < T.addDays(start, T.STAYS.find((s) => s.id === "chongqing").to), id);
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
});
