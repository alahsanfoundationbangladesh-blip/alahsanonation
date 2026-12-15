// A4 PDF / print engine for executive member documents.
// Pages are laid out as real DOM (so Bangla conjuncts are shaped by the browser with a
// bundled Noto Sans Bengali font), captured as images and placed on A4 pages with jsPDF.
import "@fontsource/noto-sans-bengali/400.css";
import "@fontsource/noto-sans-bengali/700.css";

const PAGE_W = 794; // A4 at 96 dpi
const PAGE_H = 1123;
const FONT = "'Noto Sans Bengali', 'Poppins', sans-serif";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function toDataUrl(url) {
  if (!url) return "";
  if (url.startsWith("data:")) return url;
  try {
    const response = await fetch(url, { mode: "cors", cache: "force-cache" });
    if (!response.ok) return "";
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => resolve("");
      reader.readAsDataURL(blob);
    });
  } catch {
    return "";
  }
}

function initials(name) {
  return String(name || "").trim().split(/\s+/).slice(-2).map((p) => p[0] || "").join("");
}

function pageShell({ logo, siteName, title, subtitle, color }) {
  const page = document.createElement("div");
  page.style.cssText = `width:${PAGE_W}px;height:${PAGE_H}px;background:#fff;color:#1f2937;font-family:${FONT};position:relative;box-sizing:border-box;padding:40px 44px 0;overflow:hidden;`;
  page.innerHTML = `
    <div style="display:flex;align-items:center;gap:16px;border-bottom:3px solid ${color};padding-bottom:14px;">
      ${logo ? `<img src="${logo}" style="width:58px;height:58px;object-fit:contain;border-radius:12px;" />` : ""}
      <div style="flex:1;min-width:0;">
        <div style="font-size:22px;font-weight:700;color:${color};line-height:1.3;">${esc(siteName)}</div>
        <div style="font-size:15px;font-weight:700;color:#374151;margin-top:2px;">${esc(title)}</div>
        ${subtitle ? `<div style="font-size:11.5px;color:#6b7280;margin-top:2px;">${esc(subtitle)}</div>` : ""}
      </div>
    </div>
    <div data-body style="position:absolute;left:44px;right:44px;top:132px;bottom:64px;overflow:hidden;"></div>
    <div data-footer style="position:absolute;left:44px;right:44px;bottom:22px;display:flex;justify-content:space-between;font-size:10.5px;color:#6b7280;border-top:1px solid #e5e7eb;padding-top:8px;"></div>`;
  return page;
}

function tableHead(columns, color) {
  return `<tr>${columns.map((c) => `<th style="background:${color};color:#fff;text-align:${c.align || "left"};padding:7px 8px;font-size:11.5px;font-weight:700;width:${c.width || "auto"};">${esc(c.label)}</th>`).join("")}</tr>`;
}

function tableRow(columns, row, index) {
  const bg = index % 2 ? "#f8fafc" : "#ffffff";
  return `<tr style="background:${bg};">${columns.map((c) => {
    if (c.type === "photo") {
      const src = row[c.key];
      const cell = src
        ? `<img src="${src}" style="width:42px;height:42px;object-fit:cover;border-radius:8px;display:block;" />`
        : `<div style="width:42px;height:42px;border-radius:8px;background:#e5e7eb;color:#4b5563;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;">${esc(initials(row[c.initialsFrom]))}</div>`;
      return `<td style="padding:5px 8px;border-bottom:1px solid #e5e7eb;vertical-align:middle;">${cell}</td>`;
    }
    return `<td style="padding:7px 8px;border-bottom:1px solid #e5e7eb;font-size:12px;line-height:1.5;vertical-align:middle;text-align:${c.align || "left"};${c.bold ? "font-weight:700;" : ""}">${esc(row[c.key])}</td>`;
  }).join("")}</tr>`;
}

/**
 * Lay out a document into A4 page elements.
 * @param {object} doc { siteName, logo, title, subtitle, intro, columns, rows, color, labels: { page, of, generated }, generatedAt, summary: [[label,value]] }
 */
