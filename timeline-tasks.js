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
    { id: "lodging", name: "Lodging", goal: "59 paid nights for about $1,465 travelling solo, with free cancellation until the flight is booked. Compare each stay on Ctrip (携程旅行) and Trip.com." },
    { id: "attractions", name: "Timed tickets", goal: "No sold-out headline sights." },
    { id: "setup", name: "Insurance and setup", goal: "Ready to land and pay for things on day one." }
  ];

  // Nights and nightly rates match the map's solo mode. dorm marks the cities where that's a hostel bed, not a private room.
  const STAYS = [
    { id: "hk", name: "Hong Kong", from: 1, to: 5, rate: 44, by: "2027-03-21" },
    { id: "beijing", name: "Beijing", from: 39, to: 45, rate: 18, dorm: true, by: "2027-03-21" },
    { id: "shanghai", name: "Shanghai", from: 50, to: 60, rate: 22, dorm: true, by: "2027-03-21" },
    { id: "zhangjiajie", name: "Zhangjiajie", from: 26, to: 29, rate: 24, by: "2027-04-30", note: "Spend the first night in Zhangjiajie city, close to Tianmen Mountain, and the other 2 in Wulingyuan, so you can walk to the park's East Gate at 7:00 AM." },
    { id: "pingyao", name: "Pingyao", from: 33, to: 35, rate: 22, by: "2027-04-30", note: "A courtyard guesthouse inside the old walls." },
    { id: "hongcun", name: "Hongcun", from: 49, to: 50, rate: 45, by: "2027-04-30", note: "A guesthouse inside the village, so you see it after the day visitors leave. The rate is an assumption, so check it." },
    { id: "guilin", name: "Yangshuo", from: 5, to: 7, rate: 22, by: "2027-05-31" },
    { id: "guangzhou", name: "Guangzhou", from: 7, to: 10, rate: 25, by: "2027-05-31", note: "The rate is an assumption, so check it." },
    { id: "lijiang", name: "Lijiang", from: 10, to: 15, rate: 21, by: "2027-05-31" },
    { id: "shangrila", name: "Shangri-La", from: 15, to: 17, rate: 22, by: "2027-05-31" },
    { id: "chongqing", name: "Chongqing", from: 17, to: 26, rate: 24, by: "2027-05-31", note: "One long stay, so ask for a weekly rate." },
    { id: "xian", name: "Xi'an", from: 29, to: 33, rate: 25, by: "2027-05-31" },
    { id: "datong", name: "Datong", from: 35, to: 39, rate: 22, by: "2027-05-31" },
    { id: "hangzhou", name: "Hangzhou", from: 45, to: 49, rate: 32, by: "2027-05-31", note: "The rate is an assumption, so check it." }
  ];

  // Fares are in yuan, checked in December 2026. `stop` is the map stop a leg leads to, when that isn't the id.
  const YUAN_PER_USD = 6.7;
  const RAIL = [
    { id: "guilin", day: 5, from: "Hong Kong West Kowloon", to: "Yangshuo", hours: "3.5h", yuan: 375, note: "Change at Guangzhou South, and book both parts." },
    { id: "guangzhou", day: 7, from: "Yangshuo", to: "Guangzhou South", hours: "2 to 3h", yuan: 160 },
    { id: "shangrila", day: 15, from: "Lijiang", to: "Shangri-La", hours: "1.3h", yuan: 70 },
    { id: "zhangjiajie", day: 26, from: "Chongqing East", to: "Zhangjiajie West", hours: "2 to 3h", yuan: 200 },
    { id: "xian-link", stop: "xian", day: 29, from: "Zhangjiajie West", to: "Chongqing East", hours: "2 to 3h", yuan: 206, note: "Have a slow morning and leave your bags at the hotel. Take a train that leaves around 3:54 PM. Allow 2.5 hours in Chongqing to get from the East station to the West station by metro." },
    { id: "xian", day: 29, from: "Chongqing West", to: "Xi'an East", hours: "8h overnight", yuan: 274, note: "Sleeper Z140, a soft lower berth. It left at 10:09 PM and arrived at 6:15 AM in December 2026. Train numbers can change, so search by time. Book it first, since berths can sell out. Backup if berths sell out: the one direct daytime train from Zhangjiajie West, 9h49 and ¥683 ($102)." },
    { id: "pingyao", day: 33, from: "Xi'an", to: "Pingyao", hours: "3h", yuan: 150 },
    { id: "datong", day: 35, from: "Pingyao", to: "Datong", hours: "3h", yuan: 135 },
    { id: "beijing", day: 39, from: "Datong", to: "Beijing", hours: "2h", yuan: 150 },
    { id: "hangzhou", day: 45, from: "Beijing", to: "Hangzhou", hours: "4.3 to 6h", yuan: 580, note: "A daytime train. An overnight one (¥491) would also replace your last Beijing night and save about $31, but it may not run in summer 2027." },
    { id: "hongcun", day: 49, from: "Hangzhou West", to: "Yixian East", hours: "2.5h with the bus", yuan: 129, note: "The price includes bus 10 from Yixian East to Hongcun, which you pay for on the day." },
    { id: "shanghai", day: 50, from: "Huangshan North", to: "Shanghai", hours: "5h with the coach", yuan: 242, note: "The price includes the coach from Hongcun to Huangshan North." }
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

  // The trip day you arrive at a stay, so bookings move when the itinerary does.
  const arrive = (id) => STAYS.find((s) => s.id === id).from;

  // The Forbidden City closes on Mondays: use the first other day after arriving.
  function forbiddenCityVisit(start) {
    const first = addDays(start, arrive("beijing") + 1);
    return weekday(first) === 1 ? addDays(first, 1) : first;
  }

  // Suzhou Museum closes on Mondays too: the day trip, then two backup days.
  function suzhouDays(start) {
    return [5, 6, 7, 8].map((n) => addDays(start, arrive("shanghai") + n))
      .filter((day) => weekday(day) !== 1).slice(0, 3);
  }

  // The day each big activity is planned for. Tasks take their dates from here.
  function plannedDays(start) {
    const on = (id, n) => addDays(start, arrive(id) + n);
    return {
      jade: on("lijiang", 3), wulong: on("chongqing", 3), tianmen: on("zhangjiajie", 1), park: on("zhangjiajie", 2),
      terracotta: on("xian", 2), yungang: on("datong", 1), hanging: on("datong", 2),
      forbidden: forbiddenCityVisit(start), wall: on("beijing", 3), suzhou: suzhouDays(start)[0]
    };
  }

  // Days with nothing booked. Both pages read this list, so change rest days only here.
  const REST_DAYS = [
    { day: 2 }, { day: 9, note: "laundry" }, { day: 11 }, { day: 14, note: "laundry" }, { day: 18 }, { day: 22 }, { day: 25 },
    { day: 30, note: "sleep after the night train, then just an evening stroll" }, { day: 32 }, { day: 38 }, { day: 43 },
    { day: 48, note: "laundry" }, { day: 51 }, { day: 54 }, { day: 56 }, { day: 59, note: "pack, and have an early night" }
  ];

  function restDays(start) {
    const { suzhou } = plannedDays(start);
    return REST_DAYS.map(({ day, note }) => {
      // The day after Suzhou is for resting. If Suzhou slips onto it, rest the day before instead.
      if (day === 56) {
        const usual = addDays(start, 55), after = addDays(start, 56);
        if (suzhou === after) day = 55;
        else if (suzhouDays(start).includes(after)) note = `if Suzhou slips to ${fmt(after)}, rest on ${fmt(usual)} instead`;
      }
      const stay = STAYS.find((s) => s.from <= day && day < s.to).id;
      return { date: addDays(start, day), stay, note };
    });
  }

  function buildTasks(start) {
    const D = (n) => addDays(start, n);
    const lijiang = arrive("lijiang"), shangrila = arrive("shangrila"), chongqing = arrive("chongqing"),
      zhangjiajie = arrive("zhangjiajie"), xian = arrive("xian"), datong = arrive("datong"), beijing = arrive("beijing");
    const plan = plannedDays(start);
    const [suzhou, ...suzhouBackups] = suzhouDays(start);
    // In California, a sale that opens in China's morning is still the afternoon before.
    const saleNote = ({ opens, act, fromHome }) => fromHome
      ? `Opens during the day on ${fmtDay(opens)} in China, which starts the afternoon of ${fmtDay(act)} in California.`
      : "Opens that day, China time. The hour depends on the station.";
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
      { note: "At Shanghai Pudong, confirm your bag is tagged all the way to SFO. The first metro and maglev are too late for an 8:35 AM flight, so arrange a taxi, about ¥230 ($34)." });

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
    add("transport", "t-check", "2027-04-01", "2027-04-15", "Check which domestic flights run on your dates",
      `you know if there's a nonstop from Guangzhou to Lijiang on ${fmtDay(D(lijiang))}, and from Shangri-La to Chongqing on ${fmtDay(D(chongqing))}.`,
      { note: "Both were on sale for Jul 3 and Jul 10 when checked in December 2026. Summer schedules start Mar 28." });
    add("transport", "t-fly1", "2027-05-01", "2027-05-31", "Buy the flight from Guangzhou to Lijiang, or choose the train",
      `you have a ticket for ${fmtDay(D(lijiang))}, or you've decided to go by rail.`,
      { note: `The budget uses ¥1,100 ($164), which is an estimate. The cheapest nonstop on sale in December 2026 was $330. Buy at ¥1,100 or less. Above ¥1,300 ($194), go by rail instead: about ¥720 ($107) and 14 hours. In between, it's your call. The 11:05 AM flight gets you there in daylight. It was listed at $360, against $330 for the 5:40 PM one.` });
    const backup = railSale(start, lijiang);
    add("transport", "t-lijiang-rail", backup.act, backup.act, "Book the train from Guangzhou to Lijiang, if you didn't buy the flight",
      `you have seats for ${fmtDay(D(lijiang))}, or you already have the flight.`,
      { note: `${saleNote(backup)} About 14h and ¥720 ($107). If you change trains, book every part. It replaces the flight in the budget.` });
    const lastLook = railSale(start, chongqing);
    add("transport", "t-fly2", "2027-05-01", "2027-05-31", `Check the ${fmtDay(D(chongqing))} flight from Shangri-La to Chongqing`,
      `you have a ticket for ${fmtDay(D(chongqing))}, or you've decided to go by rail.`,
      { note: `Fly if it's ¥900 ($134) or less, all in. That's what the budget uses. Above that, take the train: ¥620 ($93) and about 12.5 hours, so the total falls by about $42. On Dec 26, 2026, a nonstop for Jul 10 was on sale at $223 (China Southern CZ2102, 6:15 to 8:00 PM). Chongqing Airlines OQ2148 (6:25 to 8:15 PM) showed no price. If it's still too dear, look once more on ${fmtDay(lastLook.act)}, when the train tickets open. Also check if the new Chongqing to Kunming line is open, since it would shorten the train day. It's due in the first half of 2027.` });
    add("transport", "t-chongqing-rail", lastLook.act, lastLook.act, "Book the train from Shangri-La to Chongqing, if you didn't buy the flight",
      `you have seats for ${fmtDay(D(chongqing))}, or you already have the flight.`,
      { note: `Check the flight one last time first, and take it at ¥900 ($134) or less. ${saleNote(lastLook)} About 12.5h and ¥620 ($93). Change in Kunming, and book both parts. Check which Kunming station each train uses, since you may have to cross the city. It replaces the flight in the budget.` });
    add("transport", "t-acct", "2027-05-01", "2027-05-31", "Set up a train booking account",
      "Trip.com has your passport and card saved.",
      { note: "Ctrip sells the same trains if you'd rather use one app. 12306, the official railway site, is optional. Its passport check can take days." });
    RAIL.forEach((leg) => {
      const sale = railSale(start, leg.day);
      const when = leg.id === "guilin" && sale.fromHome
        ? `Opens at 8:00 AM Hong Kong time on ${fmtDay(sale.opens)}, which is 5:00 PM on ${fmtDay(sale.act)} in California.`
        : saleNote(sale);
      add("transport", `r-${leg.id}`, sale.act, sale.act, `Book the train from ${leg.from} to ${leg.to}`,
        `you have a seat for ${fmtDay(D(leg.day))}.`,
        { note: `${when} ${leg.hours}, about $${Math.round(leg.yuan / YUAN_PER_USD)}.${leg.note ? " " + leg.note : ""}` });
    });
    add("transport", "t-wulong", addDays(plan.wulong, -14), addDays(plan.wulong, -3), "Book the Wulong Karst day trip from Chongqing",
      `you have train tickets both ways for ${fmtDay(plan.wulong)}, and a ticket for the Three Natural Bridges.`,
      { note: "Trains go from Chongqing East to Wulong South, about $11 each way. Leave between 7 and 8:30 AM. Allow about $50 for the day. Longshuixia Gorge is another ¥105 ($16), and isn't in the budget." });
    add("transport", "t-dazu", D(chongqing - 10), D(chongqing + 2), "Decide on the Dazu Rock Carvings day trip (optional)",
      "you have train tickets both ways to Dazu South, or you've decided to skip it.",
      { note: "Go only if you're rested. About $6 each way, usually from Chongqing West or North. Only a few trains a day stop there, so book early. Buy the entry ticket at the visitor centre with your passport, before 4:00 PM. Allow about $35 for the day." });
    add("transport", "t-wall", D(beijing), D(beijing + 2), "Book the Jinshanling Great Wall day trip", `you have a bus seat or a driver for ${fmtDay(plan.wall)}.`, { note: `About 2.5 hours each way from Beijing. If there's a storm, go on ${fmtDay(addDays(plan.wall, 2))} instead.` });
    add("transport", "t-suzhou", addDays(suzhou, -15), addDays(suzhou, -9), "Recheck the Suzhou trains, then book them",
      `you have tickets both ways for ${fmtDay(suzhou)}.`,
      { note: `About ¥39 ($6) each way. In December 2026 there was an 8:05 AM train out and a 9:59 PM train back, arriving at 10:31 PM. The last useful ones left at 10:44 and 10:53 PM. Backup days: ${suzhouBackups.map(fmtDay).join(" or ")}.` });

    // ---- Lodging
    add("lodging", "l-ctrip", "2027-03-01", "2027-03-14", "Set up Ctrip (携程旅行) to compare prices",
      "you can log in, and you've compared one hotel's final price with Trip.com.",
      { note: "Ctrip is the Chinese app from Trip.com's owner. It's often cheaper for small hotels, but it's in Chinese and mostly takes Alipay or WeChat Pay, so set up Alipay first. Otherwise, book on Trip.com with your US card. Skip rooms marked 内宾, which are only for guests with a mainland Chinese ID.",
        link: ["Ctrip", "https://www.ctrip.com/"] });
    STAYS.forEach((s) => {
      const nights = s.to - s.from;
      const notes = [s.note];
      if (s.id === "shanghai") notes.push("One long stay, so ask for a weekly rate. The flight home leaves at 8:35 AM, so you'd take an early taxi to Pudong.");
      if (s.id === "xian") notes.push(`You sleep on the train the first night, but book it anyway so the room is ready. Tell the hotel you'll arrive around 6:15 AM on ${fmtDay(D(s.from + 1))}, so they don't give it away.`);
      if (s.dorm) notes.push("Look for a guest security rating of 9 or higher, lockers, bed curtains, air conditioning and free cancellation, and check that it takes foreign guests. With a partner, book a private room instead.");
      if (s.by === "2027-03-21") notes.push("Within two weeks of booking the flight.");
      if (s.id !== "hk" && !s.dorm) notes.push("Confirm they accept foreign passports.");
      add("lodging", `l-${s.id}`, null, s.by, `Book ${s.name}, ${nights} ${nights === 1 ? "night" : "nights"}`,
        `you have a refundable ${s.dorm ? "dorm bed" : "room"} for ${fmt(D(s.from))} to ${fmt(D(s.to))} at about $${s.rate} a night.`,
        { note: notes.filter(Boolean).join(" ") });
    });

    // ---- Timed tickets
    const fc = plan.forbidden;
    add("attractions", "a-rules", "2027-05-01", "2027-05-31", "Recheck the attraction booking rules",
      "you've confirmed each opening date against the official site.",
      { note: "These rules were looked up in December 2026, and several changed during that year." });
    add("attractions", "a-jade", addDays(plan.jade, -7), addDays(plan.jade, -7), "Jade Dragon Snow Mountain large cable car",
      `you have a cable car ticket for ${fmtDay(plan.jade)}.`,
      { note: `Opens 7 days ahead at 8:00 PM China time, and can sell out within minutes in summer. It's sold in a WeChat mini program (丽江旅游集团), so set up WeChat Pay first. Trip.com sells it in packages. The top station is at 4,506 m, so you sleep three nights at 2,400 m first. Keep ${fmt(D(lijiang))} to ${fmt(addDays(plan.jade, -1))} easy, with no alcohol.` });
    add("attractions", "a-tianmen", D(zhangjiajie - 9), D(zhangjiajie - 6), "Tianmen Mountain",
      `you have a morning Route C ticket for ${fmtDay(plan.tianmen)}.`,
      { note: `A must-do, so it gets the first full day. If bad weather stops the cable cars, swap it with the forest park on ${fmtDay(plan.park)}. Route C tickets can be refunded until 2:00 PM on the day. Don't move it to ${fmtDay(D(xian))}, when you have a train to catch. Line A, the long cable car, has been suspended since Oct 13, 2026, with no reopening date. Only Route C is on sale. Book at least 7 days ahead in summer.`,
        link: ["Current notices", "https://www.tianmenmount.com/?lang=en"] });
    add("attractions", "a-park", D(zhangjiajie - 4), D(zhangjiajie - 1), "Zhangjiajie National Forest Park",
      `you have a park pass and an entry time for ${fmtDay(plan.park)}.`, { note: "The Avatar mountains. The pass lasts 4 days, but each entry needs its own time slot." });
    add("attractions", "a-terracotta", D(xian - 12), D(xian - 5), "Terracotta Warriors",
      `you have a ticket for ${fmtDay(plan.terracotta)}.`, { note: "Give it the full day. Booking ahead is required, but the museum doesn't say how early it opens. Start checking two weeks before.",
        link: ["Official site", "https://www.bmy.com.cn/"] });
    add("attractions", "a-yungang", D(datong - 14), D(datong - 6), "Yungang Grottoes",
      `you have a ticket for ${fmtDay(plan.yungang)}.`, { note: "Opens 15 days ahead. There's no ticket window at the site." });
    add("attractions", "a-hanging", D(datong - 5), D(datong - 5), "Hanging Temple climbing ticket",
      `you have a climbing ticket for ${fmtDay(plan.hanging)}.`,
      { note: "Only 100 a day go to foreign visitors, on Trip.com, up to 7 days ahead. The ticket window won't sell you one. More are released the evening before." });
    add("attractions", "a-forbidden", addDays(fc, -7), addDays(fc, -7), "Forbidden City",
      `you have a ticket for ${fmtDay(fc)}.`,
      { note: "Opens at 8:00 PM Beijing time and can sell out in minutes. Closed on Mondays.", link: ["Official English site", "https://intl.dpm.org.cn/"] });
    add("attractions", "a-garden", addDays(suzhou, -7), addDays(suzhou, -1), "Humble Administrator's Garden, Suzhou",
      `you have an entry time around 9:15 AM on ${fmtDay(suzhou)}.`, { note: "¥80 ($12). Booking opens 7 days ahead and closes the day before." });
    add("attractions", "a-szmuseum", addDays(suzhou, -7), addDays(suzhou, -7), "Suzhou Museum",
      `you have a free entry time for ${fmtDay(suzhou)}, after the garden.`, { note: "Opens 7 days ahead, and is closed on Mondays. The English page is for foreign passports.",
        link: ["Official booking page", "https://www.szmuseum.com/En/Account/VenuesReservation"] });

    // ---- Insurance and setup
    add("setup", "s-card", "2027-02-01", "2027-02-26", "Check what your credit card covers",
      "you know whether it covers trip delays and missed connections.", { note: "Do this before you pay for the flight with it." });
    add("setup", "s-ins", "2027-03-07", "2027-03-21", "Buy travel insurance",
      "you have medical and delay cover that includes altitudes up to 4,700 m.",
      { note: "Within 14 days of booking the flight. This isn't in the budget yet. If you plan to do a via ferrata, climbing or a zip line, check that those are covered." });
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

    add("setup", "s-sleep", D(-3), D(-1), "Shift your bedtime before the flight",
      "you've gone to bed about an hour later each night for 2 or 3 nights.",
      { note: "Flying west, a later body clock helps you adjust faster.",
        link: ["CDC advice on jet lag", "https://www.cdc.gov/yellow-book/hcp/travel-air-sea/jet-lag-disorder.html"] });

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
    { name: "Flight or train choices", ids: ["t-fly1", "t-fly2"] },
    { name: "First train", ids: ["r-guilin"] }
  ];

  const byDate = (a, b) => a.by.localeCompare(b.by) || (a.from || a.by).localeCompare(b.from || b.by);

  const api = { DEFAULT_START, MIN_START, MAX_START, TRIP_DAYS, YUAN_PER_USD, STREAMS, STAYS, RAIL, PATH,
    addDays, weekday, fmt, fmtDay, isValidStart, flightSearchUrl, railSale, forbiddenCityVisit, suzhouDays, plannedDays, restDays, buildTasks, byDate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Timeline = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
