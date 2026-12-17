const { test } = require("node:test");
const assert = require("node:assert/strict");
const { loadFixture, mockUpstream } = require("./helpers.js");
const waterUtil = require("../public/javascript/backend/water_util.js");

test("sorts the Fliessgewässer timeseries: Abfluss before Pegel", async (t) => {
  const fixture = loadFixture("station-fluss");
  assert.equal(fixture.timeseriesList[0].stationparameter_name, "Pegel");
  mockUpstream(t, fixture);
  const station = await waterUtil.getWaterStationInfo(false, "21872");
  assert.deepEqual(station.measure_params, ["Abfluss", "Pegel"]);
});

test("ignores the 'Allgemein' entry and extracts the station number", async (t) => {
  mockUpstream(t, loadFixture("station-fluss"));
  const { info } = await waterUtil.getWaterStationInfo(false, "21872");
  assert.equal(info.object_type, "Fliessgewässer - Hydrometrie");
  assert.equal(info.stationNumber, "2152");
});

test("opens the station info only for the Quellen station group", async (t) => {
  mockUpstream(t, loadFixture("station-fluss"));
  const quelle = await waterUtil.getWaterStationInfo("470437", "21872");
  const other = await waterUtil.getWaterStationInfo(false, "21872");
  assert.equal(quelle.info.openInfo, true);
  assert.equal(other.info.openInfo, false);
});

test("adds unit labels to the latest measurements", async (t) => {
  mockUpstream(t, loadFixture("station-fluss"));
  const { info } = await waterUtil.getWaterStationInfo(false, "21872");
  assert.deepEqual(
    info.latest_measurements.map((m) => m.value),
    ["58.64 m3/s", "431.081 m.ü.Meer"]
  );
});

test("sorts the Boden timeseries and uses the Boden timeseries group", async (t) => {
  const requests = mockUpstream(t, loadFixture("station-boden"));
  const station = await waterUtil.getWaterStationInfo(false, "104505");
  assert.deepEqual(station.measure_params, [
    "Saugspannung Oberboden [20 cm]",
    "Saugspannung Unterboden [35 cm]",
    "Niederschlag",
    "Bodentemperatur Oberboden 1 [20 cm]",
    "Bodentemperatur Unterboden 1 [35 cm]",
    "Bodentemperatur Unterboden 1 [60 cm]"
  ]);
  const list = requests.find(
    (url) => url.searchParams.get("request") === "getTimeseriesList"
  );
  assert.equal(list.searchParams.get("timeseriesgroup_id"), "1009050");
});

test("falls back to the youngest valid measurement", async (t) => {
  const fixture = loadFixture("station-boden");
  const tsId = "259338010"; // Bodentemperatur 20 cm
  assert.equal(fixture.latest[tsId][0].data[0][1], null);
  fixture.latestPeriod[tsId][0].data = [
    ["2026-12-17T13:00:00.000Z", 3.6, null],
    ["2026-12-17T14:00:00.000Z", 3.7, null],
    ["2026-12-17T15:00:00.000Z", null, null]
  ];
  mockUpstream(t, fixture);
  const { info } = await waterUtil.getWaterStationInfo(false, "104505");
  const measurement = info.latest_measurements.find((m) => m.ts_id === tsId);
  assert.equal(measurement.data[0][0], "2026-12-17T14:00:00.000Z");
  assert.equal(measurement.value, "3.7 Grad Celsius");
});

for (const [value, text] of [
  [5, "nass"],
  [6, "sehr feucht"],
  [10, "sehr feucht"],
  [11, "feucht"],
  [20, "feucht"],
  [21, "trocken"]
]) {
  test(`labels a Saugspannung of ${value} as ${text}`, async (t) => {
    const fixture = loadFixture("station-boden");
    const tsId = "259350010"; // Saugspannung 20 cm
    fixture.latest[tsId][0].data = [["2026-12-17T15:00:00.000Z", value, null]];
    mockUpstream(t, fixture);
    const { info } = await waterUtil.getWaterStationInfo(false, "104505");
    const measurement = info.latest_measurements.find((m) => m.ts_id === tsId);
    assert.equal(measurement.saugspannung.text, text);
  });
}

test("moves min/max/mean timeseries into the statistics of their parameter", async (t) => {
  const fixture = loadFixture("station-fluss");
  const abfluss = fixture.timeseriesList.find(
    (s) => s.stationparameter_name === "Abfluss"
  );
  const statistic = { ts_id: "1", ts_name: "Jahresmax", ts_shortname: "Y.Max" };
  fixture.timeseriesList.push({ ...abfluss, ...statistic });
  fixture.latest["1"] = [
    {
      ...fixture.latest[abfluss.ts_id][0],
      ...statistic,
      data: [["2026-01-01T00:00:00.000Z", 350, null]]
    }
  ];
  mockUpstream(t, fixture);
  const station = await waterUtil.getWaterStationInfo(false, "21872");
  assert.deepEqual(station.measure_params, ["Abfluss", "Pegel"]);
  assert.deepEqual(station.time_series[0].statistics, { Jahresmax: 350 });
  assert.equal(station.info.latest_measurements.length, 2);
});
