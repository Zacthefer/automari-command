import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { BOL, Invoice } from "@/types";
import InvoiceDetailPage from "./page";

vi.mock("next/navigation", () => ({ useParams: () => ({ id: "i1" }) }));

const SIGNED = "https://api.example.test/api/bol/b1/image?tenant=t1&expires=1&sig=abc";
const invoice: Invoice = {
  id: "i1", tenant_id: "t1", bol_id: "b1", invoice_number: "INV-1", status: "sent", rate: 100,
  accessorial_charges: 0, total_amount: 100, bill_to_name: "Broker", bill_to_email: "ap@example.com",
  shipper_name: null, consignee_name: null, pro_number: null, commodity: null, weight: null, net_days: 30,
  due_date: null, sent_at: null, paid_at: null, created_at: "2026-12-01T12:00:00Z", updated_at: "2026-12-01T12:00:00Z",
};
const bol: BOL = {
  id: "b1", tenant_id: "t1", status: "invoiced", confidence: null, driver_phone: null,
  image_content_type: "image/jpeg", has_image: true, shipper_name: null, consignee_name: null, pro_number: null,
  bol_number: null, commodity: null, weight: null, pieces: null, pickup_date: null, delivery_date: null,
  special_instructions: null, extraction_attempts: 1, created_at: "2026-12-01T12:00:00Z",
  updated_at: "2026-12-01T12:00:00Z",
};

const fetchMock = vi.fn();
const requested = () => fetchMock.mock.calls.map(([url]) => String(url).replace(/^https?:\/\/[^/]+/, ""));
const sources = () => [...document.querySelectorAll("[src]")].map((el) => el.getAttribute("src") ?? "");

function serve(hasImage: boolean) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith("/api/invoices/i1")) return new Response(JSON.stringify(invoice));
    if (url.endsWith("/api/bol/b1")) return new Response(JSON.stringify({ ...bol, has_image: hasImage }));
    if (url.endsWith("/api/bol/b1/image-url")) return new Response(JSON.stringify({ url: SIGNED, expires_in: 300 }));
    return new Response("{}", { status: 404 });
  });
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem("automari_token", "login-token");
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("shows the BOL photo through a signed link", async () => {
  serve(true);
  render(<InvoiceDetailPage />);
  const photo = await screen.findByAltText("Bill of Lading");
  expect(photo.getAttribute("src")).toBe(SIGNED);
  expect(sources().filter((src) => src.includes("token="))).toEqual([]);
});

it("asks for no link when there is no photo", async () => {
  serve(false);
  render(<InvoiceDetailPage />);
  expect(await screen.findByText("No image stored for this BOL.")).toBeTruthy();
  expect(requested()).toEqual(["/api/invoices/i1", "/api/bol/b1"]);
  expect(screen.queryByAltText("Bill of Lading")).toBeNull();
});
