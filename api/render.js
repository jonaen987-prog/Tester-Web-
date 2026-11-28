export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { model, prompt, config, customKey } = req.body || {};
    const apiKey = (customKey && customKey.trim()) || process.env.VELONA_API_KEY;

    if (!apiKey) {
      return res.status(401).json({
        error: 'Missing API key. Set VELONA_API_KEY in Vercel Environment Variables or enter it in the form.'
      });
    }

    const body = {
      model: model || 'openai/gpt-5-image-mini',
      prompt,
      config: {
        size: config?.size || '1024x1024',
        quality: config?.quality || 'high',
        count: config?.count ?? 1
      }
    };

    const upstream = await fetch('https://velona.in/gateway/v1/images/render', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    const text = await upstream.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || data?.message || 'Upstream render error',
        details: data
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
