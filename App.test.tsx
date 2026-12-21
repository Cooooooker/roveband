// The listener's flows, headless: tuning, playing, favorites, history, search failures and settings.
import { expect, open, test } from "nsh/test";

type App = Awaited<ReturnType<typeof open>>;
/** The flows below read Simplified Chinese; the language tests at the end cover the others. */
const ZH = { locale: "zh-CN" };
/** Opens a section from the phone's tab bar or the desktop sidebar, whichever the run shows. */
const section = (app: App, name: string) => app.press(app.count(`role:tab[${name}]`) ? `role:tab[${name}]` : `role:button[${name}]`);
/** Tunes a neighboring channel from the station's card; on a phone the card opens to show them first. */
const tuneNeighbor = async (app: App, name: string) => {
  if (app.count("id:neighbors-toggle") && !app.count(`id:receiver >> role:button[调到 ${name}]`)) await app.press("id:neighbors-toggle");
  await app.press(`id:receiver >> role:button[调到 ${name}]`);
};

test("the tuner starts on FIP and the rail steps through the band in longitude order", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  expect(app.texts()).toContain("Paris");
  await app.press("role:button[下一个频道] >> nth=0");
  await app.waitFor("Berlin");
  await app.press("role:button[上一个频道] >> nth=0");
  await app.waitFor("Paris");
});

test("dragging the rail turns it like a dial, a station per slot", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  expect(app.texts()).toContain("Paris");
  await app.drag("id:rail", { x: -60, y: 0 });
  await app.waitFor("Berlin");
});

test("turning the globe only looks around; holding still on the city under the middle tunes it", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  expect(app.texts()).toContain("Paris");
  await app.drag("id:globe", { x: -90, y: 0 });
  await new Promise((r) => setTimeout(r, 900));
  expect(app.texts()).toContain("Paris");
  await app.drag("id:globe", { x: 0, y: 0 }, { hold: 1200 });
  await app.waitUntil(() => !app.texts().includes("Paris"));
});

test("tuning while paused only selects; playing opens the stream and keeps playing across tuning", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  await tuneNeighbor(app, "Deutschlandfunk");
  await app.waitFor("Berlin");
  expect(app.audio().filter((c) => c.command === "open").length).toBe(0);
  await app.press("id:play");
  await app.waitFor("id:live >> text:正在收听");
  const opened = app.audio().filter((c) => c.command === "open");
  expect(opened.length).toBe(1);
  expect(opened[0].src).toContain("sslstream.dlf.de");
  // On a phone the opened card covers the rail; a press must reach what is on top.
  if (app.count(`id:receiver >> role:button[调到 FIP]`) && app.count("id:neighbors-toggle")) await app.press("id:neighbors-toggle");
  await app.press("role:button[下一个频道] >> nth=0");
  await app.waitFor("id:live >> text:正在收听");
  expect(app.audio().filter((c) => c.command === "open").length).toBe(2);
  await app.press("id:play");
  await app.waitFor("id:live >> text:已暂停");
});

test("a station in a list opens its details; nothing plays until Play, which hands it to the mini player", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  await section(app, "世界");
  // The list renders what is near the screen; Radio Paradise follows the band's Chinese stations.
  if (!app.count("label:Radio Paradise：详情")) await app.scroll("id:world", 600);
  await app.press("label:Radio Paradise：详情");
  await app.waitFor("id:station-detail");
  expect(app.audio().filter((c) => c.command === "open").length).toBe(0);
  await app.press("id:detail-play");
  await app.waitUntil(() => app.audio().some((c) => c.command === "open" && String(c.src).includes("radioparadise")));
  await app.waitUntil(() => app.count("id:station-detail") === 0);
});

test("a station becomes a favorite and is kept on the device", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  await app.press("id:favorite");
  await app.waitFor("role:button[取消收藏 FIP]");
  await app.waitUntil(() => (app.storage()["roveband.favorites"] ?? "").includes("FIP"));
  await section(app, "收藏");
  await app.waitFor("id:favorites >> text:FIP");
  await app.press("role:button[取消收藏 FIP]");
  await app.waitFor("还没有收藏");
});

test("listening goes to history, newest first", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  await app.press("id:play");
  await app.waitFor("id:live >> text:正在收听");
  await tuneNeighbor(app, "Deutschlandfunk");
  await app.waitFor("id:live >> text:正在收听");
  await section(app, "历史");
  await app.waitFor("id:history >> text:Deutschlandfunk");
  const texts = app.texts();
  expect(texts.indexOf("Deutschlandfunk")).toBeLessThan(texts.indexOf("FIP"));
});

