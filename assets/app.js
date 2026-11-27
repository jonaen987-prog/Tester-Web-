let activeTab = 'video';
let chatHistory = [];
let galleryItems = JSON.parse(localStorage.getItem('indos_gallery') || '[]');

function getRegion() {
  return localStorage.getItem('indos_region') || 'global';
}

function onRegionChange() {
  const r = document.getElementById('regionSelect').value;
  localStorage.setItem('indos_region', r);
  document.getElementById('endpointPill').textContent =
    r === 'in' ? 'India Residency: in.indos.tech/v1' : 'Global API: api.indos.tech/v1';
}

function switchTab(tab) {
  activeTab = tab;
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
}

function getSelectedModel(selectId, customInputId) {
  const sel = document.getElementById(selectId).value;
  return sel === 'custom' ? document.getElementById(customInputId).value.trim() : sel;
}

function getSavedApiKey() {
  return localStorage.getItem('indos_custom_key') || '';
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
  if (val) localStorage.setItem('indos_custom_key', val);
  else localStorage.removeItem('indos_custom_key');
  closeSettings();
  updateKeyIndicator();
}

function updateKeyIndicator() {
  document.getElementById('keyStatusLabel').textContent = getSavedApiKey()
    ? 'Key: Browser Saved'
    : 'Key: Vercel Env';
}

function extractMediaUrl(data) {
  if (!data) return null;
  if (typeof data.url === 'string') return data.url;
  if (typeof data.video_url === 'string') return data.video_url;
  if (Array.isArray(data.data) && data.data[0]?.url) return data.data[0].url;
  if (Array.isArray(data.output) && typeof data.output[0] === 'string') return data.output[0];
  if (data.output?.url) return data.output.url;
  return null;
}

function saveToGallery(item) {
  galleryItems.unshift({ ...item, createdAt: new Date().toLocaleString() });
  if (galleryItems.length > 30) galleryItems = galleryItems.slice(0, 30);
  localStorage.setItem('indos_gallery', JSON.stringify(galleryItems));
}

// VIDEO GENERATION
async function generateVideo() {
  const prompt = document.getElementById('videoPrompt').value.trim();
  const model = getSelectedModel('videoModel', 'videoCustomModel');
  const aspectRatio = document.getElementById('videoRatio').value;
  const duration = document.getElementById('videoDuration').value;

  if (!prompt) return alert('Please enter a video prompt.');
  if (!model) return alert('Please specify a model ID.');

  const btn = document.getElementById('videoBtn');
  const stage = document.getElementById('videoStage');
  const status = document.getElementById('videoStatus');
  const dlBtn = document.getElementById('videoDownload');

  btn.disabled = true;
  dlBtn.classList.add('hidden');
  status.textContent = `Generating with ${model}...`;
  stage.innerHTML = `<div><div class="spinner"></div><p style="color:var(--muted)">Generating video... Please wait.</p></div>`;

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'video',
        model,
        prompt,
        region: getRegion(),
        options: { aspectRatio, duration },
        customKey: getSavedApiKey()
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Video generation failed');

    const mediaUrl = extractMediaUrl(data);
    if (mediaUrl) {
      stage.innerHTML = `<video src="${mediaUrl}" controls autoplay loop></video>`;
      dlBtn.href = mediaUrl;
      dlBtn.classList.remove('hidden');
      status.textContent = `Completed (${model})`;
      saveToGallery({ type: 'video', url: mediaUrl, prompt, model });
    } else {
      stage.innerHTML = `<pre class="code-out" style="width:100%;text-align:left">${JSON.stringify(data, null, 2)}</pre>`;
      status.textContent = 'Response received';
    }
  } catch (err) {
    stage.innerHTML = `<p style="color:#f87171">${escapeHtml(err.message)}</p>`;
    status.textContent = 'Failed';
  } finally {
    btn.disabled = false;
  }
}

// IMAGE GENERATION
async function generateImage() {
  const prompt = document.getElementById('imagePrompt').value.trim();
  const model = getSelectedModel('imageModel', 'imageCustomModel');
  const size = document.getElementById('imageSize').value;

  if (!prompt) return alert('Please enter an image prompt.');
  if (!model) return alert('Please specify a model ID.');

  const btn = document.getElementById('imageBtn');
  const stage = document.getElementById('imageStage');
  const status = document.getElementById('imageStatus');
  const dlBtn = document.getElementById('imageDownload');

  btn.disabled = true;
  dlBtn.classList.add('hidden');
  status.textContent = `Generating with ${model}...`;
  stage.innerHTML = `<div><div class="spinner"></div><p style="color:var(--muted)">Rendering image...</p></div>`;

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'image',
        model,
        prompt,
        region: getRegion(),
        options: { size },
        customKey: getSavedApiKey()
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Image generation failed');

    const mediaUrl = extractMediaUrl(data);
    if (mediaUrl) {
      stage.innerHTML = `<img src="${mediaUrl}" alt="Generated image" />`;
      dlBtn.href = mediaUrl;
      dlBtn.classList.remove('hidden');
      status.textContent = `Completed (${model})`;
      saveToGallery({ type: 'image', url: mediaUrl, prompt, model });
    } else if (data?.data?.[0]?.b64_json) {
      const b64Url = `data:image/png;base64,${data.data[0].b64_json}`;
      stage.innerHTML = `<img src="${b64Url}" alt="Generated image" />`;
      dlBtn.href = b64Url;
      dlBtn.classList.remove('hidden');
      status.textContent = `Completed (${model})`;
      saveToGallery({ type: 'image', url: b64Url, prompt, model });
    } else {
      stage.innerHTML = `<pre class="code-out" style="width:100%;text-align:left">${JSON.stringify(data, null, 2)}</pre>`;
      status.textContent = 'Response received';
    }
  } catch (err) {
    stage.innerHTML = `<p style="color:#f87171">${escapeHtml(err.message)}</p>`;
    status.textContent = 'Failed';
  } finally {
    btn.disabled = false;
  }
}

