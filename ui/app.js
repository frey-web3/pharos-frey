const $ = (s) => document.querySelector(s);

const fmtPros = (wei) => {
  const w = BigInt(wei);
  const whole = w / 10n ** 18n;
  const frac = (w % 10n ** 18n).toString().padStart(18, "0").slice(0, 6);
  return `${whole}.${frac}`;
};

const fmtGwei = (wei) => (Number(BigInt(wei)) / 1e9).toFixed(1);
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "…");
const shortBearer = (s) => String(s ?? "").replace(/0x[0-9a-fA-F]{40}/, (m) => short(m));

async function getJSON(url) {
  const r = await fetch(url);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

async function postJSON(url, body) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || r.statusText);
  return j;
}

async function loadOverview() {
  try {
    const o = await getJSON("/api/overview");
    $("#block-number").textContent = `block ${Number(o.blockNumber).toLocaleString("en-US")}`;
    $("#sponsor-line").innerHTML =
      `ChallengeSponsor <code>${short(o.sponsor)}</code> · target <code>${short(o.target)}</code>` +
      ` · selector <code>${o.selector}</code> · maxGas <code>${o.maxGas}</code>`;

    $("#vault-strip").innerHTML = [
      ["vault locked", `${fmtPros(o.vault.locked)} PROS`],
      ["max gas price", `${fmtGwei(o.vault.maxGasPrice)} gwei`],
      ["pending exit", `${fmtPros(o.vault.pendingExit)} PROS`],
      ["status", o.paused ? "PAUSED" : "active"],
    ]
      .map(([k, v]) => `<div class="stat"><span>${k}</span><strong>${v}</strong></div>`)
      .join("");

    $("#accounts-grid").innerHTML = o.accounts
      .map(
        (a, i) => `
      <article class="account-card ${a.granted ? "" : "no-quota"}">
        <header>
          <span class="slot">${["A", "B", "C"][i] ?? i + 1}</span>
          <span class="pill ${a.granted ? "ok" : "zero"}">${a.granted ? "granted" : "no quota"}</span>
        </header>
        <div class="amount">${fmtPros(a.remaining)}<small>PROS left</small></div>
        <code>${a.address}</code>
      </article>`,
      )
      .join("");

    const from = $('#preflight-form [name="from"]');
    if (from && !from.value) from.value = o.accounts[0]?.address ?? "";
  } catch (e) {
    $("#sponsor-line").textContent = `overview failed: ${e.message}`;
  }
}

async function runPreflight(ev) {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const body = {
    from: f.get("from"),
    to: f.get("to"),
    data: f.get("data") || "0x",
    value: f.get("value") || "0",
    gasLimit: f.get("gasLimit") || undefined,
    sponsor: f.get("sponsor") || undefined,
  };
  const box = $("#preflight-result");
  box.innerHTML = `<p class="muted">running…</p>`;
  try {
    const r = await postJSON("/api/preflight", body);
    const counts = r.findings.reduce((m, x) => ((m[x.level] = (m[x.level] || 0) + 1), m), {});
    box.innerHTML = `
      <div class="result-head">
        <span>estimate ${r.estimate ?? "?"} gas</span>
        <span>gas price ${r.gasPrice ? fmtGwei(r.gasPrice) : "?"} gwei</span>
        <span>upfront reserve ${r.worstCaseFee ? fmtPros(r.worstCaseFee) + " PROS" : "-"}</span>
        <span class="chips">${Object.entries(counts)
          .map(([k, v]) => `<span class="chip ${k}">${k} ${v}</span>`)
          .join("")}</span>
      </div>
      <ul class="findings">
        ${r.findings
          .map(
            (x) => `<li class="${x.level}">
              <span class="chip ${x.level}">${x.level}</span>
              <strong>${x.check}</strong>
              <span>${x.detail}</span>
            </li>`,
          )
          .join("")}
      </ul>`;
  } catch (e) {
    box.innerHTML = `<p class="error">${e.message}</p>`;
  }
}

async function runAttribute(ev) {
  ev.preventDefault();
  const f = new FormData(ev.target);
  const hashes = (f.get("hashes") || "").split(/[\s,]+/).filter(Boolean).join(",");
  const sponsor = f.get("sponsor") ? `&sponsor=${f.get("sponsor")}` : "";
  const box = $("#attribute-result");
  box.innerHTML = `<p class="muted">reading receipts…</p>`;
  try {
    const r = await getJSON(`/api/attribute?hashes=${encodeURIComponent(hashes)}${sponsor}`);
    if (!r.rows.length) {
      box.innerHTML = `<p class="muted">No receipts found for those hashes.</p>`;
      return;
    }
    box.innerHTML = `
      <table class="data">
        <thead><tr>
          <th>Tx</th><th>Status</th><th>gasLimit</th><th>gasUsed</th>
          <th>Upfront reserve</th><th>Settled fee</th><th>Sender Δ</th><th>Verdict</th>
        </tr></thead>
        <tbody>
          ${r.rows
            .map(
              (x) => `<tr>
                <td><code>${short(x.hash)}</code></td>
                <td><span class="pill ${x.status === "success" ? "ok" : "bad"}">${x.status}</span></td>
                <td>${x.gasLimit}</td>
                <td>${x.gasUsed}</td>
                <td>${fmtPros(x.charged)}</td>
                <td>${fmtPros(x.gasUsedStyle)}</td>
                <td>${fmtPros(x.senderDelta)}</td>
                <td class="verdict">${x.verdict}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table>`;
  } catch (e) {
    box.innerHTML = `<p class="error">${e.message}</p>`;
  }
}

async function loadEvidence() {
  const box = $("#evidence-result");
  try {
    const r = await getJSON("/api/evidence");
    if (!r.files.length) {
      box.innerHTML = `<p class="muted">no evidence files</p>`;
      return;
    }
    box.innerHTML = r.files
      .map((f) => {
        const passed = f.verdict
          ? Object.values(f.verdict).filter((v) => v === true).length
          : null;
        const total = f.verdict ? Object.values(f.verdict).filter((v) => typeof v === "boolean").length : null;
        return `
        <details class="evidence-file" ${f.txs.length ? "open" : ""}>
          <summary>
            <span>${f.name}</span>
            <span class="muted">${
              passed !== null ? `${passed}/${total} checks passed` : `${f.txs.length} txs`
            }</span>
          </summary>
          <table class="data">
            <thead><tr><th>Step</th><th>Status</th><th>Fee bearer</th><th>Fee</th><th>Explorer</th></tr></thead>
            <tbody>
              ${f.txs
                .map(
                  (t) => `<tr>
                    <td>${t.label.split(".").slice(-2).join(".")}</td>
                    <td>${t.status}</td>
                    <td>${shortBearer(t.bearer)}</td>
                    <td>${t.fee ? t.fee + " PROS" : "-"}</td>
                    <td><a href="${t.url}" target="_blank" rel="noreferrer">${short(t.hash)} ↗</a></td>
                  </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </details>`;
      })
      .join("");
  } catch (e) {
    box.innerHTML = `<p class="error">${e.message}</p>`;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  loadOverview();
  loadEvidence();
  $("#preflight-form").addEventListener("submit", runPreflight);
  $("#attribute-form").addEventListener("submit", runAttribute);
});