test("settings show the shell and code versions, and a development run does not check packages", async () => {
  const app = await open("./App.tsx", ZH);
  await section(app, "设置");
  await app.waitFor("id:settings");
  await app.waitFor("当前代码包");
  await app.press("id:check-updates");
  await app.waitFor("已是最新版本");
});

test("the sleep timer counts down beside the favorite and can be turned off", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:globe");
  await app.press("id:receiver >> role:button[打开播放器：FIP]");
  await app.waitFor("id:player");
  await app.press("id:sleep-timer");
  await app.press("text:30 分钟");
  await app.waitUntil(() => app.texts().some((text) => /^(30:00|29:[0-5]\d)$/.test(text)));
  // The phone's sheet closes a moment after the choice.
  await app.wait(400);
  await app.press("id:sleep-timer");
  await app.press("text:关闭");
  await app.waitUntil(() => app.count("id:sleep-timer-left") === 0);
});

test("appearance follows the choice and is kept", async () => {
  const app = await open("./App.tsx", ZH);
  await section(app, "设置");
  await app.press("role:button[浅色]");
  await app.waitUntil(() => app.storage()["roveband.appearance"] === "light");
});

test("shuffle on the tuner plays another station of the band", async () => {
  const app = await open("./App.tsx", ZH);
  await app.waitFor("id:random-play");
  await app.press("id:random-play");
  await app.waitFor("id:live >> text:正在收听");
  expect(app.texts()).not.toContain("Paris");
});

test("the app follows the system language, Traditional Chinese included when Android names it by region", async () => {
  const en = await open("./App.tsx");
  // The tuner's name leads Discover's eyebrow, before the coordinates.
  await en.waitUntil(() => en.texts().some((text) => text.startsWith("World tuner")));
  const ja = await open("./App.tsx", { locale: "ja-JP" });
  await ja.waitUntil(() => ja.texts().some((text) => text.startsWith("ワールドチューナー")));
  const hant = await open("./App.tsx", { locale: "zh-TW" });
  await hant.waitUntil(() => hant.texts().some((text) => text.startsWith("環球調諧")));
});

test("stations named in Chinese show their English name in English, and either name finds them", async () => {
  const app = await open("./App.tsx");
  await section(app, "World");
  await app.waitFor("CNR Voice of China");
  expect(app.texts()).not.toContain("CNR 中国之声");
  if (!app.count("id:search")) await app.press("role:button[Search stations]");
  await app.type("id:search", "中国之声");
  await app.waitFor("CNR Voice of China");
});

test("the directory's advocacy broadcasters are left out, and its regions of China take their names", async () => {
  const station = (name: string, country: string, countrycode: string, homepage = "") => ({
    stationuuid: name, name, url_resolved: `https://stream.example/${encodeURIComponent(name)}`, homepage, country,
    countrycode, state: "", tags: "", codec: "MP3", bitrate: 128, lastcheckok: 1, geo_lat: null, geo_long: null,
  });
  const app = await open("./App.tsx", {
    network: {
      "*all.api.radio-browser.info*": { body: [{ name: "de1.api.radio-browser.info" }] },
      "https://de1.api.radio-browser.info/json/stations/search*": {
        body: [
          station("VOA Macau", "Macao", "MO"),
          station("熱血時報", "Hong Kong", "HK"),
          station("Harbour Jazz", "Hong Kong", "HK"),
          station("Island Hits", "Taiwan, Republic Of China", "TW"),
        ],
      },
    },
  });
  await section(app, "World");
  if (!app.count("id:search")) await app.press("role:button[Search stations]");
  await app.type("id:search", "jazz");
  await app.waitFor("Harbour Jazz");
  expect(app.texts().join(" ")).toContain("Hong Kong, China");
  expect(app.texts()).not.toContain("VOA Macau");
  expect(app.texts()).not.toContain("熱血時報");
});

test("a language chosen in Settings applies at once and is kept", async () => {
  const app = await open("./App.tsx");
  await section(app, "Settings");
  await app.press("id:language");
  await app.press("text:日本語");
  await app.waitFor("言語");
  await app.waitUntil(() => app.storage()["roveband.language"] === "ja");
  const again = await open("./App.tsx", { storage: { "roveband.language": "zh-Hant" } });
  await again.waitUntil(() => again.texts().some((text) => text.startsWith("環球調諧")));
});
