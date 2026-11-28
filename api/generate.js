export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      type = 'image',
      model,
      prompt,
      messages,
      stream = false,
      options = {},
      customKey
    } = req.body || {};

    const apiKey = (customKey && customKey.trim()) || process.env.VELONA_API_KEY;
    if (!apiKey) {
      return res.status(401).json({
        error: 'API Key missing. Add VELONA_API_KEY in Vercel Environment Variables or enter it in Settings.'
      });
    }

    const baseUrl = 'https://velona.in/gateway/v1';
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };

    if (type === 'image') {
      const payload = {
        model: model || 'google/gemini-2.5-flash-image',
        prompt,
        size: options.size || '1024x1024',
        n: 1
      };

      const upstream = await fetch(`${baseUrl}/images/generations`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      const rawText = await upstream.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { raw: rawText };
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Velona image API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (type === 'chat') {
      const payload = {
        model: model || 'deepseek/deepseek-v4-flash',
        messages: messages || [{ role: 'user', content: prompt || 'Hello!' }],
        stream: Boolean(stream)
      };

      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (stream && upstream.ok && upstream.body) {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive'
        });
        const reader = upstream.body.getReader();
        const decoder = new TextDecoder();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          res.write(decoder.decode(value, { stream: true }));
        }
        return res.end();
      }

      const rawText = await upstream.text();
      let data;
      try {
        data = JSON.parse(rawText);
      } catch {
        data = { raw: rawText };
      }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Velona chat API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    return res.status(400).json({ error: 'Unsupported request type' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
