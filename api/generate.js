export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const contentType = req.headers['content-type'] || '';

    // Handle multipart/form-data (e.g., Audio Transcription)
    if (contentType.includes('multipart/form-data')) {
      const apiKey =
        (req.headers['x-custom-api-key'] || '').toString().trim() ||
        process.env.INDOS_API_KEY;

      if (!apiKey) {
        return res.status(401).json({
          error: 'API Key missing. Set INDOS_API_KEY in Vercel or save it in Settings.'
        });
      }

      const region = (req.headers['x-indos-region'] || 'global').toString();
      const baseUrl = region === 'in' ? 'https://in.indos.tech/v1' : 'https://api.indos.tech/v1';

      const chunks = [];
      for await (const chunk of req) {
        chunks.push(chunk);
      }
      const rawBody = Buffer.concat(chunks);

      const upstream = await fetch(`${baseUrl}/audio/transcriptions`, {
        method: 'POST',
        headers: {
          'Content-Type': contentType,
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          'HTTP-Referer': req.headers['referer'] || 'https://indos-studio.vercel.app',
          'X-Indos-Title': 'Indos AI Studio'
        },
        body: rawBody
      });

      const text = await upstream.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }

      return res.status(upstream.status).json(data);
    }

    // Handle JSON requests (chat, image, video, embeddings)
    const {
      type = 'chat',
      model,
      prompt,
      messages,
      input,
      stream = false,
      region = 'global',
      options = {},
      customKey
    } = req.body || {};

    const apiKey = (customKey && customKey.trim()) || process.env.INDOS_API_KEY;
    if (!apiKey) {
      return res.status(401).json({
        error: 'API Key missing. Set INDOS_API_KEY in Vercel Environment Variables or enter it in Settings.'
      });
    }

    const baseUrl = region === 'in' ? 'https://in.indos.tech/v1' : 'https://api.indos.tech/v1';
    const attributionHeaders = {
      'HTTP-Referer': req.headers['referer'] || 'https://indos-studio.vercel.app',
      'X-Indos-Title': 'Indos AI Studio'
    };

    if (type === 'chat') {
      const payload = {
        model: model || 'deepseek/deepseek-v4-flash',
        messages: messages || [{ role: 'user', content: prompt || 'Hello!' }],
        stream: Boolean(stream)
      };
      if (options.temperature !== undefined) payload.temperature = Number(options.temperature);
      if (options.max_tokens) payload.max_tokens = Number(options.max_tokens);

      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          ...attributionHeaders
        },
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
          error: data?.error?.message || data?.message || 'Chat API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (type === 'image') {
      const payload = {
        model: model || 'meta/muse-image',
        prompt,
        size: options.size || '1024x1024',
        n: 1
      };

      const upstream = await fetch(`${baseUrl}/images/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          ...attributionHeaders
        },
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
          error: data?.error?.message || data?.message || 'Image API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (type === 'video') {
      const payload = {
        model: model || 'bytedance/seedance-2.0',
        prompt,
        aspect_ratio: options.aspectRatio || '16:9',
        duration: Number(options.duration) || 5
      };

      const upstream = await fetch(`${baseUrl}/videos/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          ...attributionHeaders
        },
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
          error: data?.error?.message || data?.message || 'Video API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (type === 'embeddings') {
      const payload = {
        model: model || 'openai/text-embedding-3-small',
        input: input || prompt
      };

      const upstream = await fetch(`${baseUrl}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey,
          ...attributionHeaders
        },
        body: JSON.stringify(payload)
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || 'Embeddings API error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    return res.status(400).json({ error: 'Unsupported tool type' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
