"use strict";

// AKR LIVE - ETAP 6.2
// Automatyczny licznik zgloszen

(function () {

  const SETTINGS_API =
    "https://script.google.com/macros/s/AKfycbwtcbpTmcDbpIlW7YtfmmWJXyyg1Tgp9M-LS5CepIfh4vtdoHHicTK3MdOQQkjs9Jxb/exec";

  const COUNTER_API =
    "https://script.google.com/macros/s/AKfycbyST2OYyrzZQopFxjkdqu1zYltvfMpBrpr6SxxlCwFGan07EogO9ovyUkbsPYwpOW3l/exec";

  const REFRESH_MS = 30000;

  let busy = false;

  function requestJSONP(endpoint) {

    return new Promise((resolve, reject) => {

      const callback =
        "AKRhome_" +
        Date.now() +
        "_" +
        Math.random().toString(36).slice(2);

      const script = document.createElement("script");

      let finished = false;

      const timer = setTimeout(() => {
        finish(new Error("Timeout API"));
      }, 15000);

      function finish(error, data) {

        if (finished) return;

        finished = true;

        clearTimeout(timer);
        script.remove();

        delete window[callback];

        if (error) reject(error);
        else resolve(data);
      }

      window[callback] = data => {
        finish(null, data);
      };

      script.onerror = () => {
        finish(new Error("Blad API"));
      };

      const url = new URL(endpoint);

      url.searchParams.set("callback", callback);
      url.searchParams.set("t", Date.now());

      script.src = url.href;

      document.head.appendChild(script);

    });
  }

  function isEnabled(value) {

    return value === true ||
      value === 1 ||
      ["tak", "true", "prawda", "1"].includes(
        String(value).trim().toLowerCase()
      );
  }

  function findSettings(payload) {

    if (!payload || payload.ok === false) {
      return null;
    }

    const candidates = [
      payload.ustawienia_rajdu,
      payload.ustawieniaRajdu,
      payload.settings,
      payload.ustawienia,
      payload.rajd,
      payload.data?.ustawienia_rajdu,
      payload.data?.ustawienia,
      payload.data?.settings,
      payload.data,
      payload
    ];

    return candidates.find(item =>
      item &&
      typeof item === "object" &&
      "pokaz_licznik_zgloszen" in item
    ) || null;
  }

  const actions =
    document.querySelector(".event-actions");

  if (!actions) return;

  if (document.getElementById("akr-counter")) {
    return;
  }

  const style = document.createElement("style");

  style.textContent = `

    #akr-counter[hidden] {
      display: none !important;
    }

    #akr-counter {
      box-sizing: border-box;
      margin: 16px 0;
      padding: 18px 14px;
      background: #101113;
      border: 1px solid #343438;
      border-radius: 14px;
      color: #fff;
      text-align: center;
      font-family: inherit;
    }

    .akr-counter-heading {
      font-size: 17px;
      font-weight: 900;
      letter-spacing: 1.5px;
      margin-bottom: 18px;
    }

    .akr-counter-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      align-items: center;
    }

    .akr-counter-cell + .akr-counter-cell {
      border-left: 1px solid #383838;
    }

    .akr-counter-number {
      font-size: clamp(26px, 6vw, 42px);
      line-height: 1.2;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
    }

    #akr-counter-confirmed {
      color: #4ade80;
    }

    .akr-counter-label {
      font-size: 11px;
      font-weight: 700;
      color: #bdbdbd;
      letter-spacing: .5px;
      margin-top: 6px;
    }

    .akr-counter-track {
      height: 12px;
      background: #303034;
      border-radius: 20px;
      overflow: hidden;
      margin: 20px 0 12px;
    }

    #akr-counter-progress {
      height: 100%;
      width: 0%;
      background: #22c55e;
      border-radius: 20px;
      transition: width .6s ease,
                  background .3s ease;
    }

    #akr-counter-message {
      font-size: 13px;
      font-weight: 800;
      color: #ddd;
    }

    #akr-counter-update {
      font-size: 10px;
      color: #aaa;
      margin-top: 10px;
    }

  `;

  document.head.appendChild(style);

  const counter = document.createElement("section");

  counter.id = "akr-counter";
  counter.hidden = true;

  counter.setAttribute(
    "aria-label",
    "Licznik zgloszen na rajd"
  );

  counter.innerHTML = `

    <div class="akr-counter-heading">
      ZAPISY NA FINAŁ
    </div>

    <div class="akr-counter-grid">

      <div class="akr-counter-cell">

        <div
          class="akr-counter-number"
          id="akr-counter-total"
        >—</div>

        <div class="akr-counter-label">
          ZGŁOSZONE ZAŁOGI
        </div>

      </div>

      <div class="akr-counter-cell">

        <div
          class="akr-counter-number"
          id="akr-counter-confirmed"
        >—</div>

        <div class="akr-counter-label">
          POTWIERDZONE
        </div>

      </div>

    </div>

    <div class="akr-counter-track">

      <div id="akr-counter-progress"></div>

    </div>

    <div id="akr-counter-message"></div>

    <div id="akr-counter-update"></div>

  `;

  actions.before(counter);

  const totalElement =
    document.getElementById("akr-counter-total");

  const confirmedElement =
    document.getElementById("akr-counter-confirmed");

  const progress =
    document.getElementById("akr-counter-progress");

  const message =
    document.getElementById("akr-counter-message");

  const updated =
    document.getElementById("akr-counter-update");

  function render(data) {

    if (!data || data.ok !== true) {
      throw new Error("Nieprawidlowe dane API");
    }

    const total = data.total;
    const confirmed = data.count;
    const pending = data.pending;
    const limit = data.limit;

    if (
      ![total, confirmed, pending, limit].every(
        value =>
          Number.isSafeInteger(value) &&
          value >= 0
      ) ||
      limit === 0 ||
      total !== confirmed + pending
    ) {
      throw new Error("Nieprawidlowe liczniki");
    }

    const percentage = total / limit * 100;

    totalElement.textContent =
      total + " / " + limit;

    confirmedElement.textContent =
      String(confirmed);

    progress.style.width =
      Math.min(100, percentage) + "%";

    let color = "#22c55e";

    if (percentage >= 100) {
      color = "#ef233c";
    } else if (percentage >= 83.3333) {
      color = "#ef233c";
    } else if (percentage >= 66.6666) {
      color = "#fbbf24";
    }

    progress.style.background = color;

    if (confirmed >= limit) {

      message.textContent =
        "LIMIT POTWIERDZONYCH ZAŁÓG OSIĄGNIĘTY";

      message.style.color = "#ff5265";

    } else if (total >= limit) {

      message.textContent =
        "OSIĄGNIĘTO LIMIT LICZBY ZGŁOSZEŃ";

      message.style.color = "#ff5265";

    } else {

      message.textContent =
        "LIMIT IMPREZY: " + limit + " ZAŁÓG";

      message.style.color = "#ddd";
    }

    updated.textContent =
      "Aktualizacja: " +
      new Date().toLocaleTimeString("pl-PL", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Warsaw"
      });

    counter.hidden = false;
  }

  async function refresh() {

    if (busy) return;

    busy = true;

    try {

      const settingsPayload =
        await requestJSONP(SETTINGS_API);

      const settings =
        findSettings(settingsPayload);

      if (
        !settings ||
        !isEnabled(settings.pokaz_licznik_zgloszen) ||
        !isEnabled(settings.pokaz_rajd)
      ) {

        counter.hidden = true;

        return;
      }

      const data =
        await requestJSONP(COUNTER_API);

      render(data);

    } catch (error) {

      counter.hidden = true;

      console.warn("AKR LICZNIK:", error);

    } finally {

      busy = false;
    }
  }

  refresh();

  setInterval(() => {

    if (!document.hidden) {
      refresh();
    }

  }, REFRESH_MS);

  document.addEventListener(
    "visibilitychange",
    () => {
      if (!document.hidden) refresh();
    }
  );

})();
