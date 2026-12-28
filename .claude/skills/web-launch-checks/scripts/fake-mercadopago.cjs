// Preload into `next start` (NODE_OPTIONS=--require=...) so that checkout never
// leaves this computer. "ORD1~paid", "ORD1~cheap" and "ORD1~refunded" let a check
// choose the state that Mercado Pago reports.
const realFetch = globalThis.fetch;
const orders = (globalThis.__mpOrders ??= new Map());

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith("https://api.mercadopago.com/v1/orders")) {
    return realFetch(input, init);
  }
  if (init?.method === "POST") {
    const id = `ORD${orders.size + 1}`;
    orders.set(id, { ...JSON.parse(init.body), id, currency: "ARS" });
    return Response.json({ id, checkout_url: `https://mp.invalid/${id}` });
  }
  const [id, state] = decodeURIComponent(url.split("/").pop()).split("~");
  const order = orders.get(id);
  if (!order) return Response.json({}, { status: 404 });
  const isRefunded = state === "refunded";
  return Response.json({
    ...order,
    status: isRefunded ? "refunded" : "processed",
    status_detail: isRefunded ? "refunded" : "accredited",
    ...(state === "cheap" ? { total_amount: "1.00" } : {}),
  });
};