async function layoutPages(doc, host) {
  const color = doc.color || "#4A90E2";
  const logo = await toDataUrl(doc.logo);
  const rows = await Promise.all(doc.rows.map(async (row) => {
    const copy = { ...row };
    for (const col of doc.columns) if (col.type === "photo") copy[col.key] = await toDataUrl(row[col.key]);
    return copy;
  }));

  const pages = [];
  const newPage = () => {
    const page = pageShell({ logo, siteName: doc.siteName, title: doc.title, subtitle: doc.subtitle, color });
    host.appendChild(page);
    pages.push(page);
    return page.querySelector("[data-body]");
  };

  let body = newPage();
  if (doc.intro || doc.summary?.length) {
    const intro = document.createElement("div");
    intro.style.cssText = "margin-bottom:14px;";
    intro.innerHTML = `${doc.intro ? `<p style="font-size:12px;line-height:1.7;color:#374151;margin:0 0 10px;">${esc(doc.intro)}</p>` : ""}
      ${doc.summary?.length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;">${doc.summary.map(([k, v]) => `<div style="border:1px solid #e5e7eb;border-radius:10px;padding:6px 12px;"><div style="font-size:10px;color:#6b7280;">${esc(k)}</div><div style="font-size:15px;font-weight:700;color:#111827;">${esc(v)}</div></div>`).join("")}</div>` : ""}`;
    body.appendChild(intro);
  }

  const startTable = () => {
    const table = document.createElement("table");
    table.style.cssText = "width:100%;border-collapse:collapse;table-layout:fixed;";
    table.innerHTML = `<thead>${tableHead(doc.columns, color)}</thead><tbody></tbody>`;
    body.appendChild(table);
    return table.querySelector("tbody");
  };

  let tbody = startTable();
  rows.forEach((row, index) => {
    tbody.insertAdjacentHTML("beforeend", tableRow(doc.columns, row, index));
    if (body.scrollHeight > body.clientHeight + 1 && tbody.children.length > 1) {
      const last = tbody.lastElementChild;
      last.remove();
      body = newPage();
      tbody = startTable();
      tbody.appendChild(last);
    }
  });
  if (!rows.length) body.insertAdjacentHTML("beforeend", `<p style="text-align:center;color:#6b7280;font-size:13px;padding:30px 0;">${esc(doc.labels?.empty || "")}</p>`);

  pages.forEach((page, i) => {
    page.querySelector("[data-footer]").innerHTML = `<span>${esc(doc.siteName)} · ${esc(doc.labels.generated)}: ${esc(doc.generatedAt)}</span><span>${esc(doc.labels.page)} ${esc(doc.formatNumber(i + 1))} / ${esc(doc.formatNumber(pages.length))}</span>`;
  });

  // Wait for every embedded image to decode before capture.
  await Promise.all([...host.querySelectorAll("img")].map((img) => (img.complete ? Promise.resolve() : new Promise((r) => { img.onload = r; img.onerror = r; }))));
  return pages;
}

async function renderPageImages(doc, onProgress) {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAGE_W}px;pointer-events:none;`;
  document.body.appendChild(host);
  try {
    await Promise.all([document.fonts.load(`400 16px "Noto Sans Bengali"`), document.fonts.load(`700 16px "Noto Sans Bengali"`)]).catch(() => {});
    await document.fonts.ready;
    const pages = await layoutPages(doc, host);
    const { toJpeg, getFontEmbedCSS } = await import("html-to-image");
    const fontEmbedCSS = await getFontEmbedCSS(pages[0]).catch(() => undefined);
    const images = [];
    for (let i = 0; i < pages.length; i += 1) {
      onProgress?.(i + 1, pages.length);
      images.push(await toJpeg(pages[i], { quality: 0.92, pixelRatio: 2, backgroundColor: "#ffffff", width: PAGE_W, height: PAGE_H, fontEmbedCSS }));
    }
    return images;
  } finally {
    host.remove();
  }
}

export async function downloadPdf(doc, fileName, onProgress) {
  const images = await renderPageImages(doc, onProgress);
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  pdf.setProperties({ title: `${doc.siteName} - ${doc.title}`, creator: doc.siteName });
  images.forEach((img, i) => {
    if (i) pdf.addPage("a4", "portrait");
    pdf.addImage(img, "JPEG", 0, 0, 210, 297, undefined, "FAST");
  });
  pdf.save(fileName);
}

export async function printPdf(doc, onProgress) {
  const images = await renderPageImages(doc, onProgress);
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const w = frame.contentWindow;
  w.document.open();
  w.document.write(`<!doctype html><html><head><title>${esc(doc.title)}</title><style>@page{size:A4;margin:0}html,body{margin:0;padding:0}img{display:block;width:210mm;height:297mm;page-break-after:always;break-after:page}img:last-child{page-break-after:auto;break-after:auto}</style></head><body>${images.map((src) => `<img src="${src}" />`).join("")}</body></html>`);
  w.document.close();
  await new Promise((resolve) => {
    const imgs = [...w.document.images];
    let left = imgs.length;
    if (!left) resolve();
    imgs.forEach((img) => { if (img.complete) { left -= 1; if (!left) resolve(); } else img.onload = img.onerror = () => { left -= 1; if (!left) resolve(); }; });
  });
  w.focus();
  w.print();
  setTimeout(() => frame.remove(), 60000);
}
