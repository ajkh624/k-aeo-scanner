// Vercel Serverless Function: /api/webhook-latpeed.js
// Receives Latpeed outgoing payment webhook (`UpdateProductIntegration` -> WEBHOOK)

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true, service: 'k-aeo-latpeed-webhook-ready' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const payment = body?.data?.payment || body?.payment || {};
    const status = String(payment.status || body.type || '').toUpperCase();
    const buyerEmail = payment.email || '';
    const forms = Array.isArray(payment.forms) ? payment.forms : [];
    const domainAnswer = forms.map((f) => f?.answer || '').find((a) => /\.[a-z]{2,}/i.test(String(a))) || '';

    console.log(JSON.stringify({
      event: 'LATPEED_KAEO_ORDER',
      at: new Date().toISOString(),
      status,
      amount: payment.amount || 0,
      option: payment.option || '',
      hasEmail: Boolean(buyerEmail),
      targetDomain: domainAnswer,
    }));

    return res.status(200).json({
      ok: true,
      received: true,
      targetDomain: domainAnswer || null,
      note: 'Order logged for automated K-AEO pack fulfillment.',
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
}
