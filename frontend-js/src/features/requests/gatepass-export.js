import { format, parseISO } from "date-fns";

const DOCUMENT_WIDTH = 794;

export function formatGatepassName(name) {
  const value = String(name ?? "").trim();
  const match = /^([^,]+),\s*(.+)$/.exec(value);
  return match ? `${match[2]} ${match[1]}` : value;
}

async function captureGatepass(node) {
  const wrapper = document.createElement("div");
  wrapper.style.position = "fixed";
  wrapper.style.left = "-10000px";
  wrapper.style.top = "0";
  wrapper.style.pointerEvents = "none";

  const copy = node.cloneNode(true);
  copy.style.width = `${DOCUMENT_WIDTH}px`;
  copy.style.maxWidth = "none";
  copy.style.backgroundColor = "#ffffff";
  copy.style.color = "#111827";
  copy.style.boxShadow = "none";
  copy.style.setProperty("--background", "#ffffff");
  copy.style.setProperty("--foreground", "#111827");
  copy.style.setProperty("--card", "#ffffff");
  copy.style.setProperty("--card-foreground", "#111827");
  copy.style.setProperty("--muted-foreground", "#4b5563");
  copy.style.setProperty("--border", "#9ca3af");
  wrapper.appendChild(copy);
  document.body.appendChild(wrapper);

  try {
    await document.fonts.ready;
    const { toCanvas } = await import("html-to-image");
    return await toCanvas(copy, {
      backgroundColor: "#ffffff",
      pixelRatio: 2,
      cacheBust: true,
    });
  } finally {
    wrapper.remove();
  }
}

function downloadPng(canvas, filename) {
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `${filename}.png`;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function pdfDate(value) {
  if (!value) return "-";
  const date = parseISO(value);
  return Number.isNaN(date.getTime()) ? value : format(date, "MMMM d, yyyy");
}

function pdfTime(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value ?? "");
  if (!match) return "";
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return "";
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? "PM" : "AM"}`;
}

async function loadSignature(name) {
  for (const [extension, imageFormat] of [
    ["png", "PNG"],
    ["jpg", "JPEG"],
  ]) {
    try {
      const response = await fetch(`/images/signatures/${encodeURIComponent(name)}.${extension}`);
      if (response.ok) {
        return { bytes: new Uint8Array(await response.arrayBuffer()), format: imageFormat };
      }
    } catch {
      // A missing signature keeps its blank space in the PDF.
    }
  }
  return null;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function downloadPdf(gatepass, laptop, filename) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const left = 15;
  const valueX = 62;
  const valueWidth = pageWidth - valueX - left;
  let y = 15;

  function ensureRoom(height) {
    if (y + height > pageHeight - 15) {
      pdf.addPage();
      y = 18;
    }
  }

  function field(label, value) {
    pdf.setFontSize(10);
    const lines = pdf.splitTextToSize(String(value || "-"), valueWidth);
    const height = Math.max(7, lines.length * 5 + 2);
    ensureRoom(height);
    pdf.setFont("helvetica", "bold");
    pdf.text(label, left, y);
    pdf.setFont("helvetica", "normal");
    pdf.text(lines, valueX, y);
    y += height;
  }

  pdf.setFontSize(8);
  pdf.setFont("helvetica", "bold");
  pdf.text("PR-ADMIN-114002-1", pageWidth - left, y, { align: "right" });
  y += 9;
  pdf.setFontSize(13);
  pdf.text("MA Technology Inc.", pageWidth / 2, y, { align: "center" });
  y += 6;
  pdf.setFontSize(12);
  pdf.text("Laptop Borrower's Request Form", pageWidth / 2, y, { align: "center" });
  y += 12;

  field("Date:", pdfDate(gatepass.request_date));
  field("ID No.:", gatepass.employee_no);
  field("Name:", formatGatepassName(gatepass.employee_name));
  field("Department:", gatepass.department);
  field("Control No.:", laptop?.control_no);
  field("Model No.:", laptop?.model_no);
  field("Serial No.:", laptop?.serial_no);
  field("OS:", laptop?.os);
  field("Purpose:", gatepass.purpose);

  ensureRoom(14);
  pdf.setFontSize(10);
  pdf.setFont("helvetica", "bold");
  pdf.text("Remarks:", left, y);
  pdf.setFont("helvetica", "normal");
  pdf.text("See WFH Schedules below:", valueX, y);
  y += 7;
  gatepass.schedules.forEach((schedule, index) => {
    const timeIn = pdfTime(schedule.time_in);
    const timeOut = pdfTime(schedule.time_out);
    const scheduleText = `${index + 1}. ${pdfDate(schedule.date)}${timeIn && timeOut ? `, ${timeIn} - ${timeOut}` : ""}`;
    const lines = pdf.splitTextToSize(scheduleText, valueWidth);
    ensureRoom(lines.length * 5 + 2);
    pdf.text(lines, valueX, y);
    y += lines.length * 5 + 2;
  });

  field("Date Issued:", pdfDate(gatepass.date_issued));
  field("Estimated Date Return:", pdfDate(gatepass.estimated_date_return));

  const columns = [
    { label: "Requested By:", names: gatepass.requested_by ?? [] },
    { label: "Noted By:", names: gatepass.noted_by ?? [] },
    { label: "Approved By:", names: gatepass.approved_by ?? [] },
  ];
  const signatureNames = [...new Set(columns.flatMap((column) => column.names))];
  const signatures = new Map(
    await Promise.all(signatureNames.map(async (name) => [name, await loadSignature(name)])),
  );

  ensureRoom(43);
  y += 5;
  pdf.setDrawColor(156, 163, 175);
  pdf.line(left, y, pageWidth - left, y);
  y += 8;
  const columnWidth = (pageWidth - left * 2) / 3;
  columns.forEach((column, index) => {
    if (!column.names.length) return;
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(9);
    pdf.text(column.label, left + index * columnWidth, y);
  });
  y += 5;

  const signerRows = Math.max(...columns.map((column) => column.names.length));
  for (let row = 0; row < signerRows; row += 1) {
    ensureRoom(35);
    columns.forEach((column, index) => {
      const name = column.names[row];
      if (!name) return;
      const x = left + index * columnWidth;
      const signature = signatures.get(name);
      if (signature) {
        try {
          const { width, height } = pdf.getImageProperties(signature.bytes);
          const scale = Math.min(48 / width, 15 / height);
          pdf.addImage(signature.bytes, signature.format, x, y, width * scale, height * scale);
        } catch {
          // Keep the reserved image area if the file cannot be embedded.
        }
      }
      pdf.line(x, y + 20, x + 51, y + 20);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(pdf.splitTextToSize(formatGatepassName(name), 51), x, y + 24);
    });
    y += 35;
  }

  downloadBlob(pdf.output("blob"), `${filename}.pdf`);
}

export async function downloadGatepass({ node, format, filename, gatepass, laptop }) {
  if (format === "png") {
    if (!node) throw new Error("Gatepass is not available for image export.");
    const canvas = await captureGatepass(node);
    downloadPng(canvas, filename);
  } else if (format === "pdf") {
    await downloadPdf(gatepass, laptop, filename);
  } else {
    throw new Error("Unsupported gatepass format.");
  }
}
