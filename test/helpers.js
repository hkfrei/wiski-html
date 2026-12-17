// A timezone west of UTC makes dates rendered without an explicit timeZone
// show the wrong day, so such a bug fails the tests on every machine.
process.env.TZ = "America/Lima";

const env = require("../public/javascript/backend/ENV.js");

const realFetch = globalThis.fetch;

const loadFixture = (name) =>
  structuredClone(require(`./fixtures/${name}.json`));

const json = (data) => new Response(JSON.stringify(data));

/*
 * replace the global fetch, so that no test depends on the live services.
 * @param {object} t - test context, the original fetch is restored afterwards.
 * @param {object} station - station fixture (see fixtures/station-*.json).
 * @param {object} docs - answer of the document server, undefined = not reachable.
 * @returns {array} requests - all requested upstream urls.
 */
const mockUpstream = (t, station, docs) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    const url = new URL(input);
    if (url.hostname === "localhost") {
      return realFetch(input, init);
    }
    requests.push(url);
    if (url.origin === env.documents_host) {
      return docs === undefined
        ? new Response("<html>Error Page</html>", { status: 403 })
        : json(docs);
    }
    if (url.origin === env.kiwis_host) {
      const tsId = url.searchParams.get("ts_id");
      switch (url.searchParams.get("request")) {
        case "getStationList":
          return json(station.stationList);
        case "getTimeseriesList":
          return json(station.timeseriesList);
        case "getTimeseriesValues":
          return json(
            url.searchParams.has("period")
              ? station.latestPeriod[tsId]
              : station.latest[tsId]
          );
      }
    }
    throw new Error(`unexpected request in test: ${url}`);
  });
  return requests;
};

module.exports = { loadFixture, mockUpstream };
