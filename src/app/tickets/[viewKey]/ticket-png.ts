// Draws the ticket card onto a canvas, so the buyer can keep a picture of it. The QR in the
// picture stops working within a minute, so the picture carries the ticket's link as well.
import { PALETTE } from "@/lib/palette";

export type TicketPicture = {
  title: string;
  when: string;
  where: string;
  tierName: string;
  buyerName: string;
  code: string;
  qrDataUrl: string;
  ink: string;
  url: string;
  checkedIn: boolean;
};

const W = 1080;
const H = 1720;
const NIGHT = PALETTE.night;
const PORCELAIN = PALETTE.porcelain;
const MUTE = PALETTE.mute;
const LINE = PALETTE.line;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

/** Breaks text into lines no wider than `width`, at most `max` lines, the last one ellipsed. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width || !line) line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  kept[max - 1] = `${kept[max - 1].replace(/\s+\S*$/, "")}…`;
  return kept;
}

export async function drawTicket(ticket: TicketPicture, fontFamily: string): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  const font = (weight: number, size: number) => `${weight} ${size}px ${fontFamily}`;

  ctx.fillStyle = PALETTE.white;
  ctx.fillRect(0, 0, W, H);

  // The midnight plate with the event.
  ctx.fillStyle = NIGHT;
  ctx.fillRect(0, 0, W, 520);
  ctx.fillStyle = PORCELAIN;
  ctx.font = font(800, 52);
  ctx.fillText("ariya", 80, 120);
  ctx.fillStyle = PALETTE.amber;
  ctx.fillText(".", 80 + ctx.measureText("ariya").width, 120);

  ctx.fillStyle = PORCELAIN;
  ctx.font = font(800, 76);
  const titleLines = wrap(ctx, ticket.title, W - 160, 3);
  titleLines.forEach((line, index) => ctx.fillText(line, 80, 240 + index * 82));
  const metaTop = 240 + titleLines.length * 82 + 10;
  ctx.font = font(500, 34);
  ctx.fillStyle = PALETTE["porcelain-2"];
  ctx.fillText(ticket.when, 80, metaTop);
  ctx.fillText(ticket.where, 80, metaTop + 48);

  ctx.fillStyle = ticket.ink;
  ctx.fillRect(0, 520, W, 10);

  // Who and what.
  ctx.fillStyle = MUTE;
  ctx.font = font(600, 28);
  ctx.fillText("Ticket", 80, 610);
  ctx.fillText("Name", 560, 610);
  ctx.fillStyle = NIGHT;
  ctx.font = font(700, 38);
  ctx.fillText(wrap(ctx, ticket.tierName, 440, 1)[0], 80, 660);
  ctx.fillText(wrap(ctx, ticket.buyerName, 440, 1)[0], 560, 660);

  // The QR as it was at the moment of download.
  const qr = await loadImage(ticket.qrDataUrl);
  const size = 600;
  ctx.globalAlpha = ticket.checkedIn ? 0.25 : 1;
  ctx.drawImage(qr, (W - size) / 2, 730, size, size);
  ctx.globalAlpha = 1;

  ctx.textAlign = "center";
  ctx.fillStyle = NIGHT;
  ctx.font = font(800, 56);
  ctx.fillText(ticket.code, W / 2, 1410);

  ctx.strokeStyle = LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(80, 1470);
  ctx.lineTo(W - 80, 1470);
  ctx.stroke();

  ctx.fillStyle = MUTE;
  ctx.font = font(500, 28);
  const note = ticket.checkedIn
    ? "This ticket has been checked in."
    : "The QR code changes every 30 seconds. At the door, open your ticket here:";
  ctx.fillText(note, W / 2, 1530);
  ctx.fillStyle = NIGHT;
  ctx.font = font(600, 26);
  wrap(ctx, ticket.url, W - 160, 2).forEach((line, index) => ctx.fillText(line, W / 2, 1580 + index * 36));

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Empty canvas"))), "image/png"),
  );
}
