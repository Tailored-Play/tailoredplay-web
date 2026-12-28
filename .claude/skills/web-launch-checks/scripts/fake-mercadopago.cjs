// Preload into `next start` (NODE_OPTIONS=--require=...) so that checkout never
// leaves this computer. "ORD1~paid", "ORD1~cheap" and "ORD1~refunded" let a check
// choose the state that Mercado Pago reports. The site asks for ids in capitals.
const realFetch = globalThis.fetch;
const orders = (globalThis.__mpOrders ??= new Map());

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  if (!url.startsWith("https://api.mercadopago.com/v1/orders")) {
    return realFetch(input, init);
  }
  if (init?.method === "POST" && url.endsWith("/refund")) {
    const order = orders.get(decodeURIComponent(url.split("/").at(-2)).split("~")[0]);
    const key = init.headers["X-Idempotency-Key"];
    if (!order || !key) return Response.json({}, { status: 400 });
    // Like the real one: the key that created the order cannot refund it
    if (key === order.key) return Response.json({}, { status: 409 });
    order.refunded = true;
    return Response.json({ id: order.id, status: "refunded" }, { status: 201 });
  }
  if (init?.method === "POST") {
    const id = `ORD${orders.size + 1}`;
    orders.set(id, { ...JSON.parse(init.body), id, key: init.headers["X-Idempotency-Key"], currency: "ARS" });
    return Response.json({ id, checkout_url: `https://mp.invalid/${id}` });
  }
  const [id, state] = decodeURIComponent(url.split("/").pop()).split("~");
  const order = orders.get(id);
  if (!order) return Response.json({}, { status: 404 });
  const isRefunded = state === "REFUNDED" || order.refunded === true;
  return Response.json({
    ...order,
    status: isRefunded ? "refunded" : "processed",
    status_detail: isRefunded ? "refunded" : "accredited",
    ...(state === "CHEAP" ? { total_amount: "1.00" } : {}),
  });
};
