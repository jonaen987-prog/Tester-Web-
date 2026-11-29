export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      action = 'create', // 'create' | 'query'
      taskId,
      prompt,
      image_urls = [],
      aspect_ratio = '1:1',
      quality = 'basic',
      output_format = 'png',
      nsfw_checker = false,
      callBackUrl,
      customKey
    } = req.body || {};

    const apiKey = (customKey && customKey.trim()) || process.env.KIE_API_KEY;
    if (!apiKey) {
      return res.status(401).json({
        error: 'KIE_API_KEY missing. Set KIE_API_KEY in Vercel Environment Variables or enter it in the UI.'
      });
    }

    if (action === 'query') {
      const cleanId = encodeURIComponent((taskId || '').trim());
      if (!cleanId) {
        return res.status(400).json({ error: 'Missing taskId' });
      }
      const upstream = await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${cleanId}`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      const raw = await upstream.text();
      let data;
      try { data = JSON.parse(raw); } catch { data = { raw }; }
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.msg || data?.message || 'Query failed',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    const cleanUrls = Array.isArray(image_urls)
      ? image_urls.map(u => String(u || '').trim()).filter(Boolean).slice(0, 10)
      : [];

    if (!prompt || String(prompt).trim().length < 4) {
      return res.status(400).json({ error: 'Prompt must be at least 4 characters.' });
    }
    if (cleanUrls.length === 0) {
      return res.status(400).json({ error: 'Please provide at least 1 image URL (up to 10).' });
    }

    const inputPayload = {
      prompt: String(prompt).trim(),
      image_urls: cleanUrls,
      aspect_ratio,
      quality,
      output_format,
      nsfw_checker: Boolean(nsfw_checker)
    };

    const body = {
      model: 'seedream/5-pro-image-to-image',
      input: inputPayload
    };

    if (callBackUrl && String(callBackUrl).trim()) {
      body.callBackUrl = String(callBackUrl).trim();
    }

    const upstream = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify(body)
    });

    const raw = await upstream.text();
    let data;
    try { data = JSON.parse(raw); } catch { data = { raw }; }

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.msg || data?.message || 'createTask error',
        details: data
      });
    }

    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
