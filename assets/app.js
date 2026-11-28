let chatHistory = [];
let galleryItems = JSON.parse(localStorage.getItem('velona_gallery') || '[]');

function switchTab(tab) {
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-section').forEach(sec => {
    sec.classList.toggle('hidden', sec.id !== `section-${tab}`);
  });
  if (tab === 'gallery') renderGallery();
}

function toggleCustomModel(selectEl, inputId) {
  document.getElementById(inputId).classList.toggle('hidden', selectEl.value !== 'custom');
  updatePriceHint();
}

function getSelectedModel(selectId, customInputId) {
  const sel = document.getElementById(selectId).value;
  return sel === 'custom' ? document.getElementById(customInputId).value.trim() : sel;
}

function updatePriceHint() {
  const sel = document.getElementById('imageModel').value;
  const hint = document.getElementById('imagePriceHint');
  if (sel === 'google/gemini-2.5-flash-image') {
    hint.textContent = 'Est. cost: ~₹3.87 per image (Under ₹5)';
  } else if (sel === 'openai/gpt-5-image-mini') {
    hint.textContent = 'Est. cost: ~₹4.99 per image (Under ₹5)';
  } else {
    hint.textContent = 'Custom model selected — check Velona catalog price';
  }
}

function getSavedApiKey() {
  return localStorage.getItem('velona_custom_key') || '';
}

function openSettings() {
  document.getElementById('settingsKeyInput').value = getSavedApiKey();
  document.getElementById('settingsModal').classList.add('open');
}

function closeSettings() {
  document.getElementById('settingsModal').classList.remove('open');
}

function saveSettings() {
  const val = document.getElementById('settingsKeyInput').value.trim();
  if (val) localStorage.setItem('velona_custom_key', val);
  else localStorage.removeItem('velona_custom_key');
  closeSettings();
  updateKeyIndicator();
}

function updateKeyIndicator() {
  document.getElementById('keyStatusLabel').textContent = getSavedApiKey()
    ? 'Key: Browser Saved'
    : 'Key: Vercel Env';
}

function extractImageUrl(data) {
  if (!data) return null;
  if (typeof data.url === 'string') return data.url;
  if (Array.isArray(data.data) && data.data[0]?.url) return data.data[0].url;
  if (Array.isArray(data.data) && data.data[0]?.b64_json) {
    return `data:image/png;base64,${data.data[0].b64_json}`;
  }
  return null;
}

function saveToGallery(item) {
  galleryItems.unshift({ ...item, createdAt: new Date().toLocaleString() });
  if (galleryItems.length > 30) galleryItems = galleryItems.slice(0, 30);
  localStorage.setItem('velona_gallery', JSON.stringify(galleryItems));
}

async function generateImage() {
  const prompt = document.getElementById('imagePrompt').value.trim();
  const model = getSelectedModel('imageModel', 'imageCustomModel');
  const size = document.getElementById('imageSize').value;

  if (!prompt) return alert('Please enter an image prompt.');
  if (!model) return alert('Please enter a custom model ID.');

  const btn = document.getElementById('imageBtn');
  const stage = document.getElementById('imageStage');
  const status = document.getElementById('imageStatus');
  const dlBtn = document.getElementById('imageDownload');

  btn.disabled = true;
  dlBtn.classList.add('hidden');
  status.textContent = `Generating with ${model}...`;
  stage.innerHTML = `<div><div class="spinner"></div><p style="color:var(--muted)">Generating image via Velona gateway...</p></div>`;

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'image',
        model,
        prompt,
        options: { size },
        customKey: getSavedApiKey()
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Image generation failed');

    const imgUrl = extractImageUrl(data);
    if (imgUrl) {
      stage.innerHTML = `<img src="${imgUrl}" alt="Generated image" />`;
      dlBtn.href = imgUrl;
      dlBtn.classList.remove('hidden');
      status.textContent = `Completed (${model})`;
      saveToGallery({ url: imgUrl, prompt, model });
    } else {
      stage.innerHTML = `<pre style="font-size:0.8rem;color:var(--muted);text-align:left;max-width:100%;overflow:auto">${escapeHtml(JSON.stringify(data, null, 2))}</pre>`;
      status.textContent = 'Response received';
    }
  } catch (err) {
    stage.innerHTML = `<p style="color:#f87171">${escapeHtml(err.message)}</p>`;
    status.textContent = 'Failed';
  } finally {
    btn.disabled = false;
  }
}

async function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  const model = getSelectedModel('chatModel', 'chatCustomModel');
  if (!text || !model) return;

  input.value = '';
  chatHistory.push({ role: 'user', content: text });
  chatHistory.push({ role: 'assistant', content: '' });
  const assistantIdx = chatHistory.length - 1;
  renderChat();

  const btn = document.getElementById('chatBtn');
  btn.disabled = true;

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'chat',
        model,
        messages: chatHistory.slice(0, -1),
        stream: true,
        customKey: getSavedApiKey()
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Chat request failed');
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payloadStr = trimmed.slice(5).trim();
        if (payloadStr === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payloadStr);
          const delta = parsed?.choices?.[0]?.delta?.content || '';
          if (delta) {
            chatHistory[assistantIdx].content += delta;
            renderChat();
          }
        } catch (_) {}
      }
    }
    if (!chatHistory[assistantIdx].content) {
      chatHistory[assistantIdx].content = '(Done)';
    }
  } catch (err) {
    chatHistory[assistantIdx].content = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
    renderChat();
  }
}

function clearChat() {
  chatHistory = [];
  renderChat();
}

function renderChat() {
  const box = document.getElementById('chatBox');
  if (chatHistory.length === 0) {
    box.innerHTML = `<div style="color:var(--muted);text-align:center;margin:auto;">Ask anything via Velona API.</div>`;
    return;
  }
  box.innerHTML = chatHistory.map(m =>
    `<div class="msg ${m.role}">${escapeHtml(m.content || '...')}</div>`
  ).join('');
  box.scrollTop = box.scrollHeight;
}

function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  if (galleryItems.length === 0) {
    grid.innerHTML = `<p style="color:var(--muted)">No images generated yet.</p>`;
    return;
  }
  grid.innerHTML = galleryItems.map(item => `
    <div class="gallery-card">
      <img src="${item.url}" alt="Generated creation" />
      <div class="gallery-meta">
        <strong style="font-size:0.78rem;color:var(--primary)">${escapeHtml(item.model)}</strong>
        <p>${escapeHtml(item.prompt)}</p>
        <a href="${item.url}" download="velona-image.png" target="_blank" class="btn-secondary" style="justify-content:center">Download</a>
      </div>
    </div>
  `).join('');
}

function clearGallery() {
  galleryItems = [];
  localStorage.removeItem('velona_gallery');
  renderGallery();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

updatePriceHint();
updateKeyIndicator();
