// Booking timeline data and date maths. No DOM code here, so it can be tested in Node.
// Everything on the trip is counted from one date: the day you leave San Francisco.
// Day N of the trip = departure date + N days (you land in Hong Kong on Day 1).
(function (root) {
  const DEFAULT_START = "2027-06-23";
  const MIN_START = "2027-06-12";
  const MAX_START = "2027-07-15";
  const TRIP_DAYS = 60;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // Dates are ISO strings ("2027-06-23"), which also sort correctly as text.
  const addDays = (iso, n) => {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const weekday = (iso) => new Date(iso + "T00:00:00Z").getUTCDay();
  const fmt = (iso) => `${MONTHS[+iso.slice(5, 7) - 1]} ${+iso.slice(8)}`;
  const fmtDay = (iso) => `${WEEKDAYS[weekday(iso)]} ${fmt(iso)}`;
  const isValidStart = (iso) =>
    /^\d{4}-\d{2}-\d{2}$/.test(iso || "") && iso >= MIN_START && iso <= MAX_START;

  const STREAMS = [
    { id: "flight", name: "International flight", goal: "One Cathay Pacific multi-city ticket at the best fare available by early March." },
    { id: "documents", name: "Documents", goal: "Passport and visa in hand before you pay for a nonrefundable flight." },
    { id: "transport", name: "Trains and domestic flights", goal: "Every leg booked the day it opens, or soon after." },
    { id: "lodging", name: "Lodging", goal: "59 nights at or under $1,540, with free cancellation until the flight is booked. Compare each stay on Ctrip (携程旅行) and Trip.com." },
    { id: "attractions", name: "Timed tickets", goal: "No sold-out headline sights." },
    { id: "setup", name: "Insurance and setup", goal: "Ready to land and pay for things on day one." }
  ];

  // Nights and nightly rates match the map's solo mode.
  const STAYS = [
    { id: "hk", name: "Hong Kong", from: 1, to: 5, rate: 44, by: "2027-03-21" },
    { id: "beijing", name: "Beijing", from: 47, to: 54, rate: 30, by: "2027-03-21" },
    { id: "shanghai", name: "Shanghai", from: 54, to: 60, rate: 32, by: "2027-03-21" },
    { id: "tlg", name: "Tiger Leaping Gorge", from: 15, to: 17, rate: 18, by: "2027-04-30", note: "Tea Horse or Halfway Guesthouse for the trail night." },
    { id: "zhangjiajie", name: "Zhangjiajie", from: 32, to: 37, rate: 24, by: "2027-04-30", note: "Spend 3 of the nights in Wulingyuan, so you can walk to the East Gate at 7:00 AM." },
    { id: "pingyao", name: "Pingyao", from: 42, to: 44, rate: 22, by: "2027-04-30", note: "A courtyard guesthouse inside the old walls." },
    { id: "guilin", name: "Guilin and Yangshuo", from: 5, to: 9, rate: 22, by: "2027-05-31" },
    { id: "dali", name: "Dali", from: 9, to: 12, rate: 20, by: "2027-05-31" },
    { id: "lijiang", name: "Lijiang", from: 12, to: 15, rate: 21, by: "2027-05-31", note: "Ask if they can hold your main bag during the gorge trek." },
    { id: "shangrila", name: "Shangri-La", from: 17, to: 20, rate: 22, by: "2027-05-31" },
    { id: "chengdu", name: "Chengdu", from: 20, to: 25, rate: 24, by: "2027-05-31" },
    { id: "chongqing", name: "Chongqing", from: 25, to: 32, rate: 24, by: "2027-05-31" },
    { id: "xian", name: "Xi'an", from: 37, to: 42, rate: 25, by: "2027-05-31" },
    { id: "datong", name: "Datong", from: 44, to: 47, rate: 22, by: "2027-05-31" }
  ];

  const RAIL = [
    { id: "guilin", day: 5, from: "Hong Kong West Kowloon", to: "Guilin West", hours: "3h", cost: "$61 to $67", note: "Three direct trains a day, at about 10:00, 11:15 and 11:50 AM." },
    { id: "dali", day: 9, from: "Guilin", to: "Dali", hours: "7h", cost: "$58", note: "Goes via Kunming. If you change trains there, book both parts." },
    { id: "lijiang", day: 12, from: "Dali", to: "Lijiang", hours: "2h", cost: "$12" },
    { id: "chongqing", day: 25, from: "Chengdu", to: "Chongqing", hours: "1.2h", cost: "$22" },
    { id: "zhangjiajie", day: 32, from: "Chongqing", to: "Zhangjiajie West", hours: "2.5h", cost: "$35" },
    { id: "pingyao", day: 42, from: "Xi'an", to: "Pingyao", hours: "3h", cost: "$24" },
    { id: "datong", day: 44, from: "Pingyao", to: "Datong", hours: "2.5h", cost: "$22" },
    { id: "beijing", day: 47, from: "Datong", to: "Beijing", hours: "2h", cost: "$24" },
    { id: "shanghai", day: 54, from: "Beijing", to: "Shanghai", hours: "4.5h", cost: "$85" }
  ];

  const FARE_CHECKS = ["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"];

  // Google Flights multi-city search: SFO to HKG on the start date, PVG to SFO on Day 60.
  function flightSearchUrl(start) {
    const leg = (date, from, to) => `\x1a\x1a\x12\n${date}j\x05\x12\x03${from}r\x05\x12\x03${to}`;
    const raw = leg(start, "SFO", "HKG") + leg(addDays(start, TRIP_DAYS), "PVG", "SFO") + "@\x01H\x01\x98\x01\x03";
    const tfs = btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `https://www.google.com/travel/flights/search?hl=en&curr=USD&tfs=${tfs}`;
  }

  // Rail tickets go on sale 15 days ahead counting the travel day, so 14 days before.
  // Morning in China is still the previous afternoon in California, so before you
  // leave, the date to act on is one day earlier.
  function railSale(start, day) {
    const opens = addDays(start, day - 14);
    const fromHome = opens <= start;
    return { opens, fromHome, act: fromHome ? addDays(opens, -1) : opens };
  }

  // The Forbidden City closes on Mondays: use the first other day after arriving.
  function forbiddenCityVisit(start) {
    const first = addDays(start, 48);
    return weekday(first) === 1 ? addDays(first, 1) : first;
  }

  function buildTasks(start) {
    const D = (n) => addDays(start, n);
    // The trip day you arrive at a stay, so bookings move when the itinerary does.
    const arrive = (id) => STAYS.find((s) => s.id === id).from;
    const gorge = arrive("tlg"), shangrila = arrive("shangrila"), chengdu = arrive("chengdu"), chongqing = arrive("chongqing");
    const tasks = [];
    const add = (stream, id, from, by, title, done, extra) =>
      tasks.push({ stream, id, from, by, title, done, ...extra });

    // ---- International flight
    add("flight", "f-dates", "2026-12-26", "2026-12-31", "Settle your trip dates",
      "you've picked a departure date and set it on the ticket above.",
      { note: "It can still move for a better fare until you book. Everything on this page moves with it." });
    add("flight", "f-track", "2026-12-26", "2026-12-31", "Turn on fare tracking",
      "Google Flights is tracking this search, or you have a weekly reminder set.",
      { link: ["Open the search", flightSearchUrl(start)] });
    FARE_CHECKS.forEach((date, i) =>
      add("flight", `f-check-${i + 1}`, date, date, `Fare check ${i + 1} of ${FARE_CHECKS.length}`,
        "you've logged the Cathay total with the exact flights home, and compared the two one-ways.",
        { fare: true, link: ["Open the search", flightSearchUrl(start)] }));
    add("flight", "f-book", "2027-03-01", "2027-03-07", "Book the international flight",
      "one ticket covers San Francisco to Hong Kong and Shanghai to San Francisco.",
      { note: "Book the best fare available, even if it hasn't dropped. Before paying, check the full total and the bag allowance. Hard deadline: Mar 31." });
    add("flight", "f-confirm", "2027-03-07", "2027-03-08", "Check the booking",
      "the name matches your passport, the confirmation is saved somewhere private, and seats are chosen.",
      { note: "Do this within 24 hours of booking, whenever that is." });
    ["2027-04-01", "2027-05-01", "2027-06-01"].forEach((date, i) =>
      add("flight", `f-sched-${i + 1}`, date, date, "Check for flight schedule changes",
        "the flights are unchanged and the Hong Kong connection home is still about 2 hours."));
    add("flight", "f-in-out", D(-1), D(-1), "Check in for the flight to Hong Kong", "you have your boarding pass.");
    add("flight", "f-in-home", D(59), D(59), "Check in for the flight home",
      "you have both boarding passes.",
      { note: "At Shanghai Pudong, confirm your bag is tagged all the way to SFO." });

    // ---- Documents
    add("documents", "d-pass", "2026-12-26", "2027-01-04", "Check your passport",
      "it's valid for at least six months after you fly home and has two blank visa pages.",
      { note: "If not, renew it before anything else." });
    add("documents", "d-docs", "2027-01-04", "2027-01-15", "Gather your visa documents",
      "you have clear photos of every document to upload, including proof of your Northern California address.",
      { note: "Apply through the San Francisco consulate, which covers Northern California. For proof of address it accepts a driver's license, state ID, utility bill or bank statement. The $140 fee is confirmed through Dec 31, 2027.",
        link: ["Official requirements", "https://sanfrancisco.china-consulate.gov.cn/eng/lsfw/lszj/zgqz/202509/t20250926_11717536.htm"] });
    add("documents", "d-apply", "2027-01-18", "2027-01-29", "Submit the visa application online",
      "it's submitted and you can see its status.",
      { note: "Ask for a stay of at least 60 days. Log in every few days, since they may ask for more documents.",
        link: ["Application site", "https://consular.mfa.gov.cn/VISA/"] });
    add("documents", "d-drop", "2027-02-01", "2027-02-12", "Hand in your passport at the San Francisco consulate",
      "you have a pickup slip.",
      { note: "Go once the status reads \"Passport to be submitted\", within 30 days. It's in person, with no appointment. Lunar New Year is Feb 6, so check for closures." });
    add("documents", "d-visa", "2027-02-12", "2027-02-26", "Collect the visa and check it",
      "\"duration of each stay\" is 60 days or more, and your name and passport number are right.",
      { note: "You'll be in mainland China for 56 days in one stay. A 30-day stay won't work." });
    add("documents", "d-card", D(-2), D(4), "Fill in the China arrival card",
      "you've submitted it for your entry on " + fmtDay(D(5)) + ".",
      { note: "It's free. Any site that charges is fake.", link: ["Official form", "https://s.nia.gov.cn/ArrivalCardFillingPC/"] });

    // ---- Trains and domestic flights
    add("transport", "t-check", "2027-04-01", "2027-04-15", "Confirm both domestic flights run on your dates",
      `you've found a nonstop from Shangri-La to Chengdu on ${fmtDay(D(chengdu))} and from Zhangjiajie to Xi'an on ${fmtDay(D(37))}.`,
      { note: "Both routes had nonstops in December 2026, but some airlines don't fly every day. Summer schedules start Mar 28." });
    add("transport", "t-fly1", "2027-04-15", "2027-05-31", "Book the flight from Shangri-La to Chengdu",
      `you have a ticket for ${fmtDay(D(chengdu))}.`, { note: "About $95. Flying from Lijiang is the backup." });
    add("transport", "t-fly2", "2027-04-15", "2027-05-31", "Book the flight from Zhangjiajie to Xi'an",
      `you have a ticket for ${fmtDay(D(37))}.`, { note: "About $95. Several departures on this route are late at night, so check the time." });
    add("transport", "t-acct", "2027-05-01", "2027-05-31", "Set up a train booking account",
      "Trip.com has your passport and card saved.",
      { note: "Ctrip sells the same trains if you'd rather use one app. 12306, the official railway site, is optional. Its passport check can take days." });
    RAIL.forEach((leg) => {
      const sale = railSale(start, leg.day);
      const when = leg.id === "guilin" && sale.fromHome
        ? `Opens at 8:00 AM Hong Kong time on ${fmtDay(sale.opens)}, which is 5:00 PM on ${fmtDay(sale.act)} in California.`
        : sale.fromHome
          ? `Opens during the day on ${fmtDay(sale.opens)} in China, which starts the afternoon of ${fmtDay(sale.act)} in California.`
          : "Opens that day, China time. The hour depends on the station.";
      add("transport", `r-${leg.id}`, sale.act, sale.act, `Book the train from ${leg.from} to ${leg.to}`,
        `you have a seat for ${fmtDay(D(leg.day))}.`,
        { note: `${when} ${leg.hours}, about ${leg.cost}.${leg.note ? " " + leg.note : ""}` });
    });
    add("transport", "t-shuttle", D(arrive("lijiang")), D(gorge - 1), "Book the shuttle to the Tiger Leaping Gorge trailhead",
      `you have a seat to Qiaotou for the morning of ${fmtDay(D(gorge))}.`, { note: "Book it in Lijiang." });
    add("transport", "t-bus", D(gorge), D(shangrila - 1), "Book the bus to Shangri-La",
      `you have a seat for ${fmtDay(D(shangrila))}.`, { note: "Book it at Tina's Guesthouse. About $10." });
    add("transport", "t-leshan", D(chengdu), D(chengdu + 2), "Book the Leshan day trip from Chengdu", "you have train tickets both ways.", { note: "About $8 each way." });
    add("transport", "t-wulong", D(chongqing - 12), D(chongqing), "Book the Wulong Karst day trip from Chongqing",
      "you have train tickets both ways and a ticket for the Three Natural Bridges and Longshuixia Gorge.",
      { note: "Trains go from Chongqing East to Wulong South, about $11 each way. Leave between 7 and 8:30 AM. Allow about $65 for the day." });
    add("transport", "t-dazu", D(chongqing - 10), D(chongqing + 2), "Book the Dazu Rock Carvings day trip from Chongqing",
      "you have train tickets both ways to Dazu South.",
      { note: "About $6 each way, usually from Chongqing West or North. Only a few trains a day stop there, so book early. Buy the entry ticket at the visitor centre with your passport, before 4:00 PM. Allow about $35 for the day." });
    add("transport", "t-wall", D(47), D(49), "Book the Jinshanling Great Wall day trip", "you have a bus seat or a driver.", { note: "About 2.5 hours each way from Beijing." });
    add("transport", "t-suzhou", D(54), D(55), "Book the trains for Suzhou and Hangzhou", "you have train tickets both ways for each day.", { note: "About $6 each way to Suzhou and $11 to Hangzhou." });

    // ---- Lodging
    add("lodging", "l-ctrip", "2027-03-01", "2027-03-14", "Set up Ctrip (携程旅行) to compare prices",
      "you can log in, and you've compared one hotel's final price with Trip.com.",
      { note: "Ctrip is the Chinese app from Trip.com's owner. It's often cheaper for small hotels, but it's in Chinese and mostly takes Alipay or WeChat Pay, so set up Alipay first. Otherwise, book on Trip.com with your US card. Skip rooms marked 内宾, which are only for guests with a mainland Chinese ID.",
        link: ["Ctrip", "https://www.ctrip.com/"] });
    STAYS.forEach((s) => {
      const nights = s.to - s.from;
      const notes = [s.note];
      if (s.id === "shanghai") notes.push(`For the last night, ${fmtDay(D(59))}, consider a hotel near Pudong airport. The flight home leaves at 8:35 AM.`);
      if (s.by === "2027-03-21") notes.push("Within two weeks of booking the flight.");
      if (s.id !== "hk") notes.push("Confirm they accept foreign passports.");
      add("lodging", `l-${s.id}`, null, s.by, `Book ${s.name}, ${nights} nights`,
        `you have a refundable room for ${fmt(D(s.from))} to ${fmt(D(s.to))} at about $${s.rate} a night.`,
        { note: notes.filter(Boolean).join(" ") });
    });

    // ---- Timed tickets
    const fc = forbiddenCityVisit(start);
    add("attractions", "a-rules", "2027-05-01", "2027-05-31", "Recheck the attraction booking rules",
      "you've confirmed each opening date against the official site.",
      { note: "These rules were looked up in December 2026, and several changed during that year." });
    add("attractions", "a-panda", D(chengdu - 13), D(chengdu - 6), "Chengdu Panda Base",
      `you have a morning ticket for ${fmtDay(D(chengdu + 1))}.`, { note: "Opens 14 days ahead, on Trip.com. Go at 7:30 AM, before the pandas move indoors." });
    add("attractions", "a-tianmen", D(24), D(26), "Tianmen Mountain",
      `you have a timed ticket for a day between ${fmt(D(33))} and ${fmt(D(36))}.`,
      { note: "Line A, the long cable car, has been suspended since Oct 13, 2026, with no reopening date. Only Route C is on sale. Book at least 7 days ahead in summer.",
        link: ["Current notices", "https://www.tianmenmount.com/?lang=en"] });
    add("attractions", "a-park", D(28), D(31), "Zhangjiajie National Forest Park",
      `you have a park pass and an entry time for ${fmtDay(D(33))}.`, { note: "The Avatar mountains. The pass lasts 4 days, but each entry needs its own time slot." });
    add("attractions", "a-terracotta", D(24), D(31), "Terracotta Warriors",
      `you have a ticket for ${fmtDay(D(38))}.`, { note: "Booking ahead is required, but the museum doesn't say how early it opens. Start checking two weeks before.",
        link: ["Official site", "https://www.bmy.com.cn/"] });
    add("attractions", "a-yungang", D(30), D(37), "Yungang Grottoes",
      `you have a ticket for ${fmtDay(D(45))}.`, { note: "Opens 15 days ahead. There's no ticket window at the site." });
    add("attractions", "a-hanging", D(39), D(39), "Hanging Temple climbing ticket",
      `you have a climbing ticket for ${fmtDay(D(46))}.`,
      { note: "Only 100 a day go to foreign visitors, on Trip.com, up to 7 days ahead. The ticket window won't sell you one. More are released the evening before." });
    add("attractions", "a-forbidden", addDays(fc, -7), addDays(fc, -7), "Forbidden City",
      `you have a ticket for ${fmtDay(fc)}.`,
      { note: "Opens at 8:00 PM Beijing time and can sell out in minutes. Closed on Mondays.", link: ["Official English site", "https://intl.dpm.org.cn/"] });
    add("attractions", "a-garden", D(50), D(55), "Humble Administrator's Garden, Suzhou",
      `you have the first morning slot for ${fmtDay(D(57))}.`, { note: "Booking opens 7 days ahead and closes the day before." });

    // ---- Insurance and setup
    add("setup", "s-card", "2027-02-01", "2027-02-26", "Check what your credit card covers",
      "you know whether it covers trip delays and missed connections.", { note: "Do this before you pay for the flight with it." });
    add("setup", "s-ins", "2027-03-07", "2027-03-21", "Buy travel insurance",
      "you have medical and delay cover that includes hiking at 3,200 m.",
      { note: "Within 14 days of booking the flight. This isn't in the budget yet." });
    add("setup", "s-pay", "2027-03-01", "2027-03-07", "Set up Alipay", "your US card is linked and your passport is verified.",
      { note: "Do this first, so you can pay on Ctrip. Set up WeChat Pay later as a backup." });
    add("setup", "s-wechat", "2027-05-01", "2027-06-01", "Set up WeChat Pay", "your US card is linked and your passport is verified.",
      { note: "Your US phone number works if it gets texts. A new account may need another WeChat user to scan a code, or a bank card check. Payments up to 200 yuan (about $30) have no fee. Above that, it's 3% of the whole amount.",
        link: ["Official setup steps", "https://cs.help.wechat.com/hc/en-us/articles/11975770896271-How-to-Set-Up-International-Cards-for-Weixin-Pay"] });
    add("setup", "s-esim", "2027-05-01", "2027-06-01", "Choose an eSIM",
      "you have a plan for Hong Kong and mainland China for 60 days, and the provider says Google and WhatsApp work on it without a VPN.",
      { note: "Mainland China blocks both on hotel Wi-Fi and local SIMs. Many travel eSIMs send data through another country, so they usually work. Check that your phone is unlocked." });
    add("setup", "s-vpn", "2027-05-01", "2027-06-01", "Look into VPN rules",
      "you've read the current US travel advisory and decided how you'll get online without relying on a VPN.",
      { note: "The State Department says using a VPN in China is illegal in most cases, and could mean a fine, detention or losing your device. They can also be unreliable there. An eSIM or roaming on your US plan is the main option.",
        link: ["US travel advisory", "https://travel.state.gov/en/international-travel/travel-advisories/china.html"] });
    add("setup", "s-bank", "2027-05-01", "2027-06-01", "Tell your bank you're traveling", "your cards are cleared for Hong Kong and China.");

    return tasks;
  }

  // Each step has to finish before the next one is safe to start.
  const PATH = [
    { name: "Dates settled", ids: ["f-dates"] },
    { name: "Passport checked", ids: ["d-pass"] },
    { name: "Visa submitted", ids: ["d-apply"] },
    { name: "Visa in hand", ids: ["d-visa"] },
    { name: "Flight booked", ids: ["f-book"] },
    { name: "Insurance and first hotels", ids: ["s-ins", "l-hk", "l-beijing", "l-shanghai"] },
    { name: "Domestic flights", ids: ["t-fly1", "t-fly2"] },
    { name: "First train", ids: ["r-guilin"] }
  ];

  const byDate = (a, b) => a.by.localeCompare(b.by) || (a.from || a.by).localeCompare(b.from || b.by);

  const api = { DEFAULT_START, MIN_START, MAX_START, TRIP_DAYS, STREAMS, STAYS, RAIL, PATH,
    addDays, weekday, fmt, fmtDay, isValidStart, flightSearchUrl, railSale, forbiddenCityVisit, buildTasks, byDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Timeline = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
