// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const T = require("../timeline-tasks.js");
const find = (tasks, id) => tasks.find((t) => t.id === id);

const html = fs.readFileSync(path.join(__dirname, "../index.html"), "utf8");
const from = html.indexOf("const STOPS = [");
const STOPS = eval(html.slice(html.indexOf("[", from), html.indexOf("\n    ];", from) + 6));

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
  new Function("document", "state", `${source}\nupdateBudgetUI();`)(document, { budgetMode: mode });
  return els;
}

test("the map's solo budget matches the timeline's", () => {
  const page = fs.readFileSync(path.join(__dirname, "../timeline.html"), "utf8");
  const amount = (label) => page.match(new RegExp(`<td>${label}[^<]*</td><td class="num">(\\$[\\d,]+)</td>`))[1];
  const total = amount("Total"), cap = page.match(/against a (\$[\d,]+) cap/)[1];
  const rows = ["Flight", "China visa", "Lodging", "Food", "Trains and domestic flights", "Attractions"].map(amount);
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
    budgetStatusText: `$${num(cap) - num(total)} under ${cap}`
  };
  for (const [id, text] of Object.entries(expected)) {
    assert.equal(live[id].textContent, text);
    assert.equal(written(id), text);
  }
});

test("the map's partner budget uses the same cap", () => {
  const live = mapBudget("partner");
  assert.equal(live.budgetTotalValue.textContent, "$4,945 / $5,100");
  assert.equal(live.budgetStatusText.textContent, "$155 under $5,100");
});

test("the map doesn't send you to Tianmen's suspended cable car", () => {
  const stop = STOPS.find((s) => s.id === "zhangjiajie");
  assert.doesNotMatch(JSON.stringify(stop), /Line A|Skyway/);
  assert.match(stop.summerTip, /Route C/);
});