// CHAT (WITH SSE STREAMING)
async function sendChat() {
  const input = document.getElementById('chatInput');
  const text = input.value.trim();
  const model = getSelectedModel('chatModel', 'chatCustomModel');
  const streamEnabled = document.getElementById('chatStream').checked;

  if (!text) return;
  if (!model) return alert('Please specify a chat model ID.');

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
        stream: streamEnabled,
        region: getRegion(),
        customKey: getSavedApiKey()
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Chat request failed');
    }

    if (streamEnabled && res.body) {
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
        chatHistory[assistantIdx].content = '(Stream finished)';
      }
    } else {
      const data = await res.json();
      chatHistory[assistantIdx].content = data?.choices?.[0]?.message?.content || JSON.stringify(data);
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
    box.innerHTML = `<div style="color:var(--muted);text-align:center;margin:auto;">Ask anything with DeepSeek V4 Flash, Sarvam 105B, Llama 4, Qwen 3.8 Flash, or GPT 5.5.</div>`;
    return;
  }
  box.innerHTML = chatHistory.map(m =>
    `<div class="msg ${m.role}">${escapeHtml(m.content || '...')}</div>`
  ).join('');
  box.scrollTop = box.scrollHeight;
}

// AUDIO TRANSCRIPTION (STT)
async function transcribeAudio() {
  const fileInput = document.getElementById('sttFile');
  const model = getSelectedModel('sttModel', 'sttCustomModel');
  const language = document.getElementById('sttLang').value.trim();
  const outBox = document.getElementById('sttOutput');
  const btn = document.getElementById('sttBtn');

  if (!fileInput.files || !fileInput.files[0]) {
    return alert('Please select an audio file (mp3, wav, m4a, webm, etc.).');
  }

  const formData = new FormData();
  formData.append('file', fileInput.files[0]);
  formData.append('model', model || 'Sarvam/saaras:v4');
  if (language) formData.append('language', language);

  btn.disabled = true;
  outBox.textContent = 'Transcribing audio...';

  try {
    const headers = { 'x-indos-region': getRegion() };
    const savedKey = getSavedApiKey();
    if (savedKey) headers['x-custom-api-key'] = savedKey;

    const res = await fetch('/api/generate', {
      method: 'POST',
      headers,
      body: formData
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Transcription failed');
    outBox.textContent = data.text || JSON.stringify(data, null, 2);
  } catch (err) {
    outBox.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

// EMBEDDINGS
async function createEmbedding() {
  const model = document.getElementById('embModel').value;
  const text = document.getElementById('embInput').value.trim();
  const outBox = document.getElementById('embOutput');
  const btn = document.getElementById('embBtn');

  if (!text) return alert('Enter text to generate embeddings.');

  btn.disabled = true;
  outBox.textContent = 'Generating embeddings...';

  try {
    const res = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'embeddings',
        model,
        input: text,
        region: getRegion(),
        customKey: getSavedApiKey()
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Embeddings failed');

    const vec = data?.data?.[0]?.embedding || [];
    outBox.textContent = JSON.stringify({
      model: data.model,
      dimensions: vec.length,
      usage: data.usage,
      sample_values: vec.slice(0, 8)
    }, null, 2);
  } catch (err) {
    outBox.textContent = `Error: ${err.message}`;
  } finally {
    btn.disabled = false;
  }
}

// GALLERY
function renderGallery() {
  const grid = document.getElementById('galleryGrid');
  if (galleryItems.length === 0) {
    grid.innerHTML = `<p style="color:var(--muted)">No creations saved yet.</p>`;
    return;
  }
  grid.innerHTML = galleryItems.map(item => `
    <div class="gallery-card">
      ${item.type === 'video'
        ? `<video src="${item.url}" controls muted></video>`
        : `<img src="${item.url}" alt="Creation" />`}
      <div class="gallery-meta">
        <strong style="font-size:0.78rem;color:var(--primary)">${escapeHtml(item.model)}</strong>
        <p>${escapeHtml(item.prompt)}</p>
        <a href="${item.url}" download target="_blank" class="btn-secondary" style="justify-content:center">Download</a>
      </div>
    </div>
  `).join('');
}

function clearGallery() {
  galleryItems = [];
  localStorage.removeItem('indos_gallery');
  renderGallery();
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Init
const savedRegion = getRegion();
document.getElementById('regionSelect').value = savedRegion;
onRegionChange();
updateKeyIndicator();
