export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const {
      provider = 'velona', // 'velona' | 'indos' | 'kie_seedream'
      mode = 'image',     // 'image' | 'chat' | 'video_create' | 'video_status' | 'video_content' | 'video_delete' | 'seedream_create' | 'seedream_query'
      model,
      prompt,
      messages,
      config = {},
      image,
      stream = false,
      customKey,
      video = {},
      seedream = {}
    } = req.body || {};

    const isIndos = provider === 'indos';
    const isSeedream = provider === 'kie_seedream';

    const apiKey =
      (customKey && customKey.trim()) ||
      (isSeedream
        ? process.env.KIE_API_KEY
        : isIndos
          ? process.env.INDOS_API_KEY
          : process.env.VELONA_API_KEY);

    if (!apiKey) {
      return res.status(401).json({
        error: isSeedream
          ? 'Kie API key missing. Set KIE_API_KEY in Vercel Environment Variables or enter it in the UI.'
          : isIndos
            ? 'Indos API key missing. Set INDOS_API_KEY in Vercel or enter it in the UI.'
            : 'Velona API key missing. Set VELONA_API_KEY in Vercel or enter it in the UI.'
      });
    }

    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
      ...(isIndos ? { 'x-api-key': apiKey } : {})
    };

    // SEEDREAM 5.0 PRO - IMAGE TO IMAGE (/api/v1/jobs/createTask)
    if (mode === 'seedream_create') {
      const inputObj = {
        prompt,
        image_urls: Array.isArray(seedream?.image_urls) ? seedream.image_urls : [],
        aspect_ratio: seedream?.aspect_ratio || '1:1',
        quality: seedream?.quality || 'basic',
        output_format: seedream?.output_format || 'png'
      };
      if (typeof seedream?.nsfw_checker === 'boolean') {
        inputObj.nsfw_checker = seedream.nsfw_checker;
      }

      const taskBody = {
        model: 'seedream/5-pro-image-to-image',
        input: inputObj
      };
      if (seedream?.callBackUrl && seedream.callBackUrl.trim()) {
        taskBody.callBackUrl = seedream.callBackUrl.trim();
      }

      const upstream = await fetch('https://api.kie.ai/api/v1/jobs/createTask', {
        method: 'POST',
        headers,
        body: JSON.stringify(taskBody)
      });

      const rawText = await upstream.text();
      let data;
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.msg || data?.message || 'Seedream createTask error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (mode === 'seedream_query') {
      const taskId = encodeURIComponent(seedream?.taskId || '');
      const upstream = await fetch(`https://api.kie.ai/api/v1/jobs/recordInfo?taskId=${taskId}`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${apiKey}` }
      });
      const rawText = await upstream.text();
      let data;
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.msg || data?.message || 'Seedream query failed',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    // IMAGE GENERATION / EDITING (Velona & Indos)
    if (mode === 'image') {
      if (isIndos) {
        const indosPayload = {
          model: model || 'openai/gpt-image-1',
          prompt,
          n: Number(config?.count) || 1,
          size: config?.size || '1024x1024'
        };
        if (image && (image.data_url || image.base64)) {
          indosPayload.image = image.data_url || image.base64;
        }

        const upstream = await fetch('https://api.indos.tech/v1/images/generations', {
          method: 'POST',
          headers,
          body: JSON.stringify(indosPayload)
        });

        const rawText = await upstream.text();
        let data;
        try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }

        if (!upstream.ok) {
          return res.status(upstream.status).json({
            error: data?.error?.message || data?.message || 'Indos image API error',
            details: data
          });
        }
        return res.status(200).json(data);
      } else {
        const velonaPayload = {
          model: model || 'google/gemini-2.5-flash-image',
          prompt,
          config: {
            size: config?.size || '1024x1024',
            quality: config?.quality || 'high',
            count: Number(config?.count) || 1
          }
        };
        if (image && (image.data_url || image.base64)) {
          velonaPayload.image_url = image.data_url;
          velonaPayload.image_urls = [image.data_url];
          velonaPayload.input_image = image.data_url;
          velonaPayload.image = image.data_url;
        }

        const upstream = await fetch('https://velona.in/gateway/v1/images/render', {
          method: 'POST',
          headers,
          body: JSON.stringify(velonaPayload)
        });

        const rawText = await upstream.text();
        let data;
        try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }

        if (!upstream.ok) {
          return res.status(upstream.status).json({
            error: data?.error?.message || data?.message || 'Velona render API error',
            details: data
          });
        }
        return res.status(200).json(data);
      }
    }

    // ASYNC VIDEO JOBS (Indos /v1/videos)
    if (mode === 'video_create') {
      const videoPayload = {
        model: model || 'xai/grok-imagine-video-1.5',
        prompt,
        seconds: Number(video?.seconds) || 5,
        resolution: video?.resolution || '480p',
        aspect_ratio: video?.aspect_ratio || '16:9'
      };
      if (video?.input_reference) {
        videoPayload.input_reference = video.input_reference;
      }

      const upstream = await fetch('https://api.indos.tech/v1/videos', {
        method: 'POST',
        headers,
        body: JSON.stringify(videoPayload)
      });

      const rawText = await upstream.text();
      let data;
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Video job creation failed',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (mode === 'video_status') {
      const jobId = encodeURIComponent(video?.jobId || '');
      const upstream = await fetch(`https://api.indos.tech/v1/videos/${jobId}`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey
        }
      });
      const rawText = await upstream.text();
      let data;
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Video status check failed',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    if (mode === 'video_content') {
      const jobId = encodeURIComponent(video?.jobId || '');
      const upstream = await fetch(`https://api.indos.tech/v1/videos/${jobId}/content`, {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey
        }
      });
      if (!upstream.ok) {
        const errText = await upstream.text();
        return res.status(upstream.status).json({ error: errText || 'Failed to fetch video content' });
      }
      const arrBuf = await upstream.arrayBuffer();
      const base64Video = Buffer.from(arrBuf).toString('base64');
      const mimeType = upstream.headers.get('content-type') || 'video/mp4';
      return res.status(200).json({
        data_url: `data:${mimeType};base64,${base64Video}`,
        mime_type: mimeType
      });
    }

    if (mode === 'video_delete') {
      const jobId = encodeURIComponent(video?.jobId || '');
      const upstream = await fetch(`https://api.indos.tech/v1/videos/${jobId}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'x-api-key': apiKey
        }
      });
      const rawText = await upstream.text();
      let data;
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Delete failed',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    // CHAT / MULTIMODAL COMPLETION
    if (mode === 'chat') {
      const targetUrl = isIndos
        ? 'https://api.indos.tech/v1/chat/completions'
        : 'https://velona.in/gateway/v1/chat/completions';

      let builtMessages = Array.isArray(messages) && messages.length > 0
        ? messages
        : [{ role: 'user', content: prompt || 'Hello!' }];

      if (image && image.data_url && builtMessages.length > 0) {
        const lastIdx = builtMessages.length - 1;
        const lastMsg = builtMessages[lastIdx];
        const textPart = typeof lastMsg.content === 'string' ? lastMsg.content : (prompt || '');
        builtMessages = [
          ...builtMessages.slice(0, lastIdx),
          {
            role: lastMsg.role || 'user',
            content: [
              { type: 'text', text: textPart },
              { type: 'image_url', image_url: { url: image.data_url } }
            ]
          }
        ];
      }

      const chatPayload = {
        model: model || (isIndos ? 'deepseek/deepseek-v4-flash' : 'deepseek/deepseek-v4-flash'),
        messages: builtMessages,
        stream: Boolean(stream)
      };

      const upstream = await fetch(targetUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(chatPayload)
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
      try { data = JSON.parse(rawText); } catch { data = { raw: rawText }; }

      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || data?.message || 'Chat completion error',
          details: data
        });
      }
      return res.status(200).json(data);
    }

    return res.status(400).json({ error: 'Unsupported mode' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
